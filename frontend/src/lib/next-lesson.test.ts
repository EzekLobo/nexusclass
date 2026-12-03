import { describe, expect, it } from "vitest";
import { compactStartsIn, liveAndNextLesson, startsInLabel } from "./next-lesson";

const tz = "America/Sao_Paulo";
// Wednesday 2026-12-02, 18:00 in São Paulo (UTC-3).
const now = Date.parse("2026-12-02T21:00:00Z");

describe("próxima aula da grade", () => {
  const entries = [
    { id: "past", date: "2026-12-02", start: "14:00", end: "15:00" },
    { id: "live", date: "2026-12-02", start: "17:30", end: "19:00" },
    { id: "later", date: "2026-12-03", start: "19:00", end: "20:30" },
    { id: "soon", date: "2026-12-02", start: "20:00", end: "21:30" },
  ];
  it("separa a aula em andamento da próxima a começar", () => {
    expect(liveAndNextLesson(entries, now, tz)).toEqual({ live: "live", next: { id: "soon", startsAt: Date.parse("2026-12-02T23:00:00Z") } });
  });
  it("sem aulas futuras, não aponta próxima", () => {
    expect(liveAndNextLesson(entries.slice(0, 1), now, tz)).toEqual({ live: undefined, next: undefined });
  });
  it("descreve quando a aula começa", () => {
    expect(startsInLabel(now + 25 * 60000, now, tz)).toBe("em 25 min");
    expect(startsInLabel(now + 130 * 60000, now, tz)).toBe("em 2 h 10 min");
    expect(startsInLabel(Date.parse("2026-12-03T22:00:00Z"), now, tz)).toBe("amanhã às 19:00");
    expect(startsInLabel(Date.parse("2026-12-04T22:00:00Z"), now, tz)).toBe("sexta às 19:00");
  });
  it("resume o tempo na faixa do card", () => {
    expect(compactStartsIn(now + 25 * 60000, now)).toBe("em 25 min");
    expect(compactStartsIn(now + 507 * 60000, now)).toBe("em 8h27");
    expect(compactStartsIn(now + 120 * 60000, now)).toBe("em 2h");
    expect(compactStartsIn(now + 13 * 3600000, now)).toBe("");
  });
});
