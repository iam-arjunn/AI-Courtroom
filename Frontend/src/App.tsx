import { useState, useCallback } from 'react';
import { ToastProvider, useToast } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { PromptInput } from './components/PromptInput';
import { PipelineStepper } from './components/PipelineStepper';
import VerdictCard from './components/VerdictCard';
import TranscriptDrawer from './components/TranscriptDrawer';
import { SettingsModal } from './components/SettingsModal';
import { HistorySidebar } from './components/HistorySidebar';
import { ClarificationPanel } from './components/ClarificationPanel';
import { useSettings } from './hooks/useSettings';
import { useHistory } from './hooks/useHistory';
import { useCourtroom } from './hooks/useCourtroom';
import type { ClarifyingAnswer, CourtCase } from './types/courtroom';

/** Inner app component that can access ToastProvider context. */
function AppContent() {
  const { settings, updateSettings, hasApiKey } = useSettings();
  const { cases, addCase, removeCase, clearHistory } = useHistory();
  const {
    state,
    progress,
    currentCase,
    error,
    clarifyingQuestions,
    submitCase,
    submitClarifyingAnswers,
    cancelCase,
    loadCase,
    reset,
  } = useCourtroom(settings);

  const { addToast } = useToast();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const isRunning =
    state === 'FRAMING' ||
    state === 'OPENING_ARGUMENTS' ||
    state === 'REBUTTALS' ||
    state === 'DELIBERATING';

  const isBusy = isRunning || state === 'CLARIFYING';

  /** Handle case submission with API key guard. */
  const handleSubmit = useCallback(
    async (prompt: string) => {
      if (!hasApiKey) {
        setSettingsOpen(true);
        addToast(
          'warning',
          'API Key Required',
          'Please enter your Google AI Studio API key in Settings to begin.',
        );
        return;
      }

      const trimmed = prompt.trim();
      if (!trimmed) {
        addToast(
          'warning',
          'Empty Prompt',
          'Please enter an idea or comparison to evaluate.',
        );
        return;
      }

      const result = await submitCase(trimmed);
      if (result) {
        addCase(result);
        addToast(
          'success',
          'Verdict Delivered',
          `Case "${result.framing.caseTitle}" decided.`,
        );
      }
    },
    [hasApiKey, submitCase, addCase, addToast],
  );

  /** Handle clarification submission. */
  const handleClarifySubmit = useCallback(
    (answers: ClarifyingAnswer[]) => {
      void submitClarifyingAnswers(answers);
      addToast(
        'info',
        'Context Received',
        'Your answers have been forwarded to the advocates.',
      );
    },
    [submitClarifyingAnswers, addToast],
  );

  /** Skip clarification and proceed without context. */
  const handleClarifySkip = useCallback(() => {
    void submitClarifyingAnswers([]);
    addToast(
      'info',
      'Clarification Skipped',
      'Proceeding with general arguments.',
    );
  }, [submitClarifyingAnswers, addToast]);

  /** Load a historical case. */
  const handleLoadCase = useCallback(
    (courtCase: CourtCase) => {
      loadCase(courtCase);
      setHistoryOpen(false);
      addToast(
        'info',
        'Case Loaded',
        `Reviewing "${courtCase.framing.caseTitle}".`,
      );
    },
    [loadCase, addToast],
  );

  /** Delete a case from history. */
  const handleDeleteCase = useCallback(
    (id: string) => {
      removeCase(id);
      addToast('info', 'Case Removed', 'The case has been removed from history.');
    },
    [removeCase, addToast],
  );

  return (
    <div className="min-h-screen bg-surface-950 flex flex-col">
      {/* ─── Top Navigation ─────────────────────────────────────── */}
      <TopBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
        hasApiKey={hasApiKey}
      />

      {/* ─── Main Content ───────────────────────────────────────── */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Hero / Input Area */}
        {(state === 'IDLE' || state === 'ERROR' || isBusy) && (
          <section className="animate-fade-in">
            <div className="text-center mb-6">
              {state === 'IDLE' && !currentCase && (
                <>
                  <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3 tracking-tight">
                    Present Your Case
                  </h1>
                  <p className="text-slate-400 text-lg max-w-2xl mx-auto">
                    Submit an idea for adversarial evaluation, or pit two options
                    head-to-head in a courtroom showdown. Advocates will research
                    real data to build their arguments.
                  </p>
                </>
              )}
            </div>
            <PromptInput
              onSubmit={(p) => void handleSubmit(p)}
              onCancel={cancelCase}
              isRunning={isBusy}
              disabled={false}
            />
          </section>
        )}

        {/* Error Display */}
        {state === 'ERROR' && error && (
          <div className="glass-panel border-rose-500/30 border-l-4 border-l-rose-500 p-4 animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="w-2 h-2 rounded-full bg-rose-500 mt-2 shrink-0" />
              <div>
                <p className="text-rose-300 font-medium text-sm">
                  Case Dismissed — Error
                </p>
                <p className="text-slate-300 text-sm mt-1">{error}</p>
                <button
                  type="button"
                  onClick={reset}
                  className="mt-3 text-sm text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors"
                >
                  Reset &amp; try again
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pipeline Progress Stepper */}
        <PipelineStepper progress={progress} isRunning={isBusy} />

        {/* Clarification Panel */}
        {state === 'CLARIFYING' && clarifyingQuestions.length > 0 && (
          <ClarificationPanel
            questions={clarifyingQuestions}
            onSubmit={handleClarifySubmit}
            onSkip={handleClarifySkip}
          />
        )}

        {/* Judge's Verdict Card */}
        {state === 'COMPLETED' && currentCase && (
          <section className="space-y-6 animate-fade-in">
            <VerdictCard
              verdict={currentCase.verdict}
              framing={currentCase.framing}
            />

            {/* Courtroom Transcript Drawer */}
            <TranscriptDrawer
              framing={currentCase.framing}
              clarifyingAnswers={currentCase.clarifyingAnswers}
              openingArguments={currentCase.openingArguments}
              rebuttals={currentCase.rebuttals}
            />

            {/* New Case Button */}
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={reset}
                className="btn-ghost text-sm flex items-center gap-2 border border-slate-700/50"
              >
                <span>⚖️</span>
                <span>Convene New Court</span>
              </button>
            </div>
          </section>
        )}
      </main>

      {/* ─── Footer ─────────────────────────────────────────────── */}
      <footer className="border-t border-slate-800/50 py-4 px-4 text-center">
        <p className="text-xs text-slate-500">
          AI-Courtroom — Multi-Agent Adversarial Reasoning Engine • Powered by
          LangChain + Google Gemini + Tavily
        </p>
      </footer>

      {/* ─── Modals & Drawers ───────────────────────────────────── */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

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
