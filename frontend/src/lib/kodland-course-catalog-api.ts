import { doc, getDoc, setDoc, writeBatch } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "./firebase";
import { readKodlandBrowser, updateKodlandBrowser, type BrowserRow } from "./kodland-browser-cache";
import { requestKodlandJson } from "./kodland-sync-client";
import { mergeCourseCatalog, type KodlandCatalogCourse } from "./kodland-course-catalog";
import type { KodlandLesson } from "./kodland-lessons";

const refreshing = new Map<string, Promise<KodlandCatalogCourse[]>>();
/** The browser copy is reused for a day; the shared Firestore catalog for two weeks; Kodland only after that or on demand. */
const localTtl = 24 * 3600000;
export const sharedCatalogTtl = 14 * 24 * 3600000;
const collection = "kodland_course_catalog";
/** Course content is the same for every tutor, so it is stored once; each tutor keeps only the list of courses assigned to them. */
export const sharedCatalogCollection = "kodland_catalog";
const assignedIndex = "kodland_catalog_index";
function owner() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Entre novamente para consultar os cursos.");
  return { user, active: () => getFirebaseAuth().currentUser?.uid === user.uid };
}
const fresh = (value: unknown, ttl: number, now = Date.now()) => { const at = Date.parse(String(value ?? "")); return Number.isFinite(at) && at <= now && now - at < ttl; };
// Firestore rejects undefined; catalog lessons legitimately omit optional fields.
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const validCourse = (value: unknown, id: string): value is KodlandCatalogCourse & { checked_at?: string } => {
  const course = value as Record<string, unknown> | undefined;
  return Boolean(course && course.id === id && typeof course.name === "string" && Array.isArray(course.lessons));
};

/** Null means "not available or stale": the caller decides whether to ask Kodland. Never throws. */
async function readSharedCatalog(uid: string): Promise<KodlandCatalogCourse[] | null> {
  try {
    const db = getFirebaseDb();
    const index = (await getDoc(doc(db, "users", uid, assignedIndex, "assigned"))).data();
    const ids = Array.isArray(index?.course_ids) ? index!.course_ids.filter((id: unknown): id is string => typeof id === "string" && /^[\w-]+$/.test(id)) : null;
    if (!ids || !fresh(index?.checked_at, sharedCatalogTtl)) return null;
    const snapshots = await Promise.all(ids.map(id => getDoc(doc(db, sharedCatalogCollection, id))));
    const courses: KodlandCatalogCourse[] = [];
    for (const [position, snapshot] of snapshots.entries()) {
      const data = snapshot.data();
      if (!validCourse(data, ids[position]) || !fresh(data.checked_at, sharedCatalogTtl)) return null;
      courses.push({ id: data.id, name: data.name, internal_name: String(data.internal_name ?? ""), lesson_count: Number(data.lesson_count ?? data.lessons.length), lessons: data.lessons });
    }
    return courses;
  } catch { return null; }
}
/** Best effort: the browser copy is already saved, so a Firestore failure only costs a later Kodland consultation. */
async function writeSharedCatalog(uid: string, courses: KodlandCatalogCourse[]): Promise<void> {
  try {
    const db = getFirebaseDb(), checkedAt = new Date().toISOString();
    const batch = writeBatch(db);
    for (const course of courses) batch.set(doc(db, sharedCatalogCollection, course.id), plain({ ...course, checked_at: checkedAt, updated_by: uid }));
    batch.set(doc(db, "users", uid, assignedIndex, "assigned"), { course_ids: courses.map(course => course.id), checked_at: checkedAt });
    await batch.commit();
  } catch (error) { console.warn("[kodland-catalog] shared catalog not saved", error instanceof Error ? error.message : error); }
}
async function saveLocalCatalog(account: ReturnType<typeof owner>, incoming: KodlandCatalogCourse[]): Promise<KodlandCatalogCourse[]> {
  let courses: KodlandCatalogCourse[] = [];
  await updateKodlandBrowser(account.user.uid, state => {
    courses = mergeCourseCatalog(incoming, (state.collections[collection] ?? []) as unknown as KodlandCatalogCourse[]);
    state.collections[collection] = courses as unknown as BrowserRow[];
    state.collections.kodland_catalog_metadata = [{ id: "catalog", checked_at: new Date().toISOString() }];
  }, account.active);
  return courses;
}

/** Auxiliary cache per account; it never creates groups, agenda rows or financial records. */
export const kodlandCourseCatalogApi = {
  get: async (): Promise<KodlandCatalogCourse[]> => {
    const account = owner();
    const cached = await readKodlandBrowser(account.user.uid);
    if (!account.active()) throw new Error("A conta conectada mudou.");
    return (cached?.collections[collection] ?? []) as unknown as KodlandCatalogCourse[];
  },
  refresh: async (username: string, password: string, force = true): Promise<KodlandCatalogCourse[]> => {
    const account = owner();
    const pending = refreshing.get(account.user.uid);
    if (pending) return pending;
    const request = (async () => {
    const cached = await readKodlandBrowser(account.user.uid);
    if (!account.active()) throw new Error("A conta conectada mudou.");
    if (!force) {
      if (fresh(cached?.collections.kodland_catalog_metadata?.[0]?.checked_at, localTtl) && cached?.collections[collection]) return cached.collections[collection] as unknown as KodlandCatalogCourse[];
      const shared = await readSharedCatalog(account.user.uid);
      if (!account.active()) throw new Error("A conta conectada mudou.");
      if (shared) return saveLocalCatalog(account, shared);
    }
    const response = await requestKodlandJson<{ courses: KodlandCatalogCourse[] }>({ username, password, mode: "courses" }, () => account.user.getIdToken(), crypto.randomUUID());
    if (!Array.isArray(response.courses)) throw new Error("A Kodland não retornou o catálogo de cursos.");
    const courses = await saveLocalCatalog(account, response.courses);
    await writeSharedCatalog(account.user.uid, courses);
    return courses;
    })();
    refreshing.set(account.user.uid, request);
    try { return await request; }
    finally { if (refreshing.get(account.user.uid) === request) refreshing.delete(account.user.uid); }
  },
  materials: async (lesson: Pick<KodlandLesson, "id" | "external_class_id" | "source_lesson_id">, username: string, password: string): Promise<KodlandLesson> => {
    const account = owner();
    const cached = await readKodlandBrowser(account.user.uid);
    if (!account.active()) throw new Error("A conta conectada mudou.");
    const source = ((cached?.collections[collection] ?? []) as unknown as KodlandCatalogCourse[]).flatMap(course => course.lessons).find(item => item.id === lesson.id && item.external_class_id === lesson.external_class_id);
    if (!source) throw new Error("Atualize o catálogo antes de carregar os materiais deste curso.");
    const response = await requestKodlandJson<{ material: Partial<KodlandLesson> }>({ username, password, mode: "materials", group_id: lesson.external_class_id, source_lesson_id: lesson.source_lesson_id }, () => account.user.getIdToken(), crypto.randomUUID());
    if (!response.material || !["ready", "empty"].includes(response.material.materials_status ?? "")) throw new Error("Não foi possível carregar os materiais do curso.");
    const updated = { ...source, ...response.material, id: lesson.id, external_class_id: lesson.external_class_id };
    let course: KodlandCatalogCourse | undefined;
    await updateKodlandBrowser(account.user.uid, state => {
      const courses = (state.collections[collection] ?? []) as unknown as KodlandCatalogCourse[];
      const next = courses.map(item => ({ ...item, lessons: item.lessons.map(entry => entry.id === lesson.id ? updated : entry) }));
      course = next.find(item => item.lessons.some(entry => entry.id === lesson.id));
      state.collections[collection] = next as unknown as BrowserRow[];
    }, account.active);
    // Materials belong to the course, so other tutors reuse the links instead of asking Kodland again.
    if (course) {
      try { await setDoc(doc(getFirebaseDb(), sharedCatalogCollection, course.id), plain({ lessons: course.lessons, updated_by: account.user.uid }), { merge: true }); }
      catch (error) { console.warn("[kodland-catalog] shared materials not saved", error instanceof Error ? error.message : error); }
    }
    return updated;
  },
};
