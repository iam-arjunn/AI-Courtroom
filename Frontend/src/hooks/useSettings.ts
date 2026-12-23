import { useState, useCallback, useEffect } from 'react';
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  DEPRECATED_MODEL_MIGRATIONS,
} from '../types/courtroom';

const SETTINGS_STORAGE_KEY = 'ai-courtroom-settings';

function loadStoredSettings(): AppSettings {
  const envApiKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY
      ? String(import.meta.env.VITE_GEMINI_API_KEY).trim()
      : '';

  const envTavilyKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_TAVILY_API_KEY
      ? String(import.meta.env.VITE_TAVILY_API_KEY).trim()
      : '';

  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_SETTINGS,
      apiKey: envApiKey || DEFAULT_SETTINGS.apiKey,
      tavilyApiKey: envTavilyKey || DEFAULT_SETTINGS.tavilyApiKey,
    };
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Partial<AppSettings> & { backendUrl?: unknown };
        const { backendUrl: _removed, ...rest } = record;
        void _removed;
        const rawModel =
          typeof rest.model === 'string' && rest.model.trim().length > 0
            ? rest.model.trim()
            : DEFAULT_SETTINGS.model;
        const migratedModel = DEPRECATED_MODEL_MIGRATIONS[rawModel] ?? rawModel;
        return {
          ...DEFAULT_SETTINGS,
          ...rest,
          model: migratedModel,
          apiKey:
            typeof rest.apiKey === 'string' && rest.apiKey.trim().length > 0
              ? rest.apiKey.trim()
              : envApiKey || DEFAULT_SETTINGS.apiKey,
          tavilyApiKey:
            typeof rest.tavilyApiKey === 'string' && rest.tavilyApiKey.trim().length > 0
              ? rest.tavilyApiKey.trim()
              : envTavilyKey || DEFAULT_SETTINGS.tavilyApiKey,
        };
      }
    }
  } catch (err) {
    console.error('Failed to load settings from localStorage:', err);
  }

  return {
    ...DEFAULT_SETTINGS,
    apiKey: envApiKey || DEFAULT_SETTINGS.apiKey,
    tavilyApiKey: envTavilyKey || DEFAULT_SETTINGS.tavilyApiKey,
  };
}

/**
 * React hook for managing application settings with localStorage persistence.
 */
export function useSettings(): {
  settings: AppSettings;
  updateSettings: (partial: Partial<AppSettings>) => void;
  hasApiKey: boolean;
} {
  const [settings, setSettings] = useState<AppSettings>(loadStoredSettings);

  useEffect(() => {
    setSettings(loadStoredSettings());
  }, []);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const updated: AppSettings = {
        ...prev,
        ...partial,
      };
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
        }
      } catch (err) {
        console.error('Failed to persist settings to localStorage:', err);
      }
      return updated;
    });
  }, []);

  const hasApiKey = Boolean(settings.apiKey && settings.apiKey.trim().length > 0);

  return {
    settings,
    updateSettings,
    hasApiKey,
  };
}
