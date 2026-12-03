import { describe, expect, it, vi } from "vitest";
vi.mock("./firebase", () => ({ getFirebaseAuth: () => ({ currentUser: null }) }));
vi.mock("./browser-credentials", () => ({ restoreKodlandCredentials: async () => null }));
import { parseGrade } from "./kodland-submission-client";

describe("parseGrade", () => {
  const scale = { max_score: 10, min_score: 2, precision: 1 };
  it("aceita vírgula, zero e a precisão da Kodland", () => {
    expect(parseGrade("8,5", scale)).toBe(8.5);
    expect(parseGrade("0", scale)).toBe(0);
    expect(parseGrade("10", scale)).toBe(10);
  });
  it("explica notas fora da escala ou da precisão", () => {
    expect(parseGrade("", scale)).toBe("Informe a nota.");
    expect(parseGrade("abc", scale)).toBe("Nota inválida.");
    expect(parseGrade("1", scale)).toMatch(/entre 2 e 10/);
    expect(parseGrade("11", scale)).toMatch(/entre 2 e 10/);
    expect(parseGrade("8.25", scale)).toMatch(/1 casa/);
    expect(parseGrade("8.5", { ...scale, precision: 0 })).toBe("Use uma nota inteira.");
  });
});
