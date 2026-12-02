import { describe, expect, it } from "vitest";
import { calculateDashboard, type PayrollState } from "./api";
import { normalizePayroll, payrollCents, payrollEntryLabels } from "./kodland-payroll";

const raw = {
  id: 12, teacher: 22, period_start: "2026-10-01", approval_status: "approved",
  payout_currency: "BRL", local_currency: "BRL", payout_amount: "45.00",
  total_payable_amount_local: "45.00", bonus_amount: "0", corrections_amount: "0",
  projected_lessons: 1, projected_amount_local: "30.00", projected_local_currency: "BRL",
  total_minutes: 90, payable_lessons: 1,
  entries: [
    { id: 1, group: 2, group_title: "Turma", lesson_started_at: "2026-10-06T23:00:00Z", lesson_tz: "America/Sao_Paulo", lesson_kind: "regular", lesson_length_minutes: 90, actual_minutes: 100, amount: "45.00", currency: "BRL", status: "calculated" },
    { id: 2, group: 2, group_title: "Turma", lesson_started_at: "2026-10-27T23:00:00Z", lesson_tz: "America/Sao_Paulo", lesson_kind: "extra", lesson_length_minutes: 60, amount: "30.00", currency: "BRL", status: "projected" },
  ],
};
const sheet = () => normalizePayroll(raw, raw, "22");
const calculate = (mode: PayrollState["mode"], confirmations: { id: string; [key: string]: unknown }[] = []) => calculateDashboard(
  [], [{ id: "own", lesson_date: "2026-10-10", class_name_snapshot: "Particular", type: "NORMAL", duration_minutes: 60, hourly_rate_cents: 1000 }], confirmations,
  [{ id: "g", external_id: "2", title: "Turma", start_date: "2026-10-06", course_name: "4 L 90 min" }], [], "2026-10-25", [], [], [], [], [], [],
  { periods: [sheet()], teacher_id: "22", mode, last_sync: "2026-10-25" },
);

describe("official payroll", () => {
  it("estimates only the initial uncovered months, not official months, later gaps or future", () => {
    const first = normalizePayroll(raw, { ...raw, period_start: "2026-05-01", entries: raw.entries.map((entry, index) => ({ ...entry, lesson_started_at: `2026-05-${index ? "27" : "06"}T23:00:00Z` })) }, "22");
    const calculateHistory = (period = first) => calculateDashboard([], [], [],
      [{ id: "g", external_id: "2", title: "Turma", start_date: "2026-02-03", course_name: "40 L 90 min" }], [], "2026-10-25", [], [], [], [], [], [],
      { periods: [period], teacher_id: "22", mode: "official", last_sync: "" });
    const lessons = calculateHistory().payments.flatMap(payment => payment.lessons);
    const estimated = lessons.filter(lesson => lesson.source === "kodland_local");
    expect(estimated.length).toBeGreaterThan(0);
    expect([...new Set(estimated.map(lesson => lesson.lesson_date.slice(0, 7)))]).toEqual(["2026-02", "2026-03", "2026-04"]);
    expect(lessons.filter(lesson => lesson.source === "kodland_payroll")).toHaveLength(2);
    expect(lessons.some(lesson => lesson.lesson_date >= "2026-06-01")).toBe(false);
    expect(calculateHistory({ ...first, complete: false, issues: ["Tarifa pendente"] }).payments.flatMap(payment => payment.lessons).every(lesson => lesson.lesson_date < "2026-05-01")).toBe(true);
  });
  it("does not fabricate local Kodland forecasts when the provider has no period", () => {
    const dashboard = calculateDashboard([], [{ id: "own", lesson_date: "2026-10-10", type: "NORMAL", duration_minutes: 60, hourly_rate_cents: 1000 }], [],
      [{ id: "g", external_id: "2", title: "Turma", start_date: "2026-10-06", course_name: "4 L 90 min" }], [], "2026-10-25", [], [], [], [], [], [],
      { periods: [], teacher_id: "22", mode: "official", last_sync: "" });
    expect(dashboard.payments).toHaveLength(1);
    expect(dashboard.payments[0].total_cents).toBe(1000);
    expect(dashboard.payments[0].lessons.map(lesson => lesson.id)).toEqual(["own"]);
  });
  it("labels absences, cancellations and reassignment without inventing reasons", () => {
    expect(payrollEntryLabels("calculated", ["tutor_absent", "no_students"])).toEqual(["Contabilizada", "Falta do tutor", "Sem alunos na aula"]);
    expect(payrollEntryLabels("cancelled")).toEqual(["Cancelada"]);
    expect(payrollEntryLabels("reassigned")).toEqual(["Transferida para substituto"]);
    expect(payrollEntryLabels("unknown")).toEqual(["Situação Kodland: unknown"]);
  });
  it("retains zero-value periods and excluded lesson dates in the statement", () => {
    const excluded = normalizePayroll(raw, { ...raw, payout_amount: "0", projected_lessons: 0, entries: [
      { ...raw.entries[0], status: "flagged", amount: "0", flagged_reasons: ["tutor_absent"] },
      { ...raw.entries[1], status: "cancelled", amount: "0" },
    ] }, "22");
    expect(excluded.complete).toBe(true);
    const dashboard = calculateDashboard([], [], [], [], [], "2026-10-25", [], [], [], [], [], [], { periods: [excluded], teacher_id: "22", mode: "official", last_sync: "" });
    const payment = dashboard.payments.find(p => p.payment_date === "2026-11-15")!;
    expect(payment.total_cents).toBe(0);
    expect(payment.lesson_count).toBe(0);
    expect(payment.lessons).toHaveLength(2);
    expect(payment.lessons[0]).toMatchObject({ lesson_date: "2026-10-06", payroll_status: "flagged", payroll_flags: ["tutor_absent"] });
    expect(payment.lessons[1]).toMatchObject({ lesson_date: "2026-10-27", payroll_status: "cancelled", payroll_kind: "extra" });
  });
  it("parses decimal money without silently turning missing amounts into zero", () => {
    expect(payrollCents("1234.56")).toBe(123456);
    expect(payrollCents("-3.50")).toBe(-350);
    expect(payrollCents(null)).toBeNull();
    expect(payrollCents("1.234")).toBeNull();
  });
  it("separates projected and earned, preserves dates and ignores unrelated data", () => {
    const period = sheet();
    expect(period).toMatchObject({ complete: true, earned_cents: 4500, projected_cents: 3000, teacher_id: "22" });
    expect(period.entries[0]).toMatchObject({ lesson_date: "2026-10-06", planned_minutes: 90, actual_minutes: 100 });
    expect(() => normalizePayroll(raw, raw, "other")).toThrow("não pertence");
  });
  it("keeps the official total when entries do not reconcile, and blocks missing values and incompatible currencies", () => {
    const mismatch = normalizePayroll(raw, { ...raw, payout_amount: "99.00" }, "22");
    expect(mismatch.complete).toBe(true);
    expect(mismatch.earned_cents).toBe(9900);
    expect(mismatch.warnings?.[0]).toContain("total oficial");
    expect(normalizePayroll(raw, { ...raw, payout_currency: "USD" }, "22").complete).toBe(false);
    expect(normalizePayroll(raw, { ...raw, projected_amount_local: null }, "22").complete).toBe(false);
    expect(normalizePayroll(raw, { ...raw, entries: [raw.entries[0], raw.entries[0]] }, "22").complete).toBe(false);
  });
  it("replaces only Kodland projections, keeps own income and does not infer receipt from approval", () => {
    const dashboard = calculate("official");
    const payment = dashboard.payments.find(p => p.payment_date === "2026-11-15")!;
    expect(payment.total_cents).toBe(8500);
    expect(payment.status).toBe("FUTURE");
    expect(payment.lesson_count).toBe(3);
    expect(payment.lessons.filter(l => l.source === "kodland_payroll")).toHaveLength(2);
    expect(calculate("comparison").payments.find(p => p.payment_date === "2026-11-15")!.total_cents).not.toBe(8500);
  });
  it("never rewrites a received payment snapshot", () => {
    const dashboard = calculate("official", [{ id: "2026-11-15", payment_date: "2026-11-15", status: "RECEIVED", payment_snapshot: { payment_date: "2026-11-15", total_cents: 12345, lessons: [], status: "RECEIVED" } }]);
    expect(dashboard.payments.find(p => p.payment_date === "2026-11-15")).toMatchObject({ total_cents: 12345, status: "RECEIVED", payroll: [{ received_locked: true, applied: false }] });
  });
});

it("exposes next month's official forecast without changing comparison balances", () => {
  const comparison = calculate("comparison");
  const official = calculate("official");
  expect(comparison.next_month_forecast).toMatchObject({ payment_date: "2026-11-15", total_cents: 7500, earned_cents: 4500, projected_cents: 3000 });
  expect(official.next_month_forecast).toMatchObject({ ...comparison.next_month_forecast, synced_at: expect.any(String) });
  const withoutLocal = calculateDashboard([], [], [], [], [], "2026-10-25", [], [], [], [], [], [], { periods: [sheet()], teacher_id: "22", mode: "comparison", last_sync: "" });
  expect(withoutLocal.payments).toEqual([]);
  expect(withoutLocal.next_month_forecast?.total_cents).toBe(7500);
});
