import type { KodlandLesson } from "./kodland-lessons";
import { addCalendarDays, zonedInstant } from "./sync-policy";

/**
 * Decides which Kodland groups really need a remote refresh, so tutors with many groups
 * do not trigger one request per group on every visit. Manual "Atualizar" bypasses this.
 */
export type RequestDomain = "activities" | "attendance";

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
/** Activities change whenever students submit: short TTL only for groups with recent lessons. */
export const ACTIVE_GROUP_ACTIVITIES_TTL = 10 * MINUTE;
export const IDLE_GROUP_ACTIVITIES_TTL = 12 * HOUR;
export const ACTIVE_GROUP_WINDOW = 7 * 24 * HOUR;
/** Attendance is recorded during/after a lesson; late marks and justifications get this grace. */
export const ATTENDANCE_GRACE_AFTER_LESSON = 3 * HOUR;
export const ATTENDANCE_SAFETY_TTL = 24 * HOUR;
/** Default number of groups refreshed per automatic round. */
export const GROUPS_PER_ROUND = 3;
/** Manual refresh skips groups refreshed this recently. */
export const MANUAL_RECENT_SKIP = 2 * MINUTE;

const cancelled = (status: string) => /cancel|reschedul|substitution|replacement/i.test(status ?? "");

export function lessonWindow(lesson: Pick<KodlandLesson, "lesson_date" | "start_time" | "end_time">): { start: number; end: number } | null {
  const date = String(lesson.lesson_date ?? "").slice(0, 10);
  const start = zonedInstant(date, String(lesson.start_time ?? ""));
  let end = zonedInstant(date, String(lesson.end_time ?? ""));
  if (start === null) return null;
  if (end !== null && end < start) end = zonedInstant(addCalendarDays(date, 1), String(lesson.end_time ?? ""));
  return { start, end: end !== null && end > start ? end : start + HOUR };
}

/** Lessons of one group that already started, latest first. */
export function startedLessons(groupId: string, lessons: readonly KodlandLesson[], now: number) {
  return lessons
    .filter(lesson => lesson.external_class_id === groupId && !cancelled(lesson.status))
    .map(lesson => lessonWindow(lesson))
    .filter((window): window is { start: number; end: number } => Boolean(window && window.start <= now))
    .sort((a, b) => b.start - a.start);
}

export type DueDecision = { due: boolean; reason: "never" | "stale" | "lesson" | "safety" | "fresh" };

export function groupRequestDue(input: { domain: RequestDomain; groupId: string; lessons: readonly KodlandLesson[]; lastSyncedAt: number; now: number }): DueDecision {
  const { domain, groupId, lessons, lastSyncedAt, now } = input;
  if (!lastSyncedAt || lastSyncedAt > now) return { due: true, reason: "never" };
  const age = now - lastSyncedAt;
  const started = startedLessons(groupId, lessons, now);
  if (domain === "attendance") {
    // Any lesson whose attendance window was still open after the last check.
    if (started.some(window => window.end + ATTENDANCE_GRACE_AFTER_LESSON > lastSyncedAt)) return { due: true, reason: "lesson" };
    return age >= ATTENDANCE_SAFETY_TTL ? { due: true, reason: "safety" } : { due: false, reason: "fresh" };
  }
  const active = started.some(window => now - window.end <= ACTIVE_GROUP_WINDOW);
  return age >= (active ? ACTIVE_GROUP_ACTIVITIES_TTL : IDLE_GROUP_ACTIVITIES_TTL) ? { due: true, reason: "stale" } : { due: false, reason: "fresh" };
}

/** Forced and priority groups first, then the stalest; returns this round and what is left. */
export function planRequestRound(input: { due: readonly string[]; forced?: readonly string[]; priority?: string | null; stamp: (groupId: string) => number; budget?: number }): { round: string[]; deferred: string[] } {
  const budget = Math.max(1, input.budget ?? GROUPS_PER_ROUND);
  const forced = [...new Set(input.forced ?? [])];
  const rest = [...new Set(input.due)].filter(id => !forced.includes(id))
    .sort((a, b) => Number(b === input.priority) - Number(a === input.priority) || input.stamp(a) - input.stamp(b));
  const ordered = [...forced.sort((a, b) => Number(b === input.priority) - Number(a === input.priority)), ...rest];
  return { round: ordered.slice(0, Math.max(budget, forced.length)), deferred: ordered.slice(Math.max(budget, forced.length)) };
}

/** Manual refresh only asks the Kodland for groups not refreshed in the last couple of minutes. */
export function staleForManualRefresh(groupIds: readonly string[], stamp: (groupId: string) => number, now: number): string[] {
  return groupIds.filter(id => { const at = stamp(id); return !at || at > now || now - at >= MANUAL_RECENT_SKIP; });
}
