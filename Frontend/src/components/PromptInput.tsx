import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Gavel, Loader2, X } from 'lucide-react';

export interface PromptInputProps {
  onSubmit: (prompt: string) => void;
  onCancel: () => void;
  isRunning: boolean;
  isPlanning?: boolean;
  disabled: boolean;
}

/**
 * Clean hero prompt input with zero hardcoded suggestion pills.
 * Supports Ctrl+Enter / Cmd+Enter submission.
 */
export const PromptInput: React.FC<PromptInputProps> = ({
  onSubmit,
  onCancel,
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
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 110), 280)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [prompt, adjustHeight]);

  const busy = isRunning || isPlanning;

  const handleSubmit = (e?: FormEvent): void => {
    if (e) {
      e.preventDefault();
    }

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
    <div className="w-full max-w-4xl mx-auto glass-panel p-5 sm:p-6 shadow-2xl space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled || busy}
            placeholder="Describe your decision, dilemma, or comparison to put on trial..."
            className="w-full bg-slate-900/90 text-slate-100 placeholder-slate-500 border border-slate-700/60 rounded-xl p-4 min-h-[110px] max-h-[280px] text-sm sm:text-base leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-inner"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-700/40">
          <div className="text-xs text-slate-400 flex items-center space-x-2">
            <span className="hidden sm:inline">Shortcut:</span>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[11px]">
              Ctrl + Enter
            </kbd>
            <span className="hidden sm:inline">to plan tournament</span>
          </div>

          {isPlanning ? (
            <button
              type="button"
              disabled
              className="btn-primary w-full sm:w-auto inline-flex items-center justify-center space-x-2 text-sm font-semibold opacity-80"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Planning Tournament...</span>
            </button>
          ) : isRunning ? (
            <button
              type="button"
              onClick={onCancel}
              className="btn-danger w-full sm:w-auto inline-flex items-center justify-center space-x-2 text-sm font-semibold shadow-lg shadow-rose-900/30"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
              <span>Stop Tournament</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="btn-primary w-full sm:w-auto inline-flex items-center justify-center space-x-2 text-sm font-semibold shadow-lg shadow-indigo-900/30"
            >
              <Gavel className="w-4 h-4" />
              <span>Plan &amp; Convene Court</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default PromptInput;
