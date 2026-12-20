import { describe, expect, it } from "vitest";
import { buildSearchIndex, normalizeSearch, searchItems } from "./global-search";
import type { KodlandGroup, KodlandStudent } from "./api";
import type { ManualClass, ManualStudent } from "./manual-teaching";

const group = { id: "g1", external_id: "1", title: "BRA2037_QUI-20", course_name: "Roblox", student_count: 8, start_date: "", next_lesson_date: "2026-12-24", archived: false, local_class_id: null, created_at: "" } as KodlandGroup;
const archived = { ...group, id: "g2", title: "BRA1000_SEG-19", archived: true } as KodlandGroup;
const student = (id: string, name: string, status = "active", phone = "") => ({ id, external_id: id, name, phone, status, progress_summary: "", external_class_id: "1", external_class_name: "BRA2037_QUI-20" }) as unknown as KodlandStudent;
const manualClass = { id: "m1", name: "Python sábado", active: true, student_ids: ["s9"] } as unknown as ManualClass;
const manualStudent = { id: "s9", name: "Júlia Souza", phone: "", active: true } as unknown as ManualStudent;
const index = buildSearchIndex({ groups: [group, archived], students: [student("a", "Ana Clara"), student("b", "Bruno Lima", "expelled"), student("c", "Mariana", "active", "(73) 99168-8956")], manualClasses: [manualClass], manualStudents: [manualStudent] });

describe("busca global", () => {
  it("ignora acentos e caixa", () => expect(normalizeSearch("  Júlia ")).toBe("julia"));
  it("lista só as páginas quando a busca está vazia", () => expect(searchItems(index, "").every(item => item.kind === "page")).toBe(true));
  it("encontra aluno próprio sem acento e mostra a turma dele", () => {
    const [first] = searchItems(index, "julia");
    expect(first).toMatchObject({ kind: "student", title: "Júlia Souza", subtitle: "Python sábado", focus: "Júlia Souza" });
  });
  it("deixa de fora alunos expulsos e turmas arquivadas", () => {
    expect(searchItems(index, "bruno")).toHaveLength(0);
    expect(searchItems(index, "BRA1000")).toHaveLength(0);
  });
  it("prioriza quem começa com o termo e exige todas as palavras", () => {
    expect(searchItems(index, "ana")[0].title).toBe("Ana Clara");
    expect(searchItems(index, "ana roblox")).toHaveLength(0);
    expect(searchItems(index, "bra2037 roblox")[0]).toMatchObject({ kind: "class", title: "BRA2037_QUI-20" });
  });
  it("oferece WhatsApp quando o aluno tem telefone", () => {
    expect(searchItems(index, "mariana")[0].whatsapp).toBe("https://wa.me/5573991688956");
    expect(searchItems(index, "ana")[0].whatsapp).toBeUndefined();
  });
});
