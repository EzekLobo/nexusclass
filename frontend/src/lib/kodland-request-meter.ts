/** Counts remote Kodland requests per browser session to measure the request strategy. */
export type KodlandRequestStats = { total: number; skipped: number; shared: number; byKind: Record<string, number>; since: number };
const STORAGE_KEY = "nexusclass.kodland-request-meter";
let memory: KodlandRequestStats | null = null;

const empty = (): KodlandRequestStats => ({ total: 0, skipped: 0, shared: 0, byKind: {}, since: Date.now() });
function load(): KodlandRequestStats {
  if (memory) return memory;
  try { const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as KodlandRequestStats | null; if (value && typeof value.total === "number") return (memory = value); } catch { /* Use memory. */ }
  return (memory = empty());
}
function save(stats: KodlandRequestStats) {
  memory = stats;
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stats)); } catch { /* Memory copy is enough. */ }
  if (typeof window !== "undefined") (window as unknown as { __nexusclassKodlandRequests?: KodlandRequestStats }).__nexusclassKodlandRequests = stats;
}

/** A request actually sent to the Kodland. */
export function meterKodlandRequest(kind: string): void {
  const stats = load();
  save({ ...stats, total: stats.total + 1, byKind: { ...stats.byKind, [kind]: (stats.byKind[kind] ?? 0) + 1 } });
}
/** A request avoided by the freshness policy (skipped) or joined to one in flight (shared). */
export function meterKodlandAvoided(reason: "skipped" | "shared", count = 1): void {
  if (count <= 0) return;
  const stats = load();
  save({ ...stats, [reason]: stats[reason] + count });
}
export function kodlandRequestStats(): KodlandRequestStats { return { ...load() }; }
export function resetKodlandRequestMeter(): void { memory = null; try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } }
