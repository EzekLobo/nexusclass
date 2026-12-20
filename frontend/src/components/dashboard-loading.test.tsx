import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDemoSnapshot } from "@/lib/demo-snapshot";
import { DashboardSkeleton, WeekSchedule } from "./dashboard-page";

describe("carregamento do Resumo", () => {
  it("mostra o esqueleto da grade com os sete dias antes dos dados chegarem", () => {
    const markup = renderToStaticMarkup(<DashboardSkeleton />);
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("Carregando a grade de horários");
    expect(markup.match(/class="week-day"/g)).toHaveLength(7);
    expect(markup).toContain("Sincronizando seu resumo financeiro");
  });
  it("mantém a grade salva visível durante a atualização em segundo plano", () => {
    const seed = createDemoSnapshot();
    const markup = renderToStaticMarkup(<WeekSchedule groups={[seed.groups[0]]} lessons={seed.lessons.slice(0, 1)} students={[]} extraLessons={[]} availability={[]} onRefresh={() => undefined} refreshing refreshNotice="" scheduleLastUpdatedAt={null} onUpdateExtraStatus={async () => seed.extras[0]} onMaterialsLoaded={() => undefined} customHolidays={[]} demoMode />);
    expect(markup).toContain('aria-label="Grade de horários semanal"');
    expect(markup).toContain("Atualizando em segundo plano");
  });
});
