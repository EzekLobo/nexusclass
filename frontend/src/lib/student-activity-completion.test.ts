import { describe, expect, it } from "vitest";
import type { KodlandAttendance, KodlandLesson, KodlandReview, KodlandStudent } from "@/lib/api";
import type { KodlandTaskProgress } from "@/lib/kodland-task-progress";
import type { ManualOccurrence } from "@/lib/manual-operations";
import type { ManualActivity } from "@/lib/manual-pedagogy";
import type { ManualStudent } from "@/lib/manual-teaching";
import {
  activityCompletionDetail,
  classActivityCompletionLabel,
  studentActivityCompletion,
  studentActivityCompletionLabel,
  sumActivityCompletion,
} from "./student-activity-completion";

const stamp = "2026-12-01T12:00:00.000Z";
const student = (id: string, status = "active"): KodlandStudent => ({
  id: `s-${id}`, external_id: id, name: id, phone: "", status, progress_summary: "",
  external_class_id: "g1", external_class_name: "Turma", hidden: false, created_at: stamp,
});
const progress = (studentId: string, task: string, state: KodlandTaskProgress["state"], lesson = "l1"): KodlandTaskProgress => ({
  id: `${studentId}-${lesson}-${task}`, external_class_id: "g1", external_student_id: studentId, lesson_id: lesson, task_id: task, task_title: task, state,
});
const review = (studentId: string, task: string, lesson = "l1"): KodlandReview => ({
  id: `r-${studentId}-${task}`, external_class_id: "g1", external_class_name: "Turma", external_student_id: studentId, student_name: studentId,
  lesson_id: lesson, lesson_number: 0, lesson_title: "Aula", module_number: "M1", task_id: task, task_number: 1, task_title: task,
  status_key: "TASK_SUBMITTED", status_label: "Enviada", correction_url: "", created_at: stamp,
});
const lesson = (id: string, date: string, source?: string): KodlandLesson => ({
  id, source_lesson_id: source, external_class_id: "g1", external_class_name: "Turma", lesson_number: 1, title: id, theme: "",
  lesson_date: date, start_time: "19:00", end_time: "20:00", status: "done", lesson_passed: true, external_url: "",
  slides_url: "", guide_url: "", homework_url: "", homework_title: "", classroom_tasks: [],
});
const attendance = (studentId: string, date: string, status: KodlandAttendance["status"] = "PRESENT"): KodlandAttendance => ({
  id: `a-${studentId}-${date}`, external_class_id: "g1", external_class_name: "Turma", external_student_id: studentId, student_name: studentId,
  lesson_id: `x-${date}`, lesson_title: "Aula", lesson_date: date, start_time: "19:00", status,
});
const manualStudent = (id: string, active = true): ManualStudent => ({ id, name: id, email: "", phone: "", active, created_at: stamp, updated_at: stamp });
const activity = (id: string, overrides: Partial<ManualActivity> = {}): ManualActivity => ({
  id, class_id: "m1", student_id: "ms1", occurrence_id: "o-held", title: id, description: "", submission_text: "", submission_url: "",
  feedback: "", status: "assigned", created_at: stamp, updated_at: stamp, ...overrides,
});
const occurrence = (id: string, status: ManualOccurrence["status"], lessonDate: string) => ({ id, status, lesson_date: lessonDate } as ManualOccurrence);

const base = { reviews: [], lessons: [], students: [], manualActivities: [], manualStudents: [], taskProgress: [] };
const kodland = (input: Partial<Parameters<typeof studentActivityCompletion>[0]>, studentId = "ana") =>
  studentActivityCompletion({ ...base, ...input }).get("kodland:g1")?.get(studentId);

describe("studentActivityCompletion — Kodland", () => {
  it("dá 100% a quem entregou tudo, deixando sem avaliação e sem informação fora do percentual", () => {
    const result = kodland({ students: [student("ana")], taskProgress: [
      progress("ana", "a", "submitted"), progress("ana", "b", "corrected"), progress("ana", "c", "delivered"),
      progress("ana", "d", "not_graded"), progress("ana", "e", "unknown"),
    ] });
    expect(result).toEqual({ done: 3, pending: 0, unknown: 1, excluded: 1, percent: 100 });
  });

  it("conta TASK_NOT_SUBMITTED como pendente", () => {
    expect(kodland({ students: [student("ana")], taskProgress: [progress("ana", "a", "submitted"), progress("ana", "b", "missing")] }))
      .toEqual({ done: 1, pending: 1, unknown: 0, excluded: 0, percent: 50 });
  });

  it("nunca arredonda para 100% com pendência", () => {
    const items = Array.from({ length: 200 }, (_, index) => progress("ana", `t${index}`, index ? "submitted" : "missing"));
    expect(kodland({ students: [student("ana")], taskProgress: items })?.percent).toBe(99);
  });

  it("mantém a entrega confirmada entre registros repetidos, em qualquer ordem, com alias de aula", () => {
    const lessons = [lesson("l1", "2026-11-01", "catalog-1")];
    for (const order of [["missing", "submitted"], ["submitted", "missing"]] as const) {
      const result = kodland({ students: [student("ana")], lessons, taskProgress: [progress("ana", "a", order[0], "l1"), progress("ana", "a", order[1], "catalog-1")] });
      expect(result).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 0, percent: 100 });
    }
  });

  it("usa a fila de correção como entrega só quando não há progresso da tarefa", () => {
    const students = [student("ana")];
    expect(kodland({ students, reviews: [review("ana", "a")] })).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 0, percent: 100 });
    expect(kodland({ students, reviews: [review("ana", "a")], taskProgress: [progress("ana", "a", "missing")] }))
      .toEqual({ done: 0, pending: 1, unknown: 0, excluded: 0, percent: 0 });
  });

  it("ignora alunos inativos ou fora da lista, mas conta tudo quando a lista ainda não foi carregada", () => {
    const taskProgress = [progress("ana", "a", "missing"), progress("saiu", "a", "missing"), progress("inativo", "a", "missing")];
    const withRoster = studentActivityCompletion({ ...base, students: [student("ana"), student("inativo", "inactive")], taskProgress }).get("kodland:g1");
    expect([...withRoster!.keys()]).toEqual(["ana"]);
    const withoutRoster = studentActivityCompletion({ ...base, taskProgress }).get("kodland:g1");
    expect([...withoutRoster!.keys()]).toEqual(["ana", "saiu", "inativo"]);
  });

  it("separa alunos e soma a turma", () => {
    const result = studentActivityCompletion({ ...base, students: [student("ana"), student("bia")], taskProgress: [
      progress("ana", "a", "submitted"), progress("bia", "a", "missing"), progress("bia", "b", "unknown"),
    ] }).get("kodland:g1")!;
    expect(result.get("ana")?.percent).toBe(100);
    expect(result.get("bia")).toEqual({ done: 0, pending: 1, unknown: 1, excluded: 0, percent: 0 });
    expect(sumActivityCompletion(result.values())).toEqual({ done: 1, pending: 1, unknown: 1, excluded: 0, percent: 50 });
  });

  it("tira as aulas anteriores à primeira presença do aluno que entrou depois", () => {
    const lessons = [lesson("l1", "2026-10-01", "c1"), lesson("l2", "2026-10-08", "c2"), lesson("l3", "2026-10-15", "c3")]
      .map((item, index) => ({ ...item, course_index: index + 1 }));
    const taskProgress = [
      progress("novo", "a", "missing", "c1"), progress("novo", "b", "missing", "c2"), progress("novo", "c", "submitted", "c3"),
      progress("antigo", "a", "submitted", "c1"), progress("antigo", "b", "missing", "c2"), progress("antigo", "c", "submitted", "c3"),
    ];
    // Attendance without date still locates the entry by course position.
    const attendanceRows = [{ ...attendance("novo", ""), lesson_id: "c3" }, { ...attendance("novo", "2026-09-01", "UNKNOWN"), lesson_id: "c1" }, { ...attendance("antigo", "2026-10-01", "ABSENT"), lesson_id: "c1" }];
    const input = { students: [student("novo"), student("antigo")], lessons, taskProgress, attendance: attendanceRows };
    expect(kodland(input, "novo")).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 2, percent: 100 });
    expect(kodland(input, "antigo")).toEqual({ done: 2, pending: 1, unknown: 0, excluded: 0, percent: 66 });
    expect(kodland({ ...input, enrollmentFromAttendance: false }, "novo")).toEqual({ done: 1, pending: 2, unknown: 0, excluded: 0, percent: 33 });
  });

  it("usa a data quando a aula não tem posição no curso e mantém tudo para quem não tem presença", () => {
    const input = {
      students: [student("ana"), student("bia")],
      lessons: [lesson("l1", "2026-10-01"), lesson("l2", "2026-11-01")],
      attendance: [attendance("ana", "2026-11-01")],
      taskProgress: [progress("ana", "a", "missing", "l1"), progress("ana", "b", "submitted", "l2"), progress("bia", "a", "missing", "l1"), progress("bia", "b", "submitted", "l2")],
    };
    expect(kodland(input, "ana")).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 1, percent: 100 });
    expect(kodland(input, "bia")).toEqual({ done: 1, pending: 1, unknown: 0, excluded: 0, percent: 50 });
  });

  it("devolve percentual nulo sem atividades liberadas", () => {
    expect(kodland({ students: [student("ana")], taskProgress: [progress("ana", "a", "unknown")] })?.percent).toBeNull();
    expect(sumActivityCompletion([])).toEqual({ done: 0, pending: 0, unknown: 0, excluded: 0, percent: null });
  });
});

describe("studentActivityCompletion — turmas próprias", () => {
  const manual = (manualActivities: ManualActivity[], manualOccurrences: ManualOccurrence[] = []) =>
    studentActivityCompletion({ ...base, manualActivities, manualOccurrences, manualStudents: [manualStudent("ms1"), manualStudent("off", false)], now: Date.parse("2026-12-11T12:00:00Z") }).get("manual:m1")?.get("ms1");

  it("tira dispensadas, opcionais e aulas não realizadas; conta entregas e pendências liberadas", () => {
    const occurrences = [
      occurrence("o-held", "held", "2026-12-01"), occurrence("o-past", "planned", "2026-12-04"),
      occurrence("o-future", "planned", "2026-12-20"), occurrence("o-cancelled", "cancelled", "2026-12-02"),
    ];
    const result = manual([
      activity("entregue", { status: "submitted", submission_text: "ok" }),
      activity("corrigida", { status: "corrected" }),
      activity("aguardando", { status: "pending", submission_url: "https://example.test" }),
      activity("falta", { status: "assigned" }),
      activity("passada", { occurrence_id: "o-past" }),
      activity("sem-ocorrencia", { occurrence_id: "legado" }),
      activity("dispensada", { exempt: true }),
      activity("opcional", { required: false }),
      activity("futura", { occurrence_id: "o-future" }),
      activity("cancelada", { occurrence_id: "o-cancelled" }),
      activity("adiantada", { occurrence_id: "o-future", status: "completed" }),
      activity("inativo", { student_id: "off" }),
    ], occurrences);
    expect(result).toEqual({ done: 3, pending: 3, unknown: 0, excluded: 5, percent: 50 });
  });
});

describe("rótulos", () => {
  it("descrevem aluno e turma", () => {
    const full = { done: 12, pending: 0, unknown: 0, excluded: 1, percent: 100 };
    const partial = { done: 9, pending: 3, unknown: 2, excluded: 0, percent: 75 };
    expect(studentActivityCompletionLabel(full)).toBe("12/12 · 100%");
    expect(studentActivityCompletionLabel(partial)).toBe("9/12 · 3 pendentes");
    expect(studentActivityCompletionLabel({ ...partial, done: 0, pending: 1, percent: 0 })).toBe("0/1 · 1 pendente");
    expect(studentActivityCompletionLabel({ done: 0, pending: 0, unknown: 0, excluded: 0, percent: null })).toBe("Sem atividades liberadas");
    expect(studentActivityCompletionLabel({ done: 0, pending: 0, unknown: 2, excluded: 0, percent: null })).toBe("Atividades sem informação");
    expect(classActivityCompletionLabel(partial)).toBe("9/12 atividades feitas · 75% · 2 sem informação");
    expect(classActivityCompletionLabel(undefined)).toBe("Atividades sem informação");
    expect(activityCompletionDetail(partial)).toBe("9 feitas de 12 liberadas · 75% · 3 pendentes · 2 sem informação");
    expect(activityCompletionDetail(full)).toContain("1 fora da conta");
  });
});
