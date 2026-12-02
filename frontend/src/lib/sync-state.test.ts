import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ uid: "u" }));
vi.mock("./firebase", () => ({ getFirebaseAuth: () => ({ currentUser: { uid: fake.uid } }) }));
import { clearLocalSyncState, createLocalSyncStateStore, emptySyncState } from "./sync-state";
const identity = { key: "attendance:one", scope: "attendance" as const, resourceId: "one" };
const storage = new Map<string, string>();
beforeEach(() => {
  fake.uid = "u"; storage.clear(); clearLocalSyncState();
  vi.stubGlobal("window", { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } } });
});

describe("estado local de sincronização", () => {
  it("persiste reivindicação, conclusão e falha no navegador sem o Firestore", async () => {
    const store = createLocalSyncStateStore("u");
    expect(await store.claim(identity, "t1", 1000, 60_000, () => true)).toMatchObject({ status: "pending" });
    expect(await store.claim(identity, "t2", 2000, 60_000, () => true)).toBeNull();
    expect(await store.renew(identity.key, "t1", 3000, 60_000)).toBe(true);
    expect(await store.finish(identity, "t1", 4000, { completed: true, revision: "r1" })).toBe(true);
    const reopened = createLocalSyncStateStore("u");
    expect(await reopened.read(identity)).toMatchObject({ status: "complete", completed: true, revision: "r1", last_success_at: 4000 });
    expect(storage.get("nexusclass:sync-state:u")).toContain("auto_entry_");
    expect(await reopened.claim(identity, "t3", 5000, 60_000, () => true)).toMatchObject({ completed: true });
    expect(await reopened.fail(identity, "t3", 6000, "request_failed")).toBe(true);
    expect(await reopened.read(identity)).toMatchObject({ status: "error", failures: 1, error_code: "request_failed" });
  });
  it("registra a ativação uma vez e lista estados acompanhados", async () => {
    const store = createLocalSyncStateStore("u");
    expect(await store.initialisedAt(500)).toBe(500);
    expect(await store.initialisedAt(900)).toBe(500);
    const recording = { key: "recordings:two", scope: "recordings" as const, resourceId: "two" };
    await store.claim(identity, "a", 10, 1000, () => true); await store.finish(identity, "a", 20, { completed: true });
    await store.claim(recording, "b", 30, 1000, () => true);
    const tracked = await store.trackedStates();
    expect(tracked.map(state => state.key).sort()).toEqual(["attendance:one", "recordings:two"]);
    expect(tracked.find(state => state.key === identity.key)?.completed).toBe(true);
    expect(await store.read({ key: "manual:x", scope: "manual", resourceId: "x" })).toEqual(emptySyncState({ key: "manual:x", scope: "manual", resourceId: "x" }));
  });
  it("isola contas e recusa a conta trocada", async () => {
    const store = createLocalSyncStateStore("u");
    await store.claim(identity, "a", 10, 1000, () => true);
    fake.uid = "other";
    expect(await createLocalSyncStateStore("other").read(identity)).toMatchObject({ status: "pending" });
    await expect(store.read(identity)).rejects.toThrow("A conta conectada mudou");
  });
});
