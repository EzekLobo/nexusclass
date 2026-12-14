import type { KodlandAttendance, KodlandLesson, KodlandReview, KodlandStudent } from "@/lib/api";
import type { KodlandTaskProgress } from "@/lib/kodland-task-progress";
import type { ManualOccurrence } from "@/lib/manual-operations";
import { pendingManualActivities, type ManualActivity } from "@/lib/manual-pedagogy";
import type { ManualStudent } from "@/lib/manual-teaching";
import { lessonActivitiesReleased, occurrenceStarted } from "@/lib/activity-release";
import { isActiveKodlandStudent } from "@/lib/student-ranking";

/**
 * Released activities of one student (or the sum of a class).
 * `percent` only counts done + pending, so a student who delivered everything
 * already released reaches 100%. Unknown and excluded tasks are reported apart.
 */
export type ActivityCompletion = {
  done: number;
  pending: number;
  /** Kodland did not report a usable state. */
  unknown: number;
  /** Not gradable, exempt/optional, not released yet or before enrollment. */
  excluded: number;
  percent: number | null;
};

type TaskState = "done" | "pending" | "unknown" | "excluded";

export const lessonForReview = (review: KodlandReview, lessons: readonly KodlandLesson[]) => lessons.find((lesson) => {
  if (lesson.external_class_id !== review.external_class_id) return false;
  if (lesson.id === review.lesson_id || lesson.source_lesson_id === review.lesson_id) return true;
  if (review.lesson_number > 0 && lesson.course_index === review.lesson_number) return true;
  return review.lesson_number > 0 && lesson.lesson_number === review.lesson_number;
});

export function activityCompletionOf(states: Iterable<TaskState>): ActivityCompletion {
  const result = { done: 0, pending: 0, unknown: 0, excluded: 0 };
  for (const state of states) result[state]++;
  return { ...result, percent: completionPercent(result.done, result.pending) };
}

export function sumActivityCompletion(items: Iterable<ActivityCompletion>): ActivityCompletion {
  const total = { done: 0, pending: 0, unknown: 0, excluded: 0 };
  for (const item of items) {
    total.done += item.done; total.pending += item.pending;
    total.unknown += item.unknown; total.excluded += item.excluded;
  }
  return { ...total, percent: completionPercent(total.done, total.pending) };
}

/** Floor keeps 100% exclusive to students with no pending released activity. */
function completionPercent(done: number, pending: number) {
  return done + pending ? Math.floor(done * 100 / (done + pending)) : null;
}

const plural = (count: number, singular: string, pluralForm: string) => `${count} ${count === 1 ? singular : pluralForm}`;

/** Class header text. */
export function classActivityCompletionLabel(completion?: ActivityCompletion) {
  if (!completion || completion.done + completion.pending + completion.unknown === 0) return "Atividades sem informação";
  const released = completion.done + completion.pending;
  const unknown = completion.unknown ? ` · ${completion.unknown} sem informação` : "";
  if (!released) return `Percentual sem informação${unknown}`;
  return `${completion.done}/${released} atividades feitas · ${completion.percent}%${unknown}`;
}

/** Short text under the student name. */
export function studentActivityCompletionLabel(completion?: ActivityCompletion) {
  if (!completion || completion.done + completion.pending === 0) return completion?.unknown ? "Atividades sem informação" : "Sem atividades liberadas";
  const released = completion.done + completion.pending;
  return completion.pending
    ? `${completion.done}/${released} · ${plural(completion.pending, "pendente", "pendentes")}`
    : `${completion.done}/${released} · 100%`;
}

/** Full description for tooltips, screen readers and the student modal. */
export function activityCompletionDetail(completion?: ActivityCompletion) {
  if (!completion || completion.done + completion.pending + completion.unknown + completion.excluded === 0) return "Nenhuma atividade liberada sincronizada";
  const parts = [
    `${plural(completion.done, "feita", "feitas")} de ${plural(completion.done + completion.pending, "liberada", "liberadas")}`,
    completion.percent == null ? "" : `${completion.percent}%`,
    plural(completion.pending, "pendente", "pendentes"),
    completion.unknown ? `${completion.unknown} sem informação` : "",
    completion.excluded ? `${completion.excluded} fora da conta (sem avaliação, dispensada ou não liberada)` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

const kodlandProgressState = (state: KodlandTaskProgress["state"]): TaskState =>
  state === "submitted" || state === "corrected" || state === "delivered" ? "done"
    : state === "missing" ? "pending"
      : state === "not_graded" ? "excluded"
        : "unknown";

/**
 * Per class (`kodland:<id>` / `manual:<id>`) and student key, matching the rows of
 * the activities grid. Kodland progress and correction queue items only exist for
 * lessons the server read with `lesson_passed`, so presence in the cache already
 * means "released"; the local schedule copy can lag and is not used as a filter.
 */
export function studentActivityCompletion({
  taskProgress,
  reviews,
  lessons,
  students,
  manualActivities,
  manualStudents,
  manualOccurrences = [],
  attendance = [],
  enrollmentFromAttendance = true,
  now = Date.now(),
}: {
  taskProgress: readonly KodlandTaskProgress[];
  reviews: readonly KodlandReview[];
  lessons: readonly KodlandLesson[];
  students: readonly KodlandStudent[];
  manualActivities: readonly ManualActivity[];
  manualStudents: readonly ManualStudent[];
  manualOccurrences?: readonly ManualOccurrence[];
  attendance?: readonly KodlandAttendance[];
  /**
   * Excludes lessons before the student's first attendance record in the class.
   * Kodland lists earlier lessons as TASK_NOT_SUBMITTED for students who joined later
   * (confirmed by the user on 11/12/2026). Students without attendance keep every lesson.
   */
  enrollmentFromAttendance?: boolean;
  /** Exact instant used to decide whether the linked lesson has started. */
  now?: number;
}): Map<string, Map<string, ActivityCompletion>> {
  const states = new Map<string, { classKey: string; studentKey: string; state: TaskState }>();
  const put = (classKey: string, studentKey: string, task: unknown[], state: TaskState, onlyIfMissing = false) => {
    const key = JSON.stringify([classKey, studentKey, ...task]);
    const current = states.get(key);
    if (current && (onlyIfMissing || current.state === "done")) return;
    states.set(key, { classKey, studentKey, state });
  };

  const rosterByClass = new Map<string, KodlandStudent[]>();
  for (const student of students) rosterByClass.set(student.external_class_id, [...(rosterByClass.get(student.external_class_id) ?? []), student]);
  // With a known roster, only active enrolled students count. A class whose roster
  // was not loaded yet keeps its progress instead of showing everything as empty.
  const countsStudent = (classId: string, studentId: string) => {
    const roster = rosterByClass.get(classId);
    if (!roster?.length) return true;
    const student = roster.find(item => (item.external_id || item.id) === studentId);
    return Boolean(student) && isActiveKodlandStudent(student!.status);
  };
  const catalogLesson = (classId: string, lessonId: string) =>
    lessons.find(item => item.external_class_id === classId && (item.id === lessonId || item.source_lesson_id === lessonId));
  const lessonKey = (classId: string, lessonId: string) => {
    const lesson = catalogLesson(classId, lessonId);
    return lesson?.source_lesson_id || lesson?.id || lessonId;
  };

  // Entry point per class + student: earliest course position and date with attendance.
  // Attendance lesson_id is the Kodland lesson id, the same used by task progress.
  const enrolledSince = new Map<string, { index?: number; date?: string }>();
  if (enrollmentFromAttendance) for (const record of attendance) {
    if (record.status === "UNKNOWN") continue;
    const lesson = catalogLesson(record.external_class_id, record.lesson_id);
    const index = lesson?.course_index, date = record.lesson_date || lesson?.lesson_date;
    const key = `${record.external_class_id}\n${record.external_student_id}`;
    const current = enrolledSince.get(key) ?? {};
    enrolledSince.set(key, {
      index: index && (!current.index || index < current.index) ? index : current.index,
      date: date && (!current.date || date < current.date) ? date : current.date,
    });
  }
  const beforeEnrollment = (classId: string, studentId: string, lessonId: string) => {
    const since = enrolledSince.get(`${classId}\n${studentId}`);
    if (!since) return false;
    const lesson = catalogLesson(classId, lessonId);
    if (since.index && lesson?.course_index) return lesson.course_index < since.index;
    return Boolean(since.date && lesson?.lesson_date && lesson.lesson_date < since.date);
  };

  for (const progress of taskProgress) {
    const classId = progress.external_class_id, studentId = progress.external_student_id;
    if (!countsStudent(classId, studentId)) continue;
    if (!lessonActivitiesReleased(lessons, classId, progress.lesson_id, now)) continue;
    const state = beforeEnrollment(classId, studentId, progress.lesson_id) ? "excluded" : kodlandProgressState(progress.state);
    put(`kodland:${classId}`, studentId, [lessonKey(classId, progress.lesson_id), progress.task_id], state);
  }
  for (const review of reviews) {
    const classId = review.external_class_id || review.external_class_name || "unknown";
    const studentId = review.external_student_id || review.student_name || review.id;
    if (!countsStudent(review.external_class_id, studentId)) continue;
    const lesson = lessonForReview(review, lessons);
    if (!lessonActivitiesReleased(lessons, review.external_class_id, lesson?.id || review.lesson_id, now)) continue;
    // Correction queue items prove submission only when progress is absent.
    put(`kodland:${classId}`, studentId, [lessonKey(review.external_class_id, lesson?.id || review.lesson_id), review.task_id || `${review.task_number}:${review.task_title}`], "done", true);
  }

  const activeManual = new Set(manualStudents.filter(item => item.active).map(item => item.id));
  const occurrences = new Map(manualOccurrences.map(item => [item.id, item]));
  for (const activity of manualActivities) {
    if (!activeManual.has(activity.student_id)) continue;
    const done = ["submitted", "corrected", "completed"].includes(activity.status) || pendingManualActivities([activity]).length > 0;
    const occurrence = occurrences.get(activity.occurrence_id);
    const notReleased = occurrence && (occurrence.status === "cancelled" || occurrence.status === "rescheduled" || !occurrenceStarted(occurrence, now));
    const state: TaskState = activity.exempt || activity.required === false || notReleased ? "excluded" : done ? "done" : "pending";
    put(`manual:${activity.class_id}`, activity.student_id, [activity.occurrence_id, activity.title.trim().toLocaleLowerCase("pt-BR")], state);
  }

  const grouped = new Map<string, Map<string, TaskState[]>>();
  for (const { classKey, studentKey, state } of states.values()) {
    const byStudent = grouped.get(classKey) ?? new Map<string, TaskState[]>();
    byStudent.set(studentKey, [...(byStudent.get(studentKey) ?? []), state]);
    grouped.set(classKey, byStudent);
  }
  return new Map([...grouped].map(([classKey, byStudent]) => [classKey, new Map([...byStudent].map(([studentKey, items]) => [studentKey, activityCompletionOf(items)]))]));
}
