/**
 * API client for the FastAPI backend.
 * Replaces direct Gemini SDK calls with backend API calls + SSE streaming.
 */
import type {
  AppSettings,
  AskUserEvent,
  ClarifyingAnswer,
  JudgingEvent,
  MidTrialQuestion,
  TournamentErrorEvent,
  TournamentVerdict,
  TrialPlan,
  TrialResult,
  TrialStartEvent,
  TurnEvent,
} from '../types/courtroom';

export interface StartCaseResponse {
  caseId: string;
}

/**
 * Start a new courtroom case.
 */
export async function startCase(
  prompt: string,
  settings: AppSettings,
): Promise<StartCaseResponse> {
  const response = await fetch(`${settings.backendUrl}/api/case/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      geminiApiKey: settings.apiKey,
      tavilyApiKey: settings.tavilyApiKey,
      model: settings.model,
      advocateTemperature: settings.advocateTemperature,
      judgeTemperature: settings.judgeTemperature,
    }),
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: 'Failed to start case' })) as { detail?: string };
    throw new Error(error.detail ?? `Server error: ${String(response.status)}`);
  }

  return response.json() as Promise<StartCaseResponse>;
}

/**
 * Submit clarification answers for a case.
 */
export async function submitClarification(
  caseId: string,
  answers: ClarifyingAnswer[],
  backendUrl: string,
): Promise<void> {
  const response = await fetch(`${backendUrl}/api/case/${caseId}/clarify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers }),
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: 'Failed to submit clarification' })) as { detail?: string };
    throw new Error(error.detail ?? `Server error: ${String(response.status)}`);
  }
}

/**
 * Cancel an active case.
 */
export async function cancelCase(
  caseId: string,
  backendUrl: string,
): Promise<void> {
  await fetch(`${backendUrl}/api/case/${caseId}/cancel`, {
    method: 'POST',
  }).catch(() => {
    // Ignore errors on cancel
  });
}

/**
 * Create an SSE EventSource for a case.
 */
export function createCaseEventSource(
  caseId: string,
  backendUrl: string,
): EventSource {
  return new EventSource(`${backendUrl}/api/case/${caseId}/stream`);
}

/**
 * Fetch available Gemini models for the supplied API key from the backend.
 */
export async function fetchAvailableModels(
  apiKey: string,
  backendUrl: string,
): Promise<Array<{ value: string; label: string }>> {
  const response = await fetch(`${backendUrl}/api/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geminiApiKey: apiKey }),
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: 'Failed to load models' })) as { detail?: string };
    throw new Error(error.detail ?? 'Failed to load models');
  }

  const data = (await response.json()) as {
    models: Array<{ value: string; label: string }>;
  };
  return data.models;
}

/**
 * Test the backend connection with Gemini API.
 */
export async function testConnection(
  apiKey: string,
  model: string,
  backendUrl: string,
): Promise<boolean> {
  const response = await fetch(`${backendUrl}/api/test-connection`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      geminiApiKey: apiKey,
      model,
    }),
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: 'Connection failed' })) as { detail?: string };
    throw new Error(error.detail ?? 'Connection failed');
  }

  return true;
}


// ─── Tournament Engine API Helpers (v3) ────────────────────────────────────────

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

function normalizeBaseUrl(backendUrl?: string): string {
  const cleaned = (backendUrl ?? '').trim().replace(/\/+$/, '');
  return cleaned || 'http://localhost:8000';
}

export async function planTournament(
  payload: TournamentPlanPayload,
  backendUrl: string,
): Promise<TrialPlan> {
  const base = normalizeBaseUrl(backendUrl);
  const res = await fetch(`${base}/api/tournament/plan`, {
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
  backendUrl: string,
  callbacks: TournamentSSECallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const base = normalizeBaseUrl(backendUrl);
  const res = await fetch(`${base}/api/tournament/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  await readSSEStream(res, callbacks);
}

export async function resumeTournament(
  sessionId: string,
  backendUrl: string,
  callbacks: TournamentSSECallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const base = normalizeBaseUrl(backendUrl);
  const res = await fetch(`${base}/api/tournament/${sessionId}/resume`, {
    method: 'POST',
    signal,
  });
  await readSSEStream(res, callbacks);
}

export async function answerTournamentQuestion(
  sessionId: string,
  questionId: string,
  answer: string,
  backendUrl: string,
): Promise<{ status: string }> {
  const base = normalizeBaseUrl(backendUrl);
  const res = await fetch(`${base}/api/tournament/${sessionId}/answer`, {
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
  backendUrl: string,
): Promise<{ status: string }> {
  const base = normalizeBaseUrl(backendUrl);
  const res = await fetch(`${base}/api/tournament/${sessionId}/stop`, {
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
