import { useState, useEffect } from 'react';
import {
  X,
  Eye,
  EyeOff,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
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

const inputClass =
  'w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors';

/**
 * Institutional BYOK & tournament configuration dialog.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  replanMode = false,
  onSaveAndReplan,
}) => {
  const [showApiKey, setShowApiKey] = useState(false);
  const [showTavilyKey, setShowTavilyKey] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [liveModels, setLiveModels] = useState<Array<{ value: string; label: string }>>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState('');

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
          if (preferred) onUpdateSettings({ model: preferred.value });
        }
      } else {
        setModelsError('No compatible Gemini models returned for this key.');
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
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTestConnection = async (): Promise<void> => {
    if (!settings.apiKey.trim()) {
      setConnectionStatus('failure');
      setFeedbackMessage('Enter a Gemini API key before testing.');
      return;
    }
    setConnectionStatus('testing');
    setFeedbackMessage('');
    try {
      await testConnection(settings.apiKey, settings.model, settings.backendUrl);
      setConnectionStatus('success');
      setFeedbackMessage('Connection verified. Backend and Gemini API are ready.');
    } catch (err: unknown) {
      setConnectionStatus('failure');
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Unknown communication error.',
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px] animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-zinc-800 bg-[#111113] shadow-2xl animate-slide-in-up">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 sticky top-0 bg-[#111113] z-10">
          <div>
            <h2 id="settings-modal-title" className="text-sm font-semibold text-zinc-100">
              Configuration
            </h2>
            <p className="text-xs text-zinc-500">
              Keys stay solely in your browser localStorage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Credentials */}
          <section className="space-y-4">
            <div className="label-eyebrow">Connections &amp; Credentials</div>

            <div className="space-y-1.5">
              <label htmlFor="backend-url" className="text-xs font-medium text-zinc-300 block">
                Backend Server URL
              </label>
              <input
                id="backend-url"
                type="text"
                value={settings.backendUrl}
                onChange={(e) => onUpdateSettings({ backendUrl: e.target.value })}
                placeholder="http://localhost:8000"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="gemini-api-key" className="text-xs font-medium text-zinc-300">
                  Google Gemini API Key
                </label>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  Get key
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="relative">
                <input
                  id="gemini-api-key"
                  type={showApiKey ? 'text' : 'password'}
                  value={settings.apiKey}
                  onChange={(e) => onUpdateSettings({ apiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className={`${inputClass} font-mono text-xs pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((p) => !p)}
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tavily-api-key" className="text-xs font-medium text-zinc-300">
                  Tavily Search API Key <span className="text-zinc-600 font-normal">(optional)</span>
                </label>
                <a
                  href="https://app.tavily.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  Get key
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="relative">
                <input
                  id="tavily-api-key"
                  type={showTavilyKey ? 'text' : 'password'}
                  value={settings.tavilyApiKey}
                  onChange={(e) => onUpdateSettings({ tavilyApiKey: e.target.value })}
                  placeholder="tvly-..."
                  className={`${inputClass} font-mono text-xs pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowTavilyKey((p) => !p)}
                  aria-label={showTavilyKey ? 'Hide Tavily key' : 'Show Tavily key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  {showTavilyKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500">
                Enables per-candidate web research and source-backed fact checking.
              </p>
            </div>
          </section>

          {/* Model & Temperatures */}
          <section className="space-y-4 pt-5 border-t border-zinc-800/80">
            <div className="flex items-center justify-between">
              <div className="label-eyebrow">Model Parameters</div>
              <button
                type="button"
                onClick={() => void handleLoadModels()}
                disabled={loadingModels || !settings.apiKey.trim()}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                <span>{loadingModels ? 'Loading...' : 'Refresh models'}</span>
              </button>
            </div>

            <select
              id="model-select"
              value={settings.model}
              onChange={(e) => onUpdateSettings({ model: e.target.value })}
              className={`${inputClass} cursor-pointer`}
            >
              {displayedModels.map((m) => (
                <option key={m.value} value={m.value} className="bg-zinc-950 text-zinc-100">
                  {m.label}
                </option>
              ))}
            </select>
            {modelsError && <p className="text-xs text-rose-400">{modelsError}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 rounded-lg border border-zinc-800 bg-[#0c0c0e] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="advocate-temp" className="text-zinc-300 font-medium">
                    Advocate Temp
                  </label>
                  <span className="font-mono tabular text-zinc-200">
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
                    onUpdateSettings({ advocateTemperature: parseFloat(e.target.value) })
                  }
                  className="w-full accent-zinc-200 cursor-pointer"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-zinc-800 bg-[#0c0c0e] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="judge-temp" className="text-zinc-300 font-medium">
                    Judge Temp
                  </label>
                  <span className="font-mono tabular text-zinc-200">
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
                    onUpdateSettings({ judgeTemperature: parseFloat(e.target.value) })
                  }
                  className="w-full accent-zinc-200 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* Tournament & Verification */}
          <section className="space-y-4 pt-5 border-t border-zinc-800/80">
            <div className="label-eyebrow">Tournament &amp; Governance</div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="max-trials" className="text-xs text-zinc-400 block">
                  Max Trials
                </label>
                <input
                  id="max-trials"
                  type="number"
                  min={1}
                  max={20}
                  value={settings.maxTrials}
                  onChange={(e) =>
                    onUpdateSettings({
                      maxTrials: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                    })
                  }
                  className={`${inputClass} font-mono tabular text-xs`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="max-turns" className="text-xs text-zinc-400 block">
                  Turns / Trial
                </label>
                <input
                  id="max-turns"
                  type="number"
                  min={1}
                  max={10}
                  value={settings.maxTurnsPerTrial}
                  onChange={(e) =>
                    onUpdateSettings({
                      maxTurnsPerTrial: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                    })
                  }
                  className={`${inputClass} font-mono tabular text-xs`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="token-limit" className="text-xs text-zinc-400 block">
                  Token Cap
                </label>
                <input
                  id="token-limit"
                  type="number"
                  min={1150}
                  max={200000}
                  step={500}
                  value={settings.tokenLimit}
                  onChange={(e) =>
                    onUpdateSettings({
                      tokenLimit: Math.max(1150, Math.min(200000, Number(e.target.value) || 4000)),
                    })
                  }
                  className={`${inputClass} font-mono tabular text-xs`}
                />
              </div>
            </div>

            <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg bg-[#0c0c0e]">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <label htmlFor="allow-mid-trial-q" className="cursor-pointer flex-1">
                  <span className="text-xs font-medium text-zinc-200 block">
                    Mid-trial questioning
                  </span>
                  <span className="text-[11px] text-zinc-500 block">
                    Allow counsels to pause for missing personal context.
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  {settings.allowMidTrialQuestions && (
                    <input
                      id="max-q-per-trial"
                      type="number"
                      min={1}
                      max={5}
                      value={settings.maxQuestionsPerTrial}
                      onChange={(e) =>
                        onUpdateSettings({
                          maxQuestionsPerTrial: Math.max(
                            1,
                            Math.min(5, Number(e.target.value) || 1),
                          ),
                        })
                      }
                      title="Max questions per trial"
                      className="w-12 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200 text-center"
                    />
                  )}
                  <input
                    id="allow-mid-trial-q"
                    type="checkbox"
                    checked={settings.allowMidTrialQuestions}
                    onChange={(e) =>
                      onUpdateSettings({ allowMidTrialQuestions: e.target.checked })
                    }
                    className="h-4 w-4 accent-zinc-200 cursor-pointer"
                  />
                </div>
              </div>

              <label
                htmlFor="enable-jury-panel"
                className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer"
              >
                <span>
                  <span className="text-xs font-medium text-zinc-200 block">
                    Three-judge jury panel
                  </span>
                  <span className="text-[11px] text-zinc-500 block">
                    Risk, Value, and Context Fit judges vote by majority.
                  </span>
                </span>
                <input
                  id="enable-jury-panel"
                  type="checkbox"
                  checked={settings.enableJuryPanel}
                  onChange={(e) => onUpdateSettings({ enableJuryPanel: e.target.checked })}
                  className="h-4 w-4 accent-zinc-200 cursor-pointer"
                />
              </label>

              <label
                htmlFor="enable-fact-check"
                className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer"
              >
                <span>
                  <span className="text-xs font-medium text-zinc-200 block">
                    Evidence verification pass
                  </span>
                  <span className="text-[11px] text-zinc-500 block">
                    Fact-checks claims against retrieved Tavily sources.
                  </span>
                </span>
                <input
                  id="enable-fact-check"
                  type="checkbox"
                  checked={settings.enableFactCheck}
                  onChange={(e) => onUpdateSettings({ enableFactCheck: e.target.checked })}
                  className="h-4 w-4 accent-zinc-200 cursor-pointer"
                />
              </label>
            </div>
          </section>

          {/* Diagnostics */}
          <section className="pt-5 border-t border-zinc-800/80 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="label-eyebrow">Diagnostics</div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Verify backend and Gemini API reachability.
                </p>
              </div>
              <button
                type="button"
                disabled={connectionStatus === 'testing'}
                onClick={() => void handleTestConnection()}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs py-1.5 cursor-pointer"
              >
                {connectionStatus === 'testing' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>{connectionStatus === 'testing' ? 'Testing...' : 'Test Connection'}</span>
              </button>
            </div>

            {connectionStatus === 'success' && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{feedbackMessage}</span>
              </div>
            )}

            {connectionStatus === 'failure' && (
              <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs text-rose-300">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{feedbackMessage}</span>
              </div>
            )}
          </section>
        </div>

        {replanMode && onSaveAndReplan && (
          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-zinc-800 bg-[#0d0d0f]">
            <button type="button" onClick={onClose} className="btn-ghost text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={onSaveAndReplan}
              className="btn-primary cursor-pointer"
            >
              Re-plan With New Limits
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SettingsModal;
