import { Check, Loader2 } from 'lucide-react';
import type { OrchestratorState, StepProgress } from '../types/courtroom';

export interface PipelineStepperProps {
  progress: StepProgress | null;
  isRunning: boolean;
}

interface StepDefinition {
  state: OrchestratorState;
  label: string;
  stepNumber: number;
}

const STEPS: readonly StepDefinition[] = [
  { state: 'FRAMING', label: 'Framing', stepNumber: 1 },
  { state: 'CLARIFYING', label: 'Clarification', stepNumber: 2 },
  { state: 'OPENING_ARGUMENTS', label: 'Opening', stepNumber: 3 },
  { state: 'REBUTTALS', label: 'Rebuttals', stepNumber: 4 },
  { state: 'DELIBERATING', label: 'Verdict', stepNumber: 5 },
];

const STATE_ORDER: Record<OrchestratorState, number> = {
  IDLE: -1,
  FRAMING: 0,
  CLARIFYING: 1,
  OPENING_ARGUMENTS: 2,
  REBUTTALS: 3,
  DELIBERATING: 4,
  COMPLETED: 5,
  ERROR: 0,
};

/**
 * Horizontal progress stepper shown during case execution.
 * Visualizes 5 judicial phases: Framing, Clarification, Opening, Rebuttals, Verdict.
 */
export const PipelineStepper: React.FC<PipelineStepperProps> = ({
  progress,
  isRunning,
}) => {
  const isVisible =
    isRunning || (progress !== null && progress.state !== 'IDLE');

  if (!isVisible) {
    return null;
  }

  const currentState = progress?.state ?? (isRunning ? 'FRAMING' : 'IDLE');
  const currentIndex = STATE_ORDER[currentState];
  const isCompleted = currentState === 'COMPLETED';

  const modeBadge = progress?.caseMode
    ? progress.caseMode === 'SINGLE_IDEA'
      ? {
          text: 'IDEA EVALUATION',
          className:
            'bg-amber-500/10 text-amber-400 border border-amber-500/30 shadow-sm shadow-amber-500/10',
        }
      : {
          text: 'HEAD-TO-HEAD SHOWDOWN',
          className:
            'bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 shadow-sm shadow-indigo-500/10',
        }
    : null;

  return (
    <div className="w-full max-w-4xl mx-auto glass-panel p-5 sm:p-6 shadow-xl transition-all duration-300 animate-fade-in space-y-6">
      {/* Top Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/40 pb-3">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Case Proceedings
          </span>
          {modeBadge && (
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tracking-wide transition-colors ${modeBadge.className}`}
            >
              {modeBadge.text}
            </span>
          )}
        </div>

        {isRunning && (
          <div className="flex items-center space-x-2 text-xs text-indigo-400 font-medium animate-pulse">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span>Court is in Session</span>
          </div>
        )}
      </div>

      {/* Stepper Progress Bar */}
      <div className="relative px-1 sm:px-4">
        <div className="flex items-center justify-between relative z-10">
          {STEPS.map((step, idx) => {
            const isStepCompleted = isCompleted || currentIndex > idx;
            const isStepActive = !isCompleted && currentIndex === idx;

            return (
              <div
                key={step.state}
                className="flex flex-col items-center group relative cursor-default"
              >
                <div
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-semibold text-xs transition-all duration-300 ${
                    isStepCompleted
                      ? 'bg-emerald-500/20 text-emerald-400 border-2 border-emerald-500 shadow-md shadow-emerald-500/20'
                      : isStepActive
                        ? 'bg-indigo-600 text-white border-2 border-indigo-400 ring-4 ring-indigo-500/30 shadow-lg shadow-indigo-500/30 animate-pulse'
                        : 'bg-slate-800/90 text-slate-500 border-2 border-slate-700'
                  }`}
                >
                  {isStepCompleted ? (
                    <Check className="w-5 h-5 stroke-[2.5]" />
                  ) : isStepActive ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span>{String(step.stepNumber)}</span>
                  )}
                </div>

                <span
                  className={`mt-2 text-[11px] sm:text-xs font-medium text-center transition-colors duration-200 ${
                    isStepCompleted
                      ? 'text-emerald-400'
                      : isStepActive
                        ? 'text-indigo-300 font-semibold'
                        : 'text-slate-500'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Connecting Progress Lines */}
        <div className="absolute top-[18px] sm:top-5 left-6 right-6 h-0.5 -translate-y-1/2 bg-slate-800 z-0">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-indigo-500 transition-all duration-500 ease-in-out"
            style={{
              width: isCompleted
                ? '100%'
                : currentIndex <= 0
                  ? '0%'
                  : `${String(Math.min(100, (currentIndex / (STEPS.length - 1)) * 100))}%`,
            }}
          />
        </div>
      </div>

      {/* Status Details Box */}
      {(progress?.message ??
        progress?.counsel1Label ??
        progress?.counsel2Label) && (
        <div className="glass-panel-darker p-3.5 sm:p-4 rounded-lg border border-slate-700/50 space-y-2">
          {progress?.message && (
            <p className="text-sm text-slate-200 flex items-center space-x-2">
              {isRunning && (
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping inline-block" />
              )}
              <span>{progress.message}</span>
            </p>
          )}

          {(progress?.counsel1Label ?? progress?.counsel2Label) && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-400 font-medium">
                Active Advocates:
              </span>
              {progress?.counsel1Label && (
                <span className="px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-300 font-medium">
                  {progress.counsel1Label}
                </span>
              )}
              {progress?.counsel1Label && progress?.counsel2Label && (
                <span className="text-slate-500 font-semibold italic text-[11px]">
                  vs
                </span>
              )}
              {progress?.counsel2Label && (
                <span className="px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 font-medium">
                  {progress.counsel2Label}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PipelineStepper;
