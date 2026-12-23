import { useState, useCallback, useEffect } from 'react';
import type { HistoryEntry } from '../types/courtroom';

/**
 * Storage key for persisting courtroom case & tournament history in browser localStorage.
 */
const HISTORY_STORAGE_KEY = 'ai-courtroom-history';

/**
 * Maximum number of historical entries retained in storage.
 */
const MAX_HISTORY_CASES = 50;

/**
 * Safely loads and parses historical entries from localStorage, sorted newest-first.
 */
function loadStoredHistory(): HistoryEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const list = parsed as HistoryEntry[];
      return [...list].sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime();
        const timeB = new Date(b.createdAt).getTime();
        if (Number.isNaN(timeA) || Number.isNaN(timeB)) return 0;
        return timeB - timeA;
      });
    }
  } catch (err) {
    console.error('Failed to load case history from localStorage:', err);
  }

  return [];
}

/**
 * React hook for managing both tournament and legacy case history in localStorage.
 * Ensures entries are deduplicated by ID, sorted newest-first, and capped at 50.
 */
export function useHistory(): {
  cases: HistoryEntry[];
  addCase: (entry: HistoryEntry) => void;
  removeCase: (id: string) => void;
  clearHistory: () => void;
  getCaseById: (id: string) => HistoryEntry | undefined;
} {
  const [cases, setCases] = useState<HistoryEntry[]>(loadStoredHistory);

  useEffect(() => {
    setCases(loadStoredHistory());
  }, []);

  const addCase = useCallback((entry: HistoryEntry) => {
    setCases((prev) => {
      const filtered = prev.filter((item) => item.id !== entry.id);
      const updated = [entry, ...filtered].slice(0, MAX_HISTORY_CASES);

      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
        }
      } catch (err) {
        console.error('Failed to persist case history to localStorage:', err);
      }

      return updated;
    });
  }, []);

  const removeCase = useCallback((id: string) => {
    setCases((prev) => {
      const updated = prev.filter((item) => item.id !== id);

      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
        }
      } catch (err) {
        console.error('Failed to update case history in localStorage:', err);
      }

      return updated;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setCases([]);

    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Failed to clear case history from localStorage:', err);
    }
  }, []);

  const getCaseById = useCallback(
    (id: string): HistoryEntry | undefined => cases.find((item) => item.id === id),
    [cases],
  );

  return {
    cases,
    addCase,
    removeCase,
    clearHistory,
    getCaseById,
  };
}
