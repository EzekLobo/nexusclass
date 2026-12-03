import { describe, expect, it } from "vitest";
import { deliveryLabel, rankEntries, type RankingEntry, rankingFileName, rankingImageHeight, rankingModules, rankingScope, readableCourseName, shortStudentName } from "./ranking-image";

describe("ranking image", () => {
  it("ordena por pontos e empata posições com a mesma pontuação", () => {
    const ranked = rankEntries([{ name: "Bia Lima", points: 500 }, { name: "Ana Souza", points: 800 }, { name: "Caio Reis", points: 500 }, { name: "Duda Melo", points: 100 }]);
    expect(ranked.map(item => [item.displayName, item.position])).toEqual([["Ana Souza", 1], ["Bia Lima", 2], ["Caio Reis", 2], ["Duda Melo", 4]]);
  });
  it("tira os códigos entre colchetes do nome do curso", () => {
    expect(readableCourseName("[1192]Roblox Game Developer 10-12[None][10-12][90 min][40 lessons]")).toBe("Roblox Game Developer 10-12");
    expect(readableCourseName(undefined)).toBe("");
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

describe("ranking por módulo e entregas", () => {
  const entries: RankingEntry[] = [
    { name: "Ana Souza", points: 900, modules: { M2: 100, M1: 800 }, deliveries: { all: { done: 8, total: 10 }, M2: { done: 1, total: 4 } } },
    { name: "Bia Lima", points: 500, modules: { M1: 200, M2: 300 }, deliveries: { all: { done: 10, total: 10 } } },
    { name: "Caio Reis", points: 300 },
  ];
  it("lista os módulos em ordem e reordena pelos pontos do módulo", () => {
    expect(rankingModules(entries)).toEqual(["M1", "M2"]);
    expect(rankEntries(rankingScope(entries, "M2")).map(item => [item.displayName, item.points, item.position])).toEqual([["Bia Lima", 300, 1], ["Ana Souza", 100, 2], ["Caio Reis", 0, 3]]);
  });
  it("mostra porcentagem e fração das entregas do recorte escolhido", () => {
    const [ana] = rankingScope(entries, "M2");
    expect(deliveryLabel(ana.delivery)).toBe("25% · 1/4");
    expect(deliveryLabel(rankingScope(entries)[0].delivery)).toBe("80% · 8/10");
    expect(deliveryLabel(rankingScope(entries, "M2")[1].delivery)).toBeNull();
    expect(deliveryLabel({ done: 0, total: 0 })).toBeNull();
  });
  it("inclui o módulo no nome do arquivo", () => {
    expect(rankingFileName("Turma", new Date(2026, 11, 3), "M2")).toBe("ranking-turma-m2-2026-12-03.png");
  });
});
