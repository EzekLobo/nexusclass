import { AccountReadCache } from "./account-read-cache";
import type { NotificationCase, NotificationSettings } from "./student-notification-rules";
/** Kodland snapshots and a notification shadow cache. Never stores credentials or tokens. */
export type BrowserRow = { id: string } & Record<string, unknown>;
export type KodlandBrowserState = {
  version: 1; active: boolean; updatedAt: string; coreAt: string;
  collections: Record<string, BrowserRow[]>;
  groupCompletedAt: Record<string, string>;
  attendanceCompletedAt?: Record<string, string>;
  notificationCache?: { settings?: NotificationSettings; settingsAt?: number; cases: NotificationCase[]; remoteCasesAt?: number };
  automatic: Record<string, { attempts: number; at: string; complete: boolean }>;
};
const readMemo = new AccountReadCache();
let cacheWindow: Window | undefined;
function watchReadCache() {
  if (typeof window === "undefined" || cacheWindow === window) return;
  cacheWindow = window;
  window.addEventListener("storage", event => {
    const prefix = "nexusclass:kodland-change:";
    if (event.key?.startsWith(prefix)) readMemo.invalidate(event.key.slice(prefix.length));
  }, { capture: true });
}
const database = "nexusclass-kodland-v1";
const store = "accounts";
const empty = (): KodlandBrowserState => ({ version: 1, active: false, updatedAt: "", coreAt: "", collections: {}, groupCompletedAt: {}, automatic: {} });
export class KodlandBrowserStorageError extends Error {}
const failure = () => new KodlandBrowserStorageError("Não foi possível salvar a cópia no navegador. Verifique o espaço disponível e se o armazenamento deste site está permitido. Os dados anteriores foram preservados.");
async function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") throw failure();
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let expired = false;
    const timer = setTimeout(() => { expired = true; reject(failure()); }, 10000);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); };
    request.onerror = () => { clearTimeout(timer); reject(failure()); };
    request.onblocked = () => { clearTimeout(timer); expired = true; reject(failure()); };
    request.onsuccess = () => { clearTimeout(timer); if (expired) request.result.close(); else resolve(request.result); };
  });
}
/** One read/write transaction per account: no await between get and put. Resolve only after durable commit. */
export async function updateKodlandBrowser(uid: string, mutate: (state: KodlandBrowserState) => void, owner: () => boolean): Promise<KodlandBrowserState> {
  if (!uid || !owner()) throw new Error("A conta conectada mudou. Atualize a página.");
  readMemo.invalidate(uid);
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, "readwrite");
    const timer = setTimeout(() => { try { transaction.abort(); } catch {} }, 10000);
    let value: KodlandBrowserState;
    let reason: unknown;
    const request = transaction.objectStore(store).get(uid);
    request.onsuccess = () => {
      try {
        if (!owner()) throw new Error("A conta conectada mudou. Atualize a página.");
        value = request.result ?? empty();
        if (value.version !== 1) throw failure();
        mutate(value);
        transaction.objectStore(store).put(value, uid);
      } catch (error) { reason = error; transaction.abort(); }
    };
    transaction.oncomplete = () => { clearTimeout(timer); db.close(); readMemo.invalidate(uid); if (owner()) resolve(value); else reject(new Error("A conta conectada mudou. Atualize a página.")); };
    transaction.onabort = transaction.onerror = () => { clearTimeout(timer); db.close(); readMemo.invalidate(uid); reject(reason ?? failure()); };
  });
}
async function readKodlandBrowserUncached(uid: string): Promise<KodlandBrowserState | null> {
  if (typeof indexedDB === "undefined" || !uid) return null;
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(store, "readonly");
      const timer = setTimeout(() => { try { transaction.abort(); } catch {} }, 10000);
      const request = transaction.objectStore(store).get(uid);
      transaction.oncomplete = () => { clearTimeout(timer); db.close(); const value = request.result as KodlandBrowserState | undefined; resolve(value?.version === 1 ? value : null); };
      transaction.onabort = transaction.onerror = () => { clearTimeout(timer); db.close(); reject(failure()); };
    });
  } catch { return null; } // Optional cache must not block normal Firebase use when browser storage is disabled.
}
async function cachedBrowserState(uid: string): Promise<KodlandBrowserState | null> {
  if (!uid || typeof indexedDB === "undefined") return null;
  watchReadCache();
  return readMemo.read(uid, 30000, () => readKodlandBrowserUncached(uid), () => true);
}
export async function readKodlandBrowser(uid: string): Promise<KodlandBrowserState | null> {
  const value = await cachedBrowserState(uid);
  return value ? structuredClone(value) : null;
}
/** Kodland-sourced collections live only in the browser copy; Firestore never mirrors them. */
export const kodlandBrowserCollections = ["kodland_groups", "kodland_students", "kodland_reviews", "kodland_attendance", "kodland_lessons", "kodland_task_progress", "kodland_extra_lessons", "kodland_availability", "kodland_payroll_periods", "kodland_payroll_sync", "kodland_payroll_settings"] as const;
export function browserCollection(name: string) {
  return (kodlandBrowserCollections as readonly string[]).includes(name);
}
/** Null means "not a browser collection"; an account without a local copy yet reads an empty list. */
export async function readKodlandBrowserRows(uid: string, name: string): Promise<BrowserRow[] | null> {
  if (!browserCollection(name)) return null;
  const state = await cachedBrowserState(uid);
  return structuredClone(state?.collections[name] ?? []);
}
