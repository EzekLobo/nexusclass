## Busca global Ctrl+K — 20/12/2026

- `components/global-search.tsx` fica no `Shell` (área autenticada, não na demo). Índice montado
  em `lib/global-search.ts` a partir de turmas/alunos Kodland ativos e turmas/alunos próprios,
  lido a cada abertura (a camada de api deduplica). O nome escolhido vai para Turmas por
  `sessionStorage` + evento `nexusclass:search-focus` (nunca na URL) e preenche a busca de
  `CorrectionsContent`. Testes: `lib/global-search.test.ts` e `e2e/global-search.spec.ts`.

## Pagamentos sem espera — 20/12/2026

- `PaymentsContent.load` (`components/payments-page.tsx`) aplica a lista salva e tira o loading
  antes de `syncPaymentsOnEntry`; a sync da entrada roda por trás (`entrySyncing`) e relê a lista
  só se algo mudou. O texto "Atualizando pagamentos…" cobre apenas a leitura do Firestore.

## Grade do Resumo sem espera — 20/12/2026

- `DashboardPageContent` (`components/dashboard-page.tsx`) carrega a grade e o financeiro em
  separado: `load()` monta a grade e dispara `loadFinance()` sem `await`, porque
  `readFinancial` pode esperar `syncPaymentsOnEntry` (login e sync de pagamentos na Kodland).
  `loadFinance` descarta respostas antigas (`financeGeneration`).
- Stale-while-revalidate: `scheduleSnapshots` guarda a última grade da visita por conta; o CSS
  não esconde mais `.week-grid` durante `aria-busy`. `DashboardSkeleton` mostra o layout final.
- Risco aberto: o snapshot fica só em memória; recarregar ainda lê do Firestore.

## Atividades limitadas à última aula dada — 13/12/2026

- A contagem individual, o total da turma e as entregas exportadas no ranking só aceitam
  progresso ou correções vinculados a uma aula cujo horário já começou. Quando a turma possui
  cronograma sincronizado, IDs de aula desconhecidos ficam fora da conta por não comprovarem que
  a aula foi dada; turmas legadas sem nenhuma data mantêm o fallback anterior.
- O bloqueio também fica dentro do cálculo compartilhado e cobre dever de casa. Em turmas próprias,
  até uma atividade concluída antecipadamente permanece fora da conta enquanto sua aula for futura;
  ocorrências legadas sem horário usam o início do dia. Regressões cobrem todos esses casos.

## Alunos expulsos fora das atividades — 13/12/2026

- `compactActivitiesModel` não recria mais uma linha a partir de `reviews` quando o aluno ainda
  existe no cadastro da turma com status inativo, inclusive `expelled`. O mesmo filtro já protegia
  ranking, progresso, contadores e notificações; agora a lista de atividades segue a mesma regra.
- O contador de pendências também considera somente alunos ativos. Regressão reproduz Henry como
  expulso com review/progresso antigos. Validação: 867 testes, typecheck, lint e build aprovados.

## Atividades liberadas por aluno — 13/12/2026

- Integração do commit `6e6492b` da branch `feat/firestore-as-backup` sobre a `master` atual.
  `lib/student-activity-completion.ts` calcula feitas e pendentes por aluno ativo; tarefas sem
  avaliação, dispensadas, futuras ou anteriores à entrada do aluno ficam fora do percentual.
  A grade mostra o resultado por aluno e mantém a exportação de ranking e entregas por módulo.
- Testes unitários e E2E específicos ficam em `student-activity-completion.test.ts`,
  `corrections-page.test.tsx` e `e2e/activity-completion.spec.ts`. Validação final: 866 testes
  unitários, typecheck, lint, build e 3 E2E (320/390/1440 px). Commit `bcf72a0` publicado pela
  Vercel com sucesso em 13/12/2026; produção respondeu HTTP 200 e serviu a nota `2026121101` e o
  indicador individual. Comparação com dados reais da conta Kodland ainda requer sessão autenticada.

## Configurações em 4 grupos — 03/12/2026 (branch feat/settings-reorg, base feat/classes-sync-ux)

- `components/settings-page.tsx`: abas Conta, Aulas e agenda (padrões + disponibilidade),
  Comunicação (modelos de mensagem + alertas) e Integrações e dados (Kodland com toggle que salva
  na hora + sincronização, Slack embutido, backup, CSV). Cada cartão tem rodapé próprio de salvar.
- Links antigos (`#data`, `#notifications`, `?section=message`, `/settings/slack`) passam por
  `resolveSettingsSection` e rolam até o cartão (`settings-card-*`). `/settings/slack` só redireciona.
- `DataContent` não tem mais título de página; recebe `kodlandControl`, `afterSync`, `kodlandEnabled`.
- E2E de correções/presença (`activity-whatsapp`, `pending-activities`, `ui-quality` presença,
  `student-notifications` prévia) falham depois do trecho de configurações, em seletores antigos de
  Turmas/correções (ex.: `/demo#corrections` cai em Turmas). Não verificado na base.

## Tela de Turmas: atualização e ranking — 03/12/2026 (branch feat/classes-sync-ux)

- Atualização manual e "Tentar novamente" recarregam em segundo plano (`load(true, …)`), sem
  desmontar a grade. Linha `sync-progress-line` mostra a etapa real (manual ou automática) e,
  parada, "Atualizado há X" pelo carimbo mais antigo entre as turmas (`lib/view-freshness.ts`).
- Menu de cada turma: "Exportar ranking" gera PNG em canvas (`lib/ranking-image.ts`,
  `components/ranking-export.tsx`), copiar/baixar/compartilhar. Modelo compacto expõe `ranking`.
- Estratégia de requisições Kodland (`lib/kodland-request-policy.ts`): presença só após aula desde a
  última consulta (+ revisão de 24 h); atividades 10 min em turma com aula nos últimos 7 dias, 12 h
  nas demais; até 3 turmas por rodada; requisição em andamento compartilhada; manual pula turmas
  < 2 min; foco limitado a 1/min; backoff 1→30 min (`lib/kodland-backoff.ts`). Medição:
  `window.__nexusclassKodlandRequests` (`lib/kodland-request-meter.ts`).
- Próximo pedido: modal próprio de correção (sem iframe) atualizando só a tarefa corrigida.
- Ranking: troféu ao lado dos indicadores da turma. Sync grava `module_progress`
  (`5:120/200;6:40/200`, de `progress_info[].module_number`) em `kodland_students`;
  `compactActivitiesModel` leva `modules` e `deliveries` (geral `all` e por `Mx`, sem estados
  unknown) em cada entrada. Exportação escolhe módulo e mostra "80% · 8/10". Alunos antigos
  só ganham módulos após a próxima sincronização de ranking.
- Pendente da proposta: botão único de atualizar, leitura compartilhada com `ClassesContent`,
  esqueleto de carregamento, estado por turma. Validado só no modo visitante (sem login real).

## Firestore só para dados próprios e backup — 02/12/2026

- Decisão do usuário: o banco não espelha mais dados voláteis da Kodland. Removidos o modo
  Firebase de `kodlandApi.sync`/`syncScope`, a política admin Navegador/Firebase
  (`/api/kodland/policy`, `kodland-storage-policy.ts`, aba Sincronização do admin) e os
  marcadores `sync_status`. `rows()` lê coleções `kodland_*` (inclusive folha) sempre da cópia
  IndexedDB; estado do coordenador em `localStorage` (`createLocalSyncStateStore`).
  Importar backup recria a cópia local. Doc: `docs/KODLAND_BROWSER_CACHE.md`.
- Shell/AuthGuard vivem em `app/(app)/layout.tsx`; páginas usam `useAuthUser()`. `api.ts` tem
  cache de 30 s com dedup para leituras próprias, invalidado por escritas do módulo e eventos
  `storage`. Rota `/api/kodland/sync` reaproveita token Kodland por credencial
  (`kodland-session-cache.ts`) e verifica o token Firebase pelo Admin SDK quando configurado.
- Pendente: catálogo compartilhado no Firestore (`kodland_catalog/{courseId}` + lista por tutor),
  backup periódico automático, validação em produção.

## Aprovação com envio Kodland — workspace local em 17/11/2026

- A flag server-only `KODLAND_CORRECTION_WRITE_ENABLED` habilita aprovação explícita
  com envio no rascunho oficial. Desligada, a interface oferece copiar e abrir.
- Contrato observado em bundles Learn e descrito em `docs/kodland-endpoints.md`.
  Firestore vincula o destino ao rascunho privado e reserva por progresso. A
  releitura confirma nota e feedback; resultados parciais/incertos ficam no
  painel de revisão sem repetir PUT. A reserva persiste após despacho possível.
- Verificação de escrita exclusivamente com fixtures locais. Publicação autenticada
  e implantação pendentes.

## Correção Kodland automática — implementação local em 17/11/2026

- O modal usa o cofre browser e a rota autenticada
  `/api/assistant/corrections/kodland` para consultar entregas CHAT pendentes,
  validar autoria da conversa e usar a escala oficial. O tutor aprova para copiar.
- O contrato está em `docs/kodland-endpoints.md`. Imagens vão ao Gemini como
  `inlineData` apenas de hosts exatos comprovados. A lista de hosts começa
  vazia. Validação autenticada da entrega de referência e do host segue pendente.
- Verificação local com typecheck, lint e testes de coleta, escala de 50 e
  envio multimodal com duas imagens sintéticas.

## Correção assistida — R20 implementado localmente em 17/11/2026

- R20.1–R20.5 estão implementados localmente: contexto e rubrica por atividade,
  Gemini server-only, revisão humana individual, aprovação transacional para
  atividades próprias, lote de até cinco e fallback Kodland copiar/abrir.
- O armazenamento privado usa UID, hash/nonce de reserva, tombstone de
  descarte, expiração finita de 30 dias e reset em duas fases. O bloqueio fica
  ativo durante toda a limpeza; exclusão administrativa mantém o UID bloqueado.
- Validação final: 822 testes web passaram, 4 foram ignorados, 7 E2E de
  assistente/correção passaram em 320/390/1440 px, typecheck, lint e build
  passaram. `git diff --check` e inspeção de segredo também passaram.
- Teste live final do Gemini passou nos quatro fixtures: correta 10/10,
  parcial 3/10, entrega ausente sem nota e injection 3/10. Houve uma resposta
  503 transitória antes da repetição verde; não há dados reais nos fixtures.
- Kodland continua sem escrita automática: a API externa e confirmação de
  leitura/publicação não foram comprovadas. Deploy e smoke autenticado Firebase
  ainda são gates operacionais.

## Plano do assistente Gemini e consulta Slack — 17/11/2026

- Implementação R19 na branch `feat/gemini-slack-assistant`: rotas assistant/ask
  e integrations/slack, assistente em Atividades e configuração `/settings/slack`.
  Operação em `docs/ASSISTANT_BACKEND.md` e `docs/SLACK_CONNECTOR.md`.
- Gemini REST server-only, ativação explícita e modelo obrigatório; quotas
  transacionais padrão 2/min/UID, 10/dia/UID e 50/dia global. Sem histórico de
  prompts/respostas. Slack OAuth de usuário, AES-GCM, state único com cookie,
  seleção até5 canais, histórico e threads, desconexão/revogação.
- Confirmado: política Kodland browser impede uso de snapshots Firestore
  obsoletos pelo assistente. Fonte local não disponível gera limitação, não
  leitura do IndexedDB pelo servidor. Pergunta livre pode conter nomes.
- Validação local inclui suíte web, tipos, lint, build e inspeção do bundle;
  782 testes em114 arquivos e E2E320/390/1440 aprovados. Ajuste visual do botão
  Perguntar e proteção pré-fetch na troca de UID Slack têm regressões.
  credenciais novas, OAuth/modelo reais, TTL e deploy permanecem pendentes.
  `npm ci --ignore-scripts` apontou vulnerabilidades preexistentes inclusive
  Next/shell-quote críticas; não alterada a stack nesta entrega.

- Criado `docs/plans/gemini-slack-assistant-implementation.md` v1.0 e incluído
  o épico R19 em `PLAN.md`. O escopo é perguntas sobre atividades com contexto
  allowlisted e consulta Slack somente leitura, via rotas server-side do
  Next/Vercel.
- `.gitignore` foi reforçado para bloquear envs locais de backend/frontend,
  arquivos `.secret` e JSONs de service account. A chave Gemini recebida não
  foi persistida; como foi exposta, precisa ser revogada/substituída antes do
  uso real.
- Estado inicial (antes da execução): planejamento. A execução acima resolve
  OAuth por UID, escopos, ausência de histórico e UI. Modelo/credenciais e
  ativação operacional ainda dependem de configuração externa.

## Preenchimento de credenciais no login — 11/11/2026

- Usuário relatou preenchimento automático de acesso com conta Kodland. AuthForm e integrações já tinham IDs/nomes distintos e hints de gerenciadores, mas credenciais gravadas no mesmo domínio ainda podem ser sugeridas pelo navegador. Cofre Kodland atual é IndexedDB cifrado por UID, sem PasswordCredential nem fallback do gerenciador.
- AuthForm inicia ambos os inputs readonly e libera cada campo no foco, por clique ou teclado. Após esclarecimento do usuário, formulário permite autocomplete on, username/current-password na seção nexusclass e remove bloqueios de extensões apenas do login, permitindo oferta de salvamento pelo navegador. Campos permanecem readonly até foco. Não comparar login com usuário Kodland: nomes iguais podem ser legítimos. Novidade2026111101. Confirmado703 testes unitários, tipos/lint/build e4 E2E de acesso (clique, Tab, reload, obrigatórios e dados digitados). Verificar publicação e preenchimento inicial no Chrome de produção. Sugestões históricas do gerenciador são controladas pelo navegador.

## Atividades feitas e pontuação após correção — 10/11/2026

- Validação real via Chrome extension conseguiu acessar NexusClass e bo.kodland.org. Indicadores apareceram nas3 turmas. Após Atualizar correções, pontos ainda divergiam: persistKodlandBrowserSnapshot ignorava snapshot.ranking em mode corrections, embora Firestore já aplicasse. Adicionado patch validado por ID/turma e escopo, preservando créditos/preferências e turmas não consultadas; regressões cobrem storage browser e patches inválidos. Correção986554e publicada com Vercel success. Conferência autenticada após atualização confirmou pontos dos4 alunos ativos iguais à soma dos pontos visíveis na grade oficial, com reordenação do ranking.703 testes/tipos/lint/build passaram. Renovar inventário CUA pela família do navegador/URL: IDs de browser/abas mudam entre execuções.

- Indicador de atividades feitas por turma independe de busca/filtro/módulos. Entregues/corrigidas/legado delivered contam feitas; total por aluno/tarefa deduplicado, com alias de aula. Ausência/todos desconhecidos não viram0%; unknown torna percentual parcial, indicado em texto/tooltip. Estados explícitos de progresso prevalecem sobre review duplicado.
- Integrados10 commits até3ad700c: retorno da correção usa evento activity-correction-open e força somente a turma correspondente, ignorando cooldown5min. Navegação comum/cache de sessão, priorização da turma aberta e janela incremental preservados, sem polling da página. ProgressActivity também emite evento de correção (antes só reviews faziam isso). Fila por turma/versionada preserva múltiplas abas e reabertura durante consulta. Rota corrections consulta pontuação oficial após progresso e deixa de descartar falha com catch vazio; falha mantém snapshot anterior e informa erro.
- Novidade2026111001. Confirmado701 testes unitários, tipos/lint/build e5 E2E em320/390/1440, incluindo retorno da correção,100→150 pontos com atividade corrigida e preservação de créditos. Publicações a36d511/986554e verificadas; comparação autenticada de pontuação concluída na turma conferida.

## Ajustes de interação do quadro, pagamentos e cursos — 09/11/2026

- Pagamentos troca modal de status por HeaderDropdown junto à etiqueta. Mantém gravação/erro/busy e proteção de competências recebidas. HeaderDropdown aceita âncora HTMLElement; Escape retorna foco à etiqueta. Abertura/opções não acionam extrato nem arraste do carrossel.
- Quadro reúne Listas/Filtros/Arquivo e Busca na mesma barra; + mostra quadrado28px com área44px. Arraste usa setDragImage do cartão inteiro, origem atenuada, coluna/posição destacadas e entrada180ms respeitando reduzir movimento. Soltar acima/abaixo usa posição intermediária; setas removidas e seletor de lista preservado como alternativa.
- Novidade2026110904. Critérios confirmados em7 E2E locais:3 larguras sem overflow, status sem modal, movimentação entre listas e ordenação antes/depois persistida após reload. Cursos separa seções Com turmas vinculadas/Sem turmas vinculadas e mostra nomes em chips no cartão fechado (CSS module próprio, novidade2026110905). Cursos próprios e materiais preservados. Confirmado:689 unitários, tipos/lint/build,10 E2E novos/cursos e demais regressões do quadro/carrossel; exclusão de listas passou na repetição. Conferir publicação e repetir navegador de produção; vínculos da conta real exigem sessão autenticada.

## Revisão de lógica — 09/11/2026

- Relatório de5 falhas confirmadas em docs/plans/logic-audit-2026-11-09.md. Novidade2026110902. Não altera cálculos financeiros nem estados de créditos.
- Fonte de notificações remove cache manual que falhou, permite retry e assina também cobertura na reconciliação: recuperação com lista vazia resolve casos antigos somente com cobertura válida. Provider drena fila após troca de fonte, descarta reconciliação antiga antes de preencher cache e não agenda após desmontagem.
- StatementRequests controla intenção de abertura/fechamento/seleção: atualização automática não invalida abertura pendente; respostas de mutações não reabrem extrato fechado. Abrir outra competência e falhar restaura intenção da anterior. Falha de releitura após gravação não rejeita a ação concluída: fecha somente o extrato obsoleto atual e permite nova consulta sem sugerir repetição da gravação.
- kodlandReadPreference usado em Turmas/Atividades/Cursos/Resumo/fontes de alertas: preferência explícita false vence cache ativo; serviço indisponível por3s pode usar cache próprio;401/403/unauthenticated/permission-denied não permitem fallback. AccountReadOwnerError padroniza troca de conta com code unauthenticated.
- Verificação:687 testes unitários, lint/tipos/build e29 E2E (12 diagnósticos e17 regressões) passaram, incluindo3 larguras de notificações. Conferir publicação após push. Conta real Kodland não autenticada nesta sessão.

## Alvo: otimização profissional dos fluxos — 09/11/2026

- Auditoria e9 melhorias em docs/plans/application-optimization-2026-11-09.md. Catálogo Kodland usa metadado persistido por conta24h, singleflight e atualização manual forçada; falha não troca cache por vazio. Novidade2026110901.
- SettingsContent só busca disponibilidade/turmas/ocorrências ao abrir Disponibilidade. availability-meetings projeta horários recorrentes localmente, preservando cancelamentos e registros existentes, sem ensureOccurrences nem gravações ao navegar. Retry da seção não recarrega preferências/rascunhos.
- read-deadline limita snapshots de leitura a15s; Classes/Lessons usam geração para descartar respostas antigas. Payments mantém conteúdo após primeira carga, limita lista/extrato a15s e aplica somente último pedido de extrato; fechar invalida resposta pendente. Prazos não simulam cancelamento de gravação.
- AccountReadCache compartilha consultas lentas mesmo após TTL nominal; validade começa após resolução e leitura pendente expira20s com retry. Guardas de conta/invalidação preservadas. Notificações filtram domínios irrelevantes, coalescem pendências sem falso evento history, preservam force e revisão de metadados alterados em voo.
- dashboardApi reaproveita classes/ocorrências/tarifas já carregadas, lê cursos uma vez e reúne ocorrências alteradas em lotes, preservando planManualOccurrences e confirmações.
- payment-history-chart memoiza agregação por pagamentos/ano; formatadores Intl reutilizados. groupsForTeacher interrompe página repetida e limita100 páginas, falhando em vez de publicar histórico parcial. Testes de interface atualizados para a tela unificada Alunos e disponibilidade sob demanda.
- Validação:674 testes unitários, lint/tipos/build,10 E2E de diagnóstico e cenários de cursos/configurações/notificações/cache/gráficos/navegação passaram. Toque nativo390px teve falha intermitente em execução agregada e passou nos7 cenários isolados; manter monitoramento. Commit8b9e92c enviado para master após reconexão; publicação2026110901 conferida na demo390/1440. Push usa git -c credential.helper='!gh auth git-credential' push origin HEAD:master. Nenhuma porcentagem de ganho real é estimada sem tráfego autenticado.

## Cache e atualização seletiva — 08/11/2026

- Retirado o bloco de previsão de Competências mensais; previsão continua em Pagamentos. Novidade2026110806.
- automatic-refresh-cache controla sucesso por UID/domínio/turma: agenda/turmas24h, entrada presença6h, atividades5min. Jobs pós-aula ignoram cooldown de entrada. Atividades consultam últimas4 aulas realizadas + pendentes + aulas desconhecidas; primeira consulta/manual ou auditoria24h percorre histórico. API recebe activity_windows e devolve review_lesson_ids autoritativos, preservando aulas não consultadas. Não existe delta global comprovado da Kodland.
- Persistência scoped compara conteúdo antes de gravar; pagamento igual não regrava competência nem relê todo histórico. Controle de sincronização ainda é persistido. Entrada financeira compartilhada5min. Payroll/preferências têm cache5min por conta; IndexedDB cache30s deduplica leituras, clona só coleção solicitada e invalida em gravações/entre abas. Guardas evitam reaproveitar resposta após troca de conta.
- Eventos carregam domínios; contatos/financeiro não recarregam atividades. Dashboard remove listener legado duplicado; notificações preservam configuração/histórico em mudanças da Kodland e invalidam corretamente ações locais/preferências. Linhas iguais preservam identidade. Sem migração nem exclusão de dados remotos.
- Verificação:667 testes unitários, lint/tipos,6 E2E diagnósticos,7 E2E cache/notificações e3 de alunos passaram. Build e7 E2E de carrossel/grade também passaram; publicação deve ser confirmada após push. Valores financeiros reais continuam exigindo sessão Kodland autenticada.

## Previsão oficial para próximo pagamento — 08/11/2026

- auto-sync-payroll.entryPayrollPayments inclui competência do mês atual (pagamento no mês seguinte), mesmo sem cronograma/competência local. Mantém até2 períodos, janela60s/backoff/lease e proteção RECEIVED. Virada dezembro→janeiro coberta.
- next-month-payroll.ts extrai somente folha completa BRL do mês de trabalho atual: earned_cents + projected_cents, sem somar bônus/correções novamente ou duplicar revisões. Folha ausente/inválida retorna null; zero confirmado permanece0. Não altera saldos comparison/official nem comprovantes recebidos.
- calculateDashboard expõe next_month_forecast; paymentsApi.list reaproveita a mesma leitura. NextMonthPayrollCard mostra valor em Pagamentos e resumo compacto em Competências mensais, respeitando ocultação financeira. Também funciona com folha oficial sem aulas locais; indisponível mostra Ainda não informado. Demo não fabrica previsão oficial. Novidade2026110805.
- Verificado:652 testes web, lint/tipos/build e9 E2E (origem oficial, soma75, modo comparação sem aulas, ausência/remoção de folha, mobile, carrossel). Confirmar publicação após push; valor real Kodland requer sessão autenticada.

## Revisão das boas-vindas em modal — 08/11/2026

- WelcomeContact agora sempre abre modal, inclusive com telefone conhecido. Ao abrir, preenche número do responsável e mensagem do modelo atual; ambos editáveis. Somente Abrir conversa no WhatsApp usa o rascunho revisado. Mensagem vazia/telefone inválido não gera link; Cancelar/Escape não abrem chat. Reabrir reinicia rascunho sem alterar modelo salvo.
- Novidade2026110804 e ajuda de mensagens atualizada. Verificado:646 testes web, lint/tipos/build e6 E2E320/390/1440, cobrindo revisão antes do popup, edição efetiva no link, telefone preenchido/ausente, mensagem vazia e cancelamento. Conferir publicação após push.

## Boas-vindas no WhatsApp e mensagens reunidas — 08/11/2026

- Removidos SaveStudentContact/student-contact-card e exportação vCard. WelcomeContact usa somente phone do responsável, nunca student_phone: abre wa.me com boas-vindas; contato ausente abre modal para informar o número antes do chat. Nenhum envio, salvamento no WhatsApp ou inclusão em grupo é automático.
- Configurações → Mensagens reúne ausência, atividades pendentes e boas-vindas no MessageSettings. Ausência mantém tutorPreferences; atividades/boas-vindas ficam no notification_settings existente. welcome_message_template opcional recebe padrão ao validar registros legados; variáveis {responsavel}, {aluno}, {turma}, limite5000. Rascunhos preservados ao trocar de seção; valida antes de salvar e não anuncia sucesso parcial.
- ActivityMessageEditor reutilizado com label/padrão/variáveis configuráveis. Notificações mantém somente regras; rótulos de telefone no caso referem-se ao responsável. Link /settings?section=message abre seção correta. Novidade2026110803.
- Verificado:646 testes web, lint/tipos/build e13 E2E320/390/1440: persistência dos3modelos, destino WhatsApp/mensagem, nenhum download, telefone ausente/inválido, perfis, regras e casos. Conferir publicação após push; teste de chat intercepta wa.me, sem enviar mensagem real.

## Carregamento infinito de atividades — 08/11/2026

- Removido bloqueio da grade por autoSync.phase global: contatos/agenda não podem ocultar atividades/presença. Leituras de eventos source usam refreshingData e aviso discreto de última consulta, mantendo grade montada; loading fica restrito à leitura inicial/explícita.
- CorrectionsContent limita browserState/preferências a8s e snapshot paralelo a15s. Erros encerram loading e oferecem Tentar novamente. Resultados tardios não aplicam setters fora do await; gerações descartam leituras substituídas.
- Preflight do scheduler (preferências, credenciais, alunos e turmas) limitado a15s. Atualização manual usa watchKodlandSync/assertActive, sem liberar trava de uma gravação ainda pendente ou anunciar sucesso após timeout. Novidade2026110802.
- Regressões: preferência que nunca responde termina em erro e recupera no foco; navegador testa timeout inicial, lista disponível durante atualização pendente e recuperação, mais perfis320/390/1440. Verificado:645 testes web,6 E2E locais, lint/tipos/build. Fixture de timeout roda serial no projeto diagnostic-ui, após as demais páginas. Conferir publicação após push; dados reais requerem sessão autenticada.

## Perfis necessários e pagamentos na entrada — 08/11/2026

- `auto-sync-profiles.ts` seleciona alunos ativos incompletos/saldo antigo, deduplica IDs e consulta lotes de20. Orçamento por UID em localStorage:6h após tentativa,30min após falha; créditos24h. `profile_student_ids` limita detalhes/carteira no modo profiles; merge preserva outros alunos e contatos locais. Falha de perfil não impede consultar tarefas/presença.
- Atalho ContactRound na linha compacta e perfil exporta vCard; número ausente abre cadastro existente. Campos de contato recebem atualizações sem sobrescrever edição em andamento. Dados de tentativas não armazenam telefone.
- Resumo/Pagamentos chamam `syncPaymentsOnEntry(refreshOnEntry:true)` antes de exibir financeiro: até2 competências abertas recentes, janela compartilhada60s e backoff/lease existentes. Received preservado; demo não resolve Firebase. Leituras iniciais aguardam sync e releem quando atualizado; coalescência de eventos evita consultas concorrentes na página financeira. Conta remonta conteúdo por UID.
- Grade/atividades/presença mostram carregamento durante consulta automática; falhas conservam dados e indicação honesta. Preferências financeiras têm prazo8s. Novidade2026110801.
- Verificado:644 testes web, lint/tipos/build;11 E2E locais (carregamento financeiro, download vCard, perfis320/390/1440 e carrossel/grade). Primeiro lote E2E pegou Fast Refresh e teste antigo activity-whatsapp que exige seletor removido na unificação; repetição estável dos fluxos atuais passou. Publicação e dados reais dependem de validação após push.

# Estado atual

## Atualização de presença — 09/11/2026

- Entrada/retomada de Presença ignora cooldown de6h da consulta corrections/attendance. Continua sem polling de página; cache de agenda/atividades e jobs pós-aula preservados. Regressão cobre cache quente, foco e ausência de consultas por intervalo.
- Atualizar manual usa followupScope da aba e preserva watchKodlandSync/assertActive; falha de profiles permite consultar presença, com aviso específico. Automático já isolava falha de perfis no commit90513a1, preservado na integração.
- Filtro inicial ALL, mantendo preferências salvas. Vazio distingue ausência de dados e filtro sem resultados. A pedido do usuário, removido o botão Mostrar toda a presença; busca e filtros existentes controlam a visualização.
- Novidade2026110903. Confirmado:689 testes web após integrar origin/master, incluindo regressões de perfis e cache; tipos/lint e4 E2E de presença passaram em320/390/1440. Conferir build/publicação. Presença da conta real continua pendente de sessão autenticada.
## Catálogo completo e criação de tarefa por caixa — 06/11/2026

- Menu /lessons passa a Cursos. A lista anterior só derivava cursos de turmas ativas. Novo mode courses em /api/kodland/sync consulta teachers/{teacherId}/get_teachers_courses e todas as páginas de lessons/get_lessons_list por curso; ID oficial é a identidade, nunca nome Roblox. Cursos sem turma ficam visíveis com outline e contador de aulas.
- kodland-course-catalog-api usa cache auxiliar IndexedDB por UID (coleção kodland_course_catalog), sem ativar armazenamento browser, fabricar turmas ou inserir aulas na agenda/financeiro. Atualiza ao entrar e por ação, sem intervalos; falhas mantêm cache. Materiais carregam sob demanda, com nova checagem de curso atribuído ao professor e aula pertencente ao catálogo. IDs/note_keys próprios evitam misturar variantes; detalhes carregados sobrevivem à atualização de metadados.
- Meu quadro remove Nova tarefa geral e adiciona + acessível de44px por caixa. O rascunho usa a lista clicada, incluindo role done e posicionamento. Sem caixas ativas, não exibe botões de criação; arquivo não ganha +.
- Novidade2026110611. Testes reproduzem IDs2198/2197/1721/1192/1184 sem turmas ativas,40 aulas paginadas, autorização de materiais, isolamento UID/cache e preservação de variantes. Conferir testes/tipos/lint/build, E2E e publicação; catálogo da conta real requer sessão autenticada.

## Navegação pelos cartões de atividades — 06/11/2026

- Cartões de progresso agora são links acessíveis em todos os estados, abrindo tarefa/aluno em nova aba. `kodland-task-link.ts` compartilha correctionUrlFor entre rota e cliente. Sync salva task_url (HTTP/S validado); registros legados usam IDs imediatamente, sem exigir reimportação.
- Atividades manuais corrigidas/não entregues também abrem o detalhe existente. Demo usa onTask para preview local, sem acessar plataforma externa com IDs fictícios. Novidade2026110610. Confirmado: 629 testes, tipos/lint/build e 3 E2E de clique em 320/390/1440. Conferir publicação e E2E na demo publicada.

## Fluidez da rolagem de atividades — 06/11/2026

- Somente Completo omite código da aula dentro dos cartões: fica no cabeçalho agrupado. Ícone de casa permanece junto ao título. Pendências mantém código em cada cartão; lista/demais modos não alterados.

- `activity-wheel-scroll.ts` acumula roda vertical em um único requestAnimationFrame, suavização exponencial curta e cancelamento por toque/ponteiro/teclado. Gestos horizontais/Shift nativos; reduzir movimento aplica deslocamento imediato. Não usa smooth reiniciado por evento.
- Módulo anterior é antecipado em 75% da largura visível (mínimo120px), sem cooldown350ms. Trava somente durante prepend; alvo da animação e posição recebem a mesma compensação de largura. Agrupamento de módulos memoizado por modelo.
- E2E activity-modules verifica múltiplos quadros intermediários, soma de eventos, monotonicidade, gesto horizontal nativo e movimento reduzido; mantém navegação de módulos e preservação de posição. Novidade2026110609. Confirmado: 39 testes afetados, tipos/lint/build e 5 E2E locais. Conferir publicação e repetir E2E na demo de produção antes de encerrar.

## TASK_NOT_GRADED distinguido de informação ausente — 06/11/2026

- O código conhecido TASK_NOT_GRADED era intencionalmente tratado como unknown por falta de evidência de entrega. Agora persiste como not_graded, com tradução “Atividade sem avaliação”, símbolo neutro e validação no cache/Firebase. Continua sem inferir entrega, correção ou falta; notificações conservam obrigação desconhecida, sem cobrança por esse estado.
- Fonte semântica: HAR documentado em docs/kodland-endpoints.md, rótulo oficial Not graded assignment. Códigos novos/desconhecidos continuam unknown até comprovação. Registros antigos unknown precisam de nova sincronização de progresso, pois o código de origem não estava persistido.

## Contato responsável, ordem de tarefas e rolagem — 06/11/2026

- Perfil oficial (`student-detail-DEOzZA1u.js`) usa parent_phone para responsável e student_phone separado. Parser mapeia parent_phone (inclusive main_info) e parent.phone para o campo persistido phone; não confunde o telefone do aluno. Sync essencial não apaga contato anterior quando a fonte o omite. Entrada em Presença consulta profiles antes das faltas, sem polling. Modal já aberto recebe o contato atualizado quando a resposta chega, preservando edições manuais.
- CompactActivityColumn.taskOrder vem da posição em classroom_tasks (ou task_number de reviews). Módulos recentes primeiro, aulas crescentes, tarefas em ordem de catálogo e homework por último em cada aula. Progresso deixa de ordenar tarefas alfabeticamente.
- Grade de atividades usa scroll-behavior:auto e scrollTo instant nos eventos de roda, evitando reiniciar animação smooth a cada evento. Preservação de posição ao carregar módulos anteriores mantida. Testes cobrem ordem, pai/aluno, persistência de contato e deslocamento imediato da roda.
- Confirmado: 624 testes web, tipos/lint/build e 9 E2E de grade/contatos/presença; teste de roda verifica deslocamento imediato. Conferir publicação do commit. Validação do telefone real continua dependendo da sessão autenticada.

## Atalho de mensagem na presença — 06/11/2026

- AttendanceClassGrid recebe contactButton e exibe WhatsApp ao lado de cada nome, como em atividades. Usa o identificador externo do aluno, inclusive quando o perfil ainda não foi carregado. Reaproveita compositor com destinatário aluno/responsável; botão acessível de 44px e nome truncado dentro da coluna fixa.
- E2E unified-classes verifica atalho visível, limites da coluna, tamanho e abertura do compositor em 320/390/1440. Novidade 2026110607.

## Erro 503 ao consultar créditos — 06/11/2026

- Referência 08bbd44f-ef86-4888-8525-833e7f556f80 localizada nos logs Vercel: autenticações Firebase/Kodland e turmas passaram; falha kodland_unavailable na etapa students, após 1393 ms.
- Bug confirmado: saldo consultava /api/v2/balance/ (404). Bundle oficial wallet-lG0PJq85.js usa cliente cB/Hw com VITE_BACKOFFICE_API, configurado como /api/v1/. Sem autenticação, v1 retorna 401 e v2 404. Rota agora usa v1 apenas para balance; testes exigem URL completa e simulam 404 na v2.
- CLI Vercel autenticada como ezeklobo; escopo ezeklobos-projects; projeto prj_qrYTeemGtqii6IizmTmVr5ufOXww. Logs via `vercel.cmd --scope ezeklobos-projects logs --project nexusclass --environment production --since 30m --query <referencia> --json`; não iniciar novo login quando whoami funcionar. MCP teve 403 no escopo; CLI permite leitura.
- Validação de saldo real após publicação permanece dependente de consulta autenticada. Não confundir testes de rota ou demo com confirmação do saldo da conta.

## Contatos no modal e simplificação do filtro — 06/11/2026

- Filtro de atividades mantém Completo/Pendências; preferências e favoritos legados students migram para Completo. A aba Alunos permanece, com perfil acessível pelo nome.
- `student-contact-fields.tsx` adiciona student_phone separado do phone já cadastrado, salva em Kodland/manual e permite escolher o destinatário do WhatsApp. Demonstração usa armazenamento próprio. Sanitização permite somente o campo adicional; sincronização preserva o número manual. Compositor de atividades também oferece destinatário.
- Confirmado: 619 testes, tipos/lint/build e E2E de filtros/modal em 320/390/1440, com cadastro, destinatários e reabertura. Novidade 2026110605. Produção/demo verifica interface; gravação em conta real depende de sessão autenticada.


## Créditos em todos os modos e grade por resposta — 06/11/2026

- Créditos visíveis junto ao aluno em Completo/Pendências; perfis/saldos consultados na entrada de todas as áreas de atividades. `studentProfileUpdates` vincula por external_id e atualiza cada matrícula existente, preservando IDs locais, turma, preferências e criação; não ignora cadastros legados nem duplica alunos no cache.
- Grade/Meu quadro sem polling por minuto ou seis horas. Entrada, retomada e ações disparam consultas; cada persistência recarrega a grade imediatamente, com fila de leitura e proteção de geração. Falhas aguardam nova solicitação; solicitação bloqueada pela sincronização manual retoma após evento de conclusão. Timers de ocorrências/chamadas continuam separados da recarga da página.
- Fonte de carteira reconferida no bundle público Kodland `wallet-lG0PJq85.js`: GET /balance/ com id/lesson_type, selecionando DEFAULT_LESSON. Confirmado: 620 testes, tipos/lint/build e 3 E2E em 320/390/1440. Novidade 2026110604; validar produção após envio, sem tratar testes/demo como confirmação do saldo real.

## Correção de créditos e percentual zerado — 06/11/2026

- `course-progress.ts` resolve próxima aula por ID do catálogo, código local/schedule ou índice global; conta aulas anteriores e conclusões explícitas, sem contar a próxima aula como concluída. Ausência de posição/conclusões permanece desconhecida, distinguindo início confirmado em 0%. Tooltip informa concluídas/total.
- Evento de página distingue modo `students`: scheduler consulta `classroom` e `profiles` antes de atividades para atualizar os metadados e saldos automaticamente. Leitor de saldo aceita lista, paginação e registro tipado DEFAULT_LESSON; falha HTTP de balance deixa de ser descartada silenciosamente. Persistência existente mantém zero/negativos e último saldo conhecido.
- Confirmado: 613 testes web, tipos/lint/build e 3 E2E do modo Alunos em 320/390/1440. Testes reproduzem próxima aula sem número (ID/data), saldo paginado/zero/negativo, erro HTTP e consulta profiles na entrada. Conta real ainda pendente de acesso ao navegador; verificar publicação após o push.
## Carregamento visual — 08/11/2026

- Grade oculta dados durante atualização manual e mostra status de carregamento; pagamentos mostra carregamento também em releituras após eventos. Typecheck e build passaram. Preenchimento automático de perfis, vCard e política financeira por entrada ainda pendentes.

## Ordem cronológica das atividades — 05/11/2026

- Grade abre no fim à direita, com aulas antigas à esquerda. Módulos mais antigos são inseridos à esquerda com rolagem, toque ou teclado; após inserção, preserva posição visual. Teste de desktop/celular cobre ordenação e posição.

## Rolagem de módulos e estados de atividades — 05/11/2026

- Botão removido; módulo anterior é exibido por rolagem, gesto horizontal ou teclado no fim da grade, inclusive sem overflow. Limite por turma e debounce evitam disparos duplicados.
- Kodland TASK_NOT_SUBMITTED => missing, TASK_SUBMITTED(_LATE) => submitted, TASK_CHECKED => corrected; notificações tratam submitted/corrected como entregues. Dados legados delivered não distinguem correção; TASK_NOT_GRADED e códigos desconhecidos continuam sem classificação para não inventar estado. Necessário testar registros reais e atualizar progresso após deploy para verificar os casos remanescentes.

## Grade de atividades por módulo — 05/11/2026

- Grade de Turmas ordena módulos/aulas recentes primeiro e renderiza inicialmente um módulo por turma; rolagem horizontal ao fim ou botão adiciona um módulo anterior. Cabeçalhos agrupam colunas da mesma aula. Status visual usa cor e símbolo, com descrição acessível e título, sem rótulos repetidos. Tarefa de casa tem ícone apenas quando vínculo por URL ou tipo manual é confirmado. Paginação é de renderização: não reduz dados já sincronizados.

## Atualização da grade em destaque — 05/11/2026

- Cabeçalho da grade exibe data e hora da última atualização entre o título e informações, com organização responsiva; quando não registrada, informa explicitamente.

## Atualização das páginas na entrada — 06/11/2026

- O scheduler ativo atualiza atividades/ranking, presença por turma ou grade `schedule` ao entrar na área correspondente, retomar foco/conexão e a cada minuto visível. `corrections-page` anuncia a aba após restaurar preferências; consulta inicial da aba responde ao handshake do scheduler para não perder eventos na montagem.
- Navegação durante requisição mantém revisão pendente; execução serial respeita UID/integração/prioridade manual. Falhas preservam dados e retomam após 30s. Eventos existentes recarregam respostas persistidas nas telas. Meu quadro também relê tarefas/listas na entrada e retomada/minuto visível.
- Busca de Meu quadro fecha ao clicar fora, preservando o filtro e liberando os controles do celular. Operação e limites em `docs/AUTO_SYNC.md`; novidade 2026110602.
- Confirmado: 592 testes web, typecheck/lint/build, 4 E2E de Turmas/Presença e 3 de Tarefas em 320/390/1440. Os 2 E2E mobile de Tarefas inicialmente expuseram o popover sobre Arquivo; passaram após corrigir clique externo. Consultas autenticadas à Kodland e publicação ainda não verificadas.

## Dropdown de filtros e cursos Roblox separados — 06/11/2026

- O dropdown de filtros de Alunos/Presença usa portal ancorado ao botão, acompanha viewport/rolagem e mantém clique externo, Escape e foco de retorno sem ser cortado pelo toolbar.
- Catálogos Kodland sem `course_id` não são mais agrupados apenas pelo nome: cada `external_id` fica separado para preservar materiais específicos entre cursos Roblox legados.
- Validação confirmada: 588 testes web, typecheck, lint, build e E2E do fluxo em 320/390/1440 px.

## Percentual do curso pela aula atual — 04/11/2026

- O indicador compacto das turmas usa `next_lesson_number` como posição atual (limitada ao total de aulas catalogadas) e calcula `aula atual / total de aulas`; snapshots antigos usam a quantidade de aulas passadas como fallback. O tooltip informa o numerador e denominador.
- Validação: teste da tela de acompanhamento (13 testes) e typecheck do frontend passaram. Novidade 2026110413.

## Minimização de dados de alunos — 04/11/2026

- O limite de privacidade aplicado a sincronização Kodland, Firestore, cache do navegador, cadastros manuais, demo e backup/exportação mantém nome normalizado (nome e sobrenome), telefone e saldo de aulas, além dos identificadores/status/progresso necessários ao funcionamento da grade. E-mail, perfil, notas e dados nominais de responsáveis não são exibidos nem gravados em novos registros.
- A primeira leitura de alunos saneia registros legados com `set` por documento; notificações continuam usando apenas o telefone operacional do aluno e limpam o nome do responsável. Importações antigas podem ser lidas para compatibilidade, mas os campos privados são descartados antes da persistência.
- Validação: typecheck, lint, build de produção, suíte Vitest web (83 arquivos/586 testes) e 5 de 7 cenários E2E direcionados passaram. Os 2 cenários `demo-manual` continuam falhando porque a tela unificada não renderiza o grupo manual esperado pelo teste legado; os cenários de Turmas unificadas passaram. Novidade 2026110412.

## Navegação exclusiva entre turmas — 04/11/2026

- A grade de Alunos mantém no máximo uma turma expandida: abrir outra contrai a anterior; clicar novamente na aberta fecha todas. Ações do menu de turma continuam isoladas desse toggle.
- Validação: typecheck, lint, testes afetados, 3 E2E de modos Alunos em 320/390/1440 e build/deploy de produção após a alteração. Novidade 2026110411.

## Ações das turmas em dropdown — 04/11/2026

- O menu de três pontos da grade Alunos abre as ações da turma ancoradas no cabeçalho, sem modal. Renomear usa formulário inline; ocultar mantém confirmação e a preferência local. Clique externo e Escape fecham o menu.
- Validação: typecheck, lint, 23 testes unitários afetados, 3 E2E de modos Alunos em 320/390/1440 e build de produção aprovados. Novidade 2026110410.

## Modos de acompanhamento — 04/11/2026

- Alunos oferece Completo (progresso explícito entregue/não entregue/sem informação por módulo), Correções pendentes (turmas/alunos/células com correção) e Alunos (nome completo, pontos, saldo global de aulas). Favoritos migrados e olho removido. Percentual usa aulas sincronizadas não canceladas e flag/status ministrada; tooltip mostra numerador/denominador, sem supor total fixo do curso.
- Créditos DEFAULT_LESSON vêm de GET balance/ no sync explícito profiles, com timestamp. Botão atualizar no modo Alunos busca perfis/saldos, demais modos atualizam correções. Sem novo polling. Ausência não vira zero; zero/negativos preservados; sync essencial mantém saldo anterior. Contrato verificado no perfil Kodland e assets públicos student-detail/wallet. Plano docs/plans/student-display-modes-2026-11-04.md. Lint/tipos/build e82 testes afetados aprovados;9 E2Es únicos em320/390/1440,3 repetidos após ajuste mobile. Busca unificada testada após união das fontes.


- Barra Alunos tem uma única busca (a principal); painel manual em actionsOnly não renderiza busca própria. Ícone de legenda removido de Alunos e mantido em Presença.

- Olho por turma oculta apenas a caixa vazia (placeholder sem decoração), preservando grid, cabeçalho Aluno, posições de colunas e dimensões; não troca mais para lista flex.

- Dropdown de filtros tem opções clicáveis e estrela por opção; favoritos persistem por usuário/área e sobem ao topo. Alunos inclui todos/com correções/sem correções pendentes; Presença mantém seus três filtros com favoritos.

- Cada turma possui olho para mostrar/ocultar células vazias, com preferência local por turma. Ocultar compacta atividades; filtro global continua decidindo quais alunos/turmas entram.

- Somente pendências remove também turmas vazias, mantém só alunos com células de correção e mostra estado vazio quando não há resultados; seleção persistida inclusive na aba Alunos.

- Filtros de Alunos/Presença abrem dropdown junto ao ícone, sem modal nem Concluir; aplicação imediata, foco no seletor, fechamento externo/Escape com retorno ao botão.

- Cabeçalhos de Alunos exibem curso abaixo da turma, com fonte menor e tooltip; Kodland usa course_name e turmas próprias resolvem course_id no catálogo manual.

- Nome do feriado posicionado no espaço inferior do cabeçalho diário da Agenda, sem aumentar altura nem deslocar aulas; nome longo truncado com tooltip.

- Cursos sem frase de apresentação; ação compacta Livro+Curso. Cabeçalho da grade Alunos alinha contagem de alunos e atividades sem corrigir à direita, junto ao menu e seta.

- Grade de atividades traduz roda do mouse em rolagem horizontal por turma com listener nativo não passivo e bloqueio da página nos limites; Ctrl+roda preserva zoom. Disclosure usa ChevronDown.

- Grade Alunos: coluna fixa de 200px, nome e último sobrenome com tooltip completo, fonte compacta. Turmas sem atividades usam ao menos uma coluna CSS para evitar repeat(0) inválido.

- Grade única em Alunos e atividades; ranking, pontos e perfil na caixa do aluno Kodland. Aba Alunos sem alternância: ações gerais e criação na mesma tela, sem outra lista de turmas. Lint, typecheck, dois testes da grade e build de produção aprovados.


## Interface do quadro e alunos — 04/11/2026

- Menu Tarefas renomeado para Meu quadro (Quadro no celular), com Minhas tarefas mantido como título interno. A busca abre por ícone no topo em um popover sobreposto; criar tarefa continua como ação textual principal e a barra não cresce ao abrir busca.
- A legenda contextual de Atividades e Presença fica no ícone de informações, em modal, sem ocupar espaço fixo do conteúdo. Cores dos tipos de atividade e estados de presença são explicadas sob demanda.
- A tela Turmas reúne ranking de alunos com seus perfis, atividades e gestão de grupos e turmas em uma aba; Presença fica na outra. Busca e criação de grupo/turma ficam na barra de atividades; a gestão inclui sincronização, configuração, renomear, editar e excluir.
- Na grade de atividades, cada retângulo de correção tem 54px de altura e mostra o identificador da aula e o título da atividade; o texto da atividade ocupa até duas linhas e rótulos externos repetidos foram removidos.

## Integração e rotina de sincronização — 04/11/2026

- Scheduler ativo mantém uma única rotina, agora com escopos de extra nova na entrada da Agenda, conferência final no dia seguinte, gravações após aula, chamada a cada5min desde T−15min, presença em +1h e atividades/ranking a cada entrada em Turmas. Não reimporta cadastro, disponibilidade ou materiais automaticamente; pagamentos seguem D−5 diário na entrada da página.
- Escopos especiais também persistem no cache Navegador para não depender de Firestore. Browser occurrence é limitado a grupos do professor e a ocorrência local exata; o servidor valida extras na agenda do professor.
- Causa inicial do run failed: Ubuntu26.04 em `ubuntu-latest` sem Chromium compatível com Playwright1.57. Job `e2e` fixado em `ubuntu-24.04`; o run `41837212006` confirmou API, web e 87 testes E2E aprovados. Os testes de pagamento passaram a calcular vencimentos no fuso São Paulo e respeitar a navegação disponível.
- Correções publicadas no commit `6647e146`; Vercel ficou READY e respondeu HTTP200. O workflow `.github/workflows/ci.yml` agora roda a suíte completa somente em pull requests; pushes para `master` continuam acionando o deploy automático do Vercel sem iniciar Actions. Plano em `docs/plans/ci-sync-2026-11-04.md`, regras de produto em `docs/AUTO_SYNC.md`.

## Diagnóstico de CI/Vercel — 04/11/2026

- Diagnóstico inicial confirmou deploy `61c827a` READY e erro repetido do CI Playwright/Ubuntu26.04. Runner E2E foi fixado; o primeiro run revelou oito expectativas frágeis de mês/gesto, corrigidas em `6647e146`. O run final `41837212006` passou em todos os jobs e o deploy desse SHA ficou READY. O CI foi limitado a pull requests para que pushes diretos à branch de produção não repitam essa bateria.
- Evidências/links em docs/reviews/2026-11-04-ci-vercel-diagnostico.md. Runtimeprodução últimos30min sem erros;24h indisponível por retençãoHobby. Conector lê metadados mas403 em logs; CLI vercel.cmd --scope ezeklobos-projects funcionou. Não repetir pedido de autorização para metadados/CLI.
- Checkout inicial ce592a2 preservado em snapshot antes da integração. Deploy `6647e14` confirmado READY pelo CLI e página responde HTTP200; logs do build vinculam o commit. Conector MCP Vercel devolveu403, CLI autenticado funcionou.


## Turmas unificadas — 04/11/2026

- /classes reúne ranking, gestão de turmas/grupos, atividades e presença em duas abas: Alunos e atividades, e Presença. Navegação principal tem só Turmas; dashboard/notificações/guia apontam ao novo destino. /corrections redireciona preservando query; o parâmetro legado `tab=students` abre a área combinada; demo#corrections normaliza para #classes.
- Preferência visual legada preservada; tab explícita prevalece. Retornar de Presença relê dados persistidos sem disparar sincronização Kodland. Layout320/390/1440 e fluxo anterior foram verificados na unificação inicial.
- Validação da unificação inicial: quality:web e24 E2E afetados passaram. Nesta extensão, `npm run typecheck` passou; E2E não foram executados. Novidades 2026110401 e 2026110404. Plano docs/plans/unified-classes-2026-11-04.md.


## Correções da revisão — 30/10/2026

- R01–R08 corrigidos; plano `docs/plans/review-fixes-2026-10-30.md` e encerramento em `docs/reviews/2026-10-30-revisao-completa.md`. Financeiro/cadastros/dashboard vinculados ao UID; OVERDUE editável; links preservados por ocorrência e recuperáveis; toggle imediato inclusive fila/payroll; caches autoritativos; activation_at real e pendências rastreadas preservadas.
- Raiz separa Vitest/TypeScript do frontend e encaminha flags web. Contrato mensal confirmado em26cd759; apenas testes/fixtures Expo alinhados, sem APK/app.json alterado. Novidade web2026103001.
- `npm.cmd run quality` passou:65 testes nativos,437 web,33 backend, tipos/lint/build. Navegador53 cenários únicos aprovados combinando execução completa e repetição dos dois arquivos afetados; cinco cenários repetidos passaram, depois dois demo passaram com nova asserção scrollY.
- Browser revelou bug adicional de wheel passivo; grades manual/Kodland usam listener nativo cancelável com cleanup e liberam vertical no limite. Setup Vite ganhou90s somente no hook; interações mantêm30s. Diagnósticos removidos. Qualidade web repetida após delta das grades.
- Conta Kodland autenticada, regras publicadas/emulador Firestore e dispositivo Expo continuam pendentes. Sem deploy, push ou operação em conta real. A seção abaixo é histórico da revisão anterior às correções.
## Revisão da aplicação — 30/10/2026

- Relatório em `docs/reviews/2026-10-30-revisao-completa.md`: seis defeitos funcionais confirmados por sete diagnósticos sintéticos, mais duas lacunas de validação. Sem correções funcionais nesta revisão.
- P1 R01: paymentsApi.confirm pode gravar snapshot de A em B se a sessão mudar durante paymentDetail; ref resolve UID atual depois do await. P2: sync manual perde links de chamada/gravação com marcador completo; OVERDUE bloqueado como recebido; toggle Kodland não invalida runtime; histórico remoto concluído permanece pendente no cache; bootstrap pode ancorar antes da ativação.
- Confirmado nesta revisão: web394 testes, lint/typecheck/build; navegador53 cenários únicos, dois passaram após repetição isolada; backend legado33 testes/Ruff. Native src65 testes:54 passam/11 falham por contrato financeiro divergente. npm test/tsc raiz misturam frontend/Expo/runners; usar comandos diretos do workspace até corrigir configuração.
- Conta Kodland real, regras publicadas/emulador Firestore e execução em dispositivo Expo continuam pendentes. Não considerar a suíte verde como aprovação dos cenários de troca de conta, persistência de links e invalidação do runtime. Arquivos de diagnóstico temporários removidos; alterações anteriores preservadas.

## Sincronização automática por escopo — 29/10/2026

- Web implementada: políticas/coordenador/estado/eventos `sync-*`, runtime `auto-sync-runtime` no Shell e folha diária `auto-sync-payroll`. Escopos isolados em `kodland-scoped-sync` e rota; cadastro, disponibilidade e materiais fora da automação. Fonte de regras/aceite em `docs/plans/scoped-auto-sync-implementation.md`; operação em `docs/AUTO_SYNC.md`.
- Presença fim +1h; extras novas da semana e conferência final no dia seguinte; gravação após fim e próximos acessos ≥30min; atividades/ranking a cada entrada; folha D−5..D diária. Carga inicial presença/gravação: 7 dias. Chamada −15min/retry5min até fim, ícone44px e gesto duplo, link por ocorrência confirmado em JS público Kodland.
- Notificações por eventos e deadlines locais em cache, sem varredura remota60s. Manuais/importação compartilham fila com automação, leases privados `sync_status/auto_*`, guards UID/posse, eventos entre abas e reconexão do cofre. Backup remove call_* e preserva final_checked_at; reset remove leases e guards impedem executores antigos de gravar.
- Confirmado: 394 testes web, lint/build e17 cenários únicos Playwright passaram; três timeouts em paralelo ao build passaram isolados. Screenshots320/390/1440 inspecionados. Novidade2026102901. Sem deploy, conta Kodland real ou emulador Firestore; app fechado não executa tarefas. Expo/APK não alterados.
## Notificações de acompanhamento — 28/10/2026

- Sino no cabeçalho e Configurações > Notificações: faltas, nenhuma atividade de aula entregue, mais de N pendentes e casa vencida, com prévia/data inicial/fuso/tolerância. Ativação inicia desligada. Alerta abre caso em Acompanhamento com mensagem editável, cadastro do responsável e confirmação explícita de contato; leitura/contato/regularização são estados separados.
- Domínio/fonte/store em `student-notification-*`; UI em `student-notifications.tsx`. `notification_settings`, `notification_cases` e `kodland_task_progress` entram no backup/reset. Reconciliação usa marcador global no documento de preferências e grava somente casos alterados; confirmação é transacional por UID. Demo usa armazenamento separado.
- Atualizar Acompanhamento popula novo progresso externo: tipo somente por IDs dos links dos materiais, estados documentados e prazo casa por política explícita. Unknown e horários insuficientes ficam fora de cobranças. Manual permite tipo/prazo/obrigatoriedade/dispensa; legados exigem classificação. Operação e limites em `docs/STUDENT_NOTIFICATIONS.md`.
- Verificado: 295 testes unitários, lint/typecheck e 13 E2E afetados; build de produção validado. E2E inclui 320/390/1440px, contato ausente e regularização. Firestore autenticado coberto por mocks; sem conta real, emulador de regras, push/deploy ou publicação de regras. Novidade 2026102801.

## Dados e backup dentro de Configurações — 26/10/2026

- SettingsContent inclui aba Dados e backup com sincronização, JSON, CSV e reset fora do formulário de preferências. Removido destino separado da navegação desktop/mobile; /data redireciona para /settings#data. Demo preserva #data como atalho compatível, com adaptador local e Configurações selecionada.
- Cards mantêm alturas iguais e layout responsivo dentro do painel. Novidade 2026102606. Validação: lint, typecheck, 268 testes unitários e 23 E2E de dados/configurações/sincronização/interface passaram.

## Separação do preenchimento de credenciais — 26/10/2026

- AuthForm identifica acesso NexusClass com IDs próprios e autocomplete section-nexusclass username/current-password. Sincronização e materiais Kodland usam nomes/IDs próprios, autocomplete off e sinais ignore para gerenciadores compatíveis (1Password/LastPass/Bitwarden), sem alterar o envio das credenciais pelos estados React.
- Validado: 268 testes unitários, 5 E2E de autenticação/dados, lint e build com TypeScript passam. Não testado com cofre real de extensões.
- Opção de salvar identifica explicitamente Kodland; cofre IndexedDB por UID permanece separado do login. Não há remoção de entradas já salvas em gerenciadores externos, nem garantia de que todo navegador/extensão respeite os sinais; entradas antigas associadas ao domínio Nexus precisam de correção pelo usuário.


## Ações compactas com ícones — 26/10/2026

- Preferência do usuário registrada em AGENTS.md. Tarefas usa ícones para Listas/Filtros/Arquivo e ações secundárias do editor no mobile, mantendo texto no desktop, ações principais e confirmações. Arquivar/restaurar/excluir listas são ícones de 44px com aria-label/title; gerenciador organiza nome e ações lateralmente.
- Barra mobile une busca e três ações numa linha. Rótulos acessíveis preservam teclado/leitores de tela e testes existentes. Validação: 9 E2E em 320/390/1440px, typecheck, lint e build passam; inspeção visual do gerenciador em 320px sem overflow.


## Revisão visual e restauração de tarefas — 26/10/2026

- Editor de listas mais compacto, sem rótulos visuais repetidos; rolagem interna e ações de salvar/cancelar fora da área rolável. Exclusão tem destaque de perigo; nomes mantêm rótulos acessíveis.
- Corrigida restauração de cartão de lista arquivada após escolher destino ativo: usa origem do cartão para determinar restauração e respeita confirmação de checklist ao concluir. Teste E2E cobre persistência após recarga.
- Validação: 268 testes unitários e 9 E2E passam, incluindo 320/390/1440px, restauração para lista aberta/concluída e rodapé visível. Lint, typecheck e build passam. Regras Firebase continuam pendentes de publicação manual.



## Listas de tarefas personalizáveis — 26/10/2026

- Tarefas > Listas e botão ••• permitem criar, renomear, ordenar, arquivar/restaurar e excluir listas. Exclusão com tarefas exige destino ativo ou confirmação de exclusão de todas, incluindo arquivadas. Tarefas também podem ser excluídas diretamente pelo editor. Quadro vazio é permitido e não recria as listas padrão.
- TaskList tem id/label/position/role/archived_at; coluna do cartão passa a ID livre validado e completed_at determina conclusão/atraso. A função da lista controla conclusão ao mover/alterar configuração, com confirmação para checklist pendente. Listas arquivadas preservam cartões no arquivo; IDs órfãos recuperam uma lista visível.
- Configuração users/uid/task_settings/lists; cache/outbox guarda mudanças de listas e cartões em uma operação local. Servidor aplica cartões antes da configuração e mantém fila em falha (não é transação remota global). Demo migra arrays anteriores para envelope cards/lists. Backup4.0 inclui task_settings opcional. Regras atualizadas, sem publicação/emulador.
- Validado: 268 testes unitários, typecheck/lint/build e 28 cenários Playwright de listas, tarefas, interface, novidades e backup em1440/390/320px. Testes cobrem renomear, remover aguardando movendo cartões, arquivo/restauração, exclusão direta e quadro sem listas. Novidade2026102605.


## Tarefas pessoais implementadas — 26/10/2026

- /tasks e /demo#tasks têm quadro com quatro etapas, tarefas/problemas, prioridade, prazo, categoria, checklist, edição, busca/filtros, ordenação/movimentação, conclusão confirmada, duplicação e arquivo/restauração/exclusão. Desktop usa quadro e celular uma etapa selecionada.
- Navegação desktop inclui Tarefas; celular mantém quatro destinos + Mais para Acompanhamento/Tarefas/Configurações/Dados. Demo não usa serviços privados.
- task-board-store.ts grava cache/outbox localStorage por UID antes de confirmar UI; sincroniza na carga, online ou manualmente. Patches não recriam cartões apagados; fila só confirma após resposta. Web Locks serializa abas e backup; fallback sem Locks tem coordenação apenas por sessão. Cache não é PWA nem criptografia. Dados remotos users/uid/task_cards.
- Backup4.0 inclui task_cards opcional, preview, export/import/reset e bloqueio com pendências. Regras específicas prontas em firestore.rules, excluídas do allow genérico; NÃO publicadas nem testadas em emulador. docs/TASKS.md descreve operação e limites.
- Validação final: typecheck/lint/build e 260 testes unitários passam; 36 E2E de interface passaram, com seis de Tarefas/Novidades repetidos após últimos ajustes. Sem operações em contas reais. Novidade2026102604 cadastrada.


## Plano da área Tarefas — 26/10/2026

- docs/plans/task-board-implementation.md registra proposta inspirada no Trello: quadro pessoal com quatro etapas, cartões Tarefa/Problema, checklist, prioridades, prazo, movimentação acessível e arquivo. Não implementado; não anunciar em Novidades ainda.
- Plano inclui modelo de dados, adaptadores Firestore/demo, cache offline a validar, concorrência, regras sem permissões sobrepostas, backup 5.0 proposto, navegação móvel Mais, fases e critérios de aceite. Estimativa preliminar V1: 15–22 dias úteis; contexto de turma/aluno fica na V2 e colaboração/automação em etapas posteriores.
- Pesquisa externa bloqueada por 403 do proxy para Trello/Atlassian/W3C; referências oficiais estão identificadas como pendentes, sem alegar leitura. Revisão interna confirmou ausência de cache persistente explícito e de biblioteca de arraste. Alterações somente documentais; testes de aplicação não foram repetidos.


## Menu interno de Configurações — 26/10/2026

- SettingsContent organiza Conta (somente autenticados), Aulas e pagamentos, Mensagens, Integrações e Disponibilidade em abas acessíveis: menu lateral no desktop e grade compacta no celular. Uma seção visível por vez, com setas/Home/End e rascunhos preservados ao alternar.
- Preferências salvam apenas os campos da seção ativa; tarifa é validada/gravada somente em Aulas e pagamentos. Nick mantém seu formulário separado e horários são salvos por inclusão/remoção, com estado ocupado e erros tratados. Painéis ocultos ficam desabilitados para não bloquear a validação do formulário ativo. Conta é a aba inicial autenticada; demo começa em Aulas e pagamentos.
- Novidade 2026102603 anuncia a reorganização. E2E de pendências/sincronização passam a abrir Integrações antes de ativar Kodland, sem exigir tarifa em outra seção.
- Verificado: typecheck, lint, build, 247 testes unitários e 26 E2E de interface/novidades/navegação/configurações. Novo settings-navigation.spec.ts cobre rascunhos, salvamento independente, persistência, horários, teclado e overflow em 1440/390/320px. Fixture local com Conta habilitada validou os cinco itens, rascunho do nick e salvamento, sem alterar contas reais.


## Novidades desde a última leitura — 26/10/2026

- Shell autenticado abre ReleaseNotes automaticamente só quando há versões não vistas. X/Escape/fundo/Entendi/atalho confirmam leitura; botão Novidades permite rever o catálogo. Abertura aguarda outros modais/guia/feriados. Demo só consulta manual, com adaptador local, sem chamadas privadas.
- Catálogo publicado em release-notes.ts tem IDs crescentes e links internos. AGENTS.md pede entrada ao entregar novas funções; docs/RELEASE_NOTES.md detalha publicação. Não gerar novidades automaticamente de commits nem anunciar funcionalidades não verificadas.
- Progresso por UID em users/{uid}/ui_state/release_notes, com transação monotônica; cache local por conta e fallback em memória. Leitura lenta usa marcador local após 2s; sincronização entre dispositivos requer rede. Usa regras Firebase existentes, sem Admin SDK adicional. Declaração local de transaction.set atualizada em types/firebase.d.ts.
- Validação: 247 testes unitários, typecheck, lint, build e 20 E2E de autenticação/interface/novidades. Fixture local exercitou abertura automática, ausência de repetição, uma versão nova, consulta completa, isolamento e espera de outro modal em 1440/390/320px, sem modificar contas reais.


## Nick editável nas Configurações — 26/10/2026

- Configurações > Acesso à conta permite definir/trocar nick único (3–30 caracteres, normalizado em minúsculas). Formulário próprio com Salvar nick, carregamento, conflito e retry; e-mail continua válido para login/recuperação.
- GET/PATCH /api/account/username usa somente UID autenticado. account-username.ts reserva login_usernames e atualiza login_accounts por transação, liberando o nome anterior apenas se for da mesma conta. login_accounts é server-only e autoritativo; claims antigas servem como fallback inicial. Exclusão/rollback administrativo limpa índices sem remover nicks de terceiros.
- Somente SettingsPage autenticada habilita accountAccess; demo não faz chamadas privadas. Sem alteração de regras/variáveis Firebase: usa Admin SDK existente. docs/FIREBASE.md descreve o fluxo.
- Validação: 228 testes unitários, lint, typecheck, build e 17 E2E de autenticação/interface. Fixture local com serviços simulados verificou criação/troca, case normalization, nome ocupado, HTML validation, persistência e retry em 1440/390/320px. Não alterou contas reais.

## Atividades: somente pendências — 25/10/2026

- Acompanhamento > Compacto tem filtro “Mostrar: Somente pendências” (padrão) / “Todos os alunos”. O padrão filtra alunos sem correções e usa linhas esparsas sem células vazias, com aula/atividade em cada cartão; a opção todos mantém a matriz original. Lista já mostra somente entregas pendentes.
- `pendingOnly` persiste por conta junto das opções de visualização; funciona para Kodland e turmas manuais. Testes de modelo/renderização e `e2e/pending-activities.spec.ts` cobrem alternância, ausência de células vazias, 320/390/1440px e recarga. Corrigido flex-basis da barra em telas estreitas para não ocupar 560px de altura.

## Dados e backup — 25/10/2026

- `DataContent` usa `.data-page`: sincronização na largura inteira, Backup completo e Planilhas lado a lado em desktop e empilhados até 1050px, sem painel esticado para preencher a altura. Campos de arquivo compactos, instruções CSV em details, exclusão isolada e fechada no fim.
- Planilhas também funciona na demo com `csvAdapter` local explícito, sem Firebase/Kodland. Exportação CSV bloqueia duplicação e exibe falhas. `e2e/data-layout.spec.ts` cobre 320/390/1440px, ordem dos cards, ausência de overflow e CSV inválido sem gravação.

## Projeção Kodland automática — 25/10/2026

- Removido o painel de comparação e a escolha de fonte em Pagamentos. `kodlandPayrollApi.get()` usa sempre a folha oficial, inclusive para preferências antigas; `syncAll` atualiza a folha junto com o restante. Demonstração segue a mesma regra.
- Histórico inicial: meses anteriores à primeira competência retornada pela Kodland usam cálculo local, identificado no extrato como “Kodland · previsão local”. A data de corte considera também folhas incompletas: não preencher lacunas posteriores nem meses futuros. Sem nenhuma folha não há data de corte conhecida, logo não gerar previsões Kodland. Meses oficiais completos continuam autoritativos; turmas manuais e recebimentos confirmados são preservados.

## Extrato responsivo — 25/10/2026

- Modais de extrato no Resumo e Pagamentos usam `payment-statement-modal`: largura de até 960px, altura limitada à viewport e uma rolagem no próprio modal (sem lista com scrollbar aninhada). Visual compacto: fonte em etiqueta simples, sem comparação/textos de apoio redundantes no extrato (comparação permanece no painel da folha), datas dd/MM com data completa no tooltip; oculta “Normal”/“Contabilizada” repetidos e extras zeradas. Mantém situações excepcionais e quantidade remunerada separada de registros sem cobrança.
- Estados contabilizado/previsto possuem cores próprias; extra criado pelo tutor é explicitamente manual em períodos oficiais. Cobertura de layout em `e2e/statement-layout.spec.ts` verifica 390/1440px, limites do modal, cards e acesso à confirmação sem executá-la.

## Folha oficial Kodland — 25/10/2026

- Extratos oficiais preservam `payroll_status`, `payroll_flags` e `payroll_kind` por linha, inclusive eventos sem cobrança e competências de valor zero. Labels distinguem falta do tutor, ausência de alunos, duração insuficiente, falta de gravação e transferência; não deduzir cancelamento por valor zero. `b0d85d3`: 207 testes, lint, typecheck, build e E2E da folha passam.
- Conferência do backup atual exportado pela própria UI: 82 registros nas seis folhas (73 calculated, 6 reassigned, 3 projected), cinco flags short_duration; nenhuma falta/cancelamento explícito nesta resposta. Não prometer que a API retorna eventos que ela não enviou.

- Correção `62ce5e0`: flags de rollout do roster não são autorização para consultar períodos do próprio tutor. Removido o 403 local inventado; a API de períodos autenticada decide o acesso, com teacher do SSO e validação do dono de cada detalhe. Recusa 403 real continua bloqueada e tem teste de regressão.
- Verificação real no navegador após publicação: seis competências importadas (05–10/2026). Outubro: R$345 contabilizados + R$120 previstos = R$465; setembro aprovado R$405. Alternância para oficial atualizou gráfico e extrato (12 aulas, 11 normais + 1 extra) sem confirmar recebimento. Typecheck, lint, build, 205 testes unitários e 2 E2E da folha passam.

- `kodland-payroll.ts` normaliza a API v2 `tutor_payroll_periods/`; acesso GET com teacher do SSO e período pertencente à lista autenticada. Não há aprovação ou transação financeira remota.
- `kodlandPayrollApi` importa ano atual/anterior atomicamente por UID, com vínculo de professor e proteção contra troca de conta. Coleções: `kodland_payroll_periods`, `kodland_payroll_sync`, `kodland_payroll_settings`. Backup 4.0 continua aceitando 1/2/3.
- Fonte oficial automática para Kodland (substitui o antigo opt-in/comparação). Períodos indisponíveis ou incompatíveis não recebem estimativas locais. Turmas manuais e snapshots recebidos são preservados. Aprovação não significa recebimento.
- Demonstração tem folha fictícia e alternância persistente sem serviços privados. Verificar com lint, typecheck, Vitest (204 testes), build e `playwright test e2e/payroll.spec.ts` (desktop/celular). Suíte E2E completa: 20/21; falha preexistente de wheel na presença manual em 390px permanece fora da integração.
- Histórico: `8ba618b` gerava 403 local indevido ao avaliar flags de roster. Corrigido e importação real validada por `62ce5e0`; não reintroduzir essa checagem como autorização da folha.



## Levantamento do painel de métricas Kodland

- Investigação de 23/10: proxy do ambiente devolve 403 antes do HTTPS para bo/backoffice/sso/www Kodland, inclusive fora do sandbox. Não foi possível inspecionar o painel ao vivo; o usuário foi consultado sobre o link/menu.
- docs/kodland-metrics-review.md separa indicadores derivados das fontes existentes de possíveis métricas oficiais ainda não confirmadas. O mapa anterior de endpoints não identifica o painel de métricas. Credenciais existentes estão no cofre do navegador, sem sessão autenticada disponível aqui.
- Não inventar endpoints ou métricas: correções sincronizadas incluem apenas pendências, sem base para taxa geral de entrega ou tempo de correção; frequência depende de cobertura e denominador; retenção precisa de histórico. Nenhum novo painel ou importação foi implementado neste levantamento.


## Administração simplificada e bloqueio temporário

- A tela prioriza usuários, busca por nome/e-mail e último acesso, com ações compactas e layout em cartões no celular. Removidos o segundo título, os KPIs grandes e o ranking global de funcionalidades.
- Atividade abre um Modal individual com tempo, sessões, funcionalidades mais acessadas (visitas registradas daquela pessoa no período) e histórico de páginas. Cadastro e remoção mantêm confirmação/validação.
- PATCH /api/admin/users aceita {userId, disabled}, atualiza disabled no Firebase Auth e revoga refresh tokens ao bloquear. Protege a própria conta e o proprietário. Analytics inclui disabled, não conta bloqueados como online e exclui contas apagadas da lista sem apagar auditoria.
- authenticatedUser usa verifyIdToken(token, true). Sessões abertas forçam atualização do token ao entrar, a cada 60s em primeiro plano e ao retornar à aba; erros de conta bloqueada/token inválido encerram a sessão, falhas de rede preservam uso offline. O bloqueio não remove dados locais já baixados; tokens antigos em acesso direto ao Firestore podem durar até a expiração (regras atuais verificam somente uid).
- Corrigidas requisições duplicadas ao trocar o período; solicitações anteriores são canceladas. Alterações em frontend/src/app/admin/page.tsx, APIs admin, firebase-auth/server-auth e estilos admin de globals.css.
- Validação: 189 testes unitários, typecheck, lint, build e 17 cenários Playwright de autenticação/interface. Fixture local com Firebase/API simulados conferiu busca, ranking individual, cadastro, remoção e bloqueio/desbloqueio em 1440/390/320px; não executou operações em contas reais.

## Pagamentos compactos e tooltips

- Controles de ano/tipo/indicador/detalhes ficam lado a lado no cabeçalho.
  Barras têm 140 px no desktop e 120 px no celular. Em telas de 1250 px ou
  mais, gráfico e competências ficam em duas colunas; Ver completo expande.
- Tooltips em portal mostram valores nas barras, pontos das linhas e fatias
  da rosca. Barras, meses da linha e legenda da rosca também mostram os
  dados ao receber foco; Escape e saída do mouse escondem o tooltip.
- Navegação do carrossel em layout compacto atualiza diretamente a competência
  sem depender de animationend quando animações estão desativadas.
- Verificado: 15 cenários de interface passaram, incluindo hover/foco,
  troca de competências e layout lateral que cabe na tela de 1440x800.

## Gráfico visual sem informações repetidas

- Removidos do painel do gráfico os KPIs que repetiam o resumo de pagamentos,
  números sobre as barras, contagens sob os meses e texto explicativo longo.
- Barras usam escala lateral e linhas de referência. Linhas mantêm apenas
  meses; rosca mostra proporções por categoria sem repetir os valores.
- Valores exatos, aulas, extras, média e percentuais ficam no Modal anual ou
  mensal; seleção de ano/tipo/indicador permanece disponível.
- Verificado: 174 testes unitários e 13 cenários de interface passam.

## Métricas e visualizações de pagamentos

- Gráfico permite barras, linhas de evolução e rosca de composição do ano,
  alternando valores e quantidades de aulas regulares/extras. O ano filtra
  gráficos e indicadores: recebido, a receber, atraso e percentual recebido.
- Contagens mensais usam lesson_count/normal_count/extra_count. Valores e
  aulas continuam agrupados pela data de recebimento, incluindo previsões.
- Ver detalhes abre Modal anual; barras e botões de mês da linha abrem Modal
  mensal. Incluem contagens, valor extras, média por aula e tabela por status.
- Verificado: 174 testes unitários e 13 cenários de interface passaram,
  cobrindo alternância de gráfico/indicador, ano e modais em desktop/mobile.

## Gráfico na tela de pagamentos

- PaymentHistoryChart fica após os totais, com 12 meses e filtro de ano.
  Usa payment_date e soma por RECEIVED/OVERDUE/demais estados, em centavos,
  sem novas dependências. Detalhes exatos ficam em tabela expansível.
- No celular, os 12 meses cabem no painel; totais abreviados aparecem no
  desktop e os valores completos continuam nos rótulos acessíveis/tabela.
- 173 testes unitários e 11 E2E de interface passaram, incluindo gráfico,
  filtro de ano e confirmação/estorno.

## Sincronização com master — 23/10/2026

- Integradas as atualizações remotas de configurações, operação manual,
  preferências, nick e organização de Acompanhamento. Preservadas duplicação,
  arquivamento, ordenação e bloqueios de exclusão dos cursos vinculados.
- Mantidos catálogo único, ícone de criar curso, validação de URL e modais
  de confirmação. Configurações e Dados e backup ficam junto à saída.
- Validação: 171 testes unitários, lint e 14 cenários E2E Chromium passaram;
  a jornada móvel testa rolagem nos dois sentidos quando já está no limite.

## Catálogo único de cursos

- Por solicitação do usuário, Aulas não exibe mais o painel separado de
  Aulas próprias. Cursos próprios e sincronizados permanecem no catálogo
  Cursos, com criação/edição/exclusão dos próprios preservadas. Dados
  pedagógicos existentes não foram apagados. Testes de interface acompanham
  o catálogo unificado em desktop e mobile.

## Navegação de configuração no rodapé

- ShellFrame agrupa Dados e backup e rotas com rótulo Configurações no fim
  da navegação, imediatamente acima da saída. No mobile preserva a grade.
- Configurações foi integrada do remoto durante a sincronização e aparece
  junto de Dados e backup no rodapé. A grade móvel comporta os sete links.
- Verificado no navegador: posição junto à saída em 1440 px e acesso móvel
  em 390 px. Tipos e lint passam.

## Correções da revisão de interface

- Cursos validam links http(s) dos slides antes de salvar, tanto na interface
  da demo/conta quanto em manualCoursesApi. Erros permanecem no editor.
- Conteúdo de aula ocupa a largura inteira. Sem ocorrência, a opção de
  escopo por encontro fica desabilitada; toda a turma mostra contexto sem data.
- ConfirmDialog reutiliza Modal, concentra cancelamento, estado pendente e
  erros; é usado para estrutura/exclusão de cursos, recebimento/estorno,
  importação de backup e exclusão dos dados privados. Não usa window.confirm.
- Verificado: 160 testes unitários, 15 E2E Chromium, lint e tipos passam.
  E2E cobre validação de URL, preservação ao cancelar substituição, contexto
  e largura do conteúdo, confirmação/estorno na demo móvel. Importação/reset
  privados seguem sem validação com credenciais Firebase reais.

## Aulas próprias compactas

- A seção mantém filtros de turma/data/horário, ações de adicionar e abas
  Conteúdos/Atividades com contagem. Conteúdos e entregas ficam em linhas
  expansíveis; formulários só aparecem no Modal compartilhado ao adicionar
  ou editar. Roteiro/materiais são opcionais e recolhidos no editor.
- Abas suportam setas/Home/End e foco por teclado. Sem encontro, adicionar
  conteúdo começa no escopo de toda a turma; atividades exigem encontro/aluno.
- Testes de navegador acompanham abertura dos editores, cancelamento,
  persistência e correção em desktop/mobile; a tela inicial não monta textareas.

## Consistência da interface

- Revisão visual das seis áreas da demo em 1440/390/320 px e login móvel.
  Filtros de Acompanhamento agora empilham sem sobreposição no celular.
- Button não combina estilo primário com ghost/danger; Input preserva a
  classe base ao receber classes locais. Textareas herdam tipografia, têm
  foco visível e redimensionamento vertical; controles usam esquema escuro.
- Aulas próprias têm títulos em linha inteira, cartões de conteúdo verticais,
  carregamento explícito, indicação de gravação e cancelamento da edição.
  Cursos usam ação destrutiva distinta e limpam erros ao abrir os diálogos.
- Turmas próprias mostram “Turma ativa/inativa” e plural correto de alunos.
- Verificado: 160 testes unitários e 12 E2E Chromium passam; a regressão
  cobre filtros sem sobreposição em 320/390 px, tipografia, botões secundários
  e cancelamento de edição. Não houve validação visual com Firebase real.

## Fluxo de aulas próprias e manutenção de cursos

- Aulas monta `ManualLessonsSection` com o adaptador privado ou local da demo.
  Turma/data/horário permitem registrar conteúdo e entregas; atividades
  pendentes seguem para Acompanhamento e recebem feedback/conclusão.
- Trocar turma, data ou horário limpa a edição para não mover registros
  acidentalmente entre encontros.
- Cursos próprios têm edição preservando ID/criação e exclusão confirmada;
  `manualCoursesApi.remove` usa a coleção da conta autenticada.
- O campo de backup tem nome acessível. README documenta o uso sem Kodland.
- Verificado: 160 testes web, lint, tipos e 8 E2E Chromium passam, incluindo
  criação/entrega/correção, persistência e manutenção de cursos em 1280/390 px.
  E2E usa a configuração externa do ambiente com Chromium instalado.
- Firebase real e build nativo Expo continuam sem validação nesta entrega;
  testes privados de cursos usam Firestore simulado.

- Preferência operacional do usuário: após concluir e validar alterações, criar
  commit e sincronizar a branch atual com o remoto automaticamente.

## Revisão corretiva — 22/10/2026

- A importação CSV valida todas as linhas na prévia e novamente antes de gravar.
  Horários exportados da mesma turma são reunidos ao reimportar.
- Ocorrências registram `curriculum_mode`: substituições não consomem a fila
  automática e aulas puladas a consomem intencionalmente; o editor expõe ambas.
- O dashboard amplia o horizonte das turmas ativas antes das projeções, gravando
  apenas ocorrências novas ou alteradas.
- Kodland fica oculta em Acompanhamento quando desativada. A disponibilidade usa
  ocorrências futuras e ignora canceladas/remarcadas.
- Verificação: lint, typecheck, 167 testes Vitest e build passam.
- Migração de preferências: contas antigas sem documento `preferences`, mas com
  `kodland_groups` já persistidos, recebem a integração Kodland ativa. Uma
  escolha explícita de desativação continua prevalecendo. Isso preserva
  atividades, presença e o botão de sincronização após a atualização.
- Acompanhamento usa agora uma navegação própria acima do painel: Atividades e
  Presença aparecem como abas compactas, sem subtítulos, e a aba ativa fica
  conectada visualmente ao conteúdo. O painel não repete o título da aba;
  filtros e busca ocupam diretamente sua primeira linha. A barra identifica
  explicitamente `Visualização`, `Agrupar por` e `Mostrar`, evitando seletores
  sem contexto. Em desktop, essas ferramentas ocupam o espaço livre à direita
  das abas, separadas visual e semanticamente da navegação; em telas menores,
  descem para uma linha própria. Cabeçalhos de turmas seguem o
  mesmo cartão. Validado no navegador em desktop e no Playwright responsivo.
- As preferências de Acompanhamento são persistidas no navegador por usuário:
  aba Atividades/Presença, Lista/Compacto, agrupamento e filtro de presença.
  A busca não é persistida para não ocultar resultados ao retornar à página.

## Operação web independente — 21/10/2026

- A operação manual ganhou preferências persistentes, cursos próprios, ocorrências
  de aula, presença e disponibilidade. A integração Kodland nasce desativada e
  só aparece nas telas Turmas, Aulas e Dados após ativação em Configurações.
- Cursos próprios têm CRUD, duplicação, arquivamento, módulos com quantidades
  diferentes de aulas e códigos derivados da estrutura real (`M7L1`). Ao salvar
  uma turma vinculada, as ocorrências são materializadas até o fim da turma ou
  por doze meses; cancelamento/remarcação não consome a sequência do curso.
- Atividades próprias seguem `atribuída → entregue → corrigida`, podem ser
  destinadas a todos ou a alunos selecionados e só entram nas pendências após
  uma entrega. Turmas com histórico financeiro/pedagógico não podem ser
  excluídas definitivamente: devem ser arquivadas.
- Acompanhamento abre em Atividades e Presença inclui grades das turmas próprias,
  inicialmente fechadas, com alunos ativos, datas reais no cabeçalho, código na
  célula, foco na última aula e registro dos quatro estados. Falta sem justificativa
  oferece somente o ícone do WhatsApp e mensagem editável com primeiro nome.
- O financeiro usa `manual_occurrences`: planejada/realizada é cobrada uma vez,
  cancelada/remarcada não é cobrada e snapshots recebidos continuam imutáveis.
  Quantidade ou presença de alunos não multiplica o valor.
- A tela Configurações reúne duração, pagamento, tarifa, mensagem, opt-in Kodland
  e disponibilidade; os horários livres exibidos já descontam aulas recorrentes.
- Dados e backup exporta/importa o esquema 3.0 com preferências, cursos,
  ocorrências, presença e disponibilidade, preservando leitura dos backups 1.0 e
  2.0. CSV de alunos e turmas tem prévia, validação antes de gravar, matrículas por
  e-mail e neutralização de fórmulas na exportação.
- A demo restaura todas as novas entidades apenas no navegador e não consulta
  Firebase/Kodland. CI dispara na branch `master`; seletor JSON tem nome acessível.
- Verificação local: typecheck, lint, 162 testes Vitest, cobertura, build e smoke
  Chromium. O smoke específico da jornada manual também passa sem requisições
  externas; executar `npm.cmd run web:e2e` para a suíte completa após mudanças.

- O Shell passou a manter uma área de página com altura mínima igual à janela.
  Resumo, Pagamentos, Turmas, Aulas, Acompanhamento, Dados e Administração
  marcam seu painel principal para ocupar o espaço restante quando há pouco
  conteúdo, sem limitar páginas que precisem crescer e rolar.

- Os links de Slides e Roteiro no modal compartilhado de materiais exibem
  ícones de download, preservando a abertura segura do recurso em nova aba.
- Ao abrir uma turma em Acompanhamento > Presença, a grade centraliza a última
  aula já ocorrida no horário de São Paulo. A roda do mouse navega
  horizontalmente para consultar aulas anteriores e próximas; nas
  extremidades, a rolagem vertical normal da página continua disponível.
- A mensagem de falta do WhatsApp usa blocos separados, código de aula no
  formato `M7.L4`, destaque compatível com WhatsApp para a gravação e o link
  isolado em sua própria linha. Os emojis 👋 e 🎥 reforçam a saudação e a
  gravação sem carregar o texto. A saudação usa somente o primeiro nome do
  aluno; o professor ainda pode editar antes do envio.

## Cronograma Kodland como fonte de verdade

- Confirmado diretamente na Kodland em 20/10/2026: `schedule_view` usa
  `timetable_time` para a ocorrência real. Na turma `PRM_BRA1919_SEG-19`, a
  aula global 30 (`M8.L2`) está em `2026-10-19T22:00:00Z` (19h em São Paulo).
  As gravações ficam em uma fonte separada do Backoffice,
  `zoom_recording/get_videos_by_student_group_id/{groupId}`, e devem ser
  anexadas pelo `lesson_id`, priorizando `s3_url` e depois `download_url`.

- Confirmado: nas turmas sincronizadas, datas, quantidade de aulas, horários
  e link de gravação devem ser determinados exclusivamente pelo cronograma da
  Kodland. A lista de presença apenas vincula o status de cada aluno à
  ocorrência já definida no cronograma.
- O parser da agenda preserva todas as listas de ocorrências devolvidas pela
  Kodland; não pode escolher uma lista curta (`items`) e ignorar `schedule`,
  que contém o cronograma completo.
- Quando a lista geral da turma divergir do calendário (por exemplo, após uma
  aula pulada), o calendário deve prevalecer no merge para data, horário e
  gravação da ocorrência.
- A agenda por turma deve percorrer as páginas de ocorrências: a resposta
  padrão da Kodland limita a lista a 30 aulas, embora o cronograma oficial da
  turma possa conter todas as 40 aulas do curso. Se a Kodland ignorar a página
  seguinte e repetir o mesmo conteúdo, a coleta para imediatamente.
- Algumas respostas colocam a primeira lista em `results` e o cronograma
  completo em `data.schedule`. O parser deve coletar listas conhecidas em
  todos os níveis relevantes, sem retornar ao encontrar a primeira delas.
- Como a forma do payload da Kodland varia, toda lista aninhada é candidata a
  cronograma; somente registros com data, número de aula ou código `Mx.Ly`
  são aceitos. Isso evita importar materiais e metadados como se fossem aulas.
- Confirmado: a rota de sincronização não pode reduzir a resposta da agenda ao
  primeiro `items`/`results`; em grupos como `PRM_BRA1919_SEG-19`, essa lista
  tem só 30 ocorrências, enquanto `data.schedule` contém o calendário oficial
  completo (incluindo M8.L2 em 19/10). Ela usa `kodlandLessonEntries` antes de
  paginar para preservar todas as ocorrências aninhadas.

## Dados e backup

- A tela prioriza três ações: sincronização completa em um cartão compacto,
  backup/restauração no mesmo painel e área de exclusão recolhida em “Opções
  avançadas”. Em telas pequenas, exportação e restauração ficam empilhadas.

## R15 — Turmas próprias e demo local

- A organização de turmas pessoais concentra busca e ações no cabeçalho para
  criar grupo e criar turma. Cada grupo é um quadro independente, como o de
  Turmas Kodland, e mostra configuração e lixeira; grupos com turmas mantêm a
  lixeira desabilitada para evitar exclusão em cascata. A lixeira da turma pede
  confirmação e remove também conteúdos e atividades próprias vinculadas,
  tanto no Firestore quanto na demonstração local.
- O cabeçalho de turmas pessoais fica antes das turmas Kodland e oferece busca
  por grupo, turma ou aluno, além de atalhos compactos para criação. A tarifa é
  configurada por turma; o modal da turma também controla se ela está ativa,
  sem apagar seu histórico ao desativar ou reativar.
- Turmas próprias/alunos ficam em coleções privadas Firestore; horários
  recorrentes múltiplos, tarifas com vigência, dia de recebimento por turma,
  conteúdo e atividades manuais compartilham o cálculo financeiro do Resumo.
- A tela de Turmas separa o agrupamento virtual **Turmas Kodland** (somente
  sincronização) de **Turmas pessoais**, organizadas por `manual_class_groups`.
  Cada turma concentra horários, alunos, tarifa e dia de recebimento; turmas
  pessoais legadas sem `group_id` ficam em “Sem grupo” até serem movidas.
- Turmas Kodland exibem o resumo financeiro diretamente nas linhas; a tarifa e
  o dia de recebimento de cada grupo são configurados pelo ícone de ajustes no
  cabeçalho, que abre a seleção dos grupos sem repetir o botão em cada linha.
- Cada turma Kodland também tem lixeira com confirmação. A exclusão é uma
  ocultação local persistente por `external_id`, evitando que a turma reapareça
  ao recarregar ou sincronizar no mesmo navegador sem apagar o histórico da
  plataforma.
- O modal de configuração financeira dos grupos Kodland usa formulário em duas
  colunas no desktop, rótulos com espaçamento consistente e ação alinhada; em
  telas estreitas, os campos voltam para uma coluna.
- As ações de cada turma Kodland ficam em um menu de três pontos com edição de
  nome e exclusão confirmada. O nome personalizado é persistido localmente por
  `external_id`, assim como a ocultação da turma.
- Os grupos pessoais seguem o mesmo padrão visual das Turmas Kodland: painel
  independente, linhas de turma com curso/status, horários, alunos e menu de
  ações. Somente Kodland mantém o botão de sincronização no cabeçalho.
- A configuração compartilhada das turmas Kodland também permite alterar o
  nome exibido do grupo. O rótulo e os nomes personalizados são persistidos no
  navegador; o botão de confirmação permanece apenas como “Salvar”.
- `/demo` usa os mesmos componentes de Turmas, Aulas e Correções com adaptador
  local em `demo-manual-adapter.ts`; o estado fictício persiste em
  `nexusclass.demo.v2` e é filtrado em `demo-storage.ts`. O seed inclui o
  grupo pessoal fictício “Turmas autônomas” e sua turma; grupos, alunos e
  turmas criados pelo visitante persistem e são restaurados juntos. Nenhuma
  ação manual da demo deve chamar Firebase ou Kodland.
- O backup privado v2 inclui registros manuais e aceita v1. Recebidos guardam
  snapshot; o backfill de recibos legados ocorre no primeiro acesso. A demo
  também congela pagamentos recebidos localmente.
- Verificação: 125 testes unitários, typecheck, lint, build e smoke Chromium
  da demo passaram; o smoke monitorou ausência de chamadas Firestore/Kodland.
  Smoke autenticado de Firestore ainda depende de uma conta de teste.

## Demonstração fiel para visitantes

Direção atual: entrada `/` abre login com botão “Entrar como visitante”.
Visitante e conta privada compartilham UI e cálculo de domínio; somente
persistência e permissões variam. Próximas tarefas independentes: entrada
(page/AuthForm/demo navigation) e cálculo financeiro compartilhado
(api/demo-snapshot/testes). Verificação final depende de ambas.

Dependências: adaptadores de conteúdo (Resumo/Pagamentos/Turmas/Aulas),
ShellFrame puro e conteúdo Correções/Dados são extrações independentes em
arquivos disjuntos. A integração `/demo` depende dessas três entregas;
validação e publicação dependem da integração. Critério: mesmas estruturas
e estilos privados, sem autenticação, telemetria ou chamadas de APIs na demo.

- [x] Reutilizar grade/resumo e financeiro reais com adaptadores locais, sem
  chamadas Firebase/Kodland; preservar comportamento privado padrão.
- [x] Substituir demo de CRUD manual por menu e telas reais (Resumo, Pagamentos,
  Turmas, Aulas, Correções, Dados e backup), com dados fictícios e ações locais.
  Remover Alunos separado; preservar identidade visual e modais.
- [x] Validar build/lint/testes e navegação na demo publicada; documentar o que
  é simulado, atualizar screenshot/README e sincronizar ao concluir.

- Confirmado: `/demo` usa ShellFrame e os conteúdos reais de todas as páginas,
  extraídos em `components/*-page.tsx`; wrappers privados preservam AuthGuard.
  `api.calculateDashboard` é o cálculo puro compartilhado com a conta privada.
  Não manter uma segunda implementação de regras financeiras na demo.
- Persistência visitante: `nexusclass.demo.v2` e notas `nexusclass.demo.note.*`.
  Restauração aceita somente ações permitidas, mantendo identidades/links do
  seed fictício; não monta AuthGuard, telemetria ou integrações privadas.
  Sincronização e materiais externos são simulados; arquivos pessoais e
  administração são indisponíveis. Entrada privada continua protegida.
- Confirmado localmente: build, typecheck e 105 testes; navegador verificou
  entrada visitante sem credenciais, filtros/correção, persistência após reload,
  reset, modais sem credenciais e recálculo financeiro. Screenshot sintético
  em `docs/images/nexusclass-demo.png`. Vercel `a0d2ced` publicado com sucesso;
  teste no domínio público confirmou login → Entrar como visitante → grade
  sem credenciais. Código entregue em `fbee0e4` + correção `a0d2ced`.
- Vercel `fbee0e4` falhou em TS7006 nos handlers opcionais de `Link` em
  ShellFrame e KodlandSummary, embora o build local tenha passado. Tipar
  eventos como `MouseEvent<HTMLAnchorElement>` explicitamente e verificar
  o build remoto, não inferir publicação pelo teste local.
- Causa da diferença confirmada: instalação local TypeScript 7.0.2 diverge do
  manifest 6.0.3. Para reproduzir Vercel, executar `npx --package=typescript@6.0.3
  tsc --noEmit -p <frontend/tsconfig.json>` fora do projeto (dentro dele o npx
  seleciona o binário local). Nenhuma dependência/versionamento foi alterado.

- O modal de log administrativo limita altura ao viewport e rola a tabela
  internamente, com cabeçalho das colunas fixo. Ao corrigir modais longos,
  considerar a regra global tardia `.modal-dialog { overflow: visible; }`:
  usar seletor específico e `min-height: 0` no conteúdo flex rolável.

## Correções — abertura externa restaurada

- A pedido do usuário, “Corrigir” voltou a abrir o link individual da Kodland
  em uma nova aba. Modal, navegação incorporada e seus estilos foram removidos.
  A atualização de correções continua usando as credenciais salvas.

- Teste real de login automático em 14/10 (Lucas, tarefa 110876): SSO com
  credenciais locais retornou sessão; middleware Learn aceita `token` e
  `refresh_token`, mas o iframe exibiu “Não é possível acessar a página”,
  inclusive após “Tentar novamente”. O plugin público `user-store` inicializa
  perfil/roles pelos cookies antes do middleware de tokens da URL; o iframe
  não recebeu a sessão da aba autenticada. A tentativa `bbbe4b2` foi retirada
  após falhar no teste. Não adicionar login por tokens como solução validada;
  é necessário suporte da Kodland ao bootstrap do perfil no contexto incorporado.


- O cabeçalho da grade exibe a última atualização bem-sucedida em horário de
  São Paulo. O instante é persistido por usuário em `sync_status/schedule`
  após sincronizações `schedule` ou `essential`; correções e falhas preservam
  a data anterior. Contas sem esse registro exibem “não registrada”.

- Teste real de 14/10 reproduziu Rafael (07/10, 20h) pendente após atualização,
  embora a Kodland exibisse relatório concluído. O código público do modal
  confirmou a fonte: `extra_lesson_reports/by_extra_lesson/{extra_lesson_id}/`
  e campo `outcome: completed`; consultar `extra_lesson_requests/{id}/` não
  verifica esse relatório. A sincronização passou a consultar o endpoint de
  relatório usando o ID da aula, separado do UUID da solicitação.
  Validado em produção após o deploy `a684618`: Atualizar grade promoveu Rafael
  de pendente para realizada sem intervenção manual; competência de novembro
  aumentou de R$ 495 para R$ 525. Typecheck, lint e 36 testes específicos passaram.

- A reconciliação de aulas extras também identifica a mesma ocorrência quando
  a Kodland troca o ID entre a agenda e a confirmação do aluno: prioriza o
  `request_id` e usa aluno + data + horário como contingência. Assim, uma
  extra marcada manualmente como pendente volta a ser promovida para realizada
  quando a plataforma a confirma.

- O atalho **Feriados** no cabeçalho abre um calendário mensal com feriados
  nacionais derivados localmente e feriados personalizados por usuário. Dias
  nacionais são somente leitura; o usuário pode criar ou remover seus próprios
  dias. Em competências abertas, aulas em feriado ficam fora da previsão sem
  alterar a agenda Kodland. A exceção `BILLABLE` permite contabilizar uma
  reposição; competências recebidas preservam o histórico.

- A sincronização completa em **Dados e backup** agora também carrega os
  materiais das aulas pendentes (slides, roteiros, tarefas em sala e lição de
  casa). A carga é dividida automaticamente em lotes de quatro aulas, com no
  máximo duas consultas detalhadas simultâneas, sem escrita na Kodland. Aulas
  cujo material já está `ready` ou `empty` são preservadas e não voltam a ser
  consultadas em sincronizações futuras.

- A sincronização completa da Kodland foi centralizada em **Dados e backup**.
  Resumo oferece apenas atualização leve da grade, Turmas atualiza turmas ou
  responsáveis e Correções atualiza somente pendências. A carga completa ainda
  é repartida: dados essenciais primeiro e correções por turma depois.

- O usuário pode optar por salvar as credenciais da Kodland neste navegador.
  O app cifra os dados com AES-GCM e os guarda em IndexedDB com chave WebCrypto
  não exportável, recuperando-os antes do gerenciador nativo de senhas. A senha
  não é enviada para Firestore, não fica em `localStorage` e não requer variável
  extra na Vercel; o aviso de sucesso confirma quando o navegador concluiu a
  gravação local.

- Para extras, um `completed: false` antigo da Kodland não anula mais evidência posterior no mesmo evento: status de realização, flag positiva ou gravação marcam a aula como realizada; cancelamento e reagendamento preservam a pendência.

- A reconciliação de extras só remove registros antigos quando todas as fontes necessárias responderam; falhas parciais preservam extras e a decisão manual de pendência. Cancelamentos e reagendamentos prevalecem sobre flags de conclusão obsoletas, e uma extra do dia atual só é contabilizada após seu horário final.

- A conciliação de extras atualiza uma pendência quando a agenda do aluno confirma a mesma ocorrência. Além do ID estável, ela usa aluno + data + horário apenas como contingência para IDs diferentes entre a grade e o perfil; reconhece campos de conclusão e status como `Conducted`, sem concluir aulas futuras pela data.

- A sincronização completa agora é uma ação única na grade: salva primeiro turmas, alunos, agenda e aulas e depois atualiza correções em lotes de uma turma, sem pedir novamente as credenciais. A atualização de grade é leve e específica. Para extras, a agenda do professor seleciona os alunos a consultar; extras pendentes sem decisão manual também são revisadas, evitando consultar todos os perfis.

- O cabeçalho exibe o atalho `Administração` exclusivamente para `ezeklobo.dev@gmail.com`, que também é o administrador proprietário inicial validado no servidor; `ADMIN_EMAILS` pode adicionar outros administradores. O painel `/admin` ocupa toda a largura disponível, lista contas Firebase (inclusive sem acesso registrado), mostra apenas o botão para abrir o modal de cadastro e permite remover contas comuns após confirmação. As rotas protegidas criam e removem a conta via Firebase Admin, sem expor credenciais no navegador; a própria conta em uso e a conta proprietária são bloqueadas contra remoção acidental, e a remoção preserva os registros de auditoria.

- O painel `/admin` monitora acessos do app web via rotas servidor autenticadas (`/api/audit` e `/api/admin/analytics`): registra sessões, último pulso ativo e visitas de página em coleções administrativas que não são expostas ao navegador. O acesso é restrito por `ADMIN_EMAILS` e exige `FIREBASE_SERVICE_ACCOUNT_JSON` no ambiente de servidor; consulte `docs/FIREBASE.md` antes de publicar.

- Administração também oferece um log por usuário: cada visita de página registra entrada, última atividade e tempo ativo em `admin_page_visits`; o modal “Ver log” apresenta essas ocorrências no período selecionado. O tempo considera apenas a página em primeiro plano e é aproximado pelos pulsos periódicos.

- A navegação web tem uma única fonte de verdade em `frontend/src/lib/routes.ts`: o rótulo do menu também alimenta o título do topo. A antiga divergência de Resumo/Sua rotina e Dados/Seus dados foi removida; a área de dados está nomeada `Dados e backup`.

- O NexusClass possui um tutorial “Como usar” em Resumo, Pagamentos, Turmas, Aulas, Correções e Dados. A abertura é exclusivamente manual pelo botão do cabeçalho, inclusive em primeiro acesso ou após atualizar versões. O assistente inicial também deixou de ser montado no Shell para evitar outro guia automático. O progresso dos roteiros abertos manualmente continua salvo por usuário no Firestore.
- Atualizar Turmas executa `essential` e depois `profiles`, antes de recarregar os alunos. A etapa de perfis consulta o backoffice e grava contatos do aluno e do responsável, preservando valores anteriores quando a resposta omite campos. O parser mantém os contatos aninhados do responsável separados dos contatos do aluno.
- Incidente de isolamento de credenciais: o cofre Kodland anteriormente tinha uma entrada global por navegador. Agora grava/lê `kodland:{firebaseUid}`, ignora o registro legado global e não usa fallback automático do gerenciador de senhas. Dados e backup deixou de recuperar o username global de localStorage. AuthGuard limpa/remonta a tela ao trocar de usuário; sync rejeita respostas de outra sessão e syncAll verifica a conta entre etapas. Credenciais antigas precisam ser informadas novamente em cada conta. Dados já importados incorretamente não foram apagados.
- Referência de produção `53098be3-0a76-41e3-856d-9b367a088110`: logs Vercel confirmam login bem-sucedido e 3 turmas; a falha real era `material_denied` antes do catálogo, ao solicitar uma turma antiga fora da conta Kodland atual. `syncAll` limita materiais aos `group_ids` ativos retornados por `essential`. Erros `material_not_authorized` agora distinguem permissão de material de credenciais inválidas; teste de regressão cobre registros remanescentes de outra conta sem consultá-los ou apagá-los.
- O cabecalho nao exibe mais “Painel pessoal” nem saudacao duplicada: titulo da pagina fica centralizado e o perfil compacto permanece no canto direito.
- Grade, Correcoes e Turmas usam o mesmo fluxo de sincronizacao: o e-mail e lembrado no navegador; apos sucesso, o app guarda usuario e senha em um cofre AES-GCM local no IndexedDB e oferece tambem ao gerenciador de senhas nativo. Ao reabrir qualquer modal, recupera automaticamente a credencial local. A senha nunca e salva no localStorage nem no Firebase; em falha, ela permanece no formulario para nova tentativa. O snapshot e escrito em lotes de ate 400 operacoes para nao exceder o limite do Firestore. A Kodland retorna 403 para credenciais recusadas, tratado como erro de usuario/senha invalida.
- As aulas extras na grade distinguem apenas pendente e realizada; uma aula futura sempre permanece pendente ate sua data, mesmo que a API a marque prematuramente como concluida. Uma aula realizada (por status, gravacao ou confirmacao manual) compoe o extrato e usa borda roxa, distinta do azul das aulas de turma. O card extra abre um modal para o professor marcar Pendente ou Realizada; essa decisao manual e preservada nas proximas sincronizacoes.
- Os indicadores de Turmas, Alunos e Correcoes pendentes no resumo usam formato compacto em linha para priorizar a grade semanal.
- Em desktop, o resumo reduz os espacamentos verticais e a altura do carrossel para manter grade e competencias na mesma tela quando houver espaco suficiente; telas menores preservam a rolagem normal.
- Em `/classes`, a tela exibe somente as turmas sincronizadas da Kodland; o acordeao mostra o nome da turma e a quantidade de alunos ativos. Considera-se ativo somente o aluno com status `Admitted`/`Admitido`; expulsos, trancados, desligados e estados desconhecidos ficam fora da contagem e do ranking. A lista e ordenada pela pontuacao de atividades, com posicao e pontos. Os dados de progresso, responsavel e atalhos de contato/perfil ficam no modal individual acionado pelo aluno.
- Em `/corrections`, o filtro Turmas lista todas as pendencias agrupadas por turma; Alunos e Aulas preservam a turma como primeiro nivel e subdividem internamente por aluno ou por aula.
- Em `/corrections`, cada turma agora e uma secao visual propria, com contador de pendencias; os cartoes separam aluno/status, aula, atividade e acoes compactas para manter a leitura uniforme.
- Em `/corrections`, as turmas iniciam recolhidas. O atalho Corrigir usa o link individual `learn.kodland.org/.../task/{tarefa}/check/{aluno}` quando a Kodland nao entrega um URL especifico no snapshot.
- Em `/corrections`, o botao “Atualizar correcoes” pede a senha temporaria, usa o e-mail lembrado no navegador, sincroniza o snapshot pedagogico e recarrega as pendencias.
- O modal de materiais nao repete o identificador da aula no topo. Todos os modais usam icone de fechar acessivel; na aba Alunos, “Abrir na plataforma” fica centralizado ao final.
- O modal de cada aula tem o icone de anotacao: ele abre uma folha privada por aula para salvar observacoes e resumos do roteiro no namespace Firebase do professor.
- O modal de uma turma na grade alterna entre Aula e Alunos. A aba Alunos mostra apenas alunos ativos daquela turma, ordenados pelos pontos atuais do resumo de progresso sincronizado.
- No modal da grade, as setas, o acesso aos alunos e o indicador Hoje, Passada ou Proxima ficam em uma unica faixa. Na tela de alunos, o indicador central vira um atalho para voltar ao conteudo da aula. Quando a aula exibida diverge da programada para a semana, o titulo principal fica laranja e o centro da faixa exibe “Voltar para a aula atual”, sem aviso adicional.
- As duas opcoes desse modal usam a mesma altura e rolagem interna. Aula oferece “Abrir na plataforma”; Alunos oferece o atalho direto para a turma e seus alunos na plataforma.
- R9 foi validada localmente com typecheck, 41 testes Vitest, lint, build e os dois smoke tests Chromium das rotas privadas. A verificacao visual com dados reais ainda exige uma sessao Firebase autenticada apos sincronizacao.
- Em `/lessons`, as aulas sincronizadas e os cursos importados agora sao exibidos em secoes por modulo; a ordem do catalogo e preservada dentro de cada modulo e aulas sem identificacao de modulo ficam no final.
- Em `/lessons`, o historico financeiro manual, seus filtros e o cadastro manual de aula extra foram removidos; a tela concentra cursos e materiais sincronizados/importados.
- Em `/payments`, cada competencia mensal abre um modal de extrato com totais, separacao entre aulas normais e extras e todos os lancamentos que compoem o valor; confirmacao e estorno permanecem no mesmo modal.
- No resumo, os destaques de pagamento anterior/proximo foram substituidos pelo carrossel de competencias mensais; ele centraliza a proxima competencia, permite navegar por setas, arraste e rolagem, e nao exibe a acao “Ver completo”.
- O carrossel de competencias no resumo tem um icone de visibilidade no canto superior direito; ele oculta ou reexibe os dados financeiros e preserva essa preferencia no navegador.
- Em `/payments`, as competencias mensais usam carrossel lateral: o proximo pagamento inicia centralizado, os vizinhos ficam nas laterais e as setas movem o foco. O cartao central abre o extrato; valor e status ficam na mesma linha.
- Nas competencias mensais do resumo e de `/payments`, as etiquetas Previsto, Vence hoje e Em atraso abrem as opcoes para marcar o pagamento como Pago ou Em atraso. A escolha e persistida no documento financeiro do professor; na ausencia de escolha manual, o status continua sendo calculado pela data de vencimento.
- Em `/payments`, os cards separados de pagamento anterior/proximo foram removidos; o carrossel e a unica visao de navegacao por competencias.
- Em `/payments`, o carrossel tambem aceita arraste horizontal. Cada cartao mostra mes/data de vencimento, status, valor, numero de aulas e atalho centralizado para o extrato; `Ver completo` alterna para a lista de todas as competencias.
- O carrossel de pagamentos tambem responde ao scroll do mouse e anima o deslocamento dos cartoes; o titulo acima dele acompanha o mes da competencia central.
- O extrato permite classificar aulas normais como contabilizaveis, substituicao, feriado ou cancelada. A classificacao e preservada por aula sincronizada ou por previsao recorrente e recalcula a competencia; pagamentos recebidos ficam protegidos contra essas alteracoes.
- Os destaques Anterior e Proximo no resumo abrem o mesmo extrato gerenciavel de `/payments`: ele permite alterar o status financeiro e adicionar aula extra ao mes da competencia, atualizando o total apos salvar.
- Os cartoes do carrossel nao iniciam mais o gesto de arraste ao receber um clique; assim, `Abrir extrato` abre o modal de forma confiavel, enquanto setas, scroll e a area livre do carrossel permanecem para navegacao.
- Na grade do resumo, blocos de disponibilidade voltaram a abrir um modal compacto com o intervalo cadastrado; o modal de materiais continua restrito a aulas/turmas.
- Na grade semanal, disponibilidade e deduplicada por dia/intervalo e removida dos trechos ocupados por aulas ou extras; periodos livres restantes continuam visiveis.
- Em `/lessons`, turmas do mesmo `course_id` compartilham um unico cartao e as aulas sao deduplicadas pelo indice global; o modal combina os materiais presentes. O catalogo de importacao e consultado no servidor e nao expoe os IDs dos cursos.

- A sincronização pedagógica materializa todas as aulas do catálogo de cada curso por turma e salva tarefas em sala, lições de casa, slides e roteiros; as consultas de detalhes são limitadas globalmente a duas simultâneas.

- A persistência identifica cada aula pelo par turma+aula, preserva materiais já obtidos quando uma consulta pontual falha e não substitui horários disponíveis ou extras se a origem não estiver acessível.

- A agenda (extras e disponibilidade) é sincronizada antes da importação detalhada dos materiais do curso para impedir que consultas extensas interfiram na grade semanal.

- Em `/lessons`, cada aula abre um modal sob demanda com tarefas em sala, lição de casa, slides e roteiro; a lista mantém apenas identificação e o atalho “Ver materiais”.

- A grade usa o índice global (posição 1-based no catálogo do curso) separado do número local da aula dentro do módulo; assim, uma ocorrência M7L28 associa à 28ª aula do curso, cujo título pedagógico pode ser M7.L4.

- O modal de materiais é compartilhado entre a grade e `/lessons`. A sincronização numera o catálogo em ordem global, extrai o índice dos eventos de cronograma e preserva o código local MxLy no título; a grade associa por índice global, ID ou título e usa data/horário como apoio. O seletor fica como contingência somente quando o cronograma não traz vínculo.

- O resumo permite abrir os blocos azuis de turma em um modal com turma, módulo, aula e atalhos para slides, roteiro, atividade e aula. A tela `/lessons` lista as aulas sincronizadas agrupadas por curso e turma.

- A sincronização pedagógica importa grupos, alunos, revisões e aulas no Firestore.
- Materiais de aula são enriquecidos pelo catálogo do curso: apresentação e roteiro vêm de `materials?lesson=...`; atividade de casa vem de `tasks/get_tasks_list?lesson=...&is_hw=true`.
- A tela `/classes` mantém turmas em acordeão e mostra links da aula anterior e próxima quando o snapshot contém os URLs.
- O resumo mostra a agenda semanal com início e término; há navegação entre semanas. As extras consultam o cronograma canônico do professor (`get_teacher_extra_lessons_timetable`) para a semana anterior, atual e duas seguintes, inclusive eventos ISO com `start` e `end`, sem efetuar escrita na Kodland.
- Na grade semanal, o dia atual recebe borda azul e o indicador “Hoje” no cabeçalho para facilitar a orientação visual.
- Validação local executada: `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run lint` e `npm.cmd run build` em `frontend`.
- O payload real das extras usa `extra_lesson_id`, `student_full_name`, `start_time` e `end_time` em UTC; o importador converte os horários para São Paulo. Os eventos visuais `start/end/title` eram uma transformação da interface, não o contrato da API.
- Próximo passo operacional: publicar e sincronizar novamente; validar a grade de quarta-feira para Lucas Martin e Rafael Coppola. O usuário autorizou acionar a sincronização com os campos preenchidos no navegador.

- O guia "Como funciona?" de Resumo e Pagamentos foi atualizado para a versão 3: explicações curtas acompanhadas de tópicos objetivos, inspirados no padrão consultivo do SGPI. A etapa da lista completa agora explica corretamente que ela já está aberta e que o botão alterna para o carrossel.
- O destaque das competências usa o carrossel como foco visual, evitando que a moldura termine antes dos cartões. Os modais de aula e extrato passaram a oferecer uma seção expansível “Como usar”, com orientações pontuadas.

- R13 mantém as atualizações específicas leves: Correções continua com ação própria e responsáveis podem ser atualizados explicitamente em Turmas. Já a ação **Sincronizar tudo** em Dados e backup complementa a carga com os materiais pendentes, em lotes seguros; o modal sob demanda permanece como contingência para uma aula que tenha falhado.
- Cada aula salva o `source_lesson_id` original da Kodland além do ID Firestore composto. Materiais e status financeiro existentes são preservados em uma sincronização leve e uma falha posterior não remove links já carregados.
- A rota limita a concorrência, aplica timeout por chamada, repete somente erros transitórios e devolve uma referência rastreável ao exceder o orçamento. A gravação mantém um marcador `sync_status/kodland` por usuário e só marca conclusão após os lotes; os dados novos são gravados antes das exclusões seguras.
- R13 foi validada localmente com typecheck, lint, 75 testes Vitest, build e diff check. A validação operacional em uma conta Kodland maior e a confirmação dos limites Vercel permanecem pendentes de acesso autorizado; por isso não há `maxDuration` fixado no código.
- A persistência da sincronização deduplica grupos, alunos, aulas, extras, disponibilidade e correções pelo ID do documento antes de montar cada lote Firestore; isso evita que um mesmo documento apareça duas vezes no batch. O commit tem uma repetição segura para falhas transitórias e o erro exibido agora diferencia permissão, indisponibilidade e incompatibilidade dos dados sem expor conteúdo sensível.
- Antes de cada escrita Kodland, campos `undefined` são removidos recursivamente do payload. Isso protege contas cujo retorno não contém algum campo opcional, pois o Firestore rejeita `undefined` como argumento inválido.
- Quando os materiais de uma aula ainda não foram carregados, o modal apresenta as credenciais em um painel próprio de coluna única e usa a classe visual padrão de campos (`input`); isso evita o layout em duas colunas e o fundo branco dos controles nativos.
- Em Turmas, cada acordeão mostra o nome/identificador da turma, a quantidade de alunos ativos e uma segunda linha com o curso associado, facilitando distinguir turmas semelhantes.
- Os grupos pessoais agora usam o mesmo padrão visual dos cartões Kodland, com menu de três pontos para editar/excluir turma; o grupo Kodland mantém sincronização, configuração financeira compartilhada e ganhou lixeira no cabeçalho com confirmação para ocultar suas turmas localmente.
- Em Aulas, o catálogo agora reúne cursos Kodland e cursos manuais em uma única seção. O botão Criar novo curso gera módulos e aulas e permite cadastrar, por aula, atividades, roteiro, slides e lição de casa; dados manuais persistem no modo visitante e no Firestore autenticado.
- Em Correções, a ação de atualização usa apenas o ícone de sincronização, com tooltip, aria-label e animação durante o carregamento para manter o cabeçalho compacto.
- Os cartões de grupos pessoais seguem o cabeçalho Kodland: título em 1,1rem, resumo de turmas/alunos alinhado à direita e menu de turma com z-index elevado para sobrepor os cartões vizinhos.
- Os ícones de atualização agora têm largura/altura fixas de 42px e não encolhem em layouts flexíveis ou telas estreitas, mantendo o padrão visual da tela Turmas.
- O painel de turmas pessoais não exibe mais o convite para cadastrar a primeira turma quando já existem turmas Kodland sincronizadas; durante o carregamento da Kodland o convite também não pisca na tela.
- Avisos de sucesso/status (`.notice`) agora são toasts temporários fixos no canto inferior direito, com animação e responsividade, sem deslocar os painéis. O aviso equivalente da demonstração usa o mesmo padrão; erros de validação continuam inline junto ao formulário.
- A antiga tela Correções foi renomeada para Acompanhamento. Ela abre por padrão na aba Atividades; Presença mantém o filtro inicial Alunos que faltaram, oferece abas Todos/Presentes, prepara uma mensagem editável antes de abrir o WhatsApp e continua acessível pelo seletor do cabeçalho. A sincronização tenta os endpoints de presença da Kodland por aliases (`attendance`, `attendance_history`, `students_attendance`) e salva a coleção `kodland_attendance`; os nomes exatos do endpoint precisam ser confirmados com uma resposta real da conta Kodland.
- A presença aceita respostas planas e agrupadas por aluno (`students`, `attendance_data`, `student_attendance` etc.). Estados `UNEXCUSED`, `UNJUSTIFIED`, `NOT_PRESENT`, `NOT_ATTENDED` e flags booleanas de ausência são normalizados como `ABSENT`; estados com justificativa explícita continuam `EXCUSED`, para que o filtro padrão mostre faltas não justificadas da Kodland.
- Confirmado no navegador: a grade oficial da Kodland obtém a presença em `student_groups/{groupId}/get_students_main_data`, dentro de `progress_info[].lessons_data[].attendance_status`; os códigos são `0=ausente`, `1=justificado`, `2=presente` e `9=não marcado`. A sincronização usa essa fonte como fallback/principal e, após o deploy `52da515`, a tela Acompanhamento exibiu 73 registros reais, incluindo faltas e links de aviso/gravação.
- Em Acompanhamento > Presença, as turmas iniciam recolhidas e mostram somente alunos ativos. Cada turma usa uma grade compacta com a data da aula no cabeçalho compartilhado e o código local (por exemplo, `M7L3`) dentro de cada bloco colorido. O código local vem exclusivamente da aula correspondente no catálogo/cronograma sincronizado, sem supor uma quantidade fixa de aulas por módulo; quando não há associação confiável, a interface mostra `Aula` em vez de inventar o índice. Quando a presença não traz data, a interface a recupera dessa mesma aula no calendário. Todas as linhas se movem juntas em uma única rolagem horizontal, e mudanças de módulo recebem separação lateral. O filtro padrão seleciona alunos com falta sem esconder as demais aulas; cor, legenda e hover comunicam a situação. Cada bloco vermelho abre um modal com mensagem editável sobre aquela aula e inclui o link direto da gravação quando disponível, usando a plataforma Kodland como alternativa.
- O cabeçalho principal separa o título da página do bloco de ações em colunas proporcionais, evitando sobreposição com Feriados, Administração, Como usar e perfil. Entre 721 e 900 px ele organiza título e ações em duas linhas; em telas menores aproveita a largura liberada pelo menu inferior. Validado com lint, typecheck e `git diff --check`.
- O cabeçalho interno de Acompanhamento reúne resumo, abas Presença/Atividades, busca e atualização em uma única barra. A busca ocupa o espaço restante no desktop e quebra como uma linha completa em larguras intermediárias; o botão de atualização permanece quadrado também no celular.
- As datas de Acompanhamento > Presença usam primeiro a aula correspondente no cronograma e, somente sem uma ocorrência datada, recorrem ao registro de presença. Quando a Kodland omite a data, a interface usa a ocorrência datada mais próxima, a próxima aula ou o início da turma como âncora semanal e desloca pelo `course_index` global real; não presume quantidade fixa de aulas por módulo. A demonstração fornece os grupos ao mesmo resolvedor. Verificado no Chromium: cada cabeçalho exibiu `dd/mm` e nenhum mostrou “Sem data”.
- O cofre local de credenciais recebe usuário e senha diretamente após uma sincronização bem-sucedida. Antes, os campos já estavam `disabled` e por isso eram omitidos pelo `FormData`, impedindo qualquer gravação; durante a sincronização agora ficam somente leitura. O cofre continua em IndexedDB com AES-GCM e chave não exportável, sem senha em `localStorage` ou Firebase.
- A grade de presença usa o `lesson_id` numérico da Kodland somente para localizar o `course_index` global correspondente no catálogo e calcula o número local pela posição real da aula dentro do módulo (por exemplo, índices globais 25–28 do módulo 7 → `M7L1`–`M7L4`). Um código `MxLy` vindo da presença só é contingência quando não há associação com o catálogo; na sincronização, a posição dentro de `lessons_data` prevalece, sem assumir quatro aulas por módulo.
- Em Acompanhamento > Presença, o cronograma é a fonte canônica da ocorrência: a grade cria suas colunas a partir de todas as aulas datadas da agenda, com data, horário e gravação do calendário, incluindo encontros futuros. A lista de presença só fornece o status de cada aluno. A sincronização de Acompanhamento atualiza também o cronograma da turma e anexa cada registro à aula correspondente antes de salvar; datas ou gravações vindas da presença são apenas contingência.
- Na junção entre presença e cronograma, um título genérico `Aula` do calendário
  não pode apagar o código `Mx.Ly` obtido de `progress_info[].lessons_data`.
  A grade vincula essa amostra à coluna agendada por ID/índice global: a data e
  o horário continuam vindo do cronograma, enquanto módulo e aula local vêm da
  estrutura real do curso, sem presumir quantidade fixa por módulo.
- Confirmado diretamente nas três turmas reais em 21/10/2026: o cronograma
  alterna o `M` latino (U+004D) e o `М` cirílico (U+041C) nos títulos das
  aulas. O parser aceita ambos e normaliza a exibição para `M7L4`; sem isso,
  títulos como `М10.L4` eram exibidos como `Aula`, sobretudo em aulas futuras.
- A revisão responsiva de 21/10/2026 mantém as seis áreas visíveis na barra
  inferior em 390 px, com rótulos móveis compactos, suporte à safe area e sem
  rolagem horizontal da página. A navegação expõe `aria-current`, oferece o
  atalho “Pular para o conteúdo” e respeita `prefers-reduced-motion`; botões de
  menu de turma têm área de toque maior e o seletor de backup possui rótulo.
- O login oferece recuperação de senha por e-mail com resposta que não revela
  se a conta existe. A tela também diferencia e-mail inválido, excesso de
  tentativas e falha de rede.
- A persistência da sincronização combina operações compatíveis, usa índices
  em memória para localizar alunos/aulas anteriores e envia até três lotes
  Firestore independentes em paralelo, preservando o limite de 400 operações e
  a repetição única em falha. Validação atual: typecheck, lint, 157 testes
  Vitest, build e 7 testes Chromium, inclusive auditoria em 1440x900 e 390x844.

- Para investigações transversais em `frontend/src`, execute `npm run codex:graph:generate` na raiz e consulte com `npm run codex:graph -- <arquivo-ou-caminho>`; o índice local fica em `.codex/graph/` e é ignorado pelo Git. Ele cobre apenas imports estáticos TypeScript/TSX: confirme impacto no código e mantenha `rg` para texto, fluxos dinâmicos, Firebase, APIs e regras de negócio.

- Acompanhamento > Atividades mantém Lista como padrão e oferece Compacto, uma grade por turma com aluno fixo e colunas de aula/atividade. O modelo puro cobre pendências Kodland e próprias, inclusive células vazias de alunos ativos; o smoke Chromium da demo alterna os dois modos e confirma que o fluxo visitante não faz chamadas Firebase/Kodland. Validação em 21/10/2026: typecheck, lint, 158 testes Vitest, build, smoke Playwright e `git diff --check` passam.
- Em Acompanhamento > Atividades, tanto a grade compacta quanto a lista resolvem o índice global da atividade contra o catálogo real da turma e exibem o código local, como `M7L1`, em vez de `Aula 28`. A resolução prioriza IDs e `course_index` e calcula a posição dentro do módulo sem assumir uma quantidade fixa de aulas.
- Na grade compacta de Atividades, passar o mouse ou focar o botão de correção exibe imediatamente um tooltip próprio contendo somente o nome da atividade. O nome do aluno permanece no `aria-label` para preservar o contexto acessível, mas não aparece no tooltip visual.
- Configurações foi reorganizada em seções visuais para padrões das aulas, integração, mensagem de ausência e disponibilidade. Campos numéricos ficaram compactos e ganharam unidades, variáveis da mensagem aparecem como tokens, a Kodland usa um toggle descritivo e a disponibilidade ocupa a largura completa com rótulos explícitos para dia/início/fim. O layout foi conferido na demonstração local em desktop.
- A barra “Salvar configurações” fica no final da página, depois da disponibilidade semanal, e continua enviando o formulário de preferências pelo atributo `form`.
- O administrador cadastra cada nova conta com um nick único de 3 a 30 caracteres. O login aceita nick ou e-mail e resolve o nick por um índice de servidor não acessível pelas regras do cliente. A redefinição de senha permanece disponível e solicita o e-mail, pois o Firebase envia o link para esse endereço. Remover uma conta também remove seu índice de nick.

- Pagamentos mantém altura estável ao alternar barras/linhas/rosca, com controles laterais e tooltips preservados. Competências mensais voltou para baixo dos gráficos, com carrossel completo. Em desktop largo há um gráfico complementar ao lado (composição anual ou evolução mensal); no celular ele fica oculto. Cartões de resumo compactados para altura mínima de 92px. Validação: typecheck, lint e 15 cenários Chromium de interface, incluindo estabilidade da altura e navegação de competências.

## Histórico incorporado de origin/master (até 61c827a)

## Carrossel financeiro no Resumo — 05/11/2026

- Modo Kodland browser mantém KodlandSummary e carrega dashboard financeiro separadamente, usando snapshot Kodland local e configurações/lançamentos financeiros remotos. Timeout e falha isolados com opção de tentar novamente, sem bloquear agenda. Atualização essential/schedule refaz leitura financeira. O financeiro não funciona inteiramente offline; valores oficiais e lançamentos próprios continuam remotos.

## Turmas unificadas — 04/11/2026

- /classes reaproveita CorrectionsContent com aba inicial Alunos (ClassesContent), seguida de Atividades e Presença; /corrections permanece compatível com links e notificações existentes. Shell oculta acesso duplicado e destaca Turmas na rota antiga. Demo também inclui as três abas.

## Diagnóstico Vercel — 03/11/2026

- Deploy de 5fc3646 falhou com TS7006 em shell.tsx: callback do link Configurações sem tipo de evento. Produção ainda estava em 163a902, portanto não continha a correção de atualização de turmas. Callback agora tipado MouseEvent<HTMLAnchorElement>.
- Build local e 417 testes passaram. Sem erros/logs de sync na janela recente consultada (20min); ausência de logs não comprova sincronização. Host de acesso ao navegador indisponível nesta sessão, impedindo teste autenticado com Kodland real.

## Lista de notificações — 04/11/2026

- Sino mostra novidades e casos em uma única lista, pendências primeiro e casos anteriores identificados; sem abas ou filtro. Cada linha abre o caso e mantém leitura/confirmar contato. Cabeçalho mantém atualizar/configurar/fechar acessíveis.

## Atualização da lista de turmas — 03/11/2026

- ClassesContent escuta conclusão de sync essential/schedule e recarrega; atualização manual não depende mais de segunda consulta de perfis, exibindo turmas após essential. Modo Firebase também emite evento após gravação confirmada. A API rejeita resposta Kodland sem results em vez de interpretá-la como lista vazia. Não houve consulta à conta real, logo outras causas dependem da resposta observada em produção.

## Materiais na sincronização total — 03/11/2026

- syncAll em modo browser consulta materiais pendentes em lotes com as credenciais da operação e guarda links no IndexedDB; mantém materiais existentes e não exige gravação Firestore. Falha interrompe a operação, preservando lotes já salvos para retomada. A tela individual ainda oferece credenciais para aulas pendentes. Teste kodland-browser-sync cobre carga e reutilização; serviços reais não verificados.

## Alertas da última aula e cache de notificações — 03/11/2026

- Usuário relatou ausência de faltas/nenhuma atividade no sino. Identificados: reconciliação dependia de commits Firebase; bloqueio global por turma incompleta; presença/progresso com IDs distintos; classificação só após abrir material; datas/horários curriculares esparsos e opcionais undefined recusados pelo Firestore.
- student-notification-source usa cobertura por categoria/turma; browser calcula a partir de coleções confirmadas e fonte manual opcional/cache6h/timeout3s; cloud aceita turmas saudáveis em snapshot parcial. Não reconciliar vazio fora da cobertura. IDs canônicos ligam presença/progresso; campos de contato ausentes viram strings vazias. Âncoras de calendário impedem alertar aula antiga como última.
- kodland-notification-calendar reutiliza horário semanal apenas se âncoras datadas concordam, com tratamento da meia-noite. Regras Kodland de falta/aula limitadas à última ocorrência encerrada; casa mantém prazos anteriores. Datas iniciais/ativação/tolerância mantidas.
- Dep. materials em kodland-sync-policy/hook carrega classificação da última aula pending/error, máximo2tentativas e sem arquivos grandes. syncBrowser manual hidrata última aula; getters de materiais notificam alterações. Inventário confirmado verifica todos os itens de aula, sem bloquear por extras desconhecidos nem tratar unknown de atividade obrigatória como missing.
- notificationCache opcional em IndexedDB guarda shadow de regras confirmadas/histórico conhecido. createStudentNotificationStore envolve remoto: casos derivados em browser não aguardam Firebase; markRead local não confirma; confirmação de contato exige commit remoto (cria caso cache-only validado quando necessário). Cache normal/cloud prévio preserva confirmações ao adotar modo navegador. Remoto continua verdade para novas configurações/confirmar contato.
- Reconcile canônico migra confirmação inequívoca da mesma ocorrência; DTOs removem undefined antes de Firestore. Testes de cache/quota/UID/cobertura/última aula/inventário/horários/migração e fluxos mobile; novidade2026110301; docs/STUDENT_NOTIFICATIONS.md e docs/KODLAND_BROWSER_CACHE.md.

- Validação:415 testes unitários/65arquivos;9E2E de notificações/mensagens/sync no celular e desktop;lint e build com TypeScript aprovados. Firebase/Kodland privados e deploy não verificados.


## Navegação móvel e novidades no sino — 01/11/2026

- ShellFrame remove Mais/modal e inclui as6rotas principais na barra móvel horizontal nativa (pan-x/overflow), com sugestão visual parcial da próxima opção. useLayoutEffect revela itemativo antes de pintar, inclusive entrada direta/recarga de Tarefas; desktop mantém menu vertical. Configurações agora é engrenagem44px no cabeçalho, sem duplicação lateral.
- Administração removida do cabeçalho e inserida no menu de Configurações para a mesma conta principal já autorizada na interface; link continua acessível no fallback sem preferências. Guardas de autorização dos endpoints administrativos preservadas. .settings-tabs separa tablist do link, mantendo grade mobile.
- ReleaseNotesProvider monta no ShellFrame porUID, inclusive demo; sem Sparkles/botão separado e sem autoabrir ao entrar. Uma entrada agregada de novidades aparece no sino, soma1pendência se houver versõesnão lidas e pode ser consultada no Histórico após leitura. Clique fecha dropdown e abre Modal; fechar/atalho marca cursor existente e devolve foco ao sino, sem alterar confirmações pedagógicas.
- Nota2026110101, docs/RELEASE_NOTES.md e docs/STUDENT_NOTIFICATIONS.md atualizados. Testes antigos migrados da ação Mais para links reais; mobile-navigation.spec envia touchStart/Move/End nativos viaCDP em320/390px e valida itemativo inteiro após recarga. FullPage screenshot pode alterar posição horizontal de elementos fixos; screenshot viewport e DOM bounds confirmam posição real.
- Validação:401unitários/63arquivos;35E2E distintos de swipe/novidades/notificações/layout/turmas/cursos/presença, lint/typecheck/build. Rodar Playwright com servidor gerenciado127.0.0.1; servidor manual localhost reutilizado deixou HMR/hidratação parada nos testes, resolvido encerrando somente processos de teste/servidor próprios e retomando configuração original. Serviços reais e deploy não verificados.


## Política de armazenamento administrativa — 01/11/2026

- Usuário removeu escolha/avisos de armazenamento do fluxo comum. DataContent sincroniza sem checkbox, sucesso técnico ou banner; componente KodlandBrowserNotice removido. Nota2026103110 removida porque instruía opção que deixou de existir; sem nova novidade global para configuração administrativa.
- Administração → Sincronização define browser/firebase para todos; padrão browser. /api/kodland/policy GET exige sessão, PUT assertAdministrator. Documento global app_settings/kodland_sync via AdminSDK; sem permissão de escrita cliente. Cache servidor60s/cliente60s porUID, fallbackúltimapolíticaválida local oubrowser;401/403 não viram sucesso. Admin confirma gravação real; falhasquota informadas somente no painel administrativo.
- syncAll fixa política no começo da sequência; sync manual/automático resolve política sem opção de usuário. Node/tooling permanece adapterFirebase sem janela de browser. Transição inicial via requestparcial faz core e hidrata presença uma vez por turma para não ocultar dados ao ativar cache. Cloud refresh confirmado espelha cache ainda ativo sem novo fetch; syncAll completo desativa cache quando retorna aoFirebase.
- Próximas referências: kodland-storage-policy.ts, api/kodland/policy/route.ts, kodland-storage-admin.tsx. Propagação até2min com serviço disponível; política histórica pode permanecer durante indisponibilidade. Configuração padrão não exige gravação quando Firebase está sem quota.
- Validação:400unitários/63arquivos,11E2E de modal/dados/novidades/IndexedDB, lint/typecheck/build aprovados. Autorização de política, falha de gravação sem falso sucesso, cache/fallback/401/trocaUID, bootstrap automático e espelhamento confirmado cobertos. Deploy e alteração real da configuração não confirmados.


## Modo local emergencial Kodland — 31/10/2026

- Usuário relatou quota Firestore esgotada e pediu atualização sem gravação remota. Opção Salvar somente neste navegador no modal usa IndexedDB nexusclass-kodland-v1/accounts por UID, sem credenciais/tokens, confirmado em transaction.oncomplete. Fonte ativa persiste após recarga; falha aborta e preserva snapshot anterior.
- sync/syncAll locais consultam backend autorizado e não usam filas/leituras/gravações de dados Firestore. Web Lock local independente evita aguardar commit Firebase travado. Core+corrections por turma; materiais apenas ao abrir, URLs/metadados no cache; sem importação de folha no modo local. Cadências anteriores reutilizam controle e dados locais.
- API getters Kodland leem cópia ativa; Resumo mostra agenda sem inventar financeiro, Turmas/Aulas/Acompanhamento não aguardam dados próprios indisponíveis. Configurações/data tem recuperação mesmo com preferências Firebase pendentes/falhas; cartão sync real não depende de preferências carregadas. Banner global informa dados só neste navegador.
- Config/admin/login/tarefas/notas/confirmações seguem Firebase. Preferências reais não são substituídas por defaults. Fonte individual de mensagem pode usar dados Kodland locais; reconciliação global não recebe fonte parcial e exige cobertura de atividade+presença por turma. Alertas próprios ficam preservados na indisponibilidade.
- allRows permanece remoto por padrão (export/import/reset/reconciliação), taskProgress usa cache explicitamente. Retorno selecionando Firebase compara base remota, só desativa cópia após core/acompanhamento concluídos; import remoto confirmado desativa cache, reset confirmado limpa. Sem flush diário/cópia automática de dados próprios, PWA/offline do shell ou download de slides. docs/KODLAND_BROWSER_CACHE.md; novidade2026103110.
- Validação:390unitários/61arquivos,11E2E de IndexedDB real/recarga/UID/aborto/modal/notificações/dados, lint/typecheck/build. Fluxos mockados provam que Firestore e fila remota recusados não bloqueiam local; retorno remoto não confunde cache com documento gravado. Quota/deploy real não verificados.


## Cadências Kodland por necessidade — 31/10/2026

- Usuário adiou IndexedDB: manter Firebase e reduzir consultas. kodland-sync-policy define atividades6h/turma; presença30min após fim, segunda a partir de60min e espaçamento30min, máximo2incluindo falhas, recuperaçãoaté24h; diária turmas/alunos/grade+cronograma compartilhado; metadados do link na janela pré-aula15min. Pagamentos permanecem manuais (nenhum agendamento mensal/janela5dias ativado). Só app aberto/visível/online+credenciais; horários SãoPaulo e ocorrência real; não presume falta de UNKNOWN nem pagamento por data.
- Backend corrections usa followup_scope activities/attendance; fontes e persistência separadas, presença não atualiza group_completed_at das atividades. classroom consulta só grupos autorizados e atualiza campos next_lesson dos já importados. syncAll manual usa refreshSchedule:false/automatic:false para não repetir cronograma e preservar lockmanual.
- Hook mantém contexto em memória6h/invalidação relevante, sem Firestore por tick; sync_status/automatic retém tentativas7dias/400anteriores, reserva antes da requisição e libera tentativa se fila ocupada. Novas leituras/controle têm espera20s; resource-exhausted pausaauto6h. Firebase continua fonte persistida; não existe novo offline/PWA ou migração de coleções.
- Notificações reaproveitam fontes/config/history6h e reavaliam prazos localmente1min; sem reconciliação se alertas iguais. Eventos distinguem source/history, ler/confirmar alerta não recarrega toda a pedagogia; data exibida de atualização corresponde à carga da fonte. Resumo atualiza dados afetados após sucessoauto, sem carregar financeiro. Novidade2026103109; políticas em docs/STUDENT_NOTIFICATIONS.md e docs/KODLAND_SYNC_WRITES.md.
- Validação:382unitários,12E2E distintos de notificações/novidades/mobile/modal/pagamentos, lint/typecheck/build aprovados; testes de fontes simuladas, sem acesso Firebase/Kodland real nem confirmação de quota/implantação Vercel. IndexedDB segue proposta em docs/plans/kodland-local-cache-refactor.md.


## Planejamento por fontes compartilhadas — 31/10/2026

- Discussão de refatoração ampliou docs/plans/kodland-local-cache-refactor.md com inventário de redundâncias: timeline lessons repetida por cronograma/reviews, grade alunos/presença reutilizável, fallbacks de presença antes da fonte conhecida e carga financeira de2anos/lista por detalhe. Sem alteração de execução nesta etapa.
- Proposta: registro de fontes por UID/escopo/parâmetros, dedup de Promise, cache compartilhado entre telas e dependências por campo; não remover fontes complementares sem validar cobertura. Política financeira proposta24h ao abrir competência/6–12h na janela financeira se justificado; nunca inferir contabilização/pagamento só de lesson_passed. Regra Kodland para ausência/cancelamento no extrato continua não validada.


## Plano de cache local Kodland — 31/10/2026

- Usuário pediu planejamento e diagramas antes/depois, sem implementação desta migração nesta etapa. docs/plans/kodland-local-cache-refactor.md detalha IndexedDB como cache descartável por UID, fonte Kodland via backend autenticado, Firebase para identidade/admin/config e dados próprios; preservar ajustes, tarefas e comprovantes.
- Propostos TTLs por conjunto/escopo, atualização pós-aula, acompanhamento da turma aberta/pendências, alertas locais sem releitura remota de1min, cobertura de respostas/transações locais e deduplicação entre abas. Sem promessa de dedup entre aparelhos com Vercel stateless, push Kodland não validado, job com app fechado ou PWA offline automática.
- Plano tem7fases, overlays/backup versionado, piloto/featureflag/rollback, critérios de quota/latência e diagrama Mermaid atual/proposto. Coleções atuais não removidas; novas políticas ainda são proposta e não substituem os tempos atualmente implementados.


## Redução de escritas e quota Spark — 31/10/2026

- Usuário confirmou plano gratuito; foto localiza espera em commit de dados, ref d0d459f8-346f-4654-9d1c-0b1be67d0220. Uso/quota real ainda NÃO consultados; pergunta sobre total diário de gravações está pendente. Não atribuir definitivamente a quota à captura.
- kodland-write-diff compara payloads normalizados, ignora timestamps técnicos e preenche created_at ausente uma vez. Core compara turmas/alunos/aulas/extras/disponibilidade; corrections compara reviews/presença/progresso/aulas. Mantidas regras de preservação e exclusão; timestamps de criação de grupos/agenda/reviews/presença deixam de ser recriados. Controles e folha oficial continuam seus fluxos próprios.
- Essas escritas usam até100docs/1worker, com progresso confirmado/total e registros sem mudanças. Batch de Firestore não é reutilizado após rejeição: repetição transitória reconstrói lote, no máximo1 vez. resource-exhausted tem erro claro/código/ref; quota/permissão/conexão não aguardam nova gravação de marcador de falha. Marker running fica conservador até sucesso.
- Automática de1turma lê reviews/presença/progresso por external_class_id, sem varrer outras turmas. Índice simples padrão, sem novas regras. Novidade2026103108, docs/KODLAND_SYNC_WRITES.md registra limites/semântica.
- 367 unitários,12 E2E afetados aprovados,19 casos focados de diff/importação/catálogo e8 após código de quota; lint/typecheck/build aprovados. Integração mockada prova3escritas iniciais/0na repetição,1por aluno alterado,0em auto repetida/1progresso alterado, lotes100/100/7, campos locais preservados e falha quota sem marcador adicional. Sem dados/serviços reais; nova versão não restaura quota diária consumida.


## Prioridade manual sobre automática — 31/10/2026

- Mantidos5min por turma em Acompanhamento/15min fora, tick30s/scan60s e backoff2/4/8/16/30min. Primeira tentativa agora30s (antes1,5s); eventos de foco/rede respeitam o aquecimento. Só app visível/online, integração ativa, turmas e credenciais salvas.
- withKodlandAutoSyncLock usa ifAvailable nos gates de intenção manual e escrita, nunca enfileira automática. Estado Paused não é erro/backoff nem conclui turma. Corrida simultânea manual antes da execução automática dá vez à manual; callbacks async de Web Locks evitam falhas de rejeição síncrona.
- Modal DataContent pausa novas automáticas na aba (contador por UID); syncAll reserva gate exclusivo de intenção manual em todas as etapas, coordenado entre abas com Web Locks. Gate distinto do write evita aquisição recursiva. Captura UID antes de esperar e valida antes de iniciar. Escrita já enviada é aguardada, sem force-unlock/cancelamento fictício.
- Auto também usa watchdog90s/progresso/guardas; se gravação não se resolver, raw lock continua protegendo dados e próximos ticks pausam sem acumular novas requisições. Foto de lock ocupado não identifica sozinha se origem é automática ou manual anterior. Novidade2026103107.
- 359 unitários aprovados,18 de coordenação repetidos após ajuste de declaração,9 E2E de modal/dados/notificações, lint/typecheck/build aprovados. Sem produção autenticada real.


## Firebase mobile e dados de atividades — 31/10/2026

- firebase.ts inicializa Firestore no browser com long-polling forçado/timeout15s, sem streaming autodetect; servidor preserva getFirestore padrão. Mitiga buffers WebChannel em redes/proxies móveis; requer recarga porque a configuração é de inicialização. Não há evidência de logs da conta real para atribuir definitivamente o travamento ao transporte.
- Sync fornece fases reais (leitura extras/consulta Kodland/marcador/leitura salvos/gravação/confirmação) e syncId para o watchdog. Leituras Firestore têm limite20s, erro seguro de etapa/permissão/referência, UID explícito e nenhuma continuação tardia. Leituras independentes da carga essential rodam em paralelo. Timeout de leitura não aguarda marcador de falha que poderia travar na mesma rede; estado running permanece conservador até nova sync. Locks/gravações mantêm regras anteriores.
- taskProgress usava rows/orderBy(created_at), mas documentos kodland_task_progress não têm created_at; Firebase excluía esses documentos. Alterado para allRows sem ordenação e regressão cobre documentos sem timestamp, resolvendo consulta vazia de não entregas já importadas. Sync também lê snapshots salvos sem exigir timestamp.
- 352 unitários,9 E2E afetados em320/390/1440px (modal, dados e mensagens), lint/typecheck aprovados. Novos testes cobrem configuração browser/servidor, leitura sem timestamp e timeout de leitura que descarta continuação. Sem Firebase/Kodland real nesta execução.


## Sincronização sem espera indefinida — 31/10/2026

- kodland-sync-client.requestKodlandJson limita token+fetch+body60s com AbortController/referência HTTP504; token tardio não inicia fetch. Usado em carga principal, materiais e folha. Servidor mantém orçamento45s existente.
- DataContent usa watchKodlandSync:90s sem avanço de etapa retorna erro claro, progresso inline persistente em vez de notice que sumia após6s; interrupção de espera gera warning técnico. Guardas impedem novas fases/batches após expiração. Salvar credenciais opcional tem espera10s e não prende conclusão dos dados.
- Lock limita aquisição/espera45s, cancela entradas expiradas sem executá-las depois; execução bruta mantém fila/lock até escrita terminar. commitWrites aguarda todos workers (allSettled) antes de liberar o lock, inclusive em falha. Não cancela nem anuncia cancelamento de commit Firestore já enviado; mensagem explica confirmação pendente/possível conclusão em segundo plano.
- 347 unitários (token tardio, transporte/corpo travados, watchdog, avanço e fila expirada),25 E2E de dados/modal/interface, lint/typecheck/build aprovados. Sem autenticação em conta Kodland real nesta execução; mudanças tratam lacunas reproduzidas com mocks.


## Correção do modal e módulo das pendências — 31/10/2026

- Modal WhatsApp passa a fixed/overflow-y:auto/dvh limitado, anulando overflow:visible global. Textarea5linhas/120–240px mantém formulário e ações dentro da moldura. Verificado320/390/1440px e redução a520px de altura, com clique real em Inserir/Cancelar.
- Fonte normalizada adiciona lessonCodes local (não entra em notificações persistidas), via attendanceLessonParts/catálogo. Módulo e código da listagem usam esse mapa, corrigindo aulas com module_number e título sem MxLy. Teste de regressão usa título Adicionando moedas/módulo7.
- ActivityMissingList reconsulta Firestore sem cache ao abrir/atualizar, preservando autorização/marcadores. Zero itens não mostra Inserir desativado: explica ausência, orienta atualizar Acompanhamento quando faltam registros e oferece Ver todos os módulos quando há pendências fora do filtro. Reconsultar usa ícone ao lado do seletor, sem chamar Kodland automaticamente.
- 340 unitários, lint/typecheck e11 E2E afetados aprovados; inclui módulo vazio com pendências em outro módulo, trocar para todos/inserir, modal contido e altura520px. Inspeção visual320px.


## Não entregas por módulo na mensagem — 31/10/2026

- ActivityMissingList no modal WhatsApp de Atividades e resolução de alertas de atividades: checkbox opcional, prévia, módulo específico/todos, inserção preservando texto e substituindo bloco anterior intacto. Default módulo da última aula encerrada daquele aluno/turma; unknown explícito se não houver código. Não presume módulo de pendência antiga nem aulas futuras. Novidade2026103106.
- activity-missing-list.ts filtra fonte normalizada por origem/turma/aluno, somente missing obrigatório/não dispensado em aulas realizadas, deduplica e ordena. Exclui delivered/unknown/fila de correções/futuras/canceladas. NotificationContext.activitySource reutiliza cache/autorização da fonte existente, inclusive alertas desligados. Sem nova chamada Kodland, escrita ou envio automático. docs/STUDENT_NOTIFICATIONS.md descreve os limites.
- 340 unitários e10 E2E de mensagens/notificações aprovados;3 novos repetidos após impedir módulo de aula futura no mesmo dia. Fixtures manuais fictícias, sem credenciais/serviços externos. Lint/typecheck aprovados; UI inspecionada320px.


## Gesto nas competências e grade compacta — 31/10/2026

- Resumo/PaymentCarousel não bloqueiam pointerdown nos cartões. Drag reconhece eixo horizontal/limiar36px, captura explícita só para mouse (touch usa captura implícita), cancela sem navegar e suprime abertura após arraste. Toque simples abre extrato. Resumo avança diretamente em mobile/reduced-motion, pois CSS remove animação e animationend não ocorria; Pagamentos já tinha esse tratamento. Pan-y/pinch preserva rolagem vertical e zoom.
- WeekSchedule usa RefreshCw acessível44px, animação ao sincronizar; Info abre modal com última atualização e legenda, sem ocupar altura permanente. Atual/Passada/Próxima continuam indicando semana visível. Novidade2026103105.
- 336 testes unitários aprovados;25 E2E anteriores de pagamentos/interface passam e5 testes novos de toque/Info passam após ajustes finais. CDP dispara toques em320/390px em ambas telas, com passos30ms/intervalo350ms entre gestos para aguardar fim da sequência nativa no Chromium; inclui arraste ida/volta, seta e toque no extrato.


## Títulos em uma linha — 31/10/2026

- Compacto e lista de atividades limitam títulos de aula/atividade a uma linha com reticências, evitando desnível entre botões vizinhos. Title e nomes acessíveis preservam conteúdo completo.6 E2E afetados em320/390/1440px, lint e typecheck aprovados.


## Identidade e lista de acompanhamento — 31/10/2026

- Removida exibição de email nas células de alunos de Atividades compactas e Presença Kodland/própria. Cadastro/busca preservados. Lista de atividades usa grid conteúdo+ações no desktop e ações à direita abaixo do conteúdo no mobile, nomes/títulos com quebra, espaçamento e botões44px consistentes. Materiais Slides/Roteiro/Abrir aula usam símbolos com nomes acessíveis/title; rótulo repetido Atividade fica só para leitores de tela.
- 28 E2E afetados passam;3 de contatos/agrupamentos repetidos após corrigir especificidade do alinhamento mobile, com assert explícito da borda direita. Inspeção visual320px. Lint/typecheck aprovados.


## Barra única de acompanhamento — 31/10/2026

- CorrectionsContent reúne Lista/Compacto, filtro, lupa e atualização numa linha em desktop/mobile. Modal compartilhado contém filtro de presença, pendências ou agrupamento conforme modo; opções continuam persistidas. Busca surge ao clicar, recebe foco e limpa ao fechar/X/Escape; sem filtro textual oculto. Mantidos rótulos acessíveis, toque44px e tour. Novidade2026103104.
- 28 cenários E2E afetados aprovados (27 na rodada+demo manual desktop/mobile repetidos após apontar mouse para o cabeçalho da grade, fora da navegação fixa). 336 testes unitários, lint/typecheck/build aprovados. Inspeção de320px sem cortes; testes cobrem foco/limpeza da busca, modal, preferências, contato e presença.


## Controles com símbolos — 31/10/2026

- Acompanhamento usa ícones com aria-label/title para Lista/Compacto, filtro/agrupamento e correção (lista e grade); contagem compacta usa Users+número. Pagamentos usa ícone de gráfico para Ver detalhes. Valores selecionados dos filtros, destinos/abas e confirmações mantêm texto. Ações com mínimo44px; rótulos visuais do toolbar viraram símbolos sem perder nomes acessíveis.
- 26 E2E de interface/pendências/WhatsApp passam em320/390/520/768/1440px; lint/typecheck aprovados. Screenshot compacto320px inspecionado.


## Padronização mobile — 31/10/2026

- Acompanhamento em até760px tem filtros em linhas próprias, busca+atualizar lateral, abas/cabeçalhos/legenda compactos. Pendências usam lista responsiva por aluno, sem sticky/rolagem horizontal; modo Todos mantém grade com coluna fixa124px e aulas64px, ações44px. Desktop preservado.
- Turmas Kodland mantém menu lateral com44px e curso com quebra; turmas próprias têm ações na lateral. Competências mobile reorganiza data/valor/status sem sobreposição, setas44px. Agenda semanal usa button-ghost (remove branco nativo); Mais recebe fundo transparente ao ficar inativo. Contagem de alunos próprios concorda singular/plural. Novidade2026103103.
- Validado em demo compartilhada:336 testes unitários,30 cenários Playwright afetados (29 em conjunto+1 repetido após corrigir configuração da fixture), filtros em320/390/520/768px, varredura das8 áreas em320/390/1440px; inspeção visual de pendências/presença/turmas/resumo. Sem uso de contas reais. Lint/typecheck/build aprovados (26 rotas).


## Diagnóstico operacional — 31/10/2026

- Administração > Diagnóstico tem período1/7/30dias, filtros de operação/resultado/UID, detalhes, duração, versão/tipo técnico, referência e exportação JSON. Limite de200 operações recentes explicitado; atualização30s na seção visível. Relatos de cliente autenticado, não prova/auditoria independente.
- operation-log.ts define allowlist sem texto livre/stack/URL/PII/credenciais. POST /api/operation-logs verifica UID/revogação e lote20/24KiB; limite transacional120eventos/min/UID. GET /api/admin/operation-logs é só admin e no-store. Coleções globais operation_logs/operation_log_limits somente Admin SDK, sem novas regras/índices. TTL expiresAt preparado30dias/1dia, política NÃO habilitada nesta tarefa; docs/OPERATION_LOGS.md detalha.
- Coletor habilitado pelo Shell privado, desativado na demo. Fila em memória60, coalesce por UUID, reenvio com espera, preserva resultado em navegação e isola troca de UID. Não bloqueia negócio se log falhar. Observa sync Kodland (manual/auto/completa e aviso parcial), alertas/config/contato, tarefas locais e envio remoto separado, erro JS/rejeição e ErrorBoundary da área de conteúdo. Sem conclusão é exibido após10min.
- Operações de notificação sem mudança são amostradas10min; recuperação após erro é registrada. Runtime/pré-requisitos são deduplicados. Eventos não armazenam mensagens ou dados dos alunos. O catálogo geral anuncia só recuperação de tela (2026103102), não funções administrativas.
- Validado: 336 testes unitários e 60 E2E completos, incluindo diagnóstico em1440/390/320px, exportação/filtros/recuperação. Typecheck/lint/build passam; build final tem26 rotas e não inclui a fixture QA.
- Teste UI usa rota QA temporária com loader fictício, removida em afterAll; projeto diagnostic-ui depende de chromium para evitar HMR durante outros testes. APIs/persistência exercitadas com mocks, sem Firebase real/TTL nesta execução.


## Atualização automática Kodland, alertas e mobile — 31/10/2026

- use-kodland-auto-sync + kodland-auto-sync: presença/progresso por turma a cada5min em Acompanhamento/15min nas outras telas, somente conta autenticada com integração ativa, grupos importados, acesso no cofre, aba visível e rede. Não roda na demo nem fechado; não importa perfis, cursos/materiais, folha ou extras. Rotina mostra pré-requisitos/falhas no sino e usa espera2–30min. Locks por UID serializam sync manual/auto; Web Locks coordena abas compatíveis.
- API corrections suporta refresh_schedule:false; sincroniza progresso/presença sem catálogo, preserva materiais e contatos. Progresso percorre aulas paginadas; falha de todas as fontes de presença não vira lista vazia. Arquivo das turmas já conhecidas acompanha a lista autorizada. sync_status/corrections guarda horários/estado por turma, e notificationSyncStatus impede reconciliação após falha parcial mesmo se outra sincronização concluir. Evento só dispara após persistir e finalizar marcadores; Acompanhamento escuta e recarrega em segundo plano.
- Mensagem de atividades com variáveis inseridas no cursor, prévia fictícia, restauração e validação; atalho em Mensagens. Modelos legados continuam editáveis. Mensagem configurada é usada ao resolver e no ícone de WhatsApp quando há alerta de não entrega; entrega esperando correção mantém mensagem neutra. Salvar preferências também atualiza notificações.
- HeaderDropdown compartilha posicionamento em portal no body, acompanha rolagem/redimensionamento/visualViewport, evitando corte por cabeçalhos e teclado mobile. Configuração adaptada a320px; atalho de novidades para notificações na demo corrigido. Novidade2026103101. docs/STUDENT_NOTIFICATIONS.md registra operação/limites.
- Corrigida a data inicial padrão no fuso brasileiro (UTC à noite avançava indevidamente o dia). 313 testes unitários passam; 56 E2E completos + novo caso de atalho totalizam57 cenários validados, incluindo320/390/1440px e redimensionamento para520px de altura. Lint/typecheck/build verificados.
- Consulta real a bo.kodland.org devolveu403 no ambiente; testes usam contratos/mocks e demonstração, sem mensagens reais. Publicação de regras Firebase de tarefas continua pendente conforme histórico.


## Notificações de acompanhamento — 28/10/2026

- Sino no cabeçalho e Configurações > Notificações: faltas, nenhuma atividade de aula entregue, mais de N pendentes e casa vencida, com prévia/data inicial/fuso/tolerância. Ativação inicia desligada. Alerta abre caso em Acompanhamento com mensagem editável, cadastro do responsável e confirmação explícita de contato; leitura/contato/regularização são estados separados.
- Domínio/fonte/store em `student-notification-*`; UI em `student-notifications.tsx`. `notification_settings`, `notification_cases` e `kodland_task_progress` entram no backup/reset. Reconciliação usa marcador global no documento de preferências e grava somente casos alterados; confirmação é transacional por UID. Demo usa armazenamento separado.
- Atualizar Acompanhamento popula novo progresso externo: tipo somente por IDs dos links dos materiais, estados documentados e prazo casa por política explícita. Unknown e horários insuficientes ficam fora de cobranças. Manual permite tipo/prazo/obrigatoriedade/dispensa; legados exigem classificação. Operação e limites em `docs/STUDENT_NOTIFICATIONS.md`.
- Verificado: 295 testes unitários, lint/typecheck e 13 E2E afetados; build de produção validado. E2E inclui 320/390/1440px, contato ausente e regularização. Firestore autenticado coberto por mocks; sem conta real, emulador de regras, push/deploy ou publicação de regras. Novidade 2026102801.

## Dados e backup dentro de Configurações — 26/10/2026

- SettingsContent inclui aba Dados e backup com sincronização, JSON, CSV e reset fora do formulário de preferências. Removido destino separado da navegação desktop/mobile; /data redireciona para /settings#data. Demo preserva #data como atalho compatível, com adaptador local e Configurações selecionada.
- Cards mantêm alturas iguais e layout responsivo dentro do painel. Novidade 2026102606. Validação: lint, typecheck, 268 testes unitários e 23 E2E de dados/configurações/sincronização/interface passaram.
## Notificações suspensas e contato em atividades — 29/10/2026

- Integrado com origin/master ce592a2 (central de alertas dos alunos e Dados em Configurações). StudentNotificationBell agora abre dropdown de alertas recentes por updated_at, preservando Pendentes/Histórico, motivo, atualizar, resolver e configurações por engrenagem. Nenhum modal/foco preso; Escape/clique fora/sino/X fecham sem confirmar contato. Novidades permanece separado com ícone de brilho.

- Novidades (ícone de brilho) deixa de usar Modal: botão abre região com lista recente, rolagem interna e fechamento por botão, Escape, clique fora, Entendi ou atalho; leitura por UID e abertura automática de novidades mantidas. No mobile painel adapta largura sem backdrop/trava de foco. docs/RELEASE_NOTES.md atualizado.
- Atividades: ícone WhatsApp ao lado do nome em Compacto e Lista (agrupamento turma/aluno/aula), para Kodland e turmas próprias. Contato Kodland resolvido por turma+ID do aluno; próprio por ID. Usa somente guardian_phone para essa ação, nunca telefone do aluno como responsável.
- Reutiliza modal de mensagem com número editável e aviso de contato ausente, sem gravar o número editado no cadastro. Link WhatsApp habilitado com 10–15 dígitos e mensagem editável. Presença conserva seu fluxo/telefone existente. Testes não enviam mensagens reais.
- Novidade2026102901; Após integrar ce592a2, 30 E2E passam (central de alertas, novidades, contatos, cursos, demo e interface). Validação visual do dropdown em390px e editor de curso em390px. 295 testes unitários, typecheck, lint e build passam.

## Editor de cursos compacto concluído — 29/10/2026

- Finaliza alterações iniciadas em26/10: módulos/aulas recolhíveis com uma aula em edição; ações por ícones44px; uma área de rolagem em div (fieldset impedia rolagem adequada no Chromium mobile) e rodapé sempre acessível. Validação abre aula com URL/título inválidos. Remoção de aula/módulo confirmada; salvamento bloqueia interação/fechamento.
- Textareas têm rótulos acessíveis explícitos para preservação correta do nome após remontagem com conteúdo. Novo E2E course-builder cobre20aulas, erro em seção recolhida, preservação de materiais, cancelamento de remoção e recarga em1440/390/320px. Novidade2026102902.


## Separação do preenchimento de credenciais — 26/10/2026

- AuthForm identifica acesso NexusClass com IDs próprios e autocomplete section-nexusclass username/current-password. Sincronização e materiais Kodland usam nomes/IDs próprios, autocomplete off e sinais ignore para gerenciadores compatíveis (1Password/LastPass/Bitwarden), sem alterar o envio das credenciais pelos estados React.
- Validado: 268 testes unitários, 5 E2E de autenticação/dados, lint e build com TypeScript passam. Não testado com cofre real de extensões.
- Opção de salvar identifica explicitamente Kodland; cofre IndexedDB por UID permanece separado do login. Não há remoção de entradas já salvas em gerenciadores externos, nem garantia de que todo navegador/extensão respeite os sinais; entradas antigas associadas ao domínio Nexus precisam de correção pelo usuário.


## Ações compactas com ícones — 26/10/2026

- Preferência do usuário registrada em AGENTS.md. Tarefas usa ícones para Listas/Filtros/Arquivo e ações secundárias do editor no mobile, mantendo texto no desktop, ações principais e confirmações. Arquivar/restaurar/excluir listas são ícones de 44px com aria-label/title; gerenciador organiza nome e ações lateralmente.
- Barra mobile une busca e três ações numa linha. Rótulos acessíveis preservam teclado/leitores de tela e testes existentes. Validação: 9 E2E em 320/390/1440px, typecheck, lint e build passam; inspeção visual do gerenciador em 320px sem overflow.


## Revisão visual e restauração de tarefas — 26/10/2026

- Editor de listas mais compacto, sem rótulos visuais repetidos; rolagem interna e ações de salvar/cancelar fora da área rolável. Exclusão tem destaque de perigo; nomes mantêm rótulos acessíveis.
- Corrigida restauração de cartão de lista arquivada após escolher destino ativo: usa origem do cartão para determinar restauração e respeita confirmação de checklist ao concluir. Teste E2E cobre persistência após recarga.
- Validação: 268 testes unitários e 9 E2E passam, incluindo 320/390/1440px, restauração para lista aberta/concluída e rodapé visível. Lint, typecheck e build passam. Regras Firebase continuam pendentes de publicação manual.



## Listas de tarefas personalizáveis — 26/10/2026

- Tarefas > Listas e botão ••• permitem criar, renomear, ordenar, arquivar/restaurar e excluir listas. Exclusão com tarefas exige destino ativo ou confirmação de exclusão de todas, incluindo arquivadas. Tarefas também podem ser excluídas diretamente pelo editor. Quadro vazio é permitido e não recria as listas padrão.
- TaskList tem id/label/position/role/archived_at; coluna do cartão passa a ID livre validado e completed_at determina conclusão/atraso. A função da lista controla conclusão ao mover/alterar configuração, com confirmação para checklist pendente. Listas arquivadas preservam cartões no arquivo; IDs órfãos recuperam uma lista visível.
- Configuração users/uid/task_settings/lists; cache/outbox guarda mudanças de listas e cartões em uma operação local. Servidor aplica cartões antes da configuração e mantém fila em falha (não é transação remota global). Demo migra arrays anteriores para envelope cards/lists. Backup4.0 inclui task_settings opcional. Regras atualizadas, sem publicação/emulador.
- Validado: 268 testes unitários, typecheck/lint/build e 28 cenários Playwright de listas, tarefas, interface, novidades e backup em1440/390/320px. Testes cobrem renomear, remover aguardando movendo cartões, arquivo/restauração, exclusão direta e quadro sem listas. Novidade2026102605.


## Tarefas pessoais implementadas — 26/10/2026

- /tasks e /demo#tasks têm quadro com quatro etapas, tarefas/problemas, prioridade, prazo, categoria, checklist, edição, busca/filtros, ordenação/movimentação, conclusão confirmada, duplicação e arquivo/restauração/exclusão. Desktop usa quadro e celular uma etapa selecionada.
- Navegação desktop inclui Tarefas; celular mantém quatro destinos + Mais para Acompanhamento/Tarefas/Configurações/Dados. Demo não usa serviços privados.
- task-board-store.ts grava cache/outbox localStorage por UID antes de confirmar UI; sincroniza na carga, online ou manualmente. Patches não recriam cartões apagados; fila só confirma após resposta. Web Locks serializa abas e backup; fallback sem Locks tem coordenação apenas por sessão. Cache não é PWA nem criptografia. Dados remotos users/uid/task_cards.
- Backup4.0 inclui task_cards opcional, preview, export/import/reset e bloqueio com pendências. Regras específicas prontas em firestore.rules, excluídas do allow genérico; NÃO publicadas nem testadas em emulador. docs/TASKS.md descreve operação e limites.
- Validação final: typecheck/lint/build e 260 testes unitários passam; 36 E2E de interface passaram, com seis de Tarefas/Novidades repetidos após últimos ajustes. Sem operações em contas reais. Novidade2026102604 cadastrada.


## Plano da área Tarefas — 26/10/2026

- docs/plans/task-board-implementation.md registra proposta inspirada no Trello: quadro pessoal com quatro etapas, cartões Tarefa/Problema, checklist, prioridades, prazo, movimentação acessível e arquivo. Não implementado; não anunciar em Novidades ainda.
- Plano inclui modelo de dados, adaptadores Firestore/demo, cache offline a validar, concorrência, regras sem permissões sobrepostas, backup 5.0 proposto, navegação móvel Mais, fases e critérios de aceite. Estimativa preliminar V1: 15–22 dias úteis; contexto de turma/aluno fica na V2 e colaboração/automação em etapas posteriores.
- Pesquisa externa bloqueada por 403 do proxy para Trello/Atlassian/W3C; referências oficiais estão identificadas como pendentes, sem alegar leitura. Revisão interna confirmou ausência de cache persistente explícito e de biblioteca de arraste. Alterações somente documentais; testes de aplicação não foram repetidos.


## Menu interno de Configurações — 26/10/2026

- SettingsContent organiza Conta (somente autenticados), Aulas e pagamentos, Mensagens, Integrações e Disponibilidade em abas acessíveis: menu lateral no desktop e grade compacta no celular. Uma seção visível por vez, com setas/Home/End e rascunhos preservados ao alternar.
- Preferências salvam apenas os campos da seção ativa; tarifa é validada/gravada somente em Aulas e pagamentos. Nick mantém seu formulário separado e horários são salvos por inclusão/remoção, com estado ocupado e erros tratados. Painéis ocultos ficam desabilitados para não bloquear a validação do formulário ativo. Conta é a aba inicial autenticada; demo começa em Aulas e pagamentos.
- Novidade 2026102603 anuncia a reorganização. E2E de pendências/sincronização passam a abrir Integrações antes de ativar Kodland, sem exigir tarifa em outra seção.
- Verificado: typecheck, lint, build, 247 testes unitários e 26 E2E de interface/novidades/navegação/configurações. Novo settings-navigation.spec.ts cobre rascunhos, salvamento independente, persistência, horários, teclado e overflow em 1440/390/320px. Fixture local com Conta habilitada validou os cinco itens, rascunho do nick e salvamento, sem alterar contas reais.


## Novidades desde a última leitura — 26/10/2026

- Shell autenticado abre ReleaseNotes automaticamente só quando há versões não vistas. X/Escape/fundo/Entendi/atalho confirmam leitura; botão Novidades permite rever o catálogo. Abertura aguarda outros modais/guia/feriados. Demo só consulta manual, com adaptador local, sem chamadas privadas.
- Catálogo publicado em release-notes.ts tem IDs crescentes e links internos. AGENTS.md pede entrada ao entregar novas funções; docs/RELEASE_NOTES.md detalha publicação. Não gerar novidades automaticamente de commits nem anunciar funcionalidades não verificadas.
- Progresso por UID em users/{uid}/ui_state/release_notes, com transação monotônica; cache local por conta e fallback em memória. Leitura lenta usa marcador local após 2s; sincronização entre dispositivos requer rede. Usa regras Firebase existentes, sem Admin SDK adicional. Declaração local de transaction.set atualizada em types/firebase.d.ts.
- Validação: 247 testes unitários, typecheck, lint, build e 20 E2E de autenticação/interface/novidades. Fixture local exercitou abertura automática, ausência de repetição, uma versão nova, consulta completa, isolamento e espera de outro modal em 1440/390/320px, sem modificar contas reais.


## Nick editável nas Configurações — 26/10/2026

- Configurações > Acesso à conta permite definir/trocar nick único (3–30 caracteres, normalizado em minúsculas). Formulário próprio com Salvar nick, carregamento, conflito e retry; e-mail continua válido para login/recuperação.
- GET/PATCH /api/account/username usa somente UID autenticado. account-username.ts reserva login_usernames e atualiza login_accounts por transação, liberando o nome anterior apenas se for da mesma conta. login_accounts é server-only e autoritativo; claims antigas servem como fallback inicial. Exclusão/rollback administrativo limpa índices sem remover nicks de terceiros.
- Somente SettingsPage autenticada habilita accountAccess; demo não faz chamadas privadas. Sem alteração de regras/variáveis Firebase: usa Admin SDK existente. docs/FIREBASE.md descreve o fluxo.
- Validação: 228 testes unitários, lint, typecheck, build e 17 E2E de autenticação/interface. Fixture local com serviços simulados verificou criação/troca, case normalization, nome ocupado, HTML validation, persistência e retry em 1440/390/320px. Não alterou contas reais.

## Atividades: somente pendências — 25/10/2026

- Acompanhamento > Compacto tem filtro “Mostrar: Somente pendências” (padrão) / “Todos os alunos”. O padrão filtra alunos sem correções e usa linhas esparsas sem células vazias, com aula/atividade em cada cartão; a opção todos mantém a matriz original. Lista já mostra somente entregas pendentes.
- `pendingOnly` persiste por conta junto das opções de visualização; funciona para Kodland e turmas manuais. Testes de modelo/renderização e `e2e/pending-activities.spec.ts` cobrem alternância, ausência de células vazias, 320/390/1440px e recarga. Corrigido flex-basis da barra em telas estreitas para não ocupar 560px de altura.

## Dados e backup — 25/10/2026

- `DataContent` usa `.data-page`: sincronização na largura inteira, Backup completo e Planilhas lado a lado em desktop e empilhados até 1050px, sem painel esticado para preencher a altura. Campos de arquivo compactos, instruções CSV em details, exclusão isolada e fechada no fim.
- Planilhas também funciona na demo com `csvAdapter` local explícito, sem Firebase/Kodland. Exportação CSV bloqueia duplicação e exibe falhas. `e2e/data-layout.spec.ts` cobre 320/390/1440px, ordem dos cards, ausência de overflow e CSV inválido sem gravação.

## Projeção Kodland automática — 25/10/2026

- Removido o painel de comparação e a escolha de fonte em Pagamentos. `kodlandPayrollApi.get()` usa sempre a folha oficial, inclusive para preferências antigas; `syncAll` atualiza a folha junto com o restante. Demonstração segue a mesma regra.
- Histórico inicial: meses anteriores à primeira competência retornada pela Kodland usam cálculo local, identificado no extrato como “Kodland · previsão local”. A data de corte considera também folhas incompletas: não preencher lacunas posteriores nem meses futuros. Sem nenhuma folha não há data de corte conhecida, logo não gerar previsões Kodland. Meses oficiais completos continuam autoritativos; turmas manuais e recebimentos confirmados são preservados.

## Extrato responsivo — 25/10/2026

- Modais de extrato no Resumo e Pagamentos usam `payment-statement-modal`: largura de até 960px, altura limitada à viewport e uma rolagem no próprio modal (sem lista com scrollbar aninhada). Visual compacto: fonte em etiqueta simples, sem comparação/textos de apoio redundantes no extrato (comparação permanece no painel da folha), datas dd/MM com data completa no tooltip; oculta “Normal”/“Contabilizada” repetidos e extras zeradas. Mantém situações excepcionais e quantidade remunerada separada de registros sem cobrança.
- Estados contabilizado/previsto possuem cores próprias; extra criado pelo tutor é explicitamente manual em períodos oficiais. Cobertura de layout em `e2e/statement-layout.spec.ts` verifica 390/1440px, limites do modal, cards e acesso à confirmação sem executá-la.

## Folha oficial Kodland — 25/10/2026

- Extratos oficiais preservam `payroll_status`, `payroll_flags` e `payroll_kind` por linha, inclusive eventos sem cobrança e competências de valor zero. Labels distinguem falta do tutor, ausência de alunos, duração insuficiente, falta de gravação e transferência; não deduzir cancelamento por valor zero. `b0d85d3`: 207 testes, lint, typecheck, build e E2E da folha passam.
- Conferência do backup atual exportado pela própria UI: 82 registros nas seis folhas (73 calculated, 6 reassigned, 3 projected), cinco flags short_duration; nenhuma falta/cancelamento explícito nesta resposta. Não prometer que a API retorna eventos que ela não enviou.

- Correção `62ce5e0`: flags de rollout do roster não são autorização para consultar períodos do próprio tutor. Removido o 403 local inventado; a API de períodos autenticada decide o acesso, com teacher do SSO e validação do dono de cada detalhe. Recusa 403 real continua bloqueada e tem teste de regressão.
- Verificação real no navegador após publicação: seis competências importadas (05–10/2026). Outubro: R$345 contabilizados + R$120 previstos = R$465; setembro aprovado R$405. Alternância para oficial atualizou gráfico e extrato (12 aulas, 11 normais + 1 extra) sem confirmar recebimento. Typecheck, lint, build, 205 testes unitários e 2 E2E da folha passam.

- `kodland-payroll.ts` normaliza a API v2 `tutor_payroll_periods/`; acesso GET com teacher do SSO e período pertencente à lista autenticada. Não há aprovação ou transação financeira remota.
- `kodlandPayrollApi` importa ano atual/anterior atomicamente por UID, com vínculo de professor e proteção contra troca de conta. Coleções: `kodland_payroll_periods`, `kodland_payroll_sync`, `kodland_payroll_settings`. Backup 4.0 continua aceitando 1/2/3.
- Fonte oficial automática para Kodland (substitui o antigo opt-in/comparação). Períodos indisponíveis ou incompatíveis não recebem estimativas locais. Turmas manuais e snapshots recebidos são preservados. Aprovação não significa recebimento.
- Demonstração tem folha fictícia e alternância persistente sem serviços privados. Verificar com lint, typecheck, Vitest (204 testes), build e `playwright test e2e/payroll.spec.ts` (desktop/celular). Suíte E2E completa: 20/21; falha preexistente de wheel na presença manual em 390px permanece fora da integração.
- Histórico: `8ba618b` gerava 403 local indevido ao avaliar flags de roster. Corrigido e importação real validada por `62ce5e0`; não reintroduzir essa checagem como autorização da folha.



## Levantamento do painel de métricas Kodland

- Investigação de 23/10: proxy do ambiente devolve 403 antes do HTTPS para bo/backoffice/sso/www Kodland, inclusive fora do sandbox. Não foi possível inspecionar o painel ao vivo; o usuário foi consultado sobre o link/menu.
- docs/kodland-metrics-review.md separa indicadores derivados das fontes existentes de possíveis métricas oficiais ainda não confirmadas. O mapa anterior de endpoints não identifica o painel de métricas. Credenciais existentes estão no cofre do navegador, sem sessão autenticada disponível aqui.
- Não inventar endpoints ou métricas: correções sincronizadas incluem apenas pendências, sem base para taxa geral de entrega ou tempo de correção; frequência depende de cobertura e denominador; retenção precisa de histórico. Nenhum novo painel ou importação foi implementado neste levantamento.


## Administração simplificada e bloqueio temporário

- A tela prioriza usuários, busca por nome/e-mail e último acesso, com ações compactas e layout em cartões no celular. Removidos o segundo título, os KPIs grandes e o ranking global de funcionalidades.
- Atividade abre um Modal individual com tempo, sessões, funcionalidades mais acessadas (visitas registradas daquela pessoa no período) e histórico de páginas. Cadastro e remoção mantêm confirmação/validação.
- PATCH /api/admin/users aceita {userId, disabled}, atualiza disabled no Firebase Auth e revoga refresh tokens ao bloquear. Protege a própria conta e o proprietário. Analytics inclui disabled, não conta bloqueados como online e exclui contas apagadas da lista sem apagar auditoria.
- authenticatedUser usa verifyIdToken(token, true). Sessões abertas forçam atualização do token ao entrar, a cada 60s em primeiro plano e ao retornar à aba; erros de conta bloqueada/token inválido encerram a sessão, falhas de rede preservam uso offline. O bloqueio não remove dados locais já baixados; tokens antigos em acesso direto ao Firestore podem durar até a expiração (regras atuais verificam somente uid).
- Corrigidas requisições duplicadas ao trocar o período; solicitações anteriores são canceladas. Alterações em frontend/src/app/admin/page.tsx, APIs admin, firebase-auth/server-auth e estilos admin de globals.css.
- Validação: 189 testes unitários, typecheck, lint, build e 17 cenários Playwright de autenticação/interface. Fixture local com Firebase/API simulados conferiu busca, ranking individual, cadastro, remoção e bloqueio/desbloqueio em 1440/390/320px; não executou operações em contas reais.

## Pagamentos compactos e tooltips

- Controles de ano/tipo/indicador/detalhes ficam lado a lado no cabeçalho.
  Barras têm 140 px no desktop e 120 px no celular. Em telas de 1250 px ou
  mais, gráfico e competências ficam em duas colunas; Ver completo expande.
- Tooltips em portal mostram valores nas barras, pontos das linhas e fatias
  da rosca. Barras, meses da linha e legenda da rosca também mostram os
  dados ao receber foco; Escape e saída do mouse escondem o tooltip.
- Navegação do carrossel em layout compacto atualiza diretamente a competência
  sem depender de animationend quando animações estão desativadas.
- Verificado: 15 cenários de interface passaram, incluindo hover/foco,
  troca de competências e layout lateral que cabe na tela de 1440x800.

## Gráfico visual sem informações repetidas

- Removidos do painel do gráfico os KPIs que repetiam o resumo de pagamentos,
  números sobre as barras, contagens sob os meses e texto explicativo longo.
- Barras usam escala lateral e linhas de referência. Linhas mantêm apenas
  meses; rosca mostra proporções por categoria sem repetir os valores.
- Valores exatos, aulas, extras, média e percentuais ficam no Modal anual ou
  mensal; seleção de ano/tipo/indicador permanece disponível.
- Verificado: 174 testes unitários e 13 cenários de interface passam.

## Métricas e visualizações de pagamentos

- Gráfico permite barras, linhas de evolução e rosca de composição do ano,
  alternando valores e quantidades de aulas regulares/extras. O ano filtra
  gráficos e indicadores: recebido, a receber, atraso e percentual recebido.
- Contagens mensais usam lesson_count/normal_count/extra_count. Valores e
  aulas continuam agrupados pela data de recebimento, incluindo previsões.
- Ver detalhes abre Modal anual; barras e botões de mês da linha abrem Modal
  mensal. Incluem contagens, valor extras, média por aula e tabela por status.
- Verificado: 174 testes unitários e 13 cenários de interface passaram,
  cobrindo alternância de gráfico/indicador, ano e modais em desktop/mobile.

## Gráfico na tela de pagamentos

- PaymentHistoryChart fica após os totais, com 12 meses e filtro de ano.
  Usa payment_date e soma por RECEIVED/OVERDUE/demais estados, em centavos,
  sem novas dependências. Detalhes exatos ficam em tabela expansível.
- No celular, os 12 meses cabem no painel; totais abreviados aparecem no
  desktop e os valores completos continuam nos rótulos acessíveis/tabela.
- 173 testes unitários e 11 E2E de interface passaram, incluindo gráfico,
  filtro de ano e confirmação/estorno.

## Sincronização com master — 23/10/2026

- Integradas as atualizações remotas de configurações, operação manual,
  preferências, nick e organização de Acompanhamento. Preservadas duplicação,
  arquivamento, ordenação e bloqueios de exclusão dos cursos vinculados.
- Mantidos catálogo único, ícone de criar curso, validação de URL e modais
  de confirmação. Configurações e Dados e backup ficam junto à saída.
- Validação: 171 testes unitários, lint e 14 cenários E2E Chromium passaram;
  a jornada móvel testa rolagem nos dois sentidos quando já está no limite.

## Catálogo único de cursos

- Por solicitação do usuário, Aulas não exibe mais o painel separado de
  Aulas próprias. Cursos próprios e sincronizados permanecem no catálogo
  Cursos, com criação/edição/exclusão dos próprios preservadas. Dados
  pedagógicos existentes não foram apagados. Testes de interface acompanham
  o catálogo unificado em desktop e mobile.

## Navegação de configuração no rodapé

- ShellFrame agrupa Dados e backup e rotas com rótulo Configurações no fim
  da navegação, imediatamente acima da saída. No mobile preserva a grade.
- Configurações foi integrada do remoto durante a sincronização e aparece
  junto de Dados e backup no rodapé. A grade móvel comporta os sete links.
- Verificado no navegador: posição junto à saída em 1440 px e acesso móvel
  em 390 px. Tipos e lint passam.

## Correções da revisão de interface

- Cursos validam links http(s) dos slides antes de salvar, tanto na interface
  da demo/conta quanto em manualCoursesApi. Erros permanecem no editor.
- Conteúdo de aula ocupa a largura inteira. Sem ocorrência, a opção de
  escopo por encontro fica desabilitada; toda a turma mostra contexto sem data.
- ConfirmDialog reutiliza Modal, concentra cancelamento, estado pendente e
  erros; é usado para estrutura/exclusão de cursos, recebimento/estorno,
  importação de backup e exclusão dos dados privados. Não usa window.confirm.
- Verificado: 160 testes unitários, 15 E2E Chromium, lint e tipos passam.
  E2E cobre validação de URL, preservação ao cancelar substituição, contexto
  e largura do conteúdo, confirmação/estorno na demo móvel. Importação/reset
  privados seguem sem validação com credenciais Firebase reais.

## Aulas próprias compactas

- A seção mantém filtros de turma/data/horário, ações de adicionar e abas
  Conteúdos/Atividades com contagem. Conteúdos e entregas ficam em linhas
  expansíveis; formulários só aparecem no Modal compartilhado ao adicionar
  ou editar. Roteiro/materiais são opcionais e recolhidos no editor.
- Abas suportam setas/Home/End e foco por teclado. Sem encontro, adicionar
  conteúdo começa no escopo de toda a turma; atividades exigem encontro/aluno.
- Testes de navegador acompanham abertura dos editores, cancelamento,
  persistência e correção em desktop/mobile; a tela inicial não monta textareas.

## Consistência da interface

- Revisão visual das seis áreas da demo em 1440/390/320 px e login móvel.
  Filtros de Acompanhamento agora empilham sem sobreposição no celular.
- Button não combina estilo primário com ghost/danger; Input preserva a
  classe base ao receber classes locais. Textareas herdam tipografia, têm
  foco visível e redimensionamento vertical; controles usam esquema escuro.
- Aulas próprias têm títulos em linha inteira, cartões de conteúdo verticais,
  carregamento explícito, indicação de gravação e cancelamento da edição.
  Cursos usam ação destrutiva distinta e limpam erros ao abrir os diálogos.
- Turmas próprias mostram “Turma ativa/inativa” e plural correto de alunos.
- Verificado: 160 testes unitários e 12 E2E Chromium passam; a regressão
  cobre filtros sem sobreposição em 320/390 px, tipografia, botões secundários
  e cancelamento de edição. Não houve validação visual com Firebase real.

## Fluxo de aulas próprias e manutenção de cursos

- Aulas monta `ManualLessonsSection` com o adaptador privado ou local da demo.
  Turma/data/horário permitem registrar conteúdo e entregas; atividades
  pendentes seguem para Acompanhamento e recebem feedback/conclusão.
- Trocar turma, data ou horário limpa a edição para não mover registros
  acidentalmente entre encontros.
- Cursos próprios têm edição preservando ID/criação e exclusão confirmada;
  `manualCoursesApi.remove` usa a coleção da conta autenticada.
- O campo de backup tem nome acessível. README documenta o uso sem Kodland.
- Verificado: 160 testes web, lint, tipos e 8 E2E Chromium passam, incluindo
  criação/entrega/correção, persistência e manutenção de cursos em 1280/390 px.
  E2E usa a configuração externa do ambiente com Chromium instalado.
- Firebase real e build nativo Expo continuam sem validação nesta entrega;
  testes privados de cursos usam Firestore simulado.

- Preferência operacional do usuário: após concluir e validar alterações, criar
  commit e sincronizar a branch atual com o remoto automaticamente.

## Revisão corretiva — 22/10/2026

- A importação CSV valida todas as linhas na prévia e novamente antes de gravar.
  Horários exportados da mesma turma são reunidos ao reimportar.
- Ocorrências registram `curriculum_mode`: substituições não consomem a fila
  automática e aulas puladas a consomem intencionalmente; o editor expõe ambas.
- O dashboard amplia o horizonte das turmas ativas antes das projeções, gravando
  apenas ocorrências novas ou alteradas.
- Kodland fica oculta em Acompanhamento quando desativada. A disponibilidade usa
  ocorrências futuras e ignora canceladas/remarcadas.
- Verificação: lint, typecheck, 167 testes Vitest e build passam.
- Migração de preferências: contas antigas sem documento `preferences`, mas com
  `kodland_groups` já persistidos, recebem a integração Kodland ativa. Uma
  escolha explícita de desativação continua prevalecendo. Isso preserva
  atividades, presença e o botão de sincronização após a atualização.
- Acompanhamento usa agora uma navegação própria acima do painel: Atividades e
  Presença aparecem como abas compactas, sem subtítulos, e a aba ativa fica
  conectada visualmente ao conteúdo. O painel não repete o título da aba;
  filtros e busca ocupam diretamente sua primeira linha. A barra identifica
  explicitamente `Visualização`, `Agrupar por` e `Mostrar`, evitando seletores
  sem contexto. Em desktop, essas ferramentas ocupam o espaço livre à direita
  das abas, separadas visual e semanticamente da navegação; em telas menores,
  descem para uma linha própria. Cabeçalhos de turmas seguem o
  mesmo cartão. Validado no navegador em desktop e no Playwright responsivo.
- As preferências de Acompanhamento são persistidas no navegador por usuário:
  aba Atividades/Presença, Lista/Compacto, agrupamento e filtro de presença.
  A busca não é persistida para não ocultar resultados ao retornar à página.

## Operação web independente — 21/10/2026

- A operação manual ganhou preferências persistentes, cursos próprios, ocorrências
  de aula, presença e disponibilidade. A integração Kodland nasce desativada e
  só aparece nas telas Turmas, Aulas e Dados após ativação em Configurações.
- Cursos próprios têm CRUD, duplicação, arquivamento, módulos com quantidades
  diferentes de aulas e códigos derivados da estrutura real (`M7L1`). Ao salvar
  uma turma vinculada, as ocorrências são materializadas até o fim da turma ou
  por doze meses; cancelamento/remarcação não consome a sequência do curso.
- Atividades próprias seguem `atribuída → entregue → corrigida`, podem ser
  destinadas a todos ou a alunos selecionados e só entram nas pendências após
  uma entrega. Turmas com histórico financeiro/pedagógico não podem ser
  excluídas definitivamente: devem ser arquivadas.
- Acompanhamento abre em Atividades e Presença inclui grades das turmas próprias,
  inicialmente fechadas, com alunos ativos, datas reais no cabeçalho, código na
  célula, foco na última aula e registro dos quatro estados. Falta sem justificativa
  oferece somente o ícone do WhatsApp e mensagem editável com primeiro nome.
- O financeiro usa `manual_occurrences`: planejada/realizada é cobrada uma vez,
  cancelada/remarcada não é cobrada e snapshots recebidos continuam imutáveis.
  Quantidade ou presença de alunos não multiplica o valor.
- A tela Configurações reúne duração, pagamento, tarifa, mensagem, opt-in Kodland
  e disponibilidade; os horários livres exibidos já descontam aulas recorrentes.
- Dados e backup exporta/importa o esquema 3.0 com preferências, cursos,
  ocorrências, presença e disponibilidade, preservando leitura dos backups 1.0 e
  2.0. CSV de alunos e turmas tem prévia, validação antes de gravar, matrículas por
  e-mail e neutralização de fórmulas na exportação.
- A demo restaura todas as novas entidades apenas no navegador e não consulta
  Firebase/Kodland. CI dispara na branch `master`; seletor JSON tem nome acessível.
- Verificação local: typecheck, lint, 162 testes Vitest, cobertura, build e smoke
  Chromium. O smoke específico da jornada manual também passa sem requisições
  externas; executar `npm.cmd run web:e2e` para a suíte completa após mudanças.

- O Shell passou a manter uma área de página com altura mínima igual à janela.
  Resumo, Pagamentos, Turmas, Aulas, Acompanhamento, Dados e Administração
  marcam seu painel principal para ocupar o espaço restante quando há pouco
  conteúdo, sem limitar páginas que precisem crescer e rolar.

- Os links de Slides e Roteiro no modal compartilhado de materiais exibem
  ícones de download, preservando a abertura segura do recurso em nova aba.
- Ao abrir uma turma em Acompanhamento > Presença, a grade centraliza a última
  aula já ocorrida no horário de São Paulo. A roda do mouse navega
  horizontalmente para consultar aulas anteriores e próximas; nas
  extremidades, a rolagem vertical normal da página continua disponível.
- A mensagem de falta do WhatsApp usa blocos separados, código de aula no
  formato `M7.L4`, destaque compatível com WhatsApp para a gravação e o link
  isolado em sua própria linha. Os emojis 👋 e 🎥 reforçam a saudação e a
  gravação sem carregar o texto. A saudação usa somente o primeiro nome do
  aluno; o professor ainda pode editar antes do envio.

## Cronograma Kodland como fonte de verdade

- Confirmado diretamente na Kodland em 20/10/2026: `schedule_view` usa
  `timetable_time` para a ocorrência real. Na turma `PRM_BRA1919_SEG-19`, a
  aula global 30 (`M8.L2`) está em `2026-10-19T22:00:00Z` (19h em São Paulo).
  As gravações ficam em uma fonte separada do Backoffice,
  `zoom_recording/get_videos_by_student_group_id/{groupId}`, e devem ser
  anexadas pelo `lesson_id`, priorizando `s3_url` e depois `download_url`.

- Confirmado: nas turmas sincronizadas, datas, quantidade de aulas, horários
  e link de gravação devem ser determinados exclusivamente pelo cronograma da
  Kodland. A lista de presença apenas vincula o status de cada aluno à
  ocorrência já definida no cronograma.
- O parser da agenda preserva todas as listas de ocorrências devolvidas pela
  Kodland; não pode escolher uma lista curta (`items`) e ignorar `schedule`,
  que contém o cronograma completo.
- Quando a lista geral da turma divergir do calendário (por exemplo, após uma
  aula pulada), o calendário deve prevalecer no merge para data, horário e
  gravação da ocorrência.
- A agenda por turma deve percorrer as páginas de ocorrências: a resposta
  padrão da Kodland limita a lista a 30 aulas, embora o cronograma oficial da
  turma possa conter todas as 40 aulas do curso. Se a Kodland ignorar a página
  seguinte e repetir o mesmo conteúdo, a coleta para imediatamente.
- Algumas respostas colocam a primeira lista em `results` e o cronograma
  completo em `data.schedule`. O parser deve coletar listas conhecidas em
  todos os níveis relevantes, sem retornar ao encontrar a primeira delas.
- Como a forma do payload da Kodland varia, toda lista aninhada é candidata a
  cronograma; somente registros com data, número de aula ou código `Mx.Ly`
  são aceitos. Isso evita importar materiais e metadados como se fossem aulas.
- Confirmado: a rota de sincronização não pode reduzir a resposta da agenda ao
  primeiro `items`/`results`; em grupos como `PRM_BRA1919_SEG-19`, essa lista
  tem só 30 ocorrências, enquanto `data.schedule` contém o calendário oficial
  completo (incluindo M8.L2 em 19/10). Ela usa `kodlandLessonEntries` antes de
  paginar para preservar todas as ocorrências aninhadas.

## Dados e backup

- A tela prioriza três ações: sincronização completa em um cartão compacto,
  backup/restauração no mesmo painel e área de exclusão recolhida em “Opções
  avançadas”. Em telas pequenas, exportação e restauração ficam empilhadas.

## R15 — Turmas próprias e demo local

- A organização de turmas pessoais concentra busca e ações no cabeçalho para
  criar grupo e criar turma. Cada grupo é um quadro independente, como o de
  Turmas Kodland, e mostra configuração e lixeira; grupos com turmas mantêm a
  lixeira desabilitada para evitar exclusão em cascata. A lixeira da turma pede
  confirmação e remove também conteúdos e atividades próprias vinculadas,
  tanto no Firestore quanto na demonstração local.
- O cabeçalho de turmas pessoais fica antes das turmas Kodland e oferece busca
  por grupo, turma ou aluno, além de atalhos compactos para criação. A tarifa é
  configurada por turma; o modal da turma também controla se ela está ativa,
  sem apagar seu histórico ao desativar ou reativar.
- Turmas próprias/alunos ficam em coleções privadas Firestore; horários
  recorrentes múltiplos, tarifas com vigência, dia de recebimento por turma,
  conteúdo e atividades manuais compartilham o cálculo financeiro do Resumo.
- A tela de Turmas separa o agrupamento virtual **Turmas Kodland** (somente
  sincronização) de **Turmas pessoais**, organizadas por `manual_class_groups`.
  Cada turma concentra horários, alunos, tarifa e dia de recebimento; turmas
  pessoais legadas sem `group_id` ficam em “Sem grupo” até serem movidas.
- Turmas Kodland exibem o resumo financeiro diretamente nas linhas; a tarifa e
  o dia de recebimento de cada grupo são configurados pelo ícone de ajustes no
  cabeçalho, que abre a seleção dos grupos sem repetir o botão em cada linha.
- Cada turma Kodland também tem lixeira com confirmação. A exclusão é uma
  ocultação local persistente por `external_id`, evitando que a turma reapareça
  ao recarregar ou sincronizar no mesmo navegador sem apagar o histórico da
  plataforma.
- O modal de configuração financeira dos grupos Kodland usa formulário em duas
  colunas no desktop, rótulos com espaçamento consistente e ação alinhada; em
  telas estreitas, os campos voltam para uma coluna.
- As ações de cada turma Kodland ficam em um menu de três pontos com edição de
  nome e exclusão confirmada. O nome personalizado é persistido localmente por
  `external_id`, assim como a ocultação da turma.
- Os grupos pessoais seguem o mesmo padrão visual das Turmas Kodland: painel
  independente, linhas de turma com curso/status, horários, alunos e menu de
  ações. Somente Kodland mantém o botão de sincronização no cabeçalho.
- A configuração compartilhada das turmas Kodland também permite alterar o
  nome exibido do grupo. O rótulo e os nomes personalizados são persistidos no
  navegador; o botão de confirmação permanece apenas como “Salvar”.
- `/demo` usa os mesmos componentes de Turmas, Aulas e Correções com adaptador
  local em `demo-manual-adapter.ts`; o estado fictício persiste em
  `nexusclass.demo.v2` e é filtrado em `demo-storage.ts`. O seed inclui o
  grupo pessoal fictício “Turmas autônomas” e sua turma; grupos, alunos e
  turmas criados pelo visitante persistem e são restaurados juntos. Nenhuma
  ação manual da demo deve chamar Firebase ou Kodland.
- O backup privado v2 inclui registros manuais e aceita v1. Recebidos guardam
  snapshot; o backfill de recibos legados ocorre no primeiro acesso. A demo
  também congela pagamentos recebidos localmente.
- Verificação: 125 testes unitários, typecheck, lint, build e smoke Chromium
  da demo passaram; o smoke monitorou ausência de chamadas Firestore/Kodland.
  Smoke autenticado de Firestore ainda depende de uma conta de teste.

## Demonstração fiel para visitantes

Direção atual: entrada `/` abre login com botão “Entrar como visitante”.
Visitante e conta privada compartilham UI e cálculo de domínio; somente
persistência e permissões variam. Próximas tarefas independentes: entrada
(page/AuthForm/demo navigation) e cálculo financeiro compartilhado
(api/demo-snapshot/testes). Verificação final depende de ambas.

Dependências: adaptadores de conteúdo (Resumo/Pagamentos/Turmas/Aulas),
ShellFrame puro e conteúdo Correções/Dados são extrações independentes em
arquivos disjuntos. A integração `/demo` depende dessas três entregas;
validação e publicação dependem da integração. Critério: mesmas estruturas
e estilos privados, sem autenticação, telemetria ou chamadas de APIs na demo.

- [x] Reutilizar grade/resumo e financeiro reais com adaptadores locais, sem
  chamadas Firebase/Kodland; preservar comportamento privado padrão.
- [x] Substituir demo de CRUD manual por menu e telas reais (Resumo, Pagamentos,
  Turmas, Aulas, Correções, Dados e backup), com dados fictícios e ações locais.
  Remover Alunos separado; preservar identidade visual e modais.
- [x] Validar build/lint/testes e navegação na demo publicada; documentar o que
  é simulado, atualizar screenshot/README e sincronizar ao concluir.

- Confirmado: `/demo` usa ShellFrame e os conteúdos reais de todas as páginas,
  extraídos em `components/*-page.tsx`; wrappers privados preservam AuthGuard.
  `api.calculateDashboard` é o cálculo puro compartilhado com a conta privada.
  Não manter uma segunda implementação de regras financeiras na demo.
- Persistência visitante: `nexusclass.demo.v2` e notas `nexusclass.demo.note.*`.
  Restauração aceita somente ações permitidas, mantendo identidades/links do
  seed fictício; não monta AuthGuard, telemetria ou integrações privadas.
  Sincronização e materiais externos são simulados; arquivos pessoais e
  administração são indisponíveis. Entrada privada continua protegida.
- Confirmado localmente: build, typecheck e 105 testes; navegador verificou
  entrada visitante sem credenciais, filtros/correção, persistência após reload,
  reset, modais sem credenciais e recálculo financeiro. Screenshot sintético
  em `docs/images/nexusclass-demo.png`. Vercel `a0d2ced` publicado com sucesso;
  teste no domínio público confirmou login → Entrar como visitante → grade
  sem credenciais. Código entregue em `fbee0e4` + correção `a0d2ced`.
- Vercel `fbee0e4` falhou em TS7006 nos handlers opcionais de `Link` em
  ShellFrame e KodlandSummary, embora o build local tenha passado. Tipar
  eventos como `MouseEvent<HTMLAnchorElement>` explicitamente e verificar
  o build remoto, não inferir publicação pelo teste local.
- Causa da diferença confirmada: instalação local TypeScript 7.0.2 diverge do
  manifest 6.0.3. Para reproduzir Vercel, executar `npx --package=typescript@6.0.3
  tsc --noEmit -p <frontend/tsconfig.json>` fora do projeto (dentro dele o npx
  seleciona o binário local). Nenhuma dependência/versionamento foi alterado.

- O modal de log administrativo limita altura ao viewport e rola a tabela
  internamente, com cabeçalho das colunas fixo. Ao corrigir modais longos,
  considerar a regra global tardia `.modal-dialog { overflow: visible; }`:
  usar seletor específico e `min-height: 0` no conteúdo flex rolável.

## Correções — abertura externa restaurada

- A pedido do usuário, “Corrigir” voltou a abrir o link individual da Kodland
  em uma nova aba. Modal, navegação incorporada e seus estilos foram removidos.
  A atualização de correções continua usando as credenciais salvas.

- Teste real de login automático em 14/10 (Lucas, tarefa 110876): SSO com
  credenciais locais retornou sessão; middleware Learn aceita `token` e
  `refresh_token`, mas o iframe exibiu “Não é possível acessar a página”,
  inclusive após “Tentar novamente”. O plugin público `user-store` inicializa
  perfil/roles pelos cookies antes do middleware de tokens da URL; o iframe
  não recebeu a sessão da aba autenticada. A tentativa `bbbe4b2` foi retirada
  após falhar no teste. Não adicionar login por tokens como solução validada;
  é necessário suporte da Kodland ao bootstrap do perfil no contexto incorporado.


- O cabeçalho da grade exibe a última atualização bem-sucedida em horário de
  São Paulo. O instante é persistido por usuário em `sync_status/schedule`
  após sincronizações `schedule` ou `essential`; correções e falhas preservam
  a data anterior. Contas sem esse registro exibem “não registrada”.

- Teste real de 14/10 reproduziu Rafael (07/10, 20h) pendente após atualização,
  embora a Kodland exibisse relatório concluído. O código público do modal
  confirmou a fonte: `extra_lesson_reports/by_extra_lesson/{extra_lesson_id}/`
  e campo `outcome: completed`; consultar `extra_lesson_requests/{id}/` não
  verifica esse relatório. A sincronização passou a consultar o endpoint de
  relatório usando o ID da aula, separado do UUID da solicitação.
  Validado em produção após o deploy `a684618`: Atualizar grade promoveu Rafael
  de pendente para realizada sem intervenção manual; competência de novembro
  aumentou de R$ 495 para R$ 525. Typecheck, lint e 36 testes específicos passaram.

- A reconciliação de aulas extras também identifica a mesma ocorrência quando
  a Kodland troca o ID entre a agenda e a confirmação do aluno: prioriza o
  `request_id` e usa aluno + data + horário como contingência. Assim, uma
  extra marcada manualmente como pendente volta a ser promovida para realizada
  quando a plataforma a confirma.

- O atalho **Feriados** no cabeçalho abre um calendário mensal com feriados
  nacionais derivados localmente e feriados personalizados por usuário. Dias
  nacionais são somente leitura; o usuário pode criar ou remover seus próprios
  dias. Em competências abertas, aulas em feriado ficam fora da previsão sem
  alterar a agenda Kodland. A exceção `BILLABLE` permite contabilizar uma
  reposição; competências recebidas preservam o histórico.

- A sincronização completa em **Dados e backup** agora também carrega os
  materiais das aulas pendentes (slides, roteiros, tarefas em sala e lição de
  casa). A carga é dividida automaticamente em lotes de quatro aulas, com no
  máximo duas consultas detalhadas simultâneas, sem escrita na Kodland. Aulas
  cujo material já está `ready` ou `empty` são preservadas e não voltam a ser
  consultadas em sincronizações futuras.

- A sincronização completa da Kodland foi centralizada em **Dados e backup**.
  Resumo oferece apenas atualização leve da grade, Turmas atualiza turmas ou
  responsáveis e Correções atualiza somente pendências. A carga completa ainda
  é repartida: dados essenciais primeiro e correções por turma depois.

- O usuário pode optar por salvar as credenciais da Kodland neste navegador.
  O app cifra os dados com AES-GCM e os guarda em IndexedDB com chave WebCrypto
  não exportável, recuperando-os antes do gerenciador nativo de senhas. A senha
  não é enviada para Firestore, não fica em `localStorage` e não requer variável
  extra na Vercel; o aviso de sucesso confirma quando o navegador concluiu a
  gravação local.

- Para extras, um `completed: false` antigo da Kodland não anula mais evidência posterior no mesmo evento: status de realização, flag positiva ou gravação marcam a aula como realizada; cancelamento e reagendamento preservam a pendência.

- A reconciliação de extras só remove registros antigos quando todas as fontes necessárias responderam; falhas parciais preservam extras e a decisão manual de pendência. Cancelamentos e reagendamentos prevalecem sobre flags de conclusão obsoletas, e uma extra do dia atual só é contabilizada após seu horário final.

- A conciliação de extras atualiza uma pendência quando a agenda do aluno confirma a mesma ocorrência. Além do ID estável, ela usa aluno + data + horário apenas como contingência para IDs diferentes entre a grade e o perfil; reconhece campos de conclusão e status como `Conducted`, sem concluir aulas futuras pela data.

- A sincronização completa agora é uma ação única na grade: salva primeiro turmas, alunos, agenda e aulas e depois atualiza correções em lotes de uma turma, sem pedir novamente as credenciais. A atualização de grade é leve e específica. Para extras, a agenda do professor seleciona os alunos a consultar; extras pendentes sem decisão manual também são revisadas, evitando consultar todos os perfis.

- O cabeçalho exibe o atalho `Administração` exclusivamente para `ezeklobo.dev@gmail.com`, que também é o administrador proprietário inicial validado no servidor; `ADMIN_EMAILS` pode adicionar outros administradores. O painel `/admin` ocupa toda a largura disponível, lista contas Firebase (inclusive sem acesso registrado), mostra apenas o botão para abrir o modal de cadastro e permite remover contas comuns após confirmação. As rotas protegidas criam e removem a conta via Firebase Admin, sem expor credenciais no navegador; a própria conta em uso e a conta proprietária são bloqueadas contra remoção acidental, e a remoção preserva os registros de auditoria.

- O painel `/admin` monitora acessos do app web via rotas servidor autenticadas (`/api/audit` e `/api/admin/analytics`): registra sessões, último pulso ativo e visitas de página em coleções administrativas que não são expostas ao navegador. O acesso é restrito por `ADMIN_EMAILS` e exige `FIREBASE_SERVICE_ACCOUNT_JSON` no ambiente de servidor; consulte `docs/FIREBASE.md` antes de publicar.

- Administração também oferece um log por usuário: cada visita de página registra entrada, última atividade e tempo ativo em `admin_page_visits`; o modal “Ver log” apresenta essas ocorrências no período selecionado. O tempo considera apenas a página em primeiro plano e é aproximado pelos pulsos periódicos.

- A navegação web tem uma única fonte de verdade em `frontend/src/lib/routes.ts`: o rótulo do menu também alimenta o título do topo. A antiga divergência de Resumo/Sua rotina e Dados/Seus dados foi removida; a área de dados está nomeada `Dados e backup`.

- O NexusClass possui um tutorial “Como usar” em Resumo, Pagamentos, Turmas, Aulas, Correções e Dados. A abertura é exclusivamente manual pelo botão do cabeçalho, inclusive em primeiro acesso ou após atualizar versões. O assistente inicial também deixou de ser montado no Shell para evitar outro guia automático. O progresso dos roteiros abertos manualmente continua salvo por usuário no Firestore.
- Atualizar Turmas executa `essential` e depois `profiles`, antes de recarregar os alunos. A etapa de perfis consulta o backoffice e grava contatos do aluno e do responsável, preservando valores anteriores quando a resposta omite campos. O parser mantém os contatos aninhados do responsável separados dos contatos do aluno.
- Incidente de isolamento de credenciais: o cofre Kodland anteriormente tinha uma entrada global por navegador. Agora grava/lê `kodland:{firebaseUid}`, ignora o registro legado global e não usa fallback automático do gerenciador de senhas. Dados e backup deixou de recuperar o username global de localStorage. AuthGuard limpa/remonta a tela ao trocar de usuário; sync rejeita respostas de outra sessão e syncAll verifica a conta entre etapas. Credenciais antigas precisam ser informadas novamente em cada conta. Dados já importados incorretamente não foram apagados.
- Referência de produção `53098be3-0a76-41e3-856d-9b367a088110`: logs Vercel confirmam login bem-sucedido e 3 turmas; a falha real era `material_denied` antes do catálogo, ao solicitar uma turma antiga fora da conta Kodland atual. `syncAll` limita materiais aos `group_ids` ativos retornados por `essential`. Erros `material_not_authorized` agora distinguem permissão de material de credenciais inválidas; teste de regressão cobre registros remanescentes de outra conta sem consultá-los ou apagá-los.
- O cabecalho nao exibe mais “Painel pessoal” nem saudacao duplicada: titulo da pagina fica centralizado e o perfil compacto permanece no canto direito.
- Grade, Correcoes e Turmas usam o mesmo fluxo de sincronizacao: o e-mail e lembrado no navegador; apos sucesso, o app guarda usuario e senha em um cofre AES-GCM local no IndexedDB e oferece tambem ao gerenciador de senhas nativo. Ao reabrir qualquer modal, recupera automaticamente a credencial local. A senha nunca e salva no localStorage nem no Firebase; em falha, ela permanece no formulario para nova tentativa. O snapshot e escrito em lotes de ate 400 operacoes para nao exceder o limite do Firestore. A Kodland retorna 403 para credenciais recusadas, tratado como erro de usuario/senha invalida.
- As aulas extras na grade distinguem apenas pendente e realizada; uma aula futura sempre permanece pendente ate sua data, mesmo que a API a marque prematuramente como concluida. Uma aula realizada (por status, gravacao ou confirmacao manual) compoe o extrato e usa borda roxa, distinta do azul das aulas de turma. O card extra abre um modal para o professor marcar Pendente ou Realizada; essa decisao manual e preservada nas proximas sincronizacoes.
- Os indicadores de Turmas, Alunos e Correcoes pendentes no resumo usam formato compacto em linha para priorizar a grade semanal.
- Em desktop, o resumo reduz os espacamentos verticais e a altura do carrossel para manter grade e competencias na mesma tela quando houver espaco suficiente; telas menores preservam a rolagem normal.
- Em `/classes`, a tela exibe somente as turmas sincronizadas da Kodland; o acordeao mostra o nome da turma e a quantidade de alunos ativos. Considera-se ativo somente o aluno com status `Admitted`/`Admitido`; expulsos, trancados, desligados e estados desconhecidos ficam fora da contagem e do ranking. A lista e ordenada pela pontuacao de atividades, com posicao e pontos. Os dados de progresso, responsavel e atalhos de contato/perfil ficam no modal individual acionado pelo aluno.
- Em `/corrections`, o filtro Turmas lista todas as pendencias agrupadas por turma; Alunos e Aulas preservam a turma como primeiro nivel e subdividem internamente por aluno ou por aula.
- Em `/corrections`, cada turma agora e uma secao visual propria, com contador de pendencias; os cartoes separam aluno/status, aula, atividade e acoes compactas para manter a leitura uniforme.
- Em `/corrections`, as turmas iniciam recolhidas. O atalho Corrigir usa o link individual `learn.kodland.org/.../task/{tarefa}/check/{aluno}` quando a Kodland nao entrega um URL especifico no snapshot.
- Em `/corrections`, o botao “Atualizar correcoes” pede a senha temporaria, usa o e-mail lembrado no navegador, sincroniza o snapshot pedagogico e recarrega as pendencias.
- O modal de materiais nao repete o identificador da aula no topo. Todos os modais usam icone de fechar acessivel; na aba Alunos, “Abrir na plataforma” fica centralizado ao final.
- O modal de cada aula tem o icone de anotacao: ele abre uma folha privada por aula para salvar observacoes e resumos do roteiro no namespace Firebase do professor.
- O modal de uma turma na grade alterna entre Aula e Alunos. A aba Alunos mostra apenas alunos ativos daquela turma, ordenados pelos pontos atuais do resumo de progresso sincronizado.
- No modal da grade, as setas, o acesso aos alunos e o indicador Hoje, Passada ou Proxima ficam em uma unica faixa. Na tela de alunos, o indicador central vira um atalho para voltar ao conteudo da aula. Quando a aula exibida diverge da programada para a semana, o titulo principal fica laranja e o centro da faixa exibe “Voltar para a aula atual”, sem aviso adicional.
- As duas opcoes desse modal usam a mesma altura e rolagem interna. Aula oferece “Abrir na plataforma”; Alunos oferece o atalho direto para a turma e seus alunos na plataforma.
- R9 foi validada localmente com typecheck, 41 testes Vitest, lint, build e os dois smoke tests Chromium das rotas privadas. A verificacao visual com dados reais ainda exige uma sessao Firebase autenticada apos sincronizacao.
- Em `/lessons`, as aulas sincronizadas e os cursos importados agora sao exibidos em secoes por modulo; a ordem do catalogo e preservada dentro de cada modulo e aulas sem identificacao de modulo ficam no final.
- Em `/lessons`, o historico financeiro manual, seus filtros e o cadastro manual de aula extra foram removidos; a tela concentra cursos e materiais sincronizados/importados.
- Em `/payments`, cada competencia mensal abre um modal de extrato com totais, separacao entre aulas normais e extras e todos os lancamentos que compoem o valor; confirmacao e estorno permanecem no mesmo modal.
- No resumo, os destaques de pagamento anterior/proximo foram substituidos pelo carrossel de competencias mensais; ele centraliza a proxima competencia, permite navegar por setas, arraste e rolagem, e nao exibe a acao “Ver completo”.
- O carrossel de competencias no resumo tem um icone de visibilidade no canto superior direito; ele oculta ou reexibe os dados financeiros e preserva essa preferencia no navegador.
- Em `/payments`, as competencias mensais usam carrossel lateral: o proximo pagamento inicia centralizado, os vizinhos ficam nas laterais e as setas movem o foco. O cartao central abre o extrato; valor e status ficam na mesma linha.
- Nas competencias mensais do resumo e de `/payments`, as etiquetas Previsto, Vence hoje e Em atraso abrem as opcoes para marcar o pagamento como Pago ou Em atraso. A escolha e persistida no documento financeiro do professor; na ausencia de escolha manual, o status continua sendo calculado pela data de vencimento.
- Em `/payments`, os cards separados de pagamento anterior/proximo foram removidos; o carrossel e a unica visao de navegacao por competencias.
- Em `/payments`, o carrossel tambem aceita arraste horizontal. Cada cartao mostra mes/data de vencimento, status, valor, numero de aulas e atalho centralizado para o extrato; `Ver completo` alterna para a lista de todas as competencias.
- O carrossel de pagamentos tambem responde ao scroll do mouse e anima o deslocamento dos cartoes; o titulo acima dele acompanha o mes da competencia central.
- O extrato permite classificar aulas normais como contabilizaveis, substituicao, feriado ou cancelada. A classificacao e preservada por aula sincronizada ou por previsao recorrente e recalcula a competencia; pagamentos recebidos ficam protegidos contra essas alteracoes.
- Os destaques Anterior e Proximo no resumo abrem o mesmo extrato gerenciavel de `/payments`: ele permite alterar o status financeiro e adicionar aula extra ao mes da competencia, atualizando o total apos salvar.
- Os cartoes do carrossel nao iniciam mais o gesto de arraste ao receber um clique; assim, `Abrir extrato` abre o modal de forma confiavel, enquanto setas, scroll e a area livre do carrossel permanecem para navegacao.
- Na grade do resumo, blocos de disponibilidade voltaram a abrir um modal compacto com o intervalo cadastrado; o modal de materiais continua restrito a aulas/turmas.
- Na grade semanal, disponibilidade e deduplicada por dia/intervalo e removida dos trechos ocupados por aulas ou extras; periodos livres restantes continuam visiveis.
- Em `/lessons`, turmas do mesmo `course_id` compartilham um unico cartao e as aulas sao deduplicadas pelo indice global; o modal combina os materiais presentes. O catalogo de importacao e consultado no servidor e nao expoe os IDs dos cursos.

- A sincronização pedagógica materializa todas as aulas do catálogo de cada curso por turma e salva tarefas em sala, lições de casa, slides e roteiros; as consultas de detalhes são limitadas globalmente a duas simultâneas.

- A persistência identifica cada aula pelo par turma+aula, preserva materiais já obtidos quando uma consulta pontual falha e não substitui horários disponíveis ou extras se a origem não estiver acessível.

- A agenda (extras e disponibilidade) é sincronizada antes da importação detalhada dos materiais do curso para impedir que consultas extensas interfiram na grade semanal.

- Em `/lessons`, cada aula abre um modal sob demanda com tarefas em sala, lição de casa, slides e roteiro; a lista mantém apenas identificação e o atalho “Ver materiais”.

- A grade usa o índice global (posição 1-based no catálogo do curso) separado do número local da aula dentro do módulo; assim, uma ocorrência M7L28 associa à 28ª aula do curso, cujo título pedagógico pode ser M7.L4.

- O modal de materiais é compartilhado entre a grade e `/lessons`. A sincronização numera o catálogo em ordem global, extrai o índice dos eventos de cronograma e preserva o código local MxLy no título; a grade associa por índice global, ID ou título e usa data/horário como apoio. O seletor fica como contingência somente quando o cronograma não traz vínculo.

- O resumo permite abrir os blocos azuis de turma em um modal com turma, módulo, aula e atalhos para slides, roteiro, atividade e aula. A tela `/lessons` lista as aulas sincronizadas agrupadas por curso e turma.

- A sincronização pedagógica importa grupos, alunos, revisões e aulas no Firestore.
- Materiais de aula são enriquecidos pelo catálogo do curso: apresentação e roteiro vêm de `materials?lesson=...`; atividade de casa vem de `tasks/get_tasks_list?lesson=...&is_hw=true`.
- A tela `/classes` mantém turmas em acordeão e mostra links da aula anterior e próxima quando o snapshot contém os URLs.
- O resumo mostra a agenda semanal com início e término; há navegação entre semanas. As extras consultam o cronograma canônico do professor (`get_teacher_extra_lessons_timetable`) para a semana anterior, atual e duas seguintes, inclusive eventos ISO com `start` e `end`, sem efetuar escrita na Kodland.
- Na grade semanal, o dia atual recebe borda azul e o indicador “Hoje” no cabeçalho para facilitar a orientação visual.
- Validação local executada: `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run lint` e `npm.cmd run build` em `frontend`.
- O payload real das extras usa `extra_lesson_id`, `student_full_name`, `start_time` e `end_time` em UTC; o importador converte os horários para São Paulo. Os eventos visuais `start/end/title` eram uma transformação da interface, não o contrato da API.
- Próximo passo operacional: publicar e sincronizar novamente; validar a grade de quarta-feira para Lucas Martin e Rafael Coppola. O usuário autorizou acionar a sincronização com os campos preenchidos no navegador.

- O guia "Como funciona?" de Resumo e Pagamentos foi atualizado para a versão 3: explicações curtas acompanhadas de tópicos objetivos, inspirados no padrão consultivo do SGPI. A etapa da lista completa agora explica corretamente que ela já está aberta e que o botão alterna para o carrossel.
- O destaque das competências usa o carrossel como foco visual, evitando que a moldura termine antes dos cartões. Os modais de aula e extrato passaram a oferecer uma seção expansível “Como usar”, com orientações pontuadas.

- R13 mantém as atualizações específicas leves: Correções continua com ação própria e responsáveis podem ser atualizados explicitamente em Turmas. Já a ação **Sincronizar tudo** em Dados e backup complementa a carga com os materiais pendentes, em lotes seguros; o modal sob demanda permanece como contingência para uma aula que tenha falhado.
- Cada aula salva o `source_lesson_id` original da Kodland além do ID Firestore composto. Materiais e status financeiro existentes são preservados em uma sincronização leve e uma falha posterior não remove links já carregados.
- A rota limita a concorrência, aplica timeout por chamada, repete somente erros transitórios e devolve uma referência rastreável ao exceder o orçamento. A gravação mantém um marcador `sync_status/kodland` por usuário e só marca conclusão após os lotes; os dados novos são gravados antes das exclusões seguras.
- R13 foi validada localmente com typecheck, lint, 75 testes Vitest, build e diff check. A validação operacional em uma conta Kodland maior e a confirmação dos limites Vercel permanecem pendentes de acesso autorizado; por isso não há `maxDuration` fixado no código.
- A persistência da sincronização deduplica grupos, alunos, aulas, extras, disponibilidade e correções pelo ID do documento antes de montar cada lote Firestore; isso evita que um mesmo documento apareça duas vezes no batch. O commit tem uma repetição segura para falhas transitórias e o erro exibido agora diferencia permissão, indisponibilidade e incompatibilidade dos dados sem expor conteúdo sensível.
- Antes de cada escrita Kodland, campos `undefined` são removidos recursivamente do payload. Isso protege contas cujo retorno não contém algum campo opcional, pois o Firestore rejeita `undefined` como argumento inválido.
- Quando os materiais de uma aula ainda não foram carregados, o modal apresenta as credenciais em um painel próprio de coluna única e usa a classe visual padrão de campos (`input`); isso evita o layout em duas colunas e o fundo branco dos controles nativos.
- Em Turmas, cada acordeão mostra o nome/identificador da turma, a quantidade de alunos ativos e uma segunda linha com o curso associado, facilitando distinguir turmas semelhantes.
- Os grupos pessoais agora usam o mesmo padrão visual dos cartões Kodland, com menu de três pontos para editar/excluir turma; o grupo Kodland mantém sincronização, configuração financeira compartilhada e ganhou lixeira no cabeçalho com confirmação para ocultar suas turmas localmente.
- Em Aulas, o catálogo agora reúne cursos Kodland e cursos manuais em uma única seção. O botão Criar novo curso gera módulos e aulas e permite cadastrar, por aula, atividades, roteiro, slides e lição de casa; dados manuais persistem no modo visitante e no Firestore autenticado.
- Em Correções, a ação de atualização usa apenas o ícone de sincronização, com tooltip, aria-label e animação durante o carregamento para manter o cabeçalho compacto.
- Os cartões de grupos pessoais seguem o cabeçalho Kodland: título em 1,1rem, resumo de turmas/alunos alinhado à direita e menu de turma com z-index elevado para sobrepor os cartões vizinhos.
- Os ícones de atualização agora têm largura/altura fixas de 42px e não encolhem em layouts flexíveis ou telas estreitas, mantendo o padrão visual da tela Turmas.
- O painel de turmas pessoais não exibe mais o convite para cadastrar a primeira turma quando já existem turmas Kodland sincronizadas; durante o carregamento da Kodland o convite também não pisca na tela.
- Avisos de sucesso/status (`.notice`) agora são toasts temporários fixos no canto inferior direito, com animação e responsividade, sem deslocar os painéis. O aviso equivalente da demonstração usa o mesmo padrão; erros de validação continuam inline junto ao formulário.
- A antiga tela Correções foi renomeada para Acompanhamento. Ela abre por padrão na aba Atividades; Presença mantém o filtro inicial Alunos que faltaram, oferece abas Todos/Presentes, prepara uma mensagem editável antes de abrir o WhatsApp e continua acessível pelo seletor do cabeçalho. A sincronização tenta os endpoints de presença da Kodland por aliases (`attendance`, `attendance_history`, `students_attendance`) e salva a coleção `kodland_attendance`; os nomes exatos do endpoint precisam ser confirmados com uma resposta real da conta Kodland.
- A presença aceita respostas planas e agrupadas por aluno (`students`, `attendance_data`, `student_attendance` etc.). Estados `UNEXCUSED`, `UNJUSTIFIED`, `NOT_PRESENT`, `NOT_ATTENDED` e flags booleanas de ausência são normalizados como `ABSENT`; estados com justificativa explícita continuam `EXCUSED`, para que o filtro padrão mostre faltas não justificadas da Kodland.
- Confirmado no navegador: a grade oficial da Kodland obtém a presença em `student_groups/{groupId}/get_students_main_data`, dentro de `progress_info[].lessons_data[].attendance_status`; os códigos são `0=ausente`, `1=justificado`, `2=presente` e `9=não marcado`. A sincronização usa essa fonte como fallback/principal e, após o deploy `52da515`, a tela Acompanhamento exibiu 73 registros reais, incluindo faltas e links de aviso/gravação.
- Em Acompanhamento > Presença, as turmas iniciam recolhidas e mostram somente alunos ativos. Cada turma usa uma grade compacta com a data da aula no cabeçalho compartilhado e o código local (por exemplo, `M7L3`) dentro de cada bloco colorido. O código local vem exclusivamente da aula correspondente no catálogo/cronograma sincronizado, sem supor uma quantidade fixa de aulas por módulo; quando não há associação confiável, a interface mostra `Aula` em vez de inventar o índice. Quando a presença não traz data, a interface a recupera dessa mesma aula no calendário. Todas as linhas se movem juntas em uma única rolagem horizontal, e mudanças de módulo recebem separação lateral. O filtro padrão seleciona alunos com falta sem esconder as demais aulas; cor, legenda e hover comunicam a situação. Cada bloco vermelho abre um modal com mensagem editável sobre aquela aula e inclui o link direto da gravação quando disponível, usando a plataforma Kodland como alternativa.
- O cabeçalho principal separa o título da página do bloco de ações em colunas proporcionais, evitando sobreposição com Feriados, Administração, Como usar e perfil. Entre 721 e 900 px ele organiza título e ações em duas linhas; em telas menores aproveita a largura liberada pelo menu inferior. Validado com lint, typecheck e `git diff --check`.
- O cabeçalho interno de Acompanhamento reúne resumo, abas Presença/Atividades, busca e atualização em uma única barra. A busca ocupa o espaço restante no desktop e quebra como uma linha completa em larguras intermediárias; o botão de atualização permanece quadrado também no celular.
- As datas de Acompanhamento > Presença usam primeiro a aula correspondente no cronograma e, somente sem uma ocorrência datada, recorrem ao registro de presença. Quando a Kodland omite a data, a interface usa a ocorrência datada mais próxima, a próxima aula ou o início da turma como âncora semanal e desloca pelo `course_index` global real; não presume quantidade fixa de aulas por módulo. A demonstração fornece os grupos ao mesmo resolvedor. Verificado no Chromium: cada cabeçalho exibiu `dd/mm` e nenhum mostrou “Sem data”.
- O cofre local de credenciais recebe usuário e senha diretamente após uma sincronização bem-sucedida. Antes, os campos já estavam `disabled` e por isso eram omitidos pelo `FormData`, impedindo qualquer gravação; durante a sincronização agora ficam somente leitura. O cofre continua em IndexedDB com AES-GCM e chave não exportável, sem senha em `localStorage` ou Firebase.
- A grade de presença usa o `lesson_id` numérico da Kodland somente para localizar o `course_index` global correspondente no catálogo e calcula o número local pela posição real da aula dentro do módulo (por exemplo, índices globais 25–28 do módulo 7 → `M7L1`–`M7L4`). Um código `MxLy` vindo da presença só é contingência quando não há associação com o catálogo; na sincronização, a posição dentro de `lessons_data` prevalece, sem assumir quatro aulas por módulo.
- Em Acompanhamento > Presença, o cronograma é a fonte canônica da ocorrência: a grade cria suas colunas a partir de todas as aulas datadas da agenda, com data, horário e gravação do calendário, incluindo encontros futuros. A lista de presença só fornece o status de cada aluno. A sincronização de Acompanhamento atualiza também o cronograma da turma e anexa cada registro à aula correspondente antes de salvar; datas ou gravações vindas da presença são apenas contingência.
- Na junção entre presença e cronograma, um título genérico `Aula` do calendário
  não pode apagar o código `Mx.Ly` obtido de `progress_info[].lessons_data`.
  A grade vincula essa amostra à coluna agendada por ID/índice global: a data e
  o horário continuam vindo do cronograma, enquanto módulo e aula local vêm da
  estrutura real do curso, sem presumir quantidade fixa por módulo.
- Confirmado diretamente nas três turmas reais em 21/10/2026: o cronograma
  alterna o `M` latino (U+004D) e o `М` cirílico (U+041C) nos títulos das
  aulas. O parser aceita ambos e normaliza a exibição para `M7L4`; sem isso,
  títulos como `М10.L4` eram exibidos como `Aula`, sobretudo em aulas futuras.
- A revisão responsiva de 21/10/2026 mantém as seis áreas visíveis na barra
  inferior em 390 px, com rótulos móveis compactos, suporte à safe area e sem
  rolagem horizontal da página. A navegação expõe `aria-current`, oferece o
  atalho “Pular para o conteúdo” e respeita `prefers-reduced-motion`; botões de
  menu de turma têm área de toque maior e o seletor de backup possui rótulo.
- O login oferece recuperação de senha por e-mail com resposta que não revela
  se a conta existe. A tela também diferencia e-mail inválido, excesso de
  tentativas e falha de rede.
- A persistência da sincronização combina operações compatíveis, usa índices
  em memória para localizar alunos/aulas anteriores e envia até três lotes
  Firestore independentes em paralelo, preservando o limite de 400 operações e
  a repetição única em falha. Validação atual: typecheck, lint, 157 testes
  Vitest, build e 7 testes Chromium, inclusive auditoria em 1440x900 e 390x844.

- Para investigações transversais em `frontend/src`, execute `npm run codex:graph:generate` na raiz e consulte com `npm run codex:graph -- <arquivo-ou-caminho>`; o índice local fica em `.codex/graph/` e é ignorado pelo Git. Ele cobre apenas imports estáticos TypeScript/TSX: confirme impacto no código e mantenha `rg` para texto, fluxos dinâmicos, Firebase, APIs e regras de negócio.

- Acompanhamento > Atividades mantém Lista como padrão e oferece Compacto, uma grade por turma com aluno fixo e colunas de aula/atividade. O modelo puro cobre pendências Kodland e próprias, inclusive células vazias de alunos ativos; o smoke Chromium da demo alterna os dois modos e confirma que o fluxo visitante não faz chamadas Firebase/Kodland. Validação em 21/10/2026: typecheck, lint, 158 testes Vitest, build, smoke Playwright e `git diff --check` passam.
- Em Acompanhamento > Atividades, tanto a grade compacta quanto a lista resolvem o índice global da atividade contra o catálogo real da turma e exibem o código local, como `M7L1`, em vez de `Aula 28`. A resolução prioriza IDs e `course_index` e calcula a posição dentro do módulo sem assumir uma quantidade fixa de aulas.
- Na grade compacta de Atividades, passar o mouse ou focar o botão de correção exibe imediatamente um tooltip próprio contendo somente o nome da atividade. O nome do aluno permanece no `aria-label` para preservar o contexto acessível, mas não aparece no tooltip visual.
- Configurações foi reorganizada em seções visuais para padrões das aulas, integração, mensagem de ausência e disponibilidade. Campos numéricos ficaram compactos e ganharam unidades, variáveis da mensagem aparecem como tokens, a Kodland usa um toggle descritivo e a disponibilidade ocupa a largura completa com rótulos explícitos para dia/início/fim. O layout foi conferido na demonstração local em desktop.
- A barra “Salvar configurações” fica no final da página, depois da disponibilidade semanal, e continua enviando o formulário de preferências pelo atributo `form`.
- O administrador cadastra cada nova conta com um nick único de 3 a 30 caracteres. O login aceita nick ou e-mail e resolve o nick por um índice de servidor não acessível pelas regras do cliente. A redefinição de senha permanece disponível e solicita o e-mail, pois o Firebase envia o link para esse endereço. Remover uma conta também remove seu índice de nick.

- Pagamentos mantém altura estável ao alternar barras/linhas/rosca, com controles laterais e tooltips preservados. Competências mensais voltou para baixo dos gráficos, com carrossel completo. Em desktop largo há um gráfico complementar ao lado (composição anual ou evolução mensal); no celular ele fica oculto. Cartões de resumo compactados para altura mínima de 92px. Validação: typecheck, lint e 15 cenários Chromium de interface, incluindo estabilidade da altura e navegação de competências.
## Automação Kodland — limite confirmado em 17/11/2026

- Enunciado e rubrica são reaproveitados no modal entre alunos com o mesmo ID oficial de tarefa no link learn.kodland.org. Entrega e confirmação nunca são compartilhadas. Templates são somente da sessão/conta; editar template invalida confirmação dos pares sem sugestão gerada.
- Coleta automática completa permanece bloqueada: endpoints comprovados em docs/kodland-endpoints.md e sync/route.ts fornecem catálogo, status e links, mas não comprovam conteúdo integral da entrega e critérios oficiais. Não foi inventado endpoint nem tratado link como entrega.
- Verificado: typecheck e 2 regressões de identidade de tarefa passaram. Sem commit; alterações prévias e .env preservados. Próximo passo exige resposta autenticada oficial da tela de correção contendo enunciado/entrega e identificação de seu serviço de origem.
## Repetição individual de contatos Kodland — 03/12/2026

- Turmas agora oferece `Atualizar contatos` na barra: seleciona somente alunos ativos visíveis com telefone ausente/inválido, deduplica IDs e consulta lotes de cinco, aplicando resultados sem ocultar a grade. Entrada em atividades/presença não consulta mais perfis antes de atualizar seu domínio. Tipos/lint e testes do auto-sync verificados localmente; publicação pendente.

- Os modais de aluno e mensagem em Turmas/Acompanhamento ganharam `Atualizar contato`, que consulta somente o perfil aberto e informa quando a Kodland não possui telefone cadastrado.
- Causa corrigida: falhas transitórias do endpoint de perfil eram convertidas em sucesso vazio e bloqueavam nova tentativa automática por até 6 h; agora a falha é propagada. A carteira de aulas é independente e sua indisponibilidade não descarta um contato já retornado.
- Verificação focada: rota de profiles, orçamento de repetição, componente do modal, typecheck e lint. Validação autenticada em produção ainda pendente.

## Contagem de atividades liberadas — 04/12/2026
- Branch `feat/released-activity-count` (a partir de origin/master 9380295). `compactActivitiesModel` recebe `now` e filtra progresso por início da aula; `not_graded` conta como feita. Verificar com dados reais se as atividades de visualização chegam como TASK_NOT_GRADED (símbolo "—" na grade) e não como status desconhecido. Códigos não classificados aparecem nos logs Vercel como evento `unknown_task_statuses` (só códigos). Tarefas 0/0 não têm filtro por pontuação; contam pelo status.
