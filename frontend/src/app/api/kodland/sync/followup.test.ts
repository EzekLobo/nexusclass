import { afterEach, describe, expect, it, vi } from "vitest";
import { resetKodlandTokenCache } from "@/lib/kodland-session-cache";
import { NextRequest } from "next/server";
import { POST } from "./route";
const token = `header.${Buffer.from(JSON.stringify({ user_id: 22 })).toString("base64url")}.signature`;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); resetKodlandTokenCache(); });
function mockProvider({ attendanceFails = false, rankingFails = false, invalidGroups = false, repeatGroups = false, score = 150, taskStatus = "TASK_NOT_SUBMITTED", timeline = [{ lesson_id: "l", lesson_passed: true }] } = {}) {
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "test");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  const calls: string[] = [];
  const fetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input); calls.push(url);
    if (url.includes("identitytoolkit")) return Response.json({ users: [{ localId: "teacher" }] });
    if (url.includes("/login")) return Response.json({ access_token: token });
    if (url.includes("get_teachers_groups")) return Response.json(invalidGroups ? { error: "unavailable" } : { results: [{ id: "g", title: "Python", course: { id: "course" }, archived: false }], next: repeatGroups ? "next" : null });
    if (url.includes("/lessons/")) return Response.json(url.includes("page=2") ? [] : timeline);
    if (url.includes("get_group_progress")) return Response.json({ lesson_tasks: [{ id: "t", title: "Projeto" }], students_progress: [{ student_id: "s", student_name: "Ana", tasks_data: [{ task_id: "t", task_status_key: taskStatus }] }] });
    if (url.includes("get_students_main_data")) return attendanceFails || rankingFails ? Response.json({}, { status: 503 }) : Response.json([{ main_info: { student_id: "s", full_name: "Ana" }, progress_info: [{ module_number: 3, module_current_grade: score, module_max_grade: 200 }], student_id: "s", student_name: "Ana", lesson_id: "l", lesson_date: "2026-10-31", status: "ABSENT" }]);
    if (url.includes("attendance")) return attendanceFails ? Response.json({}, { status: 404 }) : Response.json([{ student_id: "s", student_name: "Ana", lesson_id: "l", lesson_date: "2026-10-31", status: "ABSENT" }]);
    throw new Error(`Unexpected endpoint: ${url}`);
  });
  vi.stubGlobal("fetch", fetch); return calls;
}
const request = (extra: Record<string, unknown> = {}) => new NextRequest("https://example.test/api/kodland/sync", { method: "POST", headers: { authorization: "Bearer token", "content-type": "application/json" }, body: JSON.stringify({ username: "fixture", password: "fixture", mode: "corrections", refresh_schedule: false, correction_group_ids: ["g"], ...extra }) });
describe("consulta automática de acompanhamento", () => {
  it("refreshes official points after confirming the corrected activity", async () => {
    mockProvider({ taskStatus: "TASK_SUBMITTED", score: 100 });
    const before = await (await POST(request({ followup_scope: "activities" }))).json();
    expect(before.ranking).toMatchObject([{ id: "kodland-student-s", progress_summary: "100/200" }]);
    const calls = mockProvider({ taskStatus: "TASK_CHECKED", score: 150 });
    const response = await POST(request({ followup_scope: "activities" }));
    expect(response.status).toBe(200);
    const after = await response.json();
    expect(after.task_progress).toMatchObject([{ state: "corrected" }]);
    expect(after.ranking).toMatchObject([{ id: "kodland-student-s", progress_summary: "150/200", module_progress: "3:150/200" }]);
    expect(calls.findIndex(url => url.includes("get_students_main_data"))).toBeGreaterThan(calls.findIndex(url => url.includes("get_group_progress")));
  });

  it("reports a score failure instead of silently leaving points stale", async () => {
    mockProvider({ rankingFails: true, taskStatus: "TASK_CHECKED" });
    const response = await POST(request({ followup_scope: "activities" }));
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(await response.json()).not.toHaveProperty("task_progress");
  });
  it("traz progresso não entregue e falta sem consultar perfis, cursos ou materiais", async () => {
    const calls = mockProvider(); const response = await POST(request());
    expect(response.status).toBe(200);
    const data = await response.json(); expect(data.task_progress).toMatchObject([{ external_student_id: "s", state: "missing", task_title: "Projeto" }]);
    expect(data.attendance).toMatchObject([{ external_student_id: "s", status: "ABSENT" }]);
    expect(data.lessons).toEqual([]); expect(data.review_group_ids).toEqual(["g"]);
    expect(calls.some(url => /schedule_view|\/courses\/|\/profile|\/materials/.test(url))).toBe(false);
  });
  it("não transforma falha de todas as fontes de presença em ausência de registros", async () => {
    mockProvider({ attendanceFails: true }); const response = await POST(request());
    expect(response.status).toBeGreaterThanOrEqual(500); expect(await response.json()).not.toHaveProperty("attendance");
  });
});

it("consulta somente presença após a aula, sem progresso, cronograma ou materiais", async () => {
 const calls=mockProvider();const response=await POST(request({followup_scope:"attendance"}));
 expect(response.status).toBe(200);const data=await response.json();
 expect(data.attendance).toHaveLength(1);expect(data.review_group_ids).toEqual([]);expect(data).not.toHaveProperty("task_progress");
 expect(calls.some(url=>/get_group_progress|\/lessons\/|schedule_view|teacher_timetables/.test(url))).toBe(false);
});
it("atualiza atividades sem buscar presença", async () => {
 const calls=mockProvider();const response=await POST(request({followup_scope:"activities"}));
 expect(response.status).toBe(200);const data=await response.json();expect(data.task_progress).toHaveLength(1);
 expect(data.attendance).toEqual([]);expect(data.attendance_group_ids).toEqual([]);
 // Ranking shares Kodland's student summary endpoint. It does not import or mark attendance.
 expect(calls.some(url=>/\/attendance(?:\/|$)|attendance_history|students_attendance/.test(url))).toBe(false);
});
it("atualiza link da aula sem baixar cronograma, alunos, grade ou financeiro", async () => {
 const calls=mockProvider();const response=await POST(request({mode:"classroom"}));
 expect(response.status).toBe(200);expect((await response.json()).groups).toHaveLength(1);
 expect(calls.some(url=>/get_students_main_data|get_group_progress|teacher_timetables|payroll|\/lessons\//.test(url))).toBe(false);
});

it("rejeita resposta inválida de turmas em vez de retornar lista vazia", async () => {
 mockProvider({ invalidGroups: true });
 const response = await POST(request({ mode: "classroom" }));
 expect(response.status).toBeGreaterThanOrEqual(500);
 expect(await response.json()).not.toHaveProperty("groups");
});

it.each([["TASK_NOT_SUBMITTED", "missing"], ["TASK_SUBMITTED", "submitted"], ["TASK_SUBMITTED_LATE", "submitted"], ["TASK_CHECKED", "corrected"], ["TASK_NOT_GRADED", "not_graded"]])("conserva o estado Kodland %s como %s", async (taskStatus, expected) => {
 mockProvider({ taskStatus }); const response = await POST(request({ followup_scope: "activities" }));
 expect(response.status).toBe(200); const data = await response.json(); expect(data.task_progress[0].state).toBe(expected);
 expect(data.task_progress[0].task_url).toBe("https://learn.kodland.org/pt/task/t/check/s");
});

it("only fetches recent/new lesson progress and reports removed lessons for safe pruning", async () => {
 const calls = mockProvider({ timeline: [{lesson_id:"old",lesson_passed:true},{lesson_id:"recent",lesson_passed:true},{lesson_id:"new",lesson_passed:true},{lesson_id:"removed",lesson_passed:false}] });
 const response=await POST(request({followup_scope:"activities",activity_windows:{g:{known:["old","recent","removed"],refresh:["recent"]}}}));
 expect(response.status).toBe(200); const payload=await response.json();
 expect(calls.filter(url=>url.includes("get_group_progress"))).toHaveLength(2);
 expect(calls.some(url=>url.includes("/lesson/old/"))).toBe(false);
 expect(payload.review_lesson_ids.g.sort()).toEqual(["new","recent","removed"]);
 expect(payload.task_progress.map((item:{lesson_id:string})=>item.lesson_id).sort()).toEqual(["new","recent"]);
});
it("keeps known history untouched when there is no requested/new lesson",async()=>{
 const calls=mockProvider();const response=await POST(request({followup_scope:"activities",activity_windows:{g:{known:["l"],refresh:[]}}}));
 expect(response.status).toBe(200);expect((await response.json()).review_lesson_ids).toEqual({g:[]});
 expect(calls.some(url=>url.includes("get_group_progress"))).toBe(false);
});
it("rejects invalid activity cache selectors",async()=>{
 mockProvider();expect((await POST(request({activity_windows:{g:{known:["../other"],refresh:[]}}}))).status).toBe(400);
});

it("interrompe paginação repetida sem publicar turmas incompletas", async () => {
 const calls=mockProvider({repeatGroups:true}); const response=await POST(request({mode:"classroom"}));
 expect(response.status).toBeGreaterThanOrEqual(500); expect(await response.json()).not.toHaveProperty("groups");
 expect(calls.filter(url=>url.includes("get_teachers_groups"))).toHaveLength(2);
});
