import { useState, useEffect } from 'react';
import {
  X,
  Eye,
  EyeOff,
  ExternalLink,
  CheckCircle,
  XCircle,
  Loader2,
  Sliders,
  Shield,
  Key,
  Cpu,
  AlertTriangle,
  Flame,
  Globe,
  Search,
  RefreshCw,
  Swords,
  MessageCircleQuestion,
} from 'lucide-react';
import { fetchAvailableModels, testConnection } from '../services/api';
import { AVAILABLE_MODELS, type AppSettings } from '../types/courtroom';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  replanMode?: boolean;
  onSaveAndReplan?: () => void;
}

type ConnectionStatus = 'idle' | 'testing' | 'success' | 'failure';

/**
 * Centralized BYOK configuration modal.
 * Configures API keys (Gemini + Tavily), backend URL, model, and temperatures.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  replanMode = false,
  onSaveAndReplan,
}) => {
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [showTavilyKey, setShowTavilyKey] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [liveModels, setLiveModels] = useState<Array<{ value: string; label: string }>>([]);
  const [loadingModels, setLoadingModels] = useState<boolean>(false);
  const [modelsError, setModelsError] = useState<string>('');

  const displayedModels = (() => {
    const base =
      liveModels.length > 0
        ? liveModels
        : AVAILABLE_MODELS.map((m) => ({ value: m.value, label: m.label }));
    if (settings.model && !base.some((m) => m.value === settings.model)) {
      return [{ value: settings.model, label: settings.model }, ...base];
    }
    return base;
  })();

  const handleLoadModels = async (): Promise<void> => {
    if (!settings.apiKey.trim()) {
      setModelsError('Enter your Gemini API key first.');
      return;
    }
    setLoadingModels(true);
    setModelsError('');
    try {
      const models = await fetchAvailableModels(settings.apiKey, settings.backendUrl);
      if (models.length > 0) {
        setLiveModels(models);
        if (!models.some((m) => m.value === settings.model)) {
          const preferred =
            models.find((m) => m.value === 'gemini-3.5-flash-lite') ?? models[0];
          if (preferred) {
            onUpdateSettings({ model: preferred.value });
          }
        }
      } else {
        setModelsError('No generateContent Gemini models returned for this key.');
      }
    } catch (err: unknown) {
      setModelsError(err instanceof Error ? err.message : 'Failed to load models.');
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    setConnectionStatus('idle');
    setFeedbackMessage('');
  }, [settings.apiKey, settings.model, settings.backendUrl]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleTestConnection = async (): Promise<void> => {
    if (!settings.apiKey.trim()) {
      setConnectionStatus('failure');
      setFeedbackMessage('Please enter an API key before testing connection.');
      return;
    }

    setConnectionStatus('testing');
    setFeedbackMessage('');

    try {
      await testConnection(settings.apiKey, settings.model, settings.backendUrl);
      setConnectionStatus('success');
      setFeedbackMessage(
        'Connection verified! Backend + Gemini API ready for deliberation.',
      );
    } catch (err: unknown) {
      setConnectionStatus('failure');
      const errMessage =
        err instanceof Error ? err.message : 'Unknown communication error';
      setFeedbackMessage(`Error: ${errMessage}`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="glass-panel w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 sm:p-7 shadow-2xl border border-slate-700/60 relative animate-slide-in-up space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-700/50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Sliders className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="text-xl font-bold text-white"
              >
                Courtroom Configuration
              </h2>
              <p className="text-xs text-slate-400">
                Manage API credentials, backend connection, and agent parameters
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* 1. Backend URL */}
        <section className="space-y-2">
          <label
            htmlFor="backend-url"
            className="text-sm font-semibold text-slate-200 flex items-center gap-2"
          >
            <Globe className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            Backend Server URL
          </label>
          <input
            id="backend-url"
            type="text"
            value={settings.backendUrl}
            onChange={(e) => onUpdateSettings({ backendUrl: e.target.value })}
            placeholder="http://localhost:8000"
            className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono transition-all"
          />
          <p className="text-xs text-slate-400">
            The FastAPI backend URL. Default: http://localhost:8000
          </p>
        </section>

        {/* 2. Gemini API Key */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="gemini-api-key"
              className="text-sm font-semibold text-slate-200 flex items-center gap-2"
            >
              <Key className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              Google Gemini API Key
            </label>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              Get free API key
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <div className="relative">
            <input
              id="gemini-api-key"
              type={showApiKey ? 'text' : 'password'}
              value={settings.apiKey}
              onChange={(e) => onUpdateSettings({ apiKey: e.target.value })}
              placeholder="AIzaSy..."
              className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg pl-3.5 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono transition-all"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((prev) => !prev)}
              aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white transition-colors"
            >
              {showApiKey ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {!settings.apiKey.trim() && (
            <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs leading-relaxed">
              <AlertTriangle
                className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Required. Get a free Google AI Studio API key to power the
                courtroom agents.
              </span>
            </div>
          )}
        </section>

        {/* 3. Tavily API Key */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="tavily-api-key"
              className="text-sm font-semibold text-slate-200 flex items-center gap-2"
            >
              <Search className="w-4 h-4 text-amber-400" aria-hidden="true" />
              Tavily Search API Key
            </label>
            <a
              href="https://app.tavily.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              Get free API key
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <div className="relative">
            <input
              id="tavily-api-key"
              type={showTavilyKey ? 'text' : 'password'}
              value={settings.tavilyApiKey}
              onChange={(e) =>
                onUpdateSettings({ tavilyApiKey: e.target.value })
              }
              placeholder="tvly-..."
              className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg pl-3.5 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono transition-all"
            />
            <button
              type="button"
              onClick={() => setShowTavilyKey((prev) => !prev)}
              aria-label={showTavilyKey ? 'Hide Tavily key' : 'Show Tavily key'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white transition-colors"
            >
              {showTavilyKey ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Optional. Enables real-time web search for advocates to ground
            arguments in real data. Without it, advocates argue from LLM
            knowledge only.
          </p>
        </section>

        {/* 4. Model Selection */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="model-select"
              className="text-sm font-semibold text-slate-200 flex items-center gap-2"
            >
              <Cpu className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              Deliberation LLM Model
            </label>
            <button
              type="button"
              onClick={() => void handleLoadModels()}
              disabled={loadingModels || !settings.apiKey.trim()}
              className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{loadingModels ? 'Loading...' : 'Refresh live models'}</span>
            </button>
          </div>
          <select
            id="model-select"
            value={settings.model}
            onChange={(e) => onUpdateSettings({ model: e.target.value })}
            className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent cursor-pointer transition-all"
          >
            {displayedModels.map((m) => (
              <option
                key={m.value}
                value={m.value}
                className="bg-slate-900 text-white"
              >
                {m.label}
              </option>
            ))}
          </select>
          {modelsError && (
            <p className="text-xs text-rose-400">{modelsError}</p>
          )}
        </section>

        {/* 5 & 6. Temperature Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
          <div className="space-y-2 bg-slate-900/40 p-3.5 rounded-xl border border-slate-700/40">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="advocate-temp"
                className="font-semibold text-slate-200 flex items-center gap-1.5"
              >
                <Flame
                  className="w-3.5 h-3.5 text-amber-400"
                  aria-hidden="true"
                />
                Advocate Creativity
              </label>
              <span className="font-mono font-bold text-indigo-400">
                {settings.advocateTemperature.toFixed(2)}
              </span>
            </div>
            <input
              id="advocate-temp"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.advocateTemperature}
              onChange={(e) =>
                onUpdateSettings({
                  advocateTemperature: parseFloat(e.target.value),
                })
              }
              className="w-full accent-indigo-500 cursor-pointer"
            />
            <p className="text-[11px] text-slate-400 leading-tight">
              Higher values foster divergent, persuasive rhetoric.
            </p>
          </div>

          <div className="space-y-2 bg-slate-900/40 p-3.5 rounded-xl border border-slate-700/40">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="judge-temp"
                className="font-semibold text-slate-200 flex items-center gap-1.5"
              >
                <Shield
                  className="w-3.5 h-3.5 text-emerald-400"
                  aria-hidden="true"
                />
                Judge Strictness
              </label>
              <span className="font-mono font-bold text-emerald-400">
                {settings.judgeTemperature.toFixed(2)}
              </span>
            </div>
            <input
              id="judge-temp"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.judgeTemperature}
              onChange={(e) =>
                onUpdateSettings({
                  judgeTemperature: parseFloat(e.target.value),
                })
              }
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <p className="text-[11px] text-slate-400 leading-tight">
              Lower values enforce objective, deterministic verdicts.
            </p>
          </div>
        </div>

        {/* 6. Tournament Budget & Questioning Controls */}
        <section className="pt-2 border-t border-slate-700/50 space-y-4">
          <div className="flex items-center gap-2">
            <Swords className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <span className="text-sm font-semibold text-slate-200">
              Tournament Limits &amp; Mid-Trial Q&amp;A
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1 bg-slate-900/40 p-3 rounded-xl border border-slate-700/40">
              <label
                htmlFor="max-trials"
                className="text-xs font-medium text-slate-300 block"
              >
                Max Trials
              </label>
              <input
                id="max-trials"
                type="number"
                min={1}
                max={20}
                value={settings.maxTrials}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                  onUpdateSettings({ maxTrials: val });
                }}
                className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="space-y-1 bg-slate-900/40 p-3 rounded-xl border border-slate-700/40">
              <label
                htmlFor="max-turns"
                className="text-xs font-medium text-slate-300 block"
              >
                Max Turns / Trial
              </label>
              <input
                id="max-turns"
                type="number"
                min={1}
                max={10}
                value={settings.maxTurnsPerTrial}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                  onUpdateSettings({ maxTurnsPerTrial: val });
                }}
                className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="space-y-1 bg-slate-900/40 p-3 rounded-xl border border-slate-700/40">
              <label
                htmlFor="token-limit"
                className="text-xs font-medium text-slate-300 block"
              >
                Token Limit
              </label>
              <input
                id="token-limit"
                type="number"
                min={1150}
                max={200000}
                step={500}
                value={settings.tokenLimit}
                onChange={(e) => {
                  const val = Math.max(1150, Math.min(200000, Number(e.target.value) || 4000));
                  onUpdateSettings({ tokenLimit: val });
                }}
                className="w-full bg-slate-900/80 border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/40 p-3.5 rounded-xl border border-slate-700/40">
            <label
              htmlFor="allow-mid-trial-q"
              className="flex items-start gap-2.5 cursor-pointer"
            >
              <input
                id="allow-mid-trial-q"
                type="checkbox"
                checked={settings.allowMidTrialQuestions}
                onChange={(e) =>
                  onUpdateSettings({ allowMidTrialQuestions: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 accent-amber-500"
              />
              <span>
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <MessageCircleQuestion className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Allow Mid-Trial Questions
                </span>
                <span className="text-[11px] text-slate-400 block">
                  Let counsels pause a trial to ask for missing personal context.
                </span>
              </span>
            </label>

            {settings.allowMidTrialQuestions && (
              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="max-q-per-trial"
                  className="text-xs text-slate-300"
                >
                  Max Qs/Trial
                </label>
                <input
                  id="max-q-per-trial"
                  type="number"
                  min={1}
                  max={5}
                  value={settings.maxQuestionsPerTrial}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(5, Number(e.target.value) || 1));
                    onUpdateSettings({ maxQuestionsPerTrial: val });
                  }}
                  className="w-16 bg-slate-900/80 border border-slate-700/50 rounded-lg px-2 py-1 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            )}
          </div>
        </section>

        {/* 7. Test Connection */}
        <section className="pt-2 border-t border-slate-700/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 block">
                Connection Diagnostics
              </span>
              <span className="text-xs text-slate-400">
                Tests backend server + Gemini API connectivity
              </span>
            </div>

            <button
              type="button"
              disabled={connectionStatus === 'testing'}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {connectionStatus === 'testing' ? (
                <>
                  <Loader2
                    className="w-4 h-4 animate-spin text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>Testing...</span>
                </>
              ) : (
                <>
                  <Cpu
                    className="w-4 h-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <span>Test Connection</span>
                </>
              )}
            </button>
          </div>

          {connectionStatus === 'success' && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
              <CheckCircle
                className="w-4 h-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>{feedbackMessage}</span>
            </div>
          )}

          {connectionStatus === 'failure' && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
              <XCircle
                className="w-4 h-4 text-rose-400 shrink-0"
                aria-hidden="true"
              />
              <span>{feedbackMessage}</span>
            </div>
          )}
        </section>

        {/* Footer hint / Re-plan CTA */}
        {replanMode && onSaveAndReplan && (
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-700/50">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSaveAndReplan}
              className="rounded-lg bg-amber-500 hover:bg-amber-400 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
            >
              Re-plan With New Limits
            </button>
          </div>
        )}

        <div className="text-center pt-2 border-t border-slate-700/50">
          <p className="text-[11px] text-slate-500">
            All keys are stored only in your browser&apos;s localStorage — never
            sent to any server except the one above.
          </p>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
