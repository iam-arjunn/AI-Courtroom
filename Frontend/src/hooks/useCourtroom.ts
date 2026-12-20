import { useState, useRef, useCallback, useEffect } from 'react';
import {
  startCase,
  submitClarification,
  cancelCase as cancelCaseApi,
  createCaseEventSource,
} from '../services/api';
import type {
  AppSettings,
  ClarifyingAnswer,
  ClarifyingQuestion,
  CourtCase,
  OrchestratorState,
  StepProgress,
} from '../types/courtroom';

/**
 * Main orchestration hook wiring the frontend to the FastAPI backend via SSE.
 * Manages case lifecycle, SSE event streaming, clarification flow, and cancellation.
 */
export function useCourtroom(settings: AppSettings): {
  state: OrchestratorState;
  progress: StepProgress | null;
  currentCase: CourtCase | null;
  error: string | null;
  clarifyingQuestions: ClarifyingQuestion[];
  caseId: string | null;
  submitCase: (prompt: string) => Promise<CourtCase | null>;
  submitClarifyingAnswers: (answers: ClarifyingAnswer[]) => Promise<void>;
  cancelCase: () => void;
  loadCase: (courtCase: CourtCase) => void;
  reset: () => void;
} {
  const [state, setState] = useState<OrchestratorState>('IDLE');
  const [progress, setProgress] = useState<StepProgress | null>(null);
  const [currentCase, setCurrentCase] = useState<CourtCase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clarifyingQuestions, setClarifyingQuestions] = useState<ClarifyingQuestion[]>([]);
  const [caseId, setCaseId] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const resolverRef = useRef<((value: CourtCase | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    resolverRef.current = null;
  }, []);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  /**
   * Start a new courtroom case via backend API + SSE streaming.
   */
  const submitCase = useCallback(
    async (prompt: string): Promise<CourtCase | null> => {
      cleanup();

      setError(null);
      setCurrentCase(null);
      setClarifyingQuestions([]);
      setState('FRAMING');
      setProgress({
        state: 'FRAMING',
        message: 'Connecting to courtroom backend...',
      });

      try {
        const { caseId: newCaseId } = await startCase(prompt, settings);
        setCaseId(newCaseId);

        return new Promise<CourtCase | null>((resolve) => {
          resolverRef.current = resolve;

          const es = createCaseEventSource(newCaseId, settings.backendUrl);
          eventSourceRef.current = es;

          es.addEventListener('progress', (e: MessageEvent) => {
            const data = JSON.parse(e.data as string) as StepProgress;
            setProgress(data);
            setState(data.state);
          });

          es.addEventListener('clarifying', (e: MessageEvent) => {
            const data = JSON.parse(e.data as string) as { questions: ClarifyingQuestion[] };
            setClarifyingQuestions(data.questions);
            setState('CLARIFYING');
            setProgress((prev) => ({
              ...prev,
              state: 'CLARIFYING',
              message: 'Advocates have questions to understand your personal context...',
            }));
          });

          es.addEventListener('complete', (e: MessageEvent) => {
            const data = JSON.parse(e.data as string) as CourtCase;
            setCurrentCase(data);
            setState('COMPLETED');
            es.close();
            eventSourceRef.current = null;
            resolverRef.current = null;
            resolve(data);
          });

          es.addEventListener('error', (e: Event) => {
            if (e instanceof MessageEvent && e.data) {
              try {
                const data = JSON.parse(e.data as string) as { message: string };
                setError(data.message);
              } catch {
                setError('An unknown error occurred.');
              }
            } else {
              setError(
                'Connection to backend lost. Is the server running on ' +
                  settings.backendUrl +
                  '?',
              );
            }
            setState('ERROR');
            es.close();
            eventSourceRef.current = null;
            resolverRef.current = null;
            resolve(null);
          });

          es.onerror = () => {
            if (es.readyState === EventSource.CLOSED) {
              return;
            }
            setError(
              'Connection to backend lost. Please check that the server is running on ' +
                settings.backendUrl,
            );
            setState('ERROR');
            es.close();
            eventSourceRef.current = null;
            if (resolverRef.current) {
              resolverRef.current(null);
              resolverRef.current = null;
            }
          };
        });
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error ? err.message : 'An unexpected error occurred.';
        setError(errorMessage);
        setState('ERROR');
        return null;
      }
    },
    [settings, cleanup],
  );

  /**
   * Submit user's answers to clarifying questions.
   */
  const submitClarifyingAnswers = useCallback(
    async (answers: ClarifyingAnswer[]): Promise<void> => {
      if (!caseId) return;

      try {
        await submitClarification(caseId, answers, settings.backendUrl);
        setClarifyingQuestions([]);
        setState('OPENING_ARGUMENTS');
        setProgress((prev) => ({
          ...prev,
          state: 'OPENING_ARGUMENTS',
          message: 'Forwarding your context to the advocates...',
        }));
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to submit answers.';
        setError(errorMessage);
        setState('ERROR');
      }
    },
    [caseId, settings.backendUrl],
  );

  /**
   * Cancel the current running case.
   */
  const cancelCase = useCallback(() => {
    if (caseId) {
      void cancelCaseApi(caseId, settings.backendUrl);
    }
    cleanup();
    setState('IDLE');
    setProgress(null);
    setClarifyingQuestions([]);
    setCaseId(null);
  }, [caseId, settings.backendUrl, cleanup]);

  /**
   * Load a previously saved case as the active case.
   */
  const loadCase = useCallback(
    (courtCase: CourtCase) => {
      cleanup();
      setError(null);
      setCurrentCase(courtCase);
      setClarifyingQuestions([]);
      setProgress({
        state: 'COMPLETED',
        caseMode: courtCase.framing.caseMode,
        counsel1Label: courtCase.framing.counsel1Label,
        counsel2Label: courtCase.framing.counsel2Label,
        message: `Loaded case: "${courtCase.framing.caseTitle}". Verdict: ${courtCase.verdict.verdictOutcome}.`,
      });
      setState('COMPLETED');
    },
    [cleanup],
  );

  /**
   * Reset the courtroom to IDLE.
   */
  const reset = useCallback(() => {
    cleanup();
    setCurrentCase(null);
    setError(null);
    setProgress(null);
    setClarifyingQuestions([]);
    setCaseId(null);
    setState('IDLE');
  }, [cleanup]);

  return {
    state,
    progress,
    currentCase,
    error,
    clarifyingQuestions,
    caseId,
    submitCase,
    submitClarifyingAnswers,
    cancelCase,
    loadCase,
    reset,
  };
}
