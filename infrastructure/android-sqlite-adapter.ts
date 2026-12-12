/**
 * Native Android SQLite Storage Bridge Contract
 *
 * Web / PWA sessions automatically persist offline snapshots, orders, and sync queues in IndexedDB
 * (`src/lib/offlineDb.ts`). When packaged inside Capacitor for Android tablets and terminals,
 * register `@capacitor-community/sqlite` and attach an implementation of this interface to
 * `window.__RESTAURANTOS_SQLITE__` during native boot so POS terminals retain WAL-mode SQLite storage.
 */
export interface NativeSqliteAdapter {
  readonly driver: 'capacitor-sqlite';
  initSchema(): Promise<void>;
  enqueueSyncEvent(event: {
    id: string;
    organizationId: string;
    branchId: string;
    eventType: string;
    idempotencyKey: string;
    payloadJson: string;
  }): Promise<void>;
  listPendingEvents(organizationId: string): Promise<Array<{ id: string; eventType: string; payloadJson: string }>>;
  markEventSynced(id: string): Promise<void>;
  saveSnapshot(key: string, jsonPayload: string): Promise<void>;
  loadSnapshot(key: string): Promise<string | null>;
}

export const ANDROID_SQLITE_MIGRATION_SQL = `
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS offline_snapshots (
  snapshot_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS offline_sync_queue (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);
`;
