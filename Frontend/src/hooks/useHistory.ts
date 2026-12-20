import { useState, useCallback, useEffect } from 'react';
import type { CourtCase } from '../types/courtroom';

/**
 * Storage key for persisting courtroom case history in browser localStorage.
 */
const HISTORY_STORAGE_KEY = 'ai-courtroom-history';

/**
 * Maximum number of historical court cases retained in storage.
 */
const MAX_HISTORY_CASES = 50;

/**
 * Safely loads and parses historical cases from localStorage, sorted newest-first.
 */
function loadStoredHistory(): CourtCase[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const caseList = parsed as CourtCase[];
      return [...caseList].sort((a, b) => {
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
 * React hook for managing CourtCase history in localStorage.
 * Ensures cases are retained up to MAX_HISTORY_CASES and sorted newest-first.
 */
export function useHistory(): {
  cases: CourtCase[];
  addCase: (courtCase: CourtCase) => void;
  removeCase: (id: string) => void;
  clearHistory: () => void;
  getCaseById: (id: string) => CourtCase | undefined;
} {
  const [cases, setCases] = useState<CourtCase[]>(loadStoredHistory);

  // Synchronize on mount
  useEffect(() => {
    const loaded = loadStoredHistory();
    setCases(loaded);
  }, []);

  /**
   * Prepends a new case to the history, deduplicating by ID and capping at 50 cases.
   */
  const addCase = useCallback((courtCase: CourtCase) => {
    setCases((prev) => {
      const filtered = prev.filter((item) => item.id !== courtCase.id);
      const updated = [courtCase, ...filtered].slice(0, MAX_HISTORY_CASES);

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

  /**
   * Removes a case by its unique ID and updates localStorage.
   */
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

  /**
   * Clears all cases from memory and removes the localStorage entry.
   */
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

  /**
   * Retrieves a specific case from the current history by ID.
   */
  const getCaseById = useCallback(
    (id: string): CourtCase | undefined => {
      return cases.find((item) => item.id === id);
    },
    [cases]
  );

  return {
    cases,
    addCase,
    removeCase,
    clearHistory,
    getCaseById,
  };
}
