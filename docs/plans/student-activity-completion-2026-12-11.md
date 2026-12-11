# Percentual de atividades por aluno — 11/12/2026

Objetivo: cada aluno mostra quantas atividades **liberadas** fez e quantas estão
pendentes. Quem entregou tudo o que já foi liberado fica com 100%. Atividades de
aulas futuras, sem avaliação ou sem informação não entram na conta.

Status: F0 e T1–T4 implementados localmente em 11/12/2026, sem commit. T5 pendente.

## Situação atual (varredura de 11/12/2026)

- O ranking (`lib/student-ranking.ts`) só ordena alunos ativos pelos pontos da
  Kodland (`progress_summary`). Não mede atividades. **Fica como está.**
- O indicador "X/Y atividades feitas" existe só por turma
  (`activityCompletionFor` em `components/corrections-page.tsx:326`).
- O corte por aula realizada já funciona: `reviewsForGroup`
  (`app/api/kodland/sync/route.ts:1385`) só consulta aulas com
  `lesson_passed === true`, e a cópia local troca a janela consultada
  (`replaceGroups` em `lib/api.ts:2921`).
- Motivos que hoje impedem os 100%:
  1. `not_graded` conta como não feita (linha 339; o teste confirma 3/6 = 50%).
  2. `unknown` entra no total.
  3. Atividades manuais com `exempt: true` ou `required: false` entram no total.
  4. Não existe cálculo por aluno.
  5. Um aluno que entrou no meio do curso pode receber as tarefas das aulas
     anteriores como `TASK_NOT_SUBMITTED`. Isso ainda não foi confirmado.

## Regras do cálculo

| Situação | Conta como |
|---|---|
| Aula não realizada | fora: o servidor só grava progresso de aulas com `lesson_passed` (o catálogo local não filtra; ver Decisões) |
| `submitted`, `corrected`, `delivered` | feita |
| Item da fila de correção sem progresso correspondente | feita (fallback que já existe) |
| `missing` | pendente |
| `not_graded` | fora (sem avaliação) |
| `unknown` | fora do percentual, mostrada à parte como "sem informação" |
| Aula anterior à entrada do aluno na turma | fora (regra da Fase 0) |
| Manual `exempt: true` ou `required: false` | fora |
| Manual `submitted`/`corrected`/`completed` ou pendente de correção | feita |
| Manual `assigned`/`pending` em ocorrência realizada (`held`) | pendente |
| Manual em ocorrência não realizada | fora |

- `percent = feitas / (feitas + pendentes)`. Sem nenhuma atividade liberada, o
  resultado é `null` e a tela mostra "Sem atividades liberadas", nunca 0%.
- O dever de casa da última aula realizada conta como pendente a partir do
  momento em que a aula fica realizada (decisão: liberada = disponível para
  fazer). Usar a regra de prazo (`homework_days_after_lesson`) fica fora deste
  escopo.
- Deduplicação: aluno + aula (`source_lesson_id || id`) + tarefa, como já é
  hoje. Um estado "feita" nunca é rebaixado por um registro repetido.
- Alunos inativos ou ausentes da lista de matriculados ficam fora. Muda o
  `!student ||` da linha 330, que hoje trata como ativo quem não está na lista.

## Tarefas

- [x] **F0 Validação com dados reais (bloqueia só a regra de entrada no meio do
  curso).** No navegador de produção, com autorização do usuário para ler a
  cópia local (IndexedDB `kodland_task_progress`, `kodland_attendance`,
  `kodland_lessons`), em uma turma com aluno que entrou depois do início:
  - As aulas anteriores à entrada aparecem no progresso dele? Com que estado?
  - O `lesson_id` da presença é o mesmo do progresso/catálogo, ou só a data
    coincide?

  Resultado e decisão:
  - (a) A Kodland omite o aluno nessas aulas: nenhuma regra extra.
  - (b) As aulas aparecem como `missing` e a presença casa por aula ou data:
    excluir aulas com data anterior ao primeiro registro de presença do aluno
    na turma.
  - (c) As aulas aparecem como `missing` e a presença não casa: registrar a
    limitação, mostrar o aviso "pode incluir aulas anteriores à matrícula" e
    abrir uma tarefa separada.

  Registrar o resultado em "Decisões" abaixo.

- [x] **T1 Função pura** `lib/student-activity-completion.ts`:
  `studentActivityCompletion({ taskProgress, reviews, lessons, students,
  attendance, manualActivities, manualStudents, manualOccurrences })` retorna
  `Map<classKey, Map<studentKey, { done, pending, unknown, excluded, percent }>>`
  com as regras acima. A regra de entrada da F0 fica atrás de um parâmetro, para
  ser ligada só se for confirmada. Testes em
  `lib/student-activity-completion.test.ts`:
  - aluno com tudo entregue e `not_graded`/`unknown` → 100%;
  - `missing` → pendente;
  - aula `lesson_passed:false` no catálogo → fora;
  - registro repetido `missing` + `submitted` → feita;
  - item da fila de correção sem progresso → feita;
  - inativo/fora da lista → ignorado;
  - manual `exempt`/`required:false`/ocorrência futura → fora;
  - zero liberadas → `null`;
  - caso da F0 (se for aplicado).

- [x] **T2 Modelo** (`compactActivitiesModel`): `CompactActivityRow` ganha
  `activityCompletion`; o indicador da turma passa a ser a **soma dos alunos**
  (mesma função), substituindo `activityCompletionFor`. Isso mantém turma e
  alunos coerentes. Atualizar as expectativas em `corrections-page.test.tsx`
  (ex.: linha 66 passa de 3/6 = 50% para 3/4 = 75%, com 1 sem informação e 1
  sem avaliação fora). O percentual não muda com busca/filtro (teste da
  linha 71).

- [x] **T3 Interface** (`studentSummary`, `corrections-page.tsx:733`):
  - abaixo de pontos/créditos, mostrar `<small>` "12/12 · 100%" ou
    "9/12 · 3 pendentes";
  - `title` e `aria-label` detalham feitas, pendentes, sem informação e sem
    avaliação;
  - modal do aluno: linha "Atividades" com o mesmo detalhamento;
  - cabeçalho da turma: atualizar o texto do tooltip ("Atividades sem avaliação
    ou sem informação não entram no percentual");
  - sem novo polling ou consulta: usa só os dados já carregados;
  - verificar 320/390/1440 sem overflow na coluna fixa de 200px.

- [x] **T4 Verificação local**: testes afetados, `npm test` (web), typecheck,
  lint, build e E2E da grade de Turmas em 320/390/1440.

  Resultado: 815 testes web (11 novos da função + 1 da grade), tipos, lint,
  build e 3 E2E (`e2e/activity-completion.spec.ts`, 320/390/1440) passaram.

- [ ] **T5 Entrega**:
  - novidade em `lib/release-notes.ts` com atalho para `/classes`;
  - atualizar `.codex/memory/current-state.md`;
  - commit e push;
  - conferir a publicação e comparar, em uma turma real, o percentual e as
    pendências de 2–3 alunos com a grade oficial da Kodland (regra do
    AGENTS.md: testes/demo não encerram a validação).

## Fora do escopo

- Mudar a ordenação do ranking (continua por pontos).
- Prazo do dever de casa (`homework_days_after_lesson`) no percentual.
- Novos endpoints da Kodland ou mudanças na sincronização.

## Riscos

- Cópia local incompleta: o percentual reflete o que foi sincronizado. A
  primeira consulta e a auditoria de 24h percorrem todo o histórico; antes
  disso, uma turma recém-adicionada pode ter poucas aulas. A tela já mostra a
  data da última atualização.
- Endpoint de presença inferido por fallback (`attendanceForGroup`): a regra de
  entrada depende do formato real (F0).
- Mudança visível no indicador da turma (o percentual tende a subir). Explicar
  isso na novidade.

## Decisões

- 11/12/2026: liberada = aula com `lesson_passed`; dever de casa da última aula
  conta como pendente na hora; `not_graded` e `unknown` ficam fora do
  percentual; ranking por pontos não muda.
- 11/12/2026 (implementação): o percentual usa `Math.floor`, então 100% só
  aparece sem nenhuma pendência. O catálogo local (`lesson_passed` em
  `kodland_lessons`) **não** é usado como filtro: ele atualiza a cada 24h e
  esconderia as atividades da aula recém-realizada; a presença no cache de
  progresso já implica aula realizada. Uma turma cuja lista de alunos ainda não
  carregou conta todo o progresso (evita mostrar tudo vazio). A regra de entrada
  no meio do curso existe como `enrollmentFromAttendance` (desligada) até a F0.
  Atividade manual entregue conta como feita mesmo em ocorrência futura.
- 11/12/2026 (F0): o usuário confirmou que as aulas anteriores à entrada aparecem
  como não feitas (cenário b). `enrollmentFromAttendance` passa a ser ligado por
  padrão: a entrada é a menor posição no curso (`course_index`) com presença
  diferente de UNKNOWN; sem posição, usa a data. Aluno sem presença mantém todas
  as aulas. A aba de atividades passou a ler a presença local (antes só a aba
  Presença lia). O código 9 da Kodland (UNKNOWN) não marca entrada, porque o
  significado não foi confirmado: se ele aparecer na primeira aula real de um
  aluno, essa aula sai da conta dele. Verificar em produção.
- E2E: 22 testes já falhavam antes desta mudança (seletores antigos como
  "Compacto"/"Atualizar correções", `demo-manual`, `kodland-browser-cache`,
  notificações). Com a mudança, só `activity-completion` precisou de ajuste;
  `activity-corrections` estoura o tempo na suíte completa e passa isolado.
