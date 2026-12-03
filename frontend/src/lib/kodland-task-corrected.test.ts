import { describe, expect, it } from "vitest";
import type { BrowserRow } from "./kodland-browser-cache";
import { applyKodlandTaskCorrected } from "./kodland-task-corrected";

describe("applyKodlandTaskCorrected", () => {
  it("remove só a pendência corrigida e marca só aquela tarefa", () => {
    const row = (overrides: Record<string, unknown>) => ({ external_class_id: "3", external_student_id: "2", task_id: "1", ...overrides }) as unknown as BrowserRow;
    const collections = {
      kodland_reviews: [row({ id: "r1" }), row({ id: "r2", task_id: "9" }), row({ id: "r3", external_student_id: "8" })],
      kodland_task_progress: [row({ id: "p1", state: "submitted" }), row({ id: "p2", task_id: "9", state: "submitted" })],
      kodland_groups: [row({ id: "g" })],
    };
    expect(applyKodlandTaskCorrected(collections, { groupId: "3", studentId: "2", taskId: "1" })).toBe(2);
    expect(collections.kodland_reviews.map(item => item.id)).toEqual(["r2", "r3"]);
    expect(collections.kodland_task_progress.map(item => item.state)).toEqual(["corrected", "submitted"]);
    expect(collections.kodland_groups).toHaveLength(1);
    expect(applyKodlandTaskCorrected(collections, { groupId: "3", studentId: "2", taskId: "1" })).toBe(0);
  });
});
