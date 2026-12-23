import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px] animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isReplanning) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-zinc-800 bg-[#111113] text-zinc-100 shadow-2xl animate-slide-in-up">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-zinc-800/80">
          <div>
            <div className="label-eyebrow mb-1">Trial Strategist • Pre-Flight Brief</div>
            <h2 id="plan-preview-title" className="text-base font-semibold tracking-tight text-zinc-100">
              Confirm Tournament Scope
            </h2>
          </div>
          <button
            type="button"
            disabled={isReplanning}
            onClick={onClose}
            aria-label="Close plan preview"
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {plan.rationale && (
            <p className="text-sm text-zinc-400 leading-relaxed">{plan.rationale}</p>
          )}

          {/* Hairline-divided metrics strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800 border border-zinc-800 rounded-lg bg-[#0c0c0e]">
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500">Trials</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular text-zinc-100">
                {plan.numTrials}
                <span className="text-[11px] font-normal text-zinc-600">/{maxTrials}</span>
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500">Turns / Side</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular text-zinc-100">
                {plan.turnsPerTrial}
                <span className="text-[11px] font-normal text-zinc-600">/{maxTurnsPerTrial}</span>
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500">Est. Tokens</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular text-zinc-100">
                {plan.estimatedTokens.toLocaleString()}
              </div>
              <div className="text-[10px] font-mono text-zinc-600">
                cap {tokenLimit.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-zinc-500">Est. Time</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular text-zinc-100">
                ~{plan.estimatedSeconds}s
              </div>
            </div>
          </div>

          {/* Inline Editable Limits */}
          {showLimits && (
            <div className="rounded-lg border border-zinc-700/80 bg-[#0c0c0e] p-4 space-y-3 animate-fade-in">
              <div className="label-eyebrow text-zinc-400">Adjust Budget Limits</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="plan-max-trials" className="text-xs text-zinc-400 block">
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
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 font-mono tabular focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="plan-max-turns" className="text-xs text-zinc-400 block">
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
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 font-mono tabular focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="plan-token-limit" className="text-xs text-zinc-400 block">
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
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 font-mono tabular focus:outline-none focus:border-zinc-500"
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
                  className="btn-ghost text-xs py-1.5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isReplanning}
                  onClick={handleReplan}
                  className="btn-secondary inline-flex items-center gap-1.5 text-xs py-1.5 cursor-pointer"
                >
                  {isReplanning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Recalculating...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{hasChanges ? 'Apply & Re-plan' : 'Re-plan'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Candidate Slate */}
          <div>
            <div className="label-eyebrow mb-2.5">
              Candidate Slate ({plan.candidates.length})
            </div>
            <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg bg-[#0c0c0e]">
              {plan.candidates.map((candidate, idx) => (
                <div
                  key={`${candidate}-${String(idx)}`}
                  className="flex items-center gap-3 px-3.5 py-2 text-sm"
                >
                  <span className="font-mono text-[11px] text-zinc-600 tabular w-5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-zinc-200 font-medium">{candidate}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-zinc-800/80 bg-[#0d0d0f] rounded-b-xl">
          <button
            type="button"
            disabled={isReplanning}
            onClick={() => setShowLimits((prev) => !prev)}
            className="btn-secondary inline-flex items-center gap-1.5 text-xs py-2 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
            <span>{showLimits ? 'Hide Limits' : 'Adjust Limits'}</span>
          </button>

          <button
            type="button"
            disabled={isReplanning}
            onClick={onStart}
            className="btn-primary inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Start Tournament</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default PlanPreviewModal;
