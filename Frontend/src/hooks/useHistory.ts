import { useState, useCallback, useEffect } from 'react';
import {
  clearHistoryEntries,
  deleteHistoryEntry,
  importHistoryEntries,
  isSupabaseConfigured,
  listHistory,
  saveHistoryEntry,
  type HistoryStorageConfig,
} from '../services/historyStorage';
import type { HistoryEntry } from '../types/courtroom';

const MAX_HISTORY_CASES = 200;

/**
 * React hook for managing case & tournament history using the user's configured
 * BYOS storage backend (Browser IndexedDB or their own Supabase project).
 */
export function useHistory(config: HistoryStorageConfig): {
  cases: HistoryEntry[];
  storageLabel: string;
  storageError: string | null;
  addCase: (entry: HistoryEntry) => void;
  removeCase: (id: string) => void;
  clearHistory: () => void;
  importCases: (entries: HistoryEntry[]) => Promise<void>;
  refreshHistory: () => Promise<void>;
  getCaseById: (id: string) => HistoryEntry | undefined;
} {
  const [cases, setCases] = useState<HistoryEntry[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);

  const storageLabel = isSupabaseConfigured(config) ? 'Supabase' : 'IndexedDB';

  const refreshHistory = useCallback(async () => {
    try {
      const loaded = await listHistory(config);
      setCases(loaded.slice(0, MAX_HISTORY_CASES));
      setStorageError(null);
    } catch (err) {
      setStorageError(err instanceof Error ? err.message : 'Failed to load history.');
    }
  }, [config.mode, config.supabaseUrl, config.supabaseAnonKey, config.supabaseTable]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const addCase = useCallback(
    (entry: HistoryEntry) => {
      setCases((prev) => {
        const filtered = prev.filter((item) => item.id !== entry.id);
        return [entry, ...filtered].slice(0, MAX_HISTORY_CASES);
      });
      void saveHistoryEntry(config, entry)
        .then(() => setStorageError(null))
        .catch((err: unknown) => {
          setStorageError(err instanceof Error ? err.message : 'Failed to save case.');
        });
    },
    [config.mode, config.supabaseUrl, config.supabaseAnonKey, config.supabaseTable],
  );

  const removeCase = useCallback(
    (id: string) => {
      setCases((prev) => prev.filter((item) => item.id !== id));
      void deleteHistoryEntry(config, id)
        .then(() => setStorageError(null))
        .catch((err: unknown) => {
          setStorageError(err instanceof Error ? err.message : 'Failed to delete case.');
        });
    },
    [config.mode, config.supabaseUrl, config.supabaseAnonKey, config.supabaseTable],
  );

  const clearHistory = useCallback(() => {
    setCases([]);
    void clearHistoryEntries(config)
      .then(() => setStorageError(null))
      .catch((err: unknown) => {
        setStorageError(err instanceof Error ? err.message : 'Failed to clear history.');
      });
  }, [config.mode, config.supabaseUrl, config.supabaseAnonKey, config.supabaseTable]);

  const importCases = useCallback(
    async (entries: HistoryEntry[]) => {
      const valid = entries.filter(
        (e): e is HistoryEntry =>
          typeof e === 'object' && e !== null && typeof e.id === 'string' && e.id.length > 0,
      );
      if (valid.length === 0) {
        throw new Error('No valid case records found in the file.');
      }
      await importHistoryEntries(config, valid);
      await refreshHistory();
    },
    [config.mode, config.supabaseUrl, config.supabaseAnonKey, config.supabaseTable, refreshHistory],
  );

  const getCaseById = useCallback(
    (id: string): HistoryEntry | undefined => cases.find((item) => item.id === id),
    [cases],
  );

  return {
    cases,
    storageLabel,
    storageError,
    addCase,
    removeCase,
    clearHistory,
    importCases,
    refreshHistory,
    getCaseById,
  };
}
