import { zonedInstant, DEFAULT_SYNC_TIME_ZONE } from "./sync-policy";

type TimedLesson = { id: string; source_lesson_id?: string; external_class_id: string; lesson_date: string; start_time: string };

/**
 * Kodland releases a lesson's activities when the lesson starts. An activity counts toward
 * totals only once one occurrence of its lesson has started. If the class has a schedule,
 * an unmatched lesson stays out; only legacy classes without dated occurrences fall back.
 */
export function lessonActivitiesReleased(lessons: readonly TimedLesson[], classId: string, lessonId: string, now: number, timeZone = DEFAULT_SYNC_TIME_ZONE) {
  const classLessons = lessons.filter(lesson => lesson.external_class_id === classId);
  const starts = classLessons
    .filter(lesson => lesson.id === lessonId || lesson.source_lesson_id === lessonId)
    .map(lesson => zonedInstant(lesson.lesson_date.slice(0, 10), lesson.start_time.slice(0, 5), timeZone))
    .filter((start): start is number => start !== null);
  if (starts.length) return starts.some(start => start <= now);

  // With a usable schedule, an unknown lesson cannot be proven to have been taught.
  // Legacy classes without dated occurrences retain the permissive fallback.
  const hasDatedSchedule = classLessons.some(lesson =>
    zonedInstant(lesson.lesson_date.slice(0, 10), lesson.start_time.slice(0, 5), timeZone) !== null,
  );
  return !hasDatedSchedule;
}

/** Same rule for own classes: an occurrence's activities count once it has started. */
export function occurrenceStarted(occurrence: { lesson_date?: string; start_time?: string } | undefined, now: number, timeZone = DEFAULT_SYNC_TIME_ZONE) {
  if (!occurrence) return true;
  const date = String(occurrence.lesson_date ?? "").slice(0, 10);
  if (!date) return true;
  const start = zonedInstant(date, String(occurrence.start_time || "00:00").slice(0, 5), timeZone);
  return start === null || start <= now;
}
