import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { KodlandGroup, KodlandLesson, KodlandReview, KodlandStudent } from "@/lib/api";
import type { ManualActivity } from "@/lib/manual-pedagogy";
import type { ManualClass, ManualStudent } from "@/lib/manual-teaching";
import { readFileSync } from "node:fs";
import { compactActivitiesModel, filterCompactActivitiesModel, CompactActivitiesGrid, AttendanceClassGrid, activityModules, refreshWhatsAppDraftContact, syncProgressLabel } from "./corrections-page";

const timestamp = "2026-10-21T12:00:00.000Z";

const group = (overrides: Partial<KodlandGroup> = {}): KodlandGroup => ({
  id: "group-1", external_id: "kodland-1", title: "Turma Kodland", course_name: "Python", student_count: 2,
  start_date: "2026-01-01", next_lesson_date: "2026-10-21", archived: false, local_class_id: null, created_at: timestamp,
  ...overrides,
});
const student = (overrides: Partial<KodlandStudent> = {}): KodlandStudent => ({
  id: "student-1", external_id: "external-student-1", name: "Ana", email: "ana@example.test", phone: "", status: "active",
  progress_summary: "", profile_url: "", external_class_id: "kodland-1", external_class_name: "Turma Kodland",
  local_note: "", guardian_name: "", guardian_relationship: "", guardian_phone: "", guardian_email: "", guardian_note: "",
  hidden: false, created_at: timestamp, ...overrides,
});
const review = (overrides: Partial<KodlandReview> = {}): KodlandReview => ({
  id: "review-1", external_class_id: "kodland-1", external_class_name: "Turma Kodland", external_student_id: "external-student-1",
  student_name: "Ana", lesson_id: "lesson-2", lesson_number: 2, lesson_title: "Laços", module_number: "M1",
  task_id: "task-2", task_number: 2, task_title: "Desafio", status_key: "pending", status_label: "Pendente",
  correction_url: "https://example.test/correction", created_at: timestamp, ...overrides,
});
const lesson = (overrides: Partial<KodlandLesson> = {}): KodlandLesson => ({
  id: "lesson-1", external_class_id: "kodland-1", external_class_name: "Turma Kodland", module_number: "M7",
  lesson_number: 1, course_index: 27, title: "M7.L1 Introdução", theme: "", lesson_date: "2026-10-01",
  start_time: "19:00", end_time: "20:00", status: "planned", lesson_passed: true, external_url: "",
  slides_url: "", guide_url: "", homework_url: "", homework_title: "", classroom_tasks: [], ...overrides,
});
const manualStudent = (overrides: Partial<ManualStudent> = {}): ManualStudent => ({
  id: "manual-student-1", name: "Carla", email: "carla@example.test", phone: "", active: true,
  created_at: timestamp, updated_at: timestamp, ...overrides,
});
const manualClass = (overrides: Partial<ManualClass> = {}): ManualClass => ({
  id: "manual-class-1", source: "manual", name: "Turma particular", first_lesson_date: "2026-01-01", end_date: null,
  schedule_slots: [], rate_history: [], student_ids: ["manual-student-1"], active: true, created_at: timestamp, updated_at: timestamp,
  ...overrides,
});
const manualActivity = (overrides: Partial<ManualActivity> = {}): ManualActivity => ({
  id: "activity-1", class_id: "manual-class-1", student_id: "manual-student-1", occurrence_id: "manual-class-1:5",
  title: "Projeto", description: "", submission_text: "Entrega", submission_url: "", feedback: "", status: "pending",
  created_at: timestamp, updated_at: timestamp, ...overrides,
});

describe("indicador de atividades feitas por turma", () => {
  const input = () => ({
    groups: [group()], students: [student()], lessons: [lesson({ source_lesson_id: "catalog-1" })],
    reviews: [review({ lesson_id: "lesson-1", lesson_number: 27, task_id: "task-0" })],
    manualActivities: [], manualClasses: [], manualStudents: [],
    taskProgress: (["submitted", "corrected", "delivered", "missing", "not_graded", "unknown"] as const).map((state, index) => ({
      id: `progress-${index}`, external_class_id: "kodland-1", external_student_id: "external-student-1",
      lesson_id: "catalog-1", task_id: `task-${index}`, task_title: `Atividade ${index}`, state,
    })),
  });

  it("conta estados feitos, deduplica progresso e review com aliases de aula e ignora alunos inativos", () => {
    const data = input();
    const model = compactActivitiesModel({ ...data,
      students: [...data.students, student({ external_id: "inactive", status: "inactive" })],
      taskProgress: [...data.taskProgress, { ...data.taskProgress[0], id: "duplicate", lesson_id: "lesson-1" }, { ...data.taskProgress[0], id: "inactive", external_student_id: "inactive" }],
      reviews: [...data.reviews, review({ external_student_id: "inactive" })],
    });
    const ana = model[0].rows.find(row => row.key === "external-student-1");
    expect(ana?.activityCompletion).toEqual({ done: 3, pending: 1, unknown: 1, excluded: 1, percent: 75 });
    expect(model[0].rows.find(row => row.key === "inactive")).toBeUndefined();
    expect(model[0].activityCompletion).toEqual({ done: 3, pending: 1, unknown: 1, excluded: 1, percent: 75 });
  });

  it.each([false, true])("mantém totais com filtros de pendências e modo completo=%s", complete => {
    const data = input();
    const baseline = compactActivitiesModel(data)[0].activityCompletion;
    for (const pendingOnly of [false, true]) {
      const model = compactActivitiesModel({ ...data, complete, pendingOnly });
      expect(model[0].activityCompletion).toEqual(baseline);
      expect(filterCompactActivitiesModel(model, "Ana")[0].activityCompletion).toEqual(baseline);
      expect(filterCompactActivitiesModel(model, "Desafio")[0].activityCompletion).toEqual(baseline);
      const onlyOneModule = [{ ...model[0], columns: model[0].columns.slice(0, 1) }];
      const markup = renderToStaticMarkup(<CompactActivitiesGrid model={onlyOneModule} displayMode={complete ? "complete" : "pending"} onCorrectManual={() => undefined} />);
      expect(markup).toContain("3/4 atividades feitas · 75% · 1 sem informação");
    }
  });

  it("distingue ausência, estado desconhecido e zero confirmado", () => {
    const data = input();
    const empty = compactActivitiesModel({ ...data, reviews: [], taskProgress: [] });
    expect(empty[0].activityCompletion).toEqual({ done: 0, pending: 0, unknown: 0, excluded: 0, percent: null });
    const emptyMarkup = renderToStaticMarkup(<CompactActivitiesGrid model={empty} onCorrectManual={() => undefined} />);
    expect(emptyMarkup).toContain("Atividades sem informação");
    expect(emptyMarkup).not.toContain("0/0 atividades");
    const unknown = compactActivitiesModel({ ...data, reviews: [], taskProgress: [data.taskProgress[5]] });
    expect(unknown[0].activityCompletion).toEqual({ done: 0, pending: 0, unknown: 1, excluded: 0, percent: null });
    expect(renderToStaticMarkup(<CompactActivitiesGrid model={unknown} onCorrectManual={() => undefined} />)).toContain("Percentual sem informação · 1 sem informação");
    expect(compactActivitiesModel({ ...data, reviews: [], taskProgress: [data.taskProgress[3]] })[0].activityCompletion).toEqual({ done: 0, pending: 1, unknown: 0, excluded: 0, percent: 0 });
  });

  it("conta tarefas de alunos distintos separadamente", () => {
    const data = input();
    const model = compactActivitiesModel({ ...data, reviews: [],
      students: [...data.students, student({ external_id: "other" })],
      taskProgress: [data.taskProgress[0], { ...data.taskProgress[0], id: "other", external_student_id: "other" }],
    });
    expect(model[0].activityCompletion).toEqual({ done: 2, pending: 0, unknown: 0, excluded: 0, percent: 100 });
  });

  it("preserva estados explícitos diante de reviews duplicados e aceita review legado sem progresso", () => {
    const data = input();
    const model = compactActivitiesModel({ ...data, reviews: [3, 4, 5].map(index => review({ id: `review-${index}`, lesson_id: "lesson-1", task_id: `task-${index}` })) });
    expect(model[0].activityCompletion).toEqual({ done: 3, pending: 1, unknown: 1, excluded: 1, percent: 75 });
    expect(compactActivitiesModel({ ...data, taskProgress: [] })[0].activityCompletion).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 0, percent: 100 });
  });

  it("considera entregas manuais e legadas com alunos ativos e tarefas únicas", () => {
    const activities = [manualActivity(), ...(["assigned", "submitted", "corrected", "completed"] as const).map(status => manualActivity({ id: status, title: status, status, submission_text: "" }))];
    const data = { groups: [], students: [], reviews: [], lessons: [], manualClasses: [manualClass()], manualStudents: [manualStudent(), manualStudent({ id: "inactive", active: false })],
      manualActivities: [...activities, manualActivity({ id: "duplicate" }), manualActivity({ id: "inactive", student_id: "inactive" })] };
    for (const complete of [false, true]) {
      for (const pendingOnly of [false, true]) {
        const model = compactActivitiesModel({ ...data, complete, pendingOnly });
        expect(model[0].activityCompletion).toEqual({ done: 4, pending: 1, unknown: 0, excluded: 0, percent: 80 });
      }
    }
  });
});

describe("organização da grade por módulos", () => {
  it("uses catalog order within each lesson and places homework last", () => {
    const catalog = lesson({ classroom_tasks: [{ title: "Z: primeira", url: "https://learn.kodland.org/pt/task/first/" }, { title: "A: segunda", url: "https://learn.kodland.org/pt/task/second/" }], homework_url: "https://learn.kodland.org/pt/task/home/" });
    const model = compactActivitiesModel({ groups: [group()], students: [student()], lessons: [catalog], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      taskProgress: [
        { id: "h", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "home", task_title: "Casa", state: "missing" },
        { id: "s", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "second", task_title: "A: segunda", state: "corrected" },
        { id: "f", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "first", task_title: "Z: primeira", state: "missing" },
      ] });
    expect(activityModules(model[0].columns)[0].map(column => column.taskLabel)).toEqual(["Z: primeira", "A: segunda", "Casa"]);
  });
  it("ordena os módulos e aulas mais recentes primeiro e mantém módulos desconhecidos", () => {
    const column = (lessonLabel: string, moduleLabel?: string) => ({ key: lessonLabel, lessonLabel, moduleLabel, taskLabel: lessonLabel, sortKey: lessonLabel });
    const groups = activityModules([column("M1L1", "M1"), column("M10L1", "M10"), column("M2L1", "M2"), column("M2L3", "M2"), column("Aula sem módulo")]);
    expect(groups.map(items => items.map(item => item.lessonLabel))).toEqual([["M10L1"], ["M2L1", "M2L3"], ["M1L1"], ["Aula sem módulo"]]);
  });
  it("mostra os estados conhecidos sem interpretar códigos desconhecidos", () => {
    const states = ["missing", "submitted", "corrected", "not_graded", "unknown"] as const;
    const model = compactActivitiesModel({ groups: [group()], students: [student()], lessons: [lesson()], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      taskProgress: states.map((state, index) => ({ id: `p${index}`, external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: `t${index}`, task_title: `Atividade ${index}`, state })) });
    const markup = renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode="complete" onCorrectManual={() => undefined} />);
    expect(markup).toContain("Sem fazer"); expect(markup).toContain("Feita, aguardando correção"); expect(markup).toContain("Corrigida"); expect(markup).toContain("Atividade sem avaliação"); expect(markup).toContain("compact-activity-not_graded"); expect(markup).toContain("Situação não informada pela Kodland");
    expect(markup).not.toContain("compact-activity-state");
  });
  it("identifica tarefa de casa apenas com vínculo confirmado", () => {
    const model = compactActivitiesModel({ groups: [group()], students: [student()], lessons: [lesson({ homework_url: "https://learn.kodland.org/pt/task/home-1/", classroom_tasks: [] })], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      taskProgress: [{ id: "p1", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "home-1", task_title: "Casa", state: "unknown" }, { id: "p2", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "other", task_title: "Outra", state: "unknown" }] });
    expect(model[0].columns.find(item => item.taskLabel === "Casa")?.kind).toBe("homework");
    expect(model[0].columns.find(item => item.taskLabel === "Outra")?.kind).toBe("unknown");
  });
});

describe("compactActivitiesModel", () => {
  it("não recria aluno expulso a partir de atividades pendentes", () => {
    const expelled = student({ id: "henry", external_id: "henry", name: "Henry", status: "expelled" });
    const model = compactActivitiesModel({
      groups: [group()], students: [student(), expelled], lessons: [lesson()],
      reviews: [review({ id: "henry-review", external_student_id: "henry", student_name: "Henry" })],
      taskProgress: [{ id: "henry-progress", external_class_id: "kodland-1", external_student_id: "henry", lesson_id: "lesson-1", task_id: "task-1", task_title: "Atividade", state: "missing" }],
      manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
    });

    expect(model[0]?.rows.map(item => item.name)).toEqual(["Ana"]);
    expect(model[0]?.pendingCount).toBe(0);
    expect(model[0]?.activityCompletion).toEqual({ done: 0, pending: 0, unknown: 0, excluded: 0, percent: null });
  });

  it.each(["corrected", "missing", "not_graded", "submitted"] as const)("opens the exact student task for a %s progress card, including legacy records", state => {
    const progress = { id: "p", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: "task/id", task_title: "Projeto", state };
    const input = { groups: [group()], students: [student()], lessons: [lesson()], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], complete: true };
    const legacy = compactActivitiesModel({ ...input, taskProgress: [progress] });
    expect(renderToStaticMarkup(<CompactActivitiesGrid model={legacy} onCorrectManual={() => undefined} />)).toContain('href="https://learn.kodland.org/pt/task/task%2Fid/check/external-student-1"');
    const direct = compactActivitiesModel({ ...input, taskProgress: [{ ...progress, task_url: "https://learn.kodland.org/en/task/42/check/99" }] });
    const markup = renderToStaticMarkup(<CompactActivitiesGrid model={direct} onCorrectManual={() => undefined} />);
    expect(markup).toContain('href="https://learn.kodland.org/en/task/42/check/99"');
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain("abrir Projeto");
  });
  it("shows the lesson code only in the complete header and keeps it on pending cards", () => {
    const model = compactActivitiesModel({ groups: [group()], students: [student()], reviews: [review()], lessons: [lesson()], manualActivities: [], manualClasses: [], manualStudents: [] });
    const complete = renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode="complete" onCorrectManual={() => undefined} />);
    const pending = renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode="pending" onCorrectManual={() => undefined} />);
    expect(complete).toContain("compact-lesson-group");
    expect(complete).not.toContain('class="compact-activity-lesson"');
    expect(pending).toContain('class="compact-activity-lesson"');
    expect(pending).toContain("compact-pending-row");
  });
  it("refreshes the open message with the responsible contact without overwriting typed numbers", () => {
    const draft = { studentName: "Ana", phone: "", guardian: true, message: "Olá" };
    const contact = { phone: "5511999991234", student_phone: "5511988884321" };
    expect(refreshWhatsAppDraftContact(draft, contact).phone).toBe(contact.phone);
    expect(refreshWhatsAppDraftContact({ ...draft, guardian: false }, contact).phone).toBe(contact.student_phone);
    expect(refreshWhatsAppDraftContact({ ...draft, phone: "5511977770000", phoneEdited: true }, contact).phone).toBe("5511977770000");
    expect(refreshWhatsAppDraftContact({ ...draft, phoneEdited: true }, contact).phone).toBe("");
  });
  it.each(["complete", "pending"] as const)("mostra o saldo de créditos no modo %s", displayMode => {
    const model=compactActivitiesModel({groups:[group()],students:[student({lesson_credits_remaining:12})],reviews:[review()],lessons:[lesson()],manualActivities:[],manualClasses:[],manualStudents:[]});
    const markup=renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode={displayMode} onCorrectManual={()=>undefined} />);
    expect(markup).toContain("12 aulas");
    expect(markup).toContain("student-lesson-credits");
  });
  for (const mode of ["complete", "pending"] as const) {
    it(`busca no modo ${mode} restringe alunos e células sem preservar linhas não correspondentes`, () => {
      const input = { groups: [group()], lessons: [lesson()], reviews: [review({ student_name: "Ana Maria" }), review({ id: "other-review", external_student_id: "other", student_name: "Bia Silva", task_id: "other-task", task_title: "Robô" })],
        students: [student({ name: "Ana Maria" }), student({ id: "other", external_id: "other", name: "Bia Silva", email: "bia@example.test" })], manualActivities: [], manualClasses: [], manualStudents: [],
        taskProgress: [{ id: "delivered", external_class_id: "kodland-1", external_student_id: "other", lesson_id: "lesson-1", task_id: "done", task_title: "Pintura", state: "delivered" as const }] };
      const model = compactActivitiesModel({ ...input, complete: mode === "complete", pendingOnly: mode === "pending" });
      const byName = filterCompactActivitiesModel(model, "Ana Maria");
      expect(byName.flatMap(item => item.rows.map(row => row.name))).toEqual(["Ana Maria"]);
      expect(byName[0].rows[0].cells).toEqual(model[0].rows[0].cells);
      const byEmail = filterCompactActivitiesModel(model, "bia@example.test");
      expect(byEmail).toEqual([]);
      const byActivity = filterCompactActivitiesModel(model, "robo");
      expect(byActivity.flatMap(item => item.rows.map(row => row.name))).toEqual(["Bia Silva"]);
      expect(Object.values(byActivity[0].rows[0].cells)).toHaveLength(1);
      expect(byActivity[0].columns).toHaveLength(1);
      expect(filterCompactActivitiesModel(model, "nada corresponde")).toEqual([]);
      expect(filterCompactActivitiesModel(model, "Turma Kodland")).toEqual(model);
    });
  }
  it("busca atividades completas em progresso e atividades manuais sem manter alunos estranhos", () => {
    const model = compactActivitiesModel({ groups: [group()], students: [student(), student({ id: "other", external_id: "other", name: "Bia" })], reviews: [], lessons: [lesson()], complete: true,
      taskProgress: [{ id: "done", external_class_id: "kodland-1", external_student_id: "other", lesson_id: "lesson-1", task_id: "done", task_title: "Aquarela", state: "delivered" }],
      manualActivities: [manualActivity({ title: "Aquarela própria" }), manualActivity({ id: "second", title: "Outro exercício" })], manualClasses: [manualClass()], manualStudents: [manualStudent()] });
    const result = filterCompactActivitiesModel(model, "aquarela");
    expect(result.flatMap(item => item.rows.map(row => row.name))).toEqual(["Bia", "Carla"]);
    expect(result.every(item => item.columns.length === 1 && Object.keys(item.rows[0].cells).length === 1)).toBe(true);
  });

  it("perfil acessível pelo nome distingue saldo zero de saldo desconhecido", () => {
    const model = compactActivitiesModel({ groups: [group()], lessons: [], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], students: [student({ name: "Ana Maria de Souza", lesson_credits_remaining: 0 }), student({ id: "other", external_id: "other", name: "Bia Silva" })] });
    const markup = renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode="complete" onCorrectManual={() => undefined} />);
    expect(markup).toContain("Ana Maria de Souza");
    expect(markup).toContain("0 aulas");
    expect(markup).toContain("Não informado");
    expect(markup).not.toContain("compact-activity-action");
    expect(markup).not.toContain("campos vazios");
  });

  it("mantém progresso explícito por módulo sem inferir entrega pela fila vazia", () => {
    const input = { groups: [group()], students: [student()], reviews: [], lessons: [lesson()], manualActivities: [], manualClasses: [], manualStudents: [],
      taskProgress: (["delivered", "missing", "unknown"] as const).map((state, index) => ({ id: `p${index}`, external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "lesson-1", task_id: `t${index}`, task_title: `Atividade ${index}`, state })) };
    const full = compactActivitiesModel({ ...input, complete: true })[0];
    expect(full.columns.every(column => column.moduleLabel === "M7")).toBe(true);
    expect(Object.values(full.rows[0].cells).map(cell => cell.source === "progress" ? cell.progress.state : "review")).toEqual(["delivered", "missing", "unknown"]);
    expect(full.pendingCount).toBe(0);
    expect(compactActivitiesModel({ ...input, complete: true, pendingOnly: true })).toEqual([]);
    expect(compactActivitiesModel({ ...input, taskProgress: [], complete: true })[0].rows[0].cells).toEqual({});
  });
  it("prioriza correção pendente e une IDs do catálogo ao mesmo campo", () => {
    const model = compactActivitiesModel({ groups: [group()], students: [student()], lessons: [lesson({ source_lesson_id: "catalog-1" })], reviews: [review({ lesson_id: "lesson-1", lesson_number: 27, task_id: "t1" })], manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      taskProgress: [{ id: "p1", external_class_id: "kodland-1", external_student_id: "external-student-1", lesson_id: "catalog-1", task_id: "t1", task_title: "Atividade", state: "delivered" }] });
    expect(model[0].columns).toHaveLength(1);
    expect(Object.values(model[0].rows[0].cells)[0].source).toBe("kodland");
    expect(model[0].pendingCount).toBe(1);
  });
  it("conta aulas sincronizadas sem total presumido e faltas por turma/aluno sem duplicar", () => {
    const held = lesson({ lesson_passed: true, status: "Scheduled" });
    const model = compactActivitiesModel({ groups: [group()], students: [student()], reviews: [], lessons: [held, held, lesson({ id: "future", lesson_passed: false, status: "Scheduled" }), lesson({ id: "cancelled", status: "cancelled" })], manualActivities: [], manualClasses: [], manualStudents: [],
      attendance: [1, 2].map(index => ({ id: `a${index}`, external_class_id: "kodland-1", external_class_name: "Turma", external_student_id: "external-student-1", student_name: "Ana", lesson_id: "lesson-1", lesson_title: "Aula", lesson_date: "2026-01-01", start_time: "19:00", status: "ABSENT" as const })) });
    expect(model[0]).toMatchObject({ totalLessons: 2, completedLessons: 1, completionPercent: 50 });
    expect(model[0].rows[0].absenceCount).toBe(1);
    expect(compactActivitiesModel({ groups: [group()], students: [], reviews: [], lessons: [], manualActivities: [], manualClasses: [], manualStudents: [] })[0].completionPercent).toBeNull();
  });

  it("não conta a próxima aula como concluída ao calcular o percentual", () => {
    const currentGroup = group({ next_lesson_number: 12 });
    const lessons = Array.from({ length: 40 }, (_, index) => lesson({ id: `lesson-${index + 1}`, course_index: index + 1, lesson_number: index + 1, lesson_passed: false }));
    const model = compactActivitiesModel({ groups: [currentGroup], students: [student()], reviews: [], lessons, manualActivities: [], manualClasses: [], manualStudents: [] });
    expect(model[0]).toMatchObject({ completedLessons: 11, currentLessonNumber: 11, totalLessons: 40, completionPercent: 28 });
  });
  it("modo completo mantém todos os estados manuais e pendências só aceita entregas sem correção", () => {
    const activities = [manualActivity(), manualActivity({ id: "done", title: "Feita", status: "corrected" }), manualActivity({ id: "assigned", title: "A fazer", status: "assigned", submission_text: "" })];
    const input = { groups: [], students: [], reviews: [], lessons: [], manualActivities: activities, manualClasses: [manualClass()], manualStudents: [manualStudent()] };
    const complete = compactActivitiesModel({ ...input, complete: true });
    expect(Object.values(complete[0].rows[0].cells).map(cell => cell.source === "manual" ? cell.activity.status : "other")).toEqual(["pending", "corrected", "assigned"]);
    expect(complete[0].pendingCount).toBe(1);
    expect(Object.keys(compactActivitiesModel({ ...input, complete: true, pendingOnly: true })[0].rows[0].cells)).toHaveLength(1);
  });

  it("remove turmas e alunos sem correções pendentes e mantém seus cadastros no filtro todos", () => {
    const input = { groups: [group(), group({ id: "empty", external_id: "empty", title: "Sem correções" })],
      students: [student(), student({ id: "other", external_id: "other", name: "Sem entrega" })],
      reviews: [review()], lessons: [], manualActivities: [], manualClasses: [manualClass()], manualStudents: [manualStudent()] };
    const pending = compactActivitiesModel({ ...input, pendingOnly: true });
    expect(pending).toHaveLength(1);
    expect(pending[0].rows.map(row => row.name)).toEqual(["Ana"]);
    expect(Object.keys(pending[0].rows[0].cells)).toHaveLength(1);
    expect(compactActivitiesModel(input)).toHaveLength(3);
  });

  it("oculta alunos e células vazias no filtro de pendências para turmas próprias e Kodland", () => {
    const inputs = {
      groups: [group()], lessons: [lesson()], students: [student(), student({ id: "other", external_id: "other", name: "Sem pendência" })],
      reviews: [review()], manualActivities: [manualActivity()],
      manualClasses: [manualClass({ student_ids: ["manual-student-1", "other-manual"] })],
      manualStudents: [manualStudent(), manualStudent({ id: "other-manual", name: "Sem entrega" })],
    };
    const model = compactActivitiesModel({ ...inputs, pendingOnly: true });
    expect(model.flatMap(group => group.rows.map(row => row.name))).toEqual(["Ana", "Carla"]);
    const markup = renderToStaticMarkup(<CompactActivitiesGrid model={model} pendingOnly onCorrectManual={() => undefined} />);
    expect(markup).not.toContain("compact-activity-empty");
    expect(markup).toContain('role="grid"');
    expect(markup).not.toContain('role="columnheader">Aluno');
    expect(markup).toContain("compact-pending-row");
    expect(markup).not.toContain("Sem pendência");
    expect(markup).toContain("Desafio");
    expect(compactActivitiesModel(inputs).flatMap(group => group.rows)).toHaveLength(4);
  });
  it("organiza pendências por turma, aluno e atividade e mantém células vazias para alunos ativos", () => {
    const model = compactActivitiesModel({
      groups: [group()],
      lessons: [
        lesson(),
        lesson({ id: "lesson-2", lesson_number: 2, course_index: 28, title: "M7.L2 Laços" }),
      ],
      students: [student(), student({ id: "student-2", external_id: "external-student-2", name: "Bia" }), student({ id: "student-3", external_id: "external-student-3", name: "Inativa", status: "inactive" })],
      reviews: [
        review(),
        review({ id: "review-2", lesson_id: "lesson-1", lesson_number: 1, task_id: "task-1", task_number: 1, task_title: "Introdução" }),
      ],
      manualActivities: [manualActivity()],
      manualClasses: [manualClass()],
      manualStudents: [manualStudent()],
    });

    const kodland = model.find((item) => item.key === "kodland:kodland-1")!;
    expect(kodland.columns.map((item) => item.lessonLabel)).toEqual(["M7L1", "M7L2"]);
    expect(kodland.rows.map((item) => item.name)).toEqual(["Ana", "Bia"]);
    expect(kodland.rows.find((item) => item.name === "Bia")?.cells).toEqual({});
    expect(kodland.rows.find((item) => item.name === "Ana")?.cells["kodland:lesson-2:task-2"])
      .toMatchObject({ source: "kodland", review: { id: "review-1" } });

    const personal = model.find((item) => item.key === "manual:manual-class-1")!;
    expect(personal.columns).toMatchObject([{ lessonLabel: "Aula 5", taskLabel: "Projeto" }]);
    expect(personal.rows).toMatchObject([{ name: "Carla", cells: { "manual:manual-class-1:5:projeto": { source: "manual" } } }]);
  });
});

describe("syncProgressLabel", () => {
  it("mostra a etapa real da sincronização sem reticências duplicadas", () => {
    expect(syncProgressLabel("Atualizando atividades: turma 2 de 5…", "activities")).toBe("Atualizando atividades: turma 2 de 5…");
    expect(syncProgressLabel("Iniciando sincronização", "activities")).toBe("Iniciando sincronização…");
    expect(syncProgressLabel("Consultando...", "attendance")).toBe("Consultando…");
  });
  it("usa um texto curto quando não há etapa informada", () => {
    expect(syncProgressLabel("", "attendance")).toBe("Atualizando presença…");
    expect(syncProgressLabel(undefined, "activities")).toBe("Atualizando atividades…");
  });
});

describe("ranking da turma no modelo compacto", () => {
  it("mantém o ranking dos alunos ativos mesmo no filtro de pendências", () => {
    const model = compactActivitiesModel({
      reviews: [], lessons: [], manualActivities: [], groups: [group()],
      students: [student({ id: "s1", external_id: "e1", name: "Ana", progress_summary: "300 / 1000" }), student({ id: "s2", external_id: "e2", name: "Bia", progress_summary: "900 / 1000" }), student({ id: "s3", external_id: "e3", name: "Caio", status: "inactive", progress_summary: "999 / 1000" })],
      manualClasses: [], manualStudents: [], manualCourseNames: {}, taskProgress: [], attendance: [], manualOccurrences: [], pendingOnly: false, complete: true,
    });
    expect(model[0]?.ranking).toEqual([{ name: "Bia", points: 900 }, { name: "Ana", points: 300 }]);
  });
});

describe("falta na grade de presença", () => {
  const attendance = (status: "ABSENT" | "PRESENT", lessonId: string) => ({
    id: `a-${lessonId}`, external_class_id: "kodland-1", external_class_name: "Turma Kodland", external_student_id: "external-student-1",
    student_name: "Ana", lesson_id: lessonId, lesson_title: "Aula", lesson_date: "2026-10-01", start_time: "19:00", status,
  });
  const render = () => renderToStaticMarkup(<AttendanceClassGrid
    histories={[{ id: "h", name: "Ana", student: student({ phone: "11999999999" }), records: [attendance("PRESENT", "lesson-1"), attendance("ABSENT", "lesson-2")] }]}
    lessons={[lesson({ id: "lesson-1", lesson_number: 1, module_number: "M9" }), lesson({ id: "lesson-2", lesson_number: 2, module_number: "M9", lesson_date: "2026-10-08" })]}
    groups={[group()]} classOpen onWhatsApp={() => undefined} contactButton={() => null} />);

  it("usa a célula inteira para a falta e mostra a justificativa como selo no canto", () => {
    const html = render();
    const cell = html.match(/<span role="cell" class="attendance-absence-actions[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? "";
    expect(cell).toContain('class="attendance-grid-status attendance-status-absent attendance-absence-action"');
    expect(cell).toContain('class="attendance-justify-link"');
    expect(cell).not.toContain("attendance-module-start");
  });

  it("estiliza o invólucro da falta como célula da grade", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.attendance-absence-actions \{[^}]*display: grid/);
    expect(css).toMatch(/\.attendance-absence-actions > \.attendance-absence-action \{[^}]*width: 100%/);
    expect(css).toMatch(/\.attendance-justify-link \{[^}]*position: absolute/);
  });
});

describe("ranking por módulo e entregas no modelo compacto", () => {
  it("leva pontos por módulo e entregas de cada aluno, geral e por módulo", () => {
    const progress = (id: string, studentId: string, lessonId: string, state: "delivered" | "missing" | "unknown") => ({ id, external_class_id: "kodland-1", external_student_id: studentId, lesson_id: lessonId, task_id: id, task_title: "Atividade", state });
    const model = compactActivitiesModel({
      reviews: [], manualActivities: [], groups: [group()],
      lessons: [lesson({ id: "l1", module_number: "M1", lesson_number: 1, course_index: 1, title: "M1.L1 Início" }), lesson({ id: "l2", module_number: "M2", lesson_number: 1, course_index: 5, title: "M2.L1 Laços" })],
      students: [student({ id: "s1", external_id: "e1", name: "Ana", progress_summary: "300 / 1000", module_progress: "1:200/500;2:100/500" })],
      taskProgress: [progress("t1", "e1", "l1", "delivered"), progress("t2", "e1", "l1", "missing"), progress("t3", "e1", "l2", "delivered"), progress("t4", "e1", "l2", "unknown")],
      manualClasses: [], manualStudents: [], manualCourseNames: {}, attendance: [], manualOccurrences: [], pendingOnly: false, complete: true,
    });
    expect(model[0]?.ranking).toEqual([{ name: "Ana", points: 300, modules: { M1: 200, M2: 100 }, deliveries: { all: { done: 2, total: 3 }, M1: { done: 1, total: 2 }, M2: { done: 1, total: 1 } } }]);
  });
  it("conta só as atividades das aulas que já começaram", () => {
    const progress = (id: string, lessonId: string, state: "delivered" | "missing") => ({ id, external_class_id: "kodland-1", external_student_id: "e1", lesson_id: lessonId, task_id: id, task_title: "Atividade", state });
    const model = compactActivitiesModel({
      reviews: [], manualActivities: [], groups: [group()],
      lessons: [lesson({ id: "l1", lesson_date: "2026-10-01", start_time: "19:00" }), lesson({ id: "l2", lesson_date: "2026-10-08", start_time: "19:00" })],
      students: [student({ id: "s1", external_id: "e1", name: "Ana", progress_summary: "300 / 1000" })],
      taskProgress: [progress("t1", "l1", "delivered"), progress("t2", "l1", "missing"), progress("t3", "l2", "missing"), progress("t4", "l2", "missing")],
      manualClasses: [], manualStudents: [], manualCourseNames: {}, attendance: [], manualOccurrences: [], pendingOnly: false, complete: true,
      // 2026-10-05: the first lesson has happened, the second has not started.
      now: Date.parse("2026-10-05T12:00:00Z"),
    });
    expect(model[0]?.activityCompletion).toMatchObject({ done: 1, pending: 1, percent: 50 });
    expect(model[0]?.ranking?.[0]?.deliveries?.all).toEqual({ done: 1, total: 2 });
  });
  it("não conta progresso nem correção de aula acima da última dada", () => {
    const model = compactActivitiesModel({
      groups: [group()], students: [student({ id: "s1", external_id: "e1", name: "Ana" })],
      lessons: [
        lesson({ id: "l1", source_lesson_id: "source-1", lesson_date: "2026-10-01", start_time: "19:00", course_index: 1 }),
        lesson({ id: "l2", source_lesson_id: "source-2", lesson_date: "2026-10-08", start_time: "19:00", course_index: 2, homework_url: "https://learn.kodland.org/pt/task/future/teacher/do" }),
      ],
      taskProgress: [
        { id: "past", external_class_id: "kodland-1", external_student_id: "e1", lesson_id: "source-1", task_id: "past", task_title: "Passada", state: "delivered" },
        { id: "future", external_class_id: "kodland-1", external_student_id: "e1", lesson_id: "source-2", task_id: "future", task_title: "Futura", state: "missing" },
        { id: "unknown", external_class_id: "kodland-1", external_student_id: "e1", lesson_id: "source-99", task_id: "unknown", task_title: "Sem vínculo", state: "missing" },
      ],
      reviews: [review({ id: "future-review", external_student_id: "e1", lesson_id: "source-2", lesson_number: 2, task_id: "future-review" })],
      manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      now: Date.parse("2026-10-05T12:00:00Z"),
    });
    expect(model[0]?.activityCompletion).toEqual({ done: 1, pending: 0, unknown: 0, excluded: 0, percent: 100 });
    expect(model[0]?.ranking?.[0]?.deliveries?.all).toEqual({ done: 1, total: 1 });
    expect(model[0]?.columns.find(column => column.taskLabel === "Futura")?.kind).toBe("homework");
  });
  it("conta atividades sem avaliação (só visualização) como feitas", () => {
    const progress = (id: string, state: "missing" | "not_graded" | "corrected") => ({ id, external_class_id: "kodland-1", external_student_id: "e1", lesson_id: "l1", task_id: id, task_title: "Atividade", state });
    const model = compactActivitiesModel({
      reviews: [], manualActivities: [], groups: [group()],
      lessons: [lesson({ id: "l1" })],
      students: [student({ id: "s1", external_id: "e1", name: "Ana", progress_summary: "300 / 1000" })],
      taskProgress: [progress("t1", "not_graded"), progress("t2", "corrected"), progress("t3", "missing")],
      manualClasses: [], manualStudents: [], manualCourseNames: {}, attendance: [], manualOccurrences: [], pendingOnly: false, complete: true,
    });
    expect(model[0]?.activityCompletion).toMatchObject({ done: 1, pending: 1, excluded: 1 });
  });
});

describe("atividades liberadas por aluno na grade", () => {
  it("mostra 100% para quem entregou tudo e as pendências de quem não entregou", () => {
    const progress = (studentId: string, task: string, state: "submitted" | "missing" | "not_graded") => ({
      id: `${studentId}-${task}`, external_class_id: "kodland-1", external_student_id: studentId, lesson_id: "lesson-1", task_id: task, task_title: task, state,
    });
    const model = compactActivitiesModel({
      groups: [group()], lessons: [lesson()], reviews: [], manualActivities: [], manualClasses: [], manualStudents: [], complete: true,
      students: [student({ progress_summary: "200/300" }), student({ id: "student-2", external_id: "external-student-2", name: "Bruno", progress_summary: "100/300" })],
      taskProgress: [progress("external-student-1", "a", "submitted"), progress("external-student-1", "b", "submitted"), progress("external-student-1", "c", "not_graded"),
        progress("external-student-2", "a", "submitted"), progress("external-student-2", "b", "missing"), progress("external-student-2", "c", "not_graded")],
    });
    const markup = renderToStaticMarkup(<CompactActivitiesGrid model={model} displayMode="complete" onCorrectManual={() => undefined} />);
    expect(markup).toContain("2/2 · 100%");
    expect(markup).toContain("1/2 · 1 pendente");
    expect(markup).toContain("3/4 atividades feitas · 75%");
    expect(markup).toContain("Atividades de Ana: 2 feitas de 2 liberadas · 100% · 0 pendentes · 1 fora da conta");
  });
});
