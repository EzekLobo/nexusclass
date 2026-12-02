import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ uid: "a", state: null as null | { version: 1; active: boolean; updatedAt: string; coreAt: string; collections: Record<string, Array<Record<string, unknown> & { id: string }>>; groupCompletedAt: Record<string, string>; attendanceCompletedAt?: Record<string, string>; automatic: Record<string, unknown> }, docs: new Map<string, Record<string, unknown>>(), commits: 0 }));
vi.mock("./firebase", () => ({ getFirebaseAuth: () => ({ currentUser: { uid: mock.uid } }), getFirebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join("/"),
  getDoc: async (path: string) => ({ exists: () => mock.docs.has(path), data: () => mock.docs.get(path) }),
  writeBatch: () => { const writes: Array<() => void> = []; return { set: (path: string, value: Record<string, unknown>) => writes.push(() => mock.docs.set(path, value)), commit: async () => { mock.commits++; writes.forEach(write => write()); } }; },
}));
vi.mock("./kodland-browser-cache", () => ({
  kodlandBrowserCollections: ["kodland_groups", "kodland_students", "kodland_reviews", "kodland_attendance", "kodland_lessons", "kodland_task_progress", "kodland_extra_lessons", "kodland_availability", "kodland_payroll_periods", "kodland_payroll_sync", "kodland_payroll_settings"],
  readKodlandBrowser: async (uid: string) => uid === mock.uid && mock.state ? structuredClone(mock.state) : null,
  updateKodlandBrowser: async (uid: string, mutate: (value: NonNullable<typeof mock.state>) => void, owner: () => boolean) => {
    if (uid !== mock.uid || !owner()) throw new Error("A conta conectada mudou.");
    const value = structuredClone(mock.state ?? { version: 1 as const, active: false, updatedAt: "", coreAt: "", collections: {}, groupCompletedAt: {}, automatic: {} });
    mutate(value); mock.state = value; return value;
  },
}));
import { backupKodlandSnapshot, clearKodlandBackupStamps, kodlandBackupDue, kodlandBackupInfo, restoreKodlandSnapshot, splitRows } from "./kodland-backup";
const storage = new Map<string, string>();
const now = Date.parse("2026-12-02T12:00:00Z");
beforeEach(() => {
  mock.uid = "a"; mock.docs.clear(); mock.commits = 0; storage.clear(); clearKodlandBackupStamps();
  vi.stubGlobal("window", { dispatchEvent: () => true, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } } });
  mock.state = { version: 1, active: true, updatedAt: "2026-12-02T11:00:00Z", coreAt: "2026-12-01T10:00:00Z", groupCompletedAt: { g: "2026-12-02T11:00:00Z" }, attendanceCompletedAt: { g: "2026-12-02T11:00:00Z" }, automatic: {}, collections: {
    kodland_groups: [{ id: "g", external_id: "g", title: "Turma" }],
    kodland_lessons: [{ id: "l", external_class_id: "g", call_url: "https://learn.kodland.org/class-room?sessionId=secret", call_checked_at: "x", recording_url: "https://rec.example.test/1" }],
    kodland_payroll_periods: [{ id: "22-p1", teacher_id: "22", period_start: "2026-10-01" }],
  } };
});

describe("backup periódico da cópia Kodland", () => {
  it("grava as coleções em partes sem campos transitórios e só repete após um dia com mudanças", async () => {
    expect(await backupKodlandSnapshot("a", { now })).toMatchObject({ saved: true, parts: 3 });
    expect(mock.docs.get("users/a/kodland_backup/manifest")).toMatchObject({ saved_at: "2026-12-02T12:00:00.000Z", updated_at: "2026-12-02T11:00:00Z", parts: { kodland_groups: 1, kodland_lessons: 1, kodland_payroll_periods: 1 } });
    const lessons = mock.docs.get("users/a/kodland_backup/kodland_lessons__0")!.rows as Array<Record<string, unknown>>;
    expect(lessons[0]).toEqual({ id: "l", external_class_id: "g", recording_url: "https://rec.example.test/1" });
    expect(JSON.stringify([...mock.docs])).not.toContain("secret");
    expect(await backupKodlandSnapshot("a", { now: now + 3600000 })).toEqual({ saved: false, parts: 0 });
    mock.state!.updatedAt = "2026-12-02T15:00:00Z";
    expect(await backupKodlandSnapshot("a", { now: now + 3600000 })).toEqual({ saved: false, parts: 0 });
    expect(await backupKodlandSnapshot("a", { now: now + 25 * 3600000 })).toMatchObject({ saved: true });
    expect(mock.commits).toBe(2);
  });
  it("não faz backup sem cópia local e respeita a troca de conta", async () => {
    mock.state!.active = false;
    expect(kodlandBackupDue("a", mock.state, now)).toBe(false);
    expect(await backupKodlandSnapshot("a", { now, force: true })).toEqual({ saved: false, parts: 0 });
    mock.state!.active = true; mock.uid = "b";
    await expect(backupKodlandSnapshot("a", { now })).rejects.toThrow("conta conectada mudou");
    expect(mock.docs.size).toBe(0);
  });
  it("restaura a cópia local a partir do backup e informa a data", async () => {
    await backupKodlandSnapshot("a", { now });
    mock.state = null; storage.clear(); clearKodlandBackupStamps();
    expect(await kodlandBackupInfo("a")).toMatchObject({ saved_at: "2026-12-02T12:00:00.000Z", collections: ["kodland_groups", "kodland_lessons", "kodland_payroll_periods"] });
    expect(await restoreKodlandSnapshot("a")).toEqual({ restored: 3, saved_at: "2026-12-02T12:00:00.000Z" });
    expect(mock.state).toMatchObject({ active: true, updatedAt: "2026-12-02T11:00:00Z", coreAt: "2026-12-01T10:00:00Z", groupCompletedAt: { g: "2026-12-02T11:00:00Z" } });
    expect(mock.state!.collections.kodland_lessons[0]).toEqual({ id: "l", external_class_id: "g", recording_url: "https://rec.example.test/1" });
    expect(await backupKodlandSnapshot("a", { now: now + 3600000 })).toEqual({ saved: false, parts: 0 });
  });
  it("recusa restaurar um backup incompleto e sem manifesto", async () => {
    await expect(restoreKodlandSnapshot("a")).rejects.toThrow("Nenhum backup");
    await backupKodlandSnapshot("a", { now });
    mock.docs.delete("users/a/kodland_backup/kodland_groups__0");
    await expect(restoreKodlandSnapshot("a")).rejects.toThrow("incompleto");
  });
  it("divide listas grandes em partes abaixo do limite de documento", () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ id: String(index), text: "x".repeat(10_000) }));
    const parts = splitRows(rows, 100_000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.flat()).toHaveLength(50);
    for (const part of parts) expect(JSON.stringify(part).length).toBeLessThanOrEqual(100_000 + 20_000);
    expect(splitRows([])).toEqual([[]]);
  });
});
