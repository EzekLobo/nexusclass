# Dados Kodland no navegador

Desde 02/12/2026 os dados recuperáveis da Kodland vivem **somente na cópia local do navegador** (IndexedDB). O Firestore deixou de espelhar essas coleções a cada sincronização: ele guarda os dados próprios do tutor (turmas e alunos manuais, pagamentos confirmados, ajustes financeiros, configurações, notas, tarefas, confirmações de contato) e o backup exportado. Não existe mais a política administrativa Navegador/Firebase nem o endpoint `/api/kodland/policy`.

É necessário estar autenticado na aplicação (Firebase Authentication continua sendo o login) e informar o acesso Kodland para consultar.

## O que fica na cópia local

- Turmas, alunos, cronograma, grade, extras, presença, fila de correções, progresso de atividades, disponibilidade e a folha oficial consultada (`kodland_payroll_periods`, `kodland_payroll_sync`, `kodland_payroll_settings`).
- Marcações do tutor sobre esses registros (status manual de extras, status financeiro de aulas Kodland, telefone/ocultação de alunos, vínculo turma ↔ turma própria, materiais carregados) são gravadas na mesma cópia.
- Casos derivados de notificação e o controle da atualização automática (tentativas por ocorrência, leases do agendador) ficam no navegador (`notificationCache` do IndexedDB e `localStorage` `nexusclass:sync-state:{uid}`). A confirmação de contato continua exigindo gravação no Firestore.
- Materiais são carregados sob demanda pelo backend autorizado; somente metadados e links ficam no cache.
- O catálogo de cursos (aulas de cada curso e atividades por aula) é o único dado Kodland que também fica no Firestore, porque muda pouco: o conteúdo de cada curso vai para a coleção compartilhada `kodland_catalog/{courseId}` e a lista de cursos atribuídos ao tutor para `users/{uid}/kodland_catalog_index/assigned`. A cópia local vale por 24 h, a compartilhada por 14 dias; só depois disso (ou em **Atualizar cursos**) a Kodland é consultada. Materiais carregados por um tutor ficam disponíveis aos demais.

Os dados ficam no IndexedDB `nexusclass-kodland-v1`, store `accounts`, chave UID. Não são gravados senha Kodland nem token Firebase. A confirmação ocorre somente após `transaction.oncomplete`; falha/aborto preserva a versão anterior. A conta é conferida antes da requisição, antes do commit e depois da confirmação. A cópia de outro UID não é usada.

Uma conta sem cópia local (navegador novo, cache limpo) lê listas vazias até a primeira sincronização ou a restauração de um backup.

## Sincronização

- **Sincronizar tudo** (Dados e backup) consulta turmas, alunos, agenda, correções por turma, materiais pendentes e a folha oficial, gravando tudo na cópia local.
- As atualizações por escopo (presença, extras, gravações, link da chamada) e por turma (atividades/ranking) seguem `docs/AUTO_SYNC.md` e também gravam apenas no navegador.
- Abas da mesma conta coordenam-se por Web Locks; aparelhos diferentes sincronizam de forma independente.
- O servidor reaproveita a sessão Kodland de uma mesma credencial por até 15 minutos na mesma instância, então uma entrada de página com várias consultas não repete o login.

## Backup e restauração

- **Baixar JSON** exporta os dados próprios do Firestore e as coleções Kodland da cópia local, sem campos transitórios de chamada.
- **Importar** grava os dados próprios no Firestore e recria a cópia local com as coleções Kodland do arquivo (`active = true`). É o caminho para recuperar a cópia em outro navegador sem consultar a Kodland.
- **Apagar dados** remove os dados próprios no Firestore e limpa a cópia local.
- **Backup automático**: após uma sincronização que mudou a cópia, a aplicação grava as coleções Kodland em `users/{uid}/kodland_backup/*` (partes de até ~700 KB mais um manifesto), no máximo uma vez por dia e sem campos transitórios de chamada. Em um navegador sem cópia, o cartão Sincronização Kodland oferece **Restaurar do backup**.

## Limites

- IndexedDB pode ser limpo pelo usuário/navegador; a Kodland pode ser consultada novamente quando houver conexão.
- Isso não torna a aplicação offline: o shell ainda precisa de rede para abrir.
- O backup automático depende de a aplicação estar aberta após uma sincronização; não há job em segundo plano com o navegador fechado.
