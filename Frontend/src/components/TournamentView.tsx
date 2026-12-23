import React, { useState, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gavel,
  Loader2,
  MessageCircleQuestion,
  Play,
  Printer,
  Send,
  Square,
  Trophy,
} from 'lucide-react';
import type {
  MidTrialQuestion,
  TournamentVerdict,
  TrialResult,
  TurnEvent,
} from '../types/courtroom';

export interface TournamentViewProps {
  casePrompt?: string;
  totalTrials: number;
  activeTrialNumber: number | null;
  activeMatchup: { counsel1Name: string; counsel2Name: string } | null;
  liveTurns: TurnEvent[];
  trials: TrialResult[];
  activeStatus: string;
  pendingQuestion: MidTrialQuestion | null;
  verdict: TournamentVerdict | null;
  qaNotes: MidTrialQuestion[];
  isRunning: boolean;
  onSubmitAnswer: (questionId: string, answer: string) => void;
  onStop: () => void;
  onResume: () => void;
  onNewCase?: () => void;
}

export const TournamentView: React.FC<TournamentViewProps> = ({
  casePrompt,
  totalTrials,
  activeTrialNumber,
  activeMatchup,
  liveTurns,
  trials,
  activeStatus,
  pendingQuestion,
  verdict,
  qaNotes,
  isRunning,
  onSubmitAnswer,
  onStop,
  onResume,
  onNewCase,
}) => {
  const [answerText, setAnswerText] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [expandedTranscripts, setExpandedTranscripts] = useState<Record<number, boolean>>({});

  const toggleTranscript = (trialNumber: number): void => {
    setExpandedTranscripts((prev) => ({
      ...prev,
      [trialNumber]: !prev[trialNumber],
    }));
  };

  const handleAnswer = (skip = false): void => {
    if (!pendingQuestion) return;
    onSubmitAnswer(pendingQuestion.questionId, skip ? '' : answerText.trim());
    setAnswerText('');
  };

  const handleAnswerKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' && answerText.trim().length > 0) {
      e.preventDefault();
      handleAnswer(false);
    }
  };

  const effectiveTotalTrials = Math.max(
    totalTrials,
    verdict?.totalTrials ?? 0,
    trials.length,
  );
  const trialNumbers = Array.from(
    { length: effectiveTotalTrials },
    (_, i) => i + 1,
  );

  const displayQaNotes = verdict?.qaNotes && verdict.qaNotes.length > 0
    ? verdict.qaNotes
    : qaNotes;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 py-2 print:max-w-full print:space-y-4 print:p-0">
      {/* Case Prompt Header (visible during trials, verdict, and PDF export) */}
      {casePrompt && casePrompt.trim().length > 0 && (
        <div className="print-card rounded-2xl border border-indigo-500/25 border-l-4 border-l-indigo-500 bg-slate-900/70 px-5 py-4 print:border print:border-zinc-300 print:border-l-4 print:border-l-zinc-800 print:bg-zinc-50 print:rounded-none">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 mb-1 print:text-zinc-600">
            Case Prompt
          </div>
          <p className="text-sm sm:text-base font-medium text-white leading-relaxed print:text-black">
            {casePrompt}
          </p>
        </div>
      )}

      {/* Live Status Bar, Trial Pills & Controls */}
      <div className="glass-panel p-4 sm:p-5 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
            {isRunning && !pendingQuestion && (
              <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
            )}
            {pendingQuestion && (
              <MessageCircleQuestion className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            {!isRunning && verdict && (
              <Trophy className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{activeStatus}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop &amp; Interim Verdict</span>
              </button>
            )}
            {!isRunning && verdict?.canResume && (
              <button
                type="button"
                onClick={onResume}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Continue Remaining Trials</span>
              </button>
            )}
            {verdict && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Real-time Trial Pills */}
        {trialNumbers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-700/40">
            {trialNumbers.map((num) => {
              const completed = trials.find((t) => t.trialNumber === num);
              const isActive = isRunning && activeTrialNumber === num && !completed;
              return (
                <div
                  key={num}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    completed
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : isActive
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 animate-pulse'
                        : 'border-slate-700 bg-slate-900/60 text-slate-500'
                  }`}
                >
                  {completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : isActive ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Gavel className="w-3 h-3" />
                  )}
                  <span>
                    Trial {num}
                    {completed ? `: ${completed.winnerCandidate}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Mid-Trial On-Demand Question Card */}
      {pendingQuestion && (
        <div className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-5 shadow-xl space-y-3 animate-fade-in print:hidden">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
            <MessageCircleQuestion className="w-4 h-4" />
            <span>
              Mid-Trial Question • Trial {pendingQuestion.trialNumber}, Turn{' '}
              {pendingQuestion.turn} • {pendingQuestion.fromCounsel}
            </span>
          </div>
          <p className="text-base font-medium text-white">{pendingQuestion.question}</p>
          <p className="text-xs text-slate-300">
            <span className="text-slate-400">Why this matters:</span>{' '}
            {pendingQuestion.purpose}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row pt-1">
            <input
              type="text"
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              onKeyDown={handleAnswerKeyDown}
              autoFocus
              placeholder="Enter your answer..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
            <button
              type="button"
              onClick={() => handleAnswer(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Submit Answer</span>
            </button>
            <button
              type="button"
              onClick={() => handleAnswer(true)}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Live Current Trial Feed (while running) */}
      {isRunning && liveTurns.length > 0 && (
        <div className="glass-panel p-5 space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/40 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Live Courtroom Floor
              {activeTrialNumber ? ` — Trial ${activeTrialNumber}` : ''}
            </h3>
            {activeMatchup && (
              <span className="text-xs text-slate-400">
                {activeMatchup.counsel1Name} vs {activeMatchup.counsel2Name}
              </span>
            )}
          </div>
          <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
            {liveTurns.map((t, idx) => (
              <div
                key={`${t.trialNumber}-${t.turn}-${t.seat}-${String(idx)}`}
                className={`rounded-xl border p-3.5 text-sm ${
                  t.seat === 'c1'
                    ? 'border-indigo-500/30 bg-indigo-500/5'
                    : 'border-amber-500/30 bg-amber-500/5'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span className={t.seat === 'c1' ? 'text-indigo-300' : 'text-amber-300'}>
                    {t.speaker}
                  </span>
                  <span className="text-slate-500">
                    Turn {t.turn} / {t.turnsPerTrial}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed whitespace-pre-line">
                  {t.argument}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Points-First Executive Verdict (Primary Output & PDF Header) */}
      {verdict && (
        <div className="print-card rounded-2xl border border-slate-700 bg-slate-900/90 p-6 shadow-2xl space-y-5 print:rounded-none print:border print:border-zinc-300 print:bg-white print:text-black print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wider print:border print:border-zinc-400 print:bg-zinc-100 print:text-black ${
                  verdict.isPartial
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                {verdict.isPartial ? 'Interim Verdict' : 'Final Recommendation'}
              </span>
              <span className="text-xs text-slate-400 print:text-zinc-600">
                {verdict.completedTrials} of {verdict.totalTrials} trials completed
              </span>
            </div>
            <span className="text-xs font-medium text-slate-400 print:text-zinc-600">
              Chief Judge / The Court
            </span>
          </div>

          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white print:text-black">
              {verdict.championCandidate}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 print:text-zinc-600">
              Defended by {verdict.championCounsel}
            </p>
          </div>

          <p className="text-sm sm:text-base text-slate-200 leading-relaxed print:text-zinc-900">
            {verdict.executiveSummary}
          </p>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400 print:text-zinc-700">
              Key Decision Points
            </h3>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-100 print:text-black">
              {verdict.decisiveFactors.map((pt, i) => (
                <li key={i} className="leading-relaxed">
                  {pt}
                </li>
              ))}
            </ul>
          </div>

          {verdict.conditionsOrNextSteps.length > 0 && (
            <div className="border-t border-slate-800 pt-4 print:border-zinc-300">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400 print:text-zinc-700">
                Conditions &amp; Next Steps
              </h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300 print:text-zinc-900">
                {verdict.conditionsOrNextSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          )}

          {displayQaNotes.length > 0 && (
            <div className="border-t border-slate-800 pt-4 print:border-zinc-300">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400 print:text-zinc-700">
                Mid-Trial Q&amp;A Context
              </h3>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-300 print:text-zinc-900">
                {displayQaNotes.map((q) => (
                  <li
                    key={q.questionId}
                    className="rounded-lg bg-slate-800/50 border border-slate-700/40 p-2.5 print:bg-zinc-50 print:border-zinc-300"
                  >
                    <div className="font-semibold text-slate-200 print:text-black">
                      Trial {q.trialNumber}, Turn {q.turn} — {q.fromCounsel}:{' '}
                      <span className="font-normal">{q.question}</span>
                    </div>
                    <div className="mt-1 text-amber-300 print:text-black">
                      Answer: {q.answer?.trim() ? q.answer : '(Skipped by user)'}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Trial Details & Scoring Record */}
      {trials.length > 0 && (
        <div className="print-card rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 print:border-zinc-300 print:bg-white">
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-200 hover:text-white cursor-pointer print:text-black"
          >
            <span>Trial Details &amp; Scoring Record ({trials.length})</span>
            <span className="print:hidden">
              {showDetails ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          <div
            className={`mt-4 space-y-4 ${
              showDetails ? 'block' : 'hidden print:block'
            }`}
          >
            {trials.map((t) => (
              <div
                key={t.trialNumber}
                className="print-avoid-break rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3 print:border-zinc-300 print:bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 print:border-zinc-300">
                  <div className="text-sm font-semibold text-white print:text-black">
                    Trial {t.trialNumber}: {t.counsel1Name} ({t.scoreCounsel1.toFixed(1)}) vs{' '}
                    {t.counsel2Name} ({t.scoreCounsel2.toFixed(1)})
                  </div>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 print:bg-zinc-100 print:border print:border-zinc-400 print:text-black">
                    Winner: {t.winnerCandidate}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed print:text-zinc-900">
                  {t.judgeReasoning}
                </p>

                {t.keyPoints.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1 print:text-zinc-700">
                      Trial Key Points
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-200 print:text-black">
                      {t.keyPoints.map((kp, i) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {t.transcript.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleTranscript(t.trialNumber)}
                      className="cursor-pointer text-xs font-semibold text-indigo-400 hover:text-indigo-300 print:text-black"
                    >
                      {expandedTranscripts[t.trialNumber] ? 'Hide' : 'Show'} Full Turn-by-Turn Transcript ({t.transcript.length} entries)
                    </button>
                    <div
                      className={`mt-2 space-y-2 ${
                        expandedTranscripts[t.trialNumber] ? 'block' : 'hidden print:block'
                      }`}
                    >
                      {t.transcript.map((entry, idx) => (
                        <div
                          key={`${t.trialNumber}-${entry.turn}-${entry.seat}-${String(idx)}`}
                          className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs print:border-zinc-300 print:bg-zinc-50"
                        >
                          <div className="font-semibold text-slate-200 mb-0.5 print:text-black">
                            {entry.speaker} — Turn {entry.turn}
                          </div>
                          <p className="text-slate-300 leading-relaxed whitespace-pre-line print:text-zinc-900">
                            {entry.argument}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {t.sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80 print:border-zinc-300">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 print:text-zinc-700">
                      Web Citations
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {t.sources.map((s, idx) => (
                        <a
                          key={`${s.url}-${String(idx)}`}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-sky-400 underline hover:text-sky-300 print:text-blue-700"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{s.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Case Action */}
      {!isRunning && verdict && onNewCase && (
        <div className="flex justify-center pt-2 print:hidden">
          <button
            type="button"
            onClick={onNewCase}
            className="btn-ghost text-sm inline-flex items-center gap-2 border border-slate-700/50 cursor-pointer"
          >
            <Gavel className="w-4 h-4" />
            <span>Convene New Tournament</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default TournamentView;
