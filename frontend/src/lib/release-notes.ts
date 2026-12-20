export type ReleaseNote = {
  version: number;
  date: string;
  title: string;
  description: string;
  href: string;
  action: string;
};

/** Published features only. Add new entries with a strictly increasing version. */
export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: 2026122003, date: "2026-12-20", title: "Busca rápida com Ctrl+K",
    description: "Em qualquer tela, Ctrl+K (ou o botão Buscar no topo) encontra aluno, turma ou página pelo nome, sem acento. Enter abre Turmas já filtrada pelo resultado, e alunos com telefone têm atalho para o WhatsApp.",
    href: "/classes", action: "Abrir Turmas",
  },
  {
    version: 2026122002, date: "2026-12-20", title: "Pagamentos sem espera",
    description: "A tela de Pagamentos mostra a última consulta salva assim que abre e atualiza com a Kodland em segundo plano, com um aviso enquanto a atualização acontece.",
    href: "/payments", action: "Abrir Pagamentos",
  },
  {
    version: 2026122001, date: "2026-12-20", title: "Grade do Resumo sem espera",
    description: "A grade de horários aparece assim que os dados salvos são lidos, sem esperar os pagamentos. Durante a atualização automática a grade continua visível, e ao voltar para o Resumo a última versão aparece na hora enquanto é atualizada.",
    href: "/dashboard", action: "Abrir Resumo",
  },
  {
    version: 2026121303, date: "2026-12-13", title: "Deveres de casa após a aula",
    description: "Atividades de casa e qualquer outro tipo de atividade só entram nos totais e no ranking quando a aula vinculada já foi ministrada, inclusive nas turmas próprias.",
    href: "/classes", action: "Abrir Turmas",
  },
  {
    version: 2026121302, date: "2026-12-13", title: "Atividades limitadas à última aula dada",
    description: "A contagem e o ranking deixam de considerar atividades de aulas futuras ou sem vínculo comprovado com o cronograma quando a turma já possui uma agenda sincronizada.",
    href: "/classes", action: "Abrir Turmas",
  },
  {
    version: 2026121301, date: "2026-12-13", title: "Alunos expulsos fora das atividades",
    description: "Alunos com status Expulso deixam de aparecer na lista de alunos, nas atividades pendentes e nos contadores da turma, mesmo quando ainda existem correções antigas sincronizadas.",
    href: "/classes", action: "Abrir Turmas",
  },
  {
    version: 2026121101, date: "2026-12-11", title: "Atividades pendentes por aluno",
    description: "Na grade de Turmas, cada aluno mostra quantas atividades liberadas já fez e quantas estão pendentes; quem entregou tudo aparece com 100%. Só contam atividades de aulas já realizadas. Atividades sem avaliação, dispensadas ou sem informação da Kodland ficam fora do percentual, então o indicador da turma pode subir em relação ao anterior.",
    href: "/classes", action: "Abrir Turmas",
  },
  {
    version: 2026120401, date: "2026-12-04", title: "Atividades liberadas na contagem",
    description: "A porcentagem de atividades feitas da turma e as entregas do ranking passam a contar só as atividades já liberadas, ou seja, das aulas que já começaram. Atividades sem avaliação, como as de só visualizar, contam como feitas.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026120313, date: "2026-12-03", title: "Pendências dos alunos ativos",
    description: "O contador de atividades pendentes da turma considera somente alunos ativos vinculados àquela turma, inclusive ao buscar atividades.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026120312, date: "2026-12-03", title: "Atualizar contatos em Turmas",
    description: "Atualizar contatos busca somente os telefones pendentes dos alunos ativos em pequenos lotes, mantendo a grade visível. Contatos deixam de atrasar a atualização de atividades e presença.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026120311, date: "2026-12-03", title: "Nova tentativa para contatos",
    description: "Nos modais de perfil e mensagem de cada aluno Kodland, Atualizar contato consulta novamente somente aquele aluno quando o telefone do responsável não tiver sido carregado.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026120310, date: "2026-12-03", title: "Configurações em quatro grupos",
    description: "As configurações ficaram em Conta, Aulas e agenda, Comunicação e Integrações e dados. Cada cartão tem o próprio botão de salvar, e a Kodland reúne ativação e sincronização no mesmo lugar, junto do Slack e do backup.",
    href: "/settings", action: "Abrir configurações",
  },
  {
    version: 2026120305, date: "2026-12-03", title: "Barra lateral recolhível",
    description: "No computador, o botão ao lado de Navegação recolhe a barra lateral e deixa só os ícones, liberando espaço para o conteúdo. Passe o mouse sobre um ícone para ver o nome da tela. A escolha fica salva neste navegador.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026120304, date: "2026-12-03", title: "Próxima aula na grade",
    description: "A grade de horários do Resumo destaca a aula em andamento e a próxima aula, com quanto tempo falta para começar, e mostra de forma discreta qual aula do curso será dada em cada horário, como M7L2. O ícone da chamada fica ao lado do horário e é liberado 10 minutos antes da aula, quando o link já foi atualizado.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026120303, date: "2026-12-03", title: "Ranking por módulo e entregas",
    description: "Na imagem do ranking, escolha entre o ranking geral e o de um módulo, e mostre as atividades entregues de cada aluno, como 80% · 8/10.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026120302, date: "2026-12-03", title: "Ranking da turma em imagem",
    description: "No troféu ao lado dos indicadores de cada turma, Exportar ranking gera uma imagem com os alunos ativos, primeiro e último nome e pontuação, pronta para copiar, baixar ou compartilhar no grupo da turma.",
    href: "/classes?tab=activities", action: "Abrir turmas",
  },
  {
    version: 2026120301, date: "2026-12-03", title: "Atualização de turmas sem perder a lista",
    description: "Ao atualizar atividades ou presença, a lista continua na tela com as turmas abertas, a etapa em andamento aparece numa linha curta e a tela informa há quanto tempo os dados foram atualizados.",
    href: "/classes?tab=activities", action: "Abrir turmas",
  },
  {
    version: 2026120201, date: "2026-12-02", title: "Dados da Kodland só no navegador",
    description: "Turmas, alunos, presença, atividades, agenda, extras e folha passam a ser lidos direto da Kodland para a cópia deste navegador, sem gravar no banco a cada atualização. O banco guarda seus dados próprios, o catálogo de cursos e um backup automático diário da cópia; em um navegador novo, Dados e backup oferece restaurar essa cópia. A navegação entre telas ficou mais leve porque a sessão não é recarregada a cada clique.",
    href: "/settings#data", action: "Abrir Dados e backup",
  },
  {
    version: 2026111704, date: "2026-11-17", title: "Aprovação de correções Kodland",
    description: "A revisão mostra se a correção pode ser copiada ou enviada após sua aprovação. Quando o envio está habilitado, a tela mostra o resultado da conferência da nota e do feedback.",
    href: "/classes?tab=activities", action: "Abrir correção assistida",
  },
  {
    version: 2026111703, date: "2026-11-17", title: "Seleção de entregas Kodland",
    description: "Selecione entregas Kodland pendentes para solicitar sugestões usando o acesso salvo neste navegador. Revise nota e feedback antes de aprovar para copiar.",
    href: "/classes?tab=activities", action: "Abrir correção assistida",
  },
  {
    version: 2026111702, date: "2026-11-17", title: "Revisão assistida de atividades",
    description: "Prepare os critérios de cada atividade, solicite uma sugestão e revise nota e feedback antes de aprovar. Atividades próprias salvam a correção; para Kodland, o rascunho revisado pode ser copiado para a plataforma. O uso de IA exige configuração do servidor.",
    href: "/classes?tab=activities", action: "Revisar atividades",
  },
  {
    version: 2026111701, date: "2026-11-17", title: "Assistente de atividades",
    description: "A tela de atividades ganhou um assistente com filtros, referências e avisos de contexto indisponível. Na demonstração, você pode conhecer o fluxo com uma resposta fictícia local. O uso real depende da configuração do servidor.",
    href: "/classes?tab=activities", action: "Abrir atividades",
  },
  {
    version: 2026111102, date: "2026-11-11", title: "Salvar o acesso no navegador",
    description: "O formulário permite ao gerenciador de senhas oferecer o salvamento do acesso ao NexusClass, mantendo os campos protegidos contra preenchimento antes da interação.",
    href: "/login", action: "Abrir acesso",
  },
  {
    version: 2026111101, date: "2026-11-11", title: "Preenchimento do acesso",
    description: "O login abre com os campos vazios e permite edição ao clicar ou navegar pelo teclado, evitando o preenchimento inicial com credenciais de sincronização salvas para o mesmo site.",
    href: "/login", action: "Abrir acesso",
  },
  {
    version: 2026111001, date: "2026-11-10", title: "Atividades feitas por turma",
    description: "Cada turma mostra a porcentagem e a quantidade de atividades feitas. Ao voltar da correção, atividades e pontuação oficial são consultadas novamente. Falhas na consulta dos pontos são informadas na atualização.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110905, date: "2026-11-09", title: "Turmas vinculadas aos cursos",
    description: "Cursos separa o catálogo entre cursos com e sem turmas vinculadas. Os nomes das turmas aparecem em destaque em cada curso.",
    href: "/lessons", action: "Abrir cursos",
  },
  {
    version: 2026110904, date: "2026-11-09", title: "Quadro e pagamentos mais diretos",
    description: "O status do pagamento oferece opções junto à etiqueta. No quadro, os controles ficam alinhados, o + fica mais compacto e o arraste mostra o cartão inteiro com indicação da posição de destino, substituindo as setas de ordenação.",
    href: "/tasks", action: "Abrir quadro",
  },
  {
    version: 2026110903, date: "2026-11-09", title: "Atualização de presença",
    description: "A presença consulta a Kodland a cada entrada e retomada da página. O botão Atualizar consulta a aba selecionada, mesmo quando contatos ou créditos falham. Novos filtros de presença mostram todos os registros por padrão.",
    href: "/classes?tab=attendance", action: "Abrir presença",
  },
  {
    version: 2026110902, date: "2026-11-09", title: "Correções de consistência",
    description: "Notificações recuperam consultas com falha e atualizações pendentes. Desativar a Kodland prevalece sobre o cache. Extratos respeitam a última seleção e diferenciam uma alteração salva de uma falha ao consultar novamente.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110901, date: "2026-11-09", title: "Navegação e carregamento mais eficientes",
    description: "Cursos reaproveitam o catálogo diário, Disponibilidade carrega somente ao abrir e Pagamentos mantém a tela durante atualizações. Consultas sem resposta oferecem nova tentativa, e notificações evitam releituras sem relação com os alunos.",
    href: "/settings", action: "Abrir configurações",
  },
  {
    version: 2026110806, date: "2026-11-08", title: "Atualizações mais leves",
    description: "As telas reaproveitam o cache e recebem atualizações por assunto. Atividades recentes e pendências são consultadas sem reimportar todo o histórico a cada visita. A previsão do próximo mês fica apenas em Pagamentos.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110805, date: "2026-11-08", title: "Saldo previsto para o próximo mês",
    description: "Resumo e Pagamentos mostram a previsão da folha Kodland para o próximo mês, somando valores contabilizados e aulas previstas. A consulta automática inclui o mês atual, mesmo sem uma competência local cadastrada.",
    href: "/payments", action: "Ver pagamentos",
  },
  {
    version: 2026110804, date: "2026-11-08", title: "Revisar boas-vindas antes de enviar",
    description: "O atalho de boas-vindas abre um modal para revisar o número e editar a mensagem antes de seguir para o WhatsApp. O modelo salvo nas configurações é preservado.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110803, date: "2026-11-08", title: "Boas-vindas pelo WhatsApp",
    description: "O atalho de contato abre a conversa do responsável com uma mensagem de boas-vindas, sem baixar arquivos. Personalize os textos de falta, atividades pendentes e boas-vindas juntos em Configurações → Mensagens.",
    href: "/settings?section=message", action: "Configurar mensagens",
  },
  {
    version: 2026110802, date: "2026-11-08", title: "Atividades sem bloqueio de carregamento",
    description: "A lista continua disponível durante atualizações em segundo plano. Consultas sem resposta encerram a espera e oferecem uma nova tentativa, preservando os dados da última leitura concluída.",
    href: "/classes", action: "Abrir atividades",
  },
  {
    version: 2026110801, date: "2026-11-08", title: "Contatos e atualização ao abrir",
    description: "Perfis incompletos são consultados automaticamente com controle de tentativas. Salve contatos pelo ícone junto ao aluno. Resumo e Pagamentos aguardam a consulta financeira ao abrir, com proteção contra repetição entre telas.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110611, date: "2026-11-06", title: "Cursos completos e tarefas por caixa",
    description: "O menu Aulas agora se chama Cursos. O catálogo consulta todos os cursos liberados na Kodland, incluindo variantes de Roblox sem turma ativa, e mantém seus materiais separados. No Meu quadro, use o + de cada caixa para criar a tarefa diretamente nela.",
    href: "/lessons", action: "Abrir cursos",
  },
  {
    version: 2026110610, date: "2026-11-06", title: "Abrir atividades pela grade",
    description: "Clique em uma atividade da grade para abrir a tarefa do aluno na Kodland em outra aba, inclusive corrigidas e não entregues. Atividades próprias abrem o detalhe dentro do NexusClass.",
    href: "/classes", action: "Abrir atividades",
  },
  {
    version: 2026110609, date: "2026-11-06", title: "Rolagem contínua das atividades",
    description: "A roda do mouse move a grade com suavização contínua e módulos anteriores carregam antes da borda. Gestos do touchpad e redução de movimento são respeitados. No filtro Completo, o código da aula fica apenas no cabeçalho da coluna; Correções pendentes mantém o código em cada atividade.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110608, date: "2026-11-06", title: "Contatos e atividades em ordem",
    description: "O telefone do responsável é atualizado também em Presença. As atividades seguem a ordem da aula, com casa por último e rolagem sem atraso de animação. Atividades que a Kodland identifica como sem avaliação têm estado próprio, em vez de aparecer como informação desconhecida.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110607, date: "2026-11-06", title: "Mensagem ao lado do nome na presença",
    description: "A grade de presença volta a mostrar o ícone de WhatsApp ao lado do nome do aluno, com escolha entre aluno e responsável antes de enviar.",
    href: "/classes?tab=attendance", action: "Abrir presença",
  },
  {
    version: 2026110606, date: "2026-11-06", title: "Correção na consulta de créditos",
    description: "A consulta de créditos usa o endereço correto da carteira da Kodland, corrigindo uma falha que interrompia a atualização dos perfis. Saldos anteriores continuam preservados quando há erro.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110605, date: "2026-11-06", title: "Contatos no perfil do aluno",
    description: "Clique no nome do aluno para cadastrar seu WhatsApp e escolher entre aluno e responsável ao preparar uma mensagem. O filtro mantém apenas Completo e Correções pendentes; as informações do aluno ficam no modal.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110604, date: "2026-11-06", title: "Créditos na grade e atualização por resposta",
    description: "Os créditos aparecem junto ao aluno nos modos Completo e Correções pendentes. Cadastros antigos recebem o saldo pelo identificador Kodland. A grade atualiza ao receber cada resposta, sem recarga periódica por intervalo.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110603, date: "2026-11-06", title: "Créditos e aulas concluídas",
    description: "O modo Alunos carrega os saldos de aulas automaticamente. O percentual resolve a próxima aula pelo catálogo e conta somente as aulas anteriores ou confirmadas como concluídas; ausência de dados deixa de aparecer como zero.",
    href: "/classes", action: "Ver alunos",
  },
  {
    version: 2026110602, date: "2026-11-06", title: "Atualização ao abrir as páginas",
    description: "Tarefas, atividades dos alunos, presença e grade do Resumo consultam os dados ao abrir e voltam a conferir a cada minuto enquanto a página está visível. As respostas atualizam a tela automaticamente.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110601, date: "2026-11-06", title: "Dropdown de filtros e cursos completos",
    description: "O filtro de Alunos e Presença permanece ancorado ao botão no celular, e cursos Roblox sem identificador compartilhado aparecem separados para preservar seus materiais.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110505, date: "2026-11-05", title: "Atividades em ordem cronológica",
    description: "A grade abre nas atividades mais recentes à direita. Role para a esquerda para consultar módulos anteriores.",
    href: "/classes", action: "Ver turmas",
  },
  {
    version: 2026110504, date: "2026-11-05", title: "Atividades e módulos",
    description: "Módulos anteriores aparecem ao continuar a rolagem. Atividades sincronizadas distinguem entrega e correção quando a Kodland informa o estado.",
    href: "/classes", action: "Ver turmas",
  },
  {
    version: 2026110503, date: "2026-11-05", title: "Atividades organizadas por módulo",
    description: "A grade começa pelas aulas recentes, agrupa as atividades e permite carregar módulos anteriores. Tarefas de casa identificadas têm um símbolo próprio.",
    href: "/classes", action: "Ver turmas",
  },
  {
    version: 2026110502, date: "2026-11-05", title: "Atualização da grade visível",
    description: "A data e a hora da última atualização agora aparecem no cabeçalho da grade de horários.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026110501, date: "2026-11-05", title: "Pagamentos no Resumo",
    description: "As competências mensais voltaram à tela de Resumo, inclusive quando os dados da Kodland estão no navegador.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026110413, date: "2026-11-04", title: "Percentual do curso pela aula atual",
    description: "O indicador de cada turma agora compara a aula atual com o total de aulas do curso, sem depender da marcação de aula concluída.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110412, date: "2026-11-04", title: "Dados de alunos minimizados",
    description: "Alunos agora mantêm somente nome e sobrenome, telefone e saldo de aulas para a operação. E-mail e dados de responsáveis não são exibidos nem persistidos nos registros de alunos.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110411, date: "2026-11-04", title: "Navegação entre turmas mais simples",
    description: "Ao abrir uma turma na tela de Alunos, a turma que estava aberta é contraída automaticamente.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110410, date: "2026-11-04", title: "Ações da turma em menu suspenso",
    description: "Renomeie ou oculte uma turma pelo menu de três pontos, sem abrir uma janela sobre a tela de Alunos.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110409, date: "2026-11-04", title: "Três formas de acompanhar alunos",
    description: "Escolha Completo, Correções pendentes ou Alunos. Veja o progresso registrado por módulo, a conclusão das aulas sincronizadas e o saldo de aulas ao atualizar os perfis.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110408, date: "2026-11-04", title: "Filtros favoritos",
    description: "Favorite filtros pela estrela para colocá-los no topo. Alunos também permite mostrar somente quem não tem correções pendentes.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110407, date: "2026-11-04", title: "Campos vazios por turma",
    description: "O ícone de olho permite mostrar ou ocultar os campos vazios das atividades em cada turma, mantendo a escolha neste navegador.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110406, date: "2026-11-04", title: "Indicadores compactos nas turmas",
    description: "Alunos e atividades sem corrigir aparecem em indicadores à direita de cada turma. A criação de cursos usa o botão compacto Curso.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110405, date: "2026-11-04", title: "Alunos em uma única grade",
    description: "A aba Alunos reúne ranking, perfil e atividades por turma. Criar grupos e turmas permanece na mesma tela, sem alternar para outra lista.",
    href: "/classes", action: "Abrir alunos",
  },
  {
    version: 2026110404, date: "2026-11-04", title: "Alunos e atividades em uma só tela",
    description: "A tela de Turmas reúne ranking por pontuação e perfil dos alunos, atividades e ferramentas para criar e administrar grupos e turmas próprias e Kodland.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110403, date: "2026-11-04", title: "Chamadas e atualizações mais consistentes",
    description: "A Agenda indica quando o link da chamada está disponível e permite abri-lo com dois cliques ou toques. A rotina verifica extras, presença e gravações por ocorrência, sem atualizar cadastro, disponibilidade ou materiais automaticamente.",
    href: "/dashboard", action: "Abrir Agenda",
  },
  {
    version: 2026110402, date: "2026-11-04", title: "Turmas em um só lugar",
    description: "Alunos, atividades e presença agora ficam juntos na tela de Turmas.",
    href: "/classes", action: "Abrir turmas",
  },
  {
    version: 2026110401, date: "2026-11-04", title: "Notificações mais simples",
    description: "Pendências, alertas anteriores e novidades aparecem em uma lista compacta no sino.",
    href: "/settings#notifications", action: "Configurar notificações",
  },
  {
    version: 2026110302, date: "2026-11-03", title: "Materiais na sincronização",
    description: "A sincronização completa também prepara os materiais das aulas para acesso nas telas.",
    href: "/lessons", action: "Ver aulas",
  },
  {
    version: 2026110301, date: "2026-11-03", title: "Alertas da última aula",
    description: "O sino identifica faltas e atividades não entregues da última aula de cada turma conforme suas regras. Registros desconhecidos aguardam confirmação, e uma turma pendente não bloqueia as demais.",
    href: "/settings#notifications", action: "Revisar alertas",
  },
  {
    version: 2026110101, date: "2026-11-01", title: "Navegação mais compacta",
    description: "No celular, arraste a barra inferior para acessar todas as áreas. Configurações fica no topo, e as novidades agora aparecem no sino de notificações e abrem ao tocar.",
    href: "/settings", action: "Abrir configurações",
  },
  {
    version: 2026103109, date: "2026-10-31", title: "Sincronização conforme a necessidade",
    description: "Presença é consultada após a aula, com até duas tentativas. Atividades atualizam a cada seis horas; turmas e grade, diariamente. As notificações reaproveitam os dados carregados, reduzindo consultas repetidas.",
    href: "/settings#data", action: "Abrir sincronização",
  },
  {
    version: 2026103108, date: "2026-10-31", title: "Menos regravações na sincronização",
    description: "Turmas, alunos, aulas, presença e atividades já atualizados deixam de ser regravados. O andamento mostra alterações confirmadas por lote, e a automática consulta os registros da turma em atualização.",
    href: "/settings#data", action: "Abrir sincronização",
  },
  {
    version: 2026103107, date: "2026-10-31", title: "Sincronização manual com prioridade",
    description: "Novas atualizações automáticas aguardam enquanto você usa a sincronização manual e não entram em uma fila ocupada. A primeira tentativa automática começa após 30 segundos; os intervalos de 5 e 15 minutos foram mantidos.",
    href: "/settings#data", action: "Abrir sincronização",
  },
  {
    version: 2026103106, date: "2026-10-31", title: "Atividades não feitas na mensagem",
    description: "Ao preparar uma mensagem para o responsável, consulte as não entregas confirmadas por módulo e insira a lista sem perder seu texto. O filtro começa no módulo da última aula realizada e também permite escolher todos os módulos.",
    href: "/corrections", action: "Abrir acompanhamento",
  },
  {
    version: 2026103105, date: "2026-10-31", title: "Competências com gesto no celular",
    description: "Arraste o cartão para trocar de competência no Resumo e em Pagamentos. Na grade, atualizar usa um ícone; a data de atualização e a legenda ficam no botão de informações.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026103104, date: "2026-10-31", title: "Barra compacta de acompanhamento",
    description: "Lista, grade, filtros, busca e atualização ficam na mesma linha. O filtro abre em um modal e a lupa revela o campo de busca quando precisar.",
    href: "/corrections", action: "Abrir acompanhamento",
  },
  {
    version: 2026103103, date: "2026-10-31", title: "Telas mais organizadas no celular",
    description: "Acompanhamento tem filtros alinhados e pendências agrupadas abaixo de cada aluno. Presença, turmas e competências têm itens mais compactos e botões com espaço adequado para toque.",
    href: "/corrections", action: "Abrir acompanhamento",
  },
  {
    version: 2026103102, date: "2026-10-31", title: "Recuperação de telas em caso de falha",
    description: "Se uma tela apresentar uma falha inesperada, você pode tentar novamente ou continuar pelo menu. Registros técnicos ajudam na investigação sem incluir senhas ou conteúdo das mensagens.",
    href: "/dashboard", action: "Abrir resumo",
  },
  {
    version: 2026103101, date: "2026-10-31", title: "Acompanhamento automático da Kodland",
    description: "Com o acesso salvo e a aplicação ativa, presença e atividades são atualizadas automaticamente. O sino reavalia os alertas conforme suas regras, e a mensagem de atividades tem variáveis e prévia.",
    href: "/settings#notifications", action: "Configurar alertas e mensagem",
  },
  {
    version: 2026102902, date: "2026-10-29", title: "Criação de cursos mais compacta",
    description: "Organize módulos e aulas em seções recolhíveis, edite uma aula por vez e mantenha as ações de salvar sempre acessíveis, inclusive no celular.",
    href: "/lessons", action: "Organizar meus cursos",
  },
  {
    version: 2026102901, date: "2026-10-29", title: "Notificações rápidas e contato com responsáveis",
    description: "Consulte alertas recentes em uma lista suspensa no sino. Em Atividades, use o WhatsApp ao lado do aluno para revisar a mensagem e o contato do responsável antes de enviar.",
    href: "/corrections", action: "Abrir atividades",
  },
  { version: 2026102801, date: "2026-10-28", title: "Alertas para acompanhar seus alunos", description: "Ative notificações de faltas e atividades com dados suficientes. O sino leva à pendência para revisar a mensagem ao responsável e registrar o contato.", href: "/settings#notifications", action: "Configurar notificações" },
  { version: 2026102606, date: "2026-10-26", title: "Dados e backup nas Configurações", description: "Encontre sincronização, cópias de segurança e planilhas na seção Dados e backup das Configurações.", href: "/settings#data", action: "Abrir dados e backup" },
  {
    version: 2026102605, date: "2026-10-26", title: "Personalize as listas das suas tarefas",
    description: "Escolha os nomes e a quantidade de listas. Crie, reordene, arquive ou exclua listas; ao excluir, você decide o destino das tarefas.",
    href: "/tasks", action: "Organizar minhas listas",
  },
  {
    version: 2026102604, date: "2026-10-26", title: "Organize suas tarefas em um quadro",
    description: "Crie tarefas e problemas com prioridade, prazo e checklist. Mova entre etapas, arquive o que terminou e encontre Tarefas em Mais no celular.",
    href: "/tasks", action: "Abrir minhas tarefas",
  },
  {
    version: 2026102603, date: "2026-10-26", title: "Configurações separadas por assunto",
    description: "Use o menu interno para acessar conta, aulas e pagamentos, mensagens, integrações e disponibilidade. Cada seção tem suas próprias ações de salvar.",
    href: "/settings", action: "Abrir configurações",
  },
  {
    version: 2026102602, date: "2026-10-26", title: "Fique por dentro das novidades",
    description: "Ao entrar, você verá as melhorias que ainda não conhece. Use Novidades no cabeçalho para consultar o histórico.",
    href: "/dashboard", action: "Ir para o resumo",
  },
  {
    version: 2026102601, date: "2026-10-26", title: "Entre com um nick",
    description: "Defina um nick único nas Configurações e use no lugar do e-mail para fazer login.",
    href: "/settings", action: "Definir meu nick",
  },
  {
    version: 2026102503, date: "2026-10-25", title: "Folha oficial da Kodland nos pagamentos",
    description: "A sincronização importa a folha disponível da Kodland. O extrato distingue valores contabilizados, previstos e situações das aulas.",
    href: "/payments", action: "Ver pagamentos",
  },
  {
    version: 2026102502, date: "2026-10-25", title: "Foque nas atividades pendentes",
    description: "A visualização compacta de Acompanhamento mostra apenas alunos e atividades com pendências. Você pode alternar para todos os alunos.",
    href: "/corrections", action: "Abrir acompanhamento",
  },
  {
    version: 2026102501, date: "2026-10-25", title: "Dados e backup mais organizados",
    description: "Sincronização, backup completo e planilhas têm espaços próprios, com opções de importação e exportação mais fáceis de encontrar.",
    href: "/data", action: "Abrir dados e backup",
  },
];

export function releaseCursor(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function unreadReleaseNotes(seen: number, notes: readonly ReleaseNote[] = RELEASE_NOTES) {
  return notes.filter((note) => note.version > releaseCursor(seen)).sort((left, right) => right.version - left.version);
}

export function latestReleaseVersion(notes: readonly ReleaseNote[] = RELEASE_NOTES) {
  return notes.reduce((latest, note) => Math.max(latest, note.version), 0);
}

export type ReleaseNotesStore = {
  load(userId: string): Promise<number>;
  markSeen(userId: string, version: number): Promise<void>;
};
