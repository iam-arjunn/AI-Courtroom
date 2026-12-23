/**
 * Pluggable Bring-Your-Own-Storage (BYOS) adapter for AI-Courtroom Case Archive.
 * Supports:
 * - 'indexeddb' (default): zero-setup, private to this browser, large quota,
 *   auto-migrates any legacy entries from localStorage ('ai-courtroom-history').
 * - 'supabase': user's own Supabase project (URL + Anon Key + table name),
 *   with optional one-click table setup via /api/storage/supabase/setup using a one-time PAT.
 */
import { resolveApiUrl } from './api';
import {
  isTournamentHistoryRecord,
  type HistoryEntry,
  type HistoryStorageMode,
} from '../types/courtroom';

export interface HistoryStorageConfig {
  mode: HistoryStorageMode;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseTable: string;
}

const LEGACY_LOCALSTORAGE_KEY = 'ai-courtroom-history';
const IDB_NAME = 'ai-courtroom-db';
const IDB_VERSION = 1;
const IDB_STORE = 'cases';
const MAX_HISTORY_ENTRIES = 200;

function sortNewestFirst(list: HistoryEntry[]): HistoryEntry[] {
  return [...list].sort((a, b) => {
    const timeA = new Date(a.createdAt).getTime();
    const timeB = new Date(b.createdAt).getTime();
    if (Number.isNaN(timeA) || Number.isNaN(timeB)) return 0;
    return timeB - timeA;
  });
}

export function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function sanitizeTableName(name: string): string {
  const cleaned = name.trim();
  return /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(cleaned)
    ? cleaned
    : 'courtroom_history';
}

export function isSupabaseConfigured(config: HistoryStorageConfig): boolean {
  return Boolean(
    config.mode === 'supabase' &&
      normalizeSupabaseUrl(config.supabaseUrl) &&
      config.supabaseAnonKey.trim(),
  );
}

export function buildSupabaseSetupSql(tableName = 'courtroom_history'): string {
  const safeTable = sanitizeTableName(tableName);
  const policyName = `${safeTable}_anon_all`;
  return `CREATE TABLE IF NOT EXISTS public.${safeTable} (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'TOURNAMENT',
  user_prompt TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.${safeTable} ENABLE ROW LEVEL SECURITY;

CREATE POLICY ${policyName}
  ON public.${safeTable}
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);`;
}

// ─── One-time Supabase table setup via backend Management API proxy ────────────

export async function setupSupabaseTable(params: {
  projectUrlOrRef: string;
  accessToken: string;
  tableName: string;
}): Promise<{ status: string; projectRef: string; tableName: string; message: string }> {
  const res = await fetch(resolveApiUrl('/api/storage/supabase/setup'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectUrlOrRef: params.projectUrlOrRef.trim(),
      accessToken: params.accessToken.trim(),
      tableName: sanitizeTableName(params.tableName),
    }),
  });
  if (!res.ok) {
    const err = (await res
      .json()
      .catch(() => ({ detail: 'Failed to set up Supabase table.' }))) as {
      detail?: string;
    };
    throw new Error(err.detail ?? 'Failed to set up Supabase table.');
  }
  return (await res.json()) as {
    status: string;
    projectRef: string;
    tableName: string;
    message: string;
  };
}

export async function testSupabaseTable(config: HistoryStorageConfig): Promise<void> {
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const key = config.supabaseAnonKey.trim();
  const table = sanitizeTableName(config.supabaseTable);
  if (!base || !key) {
    throw new Error('Enter both Supabase Project URL and Anon Key.');
  }
  const res = await fetch(`${base}/rest/v1/${table}?select=id&limit=1`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if (res.status === 404 || text.includes('PGRST205') || text.includes('does not exist')) {
      throw new Error(
        `Table 'public.${table}' does not exist yet. Enter your sbp_ token and click Setup Table & Test.`,
      );
    }
    throw new Error(
      `Supabase access failed (${String(res.status)}): ${text || 'Check URL and Anon Key.'}`,
    );
  }
}

// ─── IndexedDB Adapter ─────────────────────────────────────────────────────────

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

async function idbList(): Promise<HistoryEntry[]> {
  const db = await openDb();
  try {
    const items = await new Promise<HistoryEntry[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as HistoryEntry[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read history.'));
    });

    // One-time migration from legacy localStorage
    if (items.length === 0 && typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const migrated = parsed as HistoryEntry[];
            await idbPutMany(migrated);
            window.localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
            return sortNewestFirst(migrated).slice(0, MAX_HISTORY_ENTRIES);
          }
        } catch {
          // Ignore malformed legacy payload
        }
      }
    }

    return sortNewestFirst(items).slice(0, MAX_HISTORY_ENTRIES);
  } finally {
    db.close();
  }
}

async function idbPut(entry: HistoryEntry): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save case.'));
    });
  } finally {
    db.close();
  }
}

async function idbPutMany(entries: HistoryEntry[]): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const entry of entries) {
        store.put(entry);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to import cases.'));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete case.'));
    });
  } finally {
    db.close();
  }
}

async function idbClear(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear history.'));
    });
  } finally {
    db.close();
  }
}

// ─── Supabase REST Adapter ─────────────────────────────────────────────────────

interface SupabaseRow {
  id: string;
  kind: string;
  user_prompt: string;
  payload: HistoryEntry;
  created_at: string;
}

function supabaseHeaders(anonKey: string): HeadersInit {
  const key = anonKey.trim();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

async function supabaseList(config: HistoryStorageConfig): Promise<HistoryEntry[]> {
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const table = sanitizeTableName(config.supabaseTable);
  const res = await fetch(
    `${base}/rest/v1/${table}?select=payload&order=created_at.desc&limit=${String(MAX_HISTORY_ENTRIES)}`,
    { headers: supabaseHeaders(config.supabaseAnonKey) },
  );
  if (!res.ok) {
    throw new Error(`Failed to load from Supabase (${String(res.status)}).`);
  }
  const rows = (await res.json()) as Array<{ payload?: HistoryEntry }>;
  return sortNewestFirst(rows.map((r) => r.payload).filter((p): p is HistoryEntry => Boolean(p)));
}

async function supabaseUpsert(config: HistoryStorageConfig, entry: HistoryEntry): Promise<void> {
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const table = sanitizeTableName(config.supabaseTable);
  const row: SupabaseRow = {
    id: entry.id,
    kind: isTournamentHistoryRecord(entry) ? 'TOURNAMENT' : 'LEGACY',
    user_prompt: entry.userPrompt,
    payload: entry,
    created_at: entry.createdAt || new Date().toISOString(),
  };
  const res = await fetch(`${base}/rest/v1/${table}`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(config.supabaseAnonKey),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    throw new Error(`Failed to save to Supabase (${String(res.status)}).`);
  }
}

async function supabaseUpsertMany(
  config: HistoryStorageConfig,
  entries: HistoryEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const table = sanitizeTableName(config.supabaseTable);
  const rows: SupabaseRow[] = entries.map((entry) => ({
    id: entry.id,
    kind: isTournamentHistoryRecord(entry) ? 'TOURNAMENT' : 'LEGACY',
    user_prompt: entry.userPrompt,
    payload: entry,
    created_at: entry.createdAt || new Date().toISOString(),
  }));
  const res = await fetch(`${base}/rest/v1/${table}`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(config.supabaseAnonKey),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    throw new Error(`Failed to import into Supabase (${String(res.status)}).`);
  }
}

async function supabaseDelete(config: HistoryStorageConfig, id: string): Promise<void> {
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const table = sanitizeTableName(config.supabaseTable);
  const res = await fetch(
    `${base}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: supabaseHeaders(config.supabaseAnonKey),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to delete from Supabase (${String(res.status)}).`);
  }
}

async function supabaseClear(config: HistoryStorageConfig): Promise<void> {
  const base = normalizeSupabaseUrl(config.supabaseUrl);
  const table = sanitizeTableName(config.supabaseTable);
  const res = await fetch(`${base}/rest/v1/${table}?id=not.is.null`, {
    method: 'DELETE',
    headers: supabaseHeaders(config.supabaseAnonKey),
  });
  if (!res.ok) {
    throw new Error(`Failed to clear Supabase table (${String(res.status)}).`);
  }
}

// ─── Unified Storage Facade ────────────────────────────────────────────────────

export async function listHistory(config: HistoryStorageConfig): Promise<HistoryEntry[]> {
  if (isSupabaseConfigured(config)) {
    return supabaseList(config);
  }
  return idbList();
}

export async function saveHistoryEntry(
  config: HistoryStorageConfig,
  entry: HistoryEntry,
): Promise<void> {
  if (isSupabaseConfigured(config)) {
    await supabaseUpsert(config, entry);
    return;
  }
  await idbPut(entry);
}

export async function importHistoryEntries(
  config: HistoryStorageConfig,
  entries: HistoryEntry[],
): Promise<void> {
  if (isSupabaseConfigured(config)) {
    await supabaseUpsertMany(config, entries);
    return;
  }
  await idbPutMany(entries);
}

export async function deleteHistoryEntry(
  config: HistoryStorageConfig,
  id: string,
): Promise<void> {
  if (isSupabaseConfigured(config)) {
    await supabaseDelete(config, id);
    return;
  }
  await idbDelete(id);
}

export async function clearHistoryEntries(config: HistoryStorageConfig): Promise<void> {
  if (isSupabaseConfigured(config)) {
    await supabaseClear(config);
    return;
  }
  await idbClear();
}
