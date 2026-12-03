import { beforeEach, describe, expect, it } from "vitest";
import { markRefreshed, resetAutomaticRefreshCache } from "./automatic-refresh-cache";
import { freshnessLabel, markViewRefreshed, viewRefreshedAt } from "./view-freshness";

describe("view freshness", () => {
  beforeEach(() => { resetAutomaticRefreshCache(); try { localStorage.clear(); } catch { /* node */ } });

  it("usa a turma atualizada há mais tempo", () => {
    markRefreshed("u", "page:corrections:a:activities", 1_000);
    markRefreshed("u", "page:corrections:b:activities", 5_000);
    expect(viewRefreshedAt("u", "activities", ["a", "b"])).toBe(1_000);
  });

  it("considera a atualização manual para todas as turmas", () => {
    markRefreshed("u", "page:corrections:a:activities", 1_000);
    markViewRefreshed("u", "activities", 3_000);
    expect(viewRefreshedAt("u", "activities", ["a", "b"])).toBe(3_000);
    expect(viewRefreshedAt("u", "attendance", ["a"])).toBe(0);
  });

  it("indica turma nunca atualizada", () => {
    markRefreshed("u", "page:corrections:a:attendance", 1_000);
    expect(viewRefreshedAt("u", "attendance", ["a", "b"])).toBe(0);
  });

  it("formata o tempo decorrido", () => {
    const now = 10 * 24 * 3600000;
    expect(freshnessLabel(0, now)).toMatch(/Sem atualização/);
    expect(freshnessLabel(now - 30_000, now)).toBe("Atualizado agora");
    expect(freshnessLabel(now - 5 * 60000, now)).toBe("Atualizado há 5 min");
    expect(freshnessLabel(now - 3 * 3600000, now)).toBe("Atualizado há 3 h");
    expect(freshnessLabel(now - 24 * 3600000, now)).toBe("Atualizado há 1 dia");
  });
});
