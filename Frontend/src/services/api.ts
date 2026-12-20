/**
 * API client for the FastAPI backend.
 * Replaces direct Gemini SDK calls with backend API calls + SSE streaming.
 */
import type { AppSettings, ClarifyingAnswer } from '../types/courtroom';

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
