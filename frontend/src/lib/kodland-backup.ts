import { doc, getDoc, writeBatch } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "./firebase";
import { kodlandBrowserCollections, readKodlandBrowser, updateKodlandBrowser, type BrowserRow, type KodlandBrowserState } from "./kodland-browser-cache";
import { notifyStudentNotificationsChanged } from "./student-notification-store";
import { publishSyncDataChanged } from "./sync-events";

/**
 * Periodic copy of the browser's Kodland data in Firestore, so a new browser or a cleared cache
 * can be restored without consulting Kodland. It is written at most once a day and only when the
 * local copy changed since the last backup; it never runs inside a synchronization's critical path.
 */
export const KODLAND_BACKUP_COLLECTION = "kodland_backup";
export const KODLAND_BACKUP_INTERVAL_MS = 24 * 3600000;
/** Firestore documents hold 1 MiB; rows are split well below that. */
const PART_BYTES = 700 * 1024;
const temporaryCallFields = ["call_url", "call_occurrence_key", "call_checked_at", "call_expires_at"];
type Manifest = { saved_at: string; updated_at: string; core_at: string; parts: Record<string, number>; group_completed_at: Record<string, string>; attendance_completed_at: Record<string, string> };
const stampKey = (uid: string) => `nexusclass:kodland-backup:${uid}`;
const memoryStamps = new Map<string, { at: number; updatedAt: string }>();
function readStamp(uid: string): { at: number; updatedAt: string } | null {
  try { const raw = window.localStorage.getItem(stampKey(uid)); if (raw) { const value = JSON.parse(raw); if (typeof value?.at === "number") return value; } } catch { /* memory fallback */ }
  return memoryStamps.get(uid) ?? null;
}
function writeStamp(uid: string, value: { at: number; updatedAt: string }): void {
  memoryStamps.set(uid, value);
  try { window.localStorage.setItem(stampKey(uid), JSON.stringify(value)); } catch { /* memory copy remains */ }
}
export function clearKodlandBackupStamps(): void { memoryStamps.clear(); }

const portableRow = (row: BrowserRow): BrowserRow => {
  const copy: BrowserRow = { ...row };
  for (const field of temporaryCallFields) delete copy[field];
  return JSON.parse(JSON.stringify(copy));
};
export function splitRows(rows: BrowserRow[], limit = PART_BYTES): BrowserRow[][] {
  const parts: BrowserRow[][] = [];
  let current: BrowserRow[] = [], size = 2;
  for (const row of rows) {
    const bytes = JSON.stringify(row).length + 1;
    if (current.length && size + bytes > limit) { parts.push(current); current = []; size = 2; }
    current.push(row); size += bytes;
  }
  if (current.length || !parts.length) parts.push(current);
  return parts;
}

export function kodlandBackupDue(uid: string, state: Pick<KodlandBrowserState, "active" | "updatedAt"> | null, now = Date.now(), force = false): boolean {
  if (!state?.active) return false;
  if (force) return true;
  const stamp = readStamp(uid);
  if (!stamp) return true;
  return stamp.updatedAt !== state.updatedAt && now - stamp.at >= KODLAND_BACKUP_INTERVAL_MS;
}

export async function backupKodlandSnapshot(uid: string, options: { force?: boolean; now?: number } = {}): Promise<{ saved: boolean; parts: number }> {
  const owner = () => getFirebaseAuth().currentUser?.uid === uid;
  if (!owner()) throw new Error("A conta conectada mudou.");
  const state = await readKodlandBrowser(uid);
  if (!owner()) throw new Error("A conta conectada mudou.");
  const now = options.now ?? Date.now();
  if (!state || !kodlandBackupDue(uid, state, now, options.force)) return { saved: false, parts: 0 };
  const db = getFirebaseDb(), savedAt = new Date(now).toISOString();
  const manifest: Manifest = { saved_at: savedAt, updated_at: state.updatedAt, core_at: state.coreAt, parts: {}, group_completed_at: state.groupCompletedAt ?? {}, attendance_completed_at: state.attendanceCompletedAt ?? {} };
  const writes: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const name of kodlandBrowserCollections) {
    const rows = (state.collections[name] ?? []).map(portableRow);
    if (!rows.length) continue;
    const parts = splitRows(rows);
    manifest.parts[name] = parts.length;
    parts.forEach((part, index) => writes.push({ id: `${name}__${index}`, data: { collection: name, part: index, parts: parts.length, saved_at: savedAt, rows: part } }));
  }
  writes.push({ id: "manifest", data: manifest });
  // Firestore batches take 500 operations; a backup is far smaller but stays safe.
  for (let offset = 0; offset < writes.length; offset += 400) {
    const batch = writeBatch(db);
    for (const write of writes.slice(offset, offset + 400)) batch.set(doc(db, "users", uid, KODLAND_BACKUP_COLLECTION, write.id), write.data);
    if (!owner()) throw new Error("A conta conectada mudou.");
    await batch.commit();
  }
  writeStamp(uid, { at: now, updatedAt: state.updatedAt });
  return { saved: true, parts: writes.length - 1 };
}

/** Fire-and-forget after a synchronization; failures are logged and retried on a later sync. */
export function scheduleKodlandBackup(uid: string): void {
  if (typeof window === "undefined") return;
  const run = () => backupKodlandSnapshot(uid).catch(error => console.warn("[kodland-backup]", error instanceof Error ? error.message : error));
  if (typeof navigator !== "undefined" && navigator.locks) {
    void navigator.locks.request(`nexusclass:kodland-backup:${uid}`, { ifAvailable: true }, lock => lock ? run() : undefined);
  } else void run();
}

export async function kodlandBackupInfo(uid: string): Promise<{ saved_at: string; collections: string[] } | null> {
  const snapshot = await getDoc(doc(getFirebaseDb(), "users", uid, KODLAND_BACKUP_COLLECTION, "manifest"));
  const data = snapshot.data() as Manifest | undefined;
  if (!data || typeof data.saved_at !== "string") return null;
  return { saved_at: data.saved_at, collections: Object.keys(data.parts ?? {}) };
}

export async function restoreKodlandSnapshot(uid: string): Promise<{ restored: number; saved_at: string }> {
  const owner = () => getFirebaseAuth().currentUser?.uid === uid;
  if (!owner()) throw new Error("A conta conectada mudou.");
  const db = getFirebaseDb();
  const manifest = (await getDoc(doc(db, "users", uid, KODLAND_BACKUP_COLLECTION, "manifest"))).data() as Manifest | undefined;
  if (!manifest || typeof manifest.saved_at !== "string" || !manifest.parts) throw new Error("Nenhum backup da Kodland foi encontrado para esta conta.");
  const collections: Record<string, BrowserRow[]> = {};
  for (const [name, count] of Object.entries(manifest.parts)) {
    if (!(kodlandBrowserCollections as readonly string[]).includes(name) || !Number.isInteger(count) || count <= 0) continue;
    const parts = await Promise.all(Array.from({ length: count }, (_, index) => getDoc(doc(db, "users", uid, KODLAND_BACKUP_COLLECTION, `${name}__${index}`))));
    const rows = parts.flatMap(part => { const data = part.data(); return Array.isArray(data?.rows) ? data!.rows as BrowserRow[] : []; });
    if (parts.some(part => !part.exists())) throw new Error(`O backup de ${name} está incompleto. Sincronize com a Kodland para recuperar os dados.`);
    collections[name] = rows;
  }
  if (!owner()) throw new Error("A conta conectada mudou.");
  let restored = 0;
  await updateKodlandBrowser(uid, state => {
    for (const [name, rows] of Object.entries(collections)) { state.collections[name] = rows; restored += rows.length; }
    state.active = true;
    state.updatedAt = manifest.updated_at || manifest.saved_at;
    state.coreAt = manifest.core_at || state.coreAt || manifest.saved_at;
    state.groupCompletedAt = manifest.group_completed_at ?? {};
    state.attendanceCompletedAt = manifest.attendance_completed_at ?? {};
  }, owner);
  writeStamp(uid, { at: Date.now(), updatedAt: manifest.updated_at || manifest.saved_at });
  // Open pages read the restored copy the same way they react to a synchronization.
  notifyStudentNotificationsChanged("source");
  publishSyncDataChanged({ uid, scope: "manual", domains: ["agenda", "activities", "attendance", "ranking", "payments"], resourceId: "backup-restore", revision: manifest.saved_at, completedAt: Date.now() });
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") window.dispatchEvent(new CustomEvent("nexusclass:kodland-synced", { detail: { mode: "essential" } }));
  return { restored, saved_at: manifest.saved_at };
}
