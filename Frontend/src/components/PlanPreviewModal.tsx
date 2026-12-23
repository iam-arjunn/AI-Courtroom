import React, { useEffect, useState } from 'react';
import { Clock, Cpu, Gavel, Loader2, RefreshCw, Swords, Users, X } from 'lucide-react';
import type { TrialPlan } from '../types/courtroom';

export interface PlanPreviewModalProps {
  plan: TrialPlan;
  isOpen: boolean;
  isReplanning?: boolean;
  tokenLimit: number;
  maxTrials: number;
  maxTurnsPerTrial: number;
  onStart: () => void;
  onReplanWithLimits: (limits: {
    maxTrials: number;
    maxTurnsPerTrial: number;
    tokenLimit: number;
  }) => void;
  onClose: () => void;
}

export const PlanPreviewModal: React.FC<PlanPreviewModalProps> = ({
  plan,
  isOpen,
  isReplanning = false,
  tokenLimit,
  maxTrials,
  maxTurnsPerTrial,
  onStart,
  onReplanWithLimits,
  onClose,
}) => {
  const [draftMaxTrials, setDraftMaxTrials] = useState(maxTrials);
  const [draftMaxTurns, setDraftMaxTurns] = useState(maxTurnsPerTrial);
  const [draftTokenLimit, setDraftTokenLimit] = useState(tokenLimit);
  const [showLimits, setShowLimits] = useState(false);

  // Sync draft values whenever modal opens or saved settings change
  useEffect(() => {
    if (isOpen) {
      setDraftMaxTrials(maxTrials);
      setDraftMaxTurns(maxTurnsPerTrial);
      setDraftTokenLimit(tokenLimit);
    }
  }, [isOpen, maxTrials, maxTurnsPerTrial, tokenLimit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && isOpen && !isReplanning) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isReplanning, onClose]);

  if (!isOpen) return null;

  const hasChanges =
    draftMaxTrials !== maxTrials ||
    draftMaxTurns !== maxTurnsPerTrial ||
    draftTokenLimit !== tokenLimit;

  const handleReplan = (): void => {
    onReplanWithLimits({
      maxTrials: Math.max(1, Math.min(20, draftMaxTrials || 1)),
      maxTurnsPerTrial: Math.max(1, Math.min(10, draftMaxTurns || 1)),
      tokenLimit: Math.max(1150, Math.min(200000, draftTokenLimit || 4000)),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isReplanning) onClose();
      }}
    >
      <div className="glass-panel w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 text-slate-100 shadow-2xl border border-slate-700/60 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-700/50 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Swords className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="plan-preview-title" className="text-lg font-bold tracking-tight text-white">
                Pre-Flight Tournament Plan
              </h2>
              <p className="text-xs text-slate-400">
                Review the plan or adjust limits right here without closing.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isReplanning}
            onClick={onClose}
            aria-label="Close plan preview"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Rationale */}
        {plan.rationale && (
          <p className="text-sm text-slate-300 leading-relaxed bg-slate-900/50 border border-slate-700/40 rounded-xl p-3.5">
            {plan.rationale}
          </p>
        )}

        {/* Budget & Sizing Grid */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-slate-700/50 bg-slate-900/70 p-3.5">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Gavel className="w-3.5 h-3.5 text-amber-400" />
              Trials
            </div>
            <div className="mt-1 text-xl font-bold text-amber-400">
              {plan.numTrials}
              <span className="text-xs font-normal text-slate-500"> / {maxTrials} max</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-700/50 bg-slate-900/70 p-3.5">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-indigo-400" />
              Turns / Counsel
            </div>
            <div className="mt-1 text-xl font-bold text-indigo-300">
              {plan.turnsPerTrial}
              <span className="text-xs font-normal text-slate-500"> / {maxTurnsPerTrial} max</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-700/50 bg-slate-900/70 p-3.5">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              Estimated Tokens
            </div>
            <div className="mt-1 text-xl font-bold text-emerald-400">
              {plan.estimatedTokens.toLocaleString()}
              <span className="text-xs font-normal text-slate-500">
                {' '}/ {tokenLimit.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-700/50 bg-slate-900/70 p-3.5">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              Estimated Time
            </div>
            <div className="mt-1 text-xl font-bold text-sky-400">~{plan.estimatedSeconds}s</div>
          </div>
        </div>

        {/* Inline Editable Limits Panel (keeps modal open — nothing is lost!) */}
        {showLimits && (
          <div className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-4 space-y-3 animate-fade-in">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Adjust Limits &amp; Re-plan
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="plan-max-trials" className="text-xs text-slate-300 block">
                  Max Trials
                </label>
                <input
                  id="plan-max-trials"
                  type="number"
                  min={1}
                  max={20}
                  disabled={isReplanning}
                  value={draftMaxTrials}
                  onChange={(e) => setDraftMaxTrials(Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="plan-max-turns" className="text-xs text-slate-300 block">
                  Max Turns / Trial
                </label>
                <input
                  id="plan-max-turns"
                  type="number"
                  min={1}
                  max={10}
                  disabled={isReplanning}
                  value={draftMaxTurns}
                  onChange={(e) => setDraftMaxTurns(Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="plan-token-limit" className="text-xs text-slate-300 block">
                  Token Limit
                </label>
                <input
                  id="plan-token-limit"
                  type="number"
                  min={1150}
                  max={200000}
                  step={500}
                  disabled={isReplanning}
                  value={draftTokenLimit}
                  onChange={(e) => setDraftTokenLimit(Number(e.target.value) || 1150)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isReplanning}
                onClick={() => {
                  setDraftMaxTrials(maxTrials);
                  setDraftMaxTurns(maxTurnsPerTrial);
                  setDraftTokenLimit(tokenLimit);
                  setShowLimits(false);
                }}
                className="rounded-lg px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isReplanning}
                onClick={handleReplan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {isReplanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Re-planning...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{hasChanges ? 'Apply & Re-plan' : 'Re-plan Now'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Candidate Pool */}
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            Candidate Pool ({plan.candidates.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {plan.candidates.map((candidate, idx) => (
              <span
                key={`${candidate}-${String(idx)}`}
                className="rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-100"
              >
                {candidate}
              </span>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-700/50">
          <button
            type="button"
            disabled={isReplanning}
            onClick={() => setShowLimits((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
            <span>{showLimits ? 'Hide Limits' : 'Adjust Limits'}</span>
          </button>
          <button
            type="button"
            disabled={isReplanning}
            onClick={onStart}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Gavel className="w-4 h-4" />
            <span>Start Tournament</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default PlanPreviewModal;
