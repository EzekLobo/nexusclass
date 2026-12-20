import { expect, test } from "@playwright/test";

for (const width of [1280, 390]) {
test(`visitante gerencia turmas e cursos no mesmo catálogo sem serviços privados (${width}px)`, async ({ page }) => {
  // A long walkthrough (Turmas, presença and Cursos) in one test; give it room under a loaded runner.
  test.setTimeout(120_000);
  await page.setViewportSize({ width, height: 844 });
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (/firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|bo\.kodland\.org|\/api\/kodland\//.test(request.url())) externalRequests.push(request.url());
  });
  await page.goto("/demo");
  // Wait for the demo state to load; a click before hydration is lost on a cold dev server.
  await expect(page.getByText("Carregando demonstração…")).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole("link", { name: "Turmas" }).click();
  // Turmas lists Kodland and personal classes together in the compact grid.
  const personalClass = page.locator("details.compact-activities-class").filter({ has: page.getByRole("heading", { name: "Matemática particular", exact: true }) });
  await expect(personalClass).toBeVisible();
  await expect(page.getByRole("button", { name: "Ações da turma Matemática particular" })).toBeVisible();
  const search = page.getByRole("textbox", { name: "Buscar correção" });
  // Under a cold dev server the first click can land before the toolbar hydrates.
  await expect(async () => {
    if (!(await search.isVisible())) await page.getByRole("button", { name: "Abrir busca" }).click();
    await expect(search).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await search.fill("Helena");
  await expect(personalClass).toBeVisible();
  await search.fill("inexistente");
  await expect(page.getByText("Nenhum aluno ou atividade para os filtros atuais.")).toBeVisible();
  await search.fill("");
  await expect(personalClass).toBeVisible();
  await expect(page.getByRole("heading", { name: "Turmas Kodland" })).toHaveCount(0);

  await page.getByRole("button", { name: "Adicionar turma" }).click();
  const classDialog = page.getByRole("dialog", { name: "Adicionar nova turma" });
  await classDialog.getByRole("radio", { name: "Criar novo grupo" }).check();
  await classDialog.getByLabel("Nome do grupo").fill("Reforço particular");
  await classDialog.getByLabel("Nome da turma").fill("Turma de redação");
  await classDialog.getByLabel("Tarifa da turma (R$/h)").fill("65,00");
  const date = await classDialog.getByLabel("Início").inputValue();
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  await classDialog.getByLabel("Dia da semana").selectOption(String(weekday));
  await classDialog.getByRole("button", { name: "Cadastrar aluno" }).click();
  const inlineStudent = classDialog.getByRole("group", { name: "Novo aluno" });
  await inlineStudent.getByLabel("Nome").fill("Joana Exemplo");
  await inlineStudent.getByRole("button", { name: "Salvar aluno" }).click();
  await classDialog.getByLabel("Joana Exemplo").check();
  await classDialog.getByRole("button", { name: "Salvar turma" }).click();
  await expect(page.locator("details.compact-activities-class").filter({ has: page.getByRole("heading", { name: "Turma de redação", exact: true }) })).toBeVisible();

  await page.getByRole("tab", { name: "Presença" }).click();
  await expect(page.getByRole("tab", { name: "Presença" })).toHaveAttribute("aria-selected", "true");
  // Attendance filters are favoritable buttons; "Todos" is the default.
  const filters = page.getByRole("region", { name: "Filtros do acompanhamento" });
  await page.getByRole("button", { name: "Abrir filtros" }).click();
  await expect(filters.getByRole("button", { name: "Todos", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const attendanceClass = page.locator("details.attendance-class-group").first();
  await expect(attendanceClass).not.toHaveAttribute("open", "");
  await attendanceClass.locator("summary").click();
  await expect(attendanceClass.locator(".attendance-student-summary").first()).not.toContainText("@");
  const attendanceGrid = attendanceClass.getByLabel(/Presença da turma/);
  await expect.poll(() => attendanceGrid.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await attendanceGrid.hover({ position: { x: 20, y: 10 } });
  await attendanceGrid.evaluate(element => new Promise<void>(resolve => {
    let previous = element.scrollLeft, stable = 0;
    const frame = () => { const current = element.scrollLeft; stable = Math.abs(current - previous) < .01 ? stable + 1 : 0; previous = current; if (stable >= 3) resolve(); else requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }));
  const scroll = await attendanceGrid.evaluate(element => ({ current: element.scrollLeft, max: element.scrollWidth - element.clientWidth }));
  const scrollLeft = scroll.current >= scroll.max - 1;
  const pageScroll = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, scrollLeft ? -300 : 300);
  if (scrollLeft) await expect.poll(() => attendanceGrid.evaluate(element => element.scrollLeft)).toBeLessThan(scroll.current);
  else await expect.poll(() => attendanceGrid.evaluate(element => element.scrollLeft)).toBeGreaterThan(scroll.current);
  expect(await page.evaluate(() => scrollY)).toBe(pageScroll);
  // The colour legend now opens from its own button.
  await page.getByRole("button", { name: "Legenda de presença", exact: true }).click();
  const legend = page.getByRole("dialog", { name: "Legenda de presença" });
  await expect(legend.getByText("Falta sem justificativa")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(legend).toBeHidden();
  await expect(attendanceClass.locator(".attendance-column-heading strong").first()).toHaveText(/^\d{2}\/\d{2}$/);
  await expect(attendanceClass.getByText("Sem data", { exact: true })).toHaveCount(0);
  const absence = attendanceClass.getByRole("button", { name: /Enviar mensagem para/ }).first();
  await expect(absence).toBeVisible();
  await absence.click();
  const whatsAppDialog = page.getByRole("dialog", { name: "Mensagem pelo WhatsApp" });
  await expect(whatsAppDialog.getByLabel("Mensagem")).toHaveValue(/Olá, Helena! 👋\n\nSentimos sua falta na aula M\d+L\d+, em \d{2}\/\d{2}\/\d{4}\. Aconteceu alguma coisa\?\n\nSe precisar de ajuda, pode contar comigo!/s);
  await whatsAppDialog.getByLabel("Mensagem").fill("Mensagem revisada pelo professor.");
  await expect(whatsAppDialog.getByRole("link", { name: "Enviar no WhatsApp" })).toHaveAttribute("href", /Mensagem%20revisada%20pelo%20professor/);
  await whatsAppDialog.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("tab", { name: "Alunos", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Alunos", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Presença" }).click();
  await page.getByRole("button", { name: "Abrir filtros" }).click();
  await filters.getByRole("button", { name: "Com faltas", exact: true }).click();
  await page.reload();
  await page.getByRole("tab", { name: "Presença" }).click();
  await page.getByRole("button", { name: "Abrir filtros" }).click();
  await expect(filters.getByRole("button", { name: "Com faltas", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Cursos" }).click();
  const courses = page.locator("section.panel").filter({ has: page.getByRole("heading", { name: "Cursos" }) });
  await expect(courses.getByRole("heading", { name: "Cursos" })).toBeVisible();
  // Under a busy dev server the catalog can take a while to compile and load.
  await expect(courses.getByText("Carregando cursos…")).toHaveCount(0, { timeout: 30_000 });
  const courseDialog = page.getByRole("dialog", { name: "Criar novo curso" });
  // Same cold-start guard as the search: retry the click until the dialog opens.
  await expect(async () => {
    if (!(await courseDialog.isVisible())) await courses.getByRole("button", { name: "Criar novo curso" }).click();
    await expect(courseDialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await courseDialog.getByLabel("Nome do curso").fill("Redação criativa");
  await courseDialog.getByLabel("Quantidade de módulos").fill("1");
  await courseDialog.getByLabel("Aulas por módulo").fill("1");
  await courseDialog.getByRole("button", { name: "Gerar estrutura" }).click();
  await courseDialog.getByLabel("Título").fill("Argumentação");
  await courseDialog.getByLabel("Atividades").fill("Redigir um parágrafo");
  await courseDialog.getByLabel("Roteiro").fill("Apresentar tese e argumentos.");
  await courseDialog.getByLabel("Slides (link)").fill("https://example.com/slides");
  await courseDialog.getByLabel("Lição de casa").fill("Revisar o texto.");
  await courseDialog.getByRole("button", { name: "Salvar curso" }).click();
  await expect(courses.getByText("Redação criativa", { exact: true })).toBeVisible();
  // The demo writes its state to localStorage after the save settles; reload only once it is there.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexusclass.demo.v2")?.includes("Redação criativa") ?? false)).toBe(true);
  await page.reload();
  await page.getByRole("link", { name: "Cursos" }).click();
  await expect(page.getByText("Redação criativa", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aulas próprias", exact: true })).toHaveCount(0);
  await expect(courses.getByText("Matemática essencial", { exact: true })).toBeVisible();
  const courseCard = page.locator("details.manual-course-card").filter({ hasText: "Redação criativa" });
  await courseCard.locator("summary").click();
  await courseCard.getByRole("button", { name: "Editar curso", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Editar curso", exact: true });
  await edit.getByLabel("Nome do curso").fill("Redação revisada");
  await edit.getByLabel("Título", { exact: true }).fill("Argumentação revisada");
  await edit.getByRole("button", { name: "Salvar curso" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexusclass.demo.v2")?.includes("Redação revisada") ?? false)).toBe(true);
  await page.reload();
  await page.getByRole("link", { name: "Cursos", exact: true }).click();
  const revised = page.locator("details.manual-course-card").filter({ hasText: "Redação revisada" });
  await revised.locator("summary").click();
  await expect(revised.getByText(/Argumentação revisada/)).toBeVisible();
  await revised.getByRole("button", { name: "Excluir curso", exact: true }).click();
  await page.getByRole("dialog", { name: "Excluir curso", exact: true }).getByRole("button", { name: "Cancelar" }).click();
  await expect(revised).toBeVisible();
  await revised.getByRole("button", { name: "Excluir curso", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(revised).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexusclass.demo.v2")?.includes("Redação revisada") ?? true)).toBe(false);
  await page.reload();
  await page.getByRole("link", { name: "Cursos", exact: true }).click();
  await expect(page.getByText("Redação revisada", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(externalRequests).toEqual([]);
});

}
