import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Gavel, X, Sparkles } from 'lucide-react';

export interface PromptInputProps {
  onSubmit: (prompt: string) => void;
  onCancel: () => void;
  isRunning: boolean;
  disabled: boolean;
}

interface SamplePrompt {
  id: string;
  mode: 'idea' | 'showdown';
  text: string;
}

const SAMPLE_PROMPTS: readonly SamplePrompt[] = [
  {
    id: 'idea-1',
    mode: 'idea',
    text: 'Idea: Launch an AI micro-SaaS for local clinics',
  },
  {
    id: 'idea-2',
    mode: 'idea',
    text: 'Idea: Should I migrate our monolith to microservices?',
  },
  {
    id: 'showdown-1',
    mode: 'showdown',
    text: 'Showdown: Next.js vs. Vite + React for a B2B dashboard',
  },
  {
    id: 'showdown-2',
    mode: 'showdown',
    text: 'Showdown: Buy a house vs. rent and invest',
  },
];

/**
 * Hero input component where users submit a single idea to debate or
 * pit two options against each other for judicial scrutiny.
 */
export const PromptInput: React.FC<PromptInputProps> = ({
  onSubmit,
  onCancel,
  isRunning,
  disabled,
}) => {
  const [prompt, setPrompt] = useState<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-expand textarea height based on content
  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 100), 280)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [prompt, adjustHeight]);

  const handleSubmit = (e?: FormEvent): void => {
    if (e) {
      e.preventDefault();
    }

    if (isRunning) {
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
      if (!isRunning && !disabled && prompt.trim().length > 0) {
        onSubmit(prompt.trim());
      }
    }
  };

  const handleSelectSample = (sampleText: string): void => {
    if (isRunning || disabled) return;
    setPrompt(sampleText);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const isSubmitDisabled = disabled || !prompt.trim();

  return (
    <div className="w-full max-w-4xl mx-auto glass-panel p-5 sm:p-6 shadow-2xl space-y-4">
      {/* Input Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled || isRunning}
            placeholder="Present an idea to validate, or pit 'This vs. That' in a courtroom showdown..."
            className="w-full bg-slate-900/90 text-slate-100 placeholder-slate-500 border border-slate-700/60 rounded-xl p-4 min-h-[100px] max-h-[280px] text-sm sm:text-base leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-inner"
          />
        </div>

        {/* Sample Prompt Pills */}
        <div className="space-y-2">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-medium">Sample Inquiries:</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((sample) => {
              const isIdea = sample.mode === 'idea';
              return (
                <button
                  key={sample.id}
                  type="button"
                  disabled={disabled || isRunning}
                  onClick={() => handleSelectSample(sample.text)}
                  className={`text-xs px-3 py-1.5 rounded-lg border transition-all text-left duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
                    isIdea
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-500/50'
                      : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 hover:border-indigo-500/50'
                  }`}
                >
                  {sample.text}
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Controls & Keyboard Shortcut Hint */}
        <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-700/40">
          <div className="text-xs text-slate-400 flex items-center space-x-2">
            <span className="hidden sm:inline">Shortcut:</span>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[11px]">
              Ctrl + Enter
            </kbd>
            <span className="hidden sm:inline">to convene court</span>
          </div>

          {/* Convene / Cancel Primary Button */}
          {isRunning ? (
            <button
              type="button"
              onClick={onCancel}
              className="btn-danger w-full sm:w-auto inline-flex items-center justify-center space-x-2 text-sm font-semibold shadow-lg shadow-rose-900/30"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="btn-primary w-full sm:w-auto inline-flex items-center justify-center space-x-2 text-sm font-semibold shadow-lg shadow-indigo-900/30"
            >
              <Gavel className="w-4 h-4" />
              <span>Convene Court</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default PromptInput;
