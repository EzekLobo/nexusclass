import { expect, test } from "@playwright/test";

for (const width of [320, 390, 1440]) {
  test(`notificações levam ao caso e confirmam contato sem presumir envio (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const privateCalls: string[] = [];
    page.on("request", request => { if (/firestore.googleapis|identitytoolkit|\/api\/kodland/.test(request.url())) privateCalls.push(request.url()); });
    await page.goto("/demo#settings");
    await expect(page.getByRole("tab", { name: "Comunicação", exact: true })).toBeVisible();
    // A real demo occurrence and its assigned activities form the fixture.
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem("nexusclass.demo.v2")!);
      const snapshot = raw.snapshot;
      const occurrence = snapshot.manualOccurrences.find((item: { lesson_date: string }) => item.lesson_date < snapshot.today);
      const student = snapshot.manualStudents[0];
      snapshot.manualAttendance = snapshot.manualAttendance.map((item: { occurrence_id: string }) => item.occurrence_id === occurrence.id ? { ...item, status: "ABSENT" } : item);
      snapshot.manualActivities = ["classroom", "homework"].map(kind => ({ id: `demo-manual-notification-${kind}`, class_id: occurrence.class_id, student_id: student.id, occurrence_id: occurrence.id, title: kind === "classroom" ? "Exercício da aula" : "Lista para casa", description: "", submission_text: "", submission_url: "", feedback: "", status: "assigned", kind, due_at: `${occurrence.lesson_date}T23:59:00Z`, required: true, exempt: false, created_at: snapshot.today, updated_at: snapshot.today }));
      localStorage.setItem("nexusclass.demo.v2", JSON.stringify(raw));
    });
    await page.reload();
    await page.getByRole("tab", { name: "Comunicação", exact: true }).click();
    await page.getByRole("checkbox", { name: "Ativar notificações", exact: true }).check();
    await page.getByLabel("Acompanhar aulas a partir de").fill("2020-01-01");
    await page.getByRole("button", { name: "Ver prévia", exact: true }).click();
    await expect(page.getByText(/Com estas regras, [1-9]\d* alerta/)).toBeVisible();
    await page.getByRole("button", { name: "Salvar alertas", exact: true }).click();
    await expect(page.getByText("Regras de notificações salvas.")).toBeVisible();
    await page.getByRole("tab", { name: "Comunicação", exact: true }).click();
    await page.getByRole("textbox", { name: "Mensagem de atividades", exact: true }).fill("Olá, {responsavel}! {aluno}: {atividades} — {aula}.");
    await page.getByRole("button", { name: "Salvar mensagens", exact: true }).click();
    await expect(page.getByText("Mensagens salvas.", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Notificações: \d+ pendentes/ }).click();
    const dialog = page.getByRole("region", { name: "Notificações", exact: true });
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.setViewportSize({ width, height: 520 });
    await expect.poll(async () => { const box = await dialog.boundingBox(); return box!.y + box!.height; }).toBeLessThanOrEqual(520);
    await page.setViewportSize({ width, height: 900 });
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await page.getByRole("button", { name: /Notificações: \d+ pendentes/ }).click();
    await expect(dialog.getByLabel("Motivo", { exact: true })).toHaveCount(0);
    await expect(dialog.locator(".notification-card").filter({ hasText: "Atividade de aula" })).toHaveCount(1);
    await page.screenshot({ path: `/tmp/notifications-panel-${width}.png`, fullPage: true });
    await dialog.locator(".notification-card").filter({ hasText: "Atividade de aula" }).getByRole("link").click();
    const resolution = page.getByRole("region", { name: "Resolver notificação" });
    await expect(resolution).toContainText("Exercício da aula");
    await expect(resolution.getByRole("textbox", { name: "Mensagem para o responsável", exact: true })).toHaveValue(/Olá, .*Exercício da aula/);
    await expect(resolution.getByRole("button", { name: "Confirmar contato realizado" })).toBeEnabled();
    expect(await resolution.getByRole("link", { name: "Abrir WhatsApp" }).getAttribute("href")).toContain("wa.me/");
    await page.screenshot({ path: `/tmp/notifications-resolution-${width}.png`, fullPage: true });
    await resolution.getByRole("button", { name: "Confirmar contato realizado" }).click();
    await expect(resolution.getByText("Contato confirmado para esta pendência.")).toBeVisible();
    await page.reload();
    await expect(resolution.getByText("Contato confirmado para esta pendência.")).toBeVisible();
    // A second case on the same route must change the resolved context.
    await page.getByRole("button", { name: /Notificações: \d+ pendentes/ }).click();
    await dialog.locator(".notification-card").filter({ hasText: "Dever de casa" }).getByRole("link").click();
    await expect(resolution).toContainText("Lista para casa");
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.width + 1);
    expect(privateCalls).toEqual([]);
  });
}


test("falta sem contato permite cadastrar responsável e regulariza no histórico", async ({ page }) => {
  await page.goto("/demo#settings");
  await expect(page.getByRole("tab", { name: "Comunicação", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("nexusclass.demo.v2")!);
    const snapshot = raw.snapshot;
    snapshot.tutorPreferences.kodland_enabled = false;
    const occurrence = snapshot.manualOccurrences.find((item: { lesson_date: string }) => item.lesson_date < snapshot.today);
    snapshot.manualAttendance = snapshot.manualAttendance.map((item: { occurrence_id: string }) => ({ ...item, status: item.occurrence_id === occurrence.id ? "ABSENT" : "PRESENT" }));
    snapshot.manualStudents[0].guardian_name = "";
    snapshot.manualStudents[0].guardian_phone = "";
    snapshot.manualStudents[0].phone = "";
    localStorage.setItem("nexusclass.demo.v2", JSON.stringify(raw));
  });
  await page.reload();
  await page.getByRole("tab", { name: "Comunicação", exact: true }).click();
  await page.getByRole("checkbox", { name: "Ativar notificações", exact: true }).check();
  await page.getByLabel("Acompanhar aulas a partir de").fill("2020-01-01");
  await page.getByRole("button", { name: "Salvar alertas", exact: true }).click();
  await expect(page.getByText("Regras de notificações salvas.")).toBeVisible();
  await page.getByRole("button", { name: /Notificações: \d+ pendentes/ }).click();
  const dialog = page.getByRole("region", { name: "Notificações", exact: true });
  await expect(dialog.locator(".notification-card").filter({ hasText: "Falta" })).toHaveCount(1);
  await dialog.locator(".notification-card").filter({ hasText: "Falta" }).getByRole("link").click();
  const resolution = page.getByRole("region", { name: "Resolver notificação" });
  await expect(resolution).toContainText("Falta sem justificativa");
  await expect(resolution.getByRole("link", { name: "Abrir WhatsApp" })).toHaveCount(0);
  await resolution.getByLabel("Telefone do responsável").fill("5511999990000");
  await resolution.getByRole("button", { name: "Salvar telefone", exact: true }).click();
  await expect(resolution.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", /wa.me\/5511999990000/);
  // Opening another app is deliberately not necessary to confirm a phone contact.
  await resolution.getByRole("button", { name: "Confirmar contato realizado" }).click();
  await expect(resolution.getByText("Contato confirmado para esta pendência.")).toBeVisible();
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("nexusclass.demo.v2")!);
    raw.snapshot.manualAttendance = raw.snapshot.manualAttendance.map((item: object) => ({ ...item, status: "PRESENT" }));
    localStorage.setItem("nexusclass.demo.v2", JSON.stringify(raw));
  });
  await page.reload();
  await expect(resolution).toContainText("Esta condição não está mais nas pendências atuais");
});
