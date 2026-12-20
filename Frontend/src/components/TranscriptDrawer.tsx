import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ChevronDown,
  ChevronUp,
  Scale,
  Shield,
  Swords,
  ScrollText,
  ExternalLink,
  User,
} from 'lucide-react';
import type {
  CaseFraming,
  ClarifyingAnswer,
  OpeningArgument,
  Rebuttal,
} from '../types/courtroom';

export interface TranscriptDrawerProps {
  framing: CaseFraming;
  clarifyingAnswers?: ClarifyingAnswer[];
  openingArguments: [OpeningArgument, OpeningArgument];
  rebuttals: [Rebuttal, Rebuttal];
}

const markdownRenderers = {
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="mb-2 last:mb-0 text-slate-200 text-sm leading-relaxed">{children}</p>
  ),
  strong: ({ children }: { children?: React.ReactNode }) => (
    <strong className="font-semibold text-white">{children}</strong>
  ),
  em: ({ children }: { children?: React.ReactNode }) => (
    <em className="italic text-slate-300">{children}</em>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="list-disc pl-5 my-2 space-y-1.5 text-slate-200 text-sm">{children}</ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="list-decimal pl-5 my-2 space-y-1.5 text-slate-200 text-sm">{children}</ol>
  ),
  li: ({ children }: { children?: React.ReactNode }) => (
    <li className="leading-relaxed">{children}</li>
  ),
  code: ({ children }: { children?: React.ReactNode }) => (
    <code className="px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300 font-mono text-xs border border-slate-700/60">
      {children}
    </code>
  ),
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="border-l-2 border-slate-600 pl-3 my-2 text-slate-400 italic">
      {children}
    </blockquote>
  ),
};

const SourceLinks: React.FC<{ sources?: string[] }> = ({ sources }) => {
  if (!sources || sources.length === 0) return null;
  return (
    <div className="mt-4 pt-3 border-t border-slate-800/80">
      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
        Web Research Sources
      </span>
      <ul className="space-y-1">
        {sources.map((url, idx) => {
          let displayHost = url;
          try {
            displayHost = new URL(url).hostname.replace(/^www\./, '');
          } catch {
            // Keep raw string if URL parsing fails
          }
          return (
            <li key={`${url}-${idx}`} className="truncate">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 transition-colors max-w-full"
                title={url}
              >
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{displayHost}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * Collapsible courtroom transcript viewer.
 * Provides the full verbatim record of opening arguments and cross-examination rebuttals,
 * rendered in a dual-counsel responsive layout.
 */
export const TranscriptDrawer: React.FC<TranscriptDrawerProps> = ({
  framing,
  clarifyingAnswers,
  openingArguments,
  rebuttals,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // Pair arguments to corresponding counsels safely
  const counsel1Arg =
    openingArguments.find((a) => a.counselLabel === framing.counsel1Label) ??
    openingArguments[0];
  const counsel2Arg =
    openingArguments.find((a) => a.counselLabel === framing.counsel2Label) ??
    openingArguments[1];

  const counsel1Reb =
    rebuttals.find((r) => r.counselLabel === framing.counsel1Label) ??
    rebuttals[0];
  const counsel2Reb =
    rebuttals.find((r) => r.counselLabel === framing.counsel2Label) ??
    rebuttals[1];

  const counsel1Points = counsel1Arg?.points ?? [];
  const counsel2Points = counsel2Arg?.points ?? [];
  const counsel1RebuttalPoints = counsel1Reb?.rebuttalPoints ?? [];
  const counsel2RebuttalPoints = counsel2Reb?.rebuttalPoints ?? [];

  return (
    <section aria-label="Courtroom Transcript" className="w-full mt-6">
      {/* Toggle Button */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between px-5 py-4 glass-panel hover:bg-slate-800/80 transition-all duration-200 text-slate-200 font-medium group cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900"
        aria-expanded={isExpanded}
        aria-controls="courtroom-transcript-content"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 group-hover:bg-indigo-500/20 group-hover:text-indigo-300 transition-colors">
            <ScrollText className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="text-left">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-white">
                {isExpanded ? 'Hide Courtroom Transcript' : 'View Courtroom Transcript'}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-700/60 text-slate-300 border border-slate-600/40">
                Official Record
              </span>
            </div>
            <p className="text-xs text-slate-400 hidden sm:block">
              Full proceedings: Opening statements, cross-examination, and rebuttals
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-slate-400 group-hover:text-white transition-colors">
          <span className="text-xs font-medium hidden md:inline">
            {isExpanded ? 'Collapse' : 'Expand'}
          </span>
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 transition-transform duration-200" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-5 h-5 transition-transform duration-200" aria-hidden="true" />
          )}
        </div>
      </button>

      {/* Expandable Transcript Content with Smooth Transition */}
      <div
        id="courtroom-transcript-content"
        className={`transition-all duration-300 ease-in-out overflow-hidden ${
          isExpanded ? 'max-h-[9000px] opacity-100 mt-4' : 'max-h-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="space-y-8 p-1">
          {/* ───────────────── Personal Context (if provided) ───────────────── */}
          {clarifyingAnswers && clarifyingAnswers.length > 0 && (
            <div className="glass-panel-darker p-4 sm:p-5 rounded-xl border border-amber-500/25 border-l-4 border-l-amber-500 space-y-3">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Personal Context Submitted to Court
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {clarifyingAnswers.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg bg-slate-800/40 border border-slate-700/40 space-y-1"
                  >
                    <p className="text-[11px] text-slate-400">{item.question}</p>
                    <p className="text-xs text-slate-100 font-medium">{item.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ───────────────── Round 1: Opening Statements ───────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                    Round 1: Opening Statements
                  </h3>
                  <p className="text-xs text-slate-400">
                    Initial legal framing and affirmative arguments presented by both counsels
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Counsel 1 Opening Arguments (Indigo Accent) */}
              <div className="glass-panel-darker p-5 rounded-xl border border-slate-700/40 border-t-4 border-t-indigo-500 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                        Lead Counsel 1
                      </span>
                      <h4 className="text-base font-bold text-white">
                        {framing.counsel1Label}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      Advocate
                    </span>
                  </div>

                  {framing.counsel1Thesis && (
                    <div className="p-3 mb-4 rounded-lg bg-slate-800/40 border border-slate-700/30">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-1">
                        Core Thesis
                      </span>
                      <p className="text-xs text-slate-300 italic">
                        "{framing.counsel1Thesis}"
                      </p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {counsel1Points.map((point, index) => (
                      <div
                        key={index}
                        className="p-3.5 rounded-lg bg-slate-800/30 border border-slate-700/30 flex items-start gap-3"
                      >
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-xs font-bold shrink-0 mt-0.5">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <ReactMarkdown components={markdownRenderers}>
                            {point}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <SourceLinks sources={counsel1Arg?.sources} />
              </div>

              {/* Counsel 2 Opening Arguments (Rose Accent) */}
              <div className="glass-panel-darker p-5 rounded-xl border border-slate-700/40 border-t-4 border-t-rose-500 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                        Lead Counsel 2
                      </span>
                      <h4 className="text-base font-bold text-white">
                        {framing.counsel2Label}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                      Opposition
                    </span>
                  </div>

                  {framing.counsel2Thesis && (
                    <div className="p-3 mb-4 rounded-lg bg-slate-800/40 border border-slate-700/30">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-1">
                        Core Thesis
                      </span>
                      <p className="text-xs text-slate-300 italic">
                        "{framing.counsel2Thesis}"
                      </p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {counsel2Points.map((point, index) => (
                      <div
                        key={index}
                        className="p-3.5 rounded-lg bg-slate-800/30 border border-slate-700/30 flex items-start gap-3"
                      >
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500/20 text-rose-300 font-mono text-xs font-bold shrink-0 mt-0.5">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <ReactMarkdown components={markdownRenderers}>
                            {point}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <SourceLinks sources={counsel2Arg?.sources} />
              </div>
            </div>
          </div>

          {/* ───────────────── Round 2: Cross-Examination & Rebuttals ───────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <Swords className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                    Round 2: Cross-Examination & Rebuttals
                  </h3>
                  <p className="text-xs text-slate-400">
                    Direct counter-arguments, vulnerability probing, and cross-examination
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Counsel 1 Rebuttal (Indigo Accent) */}
              <div className="glass-panel-darker p-5 rounded-xl border border-slate-700/40 border-t-4 border-t-indigo-500 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                        {framing.counsel1Label}
                      </span>
                      <h4 className="text-base font-bold text-white">
                        Rebuttal & Counter-Examination
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                      <Shield className="w-3 h-3" aria-hidden="true" />
                      Defense
                    </span>
                  </div>

                  <div className="space-y-3">
                    {counsel1RebuttalPoints.map((point, index) => (
                      <div
                        key={index}
                        className="p-3.5 rounded-lg bg-slate-800/30 border border-slate-700/30 flex items-start gap-3"
                      >
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-xs font-bold shrink-0 mt-0.5">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <ReactMarkdown components={markdownRenderers}>
                            {point}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <SourceLinks sources={counsel1Reb?.sources} />
              </div>

              {/* Counsel 2 Rebuttal (Rose Accent) */}
              <div className="glass-panel-darker p-5 rounded-xl border border-slate-700/40 border-t-4 border-t-rose-500 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                        {framing.counsel2Label}
                      </span>
                      <h4 className="text-base font-bold text-white">
                        Rebuttal & Counter-Examination
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                      <Swords className="w-3 h-3" aria-hidden="true" />
                      Critique
                    </span>
                  </div>

                  <div className="space-y-3">
                    {counsel2RebuttalPoints.map((point, index) => (
                      <div
                        key={index}
                        className="p-3.5 rounded-lg bg-slate-800/30 border border-slate-700/30 flex items-start gap-3"
                      >
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500/20 text-rose-300 font-mono text-xs font-bold shrink-0 mt-0.5">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <ReactMarkdown components={markdownRenderers}>
                            {point}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <SourceLinks sources={counsel2Reb?.sources} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default TranscriptDrawer;
