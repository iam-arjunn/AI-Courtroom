import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Trash2,
  Clock,
  ChevronRight,
  AlertOctagon,
  Search,
  Download,
  Upload,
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
  storageLabel?: string;
  storageError?: string | null;
  onLoadCase: (c: HistoryEntry) => void;
  onDeleteCase: (id: string) => void;
  onClearHistory: () => void;
  onImportCases?: (entries: HistoryEntry[]) => Promise<void>;
}

function formatRelativeTimestamp(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) return 'Unknown date';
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

function getVerdictLabel(outcome: VerdictOutcome): string {
  switch (outcome) {
    case 'APPROVED':
      return 'Approved';
    case 'OPTION_A_WINS':
      return 'Option A';
    case 'OPTION_B_WINS':
      return 'Option B';
    case 'CONDITIONAL':
      return 'Conditional';
    case 'TIE_HYBRID':
      return 'Hybrid';
    case 'REJECTED':
      return 'Rejected';
    default:
      return outcome;
  }
}

/**
 * Refined monochrome Case Archive drawer.
 */
export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  isOpen,
  onClose,
  cases,
  storageLabel = 'IndexedDB',
  storageError = null,
  onLoadCase,
  onDeleteCase,
  onClearHistory,
  onImportCases,
}) => {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FINAL' | 'INTERIM'>('ALL');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(cases, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-courtroom-archive-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportCases) return;
    setImportNotice(null);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error('Expected a JSON array of cases.');
      }
      await onImportCases(parsed as HistoryEntry[]);
      setImportNotice(`Imported ${String(parsed.length)} record(s).`);
      window.setTimeout(() => setImportNotice(null), 3000);
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((entry) => {
      if (isTournamentHistoryRecord(entry)) {
        if (statusFilter === 'FINAL' && entry.verdict.isPartial) return false;
        if (statusFilter === 'INTERIM' && !entry.verdict.isPartial) return false;
        if (!q) return true;
        return (
          entry.userPrompt.toLowerCase().includes(q) ||
          entry.verdict.championCandidate.toLowerCase().includes(q) ||
          entry.verdict.executiveSummary.toLowerCase().includes(q)
        );
      }
      if (statusFilter === 'INTERIM') return false;
      if (!q) return true;
      return (
        entry.framing.caseTitle.toLowerCase().includes(q) ||
        entry.userPrompt.toLowerCase().includes(q) ||
        entry.verdict.winningLabel.toLowerCase().includes(q)
      );
    });
  }, [cases, searchQuery, statusFilter]);

  useEffect(() => {
    if (!confirmingClear) return;
    const timer = window.setTimeout(() => setConfirmingClear(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmingClear]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-8">
        <aside className="w-screen max-w-md bg-[#0e0e10] border-l border-zinc-800 shadow-2xl flex flex-col animate-slide-in-right">
          {/* Header */}
          <div className="px-5 h-14 border-b border-zinc-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <h2
                id="history-sidebar-title"
                className="text-sm font-semibold tracking-tight text-zinc-100"
              >
                Case Archive
              </h2>
              <span className="font-mono text-[11px] text-zinc-500 tabular">
                {cases.length}
              </span>
              <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                {storageLabel}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {onImportCases && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    onChange={(e) => void handleImportFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Import JSON archive"
                    className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {cases.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportJson}
                  title="Export JSON archive"
                  className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close case history"
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {(storageError || importNotice) && (
            <div className="px-5 py-2 border-b border-zinc-800 bg-[#0b0b0d] text-[11px] text-zinc-300">
              {storageError ? (
                <span className="text-rose-300">{storageError}</span>
              ) : (
                <span className="text-emerald-400">{importNotice}</span>
              )}
            </div>
          )}

          {/* Search & Filter */}
          {cases.length > 0 && (
            <div className="px-5 py-3 border-b border-zinc-800/80 space-y-2.5 bg-[#0b0b0d]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search cases or decisions..."
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
                  {(['ALL', 'FINAL', 'INTERIM'] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setStatusFilter(filter)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        statusFilter === filter
                          ? 'bg-zinc-800 text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {filter === 'ALL' ? 'All' : filter === 'FINAL' ? 'Final' : 'Interim'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleClearClick}
                  className={`text-[11px] px-2 py-1 rounded transition-colors font-medium inline-flex items-center gap-1 cursor-pointer ${
                    confirmingClear
                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                      : 'text-zinc-500 hover:text-rose-400'
                  }`}
                >
                  {confirmingClear ? (
                    <>
                      <AlertOctagon className="w-3 h-3" />
                      <span>Confirm clear</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Hairline-divided Docket Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
            {cases.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-16 px-8 text-center">
                <p className="text-sm font-medium text-zinc-300">No archived cases</p>
                <p className="text-xs text-zinc-500 mt-1 max-w-xs leading-relaxed">
                  Completed and paused tournaments are saved automatically in your browser.
                </p>
              </div>
            ) : filteredCases.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-zinc-500">
                No matching cases found.
              </div>
            ) : (
              filteredCases.map((entry) => {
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
                      className="px-5 py-4 hover:bg-zinc-900/70 transition-colors cursor-pointer group space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider">
                          <span
                            className={`inline-flex items-center gap-1.5 ${
                              isPartial ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isPartial ? 'bg-amber-400' : 'bg-emerald-500'
                              }`}
                            />
                            {isPartial ? 'Interim' : 'Final'}
                          </span>
                          <span className="text-zinc-700">·</span>
                          <span className="font-mono text-zinc-500 tabular">
                            {entry.verdict.completedTrials}/{entry.verdict.totalTrials} trials
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCase(entry.id);
                          }}
                          aria-label={`Delete case: ${entry.userPrompt}`}
                          className="p-1 rounded text-zinc-600 hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <h4 className="text-sm font-medium text-zinc-100 line-clamp-2 leading-snug">
                        {entry.userPrompt}
                      </h4>

                      <div className="flex items-center justify-between text-xs text-zinc-500">
                        <span className="truncate pr-2">
                          Winner:{' '}
                          <span className="text-zinc-300">{entry.verdict.championCandidate}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[10px]">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTimestamp(entry.createdAt)}
                          <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-zinc-300" />
                        </span>
                      </div>
                    </div>
                  );
                }

                const courtCase = entry;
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
                    className="px-5 py-4 hover:bg-zinc-900/70 transition-colors cursor-pointer group space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                        Legacy · {getVerdictLabel(courtCase.verdict.verdictOutcome)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCase(courtCase.id);
                        }}
                        aria-label={`Delete case: ${courtCase.framing.caseTitle}`}
                        className="p-1 rounded text-zinc-600 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h4 className="text-sm font-medium text-zinc-100 line-clamp-2 leading-snug">
                      {courtCase.framing.caseTitle || courtCase.userPrompt}
                    </h4>
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span className="truncate pr-2">
                        Ruling:{' '}
                        <span className="text-zinc-300">{courtCase.verdict.winningLabel}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[10px]">
                        {formatRelativeTimestamp(courtCase.createdAt)}
                        <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-zinc-300" />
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
