import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ uid: "a", state: { active: false, collections: {} as Record<string, unknown[]> }, request: vi.fn(), docs: new Map<string, Record<string, unknown>>(), reads: 0, failFirestore: false }));
vi.mock("./firebase", () => ({ getFirebaseAuth: () => ({ currentUser: { uid: mock.uid, getIdToken: async () => "fixture" } }), getFirebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join("/"),
  getDoc: async (path: string) => { if (mock.failFirestore) throw new Error("firestore unavailable"); mock.reads++; return { exists: () => mock.docs.has(path), data: () => mock.docs.get(path) }; },
  setDoc: async (path: string, value: Record<string, unknown>, options?: { merge?: boolean }) => { if (mock.failFirestore) throw new Error("firestore unavailable"); mock.docs.set(path, options?.merge ? { ...mock.docs.get(path), ...value } : value); },
  writeBatch: () => { const writes: Array<() => void> = []; return { set: (path: string, value: Record<string, unknown>) => writes.push(() => mock.docs.set(path, value)), commit: async () => { if (mock.failFirestore) throw new Error("firestore unavailable"); writes.forEach(write => write()); } }; },
}));
vi.mock("./kodland-sync-client", () => ({ requestKodlandJson: mock.request }));
vi.mock("./kodland-browser-cache", () => ({ readKodlandBrowser: async () => structuredClone(mock.state), updateKodlandBrowser: async (_uid: string, mutate: (state: typeof mock.state) => void, owner: () => boolean) => { if (!owner()) throw new Error("A conta conectada mudou."); const next = structuredClone(mock.state); mutate(next); mock.state = next; return next; } }));
import { kodlandCourseCatalogApi, sharedCatalogTtl } from "./kodland-course-catalog-api";
const courses = [{ id: "1192", name: "Roblox", internal_name: "", lesson_count: 1, lessons: [{ id: "course-1192-lesson-7", source_lesson_id: "7", external_class_id: "course:1192", title: "Aula 1" }] }];
const stamp = (ago = 0) => new Date(Date.now() - ago).toISOString();
const shareCatalog = (ago = 0) => {
  for (const course of courses) mock.docs.set(`kodland_catalog/${course.id}`, { ...course, checked_at: stamp(ago), updated_by: "other" });
  mock.docs.set("users/a/kodland_catalog_index/assigned", { course_ids: courses.map(course => course.id), checked_at: stamp(ago) });
};
beforeEach(() => { mock.uid = "a"; mock.state = { active: false, collections: { kodland_groups: [{ id: "existing-group" }] } }; mock.request.mockReset(); mock.docs.clear(); mock.reads = 0; mock.failFirestore = false; vi.spyOn(console, "warn").mockImplementation(() => undefined); });

it("caches course metadata locally, publishes the shared catalog and the tutor's list, without touching groups", async () => {
  mock.request.mockResolvedValue({ courses });
  expect(await kodlandCourseCatalogApi.refresh("fixture", "fixture")).toEqual(courses);
  expect(mock.state.active).toBe(false);
  expect(mock.state.collections.kodland_groups).toEqual([{ id: "existing-group" }]);
  expect(await kodlandCourseCatalogApi.get()).toEqual(courses);
  expect(mock.docs.get("kodland_catalog/1192")).toMatchObject({ id: "1192", name: "Roblox", updated_by: "a" });
  expect(mock.docs.get("users/a/kodland_catalog_index/assigned")).toMatchObject({ course_ids: ["1192"] });
});
it("reuses a fresh shared catalog instead of consulting Kodland, and asks Kodland when it is stale", async () => {
  shareCatalog();
  mock.request.mockResolvedValue({ courses });
  expect(await kodlandCourseCatalogApi.refresh("fixture", "fixture", false)).toEqual(courses);
  expect(mock.request).not.toHaveBeenCalled();
  expect(mock.state.collections.kodland_course_catalog).toEqual(courses);
  mock.state.collections.kodland_catalog_metadata = [{ id: "catalog", checked_at: stamp(25 * 3600000) }];
  shareCatalog(sharedCatalogTtl + 1000);
  await kodlandCourseCatalogApi.refresh("fixture", "fixture", false);
  expect(mock.request).toHaveBeenCalledOnce();
});
it("keeps the last catalog when the request fails, refuses a late response after changing accounts, and tolerates Firestore failures", async () => {
  mock.state.collections.kodland_course_catalog = [{ id: "1192", lessons: [] }];
  mock.request.mockRejectedValueOnce(new Error("offline"));
  await expect(kodlandCourseCatalogApi.refresh("fixture", "fixture")).rejects.toThrow("offline");
  expect(mock.state.collections.kodland_course_catalog).toEqual([{ id: "1192", lessons: [] }]);
  mock.request.mockImplementationOnce(async () => { mock.uid = "b"; return { courses: [] }; });
  await expect(kodlandCourseCatalogApi.refresh("fixture", "fixture")).rejects.toThrow("conta conectada mudou");
  expect(mock.state.collections.kodland_course_catalog).toEqual([{ id: "1192", lessons: [] }]);
  mock.uid = "a"; mock.failFirestore = true; mock.request.mockResolvedValue({ courses });
  expect(await kodlandCourseCatalogApi.refresh("fixture", "fixture", false)).toEqual(courses);
  expect(mock.state.collections.kodland_course_catalog).toEqual(courses);
});
it("shares concurrent catalog requests, reuses a daily local cache and allows explicit refresh", async () => {
  mock.request.mockResolvedValue({ courses });
  await Promise.all([kodlandCourseCatalogApi.refresh("fixture", "fixture", false), kodlandCourseCatalogApi.refresh("fixture", "fixture", false)]);
  expect(mock.request).toHaveBeenCalledOnce();
  await kodlandCourseCatalogApi.refresh("fixture", "fixture", false); expect(mock.request).toHaveBeenCalledOnce();
  await kodlandCourseCatalogApi.refresh("fixture", "fixture", true); expect(mock.request).toHaveBeenCalledTimes(2);
  mock.state.collections.kodland_catalog_metadata = [{ id: "catalog", checked_at: stamp(25 * 3600000) }];
  await kodlandCourseCatalogApi.refresh("fixture", "fixture", false); expect(mock.request).toHaveBeenCalledTimes(2); // shared catalog is still fresh
  mock.docs.clear(); mock.state.collections.kodland_catalog_metadata = [{ id: "catalog", checked_at: stamp(25 * 3600000) }];
  await kodlandCourseCatalogApi.refresh("fixture", "fixture", false); expect(mock.request).toHaveBeenCalledTimes(3);
});
it("writes loaded materials to the shared course so other tutors reuse the links", async () => {
  mock.state.collections.kodland_course_catalog = structuredClone(courses);
  mock.request.mockResolvedValue({ material: { materials_status: "ready", slides_url: "https://slides.example.test/1" } });
  const lesson = courses[0].lessons[0];
  const updated = await kodlandCourseCatalogApi.materials({ id: lesson.id, external_class_id: lesson.external_class_id, source_lesson_id: lesson.source_lesson_id }, "fixture", "fixture");
  expect(updated).toMatchObject({ materials_status: "ready", slides_url: "https://slides.example.test/1" });
  expect((mock.docs.get("kodland_catalog/1192")?.lessons as Array<Record<string, unknown>>)[0]).toMatchObject({ slides_url: "https://slides.example.test/1" });
});
