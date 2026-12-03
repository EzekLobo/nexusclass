import { calendarDay, zonedInstant } from "./sync-policy";

export type TimedEntry = { id: string; date: string; start: string; end: string };

/** The lesson happening now and the next one to start, among the visible entries. */
export function liveAndNextLesson(entries: readonly TimedEntry[], now: number, timeZone?: string) {
  let live: string | undefined;
  let next: { id: string; startsAt: number } | undefined;
  for (const entry of entries) {
    const start = zonedInstant(entry.date, entry.start, timeZone);
    const end = zonedInstant(entry.date, entry.end, timeZone);
    if (start === null) continue;
    if (start <= now && end !== null && now < end) { live ??= entry.id; continue; }
    if (start > now && (!next || start < next.startsAt)) next = { id: entry.id, startsAt: start };
  }
  return { live, next };
}

/** "em 25 min", "em 2 h 10 min", "amanhã às 19:00" or "quinta às 19:00". */
export function startsInLabel(startsAt: number, now: number, timeZone?: string) {
  const minutes = Math.max(1, Math.round((startsAt - now) / 60000));
  if (minutes < 60) return `em ${minutes} min`;
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(startsAt);
  const day = calendarDay(startsAt, timeZone);
  if (day === calendarDay(now, timeZone) || minutes < 12 * 60) {
    const hours = Math.floor(minutes / 60), rest = minutes % 60;
    return `em ${hours} h${rest ? ` ${rest} min` : ""}`;
  }
  if (day === calendarDay(now + 86400000, timeZone)) return `amanhã às ${time}`;
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long" }).format(startsAt).replace("-feira", "");
  return `${weekday} às ${time}`;
}

/** Short form for the card band: "em 25 min", "em 8h27", or nothing when the lesson is a day or more away. */
export function compactStartsIn(startsAt: number, now: number) {
  const minutes = Math.max(1, Math.round((startsAt - now) / 60000));
  if (minutes < 60) return `em ${minutes} min`;
  if (minutes >= 12 * 60) return "";
  const rest = minutes % 60;
  return `em ${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
}
