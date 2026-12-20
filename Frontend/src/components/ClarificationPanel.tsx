import { useState, type FormEvent } from 'react';
import { MessageCircleQuestion, Send, User } from 'lucide-react';
import type { ClarifyingQuestion, ClarifyingAnswer } from '../types/courtroom';

export interface ClarificationPanelProps {
  questions: ClarifyingQuestion[];
  onSubmit: (answers: ClarifyingAnswer[]) => void;
  onSkip: () => void;
}

/**
 * Panel shown when advocates request personal context from the user.
 * Displays clarifying questions and collects answers before the debate begins.
 */
export function ClarificationPanel({
  questions,
  onSubmit,
  onSkip,
}: ClarificationPanelProps): React.JSX.Element {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const q of questions) {
      initial[q.id] = '';
    }
    return initial;
  });

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    const formatted: ClarifyingAnswer[] = questions.map((q) => ({
      id: q.id,
      question: q.question,
      answer: answers[q.id] || 'No answer provided',
    }));
    onSubmit(formatted);
  };

  const hasAnyAnswer = Object.values(answers).some((a) => a.trim().length > 0);

  return (
    <div className="w-full max-w-4xl mx-auto glass-panel p-5 sm:p-6 shadow-2xl animate-fade-in space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3 pb-3 border-b border-slate-700/40">
        <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
          <MessageCircleQuestion className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-white">
            Advocates Need Your Context
          </h3>
          <p className="text-xs text-slate-400">
            Answer these questions to help the advocates build stronger, personalized
            arguments. You can skip if you prefer a general debate.
          </p>
        </div>
      </div>

      {/* Questions Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {questions.map((q, idx) => (
          <div key={q.id} className="space-y-2">
            <div className="flex items-start gap-2">
              <span className="text-xs font-bold text-indigo-400 mt-0.5 shrink-0">
                Q{String(idx + 1)}.
              </span>
              <div className="flex-1">
                <p className="text-sm text-slate-200 font-medium">{q.question}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Asked by{' '}
                  <span className="text-amber-400/80 font-medium">{q.fromCounsel}</span>
                  {' — '}
                  {q.purpose}
                </p>
              </div>
            </div>
            <div className="pl-6">
              <div className="relative">
                <User className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="text"
                  value={answers[q.id] ?? ''}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                  placeholder="Your answer..."
                  className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                />
              </div>
            </div>
          </div>
        ))}

        {/* Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-700/40">
          <button
            type="button"
            onClick={onSkip}
            className="text-xs text-slate-400 hover:text-slate-300 underline underline-offset-2 transition-colors"
          >
            Skip — proceed without context
          </button>
          <button
            type="submit"
            disabled={!hasAnyAnswer}
            className="btn-primary inline-flex items-center gap-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
            <span>Submit Answers</span>
          </button>
        </div>
      </form>
    </div>
  );
}
