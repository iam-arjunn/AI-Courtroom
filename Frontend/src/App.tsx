import { useState, useCallback, useRef } from 'react';
import { ToastProvider, useToast } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { PromptInput } from './components/PromptInput';
import { PlanPreviewModal } from './components/PlanPreviewModal';
import { TournamentView } from './components/TournamentView';
import VerdictCard from './components/VerdictCard';
import TranscriptDrawer from './components/TranscriptDrawer';
import { SettingsModal } from './components/SettingsModal';
import { HistorySidebar } from './components/HistorySidebar';
import { useSettings } from './hooks/useSettings';
import { useHistory } from './hooks/useHistory';
import {
  answerTournamentQuestion,
  planTournament,
  resumeTournament,
  stopTournament,
  streamTournament,
  type TournamentSSECallbacks,
} from './services/api';
import {
  isTournamentHistoryRecord,
  type CourtCase,
  type HistoryEntry,
  type MidTrialQuestion,
  type PrePlanQuestion,
  type TournamentVerdict,
  type TrialPlan,
  type TrialResult,
  type TurnEvent,
} from './types/courtroom';

type ViewMode = 'IDLE' | 'TOURNAMENT' | 'LEGACY_HISTORY';

/** Inner app component that can access ToastProvider context. */
function AppContent() {
  const { settings, updateSettings, hasApiKey } = useSettings();
  const { cases, addCase, removeCase, clearHistory } = useHistory();
  const { addToast } = useToast();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [replanMode, setReplanMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Tournament state
  const [viewMode, setViewMode] = useState<ViewMode>('IDLE');
  const [activePrompt, setActivePrompt] = useState('');
  const [activeExtraContext, setActiveExtraContext] = useState('');
  const [prePlanQuestions, setPrePlanQuestions] = useState<PrePlanQuestion[]>([]);
  const [prePlanRationale, setPrePlanRationale] = useState('');
  const [prePlanAnswers, setPrePlanAnswers] = useState<Record<string, string>>({});
  const [isPlanning, setIsPlanning] = useState(false);
  const [plan, setPlan] = useState<TrialPlan | null>(null);
  const [planModalOpen, setPlanModalOpen] = useState(false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [activeStatus, setActiveStatus] = useState('');
  const [activeTrialNumber, setActiveTrialNumber] = useState<number | null>(null);
  const [activeMatchup, setActiveMatchup] = useState<{
    counsel1Name: string;
    counsel2Name: string;
  } | null>(null);
  const [liveTurns, setLiveTurns] = useState<TurnEvent[]>([]);
  const [trials, setTrials] = useState<TrialResult[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState<MidTrialQuestion | null>(null);
  const [qaNotes, setQaNotes] = useState<MidTrialQuestion[]>([]);
  const [verdict, setVerdict] = useState<TournamentVerdict | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Legacy history viewer
  const [loadedLegacyCase, setLoadedLegacyCase] = useState<CourtCase | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activePromptRef = useRef<string>('');

  const buildSSECallbacks = useCallback((): TournamentSSECallbacks => ({
    onInvalidCase: (msg) => {
      setIsRunning(false);
      setViewMode('IDLE');
      setErrorMessage(msg);
      addToast('warning', 'Invalid Case', msg);
    },
    onTrialStart: (data) => {
      setSessionId(data.sessionId);
      setActiveTrialNumber(data.trialNumber);
      setActiveMatchup({
        counsel1Name: data.counsel1Name,
        counsel2Name: data.counsel2Name,
      });
      setLiveTurns([]);
      setActiveStatus(data.message);
    },
    onAskUser: (data) => {
      setSessionId(data.sessionId);
      setPendingQuestion({
        questionId: data.questionId,
        trialNumber: data.trialNumber,
        turn: data.turn,
        fromCounsel: data.fromCounsel,
        question: data.question,
        purpose: data.purpose,
      });
      setActiveStatus(
        `Paused for input — ${data.fromCounsel} asked a question (Trial ${data.trialNumber}, Turn ${data.turn}).`,
      );
    },
    onQuestionAnswered: (data) => {
      setPendingQuestion(null);
      setQaNotes((prev) => {
        if (prev.some((q) => q.questionId === data.questionId)) return prev;
        return [...prev, data];
      });
      setActiveStatus(`Context received. Resuming Trial ${data.trialNumber}...`);
    },
    onTurn: (data) => {
      setLiveTurns((prev) => [...prev, data]);
      setActiveStatus(
        `Trial ${data.trialNumber} of ${data.totalTrials} — ${data.speaker} (Turn ${data.turn}/${data.turnsPerTrial})`,
      );
    },
    onJudging: (data) => {
      setActiveStatus(data.message);
    },
    onTrialComplete: (trial) => {
      setTrials((prev) => {
        if (prev.some((t) => t.trialNumber === trial.trialNumber)) return prev;
        return [...prev, trial];
      });
      setLiveTurns([]);
      setActiveStatus(
        `Trial ${trial.trialNumber} complete — Winner: ${trial.winnerCandidate}`,
      );
    },
    onPausedVerdict: (data) => {
      setIsRunning(false);
      setPendingQuestion(null);
      setSessionId(data.sessionId);
      setVerdict(data);
      setTrials(data.trials);
      setQaNotes(data.qaNotes);
      setActiveStatus(
        `Paused after ${data.completedTrials} of ${data.totalTrials} trials — Interim verdict ready.`,
      );
      addCase({
        id: data.sessionId,
        kind: 'TOURNAMENT',
        userPrompt: activePromptRef.current || data.championCandidate,
        verdict: data,
        createdAt: new Date().toISOString(),
      });
      addToast('info', 'Tournament Paused', 'Interim verdict generated from completed trials.');
    },
    onComplete: (data) => {
      setIsRunning(false);
      setPendingQuestion(null);
      setSessionId(data.sessionId);
      setVerdict(data);
      setTrials(data.trials);
      setQaNotes(data.qaNotes);
      setActiveStatus(`Tournament complete — Champion: ${data.championCandidate}`);
      addCase({
        id: data.sessionId,
        kind: 'TOURNAMENT',
        userPrompt: activePromptRef.current || data.championCandidate,
        verdict: data,
        createdAt: new Date().toISOString(),
      });
      addToast('success', 'Verdict Delivered', `Champion: ${data.championCandidate}`);
    },
    onError: (msg) => {
      setIsRunning(false);
      setPendingQuestion(null);
      setErrorMessage(msg);
      setActiveStatus('Tournament interrupted by error.');
      addToast('error', 'Tournament Error', msg);
    },
  }), [addCase, addToast]);

  /** Step 1: Validate prompt & run 4th Agent (Planner) for pre-flight preview. */
  const runPlan = useCallback(
    async (
      promptText: string,
      options?: {
        extraContext?: string;
        skipClarification?: boolean;
        limitsOverride?: {
          maxTrials: number;
          maxTurnsPerTrial: number;
          tokenLimit: number;
        };
      },
    ) => {
      if (!hasApiKey) {
        setReplanMode(false);
        setSettingsOpen(true);
        addToast(
          'warning',
          'API Key Required',
          'Please enter your Google AI Studio API key in Settings to begin.',
        );
        return;
      }

      const trimmed = promptText.trim();
      if (!trimmed) {
        addToast('warning', 'Empty Prompt', 'Please enter a decision or comparison.');
        return;
      }

      const nextExtraContext = options?.extraContext ?? '';
      const skipClarification = options?.skipClarification ?? false;
      const effectiveMaxTrials = options?.limitsOverride?.maxTrials ?? settings.maxTrials;
      const effectiveMaxTurns = options?.limitsOverride?.maxTurnsPerTrial ?? settings.maxTurnsPerTrial;
      const effectiveTokenLimit = options?.limitsOverride?.tokenLimit ?? settings.tokenLimit;

      activePromptRef.current = trimmed;
      setActivePrompt(trimmed);
      setActiveExtraContext(nextExtraContext);
      setErrorMessage(null);
      setIsPlanning(true);
      try {
        const result = await planTournament(
          {
            prompt: trimmed,
            geminiApiKey: settings.apiKey,
            model: settings.model,
            maxTrials: effectiveMaxTrials,
            maxTurnsPerTrial: effectiveMaxTurns,
            tokenLimit: effectiveTokenLimit,
            extraContext: nextExtraContext,
            skipClarification,
          },
          settings.backendUrl,
        );

        if (
          result.needsClarification &&
          result.clarifyingQuestions &&
          result.clarifyingQuestions.length > 0
        ) {
          setPrePlanQuestions(result.clarifyingQuestions);
          setPrePlanRationale(result.rationale || '');
          const initAnswers: Record<string, string> = {};
          for (const q of result.clarifyingQuestions) {
            initAnswers[q.id] = '';
          }
          setPrePlanAnswers(initAnswers);
          setPlan(null);
          setPlanModalOpen(false);
          addToast(
            'info',
            'Quick Context Needed',
            'Please answer these details so we select the right local candidates.',
          );
          return;
        }

        setPrePlanQuestions([]);
        setPrePlanRationale('');
        setPlan(result);
        setPlanModalOpen(true);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to plan tournament.';
        setErrorMessage(msg);
        addToast('warning', 'Case Planning Failed', msg);
      } finally {
        setIsPlanning(false);
      }
    },
    [hasApiKey, settings, addToast],
  );

  const handleSubmitPrePlanAnswers = useCallback(() => {
    const contextLines: string[] = [];
    for (const q of prePlanQuestions) {
      const ans = (prePlanAnswers[q.id] ?? '').trim();
      if (ans) {
        contextLines.push(`Q: ${q.question}\nA: ${ans}`);
      }
    }
    const combined = contextLines.join('\n');
    void runPlan(activePrompt, {
      extraContext: combined,
      skipClarification: true,
    });
  }, [prePlanQuestions, prePlanAnswers, activePrompt, runPlan]);

  /** Step 2: Start King-of-the-Hill Tournament SSE stream. */
  const handleStartTournament = useCallback(async () => {
    if (!plan || !activePrompt) return;
    setPlanModalOpen(false);
    setViewMode('TOURNAMENT');
    setLoadedLegacyCase(null);
    setIsRunning(true);
    setErrorMessage(null);
    setSessionId(null);
    setVerdict(null);
    setTrials([]);
    setLiveTurns([]);
    setQaNotes([]);
    setPendingQuestion(null);
    setActiveTrialNumber(1);
    setActiveMatchup(null);
    setActiveStatus('Convening King-of-the-Hill tournament...');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamTournament(
        {
          prompt: activePrompt,
          geminiApiKey: settings.apiKey,
          tavilyApiKey: settings.tavilyApiKey,
          model: settings.model,
          advocateTemperature: settings.advocateTemperature,
          judgeTemperature: settings.judgeTemperature,
          maxTrials: settings.maxTrials,
          maxTurnsPerTrial: settings.maxTurnsPerTrial,
          tokenLimit: settings.tokenLimit,
          allowMidTrialQuestions: settings.allowMidTrialQuestions,
          maxQuestionsPerTrial: settings.maxQuestionsPerTrial,
          extraContext: activeExtraContext,
          plan,
        },
        settings.backendUrl,
        buildSSECallbacks(),
        controller.signal,
      );
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Stream connection failed.';
      setIsRunning(false);
      setErrorMessage(msg);
      addToast('error', 'Connection Error', msg);
    }
  }, [plan, activePrompt, activeExtraContext, settings, buildSSECallbacks, addToast]);

  /** Mid-trial Q&A answer or skip handler. */
  const handleSubmitAnswer = useCallback(
    async (questionId: string, answer: string) => {
      if (!sessionId) return;
      try {
        await answerTournamentQuestion(
          sessionId,
          questionId,
          answer,
          settings.backendUrl,
        );
        setPendingQuestion(null);
        addToast(
          'info',
          answer ? 'Answer Submitted' : 'Question Skipped',
          'Returning the floor to counsel...',
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to submit answer.';
        addToast('error', 'Answer Failed', msg);
      }
    },
    [sessionId, settings.backendUrl, addToast],
  );

  /** Stop tournament cleanly and trigger interim verdict. */
  const handleStop = useCallback(async () => {
    if (!sessionId) {
      abortRef.current?.abort();
      setIsRunning(false);
      return;
    }
    setActiveStatus('Stopping after current step & preparing interim verdict...');
    try {
      await stopTournament(sessionId, settings.backendUrl);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to stop tournament.';
      addToast('error', 'Stop Failed', msg);
    }
  }, [sessionId, settings.backendUrl, addToast]);

  /** Resume paused tournament from next_trial. */
  const handleResume = useCallback(async () => {
    if (!sessionId) return;
    setIsRunning(true);
    setVerdict(null);
    setErrorMessage(null);
    setActiveStatus('Resuming remaining tournament trials...');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await resumeTournament(
        sessionId,
        settings.backendUrl,
        buildSSECallbacks(),
        controller.signal,
      );
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Failed to resume tournament.';
      setIsRunning(false);
      setErrorMessage(msg);
      addToast('error', 'Resume Failed', msg);
    }
  }, [sessionId, settings.backendUrl, buildSSECallbacks, addToast]);

  /** Inline adjust limits & re-plan without ever closing PlanPreviewModal. */
  const handleReplanWithLimits = useCallback(
    (limits: { maxTrials: number; maxTurnsPerTrial: number; tokenLimit: number }) => {
      updateSettings(limits);
      if (activePrompt) {
        void runPlan(activePrompt, {
          extraContext: activeExtraContext,
          skipClarification: true,
          limitsOverride: limits,
        });
      }
    },
    [updateSettings, activePrompt, activeExtraContext, runPlan],
  );

  const handleSaveAndReplan = useCallback(() => {
    setSettingsOpen(false);
    setReplanMode(false);
    if (activePrompt) {
      void runPlan(activePrompt, {
        extraContext: activeExtraContext,
        skipClarification: true,
      });
    }
  }, [activePrompt, activeExtraContext, runPlan]);

  /** Reset to clean IDLE state. */
  const handleReset = useCallback(() => {
    abortRef.current?.abort();
    setViewMode('IDLE');
    setIsRunning(false);
    setIsPlanning(false);
    setActiveExtraContext('');
    setPrePlanQuestions([]);
    setPrePlanRationale('');
    setPrePlanAnswers({});
    setPlan(null);
    setPlanModalOpen(false);
    setSessionId(null);
    setActiveTrialNumber(null);
    setActiveMatchup(null);
    setLiveTurns([]);
    setTrials([]);
    setPendingQuestion(null);
    setQaNotes([]);
    setVerdict(null);
    setErrorMessage(null);
    setLoadedLegacyCase(null);
    setActiveStatus('');
  }, []);

  /** Load a saved tournament or legacy case from HistorySidebar. */
  const handleLoadCase = useCallback(
    (entry: HistoryEntry) => {
      abortRef.current?.abort();
      setHistoryOpen(false);
      setErrorMessage(null);
      setIsRunning(false);
      setPendingQuestion(null);

      if (isTournamentHistoryRecord(entry)) {
        activePromptRef.current = entry.userPrompt;
        setActivePrompt(entry.userPrompt);
        setLoadedLegacyCase(null);
        setSessionId(entry.verdict.sessionId);
        setVerdict(entry.verdict);
        setTrials(entry.verdict.trials);
        setQaNotes(entry.verdict.qaNotes);
        setLiveTurns([]);
        setActiveTrialNumber(null);
        setActiveMatchup(null);
        setActiveStatus(
          entry.verdict.isPartial
            ? `Loaded interim verdict (${entry.verdict.completedTrials}/${entry.verdict.totalTrials} trials) — Leader: ${entry.verdict.championCandidate}`
            : `Loaded verdict — Champion: ${entry.verdict.championCandidate}`,
        );
        setViewMode('TOURNAMENT');
        addToast(
          'info',
          'Tournament Loaded',
          `Reviewing "${entry.userPrompt.slice(0, 60)}${entry.userPrompt.length > 60 ? '...' : ''}".`,
        );
        return;
      }

      setLoadedLegacyCase(entry);
      setViewMode('LEGACY_HISTORY');
      addToast(
        'info',
        'Case Loaded',
        `Reviewing "${entry.framing.caseTitle}".`,
      );
    },
    [addToast],
  );

  const handleDeleteCase = useCallback(
    (id: string) => {
      removeCase(id);
      addToast('info', 'Case Removed', 'The case has been removed from history.');
    },
    [removeCase, addToast],
  );

  return (
    <div className="min-h-screen bg-surface-950 flex flex-col print:bg-white">
      <div className="print:hidden">
        <TopBar
          onOpenSettings={() => {
            setReplanMode(false);
            setSettingsOpen(true);
          }}
          onOpenHistory={() => setHistoryOpen(true)}
          hasApiKey={hasApiKey}
        />
      </div>

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-8 print:max-w-full print:px-0 print:py-0 print:space-y-4">
        {/* Clean Hero / Input Area */}
        {viewMode === 'IDLE' && (
          <section className="animate-fade-in print:hidden">
            <div className="text-center mb-6">
              <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3 tracking-tight">
                Present Your Case
              </h1>
              <p className="text-slate-400 text-base sm:text-lg max-w-2xl mx-auto">
                Enter any decision, dilemma, or comparison. Our Trial Strategist
                plans a King-of-the-Hill tournament where counsels research live
                sources, ask you clarifying context mid-trial, and debate before
                the Chief Judge.
              </p>
            </div>
            <PromptInput
              onSubmit={(p) => void runPlan(p)}
              onCancel={() => void handleStop()}
              isRunning={isRunning}
              isPlanning={isPlanning}
              disabled={false}
            />

            {/* Pre-Plan Scope Clarification Card (e.g., Country / Market) */}
            {prePlanQuestions.length > 0 && !isPlanning && (
              <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 sm:p-6 shadow-xl space-y-4 animate-fade-in">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Before Selecting Candidates
                  </div>
                  <p className="mt-1 text-sm text-slate-200">
                    {prePlanRationale ||
                      'Please share a quick detail so the Trial Strategist picks relevant candidates for your exact situation.'}
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmitPrePlanAnswers();
                  }}
                  className="space-y-3"
                >
                  {prePlanQuestions.map((q, idx) => (
                    <div key={q.id} className="space-y-1">
                      <label
                        htmlFor={`preplan-${q.id}`}
                        className="text-sm font-medium text-white block"
                      >
                        {idx + 1}. {q.question}
                      </label>
                      {q.purpose && (
                        <p className="text-xs text-slate-400">{q.purpose}</p>
                      )}
                      <input
                        id={`preplan-${q.id}`}
                        type="text"
                        autoFocus={idx === 0}
                        value={prePlanAnswers[q.id] ?? ''}
                        onChange={(e) =>
                          setPrePlanAnswers((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }))
                        }
                        placeholder="Type your answer..."
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                      />
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-500/20">
                    <button
                      type="button"
                      onClick={() =>
                        void runPlan(activePrompt, {
                          extraContext: '',
                          skipClarification: true,
                        })
                      }
                      className="text-xs text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
                    >
                      Skip &amp; plan anyway
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
                    >
                      Continue to Plan
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>
        )}

        {/* Validation / Error Banner */}
        {errorMessage && (
          <div className="glass-panel border-rose-500/30 border-l-4 border-l-rose-500 p-4 animate-fade-in print:hidden">
            <div className="flex items-start gap-3">
              <div className="w-2 h-2 rounded-full bg-rose-500 mt-2 shrink-0" />
              <div className="flex-1">
                <p className="text-rose-300 font-medium text-sm">
                  Court Clerk Notice
                </p>
                <p className="text-slate-200 text-sm mt-1">{errorMessage}</p>
                {viewMode !== 'IDLE' && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="mt-3 text-sm text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors cursor-pointer"
                  >
                    Start over
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active / Completed Tournament View */}
        {viewMode === 'TOURNAMENT' && (
          <TournamentView
            casePrompt={activePrompt}
            totalTrials={plan?.numTrials ?? verdict?.totalTrials ?? 0}
            activeTrialNumber={activeTrialNumber}
            activeMatchup={activeMatchup}
            liveTurns={liveTurns}
            trials={trials}
            activeStatus={activeStatus}
            pendingQuestion={pendingQuestion}
            verdict={verdict}
            qaNotes={qaNotes}
            isRunning={isRunning}
            onSubmitAnswer={(qId, ans) => void handleSubmitAnswer(qId, ans)}
            onStop={() => void handleStop()}
            onResume={() => void handleResume()}
            onNewCase={handleReset}
          />
        )}

        {/* Saved Legacy History Case Viewer */}
        {viewMode === 'LEGACY_HISTORY' && loadedLegacyCase && (
          <section className="space-y-6 animate-fade-in">
            {loadedLegacyCase.userPrompt && (
              <div className="print-card rounded-2xl border border-indigo-500/25 border-l-4 border-l-indigo-500 bg-slate-900/70 px-5 py-4 print:border print:border-zinc-300 print:border-l-4 print:border-l-zinc-800 print:bg-zinc-50 print:rounded-none">
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 mb-1 print:text-zinc-600">
                  Case Prompt
                </div>
                <p className="text-sm sm:text-base font-medium text-white leading-relaxed print:text-black">
                  {loadedLegacyCase.userPrompt}
                </p>
              </div>
            )}
            <VerdictCard
              verdict={loadedLegacyCase.verdict}
              framing={loadedLegacyCase.framing}
            />
            <TranscriptDrawer
              framing={loadedLegacyCase.framing}
              clarifyingAnswers={loadedLegacyCase.clarifyingAnswers}
              openingArguments={loadedLegacyCase.openingArguments}
              rebuttals={loadedLegacyCase.rebuttals}
            />
            <div className="flex justify-center pt-4 print:hidden">
              <button
                type="button"
                onClick={handleReset}
                className="btn-ghost text-sm inline-flex items-center gap-2 border border-slate-700/50 cursor-pointer"
              >
                <span>⚖️</span>
                <span>Back to New Tournament</span>
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-800/50 py-4 px-4 text-center print:hidden">
        <p className="text-xs text-slate-500">
          AI-Courtroom — King-of-the-Hill Multi-Agent Decision Engine • Powered
          by LangChain + Google Gemini + Tavily
        </p>
      </footer>

      {/* Pre-Flight Tournament Plan Modal */}
      {plan && (
        <PlanPreviewModal
          plan={plan}
          isOpen={planModalOpen}
          isReplanning={isPlanning}
          tokenLimit={settings.tokenLimit}
          maxTrials={settings.maxTrials}
          maxTurnsPerTrial={settings.maxTurnsPerTrial}
          onStart={() => void handleStartTournament()}
          onReplanWithLimits={handleReplanWithLimits}
          onClose={() => setPlanModalOpen(false)}
        />
      )}

      {/* Centralized BYOK & Tournament Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          setReplanMode(false);
        }}
        settings={settings}
        onUpdateSettings={updateSettings}
        replanMode={replanMode}
        onSaveAndReplan={handleSaveAndReplan}
      />

      {/* History Sidebar */}
      <HistorySidebar
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        cases={cases}
        onLoadCase={handleLoadCase}
        onDeleteCase={handleDeleteCase}
        onClearHistory={clearHistory}
      />
    </div>
  );
}

/** Root App component with providers and error boundary. */
export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </ErrorBoundary>
  );
}
