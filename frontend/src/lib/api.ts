import { syncedCollectionsChanged } from "./synced-collections";
import { manualGradingFields, manualGradingForEdit, type ManualGradingFields } from "./manual-grading";
import { AccountReadCache } from "./account-read-cache";
import { activityRowInScope, markRefreshed, refreshStamp, type ActivityWindow } from "./automatic-refresh-cache";
import { nextMonthPayroll, type NextMonthPayroll } from "./next-month-payroll";
import { studentLessonCreditsPatch, studentProfileUpdates } from "@/lib/student-profile";
import { sanitizeKodlandStudentRecord, sanitizeManualStudentRecord } from "@/lib/student-privacy";
import { publishTutorPreferencesChanged, subscribeTutorPreferencesChanged } from "./tutor-preference-events";
import { occurrenceTimes } from "./sync-policy";
import { getSyncCoordinator, type SyncExecutionContext } from "./sync-coordinator";
import { publishSyncDataChanged, subscribeSyncDataChanged, kodlandSyncDomains, type SyncDataDomain } from "./sync-events";
import { scopedOccurrenceKey, scopedOccurrence, validClassroomUrl, type KodlandScopedRequest, type KodlandScopedPayload, type KodlandScopedResult } from "./kodland-scoped-sync";
import { latestKodlandLessons } from "./kodland-sync-policy";
import { kodlandStoragePolicy } from "./kodland-storage-policy";
import { readKodlandBrowser, readKodlandBrowserRows, updateKodlandBrowser, type BrowserRow } from "./kodland-browser-cache";
import { kodlandDocumentChanged } from "./kodland-write-diff";
import { requestKodlandJson, readKodlandLocal, KodlandSyncReadTimeout } from "./kodland-sync-client";
import { observeOperation } from "./operation-log-client";
import { KodlandAutoSyncBusyError, withKodlandSyncLock, withKodlandAutoSyncLock, withKodlandManualPriority } from "./kodland-sync-lock";
import { validateTaskCard, validateTaskLists } from "@/lib/task-board";
import { assertTaskBoardReadyForDataChange, clearTaskBoardLocalState, withTaskBoardDataChange } from "@/lib/task-board-store";
import {
  collection,
  deleteDoc as firestoreDeleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction as firestoreRunTransaction,
  setDoc as firestoreSetDoc,
  updateDoc as firestoreUpdateDoc,
  writeBatch as firestoreWriteBatch,
  where,
} from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase";
import { reauthenticateWithFirebase } from "@/lib/firebase-auth";
import {
  customHolidayDocumentId,
  type CustomHoliday,
  type FinancialOverrideStatus,
  resolveFinancialStatus,
} from "@/lib/holidays";
import type { KodlandLesson } from "@/lib/kodland-lessons";
import type { PayrollPeriod } from "@/lib/kodland-payroll";
import { isHttpUrl, manualActivityNotificationFields, type ManualActivityNotificationFields, type ManualActivity, type ManualLessonContent } from "@/lib/manual-pedagogy";
import { validateNotificationSettings } from "@/lib/student-notification-rules";
import { validateKodlandTaskProgress, type KodlandTaskProgress } from "@/lib/kodland-task-progress";
import { validateNotificationCase, notifyStudentNotificationsChanged } from "@/lib/student-notification-store";
import { manualCourseLessons, type ManualCourse } from "@/lib/manual-courses";
import {
  defaultTutorPreferences,
  occurrenceHorizon,
  planManualOccurrences,
  type ManualAttendance,
  type ManualAvailability,
  type ManualOccurrence,
  type TutorPreferences,
} from "@/lib/manual-operations";
import {
  KodlandSyncPersistenceError,
  readKodlandSyncResponse,
} from "@/lib/kodland-sync-response";
import {
  effectiveHourlyRate,
  generateRecurringOccurrences,
  lessonValueCents,
  nextMonthPaymentDate,
  saoPauloLocalTimestamp,
  type RatePeriod,
  type RecurringClass,
  type WeeklySlot,
} from "@/lib/teaching-finance";
import {
  effectivePaymentDay,
  reconcileWeeklySlots,
  tomorrowCivilDate,
  validateManualClassInput,
  type KodlandClassSettings,
  type ManualClass,
  type ManualClassGroup,
  type ManualClassGroupInput,
  type ManualClassInput,
  type ManualStudent,
  type ManualStudentInput,
  type PaymentDayPeriod,
} from "@/lib/manual-teaching";

export type User = { id: string; name: string; email: string };
export type DashboardLesson = {
  source?: "kodland_payroll" | "kodland_local";
  payroll_status?: string;
  payroll_flags?: string[];
  payroll_kind?: string;
  id: string;
  class_id: string | null;
  class_name_snapshot: string;
  number: number;
  lesson_date: string;
  student: string;
  type: string;
  duration_minutes: number;
  hourly_rate_cents: number;
  period: string;
  payment_date: string;
  value_cents: number;
  status: string;
  financial_status?: string;
  financial_source_id?: string;
  holiday?: { date: string; name: string; source: "NATIONAL" | "CUSTOM" };
};
export type DashboardPayment = {
  adjustment_total_cents?: number;
  payroll?: { period_id: string; teacher_id: string; official_cents: number; local_cents: number; difference_cents: number; earned_cents: number; projected_cents: number; approval_status: string; synced_at: string; applied: boolean; received_locked: boolean }[];
  payment_date: string;
  period: string;
  lesson_count: number;
  normal_count: number;
  extra_count: number;
  normal_total_cents: number;
  extra_total_cents: number;
  total_cents: number;
  status: string;
  lessons: DashboardLesson[];
};
export type DashboardProgress = {
  class_id: string;
  name: string;
  lesson_count: number;
  completed: number;
  remaining: number;
  percent: number;
};
export type DashboardResponse = {
  next_month_forecast?: NextMonthPayroll;
  today: string;
  earned_cents: number;
  received_cents: number;
  normal_lessons: number;
  extra_lessons: number;
  normal_earned_cents: number;
  extra_earned_cents: number;
  planned_cents: number;
  future_lessons: number;
  total_planned_cents: number;
  total_lessons: number;
  last_payment: DashboardPayment | null;
  next_payment: DashboardPayment | null;
  payments: DashboardPayment[];
  progress: DashboardProgress[];
};
export type ClassRecord = {
  id: string;
  name: string;
  week_day: number;
  start_time: string;
  first_lesson_date: string;
  lesson_count: number;
  duration_minutes: number;
  hourly_rate_cents: number;
  active: boolean;
  schedule_slots?: WeeklySlot[];
  rate_history?: RatePeriod[];
  payment_day?: number;
  end_date?: string | null;
};
export type ClassPayload = Omit<ClassRecord, "id" | "active">;
export type Lesson = DashboardLesson & {
  active: boolean;
  canceled: boolean;
  note: string;
};
export type LessonList = {
  items: Lesson[];
  total: number;
  page: number;
  page_size: number;
};
export type ExtraLessonPayload = {
  student: string;
  lesson_date: string;
  duration_minutes: number;
  hourly_rate_cents: number;
  note: string;
};
export type LessonFilters = {
  type?: "NORMAL" | "EXTRA";
  status?: "ACTIVE" | "CANCELED" | "COMPLETED" | "FUTURE";
  from?: string;
  to?: string;
  page?: number;
  page_size?: number;
};
export type PaymentDetail = DashboardPayment & {
  received_at: string | null;
  confirmation_note: string | null;
};
export type ImportReport = {
  payroll_period_count?: number;
  task_card_count?: number;
  export_id: string;
  already_imported: boolean;
  class_count: number;
  lesson_count: number;
  payment_confirmation_count: number;
  total_cents: number;
  imported_at: string | null;
  pedagogical_group_count: number;
  pedagogical_student_count: number;
  pedagogical_review_count: number;
  pedagogical_lesson_count: number;
  manual_student_count: number;
  manual_class_group_count: number;
  manual_class_count: number;
  manual_lesson_count: number;
  manual_activity_count: number;
  manual_course_count: number;
  manual_occurrence_count: number;
  manual_attendance_count: number;
  manual_availability_count: number;
};
export type DataExport = {
  schema_version: "4.0";
  task_cards?: unknown[];
  task_settings?: unknown[];
  notification_settings?: unknown[];
  notification_cases?: unknown[];
  kodland_task_progress?: unknown[];
  kodland_payroll_periods?: unknown[];
  kodland_payroll_sync?: unknown[];
  kodland_payroll_settings?: unknown[];
  exported_at: string;
  user: User;
  classes: unknown[];
  lessons: unknown[];
  payment_confirmations: unknown[];
  /** Optional so backups created before the pedagogical snapshot existed remain valid. */
  kodland_groups?: unknown[];
  kodland_students?: unknown[];
  kodland_reviews?: unknown[];
  kodland_attendance?: unknown[];
  kodland_lessons?: unknown[];
  kodland_extra_lessons?: unknown[];
  kodland_availability?: unknown[];
  imported_courses?: unknown[];
  imported_course_lessons?: unknown[];
  manual_students: unknown[];
  manual_class_groups: unknown[];
  manual_classes: unknown[];
  manual_lesson_content: unknown[];
  manual_activities: unknown[];
  manual_courses: unknown[];
  manual_occurrences: unknown[];
  manual_attendance: unknown[];
  manual_availability: unknown[];
  tutor_preferences: Record<string, unknown> | null;
  teaching_settings: Record<string, unknown> | null;
  kodland_class_settings: unknown[];
  kodland_financial_overrides: unknown[];
  holidays: unknown[];
  lesson_notes: unknown[];
  tutorials: unknown[];
};
export type KodlandGroup = {
  id: string;
  external_id: string;
  title: string;
  course_id?: string;
  course_name: string;
  student_count: number;
  start_date: string;
  next_lesson_date: string;
  next_lesson_number?: number;
  next_lesson_id?: string;
  next_lesson_title?: string;
  next_lesson_url?: string;
  archived: boolean;
  local_class_id: string | null;
  created_at: string;
};
export type KodlandStudent = {
  /** Global DEFAULT_LESSON wallet, not a balance restricted to this class/course. */
  lesson_credits_remaining?: number | null;
  lesson_credits_updated_at?: string;
  id: string;
  external_id: string;
  name: string;
  /** @deprecated Legacy snapshots may contain this field; new records omit it. */
  email?: string;
  phone: string;
  student_phone?: string;
  status: string;
  progress_summary: string;
  /** @deprecated Legacy snapshots may contain this field; new records omit it. */
  profile_url?: string;
  external_class_id: string;
  external_class_name: string;
  /** @deprecated Legacy snapshots may contain these fields; new records omit them. */
  local_note?: string;
  guardian_name?: string;
  guardian_relationship?: string;
  guardian_phone?: string;
  guardian_email?: string;
  guardian_note?: string;
  hidden: boolean;
  created_at: string;
};
export type KodlandReview = {
  id: string;
  external_class_id: string;
  external_class_name: string;
  external_student_id: string;
  student_name: string;
  lesson_id: string;
  lesson_number: number;
  lesson_title: string;
  module_number: string;
  task_id: string;
  task_number: number;
  task_title: string;
  status_key: string;
  status_label: string;
  correction_url: string;
  created_at: string;
};
export type KodlandAttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "UNKNOWN";
export type KodlandAttendance = {
  id: string;
  external_class_id: string;
  external_class_name: string;
  external_student_id: string;
  student_name: string;
  lesson_id: string;
  lesson_title: string;
  lesson_date: string;
  start_time: string;
  status: KodlandAttendanceStatus;
  recording_url?: string;
  created_at?: string;
};
export type KodlandExtraLesson = {
  id: string;
  external_student_id: string;
  student_name: string;
  external_class_id: string;
  external_class_name: string;
  request_id?: string;
  recording_booking_id?: string;
  lesson_date: string;
  start_time: string;
  end_time: string;
  status: string;
  completed: boolean;
  manual_status?: KodlandExtraManualStatus;
  created_at: string;
  final_checked_at?: string;
  recording_url?: string;
  call_url?: string;
  call_occurrence_key?: string;
  call_checked_at?: string;
  call_expires_at?: string;
};
export type KodlandExtraManualStatus = "PENDING" | "ACCOUNTED" | "DONE";
export type KodlandSyncMode =
  | "essential"
  | "schedule"
  | "corrections"
  | "profiles"
  | "classroom";
export type KodlandSyncResult = {
  group_count: number;
  student_count: number;
  review_count: number;
  lesson_count: number;
  extra_lesson_count: number;
  material_count?: number;
  attendance_count?: number;
  progress_count?: number;
  payroll_warning?: string;
  storage?: "browser" | "firebase";
  group_ids?: string[];
};
type KodlandSyncOptions = {
  assertActive?: () => void;
  onProgress?: (message: string, reference?: string) => void;
  refreshSchedule?: boolean;
  correctionGroupIds?: string[];
  profileStudentIds?: string[];
  activityWindows?: Record<string, ActivityWindow>;
  followupScope?: "activities" | "attendance";
  automatic?: boolean;
  storage?: "browser" | "firebase";
};
export type KodlandAvailability = {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  created_at: string;
};
export type ImportedCourse = {
  id: string;
  name: string;
  lesson_count: number;
  source: "course_import";
  imported_at: string;
  updated_at: string;
  created_at: string;
};
export type ImportedCourseLesson = {
  id: string;
  course_id: string;
  source_lesson_id: string;
  source: "course_import";
  lesson_number: number;
  title: string;
  module_number: string;
  external_url: string;
  slides_url: string;
  guide_url: string;
  homework_url: string;
  homework_title: string;
  classroom_tasks: Array<{ title: string; url: string }>;
  created_at: string;
  updated_at: string;
};
export type CourseImportInput = {
  courseId: "roblox" | "scratch" | "python";
  username: string;
  password: string;
};
export type CourseImportOption = {
  id: CourseImportInput["courseId"];
  name: string;
  available: boolean;
};
export type CourseImportResult = {
  course: Pick<ImportedCourse, "id" | "name" | "lesson_count">;
  lessons: Array<
    Omit<ImportedCourseLesson, "id" | "course_id" | "source" | "source_lesson_id" | "created_at" | "updated_at">
    & { id: string }
  >;
};
export type { KodlandLesson } from "@/lib/kodland-lessons";
type KodlandSnapshot = {
  ranking?: KodlandScopedPayload["ranking"];
  task_progress?: KodlandTaskProgress[];
  groups: Omit<KodlandGroup, "id" | "local_class_id" | "created_at">[];
  students: Omit<KodlandStudent, "local_note" | "hidden" | "created_at">[];
  reviews: Omit<KodlandReview, "created_at">[];
  attendance?: Omit<KodlandAttendance, "created_at">[];
  lessons: Omit<KodlandLesson, "created_at">[];
  extra_lessons: Omit<KodlandExtraLesson, "created_at">[];
  availability: Omit<KodlandAvailability, "created_at">[];
  review_group_ids?: string[];
  review_lesson_ids?: Record<string, string[]>;
  attendance_group_ids?: string[];
  extra_lessons_synced?: boolean;
  extra_lessons_complete?: boolean;
  availability_synced?: boolean;
};

type KodlandMaterial = {
  group_id: string;
  source_lesson_id: string;
  materials_status: "ready" | "empty";
  slides_url: string;
  guide_url: string;
  homework_url: string;
  homework_title: string;
  classroom_tasks: KodlandLesson["classroom_tasks"];
};

type KodlandMaterialRequest = Pick<
  KodlandMaterial,
  "group_id" | "source_lesson_id"
>;

const KODLAND_MATERIAL_BATCH_SIZE = 4;

export const kodlandLessonDocumentId = (lesson: {
  id: string;
  external_class_id: string;
}) => `group-${lesson.external_class_id}-lesson-${lesson.id}`;

const hasKodlandMaterials = (lesson: Partial<KodlandLesson>) => Boolean(
  lesson.slides_url || lesson.guide_url || lesson.homework_url || lesson.classroom_tasks?.length,
);

type SavedOccurrence = { id?: string; external_class_id?: string; source_lesson_id?: string; external_student_id?: string; recording_booking_id?: string; lesson_date?: string; start_time?: string; end_time?: string; recording_url?: string; call_url?: string; call_occurrence_key?: string; call_checked_at?: string; call_expires_at?: string };
/** Operational links belong to an occurrence, not merely to a recurring lesson/group ID. */
const sameSavedOccurrence = (incoming: SavedOccurrence, previous?: SavedOccurrence): boolean => {
  if (!previous) return false;
  const source = (item: SavedOccurrence) => {
    if (item.source_lesson_id) return item.source_lesson_id;
    const prefix = item.external_class_id ? `group-${item.external_class_id}-lesson-` : "";
    return prefix && item.id?.startsWith(prefix) ? item.id.slice(prefix.length) : item.id ?? "";
  };
  if (!source(incoming) || source(incoming) !== source(previous)) return false;
  const day = (value?: string) => value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
  const time = (value?: string) => value?.match(/(?:^|T)(\d{2}:\d{2}(?::\d{2})?)/)?.[1]?.slice(0, 5) ?? "";
  if (!day(incoming.lesson_date) || !time(incoming.start_time)) return false;
  for (const field of ["external_class_id", "source_lesson_id", "external_student_id", "recording_booking_id"] as const) {
    if (incoming[field] && previous[field] && incoming[field] !== previous[field]) return false;
  }
  return day(incoming.lesson_date) === day(previous.lesson_date) && time(incoming.start_time) === time(previous.start_time) && time(incoming.end_time) === time(previous.end_time);
};
const occurrenceCallState = (incoming: SavedOccurrence, previous?: SavedOccurrence) => {
  const saved = sameSavedOccurrence(incoming, previous) && validClassroomUrl(previous?.call_url) && previous?.call_occurrence_key ? previous : undefined;
  return { call_url: saved?.call_url ?? "", call_occurrence_key: saved?.call_occurrence_key ?? "", call_checked_at: saved?.call_checked_at ?? "", call_expires_at: saved?.call_expires_at ?? "" };
};

/** Keep manually managed and previously loaded data while the lightweight sync refreshes the timetable. */
export function mergeSyncedKodlandLesson(
  item: Omit<KodlandLesson, "created_at">,
  previous: Partial<KodlandLesson> | undefined,
  createdAt: string,
) {
  const sameSource = !previous?.source_lesson_id ||
    !item.source_lesson_id || previous.source_lesson_id === item.source_lesson_id;
  const preserved = sameSource ? previous : undefined;
  const sameOccurrence = sameSavedOccurrence(item, preserved);
  const previousMaterialsStatus = preserved?.materials_status ??
    (preserved && hasKodlandMaterials(preserved) ? "ready" : "pending");
  const materialStatus = previousMaterialsStatus === "ready" || previousMaterialsStatus === "empty"
    ? previousMaterialsStatus
    : item.materials_status ?? previousMaterialsStatus;
  return {
    ...item,
    id: kodlandLessonDocumentId(item),
    source_lesson_id: item.source_lesson_id || preserved?.source_lesson_id || "",
    materials_status: materialStatus,
    financial_status: String(previous?.financial_status ?? ""),
    recording_url: item.recording_url || (sameOccurrence ? preserved?.recording_url : "") || "",
    ...occurrenceCallState(item, preserved),
    external_url: item.external_url || preserved?.external_url || "",
    slides_url: item.slides_url || preserved?.slides_url || "",
    guide_url: item.guide_url || preserved?.guide_url || "",
    homework_url: item.homework_url || preserved?.homework_url || "",
    homework_title: item.homework_title || preserved?.homework_title || "",
    classroom_tasks: item.classroom_tasks?.length
      ? item.classroom_tasks : preserved?.classroom_tasks ?? [],
    created_at: String(previous?.created_at ?? createdAt),
  };
}

const scheduledKodlandSlot = (lesson: Partial<KodlandLesson>) => {
  const date = String(lesson.lesson_date ?? "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
  const time = String(lesson.start_time ?? "").match(/^\d{1,2}:\d{2}/)?.[0] ?? "";
  const group = String(lesson.external_class_id ?? "");
  return date && time && group ? `${group}:${date}:${time}` : "";
};

/** Removes a stale scheduled occurrence only when the current import confirms
 * another catalog lesson in exactly the same group, date and time slot. */
export function staleScheduledKodlandLessonIds(
  previous: Partial<KodlandLesson>[],
  incoming: KodlandLesson[],
) {
  const sourcesBySlot = new Map<string, Set<string>>();
  const incomingDocumentIds = new Set(incoming.map((lesson) => kodlandLessonDocumentId(lesson)));
  incoming.forEach((lesson) => {
    const slot = scheduledKodlandSlot(lesson);
    const source = String(lesson.source_lesson_id || lesson.id || "");
    if (!slot || !source) return;
    const sources = sourcesBySlot.get(slot) ?? new Set<string>();
    sources.add(source);
    sourcesBySlot.set(slot, sources);
  });
  return previous
    .filter((lesson) => {
      if (incomingDocumentIds.has(String(lesson.id))) return false;
      const slot = scheduledKodlandSlot(lesson);
      const source = String(lesson.source_lesson_id || lesson.id || "");
      const currentSources = sourcesBySlot.get(slot);
      return Boolean(slot && source && currentSources?.size && !currentSources.has(source));
    })
    .map((lesson) => String(lesson.id))
    .filter(Boolean);
}

export function mergeLoadedKodlandMaterials(
  previous: KodlandLesson,
  material: KodlandMaterial,
) {
  if (previous.external_class_id !== material.group_id ||
      previous.source_lesson_id !== material.source_lesson_id) {
    throw new Error("A aula mudou desde a última sincronização. Atualize a página e tente novamente.");
  }
  const retained = hasKodlandMaterials(previous);
  return {
    slides_url: material.slides_url || previous.slides_url || "",
    guide_url: material.guide_url || previous.guide_url || "",
    homework_url: material.homework_url || previous.homework_url || "",
    homework_title: material.homework_title || previous.homework_title || "",
    classroom_tasks: material.classroom_tasks.length
      ? material.classroom_tasks : previous.classroom_tasks ?? [],
    materials_status: material.materials_status === "empty" && retained ? "ready" : material.materials_status,
  };
}

const materialKey = (material: KodlandMaterialRequest) =>
  `${material.group_id}:${material.source_lesson_id}`;

async function requestKodlandMaterials(
  username: string,
  password: string,
  requested: KodlandMaterialRequest[],
  execution?: SyncExecutionContext,
): Promise<KodlandMaterial[]> {
  const requests = uniqueBy(
    requested.filter((item) => item.group_id && item.source_lesson_id),
    materialKey,
  );
  if (!requests.length) return [];
  if (requests.length > KODLAND_MATERIAL_BATCH_SIZE) {
    throw new Error("A sincronizaÃ§Ã£o de materiais excedeu o tamanho seguro do lote.");
  }
  execution?.assertCurrent();
  const owner = authUser();
  const syncId = crypto.randomUUID();
  const result = await requestKodlandJson<KodlandSnapshot & { material?: KodlandMaterial; materials?: KodlandMaterial[] }>(
    { username, password, mode: "materials", material_requests: requests }, () => owner.getIdToken(), syncId,
  );
  execution?.assertCurrent();
  const materials = Array.isArray(result.materials)
    ? result.materials
    : result.material
      ? [result.material]
      : [];
  const returned = uniqueBy(materials, materialKey);
  const expectedKeys = new Set(requests.map(materialKey));
  if (returned.length !== requests.length ||
      returned.some((material) => !expectedKeys.has(materialKey(material)))) {
    throw new Error("O servidor retornou materiais incompletos. Tente sincronizar novamente.");
  }
  return returned;
}
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Row = { id: string } & Record<string, unknown>;
type ImportPayload = Record<string, unknown>;

const authUser = () => {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new ApiError(401, "Faça login para continuar.");
  return user;
};
/** Bind an asynchronous operation to its initiating account, including writes after reads. */
async function forAccount<T>(userId: string, work: () => Promise<T>): Promise<T> {
  assertDataOwner(userId);
  const result = await work();
  assertDataOwner(userId);
  return result;
}
const ref = (name: string, userId = authUser().uid) =>
  collection(getFirebaseDb(), `users/${userId}/${name}`);

/**
 * Own-data collections are read by several components during one page mount and again on every
 * navigation. Share in-flight reads and keep a short-lived copy; every write issued through this
 * module and every cross-tab change event invalidates the account's entries.
 */
const ownRowsTtlMs = 30_000;
const ownRowsCache = new Map<string, { expires: number; promise: Promise<Row[]> }>();
function invalidateOwnRows(userId?: string): void {
  if (!userId) { ownRowsCache.clear(); return; }
  for (const key of [...ownRowsCache.keys()]) if (key.startsWith(`${userId}|`)) ownRowsCache.delete(key);
}
let ownRowsWindow: Window | undefined;
function watchOwnRows(): void {
  if (typeof window === "undefined" || ownRowsWindow === window || typeof window.addEventListener !== "function") return;
  ownRowsWindow = window;
  window.addEventListener("storage", event => { if (event.key?.startsWith("nexusclass")) invalidateOwnRows(); });
}
async function cachedOwnRows(userId: string, name: string, ordered: boolean): Promise<Row[]> {
  watchOwnRows();
  const key = `${userId}|${name}|${ordered ? "ordered" : "all"}`;
  const entry = ownRowsCache.get(key);
  if (entry && entry.expires > Date.now()) return entry.promise;
  const target = ordered ? query(ref(name, userId), orderBy("created_at")) : ref(name, userId);
  const promise = getDocs(target).then(snapshot => snapshot.docs.map(item => ({ ...(item.data() as Row), id: item.id })));
  const next = { expires: Number.POSITIVE_INFINITY, promise };
  ownRowsCache.set(key, next);
  promise.then(() => { if (ownRowsCache.get(key) === next) next.expires = Date.now() + ownRowsTtlMs; }, () => { if (ownRowsCache.get(key) === next) ownRowsCache.delete(key); });
  return promise;
}
const rows = async (name: string, remote = false): Promise<Row[]> => {
  const uid = authUser().uid;
  const cached = remote ? null : await readKodlandBrowserRows(uid, name);
  if (authUser().uid !== uid) throw new ApiError(401, "A conta conectada mudou.");
  return cached ?? cachedOwnRows(uid, name, true);
};
const allRows = async (name: string, userId = authUser().uid, remote = true): Promise<Row[]> => {
  const cached = remote ? null : await readKodlandBrowserRows(userId, name);
  if (authUser().uid !== userId) throw new ApiError(401, "A conta conectada mudou.");
  return cached ?? cachedOwnRows(userId, name, false);
};
// Writes go through these wrappers so cached reads never outlive a change made in this tab.
const setDoc: typeof firestoreSetDoc = async (...args: Parameters<typeof firestoreSetDoc>) => { try { return await firestoreSetDoc(...args); } finally { invalidateOwnRows(); } };
const updateDoc: typeof firestoreUpdateDoc = async (...args: Parameters<typeof firestoreUpdateDoc>) => { try { return await firestoreUpdateDoc(...args); } finally { invalidateOwnRows(); } };
const deleteDoc: typeof firestoreDeleteDoc = async (...args: Parameters<typeof firestoreDeleteDoc>) => { try { return await firestoreDeleteDoc(...args); } finally { invalidateOwnRows(); } };
const runTransaction = async <T,>(...args: Parameters<typeof firestoreRunTransaction<T>>): Promise<T> => { try { return await firestoreRunTransaction<T>(...args); } finally { invalidateOwnRows(); } };
const writeBatch: typeof firestoreWriteBatch = (...args: Parameters<typeof firestoreWriteBatch>) => {
  const batch = firestoreWriteBatch(...args);
  const commit = batch.commit.bind(batch);
  batch.commit = async () => { try { return await commit(); } finally { invalidateOwnRows(); } };
  return batch;
};
type FirebaseWriteBatch = ReturnType<typeof writeBatch>;
const uniqueBy = <T>(items: T[], key: (item: T) => string) => {
  const unique = new Map<string, T>();
  items.forEach((item) => unique.set(key(item), item));
  return [...unique.values()];
};
/** Firestore rejects undefined, while Kodland legitimately omits optional fields by account/course. */
const firestorePayload = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map((item) => firestorePayload(item)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, firestorePayload(item)]),
    ) as T;
  }
  return value;
};
const commitWrites = async (writes: Array<(batch: FirebaseWriteBatch) => void>, assertActive: () => void | Promise<void> = () => {}, options: { batchSize?: number; concurrency?: number; onProgress?: (confirmed: number, total: number) => void } = {}) => {
  // Firestore accepts at most 500 operations per batch. A pedagogical snapshot
  // can include hundreds of catalog lessons, reviews and old records. Commit a
  // few independent chunks together so a full synchronization does not pay one
  // complete network round trip per 400 documents.
  const batches: FirebaseWriteBatch[] = [];
  const batchSize = options.batchSize ?? 400;
  const sizes: number[] = [];
  let confirmed = 0;
  options.onProgress?.(0, writes.length);
  for (let index = 0; index < writes.length; index += batchSize) {
    const batch = writeBatch(getFirebaseDb());
    const chunk = writes.slice(index, index + batchSize);
    chunk.forEach((write) => write(batch));
    sizes.push(chunk.length);
    batches.push(batch);
  }
  let nextBatch = 0;
  const commitNext = async () => {
    while (nextBatch < batches.length) {
      const batchIndex = nextBatch++;
      let batch = batches[batchIndex];
      if (!batch) return;
      for (let attempt = 0; ; attempt += 1) {
        try {
          await assertActive();
          await batch.commit();
          break;
        } catch (error) {
          const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
          if (attempt >= 1 || !["unavailable", "deadline-exceeded", "aborted"].includes(code)) throw error;
          await new Promise<void>((resolve) => setTimeout(resolve, 350));
          assertActive();
          // A Firestore WriteBatch is single-use, including after a rejection.
          batch = writeBatch(getFirebaseDb());
          writes.slice(batchIndex * batchSize, (batchIndex + 1) * batchSize).forEach(write => write(batch!));
        }
      }
      confirmed += sizes[batchIndex];
      options.onProgress?.(confirmed, writes.length);
    }
  };
  const concurrency = Math.min(options.concurrency ?? 3, batches.length);
  const results = await Promise.allSettled(Array.from({ length: concurrency }, () => commitNext()));
  const failed = results.find(result => result.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
};
const firestoreFailure = (error: unknown) => {
  const code = typeof error === "object" && error && "code" in error
    ? String((error as { code?: unknown }).code ?? "unknown")
    : "unknown";
  if (code === "resource-exhausted") return { code, detail: "O Firebase informou limite de uso ou capacidade de gravação. Confira as cotas do Firestore no projeto antes de tentar novamente." };
  if (code === "permission-denied") {
    return { code, detail: "O NexusClass não teve permissão para salvar seus dados. Entre novamente e tente outra vez." };
  }
  if (code === "unavailable" || code === "deadline-exceeded") {
    return { code, detail: "O banco de dados ficou temporariamente indisponível. Aguarde alguns instantes e tente novamente." };
  }
  if (code === "invalid-argument" || code === "failed-precondition") {
    return { code, detail: "A resposta recebida contém dados incompatíveis. Tente novamente; se persistir, informe a referência ao suporte." };
  }
  return { code, detail: "Tente novamente ou informe a referência ao suporte." };
};
const isoToday = () => saoPauloLocalTimestamp().slice(0, 10);
const now = () => new Date().toISOString();
const publishFinancialChange = (uid: string, resourceId: string) => {
  if (getFirebaseAuth().currentUser?.uid !== uid) return;
  publishSyncDataChanged({ uid, scope: "payroll", domains: ["payments"], resourceId, revision: now(), completedAt: Date.now() });
};
const paymentDate = nextMonthPaymentDate;
const period = (value: string) => `${value.slice(5, 7)}/${value.slice(0, 4)}`;
const cents = (row: Row) => lessonValueCents(
  Number(row.duration_minutes ?? 0), Number(row.hourly_rate_cents ?? 0),
);
const isNonBillableFinancialStatus = (status: unknown) =>
  /substitu|replacement|feriado|holiday|cancel/i.test(String(status ?? ""));
const asLesson = (row: Row, today = isoToday()): Lesson => {
  const date = String(row.lesson_date);
  const financialStatus = String(row.financial_status ?? "");
  const canceled =
    Boolean(row.canceled) || isNonBillableFinancialStatus(financialStatus);
  const active = row.active !== false;
  const status =
    !active || canceled ? "CANCELED" : date <= today ? "COMPLETED" : "FUTURE";
  return {
    id: String(row.id),
    class_id: row.class_id ? String(row.class_id) : null,
    class_name_snapshot: String(row.class_name_snapshot ?? ""),
    number: Number(row.number ?? 1),
    lesson_date: date,
    student: String(row.student ?? ""),
    type: String(row.type ?? "NORMAL"),
    duration_minutes: Number(row.duration_minutes ?? 0),
    hourly_rate_cents: Number(row.hourly_rate_cents ?? 0),
    active,
    canceled,
    note: String(row.note ?? ""),
    period: period(date),
    payment_date: String(row.payment_date ?? paymentDate(date, Number(row.payment_day ?? 15))),
    value_cents: cents(row),
    status,
    financial_status: financialStatus,
    financial_source_id: row.financial_source_id
      ? String(row.financial_source_id)
      : undefined,
  };
};
export type CustomHolidayPayload = {
  date: string;
  name: string;
};
const paymentWasReceived = (row: Row | undefined) =>
  Boolean(row?.received_at) || String(row?.status ?? "") === "RECEIVED";
const reconcileExtraSyncState = (
  previousManualStatus: KodlandExtraManualStatus | undefined,
  platformCompleted: boolean,
  platformVerificationComplete: boolean,
) => {
  // "Pendente" is a local provisional choice: the next platform sync must be
  // able to confirm that the occurrence was conducted. A manually completed
  // extra remains protected as an explicit financial decision.
  const manual_status: KodlandExtraManualStatus | undefined = previousManualStatus === "ACCOUNTED"
    ? "DONE"
    : previousManualStatus === "PENDING"
      // Do not replace a human decision with an absence of provider data.
      // A confirmed completion remains enough to promote the lesson even if
      // an unrelated calendar source had a transient failure.
      ? platformCompleted || platformVerificationComplete ? undefined : "PENDING"
      : previousManualStatus;
  return {
    manual_status,
    completed: manual_status === "DONE" ? true : platformCompleted,
  };
};
/** Keep final verification and links only while the extra still denotes the same occurrence. */
export function mergeSyncedKodlandExtraLesson(item: Omit<KodlandExtraLesson, "created_at">, previous: Partial<KodlandExtraLesson> | undefined, createdAt: string, complete: boolean): KodlandExtraLesson & { updated_at: string } {
  const sameOccurrence = sameSavedOccurrence(item, previous);
  const state = reconcileExtraSyncState(previous?.manual_status, item.completed, complete);
  return { ...item, id: previous?.id ?? item.id, ...state,
    recording_url: item.recording_url || (sameOccurrence ? previous?.recording_url : "") || "",
    ...occurrenceCallState(item, previous),
    final_checked_at: sameOccurrence ? previous?.final_checked_at ?? "" : "",
    created_at: previous?.created_at ?? createdAt, updated_at: createdAt,
  };
}
const samePersistedExtra = (
  previous: Row,
  incoming: Omit<KodlandExtraLesson, "created_at">,
) => {
  if (String(previous.id) === incoming.id) return true;
  const previousRequestId = String(previous.request_id ?? "");
  if (previousRequestId && incoming.request_id) {
    return previousRequestId === incoming.request_id;
  }
  return Boolean(
    previous.external_student_id &&
      String(previous.external_student_id) === incoming.external_student_id &&
      String(previous.lesson_date ?? "") === incoming.lesson_date &&
      String(previous.start_time ?? "") === incoming.start_time,
  );
};
const shouldDeleteStaleExtra = (
  item: Row,
  incomingExtraIds: ReadonlySet<string>,
  platformVerificationComplete: boolean,
) =>
  platformVerificationComplete &&
  item.completed !== true &&
  !item.manual_status &&
  !incomingExtraIds.has(String(item.id));
const applyHolidayFinancialResolution = (
  lesson: Lesson,
  customHolidays: readonly CustomHoliday[],
  paymentReceived: boolean,
): Lesson => {
  const resolution = resolveFinancialStatus({
    lessonDate: lesson.lesson_date,
    financialStatus: lesson.financial_status,
    customHolidays,
    paymentReceived,
  });
  // Received competencies are a historical record: automatic calendar changes
  // must not alter their persisted financial result.
  if (paymentReceived) return lesson;
  const canceled = lesson.canceled || !resolution.isBillable;
  return {
    ...lesson,
    active: lesson.active && !canceled,
    canceled,
    status: !lesson.active || canceled ? "CANCELED" : lesson.status,
    financial_status: resolution.financialStatus || lesson.financial_status,
    holiday: resolution.holiday ?? undefined,
  };
};
const dateOnly = (value: unknown) => {
  const match = String(value ?? "").match(/^\d{4}-\d{2}-\d{2}/);
  return match?.[0] ?? "";
};
const minutesFromTime = (value: unknown) => {
  const match = String(value ?? "").match(/(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const rateHistory = (value: unknown): RatePeriod[] =>
  Array.isArray(value) ? value as RatePeriod[] : [];
const courseDuration = (value: unknown) =>
  Number(String(value ?? "").match(/\[(\d+)\s*min\]/i)?.[1] ?? 90);
const courseLessonCount = (value: unknown) =>
  Number(String(value ?? "").match(/\[(\d+)\s*L\]/i)?.[1] ?? 0);

/**
 * Kodland groups are paid per scheduled meeting. Their schedule is imported
 * separately from manually registered lessons, so turn it into read-only
 * financial lessons at dashboard time instead of asking the teacher to enter
 * the same appointments twice.
 */
const kodlandFinancialLessons = (
  groups: Row[],
  scheduled: Row[],
  localClasses: Row[],
  today: string,
  financialOverrides: Row[] = [],
  defaultRateHistory: RatePeriod[] = [],
  kodlandSettings: Row[] = [],
): Lesson[] => {
  const settingsByGroup = new Map(kodlandSettings.map((item) => [String(item.id), item]));
  const overrideStatusByLessonId = new Map(
    financialOverrides.map((item) => [
      String(item.financial_lesson_id ?? ""),
      String(item.financial_status ?? ""),
    ]),
  );
  const activeGroups = groups.filter(
    (group) =>
      !Boolean(group.archived) &&
      !localClasses.some(
        (item) => String(item.id) === String(group.local_class_id),
      ),
  );
  const byGroup = new Map(
    activeGroups.map((group) => {
      const groupId = String(group.external_id ?? group.id);
      const settings = settingsByGroup.get(groupId);
      return [groupId, settings ? {
        ...group,
        rate_history: rateHistory(settings.rate_history).length
          ? rateHistory(settings.rate_history) : rateHistory(group.rate_history),
      } : group] as const;
    }),
  );
  const byGroupAndDate = new Map<string, Row[]>();
  scheduled.forEach((item) => {
    const groupId = String(item.external_class_id ?? "");
    const lessonDate = dateOnly(item.lesson_date);
    if (!byGroup.has(groupId) || !lessonDate) return;
    const key = `${groupId}:${lessonDate}`;
    byGroupAndDate.set(key, [...(byGroupAndDate.get(key) ?? []), item]);
  });
  const toFinancialLesson = (
    group: Row,
    groupId: string,
    lessonDate: string,
    number: number,
    event?: Row,
  ) => {
    const financialLessonId = event
      ? `kodland-${groupId}-${String(event.id)}`
      : `kodland-${groupId}-forecast-${number}`;
    const financialStatus =
      overrideStatusByLessonId.get(financialLessonId) ??
      String(event?.financial_status ?? event?.status ?? "");
    const start = minutesFromTime(event?.start_time);
    const end = minutesFromTime(event?.end_time);
    const duration =
      start !== null && end !== null && end > start
        ? end - start
        : courseDuration(group.course_name);
    return asLesson(
      {
        id: financialLessonId,
        class_id: `kodland:${groupId}`,
        class_name_snapshot: String(group.title),
        number: Number(event?.lesson_number ?? number),
        lesson_date: lessonDate,
        student: "",
        type: "NORMAL",
        duration_minutes: duration,
        hourly_rate_cents: effectiveHourlyRate(
          lessonDate,
          group.hourly_rate_cents == null ? null : Number(group.hourly_rate_cents),
          rateHistory(group.rate_history),
          defaultRateHistory,
          3000,
          String(event?.start_time ?? group.start_time ?? "00:00").slice(0, 5),
        ),
        payment_day: effectivePaymentDay(
          lessonDate,
          (settingsByGroup.get(groupId)?.payment_day_history ?? []) as PaymentDayPeriod[],
          Number(group.payment_day ?? 15),
        ),
        active: true,
        canceled: false,
        financial_status: financialStatus,
        financial_source_id: event ? String(event.id) : "",
        note: event ? "Cronograma Kodland" : "Previsão semanal Kodland",
        created_at: String(event?.created_at ?? group.created_at ?? now()),
      },
      today,
    );
  };

  return [...byGroup.values()].flatMap((group) => {
    const groupId = String(group.external_id ?? group.id);
    const firstDate =
      dateOnly(group.start_date) || dateOnly(group.next_lesson_date);
    const count = courseLessonCount(group.course_name) || 52;
    if (!firstDate) return [];
    const first = new Date(`${firstDate}T00:00:00Z`);
    const recurringDates = new Set<string>();
    const recurring = Array.from({ length: count }, (_, index) => {
      const date = new Date(first);
      date.setUTCDate(date.getUTCDate() + index * 7);
      const lessonDate = date.toISOString().slice(0, 10);
      recurringDates.add(lessonDate);
      const events = byGroupAndDate.get(`${groupId}:${lessonDate}`) ?? [];
      const financialLesson = toFinancialLesson(
        group,
        groupId,
        lessonDate,
        index + 1,
        events[0],
      );
      return isNonBillableFinancialStatus(financialLesson.financial_status)
        ? { ...financialLesson, active: false, canceled: true }
        : financialLesson;
    });
    const rescheduled = scheduled
      .filter((item) => String(item.external_class_id ?? "") === groupId)
      .flatMap((item) => {
        const lessonDate = dateOnly(item.lesson_date);
        if (!lessonDate || recurringDates.has(lessonDate)) return [];
        const financialLesson = toFinancialLesson(
          group,
          groupId,
          lessonDate,
          Number(item.lesson_number ?? 1),
          item,
        );
        return [
          isNonBillableFinancialStatus(financialLesson.financial_status)
            ? { ...financialLesson, active: false, canceled: true }
            : financialLesson,
        ];
      });
    return [
      ...recurring.filter((lesson): lesson is Lesson => Boolean(lesson)),
      ...rescheduled,
    ];
  });
};

const kodlandExtraFinancialLessons = (
  extraLessons: Row[],
  today: string,
  kodlandGroups: Row[] = [],
  defaultRateHistory: RatePeriod[] = [],
  kodlandSettings: Row[] = [],
): Lesson[] =>
  extraLessons
    .filter((item) =>
      item.manual_status
        ? item.manual_status === "DONE" || item.manual_status === "ACCOUNTED"
        : item.completed === true,
    )
    .flatMap((item) => {
      const lessonDate = dateOnly(item.lesson_date);
      if (!lessonDate) return [];
      const start = minutesFromTime(item.start_time);
      const end = minutesFromTime(item.end_time);
      const duration =
        start !== null && end !== null && end > start ? end - start : 60;
      const group = kodlandGroups.find((candidate) =>
        String(candidate.external_id ?? candidate.id) === String(item.external_class_id ?? ""),
      );
      const settings = kodlandSettings.find((candidate) =>
        String(candidate.id) === String(item.external_class_id ?? ""),
      );
      return [
        asLesson(
          {
            id: String(item.id),
            class_id: null,
            class_name_snapshot: `Extra · ${String(item.external_class_name ?? "Kodland")}`,
            number: 1,
            lesson_date: lessonDate,
            student: String(item.student_name ?? ""),
            type: "EXTRA",
            duration_minutes: duration,
            hourly_rate_cents: item.hourly_rate_cents == null
              ? effectiveHourlyRate(
                  lessonDate,
                  group?.hourly_rate_cents == null ? null : Number(group.hourly_rate_cents),
                  rateHistory(settings?.rate_history).length
                    ? rateHistory(settings?.rate_history) : rateHistory(group?.rate_history),
                  defaultRateHistory,
                  3000,
                  String(item.start_time ?? "00:00").slice(0, 5),
                )
              : Number(item.hourly_rate_cents),
            payment_day: effectivePaymentDay(
              lessonDate,
              (settings?.payment_day_history ?? []) as PaymentDayPeriod[],
              Number(group?.payment_day ?? 15),
            ),
            active: true,
            canceled: false,
            note: "Aula extra concluída na Kodland",
            created_at: String(item.created_at ?? now()),
          },
          today,
        ),
      ];
    });

const confirmedSnapshot = (confirmation: Row | undefined): DashboardPayment | null => {
  if (!confirmation || !paymentWasReceived(confirmation)) return null;
  const value = confirmation.payment_snapshot;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as Partial<DashboardPayment>;
  if (snapshot.payment_date !== confirmation.payment_date ||
      !Number.isInteger(snapshot.total_cents) || !Array.isArray(snapshot.lessons)) return null;
  return { ...snapshot, status: "RECEIVED" } as DashboardPayment;
};

/** Shared pure financial calculation; callers provide rows without persistence. */
export const calculateDashboard = (
  classRows: Row[],
  lessonRows: Row[],
  confirmations: Row[],
  kodlandGroups: Row[] = [],
  kodlandLessons: Row[] = [],
  today = isoToday(),
  kodlandExtraLessons: Row[] = [],
  financialOverrides: Row[] = [],
  customHolidays: CustomHoliday[] = [],
  defaultRateHistory: RatePeriod[] = [],
  kodlandSettings: Row[] = [],
  manualOccurrences: Row[] = [],
  payrollState?: PayrollState,
): DashboardResponse => {
  const receivedPaymentDates = new Set(
    confirmations.filter(paymentWasReceived).map((item) => String(item.payment_date)),
  );
  const forecastEnd = new Date(`${today}T12:00:00Z`);
  forecastEnd.setUTCFullYear(forecastEnd.getUTCFullYear() + 1);
  const recurringLessons = classRows.flatMap((row) => {
    if (!Array.isArray(row.schedule_slots) || !row.schedule_slots.length) return [];
    const persisted = row.source === "manual"
      ? manualOccurrences.filter((item) => item.class_id === row.id)
      : [];
    if (persisted.length) return persisted.map((occurrence) => asLesson({
      ...occurrence,
      number: 1,
      student: "",
      type: "NORMAL",
      active: occurrence.status !== "cancelled" && occurrence.status !== "rescheduled",
      canceled: occurrence.status === "cancelled" || occurrence.status === "rescheduled",
      note: occurrence.status === "held" ? "Aula realizada" : occurrence.status === "cancelled" ? "Aula cancelada" : occurrence.status === "rescheduled" ? "Aula remarcada" : "Aula planejada",
      financial_status: financialOverrides.find((item) => item.financial_lesson_id === occurrence.id)?.financial_status ?? "",
    }, today));
    const classRecord = row as unknown as RecurringClass;
    const from = String(row.first_lesson_date ?? today);
    const to = row.active === false && !row.end_date
      ? today
      : forecastEnd.toISOString().slice(0, 10);
    if (from > to) return [];
    return generateRecurringOccurrences(
      classRecord,
      from,
      to,
      lessonRows,
      row.source === "manual" && Number.isInteger(row.initial_default_rate_cents)
        ? [{ effective_from: from, hourly_rate_cents: Number(row.initial_default_rate_cents) }, ...defaultRateHistory]
        : defaultRateHistory,
    ).map((occurrence) => asLesson({
      ...occurrence,
      payment_date: nextMonthPaymentDate(
        occurrence.lesson_date,
        effectivePaymentDay(
          occurrence.lesson_date,
          (row.payment_day_history ?? []) as PaymentDayPeriod[],
          Number(row.payment_day ?? 15),
        ),
      ),
      number: 1,
      student: "",
      type: "NORMAL",
      active: true,
      canceled: false,
      note: "Horário semanal",
      financial_status: financialOverrides.find((item) =>
        item.financial_lesson_id === occurrence.id)?.financial_status ?? "",
    }, today));
  });
  const localKodland = [
    ...kodlandFinancialLessons(kodlandGroups, kodlandLessons, classRows, today, financialOverrides, defaultRateHistory, kodlandSettings),
    ...kodlandExtraFinancialLessons(kodlandExtraLessons, today, kodlandGroups, defaultRateHistory, kodlandSettings),
  ];
  const payrolls = payrollState?.periods ?? [];
  // A missing early history may use local estimates, never gaps or future periods
  // after the provider started supplying payrolls (including incomplete sheets).
  const firstOfficialMonth = payrolls.map(sheet => sheet.period_start.slice(0, 7)).sort()[0];
  const usable = payrolls.filter(p => p.complete && p.currency === "BRL" && p.earned_cents !== null && p.projected_cents !== null);
  const officialLessons: Lesson[] = [];
  if (payrollState?.mode === "official") for (const sheet of usable) {
    const payment = nextMonthPaymentDate(sheet.period_start);
    for (const entry of sheet.entries) {
      const payable = ["calculated", "projected"].includes(entry.status) && entry.currency === "BRL" && entry.amount_cents !== null;
      officialLessons.push({
        ...asLesson({ id: `payroll:${sheet.id}:${entry.id}`, class_id: entry.group_id ? `kodland:${entry.group_id}` : null,
          class_name_snapshot: entry.group_title || entry.lesson_title || "Aula Kodland", number: entry.lesson_number,
          lesson_date: entry.lesson_date, payment_date: payment, type: entry.lesson_kind === "regular" ? "NORMAL" : "EXTRA",
          duration_minutes: entry.planned_minutes, active: payable, canceled: !payable, note: entry.lesson_title,
          financial_status: "", hourly_rate_cents: 0,
        }, today), source: "kodland_payroll", value_cents: payable ? entry.amount_cents! : 0,
        payroll_status: entry.status, payroll_flags: entry.flagged_reasons, payroll_kind: entry.lesson_kind,
      });
    }
    // Official totals include adjustments and conversions: never recompute them from duration.
    const target = sheet.earned_cents! + sheet.projected_cents!;
    const entriesTotal = officialLessons.filter(l => l.payment_date === payment && l.active).reduce((sum, l) => sum + l.value_cents, 0);
    if (target !== entriesTotal) officialLessons.push({
      ...asLesson({ id: `payroll:${sheet.id}:adjustments`, class_name_snapshot: "Ajustes da folha oficial", number: 0,
        lesson_date: sheet.period_start, payment_date: payment, type: "ADJUSTMENT", duration_minutes: 0,
        hourly_rate_cents: 0, active: true, note: "Bônus, correções e conciliação com o total oficial",
      }, today), source: "kodland_payroll", value_cents: target - entriesTotal,
    });
  }
  const lessons = [
    ...lessonRows.map((row) => asLesson(row, today)),
    ...recurringLessons,
    ...(payrollState?.mode === "official"
      ? localKodland.filter(lesson => firstOfficialMonth && lesson.lesson_date.slice(0, 7) < firstOfficialMonth)
        .map(lesson => ({ ...lesson, source: "kodland_local" as const }))
      : localKodland),
    ...officialLessons,
  ].map((lesson) => lesson.source === "kodland_payroll" ? lesson : applyHolidayFinancialResolution(
    lesson,
    customHolidays,
    receivedPaymentDates.has(lesson.payment_date),
  ));
  const billable = lessons.filter((item) => item.active && !item.canceled);
  const lessonsByPaymentDate = new Map<string, Lesson[]>();
  lessons.forEach((item) =>
    lessonsByPaymentDate.set(item.payment_date, [
      ...(lessonsByPaymentDate.get(item.payment_date) ?? []),
      item,
    ]),
  );
  const groups = new Map<string, Lesson[]>();
  billable.forEach((item) =>
    groups.set(item.payment_date, [
      ...(groups.get(item.payment_date) ?? []),
      item,
    ]),
  );
  const paymentDates = new Set([
    ...groups.keys(),
    ...(payrollState?.mode === "official" ? usable.map(sheet => nextMonthPaymentDate(sheet.period_start)) : []),
    ...confirmations.filter((item) => confirmedSnapshot(item)).map((item) => String(item.payment_date)),
  ]);
  const payments = [...paymentDates]
    .map((date) => [date, groups.get(date) ?? []] as const)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, group]) => {
      const normal = group.filter((item) => item.type === "NORMAL");
      const extra = group.filter((item) => item.type === "EXTRA");
      const confirmation = confirmations.find(
        (item) => String(item.payment_date) === date,
      );
      const manualStatus = String(confirmation?.status ?? "");
      const received = Boolean(confirmation?.received_at) || manualStatus === "RECEIVED";
      const snapshot = confirmedSnapshot(confirmation);
      if (snapshot) return snapshot;
      return {
        payment_date: date,
        period: group.length ? period(group[0].lesson_date) : period(date),
        lesson_count: group.filter(item => item.type !== "ADJUSTMENT").length,
        adjustment_total_cents: group.filter(item => item.type === "ADJUSTMENT").reduce((sum, item) => sum + item.value_cents, 0),
        normal_count: normal.length,
        extra_count: extra.length,
        normal_total_cents: normal.reduce(
          (sum, item) => sum + item.value_cents,
          0,
        ),
        extra_total_cents: extra.reduce(
          (sum, item) => sum + item.value_cents,
          0,
        ),
        total_cents: group.reduce((sum, item) => sum + item.value_cents, 0),
        status: received
          ? "RECEIVED"
          : manualStatus === "OVERDUE"
            ? "OVERDUE"
            : date < today
              ? "OVERDUE"
              : date === today
                ? "DUE_TODAY"
                : "FUTURE",
        lessons: lessonsByPaymentDate.get(date) ?? group,
      };
    }).map(payment => {
      const sheets = usable.filter(p => nextMonthPaymentDate(p.period_start) === payment.payment_date);
      if (!sheets.length) return payment;
      return { ...payment, payroll: sheets.map(sheet => {
        const local = localKodland.filter(l => l.lesson_date.startsWith(sheet.period_start.slice(0, 7)) && l.active && !l.canceled).reduce((sum, l) => sum + l.value_cents, 0);
        const official = sheet.earned_cents! + sheet.projected_cents!;
        return { period_id: sheet.id, teacher_id: sheet.teacher_id, official_cents: official, local_cents: local,
          difference_cents: official - local, earned_cents: sheet.earned_cents!, projected_cents: sheet.projected_cents!,
          approval_status: sheet.approval_status, synced_at: sheet.synced_at,
          applied: payrollState?.mode === "official" && payment.status !== "RECEIVED", received_locked: payment.status === "RECEIVED" };
      }) };
    });
  const completed = billable.filter((item) => item.lesson_date <= today);
  const future = billable.filter((item) => item.lesson_date > today);
  const received = payments
    .filter((item) => item.payment_date <= today || item.status === "RECEIVED")
    .reduce((sum, item) => sum + item.total_cents, 0);
  const activeClasses = classRows.filter((item) => item.active !== false);
  return {
    today,
    next_month_forecast: nextMonthPayroll(payrolls, today),
    earned_cents: completed.reduce((sum, item) => sum + item.value_cents, 0),
    received_cents: received,
    normal_lessons: completed.filter((item) => item.type === "NORMAL").length,
    extra_lessons: completed.filter((item) => item.type === "EXTRA").length,
    normal_earned_cents: completed
      .filter((item) => item.type === "NORMAL")
      .reduce((sum, item) => sum + item.value_cents, 0),
    extra_earned_cents: completed
      .filter((item) => item.type === "EXTRA")
      .reduce((sum, item) => sum + item.value_cents, 0),
    planned_cents: future.reduce((sum, item) => sum + item.value_cents, 0),
    future_lessons: future.filter(item => item.type !== "ADJUSTMENT").length,
    total_planned_cents: billable.reduce(
      (sum, item) => sum + item.value_cents,
      0,
    ),
    total_lessons: billable.filter(item => item.type !== "ADJUSTMENT").length,
    last_payment:
      payments
        .filter(
          (item) => item.payment_date <= today || item.status === "RECEIVED",
        )
        .at(-1) ?? null,
    next_payment: payments.find((item) => item.payment_date > today) ?? null,
    payments,
    progress: activeClasses.map((item) => {
      const own = billable.filter((lesson) => lesson.class_id === item.id);
      const done = own.filter((lesson) => lesson.lesson_date <= today).length;
      return {
        class_id: String(item.id),
        name: String(item.name),
        lesson_count: own.length,
        completed: done,
        remaining: Math.max(own.length - done, 0),
        percent: own.length ? Math.round((done * 100) / own.length) : 0,
      };
    }),
  };
};

const dashboardFrom = calculateDashboard;

// A received payment created before snapshots existed must be closed against
// the financial view the teacher sees on the first access. A transaction keeps
// a second tab from replacing a snapshot written by the first one.
const legacySnapshotWrites = new Map<string, Promise<Map<string, DashboardPayment>>>();
const backfillReceivedSnapshots = async (
  confirmations: Row[],
  dashboard: DashboardResponse,
  userId = authUser().uid,
): Promise<Row[]> => {
  const missing = confirmations.filter((item) =>
    paymentWasReceived(item) && !confirmedSnapshot(item) &&
    dashboard.payments.some((payment) => payment.payment_date === item.payment_date),
  );
  if (!missing.length) return confirmations;
  assertDataOwner(userId);
  const previous = legacySnapshotWrites.get(userId);
  if (previous) await forAccount(userId, () => previous);
  const writes = Promise.all(missing.map(async (item) => {
    const candidate = dashboard.payments.find((payment) => payment.payment_date === item.payment_date)!;
    const reference = doc(ref("payments", userId), String(item.id));
    let snapshot: DashboardPayment | null = null;
    try {
      assertDataOwner(userId);
      snapshot = await runTransaction(getFirebaseDb(), async (transaction) => {
        assertDataOwner(userId);
        const current = await transaction.get(reference);
        assertDataOwner(userId);
        if (!current.exists() || !paymentWasReceived(current.data() as Row)) return null;
        const closed = confirmedSnapshot(current.data() as Row);
        if (closed) return closed;
        // Preserve an unexpected pre-existing snapshot instead of overwriting it.
        if (current.data()?.payment_snapshot != null) return null;
        const closedCandidate = { ...candidate, status: "RECEIVED" };
        transaction.update(reference, {
          payment_snapshot: firestorePayload(closedCandidate),
          snapshot_migrated_at: now(),
        });
        return closedCandidate;
      });
    } catch (error) {
      // A temporarily unavailable write must not hide the financial view.
      console.warn("Não foi possível congelar um recibo antigo; nova tentativa no próximo acesso.", error);
    }
    return [String(item.id), snapshot] as const;
  })).then((entries) => new Map(entries.filter((entry): entry is readonly [string, DashboardPayment] => entry[1] !== null)));
  legacySnapshotWrites.set(userId, writes);
  try {
    const snapshots = await forAccount(userId, () => writes);
    return confirmations.map((item) => {
      const snapshot = snapshots.get(String(item.id));
      return snapshot ? { ...item, payment_snapshot: snapshot } : item;
    });
  } finally {
    if (legacySnapshotWrites.get(userId) === writes) legacySnapshotWrites.delete(userId);
  }
};

const lessonsForClass = (
  id: string,
  payload: ClassPayload,
  createdAt = now(),
) =>
  Array.from({ length: payload.lesson_count }, (_, index) => {
    const date = new Date(`${payload.first_lesson_date}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index * 7);
    const lessonId = `${id}-lesson-${index + 1}-${date.toISOString().slice(0, 10)}`;
    return {
      id: lessonId,
      class_id: id,
      class_name_snapshot: payload.name,
      number: index + 1,
      lesson_date: date.toISOString().slice(0, 10),
      student: "",
      type: "NORMAL",
      duration_minutes: payload.duration_minutes,
      hourly_rate_cents: payload.hourly_rate_cents,
      active: true,
      canceled: false,
      note: "",
      created_at: createdAt,
    };
  });

const importWeekDay = (value: unknown) => {
  if (typeof value === "number") return value;
  const days: Record<string, number> = {
    segunda: 0,
    terça: 1,
    terca: 1,
    quarta: 2,
    quinta: 3,
    sexta: 4,
    sábado: 5,
    sabado: 5,
    domingo: 6,
  };
  return days[String(value ?? "").toLowerCase()] ?? 0;
};
const toNumber = (value: unknown, fallback = 0) =>
  Number.isFinite(Number(value)) ? Number(value) : fallback;
const normalizeClass = (value: Record<string, unknown>): Row => ({
  id: String(value.id ?? crypto.randomUUID()),
  name: String(value.name ?? "Turma sem nome"),
  week_day: importWeekDay(value.week_day ?? value.weekDay),
  start_time: String(value.start_time ?? value.time ?? "08:00").slice(0, 5),
  first_lesson_date: String(
    value.first_lesson_date ?? value.firstLesson ?? isoToday(),
  ),
  lesson_count: toNumber(value.lesson_count ?? value.lessonCount, 1),
  duration_minutes: Math.round(
    toNumber(
      value.duration_minutes ?? toNumber(value.durationHours, 1) * 60,
      60,
    ),
  ),
  hourly_rate_cents: Math.round(
    toNumber(value.hourly_rate_cents ?? toNumber(value.hourlyRate, 0) * 100),
  ),
  active: value.active !== false,
  created_at: String(value.created_at ?? value.createdAt ?? now()),
});
const normalizeLesson = (value: Record<string, unknown>): Row => ({
  id: String(value.id ?? crypto.randomUUID()),
  class_id: value.class_id ?? value.classId ?? null,
  class_name_snapshot: String(
    value.class_name_snapshot ?? value.className ?? "Aula extra",
  ),
  number: toNumber(value.number, 1),
  lesson_date: String(value.lesson_date ?? value.lessonDate ?? isoToday()),
  student: String(value.student ?? ""),
  type:
    String(value.type ?? "EXTRA").toUpperCase() === "NORMAL"
      ? "NORMAL"
      : "EXTRA",
  duration_minutes: Math.round(
    toNumber(
      value.duration_minutes ?? toNumber(value.durationHours, 1) * 60,
      60,
    ),
  ),
  hourly_rate_cents: Math.round(
    toNumber(value.hourly_rate_cents ?? toNumber(value.hourlyRate, 0) * 100),
  ),
  active: value.active !== false,
  canceled: Boolean(value.canceled),
  note: String(value.note ?? ""),
  created_at: String(value.created_at ?? value.createdAt ?? now()),
});
const normalizePayment = (value: Record<string, unknown>): Row => ({
  id: String(
    value.payment_date ?? value.paymentDate ?? value.id ?? crypto.randomUUID(),
  ),
  payment_date: String(value.payment_date ?? value.paymentDate ?? ""),
  received_at: String(value.received_at ?? value.receivedAt ?? ""),
  status: String(value.status ?? "RECEIVED"),
  note: String(value.note ?? ""),
  ...(value.payment_snapshot && typeof value.payment_snapshot === "object"
    ? { payment_snapshot: value.payment_snapshot }
    : {}),
  created_at: String(value.created_at ?? value.createdAt ?? now()),
});
const backupCollectionNames = [
  "classes", "lessons", "payments", "kodland_groups", "kodland_students",
  "kodland_reviews", "kodland_attendance", "kodland_lessons", "kodland_extra_lessons",
  "kodland_availability", "imported_courses", "imported_course_lessons",
  "manual_students", "manual_class_groups", "manual_classes", "manual_lesson_content",
  "manual_activities", "kodland_class_settings",
  "manual_courses", "manual_occurrences", "manual_attendance", "manual_availability",
  "kodland_financial_overrides", "holidays", "lesson_notes", "tutorials",
  "kodland_payroll_periods", "kodland_payroll_sync", "kodland_payroll_settings", "task_cards", "task_settings", "notification_settings", "notification_cases", "kodland_task_progress",
] as const;
type BackupCollection = typeof backupCollectionNames[number];
const temporaryCallFields = ["call_url", "call_occurrence_key", "call_checked_at", "call_expires_at"] as const;
const isCallCollection = (name: string) => name === "kodland_lessons" || name === "kodland_extra_lessons";
/** Session links belong to a live occurrence, never to a portable backup. */
const withoutTemporaryCallState = <T extends Record<string, unknown>>(value: T, name: string): T => {
  const safe: Record<string, unknown> = name === "kodland_students"
    ? sanitizeKodlandStudentRecord(value)
    : name === "manual_students"
      ? sanitizeManualStudentRecord(value)
      : { ...value };
  if (name === "notification_cases" && safe.notification && typeof safe.notification === "object" && !Array.isArray(safe.notification)) {
    safe.notification = { ...(safe.notification as Record<string, unknown>), guardian_name: "" };
  }
  if (isCallCollection(name)) temporaryCallFields.forEach(field => { delete safe[field]; });
  return safe as T;
};
const invalidatedCallState = (name: string) => isCallCollection(name)
  ? { call_url: "", call_occurrence_key: "", call_checked_at: "", call_expires_at: "" } : {};


const backupPayload = (payload: unknown): ImportPayload => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ApiError(400, "O arquivo de backup é inválido.");
  }
  const value = payload as ImportPayload;
  if (!["1.0", "2.0", "3.0", "4.0"].includes(String(value.schema_version))) {
    throw new ApiError(400, "Versão de backup não suportada.");
  }
  if (typeof value.exported_at !== "string" || !value.exported_at) {
    throw new ApiError(400, "O arquivo de backup não tem data de exportação.");
  }
  return value;
};

const backupRows = (payload: ImportPayload, name: BackupCollection): Row[] => {
  const source = name === "payments"
    ? payload.payment_confirmations ?? payload.paymentConfirmations ?? payload.payments
    : payload[name];
  if (source == null) return [];
  if (!Array.isArray(source)) throw new ApiError(400, `A lista ${name} do backup é inválida.`);
  const entries = source.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new ApiError(400, `O registro ${index + 1} de ${name} é inválido.`);
    }
    const value = withoutTemporaryCallState(item as Record<string, unknown>, name);
    const id = name === "payments"
      ? value.payment_date ?? value.paymentDate ?? value.id
      : value.id ?? (name === "kodland_groups" ? value.external_id : undefined);
    if (typeof id !== "string" || !id.trim() || id.includes("/")) {
      throw new ApiError(400, `O registro ${index + 1} de ${name} não tem identificador válido.`);
    }
    if (name === "notification_settings") {
      if (id !== "default") throw new ApiError(400, "Configuração de notificações inválida.");
      return validateNotificationSettings(value) as unknown as Row;
    }
    if (name === "notification_cases") return validateNotificationCase(value) as unknown as Row;
    if (name === "kodland_task_progress") return validateKodlandTaskProgress(value) as unknown as Row;
    if (name === "manual_activities") return { ...value, ...manualActivityNotificationFields(value), ...manualGradingFields(value) } as unknown as Row;
    if (name === "task_settings") {
      if (id !== "lists") throw new ApiError(400, "Configuração de listas inválida.");
      try { return { id, lists: validateTaskLists(value.lists) } as unknown as Row; }
      catch (reason) { throw new ApiError(400, reason instanceof Error ? reason.message : "Listas inválidas."); }
    }
    if (name === "task_cards") {
      try { return firestorePayload({ ...validateTaskCard({ ...value, id }), id }) as unknown as Row; }
      catch (reason) { throw new ApiError(400, reason instanceof Error ? reason.message : "O cartão do backup é inválido."); }
    }
    const normalized = name === "classes" ? normalizeClass(value)
      : name === "lessons" ? normalizeLesson(value)
      : name === "payments" ? normalizePayment(value)
      : name === "manual_students" ? sanitizeManualStudentRecord(value)
      : name.startsWith("kodland_") && ["kodland_groups", "kodland_students", "kodland_reviews", "kodland_attendance", "kodland_lessons", "kodland_extra_lessons", "kodland_availability"].includes(name)
        ? normalizePedagogicalRow(value, name as PedagogicalCollection)
        : {};
    return firestorePayload({ ...value, ...normalized, id: String(id),
      created_at: String(value.created_at ?? value.createdAt ?? now()) }) as Row;
  });
  return uniqueBy(entries, (item) => item.id);
};

const backupFinance = (payload: ImportPayload): Row | null => {
  const source = payload.teaching_settings;
  if (source == null) return null;
  const finance = Array.isArray(source)
    ? source.find((item) => item && typeof item === "object" && item.id === "finance")
    : source;
  if (!finance || typeof finance !== "object" || Array.isArray(finance)) {
    throw new ApiError(400, "A configuração financeira do backup é inválida.");
  }
  return firestorePayload({ ...(finance as Record<string, unknown>), id: "finance",
    created_at: String((finance as Record<string, unknown>).created_at ?? now()) }) as Row;
};

const backupPreferences = (payload: ImportPayload): Row | null => {
  const source = payload.tutor_preferences;
  if (source == null) return null;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new ApiError(400, "As preferências do tutor no backup são inválidas.");
  }
  return firestorePayload({ ...(source as Record<string, unknown>), id: "preferences",
    created_at: String((source as Record<string, unknown>).created_at ?? now()) }) as Row;
};

type PedagogicalCollection =
  | "kodland_groups"
  | "kodland_students"
  | "kodland_reviews"
  | "kodland_attendance"
  | "kodland_lessons"
  | "kodland_extra_lessons"
  | "kodland_availability";

const pedagogicalValues = (
  payload: ImportPayload,
  name: PedagogicalCollection,
) => {
  const source = payload[name];
  return Array.isArray(source)
    ? source.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object",
      )
    : [];
};

const normalizePedagogicalRow = (
  value: Record<string, unknown>,
  collection: PedagogicalCollection,
): Row => {
  const fallbackId =
    collection === "kodland_groups" ? value.external_id : value.id;
  const row: Row = {
    ...value,
    id: String(value.id ?? fallbackId ?? crypto.randomUUID()),
    created_at: String(value.created_at ?? value.createdAt ?? now()),
  };
  if (collection === "kodland_students") {
    return sanitizeKodlandStudentRecord({ ...row, hidden: Boolean(value.hidden) }) as Row;
  }
  if (collection === "kodland_groups") {
    row.local_class_id = value.local_class_id ?? value.localClassId ?? null;
  }
  return row;
};

const importPedagogicalRows = (
  payload: ImportPayload,
  name: PedagogicalCollection,
) =>
  pedagogicalValues(payload, name).map((item) =>
    normalizePedagogicalRow(item, name),
  );

const importedLessonDocumentId = (courseId: string, lessonId: string) =>
  `${courseId}--${encodeURIComponent(lessonId)}`;

/**
 * The route has already filtered provider values. This second boundary keeps
 * Firestore documents predictable even if a malformed response reaches the
 * browser, and deliberately has no fields for credentials or provider tokens.
 */
const normalizeImportedCourseResult = (value: unknown): CourseImportResult => {
  if (!value || typeof value !== "object")
    throw new ApiError(400, "A resposta da importacao e invalida.");
  const payload = value as Record<string, unknown>;
  const course = payload.course;
  if (!course || typeof course !== "object")
    throw new ApiError(400, "O curso importado e invalido.");
  const courseData = course as Record<string, unknown>;
  const id = String(courseData.id ?? "");
  const name = String(courseData.name ?? "").trim();
  const lessonCount = Number(courseData.lesson_count ?? 0);
  if (!/^(roblox|scratch|python)$/.test(id) || !name || !Number.isInteger(lessonCount) || lessonCount < 0 || lessonCount > 80)
    throw new ApiError(400, "O curso importado e invalido.");
  const rawLessons = Array.isArray(payload.lessons) ? payload.lessons : [];
  if (rawLessons.length !== lessonCount || rawLessons.length > 80)
    throw new ApiError(400, "A lista de aulas importadas e invalida.");
  const url = (item: Record<string, unknown>, key: string) => {
    const value = item[key];
    return typeof value === "string" && /^https:\/\//i.test(value) && value.length <= 4096
      ? value
      : "";
  };
  const lessons = rawLessons.map((entry) => {
    if (!entry || typeof entry !== "object")
      throw new ApiError(400, "A lista de aulas importadas e invalida.");
    const item = entry as Record<string, unknown>;
    const sourceId = String(item.id ?? "").trim();
    const title = String(item.title ?? "").trim();
    const lessonNumber = Number(item.lesson_number ?? 0);
    if (!sourceId || sourceId.length > 256 || !title || title.length > 512 || !Number.isFinite(lessonNumber))
      throw new ApiError(400, "A lista de aulas importadas e invalida.");
    return {
      id: sourceId,
      lesson_number: lessonNumber,
      title,
      module_number: String(item.module_number ?? "").slice(0, 128),
      external_url: url(item, "external_url"),
      slides_url: url(item, "slides_url"),
      guide_url: url(item, "guide_url"),
      homework_url: url(item, "homework_url"),
      homework_title: String(item.homework_title ?? "").slice(0, 512),
      classroom_tasks: Array.isArray(item.classroom_tasks)
        ? item.classroom_tasks.flatMap((entry) => {
            if (!entry || typeof entry !== "object") return [];
            const task = entry as Record<string, unknown>;
            const taskUrl = url(task, "url");
            return taskUrl
              ? [{ title: String(task.title ?? "").slice(0, 512), url: taskUrl }]
              : [];
          })
        : [],
    };
  });
  return { course: { id: id as CourseImportInput["courseId"], name, lesson_count: lessonCount }, lessons };
};

export const authApi = {
  me: async (): Promise<User> => {
    const user = authUser();
    return {
      id: user.uid,
      name: user.displayName || user.email?.split("@")[0] || "Professor",
      email: user.email || "",
    };
  },
  login: async () => {
    throw new ApiError(410, "Use o formulário de login do Firebase.");
  },
  logout: async () => undefined,
};
export type PayrollState = { periods: PayrollPeriod[]; mode: "comparison" | "official"; teacher_id: string; last_sync: string; error?: string };

async function withKodlandBrowserLock<T>(uid: string, automatic: boolean, work: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(
    `nexusclass:kodland-browser:${uid}`, { ifAvailable: automatic }, async lock => {
      if (!lock) throw new KodlandAutoSyncBusyError("Outra atualização local está em andamento.");
      return work();
    },
  );
  return work();
}

async function runManualKodlandSync<T>(uid: string, resourceId: string, work: (context: SyncExecutionContext) => Promise<T>): Promise<T> {
  const result = await getSyncCoordinator(uid).enqueue({
    key: `manual:${resourceId}`, scope: "manual", resourceId, timeoutMs: 15 * 60_000,
    isDue: () => true,
    run: async context => ({ value: await work(context) }),
  });
  if (result.status === "skipped") throw new ApiError(409, "Há outra atualização em andamento ou a conexão está indisponível. Tente novamente em instantes.");
  return result.value;
}

const payrollReadCache = new AccountReadCache();
const payrollReadSubscriptions = new Map<string, () => void>();
function watchPayrollReads(uid: string) {
  for (const [other, unsubscribe] of payrollReadSubscriptions) if (other !== uid) { unsubscribe(); payrollReadSubscriptions.delete(other); payrollReadCache.invalidate(other); }
  if (!payrollReadSubscriptions.has(uid)) payrollReadSubscriptions.set(uid, subscribeSyncDataChanged(uid, event => { if (event.scope === "payroll" || event.domains.includes("payments") && event.scope === "manual") payrollReadCache.invalidate(uid); }));
}
const payrollData = (item: Record<string, unknown>) => Object.fromEntries(Object.entries(item).filter(([key]) => !["synced_at", "created_at", "updated_at"].includes(key)));
export const kodlandPayrollApi = {
  /** One authorized competence, shared by page-entry refresh and the D-5..D window. */
  syncForPaymentDate: async (username: string, password: string, paymentDate: string, context?: SyncExecutionContext): Promise<{ changed: boolean; period_id: string }> => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new ApiError(400, "Data de pagamento inválida.");
    const owner = authUser(), uid = owner.uid;
    const assertOwner = () => { context?.assertCurrent(); if (getFirebaseAuth().currentUser?.uid !== uid || (context && context.uid !== uid)) throw new ApiError(401, "A conta conectada mudou durante a atualização."); };
    assertOwner();
    const month = new Date(`${paymentDate.slice(0, 7)}-01T12:00:00Z`); month.setUTCMonth(month.getUTCMonth() - 1);
    const periodStart = month.toISOString().slice(0, 10), year = month.getUTCFullYear(), syncId = crypto.randomUUID();
    const response = await fetch("/api/kodland/sync", { method: "POST", signal: context?.signal, headers: { "content-type": "application/json", authorization: `Bearer ${await owner.getIdToken()}`, "x-sync-id": syncId }, body: JSON.stringify({ username, password, mode: "payroll", payroll_year: year, payroll_period_start: periodStart }) });
    const payload = await readKodlandSyncResponse<{ payroll_teacher_id: string; payroll_periods: PayrollPeriod[] }>(response, syncId); assertOwner();
    const period = payload.payroll_periods?.[0], teacher = payload.payroll_teacher_id;
    if (!teacher || !period || payload.payroll_periods.length !== 1 || period.teacher_id !== teacher || period.period_start !== periodStart || !period.complete) throw new ApiError(502, "A competência ainda não está completa na Kodland.");
    const connectionRef = doc(ref("kodland_payroll_settings", uid), "connection"), indexRef = doc(ref("kodland_payroll_sync", uid), String(year));
    const previous = (await getDoc(connectionRef)).data(); assertOwner();
    if (previous?.teacher_id && previous.teacher_id !== teacher) throw new ApiError(409, "A folha pertence a outro professor.");
    await context?.assertLease(); assertOwner();
    const changed = await runTransaction(getFirebaseDb(), async transaction => {
      const documentId = `${teacher}-${period.id}`, periodRef = doc(ref("kodland_payroll_periods", uid), documentId);
      const [index, connection, saved] = await Promise.all([transaction.get(indexRef), transaction.get(connectionRef), transaction.get(periodRef)]); assertOwner();
      if (connection.data()?.teacher_id && connection.data()?.teacher_id !== teacher) throw new ApiError(409, "A folha pertence a outro professor.");
      const ids = Array.isArray(index.data()?.period_ids) ? index.data()!.period_ids as string[] : [];
      if (index.data()?.teacher_id && index.data()?.teacher_id !== teacher) throw new ApiError(409, "O índice da folha pertence a outro professor.");
      const payload = firestorePayload({ ...period, external_id: period.id, id: documentId, created_at: saved.data()?.created_at ?? now() });
      const dataChanged = !saved.exists() || kodlandDocumentChanged(payrollData(saved.data() ?? {}), payrollData(payload));
      if (dataChanged) transaction.set(periodRef, payload);
      if (!ids.includes(documentId)) transaction.set(indexRef, { teacher_id: teacher, period_ids: [...ids, documentId], created_at: index.data()?.created_at ?? now() });
      transaction.set(connectionRef, { teacher_id: teacher, mode: "official", last_sync: now(), created_at: String(previous?.created_at ?? now()) });
      return dataChanged || !ids.includes(documentId) || connection.data()?.mode !== "official";
    });
    assertOwner();
    if (changed) payrollReadCache.invalidate(uid);
    if (!context && changed) publishSyncDataChanged({ uid, scope: "payroll", domains: ["payments"], resourceId: periodStart, revision: now(), completedAt: Date.now() });
    return { changed, period_id: period.id };
  },
  get: async (force = false): Promise<PayrollState> => {
    const uid = authUser().uid; watchPayrollReads(uid);
    if (force) payrollReadCache.invalidate(uid);
    return payrollReadCache.read(uid, 5 * 60000, async () => {
    const [periods, syncs, connection] = await Promise.all([
      rows("kodland_payroll_periods"), rows("kodland_payroll_sync"), getDoc(doc(ref("kodland_payroll_settings"), "connection")),
    ]);
    const config = connection.data();
    const teacherId = String(config?.teacher_id ?? "");
    const permittedIds = new Set(syncs.filter(s => s.teacher_id === teacherId).flatMap(s => Array.isArray(s.period_ids) ? s.period_ids.map(String) : []));
    return {
      periods: periods.filter(p => p.teacher_id === teacherId && permittedIds.has(String(p.id))).map(p => p as unknown as PayrollPeriod),
      mode: "official", teacher_id: teacherId,
      last_sync: String(config?.last_sync ?? ""),
    };
    }, () => getFirebaseAuth().currentUser?.uid === uid);
  },
  sync: async (username: string, password: string, onProgress?: (message: string) => void, execution?: SyncExecutionContext): Promise<PayrollState> => {
    const owner = authUser();
    if (!execution) return runManualKodlandSync(owner.uid, "payroll", context => kodlandPayrollApi.sync(username, password, onProgress, context));
    const ownerId = owner.uid;
    const assertOwner = () => { if (getFirebaseAuth().currentUser?.uid !== ownerId) throw new ApiError(401, "A conta mudou durante a importação da folha."); };
    type PayrollResponse = { payroll_teacher_id: string; payroll_period_ids: string[]; payroll_periods: PayrollPeriod[] };
    const request = async (year: number, periodId?: string) => {
      assertOwner();
      const syncId = crypto.randomUUID();
      const result = await requestKodlandJson<PayrollResponse>({ username, password, mode: "payroll", payroll_year: year, payroll_period_id: periodId }, () => owner.getIdToken(), syncId);
      assertOwner();
      if (!result.payroll_teacher_id || !Array.isArray(result.payroll_period_ids) || !Array.isArray(result.payroll_periods)) throw new ApiError(502, "Resposta da folha incompleta.");
      return result;
    };
    const year = Number(isoToday().slice(0, 4));
    const previous = (await getDoc(doc(ref("kodland_payroll_settings", ownerId), "connection"))).data();
    const staged: Array<{ year: number; teacher: string; periods: PayrollPeriod[] }> = [];
    let teacher = "";
    for (const selectedYear of [year - 1, year]) {
      onProgress?.(`Consultando folha oficial de ${selectedYear}…`);
      const list = await request(selectedYear);
      if (teacher && teacher !== list.payroll_teacher_id) throw new ApiError(409, "O professor da folha mudou durante a importação.");
      teacher = list.payroll_teacher_id;
      if (previous?.teacher_id && previous.teacher_id !== teacher) throw new ApiError(409, "Esta conta já está vinculada à folha de outro professor. A importação foi interrompida.");
      const periods: PayrollPeriod[] = [];
      for (const [index, id] of [...new Set(list.payroll_period_ids)].entries()) {
        onProgress?.(`Importando folha ${selectedYear}: ${index + 1} de ${list.payroll_period_ids.length}…`);
        const detail = await request(selectedYear, id);
        const period = detail.payroll_periods[0];
        if (detail.payroll_teacher_id !== teacher || !period || period.id !== id || period.teacher_id !== teacher || !period.period_start.startsWith(`${selectedYear}-`)) throw new ApiError(502, "A folha retornou um período incompatível.");
        if (periods.some(existing => existing.period_start === period.period_start)) throw new ApiError(502, "Há mais de uma folha para a mesma competência. Confira os períodos antes de importar.");
        periods.push(period);
      }
      staged.push({ year: selectedYear, teacher, periods });
    }
    assertOwner();
    const batch = writeBatch(getFirebaseDb());
    const synced = now();
    for (const snapshot of staged) {
      const ids: string[] = [];
      for (const period of snapshot.periods) {
        const documentId = `${teacher}-${period.id}`;
        ids.push(documentId);
        // All validated periods and their entries are committed atomically.
        batch.set(doc(ref("kodland_payroll_periods", ownerId), documentId), firestorePayload({ ...period, external_id: period.id, id: documentId, created_at: synced }));
      }
      batch.set(doc(ref("kodland_payroll_sync", ownerId), String(snapshot.year)), { teacher_id: teacher, period_ids: ids, created_at: synced });
    }
    batch.set(doc(ref("kodland_payroll_settings", ownerId), "connection"), { teacher_id: teacher, mode: "official", last_sync: synced, created_at: String(previous?.created_at ?? synced) });
    await execution.assertLease(); assertOwner();
    await batch.commit();
    assertOwner();
    publishFinancialChange(ownerId, "payroll");
    return kodlandPayrollApi.get(true);
  },
};

export const dashboardApi = {
  get: async (options: { useLocalKodland?: boolean } = {}) => {
    const operationUid = authUser().uid;
    const [legacyClasses, manualClasses, settings, kodlandSettings, manualOccurrences,
      lessons, payments, groups, kodlandLessons, extras, overrides, holidays, payrollState] = await forAccount(operationUid, () => Promise.all([
      rows("classes"), rows("manual_classes"),
      getDoc(doc(ref("teaching_settings", operationUid), "finance")),
      rows("kodland_class_settings"),
      rows("manual_occurrences"),
      rows("lessons"), rows("payments"), rows("kodland_groups", !options.useLocalKodland),
      rows("kodland_lessons", !options.useLocalKodland), rows("kodland_extra_lessons", !options.useLocalKodland),
      rows("kodland_financial_overrides"), rows("holidays"),
      kodlandPayrollApi.get(),
    ]));
    const today = isoToday();
    const activeManualClasses = (manualClasses as unknown as ManualClass[]).filter((item) => item.active);
    const courses = activeManualClasses.length ? await forAccount(operationUid, () => manualCoursesApi.list()) : [];
    const previousOccurrences = new Map(manualOccurrences.map(item => [String(item.id), item]));
    const refreshedOccurrences = activeManualClasses.flatMap(classroom => planManualOccurrences({
      classroom,
      course: courses.find(item => item.id === classroom.course_id) ?? null,
      existing: (manualOccurrences as unknown as ManualOccurrence[]).filter(item => item.class_id === classroom.id),
      from: classroom.first_lesson_date,
      to: occurrenceHorizon(today, classroom.end_date),
      defaultRateHistory: rateHistory(settings.data()?.rate_history),
      timestamp: now(),
    }));
    const changedOccurrences = refreshedOccurrences.filter(item => JSON.stringify(previousOccurrences.get(item.id)) !== JSON.stringify(item));
    if (changedOccurrences.length) await forAccount(operationUid, () => commitWrites(changedOccurrences.map(item => batch => batch.set(doc(ref("manual_occurrences", operationUid), item.id), item))));
    const currentManualOccurrences = refreshedOccurrences.length
      ? [...(manualOccurrences as unknown as ManualOccurrence[]).filter((item) => !activeManualClasses.some((classroom) => classroom.id === item.class_id)), ...refreshedOccurrences]
      : manualOccurrences;
    const calculate = (confirmations: Row[], financialState = payrollState) => dashboardFrom(
      [...legacyClasses, ...manualClasses], lessons, confirmations,
      groups, kodlandLessons, today, extras, overrides,
      holidays as unknown as CustomHoliday[],
      rateHistory(settings.data()?.rate_history),
      kodlandSettings,
      currentManualOccurrences,
      financialState,
    );
    const initial = calculate(payments, { ...payrollState, mode: "comparison" });
    const migrated = await forAccount(operationUid, () => backfillReceivedSnapshots(payments, initial, operationUid));
    return calculate(migrated);
  },
};
export const holidaysApi = {
  list: async (): Promise<CustomHoliday[]> =>
    (await rows("holidays"))
      .filter((item) => item.source === "CUSTOM")
      .map((item) => ({
        id: String(item.id),
        date: String(item.date),
        name: String(item.name),
        source: "CUSTOM" as const,
        affects_financial_total: true as const,
        created_at: String(item.created_at),
        updated_at: String(item.updated_at ?? item.created_at),
      })),
  save: async ({ date, name }: CustomHolidayPayload): Promise<CustomHoliday> => {
    const operationUid = authUser().uid;
    const id = customHolidayDocumentId(date);
    const normalizedName = name.trim().slice(0, 120);
    if (!normalizedName) throw new ApiError(400, "Informe o nome do feriado.");
    const existing = await forAccount(operationUid, () => getDoc(doc(ref("holidays", operationUid), id)));
    const existingData = existing.data();
    const createdAt = existing.exists()
      ? String(existingData?.created_at ?? now())
      : now();
    const record: CustomHoliday = {
      id,
      date,
      name: normalizedName,
      source: "CUSTOM",
      affects_financial_total: true,
      created_at: createdAt,
      updated_at: now(),
    };
    await forAccount(operationUid, () => setDoc(doc(ref("holidays", operationUid), id), record));
    return record;
  },
  remove: async (date: string) => {
    const operationUid = authUser().uid;
    const id = customHolidayDocumentId(date);
    await forAccount(operationUid, () => deleteDoc(doc(ref("holidays", operationUid), id)));
  },
};
export const classesApi = {
  list: async (active = true) => {
    const items = (await rows("classes")).filter(
      (item) => !active || item.active !== false,
    ) as unknown as ClassRecord[];
    return { items, total: items.length };
  },
  create: async (payload: ClassPayload) => {
    const operationUid = authUser().uid;
    const id = crypto.randomUUID();
    const createdAt = now();
    const record: ClassRecord & { created_at: string } = {
      id,
      ...payload,
      active: true,
      created_at: createdAt,
    };
    const batch = writeBatch(getFirebaseDb());
    batch.set(doc(ref("classes", operationUid), id), record);
    lessonsForClass(id, payload, createdAt).forEach((lesson) =>
      batch.set(doc(ref("lessons", operationUid), lesson.id), lesson),
    );
    await forAccount(operationUid, () => batch.commit());
    return record;
  },
  update: async (id: string, payload: Partial<ClassPayload>) => {
    const operationUid = authUser().uid;
    const current = (await forAccount(operationUid, () => rows("classes"))).find((item) => item.id === id);
    if (!current) throw new ApiError(404, "Turma não encontrada.");
    const next = { ...current, ...payload, id, active: true } as ClassRecord &
      Row;
    const currentLessons = (await forAccount(operationUid, () => rows("lessons"))).filter(
      (item) => item.class_id === id,
    );
    const receivedDates = new Set(
      (await forAccount(operationUid, () => rows("payments"))).filter(paymentWasReceived).map((item) => String(item.payment_date)),
    );
    const preserved = currentLessons.filter((lesson) =>
      receivedDates.has(paymentDate(String(lesson.lesson_date))),
    );
    const batch = writeBatch(getFirebaseDb());
    batch.set(doc(ref("classes", operationUid), id), {
      ...next,
      created_at: String(current.created_at ?? now()),
      updated_at: now(),
    });
    currentLessons.forEach((lesson) =>
      batch.delete(doc(ref("lessons", operationUid), String(lesson.id))),
    );
    preserved.forEach((lesson) =>
      batch.set(doc(ref("lessons", operationUid), String(lesson.id)), lesson),
    );
    lessonsForClass(id, next, now())
      .filter((lesson) => !receivedDates.has(paymentDate(lesson.lesson_date)))
      .forEach((lesson) => batch.set(doc(ref("lessons", operationUid), lesson.id), lesson));
    await forAccount(operationUid, () => batch.commit());
    return next;
  },
  deactivate: async (id: string) => {
    const operationUid = authUser().uid;
    const receivedDates = new Set(
      (await forAccount(operationUid, () => rows("payments"))).filter(paymentWasReceived).map((item) => String(item.payment_date)),
    );
    const classLessons = (await forAccount(operationUid, () => rows("lessons"))).filter(
      (item) => item.class_id === id,
    );
    const batch = writeBatch(getFirebaseDb());
    batch.update(doc(ref("classes", operationUid), id), { active: false, updated_at: now() });
    classLessons
      .filter(
        (lesson) => !receivedDates.has(paymentDate(String(lesson.lesson_date))),
      )
      .forEach((lesson) =>
        batch.update(doc(ref("lessons", operationUid), String(lesson.id)), {
          active: false,
          canceled: true,
        }),
      );
    await forAccount(operationUid, () => batch.commit());
    return { id, active: false };
  },
};
const validRate = (value: number) => {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ApiError(400, "Informe um valor por hora maior que zero.");
  }
};
const nextRatePeriod = (hourlyRateCents: number | null): RatePeriod => {
  const local = saoPauloLocalTimestamp();
  return {
    effective_from: local.slice(0, 10),
    effective_from_local: local,
    hourly_rate_cents: hourlyRateCents,
  };
};
export const teachingSettingsApi = {
  get: async (): Promise<{ rate_history: RatePeriod[]; default_hourly_rate_cents: number | null }> => {
    const snapshot = await getDoc(doc(ref("teaching_settings"), "finance"));
    const history = rateHistory(snapshot.data()?.rate_history);
    return {
      rate_history: history,
      default_hourly_rate_cents: history.at(-1)?.hourly_rate_cents ?? null,
    };
  },
  setDefaultRate: async (hourlyRateCents: number) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    validRate(hourlyRateCents);
    await forAccount(operationUid, () => dashboardApi.get());
    const existing = await forAccount(operationUid, () => teachingSettingsApi.get());
    const rate_history = [...existing.rate_history, nextRatePeriod(hourlyRateCents)];
    await forAccount(operationUid, () => setDoc(doc(ref("teaching_settings", operationUid), "finance"), {
      rate_history,
      updated_at: now(),
      created_at: now(),
    }));
    publishFinancialChange(ownerId, "default-rate");
    return { rate_history, default_hourly_rate_cents: hourlyRateCents };
  },
};
export const manualTeachingApi = {
  groups: async (): Promise<ManualClassGroup[]> =>
    ((await rows("manual_class_groups")) as unknown as ManualClassGroup[])
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name)),
  students: async (): Promise<ManualStudent[]> => {
    const uid = authUser().uid;
    await ensureManualStudentPrivacyCleanup(uid);
    return (await rows("manual_students")).map((item) => sanitizeManualStudentRecord(item)) as unknown as ManualStudent[];
  },
  saveStudent: async (payload: ManualStudentInput): Promise<ManualStudent> => {
    const operationUid = authUser().uid;
    if (!payload.name.trim()) throw new ApiError(400, "Informe o nome do aluno.");
    const id = payload.id || crypto.randomUUID();
    const previous = await forAccount(operationUid, () => getDoc(doc(ref("manual_students", operationUid), id)));
    const record = sanitizeManualStudentRecord({
      id,
      name: payload.name.trim(),
      phone: payload.phone?.trim() ?? "",
      student_phone: payload.student_phone?.trim() ?? String(previous.data()?.student_phone ?? ""),
      active: payload.active ?? true,
      created_at: String(previous.data()?.created_at ?? now()),
      updated_at: now(),
    }) as ManualStudent;
    await forAccount(operationUid, () => setDoc(doc(ref("manual_students", operationUid), id), record));
    return record;
  },
  deactivateStudent: async (id: string) => {
    const operationUid = authUser().uid;
    const snapshot = await forAccount(operationUid, () => getDoc(doc(ref("manual_students", operationUid), id)));
    if (!snapshot.exists()) throw new ApiError(404, "Aluno não encontrado.");
    await forAccount(operationUid, () => updateDoc(doc(ref("manual_students", operationUid), id), { active: false, updated_at: now() }));
  },
  saveGroup: async (payload: ManualClassGroupInput): Promise<ManualClassGroup> => {
    const operationUid = authUser().uid;
    if (!payload.name.trim()) throw new ApiError(400, "Informe o nome do grupo.");
    if (payload.order != null && (!Number.isInteger(payload.order) || payload.order < 0)) {
      throw new ApiError(400, "Informe uma ordem de grupo válida.");
    }
    const id = payload.id || crypto.randomUUID();
    const reference = doc(ref("manual_class_groups", operationUid), id);
    const snapshot = await forAccount(operationUid, () => getDoc(reference));
    if (payload.id && !snapshot.exists()) throw new ApiError(404, "Grupo não encontrado.");
    const previous = snapshot.data() as ManualClassGroup | undefined;
    const order = payload.order ?? previous?.order ?? (await forAccount(operationUid, () => manualTeachingApi.groups())).length;
    const record: ManualClassGroup = {
      id,
      name: payload.name.trim(),
      order,
      active: payload.active ?? previous?.active ?? true,
      created_at: previous?.created_at ?? now(),
      updated_at: now(),
    };
    await forAccount(operationUid, () => setDoc(reference, record));
    return record;
  },
  deleteGroup: async (id: string) => {
    const operationUid = authUser().uid;
    const reference = doc(ref("manual_class_groups", operationUid), id);
    const [snapshot, classrooms] = await forAccount(operationUid, () => Promise.all([
      getDoc(reference), manualTeachingApi.classes(),
    ]));
    if (!snapshot.exists()) throw new ApiError(404, "Grupo não encontrado.");
    if (classrooms.some((item) => item.group_id === id)) {
      throw new ApiError(409, "Mova as turmas deste grupo antes de excluí-lo.");
    }
    await forAccount(operationUid, () => deleteDoc(reference));
  },
  classes: async (): Promise<ManualClass[]> =>
    (await rows("manual_classes")) as unknown as ManualClass[],
  saveClass: async (payload: ManualClassInput & { id?: string }): Promise<ManualClass> => {
    const operationUid = authUser().uid;
    if (payload.id) await forAccount(operationUid, () => dashboardApi.get());
    const [settings, students, courses] = await forAccount(operationUid, () => Promise.all([
      teachingSettingsApi.get(), manualTeachingApi.students(), manualCoursesApi.list(),
    ]));
    validateManualClassInput(payload, settings.default_hourly_rate_cents != null);
    const validStudentIds = new Set(students.filter((student) => student.active).map((student) => student.id));
    if (payload.student_ids.some((id) => !validStudentIds.has(id))) {
      throw new ApiError(400, "Selecione alunos próprios ativos.");
    }
    const id = payload.id || crypto.randomUUID();
    const snapshot = payload.id ? await forAccount(operationUid, () => getDoc(doc(ref("manual_classes", operationUid), id))) : null;
    if (payload.id && !snapshot?.exists()) throw new ApiError(404, "Turma não encontrada.");
    const previous = snapshot?.data() as ManualClass | undefined;
    const groupId = payload.group_id ?? previous?.group_id ?? null;
    const courseId = payload.course_id ?? previous?.course_id ?? null;
    if (courseId && !courses.some((course) => course.id === courseId && !course.archived)) {
      throw new ApiError(400, "O curso selecionado não existe ou está arquivado.");
    }
    if (!previous && !groupId) {
      throw new ApiError(400, "Selecione ou crie um grupo para a nova turma.");
    }
    if (groupId) {
      const groupSnapshot = await forAccount(operationUid, () => getDoc(doc(ref("manual_class_groups", operationUid), groupId)));
      const group = groupSnapshot.data() as ManualClassGroup | undefined;
      if (!groupSnapshot.exists() || !group) throw new ApiError(400, "O grupo selecionado não existe.");
      if (group.active === false && previous?.group_id !== groupId) {
        throw new ApiError(400, "Não é possível adicionar uma turma a um grupo desativado.");
      }
    }
    const today = isoToday();
    const schedule_slots = previous
      ? reconcileWeeklySlots(previous.schedule_slots ?? [], payload.schedule_slots, today)
      : payload.schedule_slots.map((slot) => ({
          ...slot, effective_from: payload.first_lesson_date,
        }));
    const changedRate = previous &&
      (previous.rate_history?.at(-1)?.hourly_rate_cents ?? null) !== payload.hourly_rate_cents;
    const rate_history: RatePeriod[] = previous
      ? [...(previous.rate_history ?? []), ...(changedRate ? [nextRatePeriod(payload.hourly_rate_cents)] : [])]
      : payload.hourly_rate_cents == null ? [] : [{
          effective_from: payload.first_lesson_date,
          hourly_rate_cents: payload.hourly_rate_cents,
        }];
    const active = payload.active ?? previous?.active ?? true;
    const submittedEndDate = payload.end_date || null;
    const record: ManualClass = {
      id,
      source: "manual",
      group_id: groupId,
      course_id: courseId,
      name: payload.name.trim(),
      first_lesson_date: previous?.first_lesson_date ?? payload.first_lesson_date,
      end_date: active
        ? (previous?.active === false && submittedEndDate === previous.end_date ? null : submittedEndDate)
        : submittedEndDate ?? today,
      schedule_slots,
      hourly_rate_cents: null,
      rate_history,
      initial_default_rate_cents: previous?.initial_default_rate_cents ?? settings.default_hourly_rate_cents,
      payment_day: payload.payment_day,
      payment_day_history: previous
        ? [...(previous.payment_day_history ?? [{ effective_from: previous.first_lesson_date, payment_day: previous.payment_day ?? 15 }]),
            ...(previous.payment_day === payload.payment_day ? [] : [{ effective_from: tomorrowCivilDate(today), payment_day: payload.payment_day }])]
        : [{ effective_from: payload.first_lesson_date, payment_day: payload.payment_day }],
      student_ids: [...new Set(payload.student_ids)],
      active,
      created_at: previous?.created_at ?? now(),
      updated_at: now(),
    };
    await forAccount(operationUid, () => setDoc(doc(ref("manual_classes", operationUid), id), record));
    return record;
  },
  deactivateClass: async (id: string) => {
    const operationUid = authUser().uid;
    const snapshot = await forAccount(operationUid, () => getDoc(doc(ref("manual_classes", operationUid), id)));
    if (!snapshot.exists()) throw new ApiError(404, "Turma não encontrada.");
    const current = snapshot.data() as ManualClass;
    await forAccount(operationUid, () => updateDoc(doc(ref("manual_classes", operationUid), id), {
      active: false,
      end_date: isoToday(),
      updated_at: now(),
      schedule_slots: (current.schedule_slots ?? []).map((slot) =>
        slot.effective_until && slot.effective_until < isoToday()
          ? slot : { ...slot, effective_until: isoToday() }),
    }));
  },
  deleteClass: async (id: string) => {
    const operationUid = authUser().uid;
    const [snapshot, lessons, activities, occurrences, attendance] = await forAccount(operationUid, () => Promise.all([
      getDoc(doc(ref("manual_classes", operationUid), id)),
      rows("manual_lesson_content") as Promise<ManualLessonContent[]>,
      rows("manual_activities") as Promise<ManualActivity[]>,
      rows("manual_occurrences") as Promise<ManualOccurrence[]>,
      rows("manual_attendance") as Promise<ManualAttendance[]>,
    ]));
    if (!snapshot.exists()) throw new ApiError(404, "Turma não encontrada.");
    const relatedLessons = lessons.filter((item) => item.class_id === id);
    const relatedActivities = activities.filter((item) => item.class_id === id);
    const relatedOccurrences = occurrences.filter((item) => item.class_id === id);
    const relatedAttendance = attendance.filter((item) => item.class_id === id);
    if (relatedLessons.length || relatedActivities.length || relatedAttendance.length || relatedOccurrences.some((item) => item.lesson_date <= isoToday() || item.status !== "planned")) throw new ApiError(409, "Arquive a turma: ela possui histórico financeiro ou pedagógico.");
    if (relatedOccurrences.length + 1 > 500) throw new ApiError(409, "Esta turma possui ocorrências demais para serem excluídas de uma vez.");
    const batch = writeBatch(getFirebaseDb());
    batch.delete(doc(ref("manual_classes", operationUid), id));
    relatedOccurrences.forEach((item) => batch.delete(doc(ref("manual_occurrences", operationUid), item.id)));
    await forAccount(operationUid, () => batch.commit());
  },
};
export const manualPedagogyApi = {
  lessons: async (): Promise<ManualLessonContent[]> =>
    (await rows("manual_lesson_content")) as unknown as ManualLessonContent[],
  activities: async (): Promise<ManualActivity[]> =>
    (await rows("manual_activities")) as unknown as ManualActivity[],
  saveLesson: async (input: {
    id?: string; class_id: string; occurrence_id?: string | null;
    title: string; content?: string; guide?: string;
    links?: { label: string; url: string }[];
  }): Promise<ManualLessonContent> => {
    const operationUid = authUser().uid;
    const ownClass = (await forAccount(operationUid, () => manualTeachingApi.classes())).find((item) => item.id === input.class_id);
    if (!ownClass) throw new ApiError(404, "Turma própria não encontrada.");
    if (!input.title.trim()) throw new ApiError(400, "Informe o título da aula.");
    if (input.occurrence_id) {
      const date = input.occurrence_id.split(":").at(-1) ?? "";
      let valid = false;
      try { valid = generateRecurringOccurrences(ownClass, date, date).some((item) => item.id === input.occurrence_id); }
      catch { /* invalid civil date */ }
      if (!valid) throw new ApiError(400, "Ocorrência incompatível com a turma.");
    }
    const links = (input.links ?? []).map((item) => ({ label: item.label.trim(), url: item.url.trim() }));
    if (links.some((item) => !item.label || !isHttpUrl(item.url))) {
      throw new ApiError(400, "Informe nome e endereço http(s) válido para cada link.");
    }
    const id = input.id || crypto.randomUUID();
    const reference = doc(ref("manual_lesson_content", operationUid), id);
    const previous = await forAccount(operationUid, () => getDoc(reference));
    if (input.id && (!previous.exists() || previous.data()?.class_id !== ownClass.id)) {
      throw new ApiError(404, "Aula própria não encontrada.");
    }
    const record: ManualLessonContent = {
      id, class_id: ownClass.id, occurrence_id: input.occurrence_id || null,
      title: input.title.trim(), content: input.content?.trim() ?? "",
      guide: input.guide?.trim() ?? "", links,
      created_at: String(previous.data()?.created_at ?? now()), updated_at: now(),
    };
    await forAccount(operationUid, () => setDoc(reference, record));
    return record;
  },
  saveActivity: async (input: ManualActivityNotificationFields & ManualGradingFields & {
    id?: string; class_id: string; student_id: string; occurrence_id: string;
    title: string; description?: string; submission_text?: string;
    submission_url?: string; feedback?: string; status?: ManualActivity["status"];
  }): Promise<ManualActivity> => {
    const operationUid = authUser().uid;
    const [ownClass, students] = await forAccount(operationUid, () => Promise.all([
      manualTeachingApi.classes().then((items) => items.find((item) => item.id === input.class_id)),
      manualTeachingApi.students(),
    ]));
    if (!ownClass) throw new ApiError(404, "Turma própria não encontrada.");
    if (!ownClass.student_ids.includes(input.student_id) || !students.some((item) => item.id === input.student_id)) {
      throw new ApiError(400, "Selecione um aluno desta turma.");
    }
    const occurrenceDate = input.occurrence_id.split(":").at(-1) ?? "";
    let validOccurrence = false;
    try { validOccurrence = generateRecurringOccurrences(ownClass, occurrenceDate, occurrenceDate)
      .some((item) => item.id === input.occurrence_id); }
    catch { /* invalid civil date */ }
    if (!validOccurrence) throw new ApiError(400, "Selecione uma ocorrência desta turma.");
    if (!input.title.trim()) throw new ApiError(400, "Informe a atividade.");
    if (input.submission_url?.trim() && !isHttpUrl(input.submission_url.trim())) {
      throw new ApiError(400, "Informe um link de entrega http(s) válido.");
    }
    const id = input.id || crypto.randomUUID();
    const reference = doc(ref("manual_activities", operationUid), id);
    const previous = await forAccount(operationUid, () => getDoc(reference));
    if (input.id && (!previous.exists() || previous.data()?.class_id !== ownClass.id)) {
      throw new ApiError(404, "Atividade própria não encontrada.");
    }
    const record: ManualActivity = {
      ...manualActivityNotificationFields(input, previous.data() as ManualActivityNotificationFields | undefined),
      ...manualGradingForEdit(input, previous.data() as Partial<ManualActivity> | undefined),
      id, class_id: ownClass.id, student_id: input.student_id,
      occurrence_id: input.occurrence_id, title: input.title.trim(),
      description: input.description?.trim() ?? "", submission_text: input.submission_text?.trim() ?? "",
      submission_url: input.submission_url?.trim() ?? "", feedback: input.feedback?.trim() ?? "",
      status: input.status ?? (input.submission_text?.trim() || input.submission_url?.trim() ? "submitted" : "assigned"),
      created_at: String(previous.data()?.created_at ?? now()), updated_at: now(),
    };
    if (previous.data()?.score !== undefined && record.score === undefined) {
      record.status = record.submission_text.trim() || record.submission_url.trim() ? "submitted" : "assigned";
      record.feedback = "";
    } else if (previous.data()?.score !== undefined && record.score !== undefined && input.status === undefined && previous.data()?.status === "corrected") {
      record.status = "corrected";
    }
    await forAccount(operationUid, () => runTransaction(getFirebaseDb(), async transaction => {
      const latest = await transaction.get(reference);
      assertDataOwner(operationUid);
      if (latest.exists() !== previous.exists() || (latest.exists() && JSON.stringify(latest.data()) !== JSON.stringify(previous.data()))) {
        throw new ApiError(409, "A atividade mudou durante a edição. Reabra antes de salvar.");
      }
      transaction.set(reference, record);
    }));
    notifyStudentNotificationsChanged();
    return record;
  },
};
export const manualCoursesApi = {
  list: async (): Promise<ManualCourse[]> =>
    (await rows("manual_courses")) as unknown as ManualCourse[],
  save: async (course: ManualCourse): Promise<ManualCourse> => {
    const operationUid = authUser().uid;
    if (!course.name.trim()) throw new ApiError(400, "Informe o nome do curso.");
    if (!course.modules.length) throw new ApiError(400, "Adicione pelo menos um módulo ao curso.");
    const lessonIds = manualCourseLessons(course).map((item) => item.lesson.id);
    if (new Set(lessonIds).size !== lessonIds.length) throw new ApiError(400, "As aulas do curso precisam ter identificadores únicos.");
    if (course.modules.some((module) => module.lessons.some((lesson) => lesson.slides.trim() && !isHttpUrl(lesson.slides.trim())))) {
      throw new ApiError(400, "Informe um link http(s) válido para os slides.");
    }
    await forAccount(operationUid, () => setDoc(doc(ref("manual_courses", operationUid), course.id), {
      ...course,
      name: course.name.trim(),
      updated_at: now(),
    }));
    return { ...course, name: course.name.trim(), updated_at: now() };
  },
  delete: async (id: string) => {
    const operationUid = authUser().uid;
    const [course, classes, occurrences] = await forAccount(operationUid, () => Promise.all([
      getDoc(doc(ref("manual_courses", operationUid), id)),
      manualTeachingApi.classes(),
      rows("manual_occurrences") as Promise<ManualOccurrence[]>,
    ]));
    if (!course.exists()) throw new ApiError(404, "Curso não encontrado.");
    if (classes.some((item) => item.course_id === id) || occurrences.some((item) =>
      manualCourseLessons(course.data() as ManualCourse).some((lesson) => lesson.lesson.id === item.course_lesson_id))) {
      throw new ApiError(409, "Arquive o curso: ele possui turmas ou aulas vinculadas.");
    }
    await forAccount(operationUid, () => deleteDoc(doc(ref("manual_courses", operationUid), id)));
  },
};

const preferenceReadCache = new AccountReadCache();
const preferenceReadSubscriptions = new Map<string, () => void>();
function watchPreferenceReads(uid: string) {
  for (const [other, unsubscribe] of preferenceReadSubscriptions) if (other !== uid) { unsubscribe(); preferenceReadSubscriptions.delete(other); preferenceReadCache.invalidate(other); }
  if (!preferenceReadSubscriptions.has(uid)) preferenceReadSubscriptions.set(uid, subscribeTutorPreferencesChanged(uid, () => preferenceReadCache.invalidate(uid)));
}
export const tutorPreferencesApi = {
  get: async (force = false): Promise<TutorPreferences> => {
    const uid = authUser().uid; watchPreferenceReads(uid);
    if (force) preferenceReadCache.invalidate(uid);
    return preferenceReadCache.read(uid, 5 * 60000, async () => {
    const reference = doc(ref("teaching_settings", uid), "preferences");
    const snapshot = await getDoc(reference);
    assertDataOwner(uid);
    const defaults = defaultTutorPreferences(now());
    if (!snapshot.exists()) {
      const hasLegacyKodlandData = (await rows("kodland_groups")).length > 0;
      return { ...defaults, kodland_enabled: hasLegacyKodlandData };
    }
    const value = snapshot.data() as Partial<TutorPreferences>;
    const kodlandEnabled = typeof value.kodland_enabled === "boolean"
      ? value.kodland_enabled
      : (await rows("kodland_groups")).length > 0;
    return {
      ...defaults,
      ...value,
      id: "preferences",
      default_duration_minutes: Number(value.default_duration_minutes) || defaults.default_duration_minutes,
      default_payment_day: Number(value.default_payment_day) || defaults.default_payment_day,
      kodland_enabled: kodlandEnabled,
      absence_message_template: String(value.absence_message_template || defaults.absence_message_template),
      onboarding_completed: value.onboarding_completed === true,
    };
    }, () => getFirebaseAuth().currentUser?.uid === uid);
  },
  save: async (input: Partial<Omit<TutorPreferences, "id" | "created_at" | "updated_at">>): Promise<TutorPreferences> => {
    const operationUid = authUser().uid;
    const current = await forAccount(operationUid, () => tutorPreferencesApi.get(true));
    const next: TutorPreferences = {
      ...current,
      ...input,
      id: "preferences",
      default_duration_minutes: Number(input.default_duration_minutes ?? current.default_duration_minutes),
      default_payment_day: Number(input.default_payment_day ?? current.default_payment_day),
      updated_at: now(),
    };
    if (!Number.isInteger(next.default_duration_minutes) || next.default_duration_minutes < 15 || next.default_duration_minutes > 480) {
      throw new ApiError(400, "A duração padrão deve ficar entre 15 e 480 minutos.");
    }
    if (!Number.isInteger(next.default_payment_day) || next.default_payment_day < 1 || next.default_payment_day > 31) {
      throw new ApiError(400, "O dia de pagamento deve ficar entre 1 e 31.");
    }
    if (!next.absence_message_template.trim()) throw new ApiError(400, "Informe o modelo da mensagem de ausência.");
    await forAccount(operationUid, () => setDoc(doc(ref("teaching_settings", operationUid), "preferences"), next));
    publishTutorPreferencesChanged({ uid: operationUid, kodland_enabled: next.kodland_enabled });
    notifyStudentNotificationsChanged();
    return next;
  },
};

export const manualOperationsApi = {
  occurrences: async (classId?: string): Promise<ManualOccurrence[]> =>
    ((await rows("manual_occurrences")) as unknown as ManualOccurrence[])
      .filter((item) => !classId || item.class_id === classId)
      .sort((left, right) => `${left.lesson_date}T${left.start_time}`.localeCompare(`${right.lesson_date}T${right.start_time}`)),
  ensureOccurrences: async (classId: string): Promise<ManualOccurrence[]> => {
    const operationUid = authUser().uid;
    const [classroom, courses, existing, settings] = await forAccount(operationUid, () => Promise.all([
      manualTeachingApi.classes().then((items) => items.find((item) => item.id === classId)),
      manualCoursesApi.list(),
      manualOperationsApi.occurrences(classId),
      teachingSettingsApi.get(),
    ]));
    if (!classroom) throw new ApiError(404, "Turma própria não encontrada.");
    const planned = planManualOccurrences({
      classroom,
      course: courses.find((item) => item.id === classroom.course_id) ?? null,
      existing,
      from: classroom.first_lesson_date,
      to: occurrenceHorizon(isoToday(), classroom.end_date),
      defaultRateHistory: settings.rate_history,
      timestamp: now(),
    });
    const previous = new Map(existing.map((item) => [item.id, item]));
    const changed = planned.filter((item) => JSON.stringify(previous.get(item.id)) !== JSON.stringify(item));
    await forAccount(operationUid, () => commitWrites(changed.map((item) => (batch) => batch.set(doc(ref("manual_occurrences", operationUid), item.id), item))));
    return planned;
  },
  saveOccurrence: async (input: ManualOccurrence): Promise<ManualOccurrence> => {
    const operationUid = authUser().uid;
    const ownClass = (await forAccount(operationUid, () => manualTeachingApi.classes())).find((item) => item.id === input.class_id);
    if (!ownClass) throw new ApiError(404, "Turma própria não encontrada.");
    if (!input.id || !input.lesson_date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.start_time)) {
      throw new ApiError(400, "A ocorrência da aula é inválida.");
    }
    for (const url of [input.recording_url, input.slides_url]) {
      if (url.trim() && !isHttpUrl(url.trim())) throw new ApiError(400, "Informe endereços http(s) válidos para os materiais.");
    }
    const current = await forAccount(operationUid, () => getDoc(doc(ref("manual_occurrences", operationUid), input.id)));
    const record = { ...input, created_at: String(current.data()?.created_at ?? input.created_at ?? now()), updated_at: now() };
    await forAccount(operationUid, () => setDoc(doc(ref("manual_occurrences", operationUid), input.id), record));
    notifyStudentNotificationsChanged();
    return record;
  },
  attendance: async (classId?: string): Promise<ManualAttendance[]> =>
    ((await rows("manual_attendance")) as unknown as ManualAttendance[]).filter((item) => !classId || item.class_id === classId),
  saveAttendance: async (input: Omit<ManualAttendance, "id" | "created_at" | "updated_at"> & { id?: string }): Promise<ManualAttendance> => {
    const operationUid = authUser().uid;
    const [occurrence, classroom, students] = await forAccount(operationUid, () => Promise.all([
      getDoc(doc(ref("manual_occurrences", operationUid), input.occurrence_id)),
      manualTeachingApi.classes().then((items) => items.find((item) => item.id === input.class_id)),
      manualTeachingApi.students(),
    ]));
    if (!occurrence.exists() || occurrence.data()?.class_id !== input.class_id || !classroom) {
      throw new ApiError(400, "A aula selecionada não pertence à turma.");
    }
    if (!classroom.student_ids.includes(input.student_id) || !students.some((item) => item.id === input.student_id)) {
      throw new ApiError(400, "O aluno selecionado não pertence à turma.");
    }
    const id = input.id || `${input.occurrence_id}:${input.student_id}`;
    const reference = doc(ref("manual_attendance", operationUid), id);
    const previous = await forAccount(operationUid, () => getDoc(reference));
    const record: ManualAttendance = { ...input, id, note: input.note.trim(), created_at: String(previous.data()?.created_at ?? now()), updated_at: now() };
    await forAccount(operationUid, () => setDoc(reference, record));
    notifyStudentNotificationsChanged();
    return record;
  },
  availability: async (): Promise<ManualAvailability[]> =>
    (await rows("manual_availability")) as unknown as ManualAvailability[],
  saveAvailability: async (input: Omit<ManualAvailability, "created_at" | "updated_at"> & { id?: string }): Promise<ManualAvailability> => {
    const operationUid = authUser().uid;
    if (!Number.isInteger(input.week_day) || input.week_day < 0 || input.week_day > 6 ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.start_time) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.end_time) || input.end_time <= input.start_time) {
      throw new ApiError(400, "Confira o dia e o intervalo de disponibilidade.");
    }
    const id = input.id || crypto.randomUUID();
    const reference = doc(ref("manual_availability", operationUid), id);
    const previous = await forAccount(operationUid, () => getDoc(reference));
    const record: ManualAvailability = { ...input, id, active: input.active !== false, created_at: String(previous.data()?.created_at ?? now()), updated_at: now() };
    await forAccount(operationUid, () => setDoc(reference, record));
    return record;
  },
  deleteAvailability: async (id: string) => deleteDoc(doc(ref("manual_availability"), id)),
};
export const kodlandClassSettingsApi = {
  list: async (): Promise<KodlandClassSettings[]> =>
    (await rows("kodland_class_settings")) as unknown as KodlandClassSettings[],
  save: async (externalId: string, input: { hourly_rate_cents: number | null; payment_day: number }) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    await forAccount(operationUid, () => dashboardApi.get());
    const group = (await forAccount(operationUid, () => rows("kodland_groups"))).find((item) => String(item.external_id) === externalId);
    if (!group) throw new ApiError(404, "Turma Kodland não encontrada.");
    if (!Number.isInteger(input.payment_day) || input.payment_day < 1 || input.payment_day > 31) {
      throw new ApiError(400, "O dia de recebimento deve estar entre 1 e 31.");
    }
    if (input.hourly_rate_cents != null) validRate(input.hourly_rate_cents);
    const reference = doc(ref("kodland_class_settings", operationUid), externalId);
    const snapshot = await forAccount(operationUid, () => getDoc(reference));
    const previous = snapshot.data();
    const history = rateHistory(previous?.rate_history);
    const latest = history.length ? history.at(-1)?.hourly_rate_cents : null;
    const record: KodlandClassSettings = {
      id: externalId,
      rate_history: latest === input.hourly_rate_cents
        ? history : [...history, nextRatePeriod(input.hourly_rate_cents)],
      payment_day: input.payment_day,
      payment_day_history: [
        ...((previous?.payment_day_history ?? []) as PaymentDayPeriod[]),
        ...(Number(previous?.payment_day ?? 15) === input.payment_day ? []
          : [{ effective_from: tomorrowCivilDate(isoToday()), payment_day: input.payment_day }]),
      ],
      created_at: String(previous?.created_at ?? now()),
      updated_at: now(),
    };
    await forAccount(operationUid, () => setDoc(reference, record));
    publishFinancialChange(ownerId, externalId);
    return record;
  },
};
export const lessonsApi = {
  list: async (filters: LessonFilters = {}) => {
    let items = (await rows("lessons")).map((row) => asLesson(row));
    if (filters.type)
      items = items.filter((item) => item.type === filters.type);
    if (filters.from)
      items = items.filter((item) => item.lesson_date >= filters.from!);
    if (filters.to)
      items = items.filter((item) => item.lesson_date <= filters.to!);
    if (filters.status === "ACTIVE")
      items = items.filter(
        (item) => item.status === "COMPLETED" || item.status === "FUTURE",
      );
    else if (filters.status)
      items = items.filter((item) => item.status === filters.status);
    items.sort((a, b) => b.lesson_date.localeCompare(a.lesson_date));
    const page = filters.page ?? 1;
    const pageSize = filters.page_size ?? 50;
    return {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      page_size: pageSize,
    };
  },
  createExtra: async (payload: ExtraLessonPayload) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    const id = crypto.randomUUID();
    const record = {
      id,
      class_id: null,
      class_name_snapshot: "Aula extra",
      number: 1,
      ...payload,
      type: "EXTRA",
      active: true,
      canceled: false,
      created_at: now(),
    };
    await forAccount(operationUid, () => setDoc(doc(ref("lessons", operationUid), id), record));
    publishFinancialChange(ownerId, id);
    return asLesson(record);
  },
  cancel: async (id: string) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    const item = (await forAccount(operationUid, () => rows("lessons"))).find((row) => row.id === id);
    if (!item) throw new ApiError(404, "Aula não encontrada.");
    const paymentRows = await forAccount(operationUid, () => rows("payments"));
    if (
      paymentRows.some(
        (row) =>
          String(row.payment_date) === paymentDate(String(item.lesson_date)) && paymentWasReceived(row),
      )
    )
      throw new ApiError(
        409,
        "Aulas de pagamento recebido não podem ser canceladas.",
      );
    await forAccount(operationUid, () => updateDoc(doc(ref("lessons", operationUid), id), { active: false, canceled: true }));
    publishFinancialChange(ownerId, id);
    return asLesson({ ...item, active: false, canceled: true });
  },
};
const paymentDetail = async (date: string): Promise<PaymentDetail> => {
  const dashboard = await dashboardApi.get();
  const payment = dashboard.payments.find((item) => item.payment_date === date);
  if (!payment) throw new ApiError(404, "Pagamento não encontrado.");
  const confirmation = (await rows("payments")).find(
    (item) => item.payment_date === date,
  );
  return {
    ...payment,
    received_at: confirmation ? String(confirmation.received_at) : null,
    confirmation_note: confirmation ? String(confirmation.note ?? "") : null,
  };
};
export const paymentsApi = {
  list: async () => {
    const dashboard = await dashboardApi.get();
    const items = dashboard.payments;
    return { items, total: items.length, next_month_forecast: dashboard.next_month_forecast };
  },
  get: paymentDetail,
  confirm: async (date: string, note = "") => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    const payment = await forAccount(operationUid, () => paymentDetail(date));
    const receivedAt = now();
    const snapshot: DashboardPayment = {
      ...payment,
      status: "RECEIVED",
      lessons: payment.lessons.map((lesson) => ({ ...lesson })),
    };
    await forAccount(operationUid, () => setDoc(doc(ref("payments", operationUid), date), {
      payment_date: date,
      status: "RECEIVED",
      received_at: receivedAt,
      note,
      payment_snapshot: firestorePayload(snapshot),
      created_at: receivedAt,
    }));
    publishFinancialChange(ownerId, date);
    return {
      payment: snapshot,
      received_at: receivedAt,
      note,
    };
  },
  reverse: async (date: string) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    await forAccount(operationUid, () => deleteDoc(doc(ref("payments", operationUid), date)));
    publishFinancialChange(ownerId, date);
  },
  setStatus: async (date: string, status: "RECEIVED" | "OVERDUE") => {
    const operationUid = authUser().uid;
    if (status === "RECEIVED") return paymentsApi.confirm(date);
    const ownerId = authUser().uid;
    await forAccount(operationUid, () => setDoc(doc(ref("payments", operationUid), date), {
      payment_date: date,
      status: "OVERDUE",
      received_at: "",
      created_at: now(),
    }));
    publishFinancialChange(ownerId, date);
  },
  updateLessonFinancialStatus: async (
    paymentDate: string,
    financialLessonId: string,
    sourceLessonId: string | undefined,
    status: "" | FinancialOverrideStatus,
  ) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    if (financialLessonId.startsWith("payroll:")) throw new ApiError(409, "Lançamentos oficiais devem ser corrigidos na Kodland e sincronizados novamente.");
    if (
      (await forAccount(operationUid, () => rows("payments"))).some(
        (row) => String(row.payment_date) === paymentDate && paymentWasReceived(row),
      )
    )
      throw new ApiError(
        409,
        "Competências recebidas não podem ter aulas alteradas.",
      );
    const localLesson = (await forAccount(operationUid, () => rows("lessons"))).find(
      (lesson) => String(lesson.id) === financialLessonId,
    );
    if (localLesson) {
      await forAccount(operationUid, () => updateDoc(doc(ref("lessons", operationUid), financialLessonId), {
        financial_status: status,
        updated_at: now(),
      }));
      publishFinancialChange(ownerId, paymentDate);
      return;
    }
    if (sourceLessonId) {
      await forAccount(operationUid, () => updateDoc(doc(ref("kodland_lessons", operationUid), sourceLessonId), {
        financial_status: status,
        updated_at: now(),
      }));
      publishFinancialChange(ownerId, paymentDate);
      return;
    }
    const id = encodeURIComponent(financialLessonId);
    await forAccount(operationUid, () => setDoc(doc(ref("kodland_financial_overrides", operationUid), id), {
      id,
      financial_lesson_id: financialLessonId,
      financial_status: status,
      created_at: now(),
      updated_at: now(),
    }));
    publishFinancialChange(ownerId, paymentDate);
  },
};
function announceKodlandBrowser(uid: string, mode: string, scope?: string, emit = true, extra: SyncDataDomain[] = []) {
  const domains = [...new Set([...kodlandSyncDomains(mode, scope, mode !== "corrections"), ...extra])];
  notifyStudentNotificationsChanged("source", domains);
  if (emit) publishSyncDataChanged({ uid, scope: mode === "corrections" ? "activities" : "manual", domains, resourceId: mode, revision: now(), completedAt: Date.now() });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nexusclass:kodland-synced", { detail: { mode, scope } }));
    try { window.localStorage.setItem(`nexusclass:kodland-change:${uid}`, crypto.randomUUID()); } catch {}
  }
}
async function persistKodlandBrowserSnapshot(uid: string, snapshot: KodlandSnapshot, mode: KodlandSyncMode, options: KodlandSyncOptions) {
  const owner = () => getFirebaseAuth().currentUser?.uid === uid;
  const assert = () => { options.assertActive?.(); if (!owner()) throw new ApiError(401, "A conta conectada mudou."); };
  const stamp = now();
  let changed = false;
  await updateKodlandBrowser(uid, state => {
    assert();
    const before = structuredClone(state.collections);
    const coveredBefore = JSON.stringify([Object.keys(state.groupCompletedAt).sort(), Object.keys(state.attendanceCompletedAt ?? {}).sort(), state.active]);
    const collection = (name: string) => state.collections[name] ?? [];
    const merge = (name: string, incoming: BrowserRow[]) => {
      const map = new Map(collection(name).map(item => [
        item.id,
        name === "kodland_students" ? sanitizeKodlandStudentRecord(item) : item,
      ]));
      incoming.forEach(item => {
        const previous = map.get(item.id);
        const value = { ...previous, ...item };
        if (name === "kodland_students") {
          Object.assign(value, studentLessonCreditsPatch(item, previous ?? {}), { phone: String(item.phone || previous?.phone || ""), student_phone: String(previous?.student_phone ?? "") });
          map.set(item.id, sanitizeKodlandStudentRecord(value));
        } else {
          map.set(item.id, value);
        }
      });
      state.collections[name] = [...map.values()];
    };
    const replaceGroups = (name: string, incoming: BrowserRow[], groups: string[], windows?: Record<string, string[]>) => {
      const selected = new Set(groups);
      const old = new Map(collection(name).map(item => [item.id, item]));
      const updated = incoming.map(item => old.get(item.id)?.created_at && item.created_at ? { ...item, created_at: old.get(item.id)!.created_at } : item);
      state.collections[name] = [...collection(name).filter(item => !activityRowInScope(item, selected, windows)), ...updated];
    };
    if (mode === "essential" || mode === "schedule") {
      const oldGroups = new Map(collection("kodland_groups").map(item => [String(item.external_id), item]));
      state.collections.kodland_groups = snapshot.groups.map(item => ({ ...oldGroups.get(item.external_id), ...item, id: item.external_id, created_at: oldGroups.get(item.external_id)?.created_at ?? stamp, local_class_id: oldGroups.get(item.external_id)?.local_class_id ?? null }));
      merge("kodland_students", snapshot.students.map(item => ({ ...item, created_at: stamp })));
      state.coreAt = stamp;
      if (snapshot.extra_lessons_synced) merge("kodland_extra_lessons", snapshot.extra_lessons.map(item => ({ ...item, created_at: stamp })));
      if (snapshot.availability_synced) state.collections.kodland_availability = snapshot.availability.map(item => ({ ...item, created_at: stamp }));
    }
    if (mode === "profiles") merge("kodland_students", studentProfileUpdates(collection("kodland_students"), snapshot.students).map(item => ({ ...item, updated_at: stamp })) as BrowserRow[]);
    if (mode === "classroom") {
      const known = new Map(snapshot.groups.map(item => [item.external_id, item]));
      state.collections.kodland_groups = collection("kodland_groups").map(item => {
        const incoming = known.get(String(item.external_id));
        return incoming ? { ...item, next_lesson_date: incoming.next_lesson_date, next_lesson_id: incoming.next_lesson_id, next_lesson_number: incoming.next_lesson_number, next_lesson_title: incoming.next_lesson_title, next_lesson_url: incoming.next_lesson_url } : item;
      });
    }
    if (mode === "corrections") {
      const roster = new Map(snapshot.groups.map(item => [item.external_id, item]));
      state.collections.kodland_groups = collection("kodland_groups").map(item => roster.has(String(item.external_id)) ? { ...item, archived: roster.get(String(item.external_id))!.archived } : item);
      if (options.followupScope !== "attendance") {
        const ids = snapshot.review_group_ids ?? [];
        replaceGroups("kodland_reviews", snapshot.reviews.map(item => ({ ...item, created_at: stamp })), ids, snapshot.review_lesson_ids);
        if (snapshot.task_progress) replaceGroups("kodland_task_progress", snapshot.task_progress.map(validateKodlandTaskProgress), ids, snapshot.review_lesson_ids);
        const ranking = new Map((snapshot.ranking ?? [])
          .filter(item => ids.includes(item.external_class_id) && /^\d+(?:[.,]\d+)?\/\d+(?:[.,]\d+)?$/.test(item.progress_summary))
          .map(item => [item.id, item]));
        state.collections.kodland_students = collection("kodland_students").map(student => {
          const incoming = ranking.get(student.id);
          return incoming && incoming.external_class_id === student.external_class_id
            ? { ...student, progress_summary: incoming.progress_summary }
            : student;
        });
        ids.forEach(id => { state.groupCompletedAt[id] = stamp; });
      }
      if (options.followupScope !== "activities") {
        replaceGroups("kodland_attendance", (snapshot.attendance ?? []).map(item => ({ ...item, created_at: stamp })), snapshot.attendance_group_ids ?? []);
        state.attendanceCompletedAt ??= {};
        for (const id of snapshot.attendance_group_ids ?? []) state.attendanceCompletedAt[id] = stamp;
      }
    }
    const oldLessons = new Map(collection("kodland_lessons").map(item => [item.id, item]));
    const incomingLessons = snapshot.lessons ?? [];
    const obsolete = new Set(staleScheduledKodlandLessonIds(collection("kodland_lessons"), incomingLessons));
    state.collections.kodland_lessons = collection("kodland_lessons").filter(item => !obsolete.has(item.id));
    merge("kodland_lessons", incomingLessons.map(item => {
      const id = kodlandLessonDocumentId(item);
      return { ...mergeSyncedKodlandLesson(item, oldLessons.get(id) as Partial<KodlandLesson> | undefined, stamp), id } as BrowserRow;
    }));
    state.active = true; state.updatedAt = stamp;
    changed = syncedCollectionsChanged(before, state.collections) || coveredBefore !== JSON.stringify([Object.keys(state.groupCompletedAt).sort(), Object.keys(state.attendanceCompletedAt ?? {}).sort(), state.active]);
  }, owner);
  return changed;
}

const studentPrivacyCleanup = new Set<string>();
const sameRecord = (left: Record<string, unknown>, right: Record<string, unknown>) => {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));
};

/** Remove legacy e-mail/responsible fields the first time students are read. */
const privacyCleanupInFlight = new Map<string, Promise<void>>();
/** Concurrent first reads share one cleanup pass instead of each re-reading the collection. */
function sharedCleanup(key: string, done: Set<string>, run: () => Promise<void>): Promise<void> {
  if (done.has(key)) return Promise.resolve();
  let pending = privacyCleanupInFlight.get(key);
  if (!pending) {
    pending = run().finally(() => { if (privacyCleanupInFlight.get(key) === pending) privacyCleanupInFlight.delete(key); });
    privacyCleanupInFlight.set(key, pending);
  }
  return pending;
}
function ensureStudentPrivacyCleanup(uid: string): Promise<void> {
  return sharedCleanup(`kodland:${uid}`, studentPrivacyCleanup, () => runStudentPrivacyCleanup(uid));
}
async function runStudentPrivacyCleanup(uid: string) {
  const local = await readKodlandBrowser(uid);
  if (local?.active) {
    const current = local.collections.kodland_students ?? [];
    const sanitized = current.map((item) => sanitizeKodlandStudentRecord(item) as BrowserRow);
    if (current.some((item, index) => !sameRecord(item, sanitized[index]))) {
      await updateKodlandBrowser(uid, (state) => {
        state.collections.kodland_students = (state.collections.kodland_students ?? []).map((item) => sanitizeKodlandStudentRecord(item) as BrowserRow);
      }, () => getFirebaseAuth().currentUser?.uid === uid);
    }
    studentPrivacyCleanup.add(uid);
    return;
  }
  const snapshot = await forAccount(uid, () => getDocs(ref("kodland_students", uid)));
  const writes = snapshot.docs.flatMap((item) => {
    const raw = { ...(item.data() as Row), id: item.id };
    const safe = sanitizeKodlandStudentRecord(raw) as Row;
    return sameRecord(raw, safe)
      ? []
      : [(batch: FirebaseWriteBatch) => batch.set(doc(ref("kodland_students", uid), item.id), firestorePayload(safe))];
  });
  if (writes.length) await forAccount(uid, () => commitWrites(writes));
  studentPrivacyCleanup.add(uid);
}

const manualStudentPrivacyCleanup = new Set<string>();
function ensureManualStudentPrivacyCleanup(uid: string): Promise<void> {
  return sharedCleanup(`manual:${uid}`, manualStudentPrivacyCleanup, () => runManualStudentPrivacyCleanup(uid));
}
async function runManualStudentPrivacyCleanup(uid: string) {
  const snapshot = await forAccount(uid, () => getDocs(ref("manual_students", uid)));
  const writes = snapshot.docs.flatMap((item) => {
    const raw = { ...(item.data() as Row), id: item.id };
    const safe = sanitizeManualStudentRecord(raw) as Row;
    return sameRecord(raw, safe)
      ? []
      : [(batch: FirebaseWriteBatch) => batch.set(doc(ref("manual_students", uid), item.id), firestorePayload(safe))];
  });
  if (writes.length) await forAccount(uid, () => commitWrites(writes));
  manualStudentPrivacyCleanup.add(uid);
}

async function syncKodlandBrowser(username: string, password: string, mode: KodlandSyncMode, options: KodlandSyncOptions): Promise<KodlandSyncResult> {
  const user = authUser();
  const owner = () => getFirebaseAuth().currentUser?.uid === user.uid;
  const assert = () => { options.assertActive?.(); if (!owner()) throw new ApiError(401, "A conta conectada mudou."); };
  const syncId = crypto.randomUUID();
  // Load the last confirmed local snapshot; no Firestore preflight is needed.
  let previous = await readKodlandBrowser(user.uid);
  assert();
  if (!previous?.coreAt && mode !== "essential" && mode !== "schedule") {
    await syncKodlandBrowser(username, password, "essential", { ...options, correctionGroupIds: undefined, followupScope: undefined });
    assert();
    previous = await readKodlandBrowser(user.uid);
  }
  options.onProgress?.("Consultando a Kodland…", syncId);
  const pending = (previous?.collections.kodland_extra_lessons ?? []).filter(item => !item.completed && !["DONE", "ACCOUNTED"].includes(String(item.manual_status))).map(item => String(item.external_student_id));
  const snapshot = await requestKodlandJson<KodlandSnapshot>({ username, password, mode, activity_windows: options.activityWindows, profile_student_ids: options.profileStudentIds, correction_group_ids: options.correctionGroupIds, refresh_schedule: options.refreshSchedule, followup_scope: options.followupScope, pending_extra_student_ids: pending }, () => user.getIdToken(), syncId);
  assert();
  options.onProgress?.("Salvando atualização…", syncId);
  const changed = await persistKodlandBrowserSnapshot(user.uid, snapshot, mode, options);
  if (mode === "corrections" && options.followupScope !== "attendance" && !options.automatic) {
    const state = await readKodlandBrowser(user.uid); assert();
    const groups = new Set(snapshot.review_group_ids ?? []);
    const latest = latestKodlandLessons((state?.collections.kodland_lessons ?? []) as unknown as KodlandLesson[], Date.now(), (state?.collections.kodland_groups ?? []) as unknown as KodlandGroup[]);
    for (const lesson of latest.filter(item => groups.has(item.external_class_id) && item.source_lesson_id && ["pending", "error"].includes(item.materials_status ?? ""))) {
      assert(); options.onProgress?.("Identificando atividades da última aula…", syncId);
      try { await kodlandApi.loadLessonMaterials(lesson, username, password); } catch { /* Keep unknown tasks unknown; the bounded automatic dependency can retry. */ }
    }
  }
  assert();
  if (mode === "corrections" && options.followupScope !== "attendance") for (const id of snapshot.review_group_ids ?? []) if (!options.activityWindows?.[id]) markRefreshed(user.uid, `activity-history:${id}`);
  const rosterChanged = mode === "corrections" && snapshot.groups.some(item => (previous?.collections.kodland_groups ?? []).some(old => old.external_id === item.external_id && Boolean(old.archived) !== item.archived));
  if (changed) announceKodlandBrowser(user.uid, mode, options.followupScope, true, rosterChanged ? ["agenda"] : []);
  else if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("nexusclass:kodland-synced", { detail: { mode, scope: options.followupScope } }));
  return { storage: "browser", group_count: snapshot.groups.length, student_count: snapshot.students.length, lesson_count: snapshot.lessons.length, extra_lesson_count: snapshot.extra_lessons.length, review_count: snapshot.reviews.length, attendance_count: snapshot.attendance?.length ?? 0, progress_count: snapshot.task_progress?.length ?? 0, group_ids: snapshot.groups.filter(item => !item.archived).map(item => item.external_id) };
}

export const kodlandApi = {
  /** Patches only the requested operational fields; shared coordinator supplies cancellation/lease guards. */
  syncScope: async (username: string, password: string, input: KodlandScopedRequest, context?: SyncExecutionContext, options: { automatic?: boolean; assertActive?: () => void } = {}): Promise<KodlandScopedResult> => {
    const owner = authUser(), uid = owner.uid;
    const execute = async (): Promise<KodlandScopedResult> => {
    const assertOwner = () => { context?.assertCurrent(); if (getFirebaseAuth().currentUser?.uid !== uid || (context && context.uid !== uid)) throw new ApiError(401, "A conta conectada mudou durante a atualização."); };
    const beforePersist = async () => { assertOwner(); await context?.assertLease(); assertOwner(); };
    assertOwner();
    const syncId = crypto.randomUUID();
    const browser = await forAccount(uid, () => readKodlandBrowser(uid));
    const browserOccurrence = browser?.active && Boolean(input.occurrence) && ["attendance", "extra_final_check", "recordings", "call_link"].includes(input.scope);
    const browserDiscovery = browser?.active && input.scope === "extras_discovery";
    const browserCall = browserOccurrence && input.scope === "call_link";
    if (browserOccurrence) {
      const requested = input.occurrence!;
      const collectionName = requested.kind === "lesson" ? "kodland_lessons" : "kodland_extra_lessons";
      const row = browser!.collections[collectionName]?.find(item => item.id === requested.id);
      const sourceLessonId = requested.kind === "lesson" ? String(row?.source_lesson_id || requested.id) : requested.id;
      if (!row || String(row.external_class_id) !== requested.group_id || sourceLessonId !== requested.source_lesson_id || String(row.lesson_date).slice(0, 10) !== requested.lesson_date || String(row.start_time).slice(0, 5) !== requested.start_time || String(row.end_time).slice(0, 5) !== requested.end_time) throw new ApiError(409, "O horário da aula mudou. Atualize a agenda.");
    }
    const payload = await requestKodlandJson<KodlandScopedPayload>({ username, password, mode: "scoped", scoped_request: input, ...(browserOccurrence || browserDiscovery ? { browser_occurrence: true } : {}) }, () => owner.getIdToken(), syncId, 60_000, context?.signal);
    assertOwner();
    if (!payload.scoped || payload.scoped.scope !== input.scope || typeof payload.scoped.complete !== "boolean") throw new ApiError(502, "Resposta da atualização incompleta.");
    const result = { ...payload.scoped, updated: 0 };
    const createdAt = now(), writes: Array<(batch: FirebaseWriteBatch) => void> = [];
    if (browserDiscovery) {
      if (!Array.isArray(payload.extra_lessons)) throw new ApiError(502, "Resposta das aulas extras incompleta.");
      let inserted = 0;
      await beforePersist();
      await updateKodlandBrowser(uid, state => {
        assertOwner();
        const extras = state.collections.kodland_extra_lessons ?? [];
        const students = state.collections.kodland_students ?? [];
        const known = new Set(extras.map(item => item.id));
        for (const item of payload.extra_lessons!) {
          if (!item.id || item.id.includes("/") || !item.id.startsWith("kodland-extra-")) throw new ApiError(502, "Identificador da aula extra inválido.");
          if (known.has(item.id)) continue;
          const student = students.find(value => String(value.external_id) === item.external_student_id);
          extras.push({ ...item, external_class_id: item.external_class_id || String(student?.external_class_id ?? ""), external_class_name: item.external_class_name === "Aula extra" ? String(student?.external_class_name ?? item.external_class_name) : item.external_class_name, student_name: student?.name || item.student_name, manual_status: item.completed ? "DONE" : "PENDING", created_at: createdAt });
          known.add(item.id); inserted++;
        }
        state.collections.kodland_extra_lessons = extras;
      }, () => getFirebaseAuth().currentUser?.uid === uid);
      result.updated = inserted;
      announceKodlandBrowser(uid, input.scope, undefined, false);
      publishSyncDataChanged({ uid, scope: input.scope, domains: ["agenda", "payments"], resourceId: "week", revision: createdAt, completedAt: Date.now() });
      return { ...result, domains: ["agenda", "payments"] };
    }
    if (browserCall) {
      const item = input.occurrence!;
      if (result.occurrence_key !== scopedOccurrenceKey(item, input.time_zone) || (result.call_url && !validClassroomUrl(result.call_url))) throw new ApiError(502, "Resposta da chamada inválida.");
      if (result.call_url) {
        await beforePersist();
        await updateKodlandBrowser(uid, state => {
          const collectionName = item.kind === "lesson" ? "kodland_lessons" : "kodland_extra_lessons";
          const current = state.collections[collectionName]?.find(row => row.id === item.id);
          const sourceLessonId = item.kind === "lesson" ? String(current?.source_lesson_id || item.id) : item.id;
          if (!current || String(current.external_class_id) !== item.group_id || sourceLessonId !== item.source_lesson_id || String(current.lesson_date).slice(0, 10) !== item.lesson_date || String(current.start_time).slice(0, 5) !== item.start_time || String(current.end_time).slice(0, 5) !== item.end_time) throw new ApiError(409, "A aula mudou durante a atualização.");
          Object.assign(current, { call_url: result.call_url, call_occurrence_key: scopedOccurrenceKey(item, input.time_zone), call_checked_at: createdAt, call_expires_at: new Date(occurrenceTimes(scopedOccurrence(item), input.time_zone)!.end).toISOString() });
        }, () => { assertOwner(); return true; });
        result.updated = 1;
        announceKodlandBrowser(uid, "classroom", undefined, false);
        publishSyncDataChanged({ uid, scope: "call_link", domains: ["call_link", "agenda"], resourceId: item.id, revision: createdAt, completedAt: Date.now() });
      }
      return { ...result, domains: ["call_link", "agenda"] };
    }
    if (browserOccurrence) {
      const item = input.occurrence!;
      if (payload.scoped.occurrence_key !== scopedOccurrenceKey(item, input.time_zone)) throw new ApiError(409, "O horário da aula mudou. Atualize a agenda.");
      if (input.scope === "attendance" && !Array.isArray(payload.attendance)) throw new ApiError(502, "Resposta de presença incompleta.");
      if (input.scope === "extra_final_check" && (item.kind !== "extra" || typeof result.final_completed !== "boolean" || !result.complete)) throw new ApiError(502, "O relatório ainda não confirmou a aula extra.");
      let domains: SyncDataDomain[] = [];
      const collectionName = item.kind === "lesson" ? "kodland_lessons" : "kodland_extra_lessons";
      await beforePersist();
      await updateKodlandBrowser(uid, state => {
        assertOwner();
        const rows = state.collections[collectionName] ?? [];
        const current = rows.find(row => row.id === item.id);
        if (!current || String(current.external_class_id) !== item.group_id || String(current.lesson_date).slice(0, 10) !== item.lesson_date || String(current.start_time).slice(0, 5) !== item.start_time || String(current.end_time).slice(0, 5) !== item.end_time || (item.kind === "lesson" && String(current.source_lesson_id || item.id) !== item.source_lesson_id)) throw new ApiError(409, "A aula mudou durante a atualização.");
        if (input.scope === "attendance") {
          const attendance = state.collections.kodland_attendance ?? [];
          const byId = new Map(attendance.map((row, index) => [row.id, index]));
          for (const row of payload.attendance ?? []) {
            if (!row.id || row.id.includes("/") || row.external_class_id !== item.group_id || row.lesson_id !== item.source_lesson_id) throw new ApiError(502, "Presença fora da aula solicitada.");
            const previous = byId.get(row.id);
            const value = { ...row, created_at: createdAt };
            if (previous === undefined) { byId.set(row.id, attendance.length); attendance.push(value); }
            else attendance[previous] = { ...attendance[previous], ...value };
          }
          state.collections.kodland_attendance = attendance;
          result.updated = payload.attendance?.length ?? 0;
          domains = ["attendance"];
        } else if (input.scope === "extra_final_check") {
          Object.assign(current, { final_checked_at: createdAt, ...(current.manual_status === "DONE" || current.manual_status === "ACCOUNTED" ? {} : { completed: result.final_completed, ...(result.final_completed ? { manual_status: "DONE" } : {}) }) });
          result.updated = 1; domains = ["agenda", "payments"];
        } else if (input.scope === "recordings") {
          if (result.recording_url && /^https?:\/\//i.test(result.recording_url) && !current.recording_url) { current.recording_url = result.recording_url; result.updated = 1; }
          domains = ["recordings", "agenda"];
        }
        state.collections[collectionName] = rows;
      }, () => getFirebaseAuth().currentUser?.uid === uid);
      announceKodlandBrowser(uid, input.scope, undefined, false);
      publishSyncDataChanged({ uid, scope: input.scope, domains, resourceId: item.id, revision: createdAt, completedAt: Date.now() });
      return { ...result, domains };
    }
    const reference = (name: string, id: string) => doc(ref(name, uid), id);
    const domains: SyncDataDomain[] = [];
    if (input.scope === "activities" || input.scope === "ranking") {
      if (!Array.isArray(payload.reviews) || !Array.isArray(payload.task_progress) || !Array.isArray(payload.ranking) || !Array.isArray(payload.review_group_ids) || typeof result.ranking_complete !== "boolean") throw new ApiError(502, "Resposta das atividades incompleta.");
      const groups = new Set(payload.review_group_ids);
      const [previousReviews, previousProgress, students] = await Promise.all([input.scope === "activities" ? rows("kodland_reviews") : Promise.resolve([]), input.scope === "activities" ? rows("kodland_task_progress") : Promise.resolve([]), rows("kodland_students")]);
      assertOwner();
      const knownStudents = new Map(students.map(item => [String(item.id), item]));
      const incomingReviews = new Set<string>(), incomingProgress = new Set<string>();
      const reviewById = new Map(previousReviews.map(item => [String(item.id), item]));
      const progressById = new Map(previousProgress.map(item => [String(item.id), item]));
      for (const item of input.scope === "activities" ? payload.reviews : []) {
        if (!item.id || item.id.includes("/") || !groups.has(item.external_class_id)) throw new ApiError(502, "Atividade fora do escopo solicitado.");
        incomingReviews.add(item.id);
        const payload = firestorePayload({ ...item, created_at: reviewById.get(item.id)?.created_at ?? createdAt });
        if (kodlandDocumentChanged(reviewById.get(item.id), payload)) writes.push(batch => batch.set(reference("kodland_reviews", item.id), payload));
      }
      for (const item of input.scope === "activities" ? payload.task_progress.map(validateKodlandTaskProgress) : []) {
        if (!groups.has(item.external_class_id)) throw new ApiError(502, "Progresso fora do escopo solicitado.");
        incomingProgress.add(item.id); if (kodlandDocumentChanged(progressById.get(item.id), item)) writes.push(batch => batch.set(reference("kodland_task_progress", item.id), item));
      }
      for (const item of previousReviews) if (groups.has(String(item.external_class_id)) && !incomingReviews.has(String(item.id))) writes.push(batch => batch.delete(reference("kodland_reviews", String(item.id))));
      for (const item of previousProgress) if (groups.has(String(item.external_class_id)) && !incomingProgress.has(String(item.id))) writes.push(batch => batch.delete(reference("kodland_task_progress", String(item.id))));
      for (const item of payload.ranking) {
        const previous = knownStudents.get(item.id);
        if (previous && previous.progress_summary !== item.progress_summary && groups.has(item.external_class_id) && previous.external_class_id === item.external_class_id && /^\d+(?:[.,]\d+)?\/\d+(?:[.,]\d+)?$/.test(item.progress_summary)) writes.push(batch => batch.update(reference("kodland_students", item.id), { progress_summary: item.progress_summary }));
      }
      domains.push(...(input.scope === "activities" ? ["activities", "ranking"] as const : ["ranking"] as const));
    } else if (input.scope === "extras_discovery") {
      if (!Array.isArray(payload.extra_lessons)) throw new ApiError(502, "Resposta das aulas extras incompleta.");
      const students = await rows("kodland_students"); assertOwner();
      for (const item of payload.extra_lessons) {
        if (!item.id || item.id.includes("/") || !item.id.startsWith("kodland-extra-")) throw new ApiError(502, "Identificador da aula extra inválido.");
        const student = students.find(student => String(student.external_id) === item.external_student_id);
        const target = reference("kodland_extra_lessons", item.id);
        await beforePersist();
        const inserted = await runTransaction(getFirebaseDb(), async transaction => {
          const current = await transaction.get(target); assertOwner();
          if (current.exists()) return false;
          transaction.set(target, firestorePayload({ ...item, external_class_id: item.external_class_id || String(student?.external_class_id ?? ""), external_class_name: item.external_class_name === "Aula extra" ? String(student?.external_class_name ?? item.external_class_name) : item.external_class_name, student_name: student?.name || item.student_name, manual_status: item.completed ? "DONE" : "PENDING", created_at: createdAt })); return true;
        });
        if (inserted) result.updated++;
      }
      domains.push("agenda", "payments");
    } else {
      const item = input.occurrence;
      if (!item || payload.scoped.occurrence_key !== scopedOccurrenceKey(item, input.time_zone)) throw new ApiError(409, "O horário da aula mudou. Atualize a agenda.");
      const collectionName = item.kind === "lesson" ? "kodland_lessons" : "kodland_extra_lessons";
      const target = reference(collectionName, item.id);
      if (input.scope === "attendance" && !Array.isArray(payload.attendance)) throw new ApiError(502, "Resposta de presença incompleta.");
      if (input.scope === "extra_final_check" && (item.kind !== "extra" || typeof result.final_completed !== "boolean" || !result.complete)) throw new ApiError(502, "O relatório ainda não confirmou a aula extra.");
      if (input.scope === "call_link" && result.call_url && !validClassroomUrl(result.call_url)) throw new ApiError(502, "Link da chamada inválido.");
      await beforePersist();
      result.updated += await runTransaction(getFirebaseDb(), async transaction => {
        const current = (await transaction.get(target)).data(); assertOwner();
        if (!current || String(current.lesson_date).slice(0, 10) !== item.lesson_date || String(current.start_time).slice(0, 5) !== item.start_time || String(current.end_time).slice(0, 5) !== item.end_time || String(current.external_class_id) !== item.group_id || (item.kind === "lesson" && String(current.source_lesson_id || item.id) !== item.source_lesson_id)) throw new ApiError(409, "A aula mudou durante a atualização.");
        // Retried transaction reads the latest manual state and occurrence before applying patches.
        await context?.assertLease(); assertOwner();
        if (input.scope === "attendance") {
          for (const row of payload.attendance!) {
            if (!row.id || row.id.includes("/") || row.external_class_id !== item.group_id || row.lesson_id !== item.source_lesson_id) throw new ApiError(502, "Presença fora da aula solicitada.");
            transaction.set(reference("kodland_attendance", row.id), firestorePayload({ ...row, created_at: createdAt }), { merge: true });
          }
          return payload.attendance!.length;
        }
        if (input.scope === "extra_final_check") {
          transaction.update(target, { final_checked_at: createdAt, ...(current.manual_status === "DONE" || current.manual_status === "ACCOUNTED" ? {} : { completed: result.final_completed, ...(result.final_completed ? { manual_status: "DONE" } : {}) }) });
          return 1;
        }
        if (input.scope === "recordings" && result.recording_url && /^https?:\/\//i.test(result.recording_url)) {
          if (!current.recording_url) { transaction.update(target, { recording_url: result.recording_url }); return 1; }
        }
        if (input.scope === "call_link" && result.call_url) {
          transaction.update(target, { call_url: result.call_url, call_occurrence_key: scopedOccurrenceKey(item, input.time_zone), call_checked_at: createdAt, call_expires_at: new Date(occurrenceTimes(scopedOccurrence(item), input.time_zone)!.end).toISOString() }); return 1;
        }
        return 0;
      });
      if (input.scope === "attendance") domains.push("attendance");
      else if (input.scope === "extra_final_check") domains.push("agenda", "payments");
      else if (input.scope === "recordings") domains.push("recordings", "agenda");
      else if (input.scope === "call_link") domains.push("call_link", "agenda");
    }
    if (writes.length) { await beforePersist(); await commitWrites(writes, beforePersist); result.updated += writes.length; }
    assertOwner();
    if (!context) {
      if (domains.includes("activities") || domains.includes("attendance")) notifyStudentNotificationsChanged("source", domains);
      publishSyncDataChanged({ uid, scope: input.scope, domains, resourceId: input.occurrence?.id ?? input.group_ids?.join(",") ?? "week", revision: createdAt, completedAt: Date.now() });
    }
    return { ...result, domains };
    };
    const browser = await forAccount(uid, () => readKodlandBrowser(uid));
    return browser?.active ? withKodlandBrowserLock(uid, options.automatic === true, execute) : (options.automatic ? withKodlandAutoSyncLock : withKodlandSyncLock)(uid, execute);
  },
  browserState: async () => readKodlandBrowser(authUser().uid),
  automaticState: async (): Promise<Record<string, { attempts: number; at: string; complete: boolean }>> => {
    const local = await readKodlandBrowser(authUser().uid);
    if (local?.active) return local.automatic;
    const snapshot = await getDoc(doc(ref("sync_status"), "automatic"));
    return (snapshot.data()?.tasks ?? {}) as Record<string, { attempts: number; at: string; complete: boolean }>;
  },
  saveAutomaticTask: async (id: string, value: { attempts: number; at: string; complete: boolean }) => {
    const uid = authUser().uid;
    if ((await readKodlandBrowser(uid))?.active) {
      await updateKodlandBrowser(uid, state => { state.automatic[id] = value; }, () => getFirebaseAuth().currentUser?.uid === uid);
      return;
    }
    const target = doc(ref("sync_status", uid), "automatic");
    let active = true;
    try { await readKodlandLocal(() => runTransaction(getFirebaseDb(), async transaction => {
      const snapshot = await transaction.get(target);
      if (!active || getFirebaseAuth().currentUser?.uid !== uid) throw new ApiError(401, "A conta mudou durante a sincronização.");
      const tasks = snapshot.data()?.tasks ?? {};
      const retained = Object.entries(tasks).filter(([, item]) => Date.parse(String((item as { at?: string })?.at ?? "")) > Date.now() - 7 * 86400000).slice(-400);
      transaction.set(target, { tasks: { ...Object.fromEntries(retained), [id]: value } });
    }), crypto.randomUUID(), "Controle da atualização automática"); } finally { active = false; }
  },
  attendanceForGroup: async (groupId: string): Promise<KodlandAttendance[]> => {
    const local = await readKodlandBrowserRows(authUser().uid, "kodland_attendance");
    return local ? local.filter(item => item.external_class_id === groupId) as KodlandAttendance[] : (await getDocs(query(ref("kodland_attendance"), where("external_class_id", "==", groupId)))).docs.map(item => ({ ...item.data(), id: item.id }) as KodlandAttendance);
  },
  followupState: async (): Promise<{ updatedAt: Record<string, string>; blockedGroups: string[] }> => {
    const local = await readKodlandBrowser(authUser().uid);
    if (local?.active) return { updatedAt: local.groupCompletedAt, blockedGroups: [] };
    const status = await getDoc(doc(ref("sync_status"), "corrections"));
    const data = status.data();
    const values = data?.group_completed_at;
    const updatedAt = values && typeof values === "object" ? Object.fromEntries(Object.entries(values).filter((entry): entry is [string, string] => typeof entry[1] === "string" && Number.isFinite(Date.parse(entry[1])))) : {};
    const states = data?.group_status && typeof data.group_status === "object" ? Object.entries(data.group_status) : [];
    const blockedGroups = states.filter(([, value]) => value === "failed" || value === "running").map(([id]) => id);
    return { updatedAt, blockedGroups: data?.status === "failed" && !states.length ? Object.keys(updatedAt) : blockedGroups };
  },
  scheduleLastUpdatedAt: async (): Promise<string | null> => {
    const local = await readKodlandBrowser(authUser().uid);
    if (local?.active) return local.coreAt || null;
    const status = await getDoc(doc(ref("sync_status"), "schedule"));
    const completedAt = status.data()?.completed_at;
    return typeof completedAt === "string" && !Number.isNaN(Date.parse(completedAt))
      ? completedAt
      : null;
  },
  groups: async () => ({
    items: (await rows("kodland_groups")) as unknown as KodlandGroup[],
  }),
  students: async () => {
    const uid = authUser().uid;
    await ensureStudentPrivacyCleanup(uid);
    return {
      items: (await rows("kodland_students")).map((item) => sanitizeKodlandStudentRecord(item)).filter(
        (item) => !item.hidden,
      ) as unknown as KodlandStudent[],
    };
  },
  reviews: async () => ({
    items: (await rows("kodland_reviews")) as unknown as KodlandReview[],
  }),
  taskProgress: async () => ({ items: (await allRows("kodland_task_progress", authUser().uid, false)).map(validateKodlandTaskProgress) }),
  notificationSyncStatus: async () => {
    const local = await readKodlandBrowser(authUser().uid);
    if (local?.active) {
      const ready = (local.collections.kodland_groups ?? []).filter(group => !group.archived).every(group => Boolean(local.groupCompletedAt[String(group.external_id)] && local.attendanceCompletedAt?.[String(group.external_id)]));
      return { status: ready ? "complete" : "running", completed_at: local.updatedAt, sync_id: local.updatedAt, followup_status: ready ? "complete" : "running", followup_sync_id: local.updatedAt };
    }
    const [snapshot, followup] = await Promise.all([getDoc(doc(ref("sync_status"), "kodland")), getDoc(doc(ref("sync_status"), "corrections"))]);
    if (!snapshot.exists()) return null;
    const main = snapshot.data() as { status?: string; mode?: string; sync_id?: string; completed_at?: string };
    const detail = followup.data();
    const groupStates = detail?.group_status && typeof detail.group_status === "object" ? Object.values(detail.group_status) : [];
    const followupStatus = groupStates.includes("failed") ? "failed" : groupStates.includes("running") ? "running" : typeof detail?.status === "string" ? detail.status : undefined;
    return { ...main, main_status: main.status, group_status: detail?.group_status as Record<string, string> | undefined, followup_status: followupStatus ?? null, followup_sync_id: detail?.sync_id ?? null, status: main.status !== "complete" ? main.status : followupStatus === "running" || followupStatus === "failed" ? followupStatus : main.status };
  },
  attendance: async () => ({
    items: (await rows("kodland_attendance")) as unknown as KodlandAttendance[],
  }),
  lessons: async () => ({
    items: (await rows("kodland_lessons")) as unknown as KodlandLesson[],
  }),
  extraLessons: async () => ({
    items: (await rows(
      "kodland_extra_lessons",
    )) as unknown as KodlandExtraLesson[],
  }),
  availability: async () => ({
    items: (await rows(
      "kodland_availability",
    )) as unknown as KodlandAvailability[],
  }),
  updateLessonFinancialStatus: async (id: string, status: string) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    await forAccount(operationUid, () => updateDoc(doc(ref("kodland_lessons", operationUid), id), {
      financial_status: status,
      updated_at: now(),
    }));
    publishFinancialChange(ownerId, id);
  },
  updateExtraStatus: async (
    id: string,
    manualStatus: KodlandExtraManualStatus,
  ) => {
    const operationUid = authUser().uid;
    const ownerId = authUser().uid;
    const current = (await forAccount(operationUid, () => rows("kodland_extra_lessons"))).find(
      (item) => String(item.id) === id,
    );
    if (!current) throw new Error("A aula extra não foi encontrada.");
    const updated = {
      ...current,
      manual_status: manualStatus,
      completed: manualStatus === "DONE",
      updated_at: now(),
    };
    await forAccount(operationUid, () => updateDoc(doc(ref("kodland_extra_lessons", operationUid), id), updated));
    publishFinancialChange(ownerId, id);
    return updated as unknown as KodlandExtraLesson;
  },
  sync: async (
    username: string,
    password: string,
    mode: KodlandSyncMode = "essential",
    options: KodlandSyncOptions = {},
    execution?: SyncExecutionContext,
  ): Promise<KodlandSyncResult> => {
    const firebaseUser = authUser();
    const assertOwner = () => { execution?.assertCurrent(); options.assertActive?.(); if (getFirebaseAuth().currentUser?.uid !== firebaseUser.uid) throw new ApiError(401, "A conta conectada mudou durante a atualização."); };
    const beforePersist = async () => { assertOwner(); await execution?.assertLease(); assertOwner(); };
    const firebaseUserId = firebaseUser.uid;
    const syncId = crypto.randomUUID();
    const storage = options.storage ?? await kodlandStoragePolicy();
    if (storage === "browser") {
      const run = () => {
        if (getFirebaseAuth().currentUser?.uid !== firebaseUserId) throw new ApiError(401, "A conta conectada mudou.");
        return observeOperation<KodlandSyncResult>("kodland_sync", () => syncKodlandBrowser(username, password, mode, options), { scope: mode, trigger: options.automatic ? "automatic" : "manual", reference: syncId });
      };
      if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(`nexusclass:kodland-browser:${firebaseUserId}`, { ifAvailable: options.automatic === true }, async lock => {
        if (!lock) throw new KodlandAutoSyncBusyError("Outra atualização local está em andamento.");
        return run();
      });
      return run();
    }
    const acquire = (options.automatic ?? options.refreshSchedule === false) ? withKodlandAutoSyncLock : withKodlandSyncLock;
    return acquire(firebaseUserId, () => observeOperation<KodlandSyncResult>("kodland_sync", async () => {
    if (getFirebaseAuth().currentUser?.uid !== firebaseUserId) throw new ApiError(401, "Sua conta foi alterada. Entre novamente.");
    options.assertActive?.();
    const syncCollection = (name: string) => ref(name, firebaseUserId);
    const progress = (message: string) => { options.assertActive?.(); options.onProgress?.(message, syncId); };
    let unchanged = 0;
    const changed = (previous: Row | undefined, incoming: object) => {
      const different = kodlandDocumentChanged(previous, firestorePayload(incoming) as Row);
      if (!different) unchanged++;
      return different;
    };
    const writeProgress = {
      batchSize: 100, concurrency: 1,
      onProgress: (confirmed: number, total: number) => progress(total
        ? `Firebase: ${confirmed}/${total} alterações confirmadas; ${unchanged} registros sem mudanças.`
        : `Dados já atualizados; ${unchanged} registros sem mudanças. Confirmando sincronização…`),
    };
    const readLocal = (name: string) => readKodlandLocal(() => allRows(name, firebaseUserId, true), syncId, `Leitura de ${name}`);
    progress("Lendo extras salvos no Firebase…");
    const syncStatusRef = doc(syncCollection("sync_status"), "kodland");
    const pendingExtraStudentIds = mode === "corrections" || mode === "profiles" || mode === "classroom" ? [] : [
      ...new Set(
        (await readLocal("kodland_extra_lessons"))
          .filter(
            (lesson) =>
              lesson.completed !== true &&
              lesson.manual_status !== "DONE" &&
              lesson.manual_status !== "ACCOUNTED",
          )
          .map((lesson) => String(lesson.external_student_id ?? ""))
          .filter(Boolean),
      ),
    ];
    assertOwner();
    options.assertActive?.();
    progress("Consultando a Kodland…");
    const snapshot = await requestKodlandJson<KodlandSnapshot>({ username, password, mode, activity_windows: options.activityWindows, profile_student_ids: options.profileStudentIds, pending_extra_student_ids: pendingExtraStudentIds, correction_group_ids: options.correctionGroupIds, refresh_schedule: options.refreshSchedule, followup_scope: options.followupScope }, () => firebaseUser.getIdToken(), syncId);
    options.assertActive?.();
    if (getFirebaseAuth().currentUser?.uid !== firebaseUserId) {
      throw new ApiError(401, "A conta conectada mudou. Inicie a sincronização novamente.");
    }
    const followupGroups = [...new Set([...(snapshot.review_group_ids ?? []), ...(snapshot.attendance_group_ids ?? []), ...snapshot.groups.filter(group => group.archived).map(group => group.external_id)])];
    let persistencePhase: "leitura" | "gravação" = "leitura";
    try {
    progress("Registrando início da gravação no Firebase…");
    const createdAt = now();
    await beforePersist();
    if (mode === "corrections") await setDoc(doc(syncCollection("sync_status"), "corrections"), { status: "running", sync_id: syncId, group_status: Object.fromEntries(followupGroups.map(id => [id, "running"])) }, { merge: true });
    await setDoc(syncStatusRef, {
      status: "running",
      sync_id: syncId,
      mode,
      started_at: createdAt,
    });
    let sourceChanged = true;
    let rosterChanged = false;
    const finish = async <T,>(result: T) => {
      options.assertActive?.();
      progress("Confirmando conclusão no Firebase…");
      const completedAt = now();
      await beforePersist();
      await setDoc(syncStatusRef, {
        status: "complete",
        sync_id: syncId,
        mode,
        completed_at: completedAt,
      });
      if (mode === "schedule" || mode === "essential") {
        await beforePersist();
        await setDoc(doc(syncCollection("sync_status"), "schedule"), {
          completed_at: completedAt,
        });
      }
      if (mode === "corrections") {
        const ids = followupGroups;
        await setDoc(doc(syncCollection("sync_status"), "corrections"), { status: "complete", sync_id: syncId, group_status: Object.fromEntries(ids.map(id => [id, "complete"])), ...(options.followupScope === "attendance" ? {} : { group_completed_at: Object.fromEntries(ids.map(id => [id, completedAt])) }) }, { merge: true });
      }
      if ((await readKodlandBrowser(firebaseUserId))?.active) await persistKodlandBrowserSnapshot(firebaseUserId, snapshot, mode, options);
      if (mode === "corrections" && options.followupScope !== "attendance") for (const id of snapshot.review_group_ids ?? []) if (!options.activityWindows?.[id]) markRefreshed(firebaseUserId, `activity-history:${id}`);
      const changedDomains = kodlandSyncDomains(mode, options.followupScope, options.refreshSchedule !== false);
      if (rosterChanged && !changedDomains.includes("agenda")) changedDomains.push("agenda");
      if (sourceChanged) {
        notifyStudentNotificationsChanged("source", changedDomains);
        publishSyncDataChanged({ uid: firebaseUserId, scope: mode === "corrections" ? "activities" : "extras_discovery", domains: changedDomains, resourceId: mode, revision: completedAt, completedAt: Date.now() });
        if (typeof window !== "undefined") {
          try { window.localStorage.setItem(`nexusclass:kodland-change:${firebaseUserId}`, syncId); } catch { /* Storage can be disabled; in-tab scheduling still works. */ }
        }
      }
      if (mode === "corrections") for (const id of followupGroups) {
        if (options.followupScope !== "attendance") markRefreshed(firebaseUserId, `coverage:activities:${id}`);
        if (options.followupScope !== "activities") markRefreshed(firebaseUserId, `coverage:attendance:${id}`);
      }
      if (typeof window !== "undefined" && (mode === "essential" || mode === "schedule" || (options.automatic ?? options.refreshSchedule === false))) window.dispatchEvent(new CustomEvent("nexusclass:kodland-synced", { detail: { mode, scope: options.followupScope } }));
      return result;
    };
    if (mode === "corrections") {
      const scopedGroup = options.refreshSchedule === false && options.correctionGroupIds?.length === 1 && followupGroups.includes(options.correctionGroupIds[0]) ? options.correctionGroupIds[0] : null;
      const readFollowup = (name: string): Promise<Row[]> => scopedGroup ? readKodlandLocal(async () => (await getDocs(query(syncCollection(name), where("external_class_id", "==", scopedGroup)))).docs.map(item => ({ ...(item.data() as Row), id: item.id })), syncId, `Leitura da turma em ${name}`) : readLocal(name);
      progress("Lendo presença, atividades e aulas salvas…");
      const previousGroups = await readLocal("kodland_groups");
      const groupUpdates: Array<(batch: FirebaseWriteBatch) => void> = snapshot.groups.flatMap(group => {
        const previous = previousGroups.find(item => String(item.external_id) === group.external_id);
        return previous && Boolean(previous.archived) !== group.archived ? [(batch: FirebaseWriteBatch) => batch.update(doc(syncCollection("kodland_groups"), String(previous.id)), { archived: group.archived })] : [];
      });
      rosterChanged = groupUpdates.length > 0;
      const previousReviews = options.followupScope === "attendance" ? [] : await readFollowup("kodland_reviews");
      const previousAttendance = options.followupScope === "activities" ? [] : await readFollowup("kodland_attendance");
      const previousLessons = options.refreshSchedule === false ? [] : await readLocal("kodland_lessons");
      const reviews = options.followupScope === "attendance" ? [] : uniqueBy(snapshot.reviews, (item) => item.id);
      const attendance = options.followupScope === "activities" ? [] : uniqueBy(snapshot.attendance ?? [], (item) => item.id);
      const lessons = uniqueBy(snapshot.lessons ?? [], (item) => kodlandLessonDocumentId(item));
      const previousLessonsById = new Map(previousLessons.map((lesson) => [String(lesson.id), lesson]));
      const previousLessonsByLegacyKey = new Map(previousLessons.map((lesson) => [
        `${String(lesson.external_class_id)}:${String(lesson.id)}`,
        lesson,
      ]));
      const reviewsById = new Map(previousReviews.map(item => [String(item.id), item]));
      const attendanceById = new Map(previousAttendance.map(item => [String(item.id), item]));
      const upserts: Array<(batch: FirebaseWriteBatch) => void> = reviews.flatMap(item => {
        const previous = reviewsById.get(item.id);
        const payload = firestorePayload({ ...item, created_at: previous?.created_at ?? createdAt });
        return changed(previous, payload) ? [(batch: FirebaseWriteBatch) => batch.set(doc(syncCollection("kodland_reviews"), item.id), payload)] : [];
      });
      const incoming = new Set(reviews.map((item) => item.id));
      const reviewedGroupIds = new Set(
        snapshot.review_group_ids?.map(String) ??
          reviews.map((review) => String(review.external_class_id)),
      );
      const deletes: Array<(batch: FirebaseWriteBatch) => void> = previousReviews
        .filter(
          (item) =>
            activityRowInScope(item, reviewedGroupIds, snapshot.review_lesson_ids) &&
            !incoming.has(String(item.id)),
        )
        .map((item) => (batch) =>
          batch.delete(doc(syncCollection("kodland_reviews"), String(item.id))));
      const attendanceUpserts: Array<(batch: FirebaseWriteBatch) => void> = attendance.flatMap(item => {
        const previous = attendanceById.get(item.id);
        const payload = firestorePayload({ ...item, created_at: previous?.created_at ?? createdAt });
        return changed(previous, payload) ? [(batch: FirebaseWriteBatch) => batch.set(doc(syncCollection("kodland_attendance"), item.id), payload)] : [];
      });
      const incomingAttendance = new Set(attendance.map((item) => item.id));
      const attendanceGroupIds = new Set(
        snapshot.attendance_group_ids?.map(String) ??
          attendance.map((item) => String(item.external_class_id)),
      );
      const attendanceDeletes: Array<(batch: FirebaseWriteBatch) => void> = previousAttendance
        .filter((item) => attendanceGroupIds.has(String(item.external_class_id)) && !incomingAttendance.has(String(item.id)))
        .map((item) => (batch) => batch.delete(doc(syncCollection("kodland_attendance"), String(item.id))));
      const lessonUpserts: Array<(batch: FirebaseWriteBatch) => void> = lessons.flatMap((item) => {
        const documentId = kodlandLessonDocumentId(item);
        const previous = (
          previousLessonsById.get(documentId) ??
          previousLessonsByLegacyKey.get(`${item.external_class_id}:${item.id}`)
        ) as Partial<KodlandLesson> | undefined;
        const payload = firestorePayload(mergeSyncedKodlandLesson(item, previous, createdAt));
        return changed(previous as Row | undefined, payload) ? [(batch: FirebaseWriteBatch) => batch.set(doc(syncCollection("kodland_lessons"), documentId), payload)] : [];

      });
      const staleLessonDeletes = staleScheduledKodlandLessonIds(previousLessons, lessons)
        .map((id) => (batch: FirebaseWriteBatch) => batch.delete(doc(syncCollection("kodland_lessons"), id)));
      const rankingWrites: Array<(batch: FirebaseWriteBatch) => void> = [];
      if (snapshot.ranking?.length) {
        const known = new Map((await rows("kodland_students")).map(item => [String(item.id), item]));
        for (const item of snapshot.ranking) if (known.get(item.id)?.external_class_id === item.external_class_id && known.get(item.id)?.progress_summary !== item.progress_summary && /^\d+(?:[.,]\d+)?\/\d+(?:[.,]\d+)?$/.test(item.progress_summary)) rankingWrites.push(batch => batch.update(doc(syncCollection("kodland_students"), item.id), { progress_summary: item.progress_summary }));
      }
      const progressWrites: Array<(batch: FirebaseWriteBatch) => void> = [];
      if (snapshot.task_progress && options.followupScope !== "attendance") {
        const progress = uniqueBy(snapshot.task_progress.map(validateKodlandTaskProgress), item => item.id);
        const existingProgress = await readFollowup("kodland_task_progress");
        const ids = new Set(progress.map(item => item.id));
        const previousById = new Map(existingProgress.map(item => [String(item.id), item]));
        progress.forEach(item => { if (changed(previousById.get(item.id), item)) progressWrites.push(batch => batch.set(doc(syncCollection("kodland_task_progress"), item.id), item)); });
        existingProgress.filter(item => activityRowInScope(item, reviewedGroupIds, snapshot.review_lesson_ids) && !ids.has(String(item.id))).forEach(item => progressWrites.push(batch => batch.delete(doc(syncCollection("kodland_task_progress"), String(item.id)))));
      }
      persistencePhase = "gravação";
      options.assertActive?.();
      progress("Salvando presença e atividades no Firebase…");
      const changedWrites = [
        ...groupUpdates,
        ...upserts,
        ...deletes,
        ...attendanceUpserts,
        ...attendanceDeletes,
        ...lessonUpserts,
        ...staleLessonDeletes,
        ...progressWrites,
        ...rankingWrites,
      ];
      sourceChanged = changedWrites.length > 0 || followupGroups.some(id => options.followupScope !== "attendance" && !refreshStamp(firebaseUserId, `coverage:activities:${id}`) || options.followupScope !== "activities" && !refreshStamp(firebaseUserId, `coverage:attendance:${id}`));
      await commitWrites(changedWrites, beforePersist, writeProgress);
      return finish({ group_count: 0, student_count: 0, review_count: reviews.length, progress_count: snapshot.task_progress?.length ?? 0, attendance_count: attendance.length, lesson_count: lessons.length, extra_lesson_count: 0 });
    }
    if (mode === "classroom") {
      const previous = await readLocal("kodland_groups");
      const writes: Array<(batch: FirebaseWriteBatch) => void> = [];
      for (const group of snapshot.groups) {
        const target = previous.find(item => item.external_id === group.external_id);
        if (!target) continue;
        const fields = firestorePayload({ next_lesson_date: group.next_lesson_date, next_lesson_number: group.next_lesson_number, next_lesson_id: group.next_lesson_id, next_lesson_title: group.next_lesson_title, next_lesson_url: group.next_lesson_url });
        if (Object.entries(fields).some(([key, value]) => target[key] !== value)) writes.push(batch => batch.update(doc(syncCollection("kodland_groups"), String(target.id)), fields));
      }
      persistencePhase = "gravação";
      await commitWrites(writes, beforePersist, writeProgress);
      return finish({ group_count: snapshot.groups.length, student_count: 0, review_count: 0, lesson_count: 0, extra_lesson_count: 0 });
    }
    if (mode === "profiles") {
      const previousStudents = await readLocal("kodland_students");
      const writes: Array<(batch: FirebaseWriteBatch) => void> = studentProfileUpdates(previousStudents, snapshot.students)
        .map((student) => {
          const next = sanitizeKodlandStudentRecord({
            ...student,
            id: student.id,
            hidden: Boolean(student.hidden),
            created_at: String(student.created_at ?? createdAt),
            updated_at: createdAt,
          });
          return (batch) => batch.set(doc(syncCollection("kodland_students"), String(student.id)), firestorePayload(next));
        });
      persistencePhase = "gravação";
      options.assertActive?.();
      progress("Salvando alunos no Firebase…");
      await commitWrites(writes, beforePersist);
      return finish({ group_count: 0, student_count: writes.length, review_count: 0, lesson_count: 0, extra_lesson_count: 0 });
    }
    progress("Lendo turmas, alunos, aulas e agenda salvos…");
    const [oldGroups, oldStudents, oldLessons, oldExtraLessons, oldAvailability] = await Promise.all([
      readLocal("kodland_groups"), readLocal("kodland_students"), readLocal("kodland_lessons"), readLocal("kodland_extra_lessons"), readLocal("kodland_availability"),
    ]);
    const links = new Map(
      oldGroups.map((item) => [
        String(item.external_id),
        item.local_class_id ?? null,
      ]),
    );
    const groups = uniqueBy(snapshot.groups, (item) => item.external_id);
    const students = uniqueBy(snapshot.students, (item) => item.id);
    const lessons = uniqueBy(
      snapshot.lessons,
      (item) => kodlandLessonDocumentId(item),
    );
    const extraLessons = uniqueBy(snapshot.extra_lessons, (item) => item.id);
    const availability = uniqueBy(snapshot.availability, (item) => item.id);
    const oldStudentsById = new Map(oldStudents.map((student) => [String(student.id), student]));
    const oldLessonsById = new Map(oldLessons.map((lesson) => [String(lesson.id), lesson]));
    const oldLessonsByLegacyKey = new Map(oldLessons.map((lesson) => [
      `${String(lesson.external_class_id)}:${String(lesson.id)}`,
      lesson,
    ]));
    const upserts: Array<(batch: FirebaseWriteBatch) => void> = [];
    const deletes: Array<(batch: FirebaseWriteBatch) => void> = [];
    const previousCollections = new Map<string, Map<string, Row>>([
      ["kodland_groups", new Map(oldGroups.map(item => [String(item.id), item]))],
      ["kodland_students", oldStudentsById],
      ["kodland_lessons", oldLessonsById],
      ["kodland_extra_lessons", new Map(oldExtraLessons.map(item => [String(item.id), item]))],
      ["kodland_availability", new Map(oldAvailability.map(item => [String(item.id), item]))],
    ]);
    const enqueue = (collection: string, id: string, incoming: object) => {
      const payload = firestorePayload(incoming) as Row;
      if (changed(previousCollections.get(collection)?.get(id), payload)) upserts.push(batch => batch.set(doc(syncCollection(collection), id), payload));
    };
    groups.forEach(item => enqueue("kodland_groups", item.external_id, {
      ...item, id: item.external_id, local_class_id: links.get(item.external_id) ?? null,
      created_at: previousCollections.get("kodland_groups")?.get(item.external_id)?.created_at ?? createdAt,
    }));
    students.forEach((item) => {
      const previous = oldStudentsById.get(item.id) ?? oldStudents.find(saved => saved.external_id === item.external_id);
      enqueue("kodland_students", item.id, sanitizeKodlandStudentRecord({
        ...item,
        ...studentLessonCreditsPatch(item, previous),
        phone: String(item.phone || previous?.phone || ""),
        student_phone: String(previous?.student_phone ?? ""),
        hidden: Boolean(previous?.hidden ?? false),
        created_at: String(previous?.created_at ?? createdAt),
      }));
    });
    lessons.forEach((item) => {
      const documentId = kodlandLessonDocumentId(item);
      const previous = (
        oldLessonsById.get(documentId) ??
        oldLessonsByLegacyKey.get(`${item.external_class_id}:${item.id}`)
      ) as Partial<KodlandLesson> | undefined;
      enqueue("kodland_lessons", documentId, mergeSyncedKodlandLesson(item, previous, createdAt));
    });
    const staleScheduledLessonIds = staleScheduledKodlandLessonIds(oldLessons, lessons);
    staleScheduledLessonIds.forEach((id) =>
      deletes.push((batch) => batch.delete(doc(syncCollection("kodland_lessons"), id))),
    );
    // Lesson endpoints are optional during the lightweight refresh. Keep an
    // older lesson rather than treating a temporary upstream omission as a
    // deletion; a future full reconciliation can remove confirmed stale rows.
    if (snapshot.extra_lessons_synced === true) {
      const incomingExtraIds = new Set(extraLessons.map((item) => item.id));
      oldExtraLessons
        .filter((item) =>
          shouldDeleteStaleExtra(
            item,
            incomingExtraIds,
            snapshot.extra_lessons_complete === true,
          ) && !extraLessons.some((incoming) => samePersistedExtra(item, incoming)),
        )
        .forEach((item) =>
          deletes.push((batch) =>
            batch.delete(doc(syncCollection("kodland_extra_lessons"), String(item.id))),
          ),
        );
      const updatedExtraIds = new Set<string>();
      extraLessons.forEach((item) => {
        const previous = oldExtraLessons.find((lesson) =>
          samePersistedExtra(lesson, item),
        );
        const documentId = String(previous?.id ?? item.id);
        if (updatedExtraIds.has(documentId)) return;
        updatedExtraIds.add(documentId);
        enqueue("kodland_extra_lessons", documentId, { ...mergeSyncedKodlandExtraLesson(item, previous as Partial<KodlandExtraLesson> | undefined, createdAt, snapshot.extra_lessons_complete === true), id: documentId, updated_at: createdAt });
      });
    }
    if (snapshot.availability_synced === true) {
      const incomingAvailabilityIds = new Set(availability.map((item) => item.id));
      oldAvailability
        .filter((item) => !incomingAvailabilityIds.has(String(item.id)))
        .forEach((item) =>
        deletes.push((batch) =>
          batch.delete(doc(syncCollection("kodland_availability"), String(item.id))),
        ),
      );
      availability.forEach(item => enqueue("kodland_availability", item.id, {
        ...item, created_at: previousCollections.get("kodland_availability")?.get(item.id)?.created_at ?? createdAt,
      }));
    }
    persistencePhase = "gravação";
    options.assertActive?.();
    progress("Salvando turmas, alunos, aulas e agenda no Firebase…");
    await commitWrites([...upserts, ...deletes], beforePersist, writeProgress);
    return finish({
      group_count: groups.length,
      student_count: students.length,
      review_count: 0,
      lesson_count: lessons.length,
      extra_lesson_count: extraLessons.length,
      group_ids: groups
        .filter((group) => !group.archived)
        .map((group) => group.external_id),
    });
    } catch (error) {
      if (error instanceof KodlandSyncReadTimeout) throw error;
      const failure = firestoreFailure(error);
      console.error("[kodland-sync-persistence]", JSON.stringify({
        syncId,
        phase: persistencePhase,
        code: failure.code,
      }));
      if (["resource-exhausted", "permission-denied", "unauthenticated", "unavailable", "deadline-exceeded"].includes(failure.code)) throw Object.assign(new KodlandSyncPersistenceError(syncId, persistencePhase, failure.detail), { code: failure.code });
      try {
        await beforePersist();
        if (mode === "corrections") await setDoc(doc(syncCollection("sync_status"), "corrections"), { status: "failed", sync_id: syncId, group_status: Object.fromEntries(followupGroups.map(id => [id, "failed"])) }, { merge: true });
        await setDoc(syncStatusRef, {
          status: "failed",
          sync_id: syncId,
          mode,
          failed_at: now(),
          phase: persistencePhase,
        });
      } catch {
        // Preserve the original persistence error when even the status marker cannot be saved.
      }
      throw Object.assign(new KodlandSyncPersistenceError(syncId, persistencePhase, failure.detail), { code: failure.code });
    }
    }, { scope: mode, trigger: (options.automatic ?? options.refreshSchedule === false) ? "automatic" : "manual", reference: syncId }, result => ({ groups: result.group_count, students: result.student_count, activities: result.review_count, progress: result.progress_count ?? 0, attendance: result.attendance_count ?? 0, lessons: result.lesson_count })));
  },
  syncAll: async (
    username: string,
    password: string,
    onProgress?: (message: string, reference?: string) => void,
    options: KodlandSyncOptions = {},
  ): Promise<KodlandSyncResult> => {
    const requestedOwnerId = authUser().uid;
    options = { ...options, storage: options.storage ?? await kodlandStoragePolicy() };
    const local = options.storage === "browser";
    onProgress?.(local ? "Preparando sincronização…" : "Preparando sincronização manual; aguardando operação em andamento, se houver…");
    const priority = local ? async <T,>(_uid: string, run: () => Promise<T>) => run() : withKodlandManualPriority;
    return priority(requestedOwnerId, () => observeOperation<KodlandSyncResult>("kodland_sync", async () => {
    const ownerId = requestedOwnerId;
    const assertSyncOwner = () => {
      options.assertActive?.();
      if (getFirebaseAuth().currentUser?.uid !== ownerId) throw new ApiError(401, "A conta conectada mudou. Inicie a sincronização novamente.");
    };
    assertSyncOwner();
    onProgress?.("Atualizando turmas, alunos, agenda e aulas…");
    const syncOptions = onProgress ? { ...options, onProgress } : options;
    const core = await kodlandApi.sync(username, password, "essential", syncOptions);
    const groupIds = core.group_ids ?? [];
    const authorizedGroupIds = new Set(groupIds);
    let reviewCount = 0;
    for (let index = 0; index < groupIds.length; index += 1) {
      assertSyncOwner();
      onProgress?.(`Atualizando correções: ${index + 1} de ${groupIds.length} turma(s)…`);
      const result = await kodlandApi.sync(username, password, "corrections", {
        ...syncOptions, correctionGroupIds: [groupIds[index]], refreshSchedule: false, automatic: false,
      });
      reviewCount += result.review_count;
    }
    assertSyncOwner();
    const browserStorage = core.storage === "browser";
    const lessons = (browserStorage ? (await readKodlandBrowser(ownerId))?.collections.kodland_lessons ?? [] : await allRows("kodland_lessons", ownerId, true)) as unknown as KodlandLesson[];
    const pendingLessons = lessons
      .filter((lesson): lesson is KodlandLesson & { source_lesson_id: string } =>
        authorizedGroupIds.has(lesson.external_class_id) && Boolean(lesson.source_lesson_id) &&
        lesson.materials_status !== "ready" &&
        lesson.materials_status !== "empty" &&
        !hasKodlandMaterials(lesson),
      )
      .sort((left, right) =>
        String(left.source_lesson_id).localeCompare(String(right.source_lesson_id)) ||
        String(left.external_class_id).localeCompare(String(right.external_class_id)),
      );
    const materialLessons = uniqueBy(pendingLessons, (lesson) => materialKey({
      group_id: lesson.external_class_id,
      source_lesson_id: lesson.source_lesson_id,
    }));
    const lessonsByMaterial = new Map(
      materialLessons.map((lesson) => [materialKey({
        group_id: lesson.external_class_id,
        source_lesson_id: lesson.source_lesson_id,
      }), lesson]),
    );
    let materialCount = 0;
    for (let index = 0; index < materialLessons.length; index += KODLAND_MATERIAL_BATCH_SIZE) {
      assertSyncOwner();
      const batch = materialLessons.slice(index, index + KODLAND_MATERIAL_BATCH_SIZE);
      const end = Math.min(index + batch.length, materialLessons.length);
      onProgress?.(`Atualizando materiais: ${index + 1}–${end} de ${materialLessons.length} aula(s)…`);
      const materialsLock = browserStorage ? <T,>(_uid: string, work: () => Promise<T>) => withKodlandBrowserLock(_uid, false, work) : withKodlandSyncLock;
      const loadedCount = await materialsLock(ownerId, async () => {
      const materials = await requestKodlandMaterials(
        username,
        password,
        batch.map((lesson) => ({
          group_id: lesson.external_class_id,
          source_lesson_id: lesson.source_lesson_id,
        })),
      );
      assertSyncOwner();
      const writes: Array<(batch: FirebaseWriteBatch) => void> = [];
      materials.forEach((material) => {
        const lesson = lessonsByMaterial.get(materialKey(material));
        if (!lesson) return;
        const updates = mergeLoadedKodlandMaterials(lesson, material);
        writes.push((firestoreBatch) => firestoreBatch.update(
          doc(ref("kodland_lessons", ownerId), lesson.id),
          firestorePayload({ ...updates, updated_at: now() }),
        ));
      });
      const beforePersist = async () => { options.assertActive?.(); assertSyncOwner(); };
      await beforePersist();
      if (browserStorage) {
        await updateKodlandBrowser(ownerId, state => {
          const byKey = new Map(materials.map(material => [materialKey(material), material]));
          state.collections.kodland_lessons = state.collections.kodland_lessons.map(row => {
            const lesson = row as unknown as KodlandLesson;
            const material = byKey.get(materialKey({ group_id: lesson.external_class_id, source_lesson_id: lesson.source_lesson_id ?? "" }));
            return material ? { ...row, ...mergeLoadedKodlandMaterials(lesson, material) } : row;
          });
        }, () => getFirebaseAuth().currentUser?.uid === ownerId);
      } else await commitWrites(writes, beforePersist);
      return materials.length;
      });
      materialCount += loadedCount;
    }
    if (browserStorage) {
      announceKodlandBrowser(ownerId, "materials");
      return { ...core, review_count: reviewCount, material_count: materialCount, storage: "browser" };
    }
    let payrollWarning: string | undefined;
    try {
      assertSyncOwner();
      const payroll = await kodlandPayrollApi.sync(username, password, onProgress);
      const incomplete = payroll.periods.filter(period => !period.complete);
      if (incomplete.length) payrollWarning = `Há ${incomplete.length} competência(s) com valores oficiais incompletos. Essas competências não entraram na projeção; sincronize novamente após a conferência na Kodland.`;
    } catch (reason) {
      assertSyncOwner();
      payrollWarning = reason instanceof Error ? reason.message : "A folha oficial não pôde ser atualizada.";
    }
    if ((await readKodlandBrowser(ownerId))?.active) {
      await updateKodlandBrowser(ownerId, state => { state.active = false; }, () => getFirebaseAuth().currentUser?.uid === ownerId);
      announceKodlandBrowser(ownerId, "essential");
    }
    return {
      ...core,
      storage: "firebase",
      review_count: reviewCount,
      material_count: materialCount,
      payroll_warning: payrollWarning,
    };
    }, { scope: "complete", trigger: "manual" }, result => ({ groups: result.group_count, students: result.student_count, activities: result.review_count, lessons: result.lesson_count }), result => result.payroll_warning ? "warning" : "success"));
  },
  loadLessonMaterials: async (
    lesson: Pick<KodlandLesson, "id" | "external_class_id" | "source_lesson_id">,
    username: string,
    password: string,
    execution?: SyncExecutionContext,
  ): Promise<KodlandLesson> => {
    const operationUid = authUser().uid;
    const uid = authUser().uid;
    const beforePersist = async () => { execution?.assertCurrent(); if (execution) await forAccount(operationUid, () => execution.assertLease()); if (getFirebaseAuth().currentUser?.uid !== uid) throw new ApiError(401, "A conta conectada mudou."); };
    if (!lesson.source_lesson_id || !lesson.external_class_id) {
      throw new ApiError(409, "Sincronize as turmas novamente para identificar esta aula na Kodland.");
    }
    const sourceLessonId = lesson.source_lesson_id;
    const local = await readKodlandBrowser(uid);
    if (local?.active) {
      const current = local.collections.kodland_lessons?.find(item => item.id === lesson.id) as KodlandLesson | undefined;
      if (!current || current.external_class_id !== lesson.external_class_id || current.source_lesson_id !== lesson.source_lesson_id) throw new ApiError(409, "Atualize a lista de aulas antes de abrir o material.");
      const [material] = await forAccount(uid, () => requestKodlandMaterials(username, password, [{ group_id: lesson.external_class_id, source_lesson_id: sourceLessonId }], execution));
      const updated = { ...current, ...mergeLoadedKodlandMaterials(current, material) };
      await updateKodlandBrowser(uid, state => { state.collections.kodland_lessons = state.collections.kodland_lessons.map(item => item.id === updated.id ? updated as unknown as BrowserRow : item); }, () => getFirebaseAuth().currentUser?.uid === uid);
      announceKodlandBrowser(uid, "materials");
      return updated;
    }
    const lessonRef = doc(ref("kodland_lessons"), lesson.id);
    const currentSnapshot = await getDoc(lessonRef);
    const current = currentSnapshot.data() as KodlandLesson | undefined;
    if (!currentSnapshot.exists() || !current ||
        current.external_class_id !== lesson.external_class_id ||
        current.source_lesson_id !== lesson.source_lesson_id) {
      throw new ApiError(409, "A aula mudou desde a última sincronização. Atualize a página e tente novamente.");
    }
    const hadLoadedMaterials = hasKodlandMaterials(current);
    try {
      const [material] = await forAccount(operationUid, () => requestKodlandMaterials(username, password, [{
        group_id: lesson.external_class_id,
        source_lesson_id: sourceLessonId,
      }], execution));
      if (!material || material.group_id !== lesson.external_class_id ||
          material.source_lesson_id !== lesson.source_lesson_id) {
        throw new Error("O servidor retornou materiais de outra aula. Tente novamente.");
      }
      const updates = mergeLoadedKodlandMaterials(current, material);
      await forAccount(operationUid, () => beforePersist());
      await forAccount(operationUid, () => updateDoc(lessonRef, { ...updates, updated_at: now() }));
      notifyStudentNotificationsChanged();
      return { ...current, ...updates };
    } catch (reason) {
      if (!hadLoadedMaterials) {
        try {
          await forAccount(operationUid, () => beforePersist());
          await forAccount(operationUid, () => updateDoc(lessonRef, { materials_status: "error", updated_at: now() }));
        } catch {
          // Preserve the original failure; existing links remain untouched.
        }
      }
      throw reason;
    }
  },
  linkGroup: async (externalId: string, localClassId: string | null) => {
    const operationUid = authUser().uid;
    await forAccount(operationUid, () => updateDoc(doc(ref("kodland_groups", operationUid), externalId), {
      local_class_id: localClassId,
      updated_at: now(),
    }));
  },
  updateStudent: async (
    id: string,
    payload: Partial<
      Pick<
        KodlandStudent,
        | "name"
        | "phone"
        | "student_phone"
      >
    >,
  ) => {
    const operationUid = authUser().uid;
    const reference = doc(ref("kodland_students", operationUid), id);
    const current = await forAccount(operationUid, () => getDoc(reference));
    if (!current.exists()) throw new ApiError(404, "Aluno não encontrado.");
    const record = sanitizeKodlandStudentRecord({
      ...(current.data() as Row),
      ...payload,
      id,
      updated_at: now(),
    });
    await forAccount(operationUid, () => setDoc(reference, firestorePayload(record)));
  },
  hideStudent: async (id: string) => {
    const operationUid = authUser().uid;
    await forAccount(operationUid, () => updateDoc(doc(ref("kodland_students", operationUid), id), {
      hidden: true,
      updated_at: now(),
    }));
  },
};

export const lessonNotesApi = {
  get: async (lessonKey: string) => {
    const snapshot = await getDoc(doc(ref("lesson_notes"), lessonKey));
    const data = snapshot.data();
    return snapshot.exists() && data ? String(data.content ?? "") : "";
  },
  save: async (lessonKey: string, content: string) => {
    const operationUid = authUser().uid;
    const timestamp = now();
    await forAccount(operationUid, () => setDoc(
      doc(ref("lesson_notes", operationUid), lessonKey),
      {
        content,
        updated_at: timestamp,
        created_at: timestamp,
      },
    ));
  },
};
export const courseImportApi = {
  catalog: async (): Promise<CourseImportOption[]> => {
    const user = authUser() as unknown as { getIdToken: () => Promise<string> };
    const response = await fetch("/api/courses/import", {
      headers: { authorization: `Bearer ${await user.getIdToken()}` },
      cache: "no-store",
    });
    const payload = await response.json() as { courses?: unknown[]; message?: unknown };
    if (!response.ok)
      throw new ApiError(response.status, String(payload.message ?? "Nao foi possivel carregar os cursos."));
    const allowed = new Set<CourseImportInput["courseId"]>(["roblox", "scratch", "python"]);
    return (payload.courses ?? []).flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const item = value as Record<string, unknown>;
      if (typeof item.id !== "string" || !allowed.has(item.id as CourseImportInput["courseId"])) return [];
      return [{
        id: item.id as CourseImportInput["courseId"],
        name: typeof item.name === "string" ? item.name : item.id,
        available: item.available === true,
      }];
    });
  },
  courses: async () => ({
    items: (await rows("imported_courses")) as unknown as ImportedCourse[],
  }),
  lessons: async (courseId?: string) => ({
    items: (await rows("imported_course_lessons"))
      .filter((item) => !courseId || item.course_id === courseId)
      .map((item) => item as unknown as ImportedCourseLesson),
  }),
  import: async (input: CourseImportInput): Promise<CourseImportResult> => {
    const operationUid = authUser().uid;
    const user = authUser() as unknown as { getIdToken: () => Promise<string> };
    const response = await forAccount(operationUid, async () => fetch("/api/courses/import", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${await forAccount(operationUid, () => user.getIdToken())}`,
      },
      // Credentials are sent only to the import request and never persisted.
      body: JSON.stringify(input),
    }));
    const payload = await forAccount(operationUid, () => response.json()) as Record<string, unknown>;
    if (!response.ok)
      throw new ApiError(response.status, String(payload.message ?? "Nao foi possivel importar o curso."));
    const result = normalizeImportedCourseResult(payload);
    const timestamp = now();
    const [existing, importedCourses] = await forAccount(operationUid, () => Promise.all([
      rows("imported_course_lessons"),
      rows("imported_courses"),
    ]));
    const previousCourse = importedCourses.find((course) => course.id === result.course.id);
    const batch = writeBatch(getFirebaseDb());

    // Only entries created by this course-import source are replaced. The
    // synchronized schedule remains in kodland_lessons and is never touched.
    existing
      .filter((lesson) => lesson.course_id === result.course.id && lesson.source === "course_import")
      .forEach((lesson) => batch.delete(doc(ref("imported_course_lessons", operationUid), String(lesson.id))));
    batch.set(doc(ref("imported_courses", operationUid), result.course.id), {
      ...result.course,
      source: "course_import",
      imported_at: timestamp,
      updated_at: timestamp,
      created_at: String(previousCourse?.created_at ?? timestamp),
    });
    result.lessons.forEach((lesson) => {
      const id = importedLessonDocumentId(result.course.id, lesson.id);
      batch.set(doc(ref("imported_course_lessons", operationUid), id), {
        ...lesson,
        id,
        source_lesson_id: lesson.id,
        course_id: result.course.id,
        source: "course_import",
        created_at: timestamp,
        updated_at: timestamp,
      });
    });
    await forAccount(operationUid, () => batch.commit());
    return result;
  },
};
const assertDataOwner = (userId: string) => {
  if (getFirebaseAuth().currentUser?.uid !== userId) throw new ApiError(401, "A conta mudou durante a operação. Tente novamente.");
};
export const dataApi = {
  export: async (): Promise<DataExport> => {
    const ownerId = authUser().uid;
    return withTaskBoardDataChange(ownerId, async () => {
    await assertTaskBoardReadyForDataChange(ownerId);
    assertDataOwner(ownerId);
    invalidateOwnRows(ownerId); // A backup must reflect the live base, not a copy from the last half minute.
    const dashboard = await dashboardApi.get();
    const collections = await Promise.all(backupCollectionNames.map((name) => allRows(name, ownerId)));
    const contents = Object.fromEntries(backupCollectionNames.map((name, index) => [name, collections[index].map(item => withoutTemporaryCallState(item, name))]));
    const [finance, preferences] = await Promise.all([
      getDoc(doc(ref("teaching_settings", ownerId), "finance")),
      getDoc(doc(ref("teaching_settings", ownerId), "preferences")),
    ]);
    assertDataOwner(ownerId);
    return {
      schema_version: "4.0",
      exported_at: now(),
      user: await authApi.me(),
      ...contents,
      classes: contents.classes,
      lessons: contents.lessons,
      payment_confirmations: contents.payments.map((item) => {
        const displayed = dashboard.payments.find((payment) => payment.payment_date === item.payment_date);
        return paymentWasReceived(item) && !confirmedSnapshot(item) && displayed
          ? { ...item, payment_snapshot: { ...displayed, status: "RECEIVED" } }
          : item;
      }),
      manual_students: contents.manual_students,
      manual_class_groups: contents.manual_class_groups,
      manual_classes: contents.manual_classes,
      manual_lesson_content: contents.manual_lesson_content,
      manual_activities: contents.manual_activities,
      manual_courses: contents.manual_courses,
      manual_occurrences: contents.manual_occurrences,
      manual_attendance: contents.manual_attendance,
      manual_availability: contents.manual_availability,
      tutor_preferences: preferences.exists() ? { ...preferences.data(), id: "preferences" } : null,
      teaching_settings: finance.exists() ? { ...finance.data(), id: "finance" } : null,
      kodland_class_settings: contents.kodland_class_settings,
      kodland_financial_overrides: contents.kodland_financial_overrides,
      holidays: contents.holidays,
      lesson_notes: contents.lesson_notes,
      tutorials: contents.tutorials,
    };
    });
  },
  previewImport: async (payload: unknown): Promise<ImportReport> => {
    const ownerId = authUser().uid;
    const value = backupPayload(payload);
    const collections = Object.fromEntries(backupCollectionNames.map((name) => [name, backupRows(value, name)])) as Record<BackupCollection, Row[]>;
    backupFinance(value);
    backupPreferences(value);
    const exportId = String(
      value.export_id ??
        value.exportId ??
        value.exported_at ??
        value.exportedAt ??
        crypto.randomUUID(),
    );
    const imported = await getDoc(doc(ref("imports", ownerId), exportId));
    assertDataOwner(ownerId);
    return {
      export_id: exportId,
      already_imported: imported.exists(),
      class_count: collections.classes.length,
      lesson_count: collections.lessons.length,
      payment_confirmation_count: collections.payments.length,
      total_cents: collections.lessons.reduce((total, lesson) => total + cents(lesson), 0),
      imported_at: imported.data()?.imported_at
        ? String(imported.data()?.imported_at)
        : null,
      pedagogical_group_count: collections.kodland_groups.length,
      pedagogical_student_count: collections.kodland_students.length,
      pedagogical_review_count: collections.kodland_reviews.length,
      pedagogical_lesson_count: collections.kodland_lessons.length,
      manual_student_count: collections.manual_students.length,
      manual_class_group_count: collections.manual_class_groups.length,
      manual_class_count: collections.manual_classes.length,
      manual_lesson_count: collections.manual_lesson_content.length,
      manual_activity_count: collections.manual_activities.length,
      manual_course_count: collections.manual_courses.length,
      manual_occurrence_count: collections.manual_occurrences.length,
      manual_attendance_count: collections.manual_attendance.length,
      manual_availability_count: collections.manual_availability.length,
      payroll_period_count: collections.kodland_payroll_periods.length,
      task_card_count: collections.task_cards.length,
    };
  },
  import: async (payload: unknown, execution?: SyncExecutionContext): Promise<ImportReport> => {
    const ownerId = authUser().uid;
    if (!execution) return runManualKodlandSync(ownerId, "backup-import", context => dataApi.import(payload, context));
    const beforePersist = async () => { execution.assertCurrent(); await execution.assertLease(); assertDataOwner(ownerId); };
    return withTaskBoardDataChange(ownerId, async () => {
    const value = backupPayload(payload);
    const preview = await dataApi.previewImport(value);
    assertDataOwner(ownerId);
    if (preview.already_imported) return preview;
    await assertTaskBoardReadyForDataChange(ownerId);
    assertDataOwner(ownerId);
    const writes = backupCollectionNames.flatMap((name) => backupRows(value, name).map((item) =>
      (batch: FirebaseWriteBatch) => batch.set(
        doc(ref(name, ownerId), item.id),
        { ...item, ...invalidatedCallState(name) },
        { merge: name !== "kodland_students" && name !== "manual_students" },
      ),
    ));
    const finance = backupFinance(value);
    if (finance) writes.push((batch) =>
      batch.set(doc(ref("teaching_settings", ownerId), "finance"), finance, { merge: true }));
    const preferences = backupPreferences(value);
    if (preferences) writes.push((batch) =>
      batch.set(doc(ref("teaching_settings", ownerId), "preferences"), preferences, { merge: true }));
    await commitWrites(writes, beforePersist);
    assertDataOwner(ownerId);
    clearTaskBoardLocalState(ownerId);
    const importedAt = now();
    await beforePersist();
    await setDoc(doc(ref("imports", ownerId), preview.export_id), {
      imported_at: importedAt,
      created_at: importedAt,
      schema_version: value.schema_version,
    });
    if (await readKodlandBrowser(ownerId)) await updateKodlandBrowser(ownerId, state => { state.active = false; }, () => getFirebaseAuth().currentUser?.uid === ownerId);
    notifyStudentNotificationsChanged();
    publishSyncDataChanged({ uid: ownerId, scope: "manual", domains: ["agenda", "activities", "attendance", "ranking", "payments"], resourceId: "backup-import", revision: importedAt, completedAt: Date.now() });
    return { ...preview, imported_at: importedAt };
    });
  },
  reset: async (password: string) => {
    if (!password) throw new ApiError(400, "Informe sua senha para confirmar.");
    const ownerId = authUser().uid;
    return withTaskBoardDataChange(ownerId, async () => {
    await reauthenticateWithFirebase(password);
    assertDataOwner(ownerId);
    const correctionToken = await authUser().getIdToken();
    assertDataOwner(ownerId);
    const correctionCleanup = await fetch("/api/assistant/corrections", {
      method: "DELETE", headers: { authorization: `Bearer ${correctionToken}` },
      cache: "no-store", signal: AbortSignal.timeout(30000),
    });
    assertDataOwner(ownerId);
    if (!correctionCleanup.ok) throw new ApiError(correctionCleanup.status, "Não foi possível remover as sugestões de correção. Tente novamente.");
    const cleanupBody = await correctionCleanup.json() as { reset_token?: unknown };
    if (typeof cleanupBody.reset_token !== "string" || !/^[a-f0-9-]{36}$/.test(cleanupBody.reset_token)) {
      throw new ApiError(502, "A remoção das sugestões não confirmou o bloqueio. Tente novamente.");
    }
    const resetToken = cleanupBody.reset_token;
    await assertTaskBoardReadyForDataChange(ownerId);
    assertDataOwner(ownerId);
    const names: string[] = [...backupCollectionNames, "imports", "teaching_settings", "sync_status"];
    const collections = await Promise.all(names.map((name) => allRows(name, ownerId)));
    assertDataOwner(ownerId);
    await commitWrites(names.flatMap((name, index) => collections[index].map((item) =>
      (batch: FirebaseWriteBatch) => batch.delete(doc(ref(name, ownerId), String(item.id))),
    )));
    assertDataOwner(ownerId);
    clearTaskBoardLocalState(ownerId);
    if (await readKodlandBrowser(ownerId)) await updateKodlandBrowser(ownerId, state => { state.active = false; state.collections = {}; state.automatic = {}; state.groupCompletedAt = {}; state.attendanceCompletedAt = {}; state.notificationCache = undefined; state.coreAt = ""; state.updatedAt = ""; }, () => getFirebaseAuth().currentUser?.uid === ownerId);
    notifyStudentNotificationsChanged();
    publishSyncDataChanged({ uid: ownerId, scope: "manual", domains: ["agenda", "activities", "attendance", "ranking", "payments"], resourceId: "data-reset", revision: now(), completedAt: Date.now() });
    const finishToken = await authUser().getIdToken();
    assertDataOwner(ownerId);
    const resetFinish = await fetch("/api/assistant/corrections", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${finishToken}` },
      body: JSON.stringify({ reset_token: resetToken }), cache: "no-store", signal: AbortSignal.timeout(30000),
    });
    assertDataOwner(ownerId);
    if (!resetFinish.ok) throw new ApiError(resetFinish.status, "Os dados foram apagados, mas o desbloqueio da limpeza precisa ser concluído. Tente novamente.");
    });
  },
};
export const __test = {
  invalidateOwnRows,
  period,
  paymentDate,
  dashboardFrom,
  normalizeClass,
  normalizeLesson,
  normalizePayment,
  normalizePedagogicalRow,
  importPedagogicalRows,
  normalizeImportedCourseResult,
  importedLessonDocumentId,
  firestorePayload,
  reconcileExtraSyncState,
  samePersistedExtra,
  shouldDeleteStaleExtra,
};
