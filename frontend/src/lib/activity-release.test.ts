import { describe, expect, it } from "vitest";
import { lessonActivitiesReleased, occurrenceStarted } from "./activity-release";

const tz = "America/Sao_Paulo";
// Thursday 2026-12-03, 19:30 in São Paulo.
const now = Date.parse("2026-12-03T22:30:00Z");
const lesson = (id: string, date: string, start = "19:00") => ({ id: `kodland-1-${id}`, source_lesson_id: id, external_class_id: "kodland-1", lesson_date: date, start_time: start });

describe("atividades liberadas", () => {
  const lessons = [lesson("l1", "2026-11-26"), lesson("l2", "2026-12-03"), lesson("l3", "2026-12-10"), lesson("l4", "2026-12-03", "20:00")];
  it("conta aulas passadas e a aula que já começou", () => {
    expect(lessonActivitiesReleased(lessons, "kodland-1", "l1", now, tz)).toBe(true);
    expect(lessonActivitiesReleased(lessons, "kodland-1", "l2", now, tz)).toBe(true);
  });
  it("deixa de fora aulas que ainda não começaram", () => {
    expect(lessonActivitiesReleased(lessons, "kodland-1", "l3", now, tz)).toBe(false);
    expect(lessonActivitiesReleased(lessons, "kodland-1", "l4", now, tz)).toBe(false);
  });
  it("exige vínculo com a agenda quando a turma tem cronograma e preserva o fallback legado", () => {
    expect(lessonActivitiesReleased(lessons, "kodland-1", "sem-aula", now, tz)).toBe(false);
    expect(lessonActivitiesReleased([lesson("l5", "")], "kodland-1", "l5", now, tz)).toBe(true);
    expect(lessonActivitiesReleased([], "kodland-1", "sem-aula", now, tz)).toBe(true);
  });
  it("aula reagendada conta quando qualquer ocorrência já começou", () => {
    expect(lessonActivitiesReleased([lesson("l6", "2026-12-10"), lesson("l6", "2026-12-01")], "kodland-1", "l6", now, tz)).toBe(true);
  });
  it("ocorrências de turma própria seguem a mesma regra", () => {
    expect(occurrenceStarted({ lesson_date: "2026-12-03", start_time: "19:00" }, now, tz)).toBe(true);
    expect(occurrenceStarted({ lesson_date: "2026-12-04", start_time: "19:00" }, now, tz)).toBe(false);
    expect(occurrenceStarted(undefined, now, tz)).toBe(true);
  });
});
