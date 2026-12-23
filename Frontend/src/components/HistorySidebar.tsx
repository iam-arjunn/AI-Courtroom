import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  Gavel,
  Clock,
  ChevronRight,
  AlertOctagon,
  Scale,
} from 'lucide-react';
import {
  isTournamentHistoryRecord,
  type HistoryEntry,
  type VerdictOutcome,
} from '../types/courtroom';

export interface HistorySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  cases: HistoryEntry[];
  onLoadCase: (c: HistoryEntry) => void;
  onDeleteCase: (id: string) => void;
  onClearHistory: () => void;
}

function formatRelativeTimestamp(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) {
      return 'Unknown date';
    }

    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSeconds < 60) return 'Just now';
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return 'Recent';
  }
}

function getVerdictBadgeInfo(outcome: VerdictOutcome): {
  label: string;
  badgeClass: string;
} {
  switch (outcome) {
    case 'APPROVED':
      return {
        label: 'Approved',
        badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'OPTION_A_WINS':
      return {
        label: 'Option A',
        badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'OPTION_B_WINS':
      return {
        label: 'Option B',
        badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'CONDITIONAL':
      return {
        label: 'Conditional',
        badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      };
    case 'TIE_HYBRID':
      return {
        label: 'Tie / Hybrid',
        badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      };
    case 'REJECTED':
      return {
        label: 'Rejected',
        badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
      };
    default:
      return {
        label: outcome,
        badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
      };
  }
}

/**
 * Slide-over drawer displaying past courtroom deliberations.
 * Allows re-inspecting prior rulings, removing specific entries, or clearing records.
 */
export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  isOpen,
  onClose,
  cases,
  onLoadCase,
  onDeleteCase,
  onClearHistory,
}) => {
  const [confirmingClear, setConfirmingClear] = useState<boolean>(false);

  // Auto-reset clear confirmation state after 3 seconds of inactivity
  useEffect(() => {
    if (!confirmingClear) return;
    const timer = window.setTimeout(() => {
      setConfirmingClear(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [confirmingClear]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleClearClick = () => {
    if (confirmingClear) {
      onClearHistory();
      setConfirmingClear(false);
    } else {
      setConfirmingClear(true);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-sidebar-title"
      className="fixed inset-0 z-50 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300 animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <aside className="w-screen max-w-md bg-slate-900/95 backdrop-blur-md border-l border-slate-800 shadow-2xl flex flex-col animate-slide-in-right">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                <Scale className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2
                    id="history-sidebar-title"
                    className="text-base font-bold text-white tracking-tight"
                  >
                    Case History
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {cases.length}
                  </span>
                </div>
                <p className="text-xs text-slate-400">Past deliberations & verdicts</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close case history"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Controls Bar */}
          {cases.length > 0 && (
            <div className="px-5 py-2.5 bg-slate-950/40 border-b border-slate-800/80 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Stored in browser storage
              </span>
              <button
                type="button"
                onClick={handleClearClick}
                className={`text-xs px-2.5 py-1 rounded-md transition-all font-medium flex items-center gap-1.5 cursor-pointer ${
                  confirmingClear
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse'
                    : 'text-slate-400 hover:text-rose-400 hover:bg-slate-800/60'
                }`}
              >
                {confirmingClear ? (
                  <>
                    <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Confirm Clear All?</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Clear All</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Case List or Empty State */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {cases.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-16 px-6 text-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-800/60 border border-slate-700/50 flex items-center justify-center mb-4 text-slate-500 shadow-inner">
                  <Gavel className="w-8 h-8" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-200 mb-1">
                  No cases yet
                </h3>
                <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                  Convene your first court session! Once a debate completes, the full case dossier will be archived here.
                </p>
              </div>
            ) : (
              cases.map((entry) => {
                if (isTournamentHistoryRecord(entry)) {
                  const isPartial = entry.verdict.isPartial;
                  return (
                    <div
                      key={entry.id}
                      onClick={() => {
                        onLoadCase(entry);
                        onClose();
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onLoadCase(entry);
                          onClose();
                        }
                      }}
                      className="p-4 rounded-xl bg-slate-800/40 hover:bg-slate-800/80 border border-slate-700/40 hover:border-slate-600/70 transition-all duration-200 cursor-pointer group flex flex-col gap-2.5 relative shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded border bg-indigo-500/15 text-indigo-300 border-indigo-500/30">
                            TOURNAMENT
                          </span>
                          <span
                            className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded border ${
                              isPartial
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            {isPartial ? 'Interim' : 'Final'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCase(entry.id);
                          }}
                          aria-label={`Delete tournament: ${entry.userPrompt}`}
                          className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors focus:outline-none focus:ring-1 focus:ring-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <h4 className="text-sm font-semibold text-slate-100 group-hover:text-indigo-200 transition-colors line-clamp-2 leading-snug">
                        {entry.userPrompt}
                      </h4>

                      <p className="text-xs text-slate-400 line-clamp-1">
                        Winner:{' '}
                        <span className="text-slate-300 font-medium">
                          {entry.verdict.championCandidate}
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          • {entry.verdict.completedTrials}/{entry.verdict.totalTrials} trials
                        </span>
                      </p>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-700/40 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                          {formatRelativeTimestamp(entry.createdAt)}
                        </span>
                        <span className="flex items-center gap-1 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                          Load Case
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  );
                }

                const courtCase = entry;
                const isSingleIdea = courtCase.framing.caseMode === 'SINGLE_IDEA';
                const verdictBadge = getVerdictBadgeInfo(courtCase.verdict.verdictOutcome);

                return (
                  <div
                    key={courtCase.id}
                    onClick={() => {
                      onLoadCase(courtCase);
                      onClose();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onLoadCase(courtCase);
                        onClose();
                      }
                    }}
                    className="p-4 rounded-xl bg-slate-800/40 hover:bg-slate-800/80 border border-slate-700/40 hover:border-slate-600/70 transition-all duration-200 cursor-pointer group flex flex-col gap-2.5 relative shadow-sm"
                  >
                    {/* Top Row: Mode badge, Verdict badge, and Delete */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Mode badge: 'IDEA' (amber) or 'SHOWDOWN' (indigo) */}
                        <span
                          className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded border ${
                            isSingleIdea
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                          }`}
                        >
                          {isSingleIdea ? 'IDEA' : 'SHOWDOWN'}
                        </span>

                        {/* Verdict outcome badge */}
                        <span
                          className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded border ${verdictBadge.badgeClass}`}
                        >
                          {verdictBadge.label}
                        </span>
                      </div>

                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCase(courtCase.id);
                        }}
                        aria-label={`Delete case: ${courtCase.framing.caseTitle}`}
                        className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors focus:outline-none focus:ring-1 focus:ring-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Case Title */}
                    <h4 className="text-sm font-semibold text-slate-100 group-hover:text-indigo-200 transition-colors line-clamp-2 leading-snug">
                      {courtCase.framing.caseTitle || courtCase.userPrompt}
                    </h4>

                    {/* Winning Label Preview */}
                    <p className="text-xs text-slate-400 line-clamp-1">
                      Ruling:{' '}
                      <span className="text-slate-300 font-medium">
                        {courtCase.verdict.winningLabel}
                      </span>
                    </p>

                    {/* Bottom Row: Timestamp and Navigation Chevron */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-700/40 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                        {formatRelativeTimestamp(courtCase.createdAt)}
                      </span>

                      <span className="flex items-center gap-1 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                        Load Case
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default HistorySidebar;
