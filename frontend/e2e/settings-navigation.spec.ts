import { expect, test } from "@playwright/test";

for (const width of [1440, 390, 320]) {
  test(`configurações agrupam assuntos em cartões e preservam rascunhos em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/demo#settings");
    const menu = page.getByRole("tablist", { name: "Seções das configurações" });
    await expect(menu.getByRole("tab")).toHaveCount(3);
    const panel = page.getByRole("tabpanel");
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAccessibleName("Aulas e agenda");
    await expect(panel.getByRole("heading", { name: "Padrões das aulas" })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Disponibilidade semanal" })).toBeVisible();
    const duration = page.getByRole("spinbutton", { name: /^Duração/ });
    await duration.fill("75");
    const rate = page.getByRole("textbox", { name: /^Tarifa por hora/ });
    await rate.fill("35,00");
    await menu.getByRole("tab", { name: "Comunicação", exact: true }).click();
    const message = page.getByRole("textbox", { name: "Modelo da mensagem de ausência" });
    const original = await message.inputValue();
    await message.fill("Rascunho ainda não salvo");
    await menu.getByRole("tab", { name: "Aulas e agenda", exact: true }).click();
    await expect(duration).toHaveValue("75");
    await panel.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Padrões das aulas salvos.", { exact: true })).toBeVisible();
    await menu.getByRole("tab", { name: "Comunicação", exact: true }).click();
    await expect(message).toHaveValue("Rascunho ainda não salvo");
    await page.reload();
    await expect(duration).toHaveValue("75");
    await expect(rate).toHaveValue("35,00");
    await menu.getByRole("tab", { name: "Comunicação", exact: true }).click();
    await expect(message).toHaveValue(original);
    await message.fill("Mensagem personalizada {primeiro_nome}");
    await page.getByRole("button", { name: "Salvar mensagens", exact: true }).click();
    await expect(page.getByText("Mensagens salvas.", { exact: true })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Alertas de acompanhamento" })).toBeVisible();

    await menu.getByRole("tab", { name: "Aulas e agenda", exact: true }).click();
    await expect(page.getByText("Carregando disponibilidade…", { exact: true })).toHaveCount(0);
    const initialRows = await panel.locator(".availability-row").count();
    await page.getByRole("combobox", { name: "Dia da semana", exact: true }).selectOption("6");
    await page.getByRole("button", { name: "Adicionar horário", exact: true }).click();
    await expect(panel.locator(".availability-row")).toHaveCount(initialRows + 1);
    await panel.locator(".availability-row").filter({ hasText: "Sábado · 18:00–21:00" }).getByRole("button", { name: "Remover", exact: true }).click();
    await expect(panel.locator(".availability-row")).toHaveCount(initialRows);

    await menu.getByRole("tab", { name: "Integrações e dados", exact: true }).click();
    await expect(panel.getByRole("heading", { name: "Kodland", exact: true })).toBeVisible();
    await expect(panel.getByText("Integração ativa", { exact: true })).toBeVisible();
    await expect(panel.locator("#settings-card-slack")).toBeVisible();
    await expect(panel.getByRole("region", { name: "Backup completo" })).toBeVisible();

    await menu.getByRole("tab", { name: "Integrações e dados", exact: true }).focus();
    await page.keyboard.press("Home");
    await expect(menu.getByRole("tab", { name: "Aulas e agenda", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(panel).toHaveAccessibleName("Comunicação");
    await page.keyboard.press("ArrowDown");
    await expect(panel).toHaveAccessibleName("Integrações e dados");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/settings-${width}.png`, fullPage: true });
    await page.reload();
    await menu.getByRole("tab", { name: "Comunicação", exact: true }).click();
    await expect(message).toHaveValue("Mensagem personalizada {primeiro_nome}");
  });
}

test("links antigos das configurações abrem o grupo novo", async ({ page }) => {
  await page.goto("/demo?section=message#settings");
  await expect(page.getByRole("tab", { name: "Comunicação", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.goto("/demo#data");
  await expect(page.getByRole("tab", { name: "Integrações e dados", exact: true })).toHaveAttribute("aria-selected", "true");
});
