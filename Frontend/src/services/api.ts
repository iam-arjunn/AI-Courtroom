/**
 * API client for AI-Courtroom.
 * - Local dev: uses relative /api paths forwarded by the Vite proxy.
 * - Production (GitHub Pages): targets the deployed Render backend.
 */
const PROD_API_ORIGIN = (
  import.meta.env.VITE_API_ORIGIN?.trim() || 'https://ai-courtroom-api.onrender.com'
).replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  return import.meta.env.DEV ? path : `${PROD_API_ORIGIN}${path}`;
}

import type {
  AskUserEvent,
  JudgingEvent,
  MidTrialQuestion,
  TournamentErrorEvent,
  TournamentVerdict,
  TrialPlan,
  TrialResult,
  TrialStartEvent,
  TurnEvent,
} from '../types/courtroom';

export async function fetchAvailableModels(
  apiKey: string,
): Promise<Array<{ value: string; label: string }>> {
  const response = await fetch(resolveApiUrl('/api/models'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geminiApiKey: apiKey }),
  });

  if (!response.ok) {
    const error = (await response
      .json()
      .catch(() => ({ detail: 'Failed to load models' }))) as { detail?: string };
    throw new Error(error.detail ?? 'Failed to load models');
  }

  const data = (await response.json()) as {
    models: Array<{ value: string; label: string }>;
  };
  return data.models;
}

export async function testConnection(
  apiKey: string,
  model: string,
): Promise<boolean> {
  const response = await fetch(resolveApiUrl('/api/test-connection'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      geminiApiKey: apiKey,
      model,
    }),
  });

  if (!response.ok) {
    const error = (await response
      .json()
      .catch(() => ({ detail: 'Connection failed' }))) as { detail?: string };
    throw new Error(error.detail ?? 'Connection failed');
  }

  return true;
}

// ─── Tournament Engine API Helpers ───────────────────────────────────────────

export interface TrialCompleteEvent extends TrialResult {
  totalTokensUsed?: number;
}

export interface TournamentSSECallbacks {
  onInvalidCase?: (message: string) => void;
  onTrialStart?: (data: TrialStartEvent) => void;
  onAskUser?: (data: AskUserEvent) => void;
  onQuestionAnswered?: (data: MidTrialQuestion) => void;
  onTurn?: (data: TurnEvent) => void;
  onJudging?: (data: JudgingEvent) => void;
  onTrialComplete?: (data: TrialCompleteEvent) => void;
  onPausedVerdict?: (data: TournamentVerdict) => void;
  onComplete?: (data: TournamentVerdict) => void;
  onError?: (message: string, meta?: TournamentErrorEvent) => void;
}

export interface TournamentPlanPayload {
  prompt: string;
  geminiApiKey: string;
  model: string;
  maxTrials: number;
  maxTurnsPerTrial: number;
  tokenLimit: number;
  extraContext?: string;
  skipClarification?: boolean;
}

export interface TournamentStartPayload extends TournamentPlanPayload {
  tavilyApiKey: string;
  advocateTemperature: number;
  judgeTemperature: number;
  allowMidTrialQuestions: boolean;
  maxQuestionsPerTrial: number;
  enableJuryPanel: boolean;
  enableFactCheck: boolean;
  plan?: TrialPlan;
}

export async function planTournament(
  payload: TournamentPlanPayload,
): Promise<TrialPlan> {
  const res = await fetch(resolveApiUrl('/api/tournament/plan'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res
      .json()
      .catch(() => ({ detail: 'Failed to generate tournament plan.' }))) as {
      detail?: string;
    };
    throw new Error(err.detail ?? 'Failed to generate tournament plan.');
  }
  return (await res.json()) as TrialPlan;
}

function parseSSEChunk(rawBlock: string, callbacks: TournamentSSECallbacks): void {
  let eventName = 'message';
  const dataLines: string[] = [];
  for (const line of rawBlock.split(/\r?\n/)) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return;
  const dataStr = dataLines.join('\n');
  let parsed: unknown;
  try {
    parsed = JSON.parse(dataStr);
  } catch {
    return;
  }
  if (typeof parsed !== 'object' || parsed === null) return;

  switch (eventName) {
    case 'invalid_case': {
      const msg = (parsed as { message?: string }).message;
      callbacks.onInvalidCase?.(msg ?? 'Invalid case prompt.');
      break;
    }
    case 'trial_start':
      callbacks.onTrialStart?.(parsed as TrialStartEvent);
      break;
    case 'ask_user':
      callbacks.onAskUser?.(parsed as AskUserEvent);
      break;
    case 'question_answered':
      callbacks.onQuestionAnswered?.(parsed as MidTrialQuestion);
      break;
    case 'turn':
      callbacks.onTurn?.(parsed as TurnEvent);
      break;
    case 'judging':
      callbacks.onJudging?.(parsed as JudgingEvent);
      break;
    case 'trial_complete':
      callbacks.onTrialComplete?.(parsed as TrialCompleteEvent);
      break;
    case 'paused_verdict':
      callbacks.onPausedVerdict?.(parsed as TournamentVerdict);
      break;
    case 'complete':
      callbacks.onComplete?.(parsed as TournamentVerdict);
      break;
    case 'error': {
      const errEvt = parsed as TournamentErrorEvent;
      callbacks.onError?.(errEvt.message ?? 'Unknown tournament error.', errEvt);
      break;
    }
  }
}

async function readSSEStream(
  response: Response,
  callbacks: TournamentSSECallbacks,
): Promise<void> {
  if (!response.ok || !response.body) {
    const err = (await response
      .json()
      .catch(() => ({ detail: 'Stream connection failed.' }))) as {
      detail?: string;
    };
    callbacks.onError?.(err.detail ?? 'Stream connection failed.');
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      if (block.trim()) {
        parseSSEChunk(block, callbacks);
      }
    }
  }
  if (buffer.trim()) {
    parseSSEChunk(buffer, callbacks);
  }
}

export async function streamTournament(
  payload: TournamentStartPayload,
  callbacks: TournamentSSECallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(resolveApiUrl('/api/tournament/stream'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  await readSSEStream(res, callbacks);
}

export async function resumeTournament(
  sessionId: string,
  callbacks: TournamentSSECallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(resolveApiUrl(`/api/tournament/${sessionId}/resume`), {
    method: 'POST',
    signal,
  });
  await readSSEStream(res, callbacks);
}

export async function answerTournamentQuestion(
  sessionId: string,
  questionId: string,
  answer: string,
): Promise<{ status: string }> {
  const res = await fetch(resolveApiUrl(`/api/tournament/${sessionId}/answer`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionId, answer }),
  });
  if (!res.ok) {
    const err = (await res
      .json()
      .catch(() => ({ detail: 'Failed to submit answer.' }))) as {
      detail?: string;
    };
    throw new Error(err.detail ?? 'Failed to submit answer.');
  }
  return (await res.json()) as { status: string };
}

export async function stopTournament(
  sessionId: string,
): Promise<{ status: string }> {
  const res = await fetch(resolveApiUrl(`/api/tournament/${sessionId}/stop`), {
    method: 'POST',
  });
  if (!res.ok) {
    const err = (await res
      .json()
      .catch(() => ({ detail: 'Failed to stop tournament.' }))) as {
      detail?: string;
    };
    throw new Error(err.detail ?? 'Failed to stop tournament.');
  }
  return (await res.json()) as { status: string };
}
