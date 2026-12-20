import React, { useState, useId } from 'react';
import {
  Gavel,
  Copy,
  Check,
  Scale,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import type { JudgeVerdict, CaseFraming, VerdictOutcome } from '../types/courtroom';

export interface VerdictCardProps {
  verdict: JudgeVerdict;
  framing: CaseFraming;
}

interface VerdictVisuals {
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  leftBorderColor: string;
  accentColor: string;
  icon: React.ElementType;
}

function getVerdictVisuals(outcome: VerdictOutcome): VerdictVisuals {
  switch (outcome) {
    case 'APPROVED':
      return {
        label: 'Approved',
        badgeBg: 'bg-emerald-500/15',
        badgeText: 'text-emerald-400',
        badgeBorder: 'border-emerald-500/30',
        leftBorderColor: 'border-l-emerald-500',
        accentColor: 'text-emerald-400',
        icon: ShieldCheck,
      };
    case 'OPTION_A_WINS':
      return {
        label: 'Option A Prevailed',
        badgeBg: 'bg-emerald-500/15',
        badgeText: 'text-emerald-400',
        badgeBorder: 'border-emerald-500/30',
        leftBorderColor: 'border-l-emerald-500',
        accentColor: 'text-emerald-400',
        icon: Scale,
      };
    case 'OPTION_B_WINS':
      return {
        label: 'Option B Prevailed',
        badgeBg: 'bg-emerald-500/15',
        badgeText: 'text-emerald-400',
        badgeBorder: 'border-emerald-500/30',
        leftBorderColor: 'border-l-emerald-500',
        accentColor: 'text-emerald-400',
        icon: Scale,
      };
    case 'CONDITIONAL':
      return {
        label: 'Conditional Approval',
        badgeBg: 'bg-amber-500/15',
        badgeText: 'text-amber-400',
        badgeBorder: 'border-amber-500/30',
        leftBorderColor: 'border-l-amber-500',
        accentColor: 'text-amber-400',
        icon: AlertTriangle,
      };
    case 'TIE_HYBRID':
      return {
        label: 'Tie / Hybrid Solution',
        badgeBg: 'bg-amber-500/15',
        badgeText: 'text-amber-400',
        badgeBorder: 'border-amber-500/30',
        leftBorderColor: 'border-l-amber-500',
        accentColor: 'text-amber-400',
        icon: Scale,
      };
    case 'REJECTED':
      return {
        label: 'Rejected',
        badgeBg: 'bg-rose-500/15',
        badgeText: 'text-rose-400',
        badgeBorder: 'border-rose-500/30',
        leftBorderColor: 'border-l-rose-500',
        accentColor: 'text-rose-400',
        icon: XCircle,
      };
    default:
      return {
        label: 'Verdict Rendered',
        badgeBg: 'bg-slate-700/30',
        badgeText: 'text-slate-300',
        badgeBorder: 'border-slate-600/40',
        leftBorderColor: 'border-l-slate-500',
        accentColor: 'text-slate-300',
        icon: Gavel,
      };
  }
}

function getConfidenceStyles(score: number): {
  barColor: string;
  textColor: string;
  badgeClass: string;
} {
  if (score >= 70) {
    return {
      barColor: 'bg-emerald-500',
      textColor: 'text-emerald-400',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  }
  if (score >= 40) {
    return {
      barColor: 'bg-amber-500',
      textColor: 'text-amber-400',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  return {
    barColor: 'bg-rose-500',
    textColor: 'text-rose-400',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  };
}

/**
 * Polymorphic Judge's verdict display card.
 * Renders the high-stakes final verdict with confidence meters, decisive factors,
 * conditions or next steps, and instant clipboard export.
 */
export const VerdictCard: React.FC<VerdictCardProps> = ({ verdict, framing }) => {
  const [copied, setCopied] = useState<boolean>(false);
  const confidenceScoreId = useId();

  if (!verdict) {
    return null;
  }

  const visuals = getVerdictVisuals(verdict.verdictOutcome);
  const confidenceStyles = getConfidenceStyles(verdict.confidenceScore);
  const normalizedConfidence = Math.min(100, Math.max(0, Math.round(verdict.confidenceScore)));
  const OutcomeIcon = visuals.icon;
  const isComparisonMode = framing.caseMode === 'THIS_VS_THAT';

  const copyRulingToClipboard = async (): Promise<void> => {
    const decisiveText = verdict.decisiveFactors
      .slice(0, 3)
      .map((factor, index) => `${index + 1}. ${factor}`)
      .join('\n');

    const nextStepsHeading = isComparisonMode
      ? 'CONDITIONS & RUNNER-UP CONSIDERATIONS:'
      : 'CONDITIONS & ACTIONABLE NEXT STEPS:';

    const conditionsText = verdict.conditionsOrNextSteps
      .map((item) => `- ${item}`)
      .join('\n');

    const rulingFormatted = [
      '==================================================',
      `OFFICIAL COURT RULING: ${framing.caseTitle}`,
      `Case Mode: ${isComparisonMode ? 'Showdown (This vs That)' : 'Single Idea Appraisal'}`,
      `Outcome: ${visuals.label.toUpperCase()}`,
      `Winning Position: ${verdict.winningLabel}`,
      `Confidence Score: ${normalizedConfidence}%`,
      '==================================================',
      '',
      'EXECUTIVE SUMMARY:',
      verdict.executiveSummary,
      '',
      'TOP DECISIVE FACTORS:',
      decisiveText,
      '',
      nextStepsHeading,
      conditionsText,
      '==================================================',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(rulingFormatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy court ruling to clipboard', err);
    }
  };

  return (
    <article
      aria-labelledby="verdict-heading"
      className={`glass-panel border-l-4 ${visuals.leftBorderColor} p-6 sm:p-8 animate-slide-in-up shadow-2xl transition-all duration-300 relative overflow-hidden`}
    >
      {/* Background ambient glow matching verdict accent */}
      <div
        className="pointer-events-none absolute -right-20 -top-20 w-64 h-64 rounded-full opacity-10 blur-3xl bg-current"
        style={{ color: visuals.accentColor.includes('emerald') ? '#10b981' : visuals.accentColor.includes('amber') ? '#f59e0b' : '#f43f5e' }}
      />

      {/* Header Section */}
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-700/50">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase border ${visuals.badgeBg} ${visuals.badgeText} ${visuals.badgeBorder}`}
            >
              <OutcomeIcon className="w-3.5 h-3.5" aria-hidden="true" />
              {visuals.label}
            </span>

            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700/50">
              {isComparisonMode ? 'Showdown' : 'Single Idea'}
            </span>
          </div>

          <h2 id="verdict-heading" className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {verdict.winningLabel}
          </h2>

          <p className="text-xs text-slate-400 font-medium">
            Matter: <span className="text-slate-200">{framing.caseTitle}</span>
          </p>
        </div>

        {/* Confidence Score Bar */}
        <div className="w-full sm:w-56 shrink-0 bg-slate-900/60 p-3.5 rounded-xl border border-slate-700/50">
          <div className="flex items-center justify-between mb-2 text-xs">
            <span id={confidenceScoreId} className="text-slate-400 font-medium flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Confidence
            </span>
            <span className={`font-mono font-bold ${confidenceStyles.textColor}`}>
              {normalizedConfidence}%
            </span>
          </div>
          <div
            className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700/60"
            role="progressbar"
            aria-valuenow={normalizedConfidence}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-labelledby={confidenceScoreId}
          >
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${confidenceStyles.barColor}`}
              style={{ width: `${normalizedConfidence}%` }}
            />
          </div>
        </div>
      </header>

      {/* Executive Summary */}
      <section className="py-6 border-b border-slate-700/50">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-2">
          <Gavel className="w-4 h-4 text-indigo-400" aria-hidden="true" />
          Executive Summary
        </h3>
        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40">
          <p className="text-base sm:text-lg text-slate-200 leading-relaxed font-normal">
            {verdict.executiveSummary}
          </p>
        </div>
      </section>

      {/* Decisive Factors Section */}
      <section className="py-6 border-b border-slate-700/50">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
            <Scale className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            Top Decisive Factors
          </h3>
          <span className="text-xs text-slate-400">Primary justifications</span>
        </div>

        <div className="grid gap-3">
          {verdict.decisiveFactors.slice(0, 3).map((factor, index) => (
            <div
              key={index}
              className="flex items-start gap-3.5 p-3.5 rounded-lg bg-slate-900/50 border border-slate-700/40 hover:border-slate-600/60 transition-colors"
            >
              <span className="flex items-center justify-center w-6 h-6 rounded-md bg-slate-800 text-indigo-300 font-mono font-bold text-xs border border-slate-700 shrink-0 mt-0.5 shadow-xs">
                {index + 1}
              </span>
              <p className="text-sm text-slate-200 leading-relaxed font-normal">
                {factor}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Conditions / Next Steps Section */}
      <section className="py-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
            <ArrowRight className="w-4 h-4 text-amber-400" aria-hidden="true" />
            {isComparisonMode
              ? 'Conditions & Runner-Up Considerations'
              : 'Actionable Next Steps & Contingencies'}
          </h3>
          {isComparisonMode && (
            <span className="text-xs text-amber-400/90 font-medium">
              When to pick runner-up
            </span>
          )}
        </div>

        <div className="grid gap-2.5">
          {verdict.conditionsOrNextSteps.map((step, index) => (
            <div
              key={index}
              className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-900/40 border border-slate-700/30 text-slate-300 text-sm leading-relaxed"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-2" aria-hidden="true" />
              <span>{step}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Footer / Copy Ruling */}
      <footer className="pt-4 border-t border-slate-700/50 flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="text-xs text-slate-400 text-center sm:text-left">
          Rendered by AI Magistrate. Grounded by opposing arguments and formal cross-examination.
        </p>

        <button
          type="button"
          onClick={copyRulingToClipboard}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-medium text-sm transition-all duration-200 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700/80 hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900 cursor-pointer shadow-sm active:scale-98"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300 font-semibold">Ruling Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 text-slate-400" aria-hidden="true" />
              <span>Copy Official Ruling</span>
            </>
          )}
        </button>
      </footer>
    </article>
  );
};

export default VerdictCard;
