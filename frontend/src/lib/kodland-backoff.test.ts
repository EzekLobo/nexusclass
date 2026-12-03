import { beforeEach, describe, expect, it } from "vitest";
import { backoffDelay, kodlandBackoff, recordKodlandFailure, recordKodlandSuccess, resetKodlandBackoff, BACKOFF_MAX } from "./kodland-backoff";

describe("kodland backoff", () => {
  beforeEach(() => { resetKodlandBackoff(); try { localStorage.clear(); } catch { /* node */ } });
  it("dobra a espera até 30 minutos", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(backoffDelay)).toEqual([1, 2, 4, 8, 16, 30, 30].map(minutes => Math.min(BACKOFF_MAX, minutes * 60000)));
  });
  it("bloqueia após falha, avisa após três e libera com sucesso", () => {
    const now = 1_000_000;
    recordKodlandFailure("u", now);
    expect(kodlandBackoff("u", now + 30_000)).toMatchObject({ blocked: true, failures: 1, warning: false });
    expect(kodlandBackoff("u", now + 61_000).blocked).toBe(false);
    recordKodlandFailure("u", now); recordKodlandFailure("u", now);
    expect(kodlandBackoff("u", now)).toMatchObject({ failures: 3, warning: true });
    recordKodlandSuccess("u");
    expect(kodlandBackoff("u", now)).toMatchObject({ blocked: false, failures: 0 });
  });
  it("separa contas", () => {
    recordKodlandFailure("a", 0);
    expect(kodlandBackoff("b", 0).failures).toBe(0);
  });
});
