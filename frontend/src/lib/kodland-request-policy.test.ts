import { describe, expect, it } from "vitest";
import type { KodlandLesson } from "./kodland-lessons";
import { zonedInstant } from "./sync-policy";
import { groupRequestDue, planRequestRound, staleForManualRefresh, lessonWindow } from "./kodland-request-policy";

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const lesson = (date: string, start = "19:00", end = "20:30", overrides: Partial<KodlandLesson> = {}) =>
  ({ id: `${date}-${start}`, external_class_id: "g1", lesson_date: date, start_time: start, end_time: end, status: "planned", ...overrides }) as KodlandLesson;
const at = (date: string, time: string) => zonedInstant(date, time)!;

describe("groupRequestDue", () => {
  it("sincroniza turma nunca consultada", () => {
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons: [], lastSyncedAt: 0, now: Date.now() })).toEqual({ due: true, reason: "never" });
  });

  it("presença: só pede de novo quando houve aula depois da última consulta", () => {
    const lessons = [lesson("2026-12-01")];
    const afterGrace = at("2026-12-01", "20:30") + 4 * HOUR;
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons, lastSyncedAt: afterGrace, now: afterGrace + 2 * HOUR }).due).toBe(false);
    const duringGrace = at("2026-12-01", "21:00");
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons, lastSyncedAt: duringGrace, now: duringGrace + 30 * MIN })).toEqual({ due: true, reason: "lesson" });
    const beforeLesson = at("2026-12-01", "18:00");
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons, lastSyncedAt: beforeLesson, now: at("2026-12-01", "19:10") }).reason).toBe("lesson");
  });

  it("presença: aula futura ou cancelada não conta e há revisão de segurança diária", () => {
    const now = at("2026-12-03", "10:00");
    const lessons = [lesson("2026-12-04"), lesson("2026-12-02", "19:00", "20:00", { status: "cancelled" })];
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons, lastSyncedAt: now - 2 * HOUR, now }).due).toBe(false);
    expect(groupRequestDue({ domain: "attendance", groupId: "g1", lessons, lastSyncedAt: now - DAY, now })).toEqual({ due: true, reason: "safety" });
  });

  it("atividades: prazo curto para turma ativa e longo para turma parada", () => {
    const now = at("2026-12-03", "10:00");
    const active = [lesson("2026-12-01")];
    expect(groupRequestDue({ domain: "activities", groupId: "g1", lessons: active, lastSyncedAt: now - 5 * MIN, now }).due).toBe(false);
    expect(groupRequestDue({ domain: "activities", groupId: "g1", lessons: active, lastSyncedAt: now - 11 * MIN, now }).due).toBe(true);
    const idle = [lesson("2026-10-01")];
    expect(groupRequestDue({ domain: "activities", groupId: "g1", lessons: idle, lastSyncedAt: now - 2 * HOUR, now }).due).toBe(false);
    expect(groupRequestDue({ domain: "activities", groupId: "g1", lessons: idle, lastSyncedAt: now - 13 * HOUR, now }).due).toBe(true);
  });

  it("aula que passa da meia-noite termina no dia seguinte", () => {
    const window = lessonWindow(lesson("2026-12-01", "23:30", "00:30"))!;
    expect(window.end - window.start).toBe(HOUR);
  });
});

describe("planRequestRound", () => {
  const stamp = (id: string) => ({ a: 300, b: 100, c: 200, d: 0, e: 50 } as Record<string, number>)[id] ?? 0;
  it("prioriza a turma aberta, depois as mais antigas, até o orçamento", () => {
    expect(planRequestRound({ due: ["a", "b", "c", "d", "e"], priority: "a", stamp })).toEqual({ round: ["a", "d", "e"], deferred: ["b", "c"] });
  });
  it("turmas forçadas sempre entram e vêm primeiro", () => {
    expect(planRequestRound({ due: ["b", "c"], forced: ["x", "y", "z", "w"], stamp, budget: 3 })).toEqual({ round: ["x", "y", "z", "w"], deferred: ["b", "c"] });
  });
});

describe("staleForManualRefresh", () => {
  it("pula turmas atualizadas há menos de 2 minutos", () => {
    const now = 10 * MIN;
    expect(staleForManualRefresh(["a", "b", "c"], id => ({ a: now - MIN, b: now - 3 * MIN, c: 0 } as Record<string, number>)[id], now)).toEqual(["b", "c"]);
  });
});
