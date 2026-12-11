import { expect, test } from "@playwright/test";

for (const width of [320, 390, 1440]) {
  test(`porcentagem de atividades por turma permanece estável com busca (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/demo#classes");
    await page.waitForFunction(() => Boolean(localStorage.getItem("nexusclass.demo.v2")));
    const fixture = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("nexusclass.demo.v2")!);
      const snapshot = data.snapshot;
      snapshot.tutorPreferences.kodland_enabled = true;
      const group = snapshot.groups[0];
      const progress = snapshot.taskProgress.find((item: { external_class_id: string }) => item.external_class_id === group.external_id);
      const student = snapshot.students.find((item: { external_id: string }) => item.external_id === progress.external_student_id);
      snapshot.reviews = snapshot.reviews.filter((item: { external_class_id: string }) => item.external_class_id !== group.external_id);
      const roster = snapshot.students.filter((item: { external_class_id: string; status: string }) => item.external_class_id === group.external_id && ["active", "admitted", "admitido"].includes(item.status.toLowerCase()));
      const enrolled = new Set(roster.map((item: { external_id: string }) => item.external_id));
      // Entry rule: lessons before the student's first non-UNKNOWN attendance leave the count.
      // The demo always seeds attendance and progress, so the expectation follows the seed.
      const lessonIndex = new Map<string, number>(snapshot.lessons.map((item: { id: string; course_index?: number }) => [item.id, item.course_index ?? 0]));
      const entry = new Map<string, number>();
      for (const item of snapshot.attendance as { external_class_id: string; external_student_id: string; lesson_id: string; status: string }[]) {
        const index = lessonIndex.get(item.lesson_id) ?? 0;
        if (item.external_class_id !== group.external_id || item.status === "UNKNOWN" || !index) continue;
        entry.set(item.external_student_id, Math.min(entry.get(item.external_student_id) ?? Infinity, index));
      }
      const activities = snapshot.taskProgress.filter((item: { external_class_id: string; external_student_id: string; lesson_id: string }) => item.external_class_id === group.external_id && (!roster.length || enrolled.has(item.external_student_id))
        && (lessonIndex.get(item.lesson_id) ?? 0) >= (entry.get(item.external_student_id) ?? 0));
      const isDone = (item: { state: string }) => ["submitted", "corrected", "delivered"].includes(item.state);
      const count = (items: { state: string }[]) => ({ done: items.filter(isDone).length, pending: items.filter(item => item.state === "missing").length, unknown: items.filter(item => item.state === "unknown").length });
      const total = count(activities);
      const label = `${total.done}/${total.done + total.pending} atividades feitas · ${Math.floor(total.done * 100 / (total.done + total.pending))}%${total.unknown ? ` · ${total.unknown} sem informação` : ""}`;
      const own = count(activities.filter((item: { external_student_id: string }) => item.external_student_id === student.external_id));
      const studentLabel = own.done + own.pending === 0 ? (own.unknown ? "Atividades sem informação" : "Sem atividades liberadas")
        : own.pending ? `${own.done}/${own.done + own.pending} · ${own.pending} ${own.pending === 1 ? "pendente" : "pendentes"}` : `${own.done}/${own.done} · 100%`;
      localStorage.setItem("nexusclass.demo.v2", JSON.stringify(data));
      return { group: group.title, student: student.name, label, studentLabel };
    });
    await page.reload();
    const group = page.locator(".compact-activities-class").filter({ has: page.getByRole("heading", { name: fixture.group, exact: true }) });
    const indicator = group.locator(".compact-class-activity-completion");
    await expect(indicator).toHaveText(fixture.label);
    await group.locator("summary").click();
    const studentCompletion = group.locator(".student-activity-completion").filter({ hasText: fixture.studentLabel }).first();
    await expect(studentCompletion).toBeVisible();
    const box = await studentCompletion.boundingBox();
    const column = await group.locator(".activity-student-heading").first().boundingBox();
    expect(box && column && box.x + box.width <= column.x + column.width + 1).toBe(true);
    await page.getByRole("button", { name: "Abrir busca", exact: true }).click();
    await page.getByLabel("Buscar correção").fill(fixture.student);
    await expect(indicator).toHaveText(fixture.label);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/activity-completion-${width}.png`, fullPage: true });
    await page.reload();
    await expect(indicator).toHaveText(fixture.label);
  });
}
