import { createHash } from "node:crypto";

/**
 * Kodland access tokens reused across requests of one warm server instance, so a page entry that
 * triggers several scoped syncs does not log in once per request. Best effort only: a cold instance
 * logs in again and a token the API rejects is dropped before one transparent retry.
 */
const tokens = new Map<string, { token: string; expires: number }>();
const MAX_AGE_MS = 15 * 60_000;

export const kodlandSessionKey = (username: string, password: string) =>
  createHash("sha256").update(`${username}\n${password}`).digest("hex");

function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : 0;
  } catch { return 0; }
}

export function cachedKodlandToken(key: string, now = Date.now()): string | null {
  const entry = tokens.get(key);
  if (entry && entry.expires > now) return entry.token;
  tokens.delete(key);
  return null;
}

export function rememberKodlandToken(key: string, token: string, now = Date.now()): void {
  const exp = tokenExpiry(token);
  const expires = Math.min(now + MAX_AGE_MS, exp ? exp - 60_000 : Number.POSITIVE_INFINITY);
  if (expires > now) tokens.set(key, { token, expires });
}

export function forgetKodlandToken(key: string): void { tokens.delete(key); }
export function resetKodlandTokenCache(): void { tokens.clear(); }
