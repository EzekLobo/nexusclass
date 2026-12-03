import type { BrowserRow } from "./kodland-browser-cache";

/** Pure local patch after a confirmed grade: drops the pending review and marks the task corrected. */
export function applyKodlandTaskCorrected(collections: Record<string, BrowserRow[]>, target: { groupId: string; studentId: string; taskId: string }): number {
  const same = (row: BrowserRow) => String(row.external_class_id) === target.groupId && String(row.external_student_id) === target.studentId && String(row.task_id) === target.taskId;
  const reviews = collections.kodland_reviews ?? [];
  const remaining = reviews.filter(row => !same(row));
  let changed = reviews.length - remaining.length;
  collections.kodland_reviews = remaining;
  collections.kodland_task_progress = (collections.kodland_task_progress ?? []).map(row => {
    if (!same(row) || row.state === "corrected") return row;
    changed++;
    return { ...row, state: "corrected" };
  });
  return changed;
}
