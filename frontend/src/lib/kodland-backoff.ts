/** Per-account backoff after Kodland failures, shared by tabs through localStorage. */
const MINUTE = 60000;
export const BACKOFF_MAX = 30 * MINUTE;
export const BACKOFF_WARNING_FAILURES = 3;
type BackoffState = { failures: number; until: number };
const memory = new Map<string, BackoffState>();
const key = (uid: string) => `nexusclass.kodland-backoff.${uid}`;

export function backoffDelay(failures: number): number {
  return failures <= 0 ? 0 : Math.min(BACKOFF_MAX, MINUTE * 2 ** (failures - 1));
}

function read(uid: string): BackoffState {
  try {
    const value = JSON.parse(localStorage.getItem(key(uid)) ?? "null") as Partial<BackoffState> | null;
    if (value && Number.isFinite(value.failures) && Number.isFinite(value.until)) return { failures: Number(value.failures), until: Number(value.until) };
  } catch { /* Storage blocked: fall back to memory. */ }
  return memory.get(uid) ?? { failures: 0, until: 0 };
}
function write(uid: string, state: BackoffState) {
  memory.set(uid, state);
  try { if (state.failures) localStorage.setItem(key(uid), JSON.stringify(state)); else localStorage.removeItem(key(uid)); } catch { /* Memory copy is enough. */ }
}

export function recordKodlandFailure(uid: string, now = Date.now()): BackoffState {
  const failures = read(uid).failures + 1;
  const state = { failures, until: now + backoffDelay(failures) };
  write(uid, state);
  return state;
}
export function recordKodlandSuccess(uid: string): void {
  if (read(uid).failures) write(uid, { failures: 0, until: 0 });
}
export function kodlandBackoff(uid: string, now = Date.now()): { blocked: boolean; failures: number; until: number; warning: boolean } {
  const state = read(uid);
  return { blocked: state.until > now, failures: state.failures, until: state.until, warning: state.failures >= BACKOFF_WARNING_FAILURES };
}
export function backoffMessage(until: number, now = Date.now()): string {
  const minutes = Math.max(1, Math.ceil((until - now) / MINUTE));
  return `A Kodland falhou em tentativas seguidas. A atualização automática volta em ${minutes} min; use Atualizar para tentar agora.`;
}
export function resetKodlandBackoff(): void { memory.clear(); }
