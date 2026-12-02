import { createTaskCard, defaultTaskLists } from "./task-board";
import { defaultNotificationSettings, evaluateStudentNotifications } from "./student-notification-rules";
import { reconcileNotificationCases } from "./student-notification-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type BrowserState = { version: 1; active: boolean; updatedAt: string; coreAt: string; collections: Record<string, Array<Record<string, unknown> & { id: string }>>; groupCompletedAt: Record<string, string>; attendanceCompletedAt?: Record<string, string>; automatic: Record<string, unknown> };
const fake = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  batchSizes: [] as number[],
  reads: [] as string[],
  queued: [] as string[],
  failMigration: false,
  failBatch: false,
  browserFail: false,
  browser: null as BrowserState | null,
  userId: "test-user",
}));
const emptyBrowser = (): BrowserState => ({ version: 1, active: false, updatedAt: "", coreAt: "", collections: {}, groupCompletedAt: {}, automatic: {} });
// Kodland data lives only in the browser copy; this in-memory stand-in replaces IndexedDB.
vi.mock("./kodland-browser-cache", () => {
  const collections = ["kodland_groups", "kodland_students", "kodland_reviews", "kodland_attendance", "kodland_lessons", "kodland_task_progress", "kodland_extra_lessons", "kodland_availability", "kodland_payroll_periods", "kodland_payroll_sync", "kodland_payroll_settings"];
  return {
    kodlandBrowserCollections: collections,
    browserCollection: (name: string) => collections.includes(name),
    readKodlandBrowser: async (uid: string) => uid === fake.userId && fake.browser ? structuredClone(fake.browser) : null,
    readKodlandBrowserRows: async (uid: string, name: string) => collections.includes(name) ? structuredClone((uid === fake.userId ? fake.browser?.collections[name] : undefined) ?? []) : null,
    updateKodlandBrowser: async (uid: string, mutate: (value: BrowserState) => void, owner: () => boolean) => {
      if (fake.browserFail || uid !== fake.userId || !owner()) throw new Error("Não foi possível salvar a cópia no navegador.");
      const value = structuredClone(fake.browser ?? { version: 1 as const, active: false, updatedAt: "", coreAt: "", collections: {}, groupCompletedAt: {}, automatic: {} });
      mutate(value); fake.browser = value; return value;
    },
  };
});

vi.mock("@/lib/firebase", () => ({
  getFirebaseAuth: () => ({ currentUser: { uid: fake.userId, email: "teacher@example.test", displayName: "Teacher", getIdToken: async () => "firebase-token" } }),
  getFirebaseDb: () => ({}),
}));
vi.mock("@/lib/firebase-auth", () => ({ reauthenticateWithFirebase: vi.fn(async () => undefined) }));
vi.mock("./sync-coordinator", () => ({
  getSyncCoordinator: () => ({ enqueue: async (job: { resourceId: string; run(context: unknown): Promise<{ value: unknown }> }) => {
    fake.queued.push(job.resourceId);
    const result = await job.run({ assertCurrent() {}, assertLease: async () => undefined, signal: new AbortController().signal });
    return { status: "complete", value: result.value };
  } }),
}));
vi.mock("firebase/firestore", () => {
  const path = (value: unknown) => String(value);
  const snapshot = (key: string) => ({
    id: key.split("/").at(-1)!,
    exists: () => fake.docs.has(key),
    data: () => fake.docs.get(key),
  });
  const set = (key: string, value: Record<string, unknown>, merge = false) =>
    fake.docs.set(key, merge ? { ...(fake.docs.get(key) ?? {}), ...value } : value);
  return {
    collection: (_db: unknown, key: string) => key,
    doc: (collection: unknown, id: string) => `${path(collection)}/${id}`,
    query: (collection: unknown) => collection,
    orderBy: () => ({}),
    where: () => ({}),
    getDocs: async (collection: unknown) => { fake.reads.push(path(collection)); return { docs: [...fake.docs]
      .filter(([key]) => key.startsWith(`${path(collection)}/`) && key.slice(path(collection).length + 1).indexOf("/") < 0)
      .map(([key]) => ({ id: key.split("/").at(-1)!, data: () => fake.docs.get(key)! })) }; },
    getDoc: async (key: unknown) => { fake.reads.push(path(key)); return snapshot(path(key)); },
    setDoc: async (key: unknown, value: Record<string, unknown>, options?: { merge: boolean }) => {
      set(path(key), value, options?.merge);
    },
    updateDoc: async (key: unknown, value: Record<string, unknown>) => { set(path(key), value, true); },
    deleteDoc: async (key: unknown) => { fake.docs.delete(path(key)); },
    writeBatch: () => {
      const writes: Array<() => void> = [];
      return {
        set: (key: unknown, value: Record<string, unknown>, options?: { merge: boolean }) =>
          writes.push(() => set(path(key), value, options?.merge)),
        update: (key: unknown, value: Record<string, unknown>) =>
          writes.push(() => set(path(key), value, true)),
        delete: (key: unknown) => writes.push(() => { fake.docs.delete(path(key)); }),
        commit: async () => { if (fake.failBatch) throw new Error("write failed"); fake.batchSizes.push(writes.length); writes.forEach((write) => write()); },
      };
    },
    runTransaction: async (_db: unknown, update: (transaction: {
      get: (key: unknown) => Promise<ReturnType<typeof snapshot>>;
      update: (key: unknown, value: Record<string, unknown>) => void;
    }) => Promise<unknown>) => {
      if (fake.failMigration) throw new Error("temporarily unavailable");
      const writes: Array<() => void> = [];
      const result = await update({
        get: async (key) => snapshot(path(key)),
        update: (key, value) => { writes.push(() => set(path(key), value, true)); },
      });
      writes.forEach((write) => write());
      return result;
    },
  };
});

import { __test, dashboardApi, dataApi, kodlandApi, kodlandPayrollApi, manualTeachingApi } from "./api";
import { normalizePayroll } from "./kodland-payroll";
import * as browserCache from "./kodland-browser-cache";

const key = (collection: string, id: string) => `users/test-user/${collection}/${id}`;
const lesson = (id: string, date = "2026-10-13") => ({
  id, class_id: "class-1", class_name_snapshot: "Particular", number: 1,
  lesson_date: date, type: "NORMAL", duration_minutes: 60,
  hourly_rate_cents: 3000, active: true, canceled: false, created_at: "2026-10-01",
});

beforeEach(() => {
  __test.invalidateOwnRows();
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, options?: RequestInit) => {
    if (String(url).includes("/api/assistant/corrections") && options?.method === "DELETE") return Response.json({ reset_token: "00000000-0000-4000-8000-000000000000" });
    if (String(url).includes("/api/assistant/corrections") && options?.method === "POST") return Response.json({ reset_finished: true });
    return Response.json({ ok: true });
  }));
  fake.docs.clear();
  fake.reads.length = 0;
  fake.batchSizes.length = 0;
  fake.queued.length = 0;
  fake.failMigration = false;
  fake.failBatch = false;
  fake.browserFail = false;
  fake.browser = null;
  fake.userId = "test-user";
});
afterEach(() => vi.unstubAllGlobals());

it("keeps account data when private correction cleanup fails", async () => {
  fake.docs.set(key("manual_activities", "keep"), { id: "keep", status: "submitted" });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "unavailable" }, { status: 503 })));
  await expect(dataApi.reset("password")).rejects.toThrow("sugestões de correção");
  expect(fake.docs.has(key("manual_activities", "keep"))).toBe(true);
});

it("finishes correction cleanup only after deleting the account data", async () => {
  fake.docs.set(key("manual_activities", "remove"), { id: "remove", status: "submitted" });
  const calls: Array<{ method: string; body?: string }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, options?: RequestInit) => {
    if (String(url).includes("/api/assistant/corrections")) {
      calls.push({ method: String(options?.method), body: options?.body as string | undefined });
      return options?.method === "DELETE"
        ? Response.json({ reset_token: "00000000-0000-4000-8000-000000000000" })
        : Response.json({ reset_finished: true });
    }
    return Response.json({ ok: true });
  }));
  await dataApi.reset("password");
  expect(fake.docs.has(key("manual_activities", "remove"))).toBe(false);
  expect(calls.map(call => call.method)).toEqual(["DELETE", "POST"]);
  expect(JSON.parse(calls[1].body!)).toEqual({ reset_token: "00000000-0000-4000-8000-000000000000" });
});

describe("payroll persistence", () => {
  const install = (fail = false, changeUser = false) => {
    const year = new Date().getUTCFullYear();
    const raw = { id: "p1", teacher: "22", period_start: `${year}-10-01`, payout_currency: "BRL", payout_amount: "0", projected_lessons: 0, entries: [] };
    const period = normalizePayroll(raw, raw, "22");
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      const body = JSON.parse(String(options.body));
      if (changeUser) fake.userId = "another-user";
      if (fail && body.payroll_period_id) return Response.json({ code: "payroll_unavailable" }, { status: 503 });
      return Response.json({ groups: [], students: [], reviews: [], lessons: [], extra_lessons: [], availability: [],
        payroll_teacher_id: "22", payroll_period_ids: body.payroll_year === year ? ["p1"] : [], payroll_periods: body.payroll_period_id ? [period] : [] });
    }));
  };
  it("is idempotent and leaves received payments intact", async () => {
    install();
    const received = { status: "RECEIVED", total_cents: 999, payment_date: "2026-11-15" };
    fake.docs.set(key("payments", "2026-11-15"), received);
    await kodlandPayrollApi.sync("tutor", "password");
    await kodlandPayrollApi.sync("tutor", "password");
    expect((await kodlandPayrollApi.get()).periods).toHaveLength(1);
    expect(fake.docs.get(key("payments", "2026-11-15"))).toEqual(received);
  });
  it("does not overwrite the last import when a detail request fails", async () => {
    install(); await kodlandPayrollApi.sync("tutor", "password");
    const before = JSON.stringify(fake.browser);
    install(true);
    await expect(kodlandPayrollApi.sync("tutor", "password")).rejects.toThrow();
    expect(JSON.stringify(fake.browser)).toBe(before);
    expect([...fake.docs.keys()].some(path => path.includes("kodland_payroll"))).toBe(false);
  });
  it("rejects account switching and an existing binding to another teacher", async () => {
    install(false, true);
    await expect(kodlandPayrollApi.sync("tutor", "password")).rejects.toThrow("conta mudou");
    expect(fake.browser).toBeNull();
    fake.userId = "test-user";
    fake.browser = { ...emptyBrowser(), active: true, collections: { kodland_payroll_settings: [{ id: "connection", teacher_id: "33" }] } };
    install();
    await expect(kodlandPayrollApi.sync("tutor", "password")).rejects.toThrow("outro professor");
    expect(fake.browser?.collections.kodland_payroll_settings).toEqual([{ id: "connection", teacher_id: "33" }]);
    expect(fake.browser?.collections.kodland_payroll_periods).toBeUndefined();
  });
});

describe("backup e migração", () => {
  it("aceita backup v1, grava em lotes e restaura sem duplicar registros", async () => {
    const legacy = {
      schema_version: "1.0", exported_at: "2026-10-15T00:00:00Z",
      classes: [{ id: "class-1", name: "Particular", week_day: 1, start_time: "19:00",
        first_lesson_date: "2026-10-13", lesson_count: 1, duration_minutes: 60,
        hourly_rate_cents: 3000, active: true, created_at: "2026-10-01" }],
      lessons: Array.from({ length: 405 }, (_, index) => lesson(`lesson-${index}`, "2026-10-13")),
      payment_confirmations: [{ payment_date: "2026-11-15", status: "RECEIVED", received_at: "2026-11-15T00:00:00Z" }],
    };
    const preview = await dataApi.previewImport(legacy);
    expect(preview).toMatchObject({ lesson_count: 405, manual_class_count: 0, already_imported: false });
    await dataApi.import(legacy);
    expect(Math.max(...fake.batchSizes)).toBeLessThanOrEqual(400);
    expect(fake.docs.size).toBe(408);
    expect((await dataApi.import(legacy)).already_imported).toBe(true);
    expect(fake.docs.size).toBe(408);
    await dataApi.reset("password");
    expect(fake.docs.size).toBe(0);
    expect(Math.max(...fake.batchSizes)).toBeLessThanOrEqual(400);
  });

  it("exporta e restaura backup v4 com registros manuais, folhas oficiais e extrato fechado", async () => {
    const closed = { payment_date: "2026-11-15", period: "10/2026", lesson_count: 1,
      normal_count: 1, extra_count: 0, normal_total_cents: 3000,
      extra_total_cents: 0, total_cents: 3000, status: "RECEIVED", lessons: [] };
    fake.docs.set(key("manual_students", "student-1"), { id: "student-1", name: "Ana", created_at: "2026-10-01" });
    fake.docs.set(key("manual_class_groups", "personal-1"), { id: "personal-1", name: "Autônomas", order: 0, active: true, created_at: "2026-10-01" });
    fake.docs.set(key("manual_classes", "own-1"), { id: "own-1", name: "Própria", source: "manual",
      first_lesson_date: "2026-10-13", active: true, schedule_slots: [],
      group_id: "personal-1",
      rate_history: [{ effective_from: "2026-10-13", hourly_rate_cents: 5000 }], created_at: "2026-10-01" });
    fake.docs.set(key("manual_lesson_content", "content-1"), { id: "content-1", title: "Aula", created_at: "2026-10-01" });
    fake.docs.set(key("manual_activities", "activity-1"), { id: "activity-1", status: "completed", created_at: "2026-10-01" });
    fake.docs.set(key("manual_courses", "course-1"), { id: "course-1", name: "Curso", modules: [], created_at: "2026-10-01" });
    fake.docs.set(key("manual_occurrences", "occurrence-1"), { id: "occurrence-1", class_id: "own-1", lesson_date: "2026-10-13", status: "held", created_at: "2026-10-01" });
    fake.docs.set(key("manual_attendance", "attendance-1"), { id: "attendance-1", occurrence_id: "occurrence-1", student_id: "student-1", status: "PRESENT", created_at: "2026-10-01" });
    fake.docs.set(key("manual_availability", "availability-1"), { id: "availability-1", week_day: 1, start_time: "18:00", end_time: "21:00", created_at: "2026-10-01" });
    fake.docs.set(key("kodland_class_settings", "group-1"), { id: "group-1", payment_day: 20, created_at: "2026-10-01" });
    fake.docs.set(key("kodland_financial_overrides", "override-1"), { id: "override-1", financial_status: "HOLIDAY", created_at: "2026-10-01" });
    fake.docs.set(key("teaching_settings", "finance"), { rate_history: [{ effective_from: "2026-10-13", hourly_rate_cents: 4000 }] });
    fake.docs.set(key("teaching_settings", "preferences"), { default_duration_minutes: 60, kodland_enabled: false });
    fake.browser = { ...emptyBrowser(), active: true, coreAt: "2026-10-01", updatedAt: "2026-10-01", collections: {
      kodland_payroll_periods: [{ id: "teacher-period", teacher_id: "teacher", period_start: "2026-10-01", entries: [], created_at: "2026-10-01" }],
      kodland_task_progress: [{ id: "progress-1", external_class_id: "k", external_student_id: "s", lesson_id: "l", task_id: "t", task_title: "Exercício", state: "missing" }],
    } };
    fake.docs.set(key("payments", "2026-11-15"), { payment_date: "2026-11-15", status: "RECEIVED",
      payment_snapshot: closed, created_at: "2026-10-01" });
    fake.docs.set(key("task_cards", "task-backup"), createTaskCard({ id: "task-backup", title: "Tarefa no backup" }));
    fake.docs.set(key("task_settings", "lists"), { lists: defaultTaskLists().filter((list) => list.id !== "waiting") });
    const notificationSettings = { ...defaultNotificationSettings("2026-10-01"), enabled: true };
    const notification = evaluateStudentNotifications([{ source: "manual", class_id: "c", class_name: "Turma", student_id: "s", student_name: "Ana", occurrence_id: "l", lesson_label: "M1L1", lesson_date: "2026-10-13", ended_at: "2026-10-13T20:00:00Z", active: true, cancelled: false, attendance: "absent", guardian_name: "", guardian_phone: "55" }], [], notificationSettings, new Date("2026-10-15T12:00:00Z"))[0];
    const notificationCase = reconcileNotificationCases([], [notification], "2026-10-15T12:00:00Z")[0];
    fake.docs.set(key("notification_settings", "default"), notificationSettings);
    fake.docs.set(key("notification_cases", notification.id), notificationCase);
    const exported = await dataApi.export();
    expect(exported).toMatchObject({ schema_version: "4.0", kodland_payroll_periods: [{ teacher_id: "teacher" }], manual_students: [{ name: "Ana" }],
      manual_class_groups: [{ name: "Autônomas" }], manual_classes: [{ name: "Própria", group_id: "personal-1" }], teaching_settings: { id: "finance" },
      payment_confirmations: [{ payment_snapshot: closed }] });
    fake.docs.clear(); fake.browser = null;
  fake.reads.length = 0;
    const preview = await dataApi.previewImport(exported);
    expect(preview.task_card_count).toBe(1);
    expect(exported.task_settings).toHaveLength(1);
    expect(preview).toMatchObject({ manual_student_count: 1, manual_class_group_count: 1, manual_class_count: 1,
      manual_lesson_count: 1, manual_activity_count: 1, manual_course_count: 1,
      manual_occurrence_count: 1, manual_attendance_count: 1, manual_availability_count: 1 });
    await dataApi.import(exported);
    expect(fake.docs.get(key("task_cards", "task-backup"))?.title).toBe("Tarefa no backup");
    expect(fake.docs.get(key("task_settings", "lists"))?.lists).toHaveLength(3);
    expect(fake.docs.get(key("notification_settings", "default"))).toEqual(notificationSettings);
    expect(fake.docs.get(key("notification_cases", notification.id))).toMatchObject(notificationCase);
    const restored = fake.browser as BrowserState | null;
    expect(restored?.collections.kodland_task_progress?.[0]).toMatchObject({ id: "progress-1", state: "missing" });
    expect(restored?.collections.kodland_payroll_periods?.[0]).toMatchObject({ id: "teacher-period", teacher_id: "teacher" });
    expect(restored?.active).toBe(true);
    expect([...fake.docs.keys()].some(path => path.includes("/kodland_task_progress/") || path.includes("/kodland_payroll_periods/"))).toBe(false);
    expect(fake.docs.get(key("manual_classes", "own-1"))?.rate_history).toEqual([
      { effective_from: "2026-10-13", hourly_rate_cents: 5000 },
    ]);
    expect(fake.docs.get(key("payments", "2026-11-15"))?.payment_snapshot).toEqual(closed);
    expect(fake.docs.get(key("teaching_settings", "finance"))?.rate_history).toEqual([
      { effective_from: "2026-10-13", hourly_rate_cents: 4000 },
    ]);
    expect(fake.docs.get(key("teaching_settings", "preferences"))?.kodland_enabled).toBe(false);
  });

  it("mantém turmas legadas sem grupo e protege a exclusão de grupos com turmas", async () => {
    fake.docs.set(key("manual_classes", "legacy-own"), { id: "legacy-own", name: "Legada", source: "manual", created_at: "2026-10-01" });
    expect((await manualTeachingApi.classes())[0].group_id).toBeUndefined();

    const first = await manualTeachingApi.saveGroup({ name: "Depois", order: 4 });
    const renamed = await manualTeachingApi.saveGroup({ id: first.id, name: "Autônomas", order: 0, active: false });
    expect(renamed).toMatchObject({ name: "Autônomas", order: 0, active: false });
    const second = await manualTeachingApi.saveGroup({ name: "Ativas", order: 1 });
    expect((await manualTeachingApi.groups()).map((item) => item.id)).toEqual([renamed.id, second.id]);

    await manualTeachingApi.saveClass({ name: "Vinculada", group_id: second.id, first_lesson_date: "2026-10-13", schedule_slots: [{ id: "seg", week_day: 0, start_time: "19:00", duration_minutes: 60 }], student_ids: [], hourly_rate_cents: 5000, payment_day: 15 });
    await expect(manualTeachingApi.deleteGroup(second.id)).rejects.toMatchObject({ status: 409 });
    await expect(manualTeachingApi.saveClass({ name: "Sem grupo", first_lesson_date: "2026-10-13", schedule_slots: [{ id: "seg", week_day: 0, start_time: "19:00", duration_minutes: 60 }], student_ids: [], hourly_rate_cents: 5000, payment_day: 15 })).rejects.toMatchObject({ status: 400 });
    const empty = await manualTeachingApi.saveGroup({ name: "Vazio" });
    await manualTeachingApi.deleteGroup(empty.id);
    expect((await manualTeachingApi.groups()).some((item) => item.id === empty.id)).toBe(false);
  });

  it("congela recibo legado no primeiro acesso, mantém valor após tarifa e tolera falha parcial", async () => {
    fake.docs.set(key("lessons", "lesson-1"), lesson("lesson-1"));
    fake.docs.set(key("payments", "2026-11-15"), { payment_date: "2026-11-15",
      status: "RECEIVED", received_at: "2026-11-15T00:00:00Z", created_at: "2026-10-01" });
    fake.failMigration = true;
    expect((await dashboardApi.get()).payments.find((item) => item.payment_date === "2026-11-15")?.total_cents).toBe(3000);
    expect(fake.docs.get(key("payments", "2026-11-15"))?.payment_snapshot).toBeUndefined();
    fake.failMigration = false;
  fake.failBatch = false;
    await dashboardApi.get();
    expect((fake.docs.get(key("payments", "2026-11-15"))?.payment_snapshot as { total_cents: number }).total_cents).toBe(3000);
    fake.docs.set(key("lessons", "lesson-1"), { ...lesson("lesson-1"), hourly_rate_cents: 9000 });
    expect((await dashboardApi.get()).payments.find((item) => item.payment_date === "2026-11-15")?.total_cents).toBe(3000);
  });

  it("resumo financeiro usa dados Kodland do navegador e preserva lançamentos remotos", async () => {
    fake.docs.set(key("lessons", "lesson-1"), lesson("lesson-1"));
    const cached = vi.spyOn(browserCache, "readKodlandBrowserRows").mockImplementation(async (_uid, name) =>
      ["kodland_groups", "kodland_lessons", "kodland_extra_lessons"].includes(name) ? [] : null,
    );
    try {
      const result = await dashboardApi.get();
      expect(result.payments.find(item => item.payment_date === "2026-11-15")?.total_cents).toBe(3000);
      for (const name of ["kodland_groups", "kodland_lessons", "kodland_extra_lessons"]) expect(cached).toHaveBeenCalledWith("test-user", name);
    } finally { cached.mockRestore(); }
  });

  it("não duplica a aula materializada quando uma turma legada recebe recorrência", async () => {
    fake.docs.set(key("classes", "class-1"), {
      id: "class-1", name: "Particular", source: "manual", active: true,
      first_lesson_date: "2026-10-13", hourly_rate_cents: 3000,
      schedule_slots: [{ id: "tuesday", week_day: 1, start_time: "19:00",
        duration_minutes: 60, effective_from: "2026-10-13" }],
      created_at: "2026-10-01",
    });
    fake.docs.set(key("lessons", "old-lesson"), lesson("old-lesson"));
    const result = await dashboardApi.get();
    const sameDay = result.payments.flatMap((payment) => payment.lessons)
      .filter((item) => item.class_id === "class-1" && item.lesson_date === "2026-10-13");
    expect(sameDay).toHaveLength(1);
    expect(sameDay[0].id).toBe("old-lesson");
  });
});


describe("ephemeral classroom state in portable backups", () => {
  it("strips call sessions, preserves final extra checks, and clears pre-existing sessions on restore", async () => {
    const id = "kodland-extra-session", checked = "2026-10-28T12:00:00Z";
    fake.browser = { ...emptyBrowser(), active: true, coreAt: checked, updatedAt: checked, collections: { kodland_extra_lessons: [{ id, external_student_id: "7", student_name: "Student", external_class_id: "g1", external_class_name: "Group", lesson_date: "2026-10-27", start_time: "18:00", end_time: "19:00", completed: false, status: "PENDING", final_checked_at: checked, recording_url: "https://recording.example.test/1", call_url: "https://learn.kodland.org/pt/class-room?sessionId=private-session", call_occurrence_key: "occurrence", call_checked_at: checked, call_expires_at: checked, created_at: checked }] } };
    fake.docs.set(key("sync_status", "auto_lock"), { token: "private-lease", expires_at: 1234 });
    const exported = await dataApi.export();
    const extra = (exported.kodland_extra_lessons as Record<string, unknown>[])[0];
    expect(extra.final_checked_at).toBe(checked); expect(extra.recording_url).toBe("https://recording.example.test/1");
    for (const field of ["call_url", "call_occurrence_key", "call_checked_at", "call_expires_at"]) expect(extra).not.toHaveProperty(field);
    expect(exported).not.toHaveProperty("sync_status"); expect(JSON.stringify(exported)).not.toContain("private-lease");
    await dataApi.import({ ...exported, exported_at: "session-import", kodland_extra_lessons: [{ ...extra, call_url: "https://learn.kodland.org/class-room?sessionId=untrusted-restored", call_occurrence_key: "stale" }] });
    const restored = fake.browser!.collections.kodland_extra_lessons[0];
    expect(restored.call_url).toBe(""); expect(restored.call_occurrence_key).toBe("");
    expect(restored.final_checked_at).toBe(checked); expect(restored.recording_url).toBe("https://recording.example.test/1");
    await dataApi.reset("password"); expect(fake.docs.has(key("sync_status", "auto_lock"))).toBe(false);
    expect(fake.browser?.collections.kodland_extra_lessons).toBeUndefined();
  });
});


describe("remote synchronization lock and backup queue remain distinct", () => {
  it("uses the remote sync lock without creating legacy scheduler leases, and queues backup restore", async () => {
    const fetch = vi.fn<(url: unknown, options?: RequestInit) => Promise<Response>>().mockResolvedValue(Response.json({ groups: [], students: [], reviews: [], lessons: [], extra_lessons: [], availability: [] }));
    vi.stubGlobal("fetch", fetch);
    await kodlandApi.sync("teacher", "secret", "schedule");
    expect(fake.queued).toEqual([]);
    expect(fetch.mock.calls[0][1]).toMatchObject({ signal: expect.any(AbortSignal) });
    await dataApi.import({ schema_version: "4.0", exported_at: "queued-restore" });
    expect(fake.queued).toEqual(["backup-import"]);
  });
});

describe("persistência e atualização dos alertas Kodland", () => {
  const install = (groups: Array<{ external_id: string; archived: boolean }> = []) => {
    fake.browser = { ...emptyBrowser(), active: true, coreAt: "2026-10-01", updatedAt: "2026-10-01", collections: {
      kodland_groups: [{ id: "g", external_id: "g", title: "Turma", archived: false, local_class_id: "own-link" }],
      kodland_students: [{ id: "s", external_id: "s", external_class_id: "g", name: "Ana", phone: "5511999990000" }],
      kodland_lessons: [{ id: "l", external_class_id: "g", source_lesson_id: "l", title: "M1L1", classroom_tasks: [{ title: "Projeto", url: "https://example.test/task/1" }], materials_status: "ready" }],
    } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ groups: groups.length ? groups.map(group => ({ ...group, title: "Turma" })) : [{ external_id: "g", title: "Turma", archived: false }], students: [], reviews: [], lessons: [], extra_lessons: [], availability: [], review_group_ids: ["g"], attendance_group_ids: ["g"], attendance: [{ id: "a", external_class_id: "g", external_student_id: "s", status: "ABSENT" }], task_progress: [{ id: "p", external_class_id: "g", external_student_id: "s", lesson_id: "l", task_id: "t", task_title: "Projeto", state: "missing" }] })));
  };
  it("sinaliza notificações somente após persistir presença/progresso na cópia local", async () => {
    install();
    const event = vi.fn((dispatched: Event) => {
      expect(["nexusclass:notifications-changed", "nexusclass:sync-data-changed", "nexusclass:kodland-synced"]).toContain(dispatched.type);
      expect(fake.browser?.collections.kodland_attendance?.[0]).toMatchObject({ status: "ABSENT" });
      expect(fake.browser?.collections.kodland_task_progress?.[0]).toMatchObject({ state: "missing" });
      return true;
    });
    vi.stubGlobal("window", { dispatchEvent: event, localStorage: { setItem() {}, getItem: () => null, removeItem() {} } });
    await kodlandApi.sync("fixture", "fixture", "corrections", { correctionGroupIds: ["g"], refreshSchedule: false });
    expect(event.mock.calls.map(([event]) => event.type)).toContain("nexusclass:notifications-changed");
    expect(fake.browser?.collections.kodland_students[0].phone).toBe("5511999990000");
    expect(fake.browser?.collections.kodland_lessons[0].materials_status).toBe("ready");
    expect((await kodlandApi.followupState()).updatedAt.g).toBeTruthy();
    expect([...fake.docs.keys()].some(path => path.includes("/kodland_") || path.includes("/sync_status/"))).toBe(false);
  });
  it("desativa uma turma arquivada na Kodland sem substituir telefone e materiais", async () => {
    install([{ external_id: "g", archived: true }]);
    await kodlandApi.sync("fixture", "fixture", "corrections", { refreshSchedule: false });
    expect(fake.browser?.collections.kodland_groups[0]).toMatchObject({ archived: true, local_class_id: "own-link" });
    expect(fake.browser?.collections.kodland_students[0].phone).toBe("5511999990000");
  });
  it("falha de gravação local não notifica nem descarta a cópia anterior", async () => {
    install(); const before = JSON.stringify(fake.browser); fake.browserFail = true;
    const event = vi.fn(); vi.stubGlobal("window", { dispatchEvent: event, localStorage: { setItem() {}, getItem: () => null, removeItem() {} } });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(kodlandApi.sync("fixture", "fixture", "corrections", { refreshSchedule: false })).rejects.toThrow("cópia no navegador");
      expect(event).not.toHaveBeenCalled();
      expect(JSON.stringify(fake.browser)).toBe(before);
    } finally { errorLog.mockRestore(); }
  });
});

it("reuses dashboard inputs for every manual class and only persists changed occurrences",async()=>{
 for(const id of ["one","two"]) fake.docs.set(key("manual_classes",id), {
  id,name:id,source:"manual",active:true,first_lesson_date:"2026-10-13",end_date:"2026-11-24",hourly_rate_cents:3000,payment_day:15,student_ids:[],created_at:"2026-10-01",updated_at:"2026-10-01",
  schedule_slots:[{id:"tuesday",week_day:1,start_time:"19:00",duration_minutes:60,effective_from:"2026-10-13"}],
 });
 const first=await dashboardApi.get();
 for(const name of ["manual_classes","manual_occurrences","manual_courses"]) expect(fake.reads.filter(path=>path===`users/test-user/${name}`)).toHaveLength(1);
 expect(fake.reads.filter(path=>path==="users/test-user/teaching_settings/finance")).toHaveLength(1);
 const saved=[...fake.docs].filter(([path])=>path.includes("/manual_occurrences/"));expect(saved.length).toBeGreaterThan(0);
 const writes=fake.batchSizes.reduce((a,b)=>a+b,0); const second=await dashboardApi.get();
 expect(second.payments).toEqual(first.payments);expect(fake.batchSizes.reduce((a,b)=>a+b,0)).toBe(writes);
 expect([...fake.docs].filter(([path])=>path.includes("/manual_occurrences/"))).toEqual(saved);
});
