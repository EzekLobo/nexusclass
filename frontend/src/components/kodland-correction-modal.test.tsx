import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ getFirebaseAuth: () => ({ currentUser: null }) }));
vi.mock("@/lib/browser-credentials", () => ({ restoreKodlandCredentials: async () => null }));
vi.mock("@/lib/api", () => ({ kodlandApi: { markTaskCorrected: vi.fn() } }));
import { kodlandSelectionFor } from "./kodland-correction-modal";

describe("kodlandSelectionFor", () => {
  const review = { task_id: "1", external_student_id: "2", external_class_id: "3", lesson_id: "4", status_key: "TASK_SUBMITTED" };
  it("abre no app só entregas pendentes com identificação numérica da Kodland", () => {
    expect(kodlandSelectionFor(review)).toEqual({ taskId: "1", studentId: "2", groupId: "3", lessonId: "4" });
    expect(kodlandSelectionFor({ ...review, status_key: "TASK_SUBMITTED_LATE" })).not.toBeNull();
    expect(kodlandSelectionFor({ ...review, status_key: "pending" })).toBeNull();
    expect(kodlandSelectionFor({ ...review, lesson_id: "lesson-2" })).toBeNull();
  });
});

