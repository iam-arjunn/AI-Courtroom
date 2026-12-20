import React from 'react';
import { Scale, Settings, Clock } from 'lucide-react';

export interface TopBarProps {
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  hasApiKey: boolean;
}

/**
 * Top navigation bar featuring the AI-Courtroom branding,
 * history drawer trigger, and settings drawer trigger with API key indicator.
 */
export const TopBar: React.FC<TopBarProps> = ({
  onOpenSettings,
  onOpenHistory,
  hasApiKey,
}) => {
  return (
    <header className="sticky top-0 z-50 bg-slate-900/80 backdrop-blur-md border-b border-slate-700/50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Left: Scale icon + AI-Courtroom text logo */}
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-inner">
            <Scale className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-lg font-bold tracking-tight text-white">
                AI<span className="text-indigo-400">-Courtroom</span>
              </span>
              <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 tracking-wider hidden sm:inline-block">
                Deliberator
              </span>
            </div>
            <p className="text-xs text-slate-400 hidden md:block">
              Adversarial AI Analysis & Verdict Engine
            </p>
          </div>
        </div>

        {/* Right: History & Settings buttons */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          {/* History Button */}
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex items-center space-x-2 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 border border-slate-700/50 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-slate-500"
            title="Open Case History"
          >
            <Clock className="w-4 h-4 text-slate-400" />
            <span className="hidden sm:inline">History</span>
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="relative flex items-center space-x-2 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 border border-slate-700/50 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            title={hasApiKey ? 'Settings (API Key Configured)' : 'Settings (API Key Required)'}
          >
            <Settings className="w-4 h-4 text-slate-400" />
            <span className="hidden sm:inline">Settings</span>

            {/* Small green dot indicator when hasApiKey is true */}
            {hasApiKey && (
              <span
                className="absolute top-1.5 right-1.5 sm:relative sm:top-auto sm:right-auto w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-slate-900 animate-pulse"
                aria-label="API key is active"
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
