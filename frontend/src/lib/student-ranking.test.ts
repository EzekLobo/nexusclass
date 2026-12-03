import { describe, expect, it } from "vitest";
import type { KodlandStudent } from "@/lib/api";
import {
  activeStudentsRankedByPoints,
  kodlandStudentPoints,
  formatKodlandModuleProgress,
  kodlandModulePoints,
} from "@/lib/student-ranking";

const student = (
  name: string,
  status: string,
  progress_summary: string,
): KodlandStudent => ({
  id: name,
  external_id: name,
  name,
  email: "",
  phone: "",
  status,
  progress_summary,
  profile_url: "",
  external_class_id: "group-1",
  external_class_name: "Turma teste",
  local_note: "",
  guardian_name: "",
  guardian_relationship: "",
  guardian_phone: "",
  guardian_email: "",
  guardian_note: "",
  hidden: false,
  created_at: "",
});

describe("activeStudentsRankedByPoints", () => {
  it("ranks active students by earned progress points and breaks ties by name", () => {
    const ranked = activeStudentsRankedByPoints([
      student("Carlos", "active", "50/100"),
      student("Bruno", "active", "80/100"),
      student("Ana", "Admitido", "80/100"),
      student("Davi", "active", ""),
    ]);

    expect(ranked.map((item) => item.name)).toEqual(["Ana", "Bruno", "Carlos", "Davi"]);
  });

  it("keeps only admitted students", () => {
    const ranked = activeStudentsRankedByPoints([
      student("Admitido", "active", "10/100"),
      student("Removido", "student_churned", "500/500"),
      student("Inativo", "inactive", "100/100"),
      student("Expulso", "expelled", "100/100"),
      student("Trancado", "paused", "100/100"),
      student("Sem status", "", "100/100"),
    ]);

    expect(ranked.map((item) => item.name)).toEqual(["Admitido"]);
  });

  it("reads earned points from the synchronized progress summary", () => {
    expect(kodlandStudentPoints("480/6031")).toBe(480);
    expect(kodlandStudentPoints("12.5/20")).toBe(12.5);
    expect(kodlandStudentPoints("Progresso 1.763/6.031")).toBe(1763);
    expect(kodlandStudentPoints("")).toBe(0);
    expect(kodlandStudentPoints("sem progresso")).toBe(0);
  });
});

describe("pontos por módulo", () => {
  it("soma por módulo, em ordem, e lê de volta como M5", () => {
    const value = formatKodlandModuleProgress([{ module: "6", current: 40, max: 200 }, { module: "5", current: 100, max: 200 }, { module: "5", current: 20, max: 0 }, { module: "", current: 9, max: 9 }]);
    expect(value).toBe("5:120/200;6:40/200");
    expect(kodlandModulePoints(value)).toEqual({ M5: 120, M6: 40 });
  });
  it("ignora valores fora do formato", () => {
    expect(kodlandModulePoints("5:abc")).toEqual({});
    expect(kodlandModulePoints(undefined)).toEqual({});
    expect(formatKodlandModuleProgress([])).toBe("");
  });
});
