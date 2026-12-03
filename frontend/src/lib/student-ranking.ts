import type { KodlandStudent } from "@/lib/api";

// Kodland returns admitted students as `active` in this endpoint.
const admittedStatuses = new Set(["admitted", "admitido", "active"]);

export function isActiveKodlandStudent(status: string | null | undefined) {
  const normalized = String(status ?? "").trim().toLocaleLowerCase("pt-BR");
  return admittedStatuses.has(normalized);
}

export function kodlandStudentPoints(progressSummary: string | null | undefined) {
  const raw = String(progressSummary ?? "").match(
    /(\d+(?:[.,]\d+)*)\s*(?:\/|$)/,
  )?.[1] ?? "";
  const points = Number(
    /[.,]\d{3}(?:[.,]\d{3})*$/.test(raw)
      ? raw.replace(/[.,]/g, "")
      : raw.replace(",", "."),
  );
  return Number.isFinite(points) && points > 0 ? points : 0;
}

/** `5:120/200;6:40/200` (module number: points/max) as sent by the Kodland sync. */
export const KODLAND_MODULE_PROGRESS = /^\d{1,3}:\d+(?:\.\d+)?\/\d+(?:\.\d+)?(?:;\d{1,3}:\d+(?:\.\d+)?\/\d+(?:\.\d+)?)*$/;

/** Builds the module progress string from Kodland's `progress_info` rows; empty when no module is identified. */
export function formatKodlandModuleProgress(rows: readonly { module: string; current: number; max: number }[]) {
  const modules = new Map<string, { current: number; max: number }>();
  for (const row of rows) {
    const moduleId = row.module.match(/\d{1,3}/)?.[0];
    if (!moduleId || !Number.isFinite(row.current) || !Number.isFinite(row.max) || row.current < 0 || row.max < 0) continue;
    const total = modules.get(String(Number(moduleId))) ?? { current: 0, max: 0 };
    modules.set(String(Number(moduleId)), { current: total.current + row.current, max: total.max + row.max });
  }
  return [...modules].sort(([a], [b]) => Number(a) - Number(b)).map(([moduleId, total]) => `${moduleId}:${total.current}/${total.max}`).join(";");
}

/** Points per module, keyed `M5`. */
export function kodlandModulePoints(moduleProgress: string | null | undefined): Record<string, number> {
  const value = String(moduleProgress ?? "");
  if (!KODLAND_MODULE_PROGRESS.test(value)) return {};
  return Object.fromEntries(value.split(";").map(part => {
    const [moduleId, score] = part.split(":");
    return [`M${Number(moduleId)}`, Number(score.split("/")[0])];
  }));
}

export function activeStudentsRankedByPoints(students: KodlandStudent[]) {
  return students
    .filter((student) => isActiveKodlandStudent(student.status))
    .sort((left, right) => {
      const pointsDifference =
        kodlandStudentPoints(right.progress_summary) -
        kodlandStudentPoints(left.progress_summary);
      return pointsDifference || left.name.localeCompare(right.name, "pt-BR", { sensitivity: "base" });
    });
}
