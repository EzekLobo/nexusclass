import { afterEach, describe, expect, it } from "vitest";
import { cachedKodlandToken, forgetKodlandToken, kodlandSessionKey, rememberKodlandToken, resetKodlandTokenCache } from "./kodland-session-cache";

const jwt = (exp: number) => `header.${Buffer.from(JSON.stringify({ user_id: 1, exp })).toString("base64url")}.sig`;
afterEach(() => resetKodlandTokenCache());

describe("cache de sessão Kodland no servidor", () => {
  it("reutiliza o token até o menor entre 15 minutos e a expiração do JWT", () => {
    const key = kodlandSessionKey("tutor", "secret");
    const now = 1_000_000;
    rememberKodlandToken(key, jwt(Math.floor(now / 1000) + 3600), now);
    expect(cachedKodlandToken(key, now + 14 * 60_000)).toBeTruthy();
    expect(cachedKodlandToken(key, now + 16 * 60_000)).toBeNull();
    rememberKodlandToken(key, jwt(Math.floor(now / 1000) + 120), now);
    expect(cachedKodlandToken(key, now + 30_000)).toBeTruthy();
    expect(cachedKodlandToken(key, now + 90_000)).toBeNull();
  });
  it("não guarda token já vencido e esquece sob demanda", () => {
    const key = kodlandSessionKey("tutor", "secret");
    const now = 1_000_000;
    rememberKodlandToken(key, jwt(Math.floor(now / 1000) - 1), now);
    expect(cachedKodlandToken(key, now)).toBeNull();
    rememberKodlandToken(key, "opaque-token", now);
    expect(cachedKodlandToken(key, now)).toBe("opaque-token");
    forgetKodlandToken(key);
    expect(cachedKodlandToken(key, now)).toBeNull();
  });
  it("separa credenciais diferentes", () => {
    expect(kodlandSessionKey("a", "x")).not.toBe(kodlandSessionKey("a", "y"));
    expect(kodlandSessionKey("a", "x")).toBe(kodlandSessionKey("a", "x"));
  });
});
