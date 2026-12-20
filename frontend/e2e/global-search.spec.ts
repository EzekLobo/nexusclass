import { test, expect } from "@playwright/test";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
const fixture = path.resolve(process.cwd(), process.cwd().endsWith("frontend") ? "src/app/qa-global-search" : "frontend/src/app/qa-global-search");
let created = false;
test.beforeAll(async () => {
  await mkdir(fixture); created = true;
  await writeFile(`${fixture}/page.tsx`, `"use client";
import { GlobalSearch } from "@/components/global-search";
export default function Fixture() { return <main><GlobalSearch /></main>; }
`);
});
test.afterAll(async () => { if (created) await rm(fixture, { recursive: true, force: true }); });
test("Ctrl+K abre a busca e Enter leva à página escolhida", async ({ page }) => {
  await page.goto("/qa-global-search");
  await expect(page.getByRole("button", { name: /Buscar aluno, turma ou página/ })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Control+K");
  const input = page.getByRole("combobox", { name: "Buscar aluno, turma ou página" });
  await expect(input).toBeFocused();
  await input.fill("pagam");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option").first()).toContainText("Pagamentos");
  await input.press("Enter");
  await expect(page).toHaveURL(/payments/);
});
