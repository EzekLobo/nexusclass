import { markRefreshed, refreshStamp } from "./automatic-refresh-cache";

export type FreshnessView = "activities" | "attendance";

const manualKey = (view: FreshnessView) => `manual:corrections:${view}`;

/** Records a manual refresh of every group for the view. */
export function markViewRefreshed(uid: string, view: FreshnessView, at = Date.now()): void {
  markRefreshed(uid, manualKey(view), at);
}

/**
 * Oldest confirmed refresh among the groups, so the label never claims data is fresher than it is.
 * A group counts as refreshed by either the automatic per-group sync or the last manual sync.
 */
export function viewRefreshedAt(uid: string, view: FreshnessView, groupIds: readonly string[]): number {
  const manual = refreshStamp(uid, manualKey(view));
  if (!groupIds.length) return manual;
  let oldest = Infinity;
  for (const id of groupIds) {
    const at = Math.max(manual, refreshStamp(uid, `page:corrections:${id}:${view}`));
    if (!at) return 0;
    oldest = Math.min(oldest, at);
  }
  return Number.isFinite(oldest) ? oldest : 0;
}

export function freshnessLabel(at: number, now = Date.now()): string {
  if (!at) return "Sem atualização registrada neste navegador";
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) return "Atualizado agora";
  if (minutes < 60) return `Atualizado há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Atualizado há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Atualizado há ${days} dia${days === 1 ? "" : "s"}`;
}
