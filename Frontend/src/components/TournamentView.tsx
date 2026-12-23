import React, { useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  MessageSquare,
  Play,
  Printer,
  RotateCcw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type {
  FactCheckResult,
  MidTrialQuestion,
  TournamentVerdict,
  TrialResult,
  TurnEvent,
} from '../types/courtroom';

const VerificationBadge: React.FC<{ verification?: FactCheckResult | null }> = ({
  verification,
}) => {
  if (!verification) return null;
  const config =
    verification.status === 'VERIFIED'
      ? {
          label: 'Verified',
          className:
            'border-emerald-500/30 bg-emerald-500/5 text-emerald-400 print:border-zinc-500 print:text-black',
          Icon: ShieldCheck,
        }
      : verification.status === 'PARTIAL'
        ? {
            label: 'Partial',
            className:
              'border-amber-500/30 bg-amber-500/5 text-amber-300 print:border-zinc-500 print:text-black',
            Icon: AlertTriangle,
          }
        : {
            label: 'Unverified',
            className:
              'border-zinc-800 bg-zinc-900/60 text-zinc-500 print:border-zinc-400 print:text-zinc-700',
            Icon: HelpCircle,
          };
  const { Icon } = config;
  return (
    <div className="mt-2.5 pt-2 border-t border-zinc-800/70 space-y-1 print:border-zinc-200">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${config.className}`}
        >
          <Icon className="w-2.5 h-2.5" strokeWidth={2} />
          <span>{config.label}</span>
        </span>
        {verification.note && (
          <span className="text-[11px] text-zinc-500 print:text-zinc-700">
            {verification.note}
          </span>
        )}
      </div>
      {verification.flaggedClaims && verification.flaggedClaims.length > 0 && (
        <ul className="list-disc pl-4 text-[11px] text-amber-300/80 print:text-zinc-800">
          {verification.flaggedClaims.map((fc, i) => (
            <li key={i}>{fc}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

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
  tokensUsed?: number;
  estimatedTokens?: number;
  tokenLimit?: number;
  canRetry?: boolean;
  onRetry?: () => void;
  onSubmitAnswer: (questionId: string, answer: string) => void;
  onStop: () => void;
  onResume: () => void;
  onNewCase?: () => void;
}

function buildMarkdownReport(
  casePrompt: string | undefined,
  verdict: TournamentVerdict,
  trials: TrialResult[],
  qaNotes: MidTrialQuestion[],
): string {
  const lines: string[] = [];
  lines.push(`# AI-Courtroom — ${verdict.isPartial ? 'Interim Verdict' : 'Final Verdict'}`);
  lines.push('');
  if (casePrompt?.trim()) {
    lines.push(`**Case Prompt:** ${casePrompt.trim()}`);
    lines.push('');
  }
  lines.push(`**Winner:** ${verdict.championCandidate} (${verdict.championCounsel})`);
  lines.push(`**Trials Completed:** ${verdict.completedTrials} / ${verdict.totalTrials}`);
  if (verdict.tokensUsed && verdict.tokensUsed > 0) {
    lines.push(`**Tokens Used:** ${verdict.tokensUsed.toLocaleString()}`);
  }
  lines.push('');
  lines.push('## Executive Summary');
  lines.push(verdict.executiveSummary);
  lines.push('');
  lines.push('## Key Decision Points');
  for (const pt of verdict.decisiveFactors) {
    lines.push(`- ${pt}`);
  }
  if (verdict.conditionsOrNextSteps.length > 0) {
    lines.push('');
    lines.push('## Conditions & Next Steps');
    for (const step of verdict.conditionsOrNextSteps) {
      lines.push(`- ${step}`);
    }
  }
  if (qaNotes.length > 0) {
    lines.push('');
    lines.push('## Mid-Trial Q&A Context');
    for (const q of qaNotes) {
      lines.push(
        `- **Trial ${q.trialNumber}, Turn ${q.turn} (${q.fromCounsel}):** ${q.question} → ${
          q.answer?.trim() ? q.answer : '(Skipped)'
        }`,
      );
    }
  }
  if (trials.length > 0) {
    lines.push('');
    lines.push('## Trial Details & Scoring Record');
    for (const t of trials) {
      lines.push('');
      lines.push(
        `### Trial ${t.trialNumber}: ${t.counsel1Name} (${t.scoreCounsel1.toFixed(1)}) vs ${t.counsel2Name} (${t.scoreCounsel2.toFixed(1)})`,
      );
      lines.push(
        `**Winner:** ${t.winnerCandidate}${
          t.voteTally
            ? ` (${t.unanimous ? 'Unanimous' : 'Majority'} ${t.voteTally})`
            : ''
        }`,
      );
      lines.push('');
      lines.push(t.judgeReasoning);
      if (t.juryVotes && t.juryVotes.length > 0) {
        lines.push('');
        lines.push('**Jury Panel Votes:**');
        for (const v of t.juryVotes) {
          lines.push(
            `- **${v.judgeRole}** → ${v.winnerCandidate} (${v.scoreCounsel1.toFixed(1)} vs ${v.scoreCounsel2.toFixed(1)}): ${v.rationale}`,
          );
        }
      }
      if (t.keyPoints.length > 0) {
        lines.push('');
        for (const kp of t.keyPoints) {
          lines.push(`- ${kp}`);
        }
      }
      if (t.transcript.length > 0) {
        lines.push('');
        lines.push('**Transcript:**');
        for (const entry of t.transcript) {
          const checkTag = entry.verification
            ? ` [${entry.verification.status}: ${entry.verification.note}]`
            : '';
          lines.push(`- **${entry.speaker} (Turn ${entry.turn}):** ${entry.argument}${checkTag}`);
        }
      }
      if (t.sources.length > 0) {
        lines.push('');
        lines.push('**Web Citations:**');
        for (const s of t.sources) {
          lines.push(`- [${s.title}](${s.url})`);
        }
      }
    }
  }
  return lines.join('\n');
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
  tokensUsed = 0,
  estimatedTokens = 0,
  tokenLimit = 0,
  canRetry = false,
  onRetry,
  onSubmitAnswer,
  onStop,
  onResume,
  onNewCase,
}) => {
  const [answerText, setAnswerText] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [copied, setCopied] = useState(false);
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

  const displayQaNotes =
    verdict?.qaNotes && verdict.qaNotes.length > 0 ? verdict.qaNotes : qaNotes;

  const handleCopySummary = async (): Promise<void> => {
    if (!verdict) return;
    const summaryText = [
      casePrompt ? `Case: ${casePrompt}` : '',
      `${verdict.isPartial ? 'Interim Leader' : 'Final Recommendation'}: ${verdict.championCandidate}`,
      verdict.executiveSummary,
      '',
      'Key Decision Points:',
      ...verdict.decisiveFactors.map((p) => `- ${p}`),
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleExportMarkdown = (): void => {
    if (!verdict) return;
    const md = buildMarkdownReport(casePrompt, verdict, trials, displayQaNotes);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-courtroom-${verdict.sessionId || 'report'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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

  const effectiveTokensUsed = Math.max(tokensUsed, verdict?.tokensUsed ?? 0);
  const effectiveEstTokens = Math.max(estimatedTokens, verdict?.estimatedTokens ?? 0);
  const meterCap = tokenLimit > 0 ? tokenLimit : effectiveEstTokens;
  const meterPct = meterCap > 0 ? Math.min(100, (effectiveTokensUsed / meterCap) * 100) : 0;
  const showTokenMeter = effectiveTokensUsed > 0 || effectiveEstTokens > 0;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 print:max-w-full print:space-y-4 print:p-0">
      {/* Docket Header (Case Prompt) */}
      {casePrompt && casePrompt.trim().length > 0 && (
        <div className="print-card border-b border-zinc-800 pb-4 print:border-zinc-300">
          <div className="label-eyebrow mb-1.5 print:text-zinc-600">Case Docket</div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-100 leading-snug print:text-black">
            {casePrompt}
          </h1>
        </div>
      )}

      {/* Compact Operations Bar: Status, Token Meter, Trial Progress & Exports */}
      <div className="rounded-xl border border-zinc-800 bg-[#111113] p-4 space-y-3.5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-zinc-200 min-w-0">
            {isRunning && !pendingQuestion && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
            )}
            {pendingQuestion && (
              <MessageSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            {!isRunning && verdict && (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <span className="font-medium truncate">{activeStatus}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isRunning && (
              <button
                type="button"
                onClick={onStop}
                className="btn-danger inline-flex items-center gap-1.5 py-1.5 px-3 text-xs cursor-pointer"
              >
                <Square className="w-3 h-3" />
                <span>Stop</span>
              </button>
            )}
            {!isRunning && canRetry && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-primary inline-flex items-center gap-1.5 py-1.5 px-3 text-xs cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry Trial</span>
              </button>
            )}
            {!isRunning && verdict?.canResume && (
              <button
                type="button"
                onClick={onResume}
                className="btn-primary inline-flex items-center gap-1.5 py-1.5 px-3 text-xs cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>Continue Trials</span>
              </button>
            )}
            {verdict && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="btn-secondary inline-flex items-center gap-1.5 py-1.5 px-2.5 text-xs cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="btn-secondary inline-flex items-center gap-1.5 py-1.5 px-2.5 text-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-secondary inline-flex items-center gap-1.5 py-1.5 px-2.5 text-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-zinc-400" />
                  <span>PDF</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Trial Steps + Token Budget Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {trialNumbers.map((num) => {
              const completed = trials.find((t) => t.trialNumber === num);
              const isActive = isRunning && activeTrialNumber === num && !completed;
              return (
                <span
                  key={num}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium tabular ${
                    completed
                      ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
                      : isActive
                        ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                        : 'border-zinc-800/80 bg-transparent text-zinc-600'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      completed
                        ? 'bg-emerald-500'
                        : isActive
                          ? 'bg-zinc-100'
                          : 'bg-zinc-700'
                    }`}
                  />
                  <span>Trial {num}</span>
                </span>
              );
            })}
          </div>

          {showTokenMeter && (
            <div className="flex items-center gap-2.5 text-[11px] font-mono tabular text-zinc-500 shrink-0">
              <span>
                <span className="text-zinc-200">{effectiveTokensUsed.toLocaleString()}</span>
                {effectiveEstTokens > 0 && ` / ~${effectiveEstTokens.toLocaleString()} est`}
                {tokenLimit > 0 && ` (cap ${tokenLimit.toLocaleString()})`}
              </span>
              {meterCap > 0 && (
                <div className="w-16 h-1 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      meterPct >= 90
                        ? 'bg-rose-500'
                        : meterPct >= 70
                          ? 'bg-amber-400'
                          : 'bg-zinc-300'
                    }`}
                    style={{
                      width: `${String(Math.max(effectiveTokensUsed > 0 ? 3 : 0, meterPct))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Mid-Trial On-Demand Question Card */}
      {pendingQuestion && (
        <div className="rounded-xl border border-amber-500/30 bg-[#14120d] p-5 space-y-3 animate-fade-in print:hidden">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-amber-400">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>
              Counsel Inquiry • Trial {pendingQuestion.trialNumber}, Turn {pendingQuestion.turn} •{' '}
              {pendingQuestion.fromCounsel}
            </span>
          </div>
          <p className="text-[15px] font-medium text-zinc-100 leading-snug">
            {pendingQuestion.question}
          </p>
          <p className="text-xs text-zinc-400">{pendingQuestion.purpose}</p>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              onKeyDown={handleAnswerKeyDown}
              autoFocus
              placeholder="Enter your response..."
              className="flex-1 rounded-lg border border-zinc-700 bg-[#09090b] px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-zinc-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleAnswer(false)}
              className="btn-primary py-2 cursor-pointer"
            >
              Submit Response
            </button>
            <button
              type="button"
              onClick={() => handleAnswer(true)}
              className="btn-secondary py-2 cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Executive Verdict Memorandum (Primary Output & PDF Lead) */}
      {verdict && (
        <article className="print-card rounded-xl border border-zinc-800 bg-[#111113] p-6 sm:p-7 space-y-6 print:rounded-none print:border print:border-zinc-300 print:bg-white print:text-black">
          {/* Meta Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-zinc-800/80 print:border-zinc-300">
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider print:border-zinc-500 print:bg-zinc-100 print:text-black ${
                  verdict.isPartial
                    ? 'border-amber-500/30 bg-amber-500/5 text-amber-300'
                    : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400'
                }`}
              >
                {verdict.isPartial ? 'Interim Ruling' : 'Final Ruling'}
              </span>
              <span className="text-xs font-mono tabular text-zinc-500 print:text-zinc-600">
                {verdict.completedTrials}/{verdict.totalTrials} trials completed
              </span>
            </div>
            <span className="label-eyebrow print:text-zinc-600">Chief Judge • The Court</span>
          </div>

          {/* Winner Title */}
          <div>
            <div className="label-eyebrow mb-1 print:text-zinc-600">
              {verdict.isPartial ? 'Current Leader' : 'Recommended Decision'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 print:text-black">
              {verdict.championCandidate}
            </h2>
            <p className="text-xs text-zinc-500 mt-1 print:text-zinc-600">
              Represented by {verdict.championCounsel}
            </p>
          </div>

          {/* Executive Summary */}
          <p className="text-[15px] text-zinc-300 leading-relaxed max-w-3xl print:text-zinc-900">
            {verdict.executiveSummary}
          </p>

          {/* Key Decision Points & Next Steps Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-zinc-800/80 print:border-zinc-300">
            <div>
              <h3 className="label-eyebrow mb-3 print:text-zinc-700">Key Decision Points</h3>
              <ul className="space-y-2 text-sm text-zinc-200 print:text-black">
                {verdict.decisiveFactors.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                    <span className="font-mono text-[11px] text-zinc-500 mt-0.5 tabular">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            {verdict.conditionsOrNextSteps.length > 0 && (
              <div>
                <h3 className="label-eyebrow mb-3 print:text-zinc-700">
                  Conditions &amp; Next Steps
                </h3>
                <ul className="space-y-2 text-sm text-zinc-400 print:text-zinc-900">
                  {verdict.conditionsOrNextSteps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                      <span className="w-1 h-1 rounded-full bg-zinc-600 mt-2 shrink-0 print:bg-black" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Mid-Trial Context Notes */}
          {displayQaNotes.length > 0 && (
            <div className="pt-5 border-t border-zinc-800/80 print:border-zinc-300">
              <h3 className="label-eyebrow mb-3 print:text-zinc-700">
                Record of User Testimony
              </h3>
              <div className="divide-y divide-zinc-800/80 border border-zinc-800/80 rounded-lg bg-[#0c0c0e] print:border-zinc-300 print:bg-zinc-50">
                {displayQaNotes.map((q) => (
                  <div key={q.questionId} className="px-4 py-3 text-xs sm:text-sm space-y-1">
                    <div className="text-zinc-400 print:text-zinc-700">
                      <span className="font-mono text-[11px] text-zinc-500 mr-2">
                        T{q.trialNumber}·R{q.turn}
                      </span>
                      <span className="font-medium text-zinc-300 print:text-black">
                        {q.fromCounsel}:
                      </span>{' '}
                      {q.question}
                    </div>
                    <div className="text-zinc-100 pl-10 print:text-black">
                      {q.answer?.trim() ? q.answer : '(Skipped by user)'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {/* King-of-the-Hill Progression Bracket */}
      {trials.length > 0 && (
        <section className="print-card rounded-xl border border-zinc-800 bg-[#111113] p-5 print:border-zinc-300 print:bg-white">
          <div className="label-eyebrow mb-3 print:text-zinc-700">Tournament Progression</div>
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
            {trials.map((t, idx) => {
              const c1Won = t.winnerCandidate === t.c1Candidate;
              return (
                <React.Fragment key={t.trialNumber}>
                  <div className="min-w-[205px] flex-1 rounded-lg border border-zinc-800 bg-[#0c0c0e] overflow-hidden print:border-zinc-300 print:bg-zinc-50">
                    <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800/80 text-[10px] font-mono uppercase tracking-wider text-zinc-500 print:border-zinc-300">
                      <span>Trial {t.trialNumber}</span>
                      {t.voteTally && (
                        <span className={t.unanimous ? 'text-emerald-400 print:text-black' : 'text-amber-300 print:text-black'}>
                          {t.voteTally}
                        </span>
                      )}
                    </div>
                    <div className="divide-y divide-zinc-800/60 print:divide-zinc-200">
                      <div
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                          c1Won ? 'text-zinc-100 font-medium print:text-black' : 'text-zinc-500'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c1Won ? 'bg-emerald-500' : 'bg-transparent'}`} />
                          {t.c1Candidate}
                        </span>
                        <span className="font-mono tabular shrink-0">{t.scoreCounsel1.toFixed(1)}</span>
                      </div>
                      <div
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                          !c1Won ? 'text-zinc-100 font-medium print:text-black' : 'text-zinc-500'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${!c1Won ? 'bg-emerald-500' : 'bg-transparent'}`} />
                          {t.c2Candidate}
                        </span>
                        <span className="font-mono tabular shrink-0">{t.scoreCounsel2.toFixed(1)}</span>
                      </div>
                    </div>
                  </div>
                  {(idx < trials.length - 1 || verdict) && (
                    <div className="flex items-center shrink-0 text-zinc-700">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {verdict && (
              <div className="min-w-[155px] flex flex-col justify-center rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-3 text-center print:border-zinc-600 print:bg-zinc-100">
                <div className="label-eyebrow print:text-zinc-600">
                  {verdict.isPartial ? 'Leader' : 'Winner'}
                </div>
                <div className="text-xs font-semibold text-zinc-100 mt-1 truncate print:text-black">
                  {verdict.championCandidate}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Live Courtroom Floor (while running) */}
      {isRunning && liveTurns.length > 0 && (
        <section className="rounded-xl border border-zinc-800 bg-[#111113] p-5 space-y-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
            <span className="label-eyebrow text-zinc-300">
              Live Proceedings{activeTrialNumber ? ` • Trial ${activeTrialNumber}` : ''}
            </span>
            {activeMatchup && (
              <span className="text-xs text-zinc-500">
                {activeMatchup.counsel1Name} vs. {activeMatchup.counsel2Name}
              </span>
            )}
          </div>
          <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
            {liveTurns.map((t, idx) => (
              <div
                key={`${t.trialNumber}-${t.turn}-${t.seat}-${String(idx)}`}
                className="rounded-lg border border-zinc-800/90 bg-[#0c0c0e] p-4 text-sm"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">{t.speaker}</span>
                  <span className="font-mono text-[11px] text-zinc-500 tabular">
                    Turn {t.turn}/{t.turnsPerTrial}
                  </span>
                </div>
                <p className="text-zinc-300 leading-relaxed whitespace-pre-line">{t.argument}</p>
                <VerificationBadge verification={t.verification} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Collapsible Trial Details & Scoring Record */}
      {trials.length > 0 && (
        <section className="print-card rounded-xl border border-zinc-800 bg-[#111113] overflow-hidden print:border-zinc-300 print:bg-white">
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-medium text-zinc-200 hover:bg-zinc-900/50 transition-colors cursor-pointer print:text-black"
          >
            <span>Trial Record, Jury Votes &amp; Citations ({trials.length})</span>
            <span className="print:hidden text-zinc-500">
              {showDetails ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          <div
            className={`divide-y divide-zinc-800/80 border-t border-zinc-800/80 ${
              showDetails ? 'block' : 'hidden print:block'
            } print:border-zinc-300 print:divide-zinc-300`}
          >
            {trials.map((t) => (
              <div
                key={t.trialNumber}
                className="print-avoid-break p-5 space-y-4 bg-[#0e0e10] print:bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-zinc-100 print:text-black">
                    Trial {t.trialNumber}: {t.c1Candidate}{' '}
                    <span className="font-mono text-xs text-zinc-400 tabular">
                      ({t.scoreCounsel1.toFixed(1)})
                    </span>{' '}
                    <span className="text-zinc-600 font-normal">vs</span> {t.c2Candidate}{' '}
                    <span className="font-mono text-xs text-zinc-400 tabular">
                      ({t.scoreCounsel2.toFixed(1)})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {t.voteTally && (
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider print:border-zinc-400 print:text-black ${
                          t.unanimous
                            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400'
                            : 'border-amber-500/30 bg-amber-500/5 text-amber-300'
                        }`}
                      >
                        {t.unanimous ? 'Unanimous' : 'Split'} {t.voteTally}
                      </span>
                    )}
                    <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 print:border-zinc-400 print:bg-zinc-100 print:text-black">
                      Winner: {t.winnerCandidate}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-zinc-300 leading-relaxed print:text-zinc-900">
                  {t.judgeReasoning}
                </p>

                {/* 3-Judge Jury Panel Breakdown */}
                {t.juryVotes && t.juryVotes.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800 border border-zinc-800 rounded-lg bg-[#0c0c0e] print:border-zinc-300 print:bg-zinc-50 print:divide-zinc-300">
                    {t.juryVotes.map((v, i) => (
                      <div key={`${t.trialNumber}-vote-${String(i)}`} className="p-3 space-y-1">
                        <div className="text-[11px] font-medium text-zinc-300 print:text-black">
                          {v.judgeRole}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono tabular">
                          <span className="text-emerald-400 font-medium truncate print:text-black">
                            {v.winnerCandidate}
                          </span>
                          <span className="text-zinc-500 shrink-0 ml-1">
                            {v.scoreCounsel1.toFixed(1)}–{v.scoreCounsel2.toFixed(1)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 leading-relaxed print:text-zinc-800">
                          {v.rationale}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {t.keyPoints.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-zinc-300 print:text-black">
                    {t.keyPoints.map((kp, i) => (
                      <li key={i}>{kp}</li>
                    ))}
                  </ul>
                )}

                {t.transcript.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleTranscript(t.trialNumber)}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-100 underline underline-offset-4 decoration-zinc-700 cursor-pointer print:text-black"
                    >
                      {expandedTranscripts[t.trialNumber] ? 'Hide' : 'View'} full transcript (
                      {t.transcript.length} turns)
                    </button>
                    <div
                      className={`mt-3 space-y-2.5 ${
                        expandedTranscripts[t.trialNumber] ? 'block' : 'hidden print:block'
                      }`}
                    >
                      {t.transcript.map((entry, idx) => (
                        <div
                          key={`${t.trialNumber}-${entry.turn}-${entry.seat}-${String(idx)}`}
                          className="rounded-lg border border-zinc-800/80 bg-[#0c0c0e] p-3 text-xs print:border-zinc-300 print:bg-zinc-50"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-medium text-zinc-200 print:text-black">
                              {entry.speaker}
                            </span>
                            <span className="font-mono text-[10px] text-zinc-600 tabular">
                              Turn {entry.turn}
                            </span>
                          </div>
                          <p className="text-zinc-400 leading-relaxed whitespace-pre-line print:text-zinc-900">
                            {entry.argument}
                          </p>
                          <VerificationBadge verification={entry.verification} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {t.sources.length > 0 && (
                  <div className="pt-3 border-t border-zinc-800/70 print:border-zinc-300">
                    <div className="label-eyebrow mb-2 print:text-zinc-700">Sources</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {t.sources.map((s, idx) => (
                        <a
                          key={`${s.url}-${String(idx)}`}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 underline decoration-zinc-700 underline-offset-2 print:text-blue-700"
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
        </section>
      )}

      {/* New Case Action */}
      {!isRunning && verdict && onNewCase && (
        <div className="flex justify-center pt-2 print:hidden">
          <button
            type="button"
            onClick={onNewCase}
            className="btn-secondary cursor-pointer"
          >
            New Case Analysis
          </button>
        </div>
      )}
    </div>
  );
};

export default TournamentView;
