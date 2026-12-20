import type { KodlandGroup, KodlandStudent } from "./api";
import type { ManualClass, ManualStudent } from "./manual-teaching";
import { navigation, settingsNavigation, tasksNavigation, utilityNavigation } from "./routes";
import { isActiveKodlandStudent } from "./student-ranking";
import { whatsappUrl } from "./whatsapp";

export type SearchItemKind = "page" | "class" | "student";
export type SearchItem = {
  id: string;
  kind: SearchItemKind;
  title: string;
  subtitle: string;
  href: string;
  /** Text handed to the Turmas search when the item opens it. */
  focus?: string;
  whatsapp?: string;
};

export const normalizeSearch = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const pageItems: SearchItem[] = [...navigation, tasksNavigation, utilityNavigation, settingsNavigation].map((route) => ({
  id: `page:${route.href}`, kind: "page", title: route.label, subtitle: "Página", href: route.href,
}));

export function buildSearchIndex(input: { groups: KodlandGroup[]; students: KodlandStudent[]; manualClasses: ManualClass[]; manualStudents: ManualStudent[] }): SearchItem[] {
  const classOfManualStudent = new Map<string, string>();
  for (const item of input.manualClasses) for (const studentId of item.student_ids ?? []) classOfManualStudent.set(studentId, item.name);
  const nextLesson = (date: string) => date ? `próxima aula ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(new Date(`${date.slice(0, 10)}T12:00:00`))}` : "";
  return [
    ...pageItems,
    ...input.groups.filter((group) => !group.archived).map((group): SearchItem => ({
      id: `class:${group.id}`, kind: "class", title: group.title,
      subtitle: [group.course_name, `${group.student_count} aluno(s)`, nextLesson(group.next_lesson_date)].filter(Boolean).join(" · "),
      href: "/classes?tab=activities", focus: group.title,
    })),
    ...input.manualClasses.filter((item) => item.active).map((item): SearchItem => ({
      id: `manual-class:${item.id}`, kind: "class", title: item.name, subtitle: `Turma própria · ${item.student_ids?.length ?? 0} aluno(s)`,
      href: "/classes?tab=activities", focus: item.name,
    })),
    ...input.students.filter((student) => isActiveKodlandStudent(student.status)).map((student): SearchItem => ({
      id: `student:${student.id}`, kind: "student", title: student.name, subtitle: student.external_class_name || "Kodland",
      href: "/classes?tab=activities", focus: student.name, whatsapp: whatsappUrl(student.phone || student.student_phone || "") || undefined,
    })),
    ...input.manualStudents.filter((student) => student.active !== false).map((student): SearchItem => ({
      id: `manual-student:${student.id}`, kind: "student", title: student.name, subtitle: classOfManualStudent.get(student.id) ?? "Aluno próprio",
      href: "/classes?tab=activities", focus: student.name, whatsapp: whatsappUrl(student.phone || student.student_phone || "") || undefined,
    })),
  ];
}

/** Every word must match; a title that starts with the query ranks above one that only contains it. */
export function searchItems(items: SearchItem[], query: string, limit = 12): SearchItem[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items.filter((item) => item.kind === "page").slice(0, limit);
  const kindOrder: Record<SearchItemKind, number> = { student: 0, class: 1, page: 2 };
  return items
    .map((item) => {
      const title = normalizeSearch(item.title);
      const haystack = `${title} ${normalizeSearch(item.subtitle)}`;
      if (!words.every((word) => haystack.includes(word))) return null;
      const score = title.startsWith(words[0]) ? 0 : title.split(/\s+/).some((part) => part.startsWith(words[0])) ? 1 : title.includes(words[0]) ? 2 : 3;
      return { item, score };
    })
    .filter((entry): entry is { item: SearchItem; score: number } => entry !== null)
    .sort((left, right) => left.score - right.score || kindOrder[left.item.kind] - kindOrder[right.item.kind] || left.item.title.localeCompare(right.item.title, "pt-BR"))
    .slice(0, limit)
    .map((entry) => entry.item);
}

const FOCUS_KEY = "nexusclass:search-focus";
export const SEARCH_FOCUS_EVENT = "nexusclass:search-focus";
/** Hands a name to the Turmas search without putting it in the URL. */
export function requestSearchFocus(text: string): void {
  try { sessionStorage.setItem(FOCUS_KEY, text); } catch { /* the event below still reaches a mounted page */ }
  window.dispatchEvent(new CustomEvent(SEARCH_FOCUS_EVENT, { detail: text }));
}
export function takeSearchFocus(): string {
  try { const value = sessionStorage.getItem(FOCUS_KEY) ?? ""; sessionStorage.removeItem(FOCUS_KEY); return value; } catch { return ""; }
}
