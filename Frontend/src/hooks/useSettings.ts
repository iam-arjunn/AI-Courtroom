import { useState, useCallback, useEffect } from 'react';
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  DEPRECATED_MODEL_MIGRATIONS,
} from '../types/courtroom';

/**
 * Storage key for persisting AppSettings in browser localStorage.
 */
const SETTINGS_STORAGE_KEY = 'ai-courtroom-settings';

/**
 * Loads and merges settings from localStorage and environment variables.
 */
function loadStoredSettings(): AppSettings {
  const envApiKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY
      ? String(import.meta.env.VITE_GEMINI_API_KEY).trim()
      : '';

  const envTavilyKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_TAVILY_API_KEY
      ? String(import.meta.env.VITE_TAVILY_API_KEY).trim()
      : '';

  const envBackendUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL
      ? String(import.meta.env.VITE_BACKEND_URL).trim()
      : '';

  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_SETTINGS,
      apiKey: envApiKey || DEFAULT_SETTINGS.apiKey,
      tavilyApiKey: envTavilyKey || DEFAULT_SETTINGS.tavilyApiKey,
      backendUrl: envBackendUrl || DEFAULT_SETTINGS.backendUrl,
    };
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const partial = parsed as Partial<AppSettings>;
        const rawModel =
          typeof partial.model === 'string' && partial.model.trim().length > 0
            ? partial.model.trim()
            : DEFAULT_SETTINGS.model;
        const migratedModel = DEPRECATED_MODEL_MIGRATIONS[rawModel] ?? rawModel;
        return {
          ...DEFAULT_SETTINGS,
          ...partial,
          model: migratedModel,
          apiKey:
            typeof partial.apiKey === 'string' && partial.apiKey.trim().length > 0
              ? partial.apiKey.trim()
              : envApiKey || DEFAULT_SETTINGS.apiKey,
          tavilyApiKey:
            typeof partial.tavilyApiKey === 'string' && partial.tavilyApiKey.trim().length > 0
              ? partial.tavilyApiKey.trim()
              : envTavilyKey || DEFAULT_SETTINGS.tavilyApiKey,
          backendUrl:
            typeof partial.backendUrl === 'string' && partial.backendUrl.trim().length > 0
              ? partial.backendUrl.trim()
              : envBackendUrl || DEFAULT_SETTINGS.backendUrl,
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
    backendUrl: envBackendUrl || DEFAULT_SETTINGS.backendUrl,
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
    const loaded = loadStoredSettings();
    setSettings(loaded);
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
