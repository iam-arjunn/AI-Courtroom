import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { ArrowRight, FileText, Loader2, Square } from 'lucide-react';

export interface PromptInputProps {
  onSubmit: (prompt: string) => void;
  onCancel: () => void;
  onReopenPlan?: () => void;
  isRunning: boolean;
  isPlanning?: boolean;
  disabled: boolean;
}

/**
 * Clean executive case composer with zero hardcoded suggestion pills.
 */
export const PromptInput: React.FC<PromptInputProps> = ({
  onSubmit,
  onCancel,
  onReopenPlan,
  isRunning,
  isPlanning = false,
  disabled,
}) => {
  const [prompt, setPrompt] = useState<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 132), 300)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [prompt, adjustHeight]);

  const busy = isRunning || isPlanning;

  const handleSubmit = (e?: FormEvent): void => {
    if (e) e.preventDefault();
    if (busy) {
      onCancel();
      return;
    }
    const trimmed = prompt.trim();
    if (!disabled && trimmed.length > 0) {
      onSubmit(trimmed);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!busy && !disabled && prompt.trim().length > 0) {
        onSubmit(prompt.trim());
      }
    }
  };

  const isSubmitDisabled = disabled || !prompt.trim();

  return (
    <div className="w-full max-w-3xl mx-auto rounded-xl border border-zinc-800 bg-[#111113] shadow-[0_1px_0_0_rgba(255,255,255,0.03)_inset]">
      <form onSubmit={handleSubmit}>
        <div className="p-4 sm:p-5">
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled || busy}
            placeholder="Describe the decision, investment, or trade-off you want put on trial..."
            className="w-full bg-transparent text-zinc-100 placeholder-zinc-600 text-[15px] leading-relaxed min-h-[132px] max-h-[300px] resize-none focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-zinc-800/80 bg-[#0d0d0f] rounded-b-xl">
          <div className="text-[11px] text-zinc-500 flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-[10px]">
              Ctrl
            </kbd>
            <span>+</span>
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-[10px]">
              Enter
            </kbd>
            <span className="hidden sm:inline ml-1">to submit case</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {onReopenPlan && !busy && (
              <button
                type="button"
                onClick={onReopenPlan}
                className="btn-secondary inline-flex items-center justify-center gap-1.5 text-xs py-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-zinc-400" />
                <span>View Last Plan</span>
              </button>
            )}

            {isPlanning ? (
              <button
                type="button"
                disabled
                className="btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 cursor-wait"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Preparing Brief...</span>
              </button>
            ) : isRunning ? (
              <button
                type="button"
                onClick={onCancel}
                className="btn-danger w-full sm:w-auto inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                <span>Stop Proceedings</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSubmitDisabled}
                className="btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Analyze Case</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default PromptInput;
