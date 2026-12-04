import { zonedInstant, DEFAULT_SYNC_TIME_ZONE } from "./sync-policy";

type TimedLesson = { id: string; source_lesson_id?: string; external_class_id: string; lesson_date: string; start_time: string };

/**
 * Kodland releases a lesson's activities when the lesson starts. An activity counts toward
 * totals only once one occurrence of its lesson has started; without a dated occurrence we
 * cannot tell, so it stays counted.
 */
export function lessonActivitiesReleased(lessons: readonly TimedLesson[], classId: string, lessonId: string, now: number, timeZone = DEFAULT_SYNC_TIME_ZONE) {
  const starts = lessons
    .filter(lesson => lesson.external_class_id === classId && (lesson.id === lessonId || lesson.source_lesson_id === lessonId))
    .map(lesson => zonedInstant(lesson.lesson_date.slice(0, 10), lesson.start_time.slice(0, 5), timeZone))
    .filter((start): start is number => start !== null);
  return !starts.length || starts.some(start => start <= now);
}

/** Same rule for own classes: an occurrence's activities count once it has started. */
export function occurrenceStarted(occurrence: { lesson_date: string; start_time: string } | undefined, now: number, timeZone = DEFAULT_SYNC_TIME_ZONE) {
  if (!occurrence) return true;
  const start = zonedInstant(occurrence.lesson_date.slice(0, 10), occurrence.start_time.slice(0, 5), timeZone);
  return start === null || start <= now;
}
