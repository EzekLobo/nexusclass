import { expect, test } from "@playwright/test";

const demoRoutes = ["dashboard", "payments", "classes", "lessons", "corrections", "settings", "data", "tasks"];

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "celular", width: 390, height: 844 },
  { name: "celular pequeno", width: 320, height: 844 },
]) {
  test(`layout não estoura a viewport em ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of demoRoutes) {
      await page.goto(`/demo#${route}`);
      await expect(page.getByText("Demonstração — dados fictícios")).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(dimensions.scrollWidth, `estouro horizontal em ${route}`).toBeLessThanOrEqual(dimensions.clientWidth + 1);
    }
  });
}

test("navegação móvel desliza entre áreas e mantém Configurações no cabeçalho", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo#data");
  const navigation = page.getByRole("navigation", { name: "Navegação principal" });
  for (const label of ["Resumo", "Pagamentos", "Turmas", "Cursos", "Meu quadro"]) await expect(navigation.getByRole("link", { name: label, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mais opções", exact: true })).toHaveCount(0);
  await expect(page.locator(".shell-header").getByRole("link", { name: "Configurações", exact: true })).toHaveAttribute("aria-current", "page");
  await navigation.getByRole("link", { name: "Meu quadro", exact: true }).click();
  await expect(page).toHaveURL(/#tasks$/);
  await expect(navigation.getByRole("link", { name: "Meu quadro", exact: true })).toBeInViewport();
  await page.locator(".shell-header").getByRole("link", { name: "Configurações", exact: true }).click();
  await expect(page).toHaveURL(/#settings$/);
});

test("atalho de teclado e importação possuem nomes acessíveis", async ({ page }) => {
  await page.goto("/demo#data");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  await expect(page.getByLabel("Arquivo de backup JSON")).toBeVisible();
});

for (const width of [320, 390]) {
  test(`filtros de atividades não se sobrepõem em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/demo#corrections");
    await expect(page.getByRole("tab", { name: "Alunos", exact: true })).toBeVisible();
    await expect(page.getByLabel("Buscar correção")).not.toBeVisible();
    const filter = page.getByRole("button", { name: "Abrir filtros", exact: true });
    const search = page.getByRole("button", { name: "Abrir busca", exact: true });
    const filterBox = await filter.boundingBox();
    const searchBox = await search.boundingBox();
    expect(Math.abs(searchBox!.y - filterBox!.y)).toBeLessThan(5);
    await filter.click();
    const filters = page.getByRole("region", { name: "Filtros do acompanhamento" });
    await expect(filters.getByRole("button", { name: "Completo", exact: true })).toBeVisible();
    await filters.getByRole("button", { name: "Correções pendentes", exact: true }).click();
    await expect(filters.getByRole("button", { name: "Correções pendentes", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Abrir busca" }).click();
    await expect(page.getByLabel("Buscar correção")).toBeFocused();
    await page.getByLabel("Buscar correção").fill("nenhum-aluno");
    await page.getByLabel("Buscar correção").press("Escape");
    await expect(page.getByLabel("Buscar correção")).not.toBeVisible();
    await page.getByRole("button", { name: "Abrir busca" }).click();
    await expect(page.getByLabel("Buscar correção")).toHaveValue("");
  });
}

test("editor de cursos preserva a hierarquia dos botões", async ({ page }) => {
  await page.goto("/demo#lessons");
  await page.getByRole("button", { name: "Criar novo curso" }).click();
  const cancel = page.getByRole("dialog", { name: "Criar novo curso" }).getByRole("button", { name: "Cancelar", exact: true });
  await expect(cancel).toHaveClass(/button-ghost/);
  await expect(cancel).not.toHaveClass(/button-primary/);
  await expect(cancel).toHaveCSS("box-shadow", "none");
});

test("curso rejeita URL inválida e confirma substituição sem caixa nativa", async ({ page }) => {
  page.on("dialog", () => { throw new Error("Caixa nativa inesperada"); });
  await page.goto("/demo#lessons");
  await page.getByRole("button", { name: "Criar novo curso" }).click();
  const course = page.getByRole("dialog", { name: "Criar novo curso", exact: true });
  await course.getByLabel("Nome do curso").fill("Curso revisado");
  await course.getByLabel("Aulas por módulo").fill("1");
  await course.getByRole("button", { name: "Gerar estrutura" }).click();
  await course.getByLabel("Slides (link)").fill("endereco-invalido");
  await course.getByRole("button", { name: "Salvar curso" }).click();
  await expect(course.getByRole("alert")).toContainText("link http(s) válido");
  await expect(course).toBeVisible();
  await course.getByLabel("Título", { exact: true }).fill("Material preservado");
  await course.getByRole("button", { name: "Gerar estrutura" }).click();
  const confirmation = page.getByRole("dialog", { name: "Substituir estrutura", exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(course.getByLabel("Título", { exact: true })).toHaveValue("Material preservado");
  await course.getByRole("button", { name: "Gerar estrutura" }).click();
  await confirmation.getByRole("button", { name: "Substituir estrutura", exact: true }).click();
  await expect(course.getByLabel("Título", { exact: true })).toHaveValue("Aula 1.1");
  await course.getByLabel("Slides (link)").fill("https://example.com/slides");
  await course.getByRole("button", { name: "Salvar curso" }).click();
  await expect(course).not.toBeVisible();
});

test("recebimento e estorno pedem confirmação no modal da aplicação", async ({ page }) => {
  page.on("dialog", () => { throw new Error("Caixa nativa inesperada"); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo#payments");
  await page.evaluate(() => localStorage.setItem("nexusclass:modal-guide:demo-payment-statement:v2", "1"));
  await page.locator(".payment-carousel-card.is-focus").click();
  const statement = page.getByRole("dialog", { name: /^Extrato/ });
  await statement.getByRole("button", { name: "Confirmar recebimento", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Confirmar recebimento", exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(statement.getByRole("button", { name: "Confirmar recebimento", exact: true })).toBeVisible();
  await statement.getByRole("button", { name: "Confirmar recebimento", exact: true }).click();
  await confirmation.getByRole("button", { name: "Confirmar recebimento", exact: true }).click();
  await expect(confirmation).not.toBeVisible();
  await statement.getByRole("button", { name: "Estornar confirmação", exact: true }).click();
  const reversal = page.getByRole("dialog", { name: "Estornar confirmação", exact: true });
  await expect(reversal).toBeVisible();
  await reversal.getByRole("button", { name: "Estornar confirmação", exact: true }).click();
  await expect(reversal).not.toBeVisible();
  await expect(statement.getByRole("button", { name: "Confirmar recebimento", exact: true })).toBeVisible();
});

test("pagamentos exibem gráfico mensal e valores acessíveis no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo#payments");
  const chart = page.getByRole("region", { name: "Gráfico de pagamentos", exact: true });
  await expect(chart.getByRole("heading", { name: "Evolução dos pagamentos" })).toBeVisible();
  await expect(chart.locator("button.payment-history-column")).toHaveCount(12);
  const year = chart.getByRole("combobox", { name: "Ano do gráfico" });
  const options = await year.locator("option").allTextContents();
  expect(options.length).toBeGreaterThan(0);
  await year.selectOption(options[options.length - 1]);
  await expect(chart.locator("button.payment-history-column").first()).toHaveAttribute("aria-label", new RegExp(`jan de ${options[options.length - 1]}`));
  await chart.getByRole("combobox", { name: "Exibir no gráfico" }).selectOption("lessons");
  await expect(chart.locator(".payment-history-legend").getByText("Regulares", { exact: true })).toBeVisible();
  await chart.getByRole("button", { name: "Ver detalhes", exact: true }).click();
  const details = page.getByRole("dialog", { name: /^Detalhes dos pagamentos/ });
  await expect(details.getByRole("table")).toBeVisible();
  await expect(details.getByRole("columnheader", { name: "Extras", exact: true })).toBeVisible();
  await expect(details.getByRole("row")).toHaveCount(13);
  await details.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(details).not.toBeVisible();
  await chart.locator("button.payment-history-column").first().click();
  const monthDetails = page.getByRole("dialog", { name: /^Detalhes do mês/ });
  await expect(monthDetails.getByRole("row")).toHaveCount(2);
  await monthDetails.getByRole("button", { name: "Fechar", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1280, 390]) {
  test(`tipos de gráfico e métricas de faturamento em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/demo#payments");
    const chart = page.getByRole("region", { name: "Gráfico de pagamentos", exact: true });
    await expect(chart.locator(".payment-revenue-metrics:visible")).toHaveCount(0);
    await expect(chart.locator(".payment-history-count, .payment-history-total")).toHaveCount(0);
    await chart.getByRole("combobox", { name: "Tipo de gráfico" }).selectOption("line");
    await expect(chart.getByRole("img", { name: /^Evolução mensal/ })).toBeVisible();
    await expect(chart.locator(".payment-line-months button")).toHaveCount(12);
    await chart.locator(".payment-line-months button").first().click();
    const detail = page.getByRole("dialog", { name: /^Detalhes do mês/ });
    await expect(detail.getByRole("columnheader", { name: "Aulas", exact: true })).toBeVisible();
    await detail.getByRole("button", { name: "Fechar", exact: true }).click();
    await chart.getByRole("combobox", { name: "Tipo de gráfico" }).selectOption("donut");
    await expect(chart.getByRole("img", { name: /^Composição de/ })).toBeVisible();
    await expect(chart.locator(".payment-composition li")).toHaveCount(3);
    await chart.getByRole("combobox", { name: "Exibir no gráfico" }).selectOption("lessons");
    await expect(chart.locator(".payment-composition li")).toHaveCount(2);
    await expect(chart.locator(".payment-composition")).toContainText("Regulares");
    await expect(chart.getByRole("img", { name: /^Composição de/ })).toHaveAttribute("aria-label", /aulas/);
    await chart.getByRole("button", { name: "Ver detalhes", exact: true }).click();
    const annual = page.getByRole("dialog", { name: /^Detalhes dos pagamentos/ });
    await expect(annual.getByText("Valor médio por aula", { exact: true })).toBeVisible();
    await expect(annual.locator(".payment-revenue-metrics > div")).toHaveCount(4);
    await expect(annual.getByRole("row")).toHaveCount(13);
    await annual.getByRole("button", { name: "Fechar", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("tooltips mostram valores ao passar o mouse e ao navegar pelo teclado", async ({ page }) => {
  await page.goto("/demo#payments");
  const chart = page.getByRole("region", { name: "Gráfico de pagamentos", exact: true });
  const month = chart.locator("button.payment-history-column").first();
  await month.hover();
  await expect(page.getByRole("tooltip")).toContainText("jan de");
  await expect(page.getByRole("tooltip")).toContainText("R$");
  await expect(page.getByRole("tooltip")).toContainText("Total");
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await month.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await chart.getByRole("combobox", { name: "Tipo de gráfico" }).selectOption("line");
  await chart.locator(".payment-line-chart circle").last().hover();
  await expect(page.getByRole("tooltip")).toContainText("R$");
  await chart.getByRole("combobox", { name: "Tipo de gráfico" }).selectOption("donut");
  const donut = chart.locator(".payment-donut");
  const donutBox = await donut.boundingBox();
  await donut.hover({ position: { x: donutBox!.width - 5, y: donutBox!.height / 2 } });
  await expect(page.getByRole("tooltip")).toContainText("Participação");
  await expect(page.getByRole("tooltip")).toContainText("R$");
  await chart.getByRole("combobox", { name: "Exibir no gráfico" }).selectOption("lessons");
  await chart.locator(".payment-composition li").first().hover();
  await expect(page.getByRole("tooltip")).toContainText("aulas");
  await expect(page.getByRole("tooltip")).not.toContainText("R$");
});

test("pagamentos aproveitam a largura e mantêm navegação de competências", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/demo#payments");
  const chart = page.getByRole("region", { name: "Gráfico de pagamentos", exact: true });
  await expect(chart.locator("button.payment-history-column")).toHaveCount(12);
  const periods = page.locator('[data-tour="payments-period"]');
  const chartBox = await chart.boundingBox();
  const periodsBox = await periods.boundingBox();
  expect(periodsBox!.y).toBeGreaterThanOrEqual(chartBox!.y + chartBox!.height);
  await expect(chart.getByLabel("Gráfico complementar")).toBeVisible();
  for (const type of ["line", "donut", "bars"]) {
    await chart.getByRole("combobox", { name: "Tipo de gráfico" }).selectOption(type);
    expect((await chart.boundingBox())!.height).toBe(chartBox!.height);
    expect((await periods.boundingBox())!.y).toBe(periodsBox!.y);
  }
  const controls = chart.locator(".payment-history-toolbar");
  const yearBox = await controls.getByRole("combobox", { name: "Ano do gráfico" }).boundingBox();
  const typeBox = await controls.getByRole("combobox", { name: "Tipo de gráfico" }).boundingBox();
  expect(Math.abs(yearBox!.y - typeBox!.y)).toBeLessThan(2);
  const month = periods.locator(".payment-carousel-month");
  const initial = await month.textContent();
  const previous = periods.getByRole("button", { name: "Competência anterior" });
  if (await previous.isEnabled()) {
    await previous.click();
    await expect(month).not.toHaveText(initial!);
    await periods.getByRole("button", { name: "Próxima competência" }).click();
    await expect(month).toHaveText(initial!);
  }
});

for (const width of [320, 390, 520, 768]) {
  test(`presença mantém filtro, busca e atualização separados (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/demo#settings");
    await page.getByRole("tab", { name: "Integrações e dados", exact: true }).click();
    await page.getByText("Integração ativa", { exact: true }).click();
    await expect(page.getByText("Integração Kodland ativada.", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Turmas", exact: true }).click();
    await page.getByRole("tab", { name: "Presença", exact: true }).click();
    const controls = [page.getByRole("button", { name: "Abrir filtros" }), page.getByRole("button", { name: "Abrir busca" }), page.getByRole("button", { name: "Atualizar correções", exact: true })];
    const boxes = [];
    for (const control of controls) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      boxes.push(box!);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
      expect(overlap).toBe(false);
    }
    await page.screenshot({ path: `/tmp/nexus-presenca-${width}.png`, fullPage: true });
  });
}

test("controles do resumo e configurações preservam o tema escuro", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo#dashboard");
  const settings = page.locator(".shell-header").getByRole("link", { name: "Configurações", exact: true });
  await expect(settings).toHaveClass(/button-ghost/);
  for (const label of ["Semana anterior", "Próxima semana"]) {
    const button = page.getByRole("button", { name: label, exact: true });
    await expect(button).toHaveClass(/button-ghost/);
    const box = await button.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: "/tmp/nexus-resumo-390.png", fullPage: true });
  await page.goto("/demo#settings");
  await page.getByRole("tab", { name: "Integrações e dados", exact: true }).click();
  await page.getByText("Integração ativa", { exact: true }).click();
  await expect(page.getByText("Integração Kodland ativada.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Turmas", exact: true }).click();
  const summary = page.locator(".compact-activities-class .correction-class-heading").first();
  const copy = await summary.locator(".compact-class-copy").boundingBox();
  const menu = await summary.getByRole("button", { name: /Ações da turma/ }).boundingBox();
  expect(menu!.x >= copy!.x + copy!.width || menu!.y >= copy!.y + copy!.height).toBe(true);
  await page.screenshot({ path: "/tmp/nexus-turmas-390.png", fullPage: true });
});
