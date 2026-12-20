import { expect, test } from "@playwright/test";

for (const width of [1440, 390, 320]) test(`WhatsApp dos responsáveis funciona na grade de Turmas em ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/demo#settings");
  await page.getByRole("tab", { name: "Integrações e dados", exact: true }).click();
  await page.getByText("Integração ativa", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Kodland/ })).toBeChecked();
  await expect(page.getByText("Integração Kodland ativada.", { exact: true })).toBeVisible();
  await page.goto("/demo#corrections");
  await expect(page.getByRole("tab", { name: "Alunos", exact: true })).toBeVisible();
  const group = page.locator("details.compact-activities-class").filter({ hasText: "DEMO_PY_SEG-19" });
  await group.locator(":scope > summary").click();
  const button = group.getByRole("button", { name: /^Mensagem para / }).first();
  await expect(button).toBeVisible();
  await button.click();
  const modal = page.getByRole("dialog", { name: "Mensagem pelo WhatsApp", exact: true });
  await expect(modal).toBeVisible();
  // Demo Kodland students no longer carry a guardian phone, so the field starts empty.
  await expect(modal.getByLabel("WhatsApp do responsável", { exact: true })).toHaveValue("");
  await modal.getByLabel("WhatsApp do responsável", { exact: true }).fill("");
  await expect(modal.getByText("Telefone do responsável não cadastrado. Informe o número para enviar.")).toBeVisible();
  await expect(modal.getByText("Enviar no WhatsApp", { exact: true })).not.toHaveAttribute("href");
  await modal.getByLabel("WhatsApp do responsável", { exact: true }).fill("11987654321");
  await modal.getByLabel("Mensagem", { exact: true }).fill("Olá, responsável! Vamos conversar sobre as atividades?");
  await expect(modal.getByRole("link", { name: "Enviar no WhatsApp", exact: true })).toHaveAttribute("href", /^https:\/\/wa.me\/5511987654321\?text=Ol/);
  await modal.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.screenshot({ path: `/tmp/nexus-activity-list-${width}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
