import { describe, expect, it } from "vitest";
import { rankEntries, rankingFileName, rankingImageHeight, shortStudentName } from "./ranking-image";

describe("ranking image", () => {
  it("ordena por pontos e empata posições com a mesma pontuação", () => {
    const ranked = rankEntries([{ name: "Bia Lima", points: 500 }, { name: "Ana Souza", points: 800 }, { name: "Caio Reis", points: 500 }, { name: "Duda Melo", points: 100 }]);
    expect(ranked.map(item => [item.displayName, item.position])).toEqual([["Ana Souza", 1], ["Bia Lima", 2], ["Caio Reis", 2], ["Duda Melo", 4]]);
  });
  it("usa só primeiro e último nome", () => {
    expect(shortStudentName("  Maria Clara de Souza  ")).toBe("Maria Souza");
    expect(shortStudentName("Pedro")).toBe("Pedro");
    expect(shortStudentName("")).toBe("Aluno");
  });
  it("gera nome de arquivo seguro por turma e dia", () => {
    expect(rankingFileName("DEMO_PY_SEG-19 Programação", new Date(2026, 11, 3))).toBe("ranking-demo_py_seg-19-programacao-2026-12-03.png");
  });
  it("cresce a altura conforme o número de alunos", () => {
    expect(rankingImageHeight(10)).toBeGreaterThan(rankingImageHeight(3));
    expect(rankingImageHeight(0)).toBe(rankingImageHeight(1));
  });
});
