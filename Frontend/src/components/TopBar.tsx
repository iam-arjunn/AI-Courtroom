import React from 'react';
import { Scale, Settings, History } from 'lucide-react';

export interface TopBarProps {
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  hasApiKey: boolean;
}

/**
 * Minimalist institutional top bar (Linear / Harvey AI aesthetic).
 */
export const TopBar: React.FC<TopBarProps> = ({
  onOpenSettings,
  onOpenHistory,
  hasApiKey,
}) => {
  return (
    <header className="sticky top-0 z-40 h-14 bg-[#09090b]/90 backdrop-blur-md border-b border-zinc-800/80">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
        {/* Left: Crisp wordmark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
            <Scale className="w-3.5 h-3.5 text-zinc-100" strokeWidth={1.8} />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100 truncate">
            AI-Courtroom
          </span>
          <span className="hidden sm:inline-block h-3.5 w-px bg-zinc-800" aria-hidden="true" />
          <span className="hidden sm:inline-block text-xs text-zinc-500 truncate">
            Adversarial Decision Engine
          </span>
        </div>

        {/* Right: Quiet status & actions */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium ${
              hasApiKey
                ? 'border-zinc-800 bg-zinc-900/70 text-zinc-300'
                : 'border-amber-500/25 bg-amber-500/5 text-amber-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                hasApiKey ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            {hasApiKey ? 'API Configured' : 'API Key Missing'}
          </span>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 border border-zinc-800/80 transition-colors cursor-pointer"
            title="Case Archive"
          >
            <History className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">History</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 border border-zinc-800/80 transition-colors cursor-pointer"
            title="Configuration"
          >
            <Settings className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
