import type { OfflineSyncQueueItem } from '../shared/types.ts';

const DB_NAME = 'restaurantos_offline_v1';
const DB_VERSION = 1;

export interface OfflineOrderRecord {
  id: string;
  idempotencyKey: string;
  organizationId: string;
  branchId: string;
  orderNumber: string;
  channel: string;
  status: string;
  tableId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  currency: string;
  createdOffline: boolean;
  synced: boolean;
  createdAt: string;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    station: string;
    notes?: string;
    modifierIds: string[];
  }>;
  payments: Array<{
    method: string;
    amount: number;
    reference?: string;
  }>;
}

export interface OfflineOrgSnapshot {
  organizationId: string;
  updatedAt: string;
  menu: unknown;
  ingredients: unknown[];
  tables: unknown[];
  licenseToken?: string;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'organizationId' });
      }
      if (!db.objectStoreNames.contains('orders')) {
        const store = db.createObjectStore('orders', { keyPath: 'id' });
        store.createIndex('by_org', 'organizationId', { unique: false });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        const sq = db.createObjectStore('syncQueue', { keyPath: 'id' });
        sq.createIndex('by_org_status', ['organizationId', 'status'], { unique: false });
      }
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getOrCreateDeviceFingerprint(): Promise<string> {
  if (typeof indexedDB === 'undefined') return 'device-ssr-fallback';
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    const store = tx.objectStore('kv');
    const getReq = store.get('device_fingerprint');
    getReq.onsuccess = () => {
      if (getReq.result?.value) {
        resolve(getReq.result.value as string);
      } else {
        const id = crypto.randomUUID();
        store.put({ key: 'device_fingerprint', value: id });
        resolve(id);
      }
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function saveOrgSnapshot(snapshot: OfflineOrgSnapshot): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').put(snapshot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadOrgSnapshot(organizationId: string): Promise<OfflineOrgSnapshot | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readonly');
    const req = tx.objectStore('snapshots').get(organizationId);
    req.onsuccess = () => resolve((req.result as OfflineOrgSnapshot | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineOrder(order: OfflineOrderRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readwrite');
    tx.objectStore('orders').put(order);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineOrders(organizationId: string): Promise<OfflineOrderRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readonly');
    const idx = tx.objectStore('orders').index('by_org');
    const req = idx.getAll(organizationId);
    req.onsuccess = () => resolve((req.result as OfflineOrderRecord[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function markOfflineOrderSynced(orderId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readwrite');
    const store = tx.objectStore('orders');
    const req = store.get(orderId);
    req.onsuccess = () => {
      if (req.result) {
        store.put({ ...req.result, synced: true });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueSyncItem(item: OfflineSyncQueueItem): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('syncQueue', 'readwrite');
    tx.objectStore('syncQueue').put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingSyncItems(organizationId: string): Promise<OfflineSyncQueueItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('syncQueue', 'readonly');
    const req = tx.objectStore('syncQueue').getAll();
    req.onsuccess = () => {
      const all = (req.result as OfflineSyncQueueItem[]) ?? [];
      resolve(all.filter((i) => i.organizationId === organizationId && i.status !== 'acknowledged'));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function updateSyncItemStatus(
  id: string,
  status: OfflineSyncQueueItem['status'],
  lastError?: string,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('syncQueue', 'readwrite');
    const store = tx.objectStore('syncQueue');
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) {
        const cur = req.result as OfflineSyncQueueItem;
        store.put({
          ...cur,
          status,
          attempts: cur.attempts + 1,
          lastError,
        });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
