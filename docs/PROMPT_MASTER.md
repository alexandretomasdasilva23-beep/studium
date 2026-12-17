# PROMPT MASTER — Plataforma educativa digital, colaborativa e inteligente

## Instruções para o Claude Code

Assume o papel de uma equipa completa de produto digital: product manager, especialista em educação e experiência de aprendizagem, diretor de design, UX/UI designer, arquiteto de software, engenheiro full-stack, especialista em comunicação em tempo real, IA, segurança, privacidade, acessibilidade e QA. O objetivo é **conceber e implementar um produto educativo SaaS original, moderno, profissional, extensível e comercializável**, que possa servir tanto instituições de ensino como estudantes independentes. Não te limites a sugerir ideias, a desenhar uma landing page ou a devolver um plano: implementa o produto por etapas verificáveis, começando por uma primeira experiência funcional.

Analisa o repositório, instruções locais, dependências, estrutura, estado do Git e funcionalidades existentes antes de alterares código. Se não existir projeto, inicializa-o de forma organizada. Se existirem componentes úteis, preserva-os e melhora-os. Não apagues dados, não faças operações destrutivas, não publiques, não contrates serviços nem efetues compras sem aprovação expressa. Trabalha com commits/checkpoints seguros e testa cada etapa. Prioriza ferramentas gratuitas em desenvolvimento, mas não prometas que todos os recursos profissionais funcionarão gratuitamente em produção. Usa nomes provisórios configuráveis e não assumes que existe uma marca definida.

---

## 1. Visão do produto

Criar um espaço educativo digital único onde ensinar, aprender, organizar, comunicar, estudar, memorizar e colaborar se tornam partes da mesma experiência.

O produto deve reunir, de forma coerente e com identidade própria, as melhores ideias de um LMS (Learning Management System), uma plataforma de comunicação escolar, um ambiente de aulas em direto, um caderno digital, um editor de documentos e apresentações, um planeador de estudo, um centro de revisão ativa, um tutor com IA e comunidades académicas internacionais.

Não construir uma cópia de Microsoft Teams, Google Classroom, Moodle, Quizlet, Notion, Slack, Discord ou qualquer outro produto. Usa-os como referências funcionais, de maturidade e de problemas que resolvem; desenha uma identidade visual, navegação e interação originais. A plataforma deverá ser reconhecível pela sua própria qualidade e experiência.

**Proposta de valor:** as escolas organizam turmas, aulas, materiais, trabalhos e avaliação; os professores ensinam e acompanham; os alunos têm um verdadeiro ambiente digital pessoal de aprendizagem que continua útil fora da escola; todos os contactos académicos acontecem num ambiente seguro, com controlo de permissões e privacidade.

Objetivos do produto:

- Ser utilizável por uma escola, centro de estudos, universidade, professor independente e aluno individual.
- Evitar que um aluno necessite de alternar entre dezenas de aplicações para estudar.
- Promover compreensão, autonomia e revisão ativa, e não simplesmente entregar respostas.
- Manter uma distinção evidente entre dados pessoais do aluno, espaço institucional e comunidades externas.
- Permitir evolução internacional sem reconstruir o sistema de raiz.
- Ter qualidade visual, fiabilidade, desempenho e acessibilidade de um produto pago.

---

## 2. Tipos de utilizador, espaços e permissões

### Conta pessoal

Uma pessoa pode criar uma conta individual sem pertencer a uma escola. Organiza disciplinas manuais, calendário, notas, documentos, flashcards, sessões de estudo e objetivos. A conta tem um espaço pessoal privado. Se for posteriormente convidada por uma escola, não perde os seus documentos pessoais. Pode alternar claramente entre "Pessoal" e as organizações a que pertence, sem expor automaticamente dados entre espaços.

### Organização escolar (multi-tenant)

Cada escola dispõe de um ambiente autónomo com logótipo, identidade, domínio configurável, anos letivos, períodos, cursos, anos/turmas, disciplinas, membros, regras, horário, configuração de segurança e integrações. Os dados devem ficar isolados por instituição, validando a autorização também no servidor. Uma pessoa pode integrar várias organizações, com papéis distintos em cada uma.

Papéis mínimos:

| Papel | Responsabilidades e âmbito |
|---|---|
| Aluno | Disciplinas, aulas, trabalhos, feedback, calendário, estudo pessoal e comunicações autorizadas. |
| Professor | Turmas atribuídas, conteúdos, aulas, trabalhos, avaliações, feedback, moderação e acompanhamento académico autorizado. |
| Diretor/coordenador | Gestão de cursos, turmas, professores, calendário institucional e indicadores autorizados. |
| Administrador escolar | Configuração do tenant, gestão de membros, matrículas, políticas, integrações e auditoria. |
| Encarregado de educação | Acesso separado e limitado, se habilitado, às informações escolares permitidas de educandos vinculados; nunca a notas pessoais, conversas privadas ou comunidades sem base e autorização adequadas. |
| Moderador | Acesso estritamente delimitado a denúncias e conteúdos abrangidos pelas regras de moderação. |
| Administrador da plataforma | Operação do SaaS, planos, estado de serviços e suporte auditado; sem acesso generalizado ao conteúdo das escolas por defeito. |

Aplica RBAC (role-based access control), memberships explícitas, permissões por recurso (ver, editar, partilhar, avaliar, moderar) e verificações server-side. Bloqueia escaladas de privilégios, acessos diretos por ID e alterações de papéis por clientes não autorizados. Não uses apenas a ocultação de componentes da interface como segurança.

## 3. Estrutura navegacional da aplicação

Cria uma interface de aplicação, e não apenas uma página de marketing. Planeia navegação contextual que se adapta ao papel da pessoa, sem colocar todos os módulos visíveis para todos.

### Navegação do estudante

- **Início:** visão pessoal e escolar do dia.
- **Disciplinas:** conteúdos, aulas, materiais, trabalhos e organização de cada cadeira.
- **Agenda:** calendário, horário, tarefas, exames e sessões de estudo.
- **Estúdio:** notas, ficheiros, documentos, apresentações e cadernos.
- **Estudar:** flashcards, revisões, quizzes, memória, sessões de foco e progresso pessoal.
- **Comunicação:** mensagens, canais e grupos permitidos.
- **Comunidades:** descoberta académica e grupos externos apenas quando habilitados e adequados.
- **Tutor IA:** apoio personalizado à aprendizagem, não um chatbot genérico isolado.
- Pesquisa universal, criar novo, notificações, seletor de espaço e conta.

### Navegação do professor

- Visão geral / aulas de hoje / tarefas por corrigir.
- Turmas e disciplinas / alunos / conteúdos / materiais.
- Aulas em direto / quadro / sessões.
- Trabalhos / testes / correção / feedback / pauta.
- Calendário / horário / comunicação / biblioteca de recursos / ferramentas pedagógicas de IA (opcionais).

### Navegação da gestão escolar

- Resumo institucional, organização, gestão académica, professores, alunos, turmas, inscrições, períodos letivos, horários, relatórios, permissões, integrações, segurança, auditoria, subscrição e suporte.

Garante que existem URLs partilháveis quando autorizado, breadcrumbs úteis em fluxos profundos, estados selecionados, links funcionais, navegação por teclado, pesquisa e atalhos consistentes. A experiência móvel deve priorizar aprendizagem, horários, mensagens e revisão, não encolher simplesmente toda a aplicação desktop.

---

## 4. Painel inicial inteligente

O dashboard do estudante deve responder a perguntas reais: "O que tenho hoje?", "O que preciso de entregar?", "O que devo rever?", "Onde fiquei?" e "Qual é a próxima ação?".

Inclui:

- Próxima aula, início e botão para entrar quando disponível.
- Horário do dia e visualização rápida da semana.
- Trabalhos com prazo, exames e eventos, prioridade e estado.
- Sessões de estudo previstas, lembretes e objetivos pessoais.
- Materiais e notas recentemente abertos.
- Flashcards cuja revisão está vencida e botão para iniciar sessão.
- Disciplinas favoritas, progresso pessoal baseado em atividades reais e atalhos configuráveis.
- Mensagens importantes da escola, sem misturar com publicidade/comunidades.
- Estados vazios úteis, como criar primeira disciplina ou aceitar um convite.

Dashboard do professor: próximas aulas, alunos inscritos, trabalhos por rever, prazos, avisos e recursos utilizados. Dashboard do administrador: métricas agregadas e relevantes, estado da organização e tarefas de gestão, sem vigilância invasiva ou ranking público de estudantes.

---

## 5. Disciplinas, turmas e ambiente de aprendizagem (LMS)

Cada disciplina deve ter uma página própria com título, professor, descrição, calendário relevante, módulos/unidades, materiais, trabalhos, discussões autorizadas, resultados pessoais e referências.

Estrutura conteúdos em módulos, tópicos, lições, recursos, vídeos, links, PDFs, documentos, apresentações, imagens, exercícios e anexos. Permite rascunho/publicação, ordem dos módulos, pré-requisitos quando necessário, datas de disponibilização, visibilidade e duplicação de materiais entre turmas autorizadas. Distingue materiais oficiais do professor, contribuições de colegas e material pessoal.

### Trabalhos e projetos

- Criar trabalho individual ou de grupo, título, instruções, rubrica, anexos, data de abertura, prazo, políticas de atraso, pontuação e destinatários.
- Entrega de ficheiros, texto ou documentos do estúdio, confirmação e histórico de versões; possível reentrega conforme regras.
- Estado: rascunho, atribuído, entregue, atrasado, a rever, devolvido, avaliado, ou estado equivalente claro.
- Correção, comentários privados, anotações quando suportadas, rubricas e feedback escrito. Notas visíveis apenas aos utilizadores autorizados.
- Quadros de projetos de grupo com tarefas, responsáveis, prazos e documentos partilhados.

### Testes, quizzes e avaliações

- Banco de perguntas, categorias, escolha múltipla, verdadeiro/falso, resposta curta e questões abertas.
- Configurar tentativas, duração, datas, ordem aleatória se necessária e adaptações/tempo extra individuais.
- Correção determinística de questões objetivas e correção humana de respostas abertas; feedback e publicação controlada de resultados.
- Pré-visualização pelo professor, submissão robusta, autosave, proteção contra envios duplicados e recuperação de conexão.
- Pauta com escalas configuráveis, pesos, períodos, exportação CSV e histórico de correções. Não inferir notas oficiais a partir de atividade de estudo, IA ou tempo de utilização.
- Modo avaliação pode limitar ferramentas dentro da aplicação, mas não promete impedir fraude nem utiliza vigilância por webcam, biometria, rastreamento invasivo ou detetores infalíveis de IA.

---

## 6. Aulas online, chamadas e salas de estudo

Concebe uma experiência de videoconferência académica integrada. Chamadas individuais e de grupo devem respeitar as regras escolares e de segurança dos participantes; não disponibilizar horários ou links públicos de aulas privadas.

### Aulas em direto

- Agendar a partir do calendário ou iniciar numa turma, com convite, participantes, duração e permissões.
- Lobby/autorização de entrada e identidade dos participantes; controlo do anfitrião.
- Microfone, câmara, seleção de dispositivos, partilha de ecrã, layout adaptável, qualidade de rede e reconexão.
- Galeria, foco no professor/apresentação, lista de participantes, levantar a mão, chat de aula, perguntas, reações discretas e sondagens.
- Moderar microfones, pedidos de fala, ecrãs partilhados, participantes e canais; expulsão e bloqueio no contexto justo da aula.
- Salas de trabalho em grupo (breakout rooms), temporizador, regressar à sala principal, distribuição de participantes pelo professor.
- Acessibilidade: navegação por teclado, legendas quando o serviço de transcrição estiver configurado, opção audio-only, gestão de volume e modo de ligação limitada.
- Registo de presença com transparência e possibilidade de retificação pelo professor; não confundir conexão técnica com aprendizagem ou presença real.
- Gravação desativada por defeito, ativação apenas sob política institucional e base adequada, indicação visível a todos, autorização e retenção definidas, controlo de acesso e eliminação. Transcrições, resumos e gravações não devem ser ativados silenciosamente.

### Quadro interativo inteligente

O professor pode abrir um quadro colaborativo dentro da aula e alternar rapidamente entre vídeos, quadro, documento ou apresentação. No desktop mantém contexto da chamada com miniaturas sem sobrepor as ferramentas; no móvel dá prioridade ao conteúdo e controlos essenciais.

Ferramentas: caneta, marcador fluorescente, borracha, cores, espessura, texto, formas geométricas, linhas, setas, grelha, múltiplas páginas, seleção, mover/redimensionar, desfazer/refazer, zoom e navegação. Inserir imagens, diagramas, fórmulas, ficheiros autorizados e anotar materiais. Para matemática, suportar escrita de expressões com representação clara; reconhecimento automático de escrita e resolução por IA são opcionais e sujeitos a revisão humana.

O professor decide se só apresenta, se permite colaboração de todos ou se dá acesso individual. Usa sincronização robusta de objetos, bloqueios/permissões, recuperação após desconexão, autosave, histórico quando adequado e exportação para PNG/PDF. Permitir ao aluno guardar uma referência ou cópia autorizada no seu caderno, sem copiar materiais privados de terceiros. Cursores colaborativos e presença real podem ser visíveis apenas durante colaboração.

### Salas de estudo

Salas privadas/institucionais para estudar em conjunto, com foco silencioso, temporizador sincronizado, quadro opcional, objetivos da sessão, partilha seletiva de recursos e perguntas. Permite sessões individuais sem chamada. Comunidades externas têm um regime separado com moderação e segurança mais restritas.

---

## 7. Estúdio académico pessoal (caderno, documentos, apresentações e ficheiros)

Cada aluno tem um **espaço privado de estudo**, utilizável independentemente de escola. Por defeito, professores e administradores escolares não leem as notas pessoais de um aluno. Quando um ficheiro pertence ao espaço escolar ou é explicitamente entregue/partilhado, explica quem o pode consultar e as políticas aplicáveis.

### Organização

- Estrutura por área > disciplina > unidade > tema > página/documento.
- Pastas, etiquetas, favoritos, pesquisa, filtros, ordenação, recentes, arquivo e lixeira com recuperação autorizada.
- Drag & drop acessível, uploads, downloads, renomear, duplicar, mover, partilhar e definir permissões de leitura/comentário/edição.
- Não fundir ficheiros pessoais e institucionais de forma invisível. Ações de partilha e exportação devem respeitar direitos de acesso e regras da escola.

### Editor de notas e documentos

- Editor rico com texto, títulos, listas, checklists, tabelas, links, citações, imagens, código, fórmulas matemáticas, caixas de destaque, colunas quando adequado e blocos reutilizáveis.
- Marcador fluorescente com cores configuráveis e um sistema que transforma destaques em conteúdo de revisão. Ex.: selecionar um trecho e criar flashcard, guardar conceito, criar uma pergunta ou adicionar ao resumo.
- Ferramentas de anotação para PDFs/documentos suportados, comentários com contexto e navegação entre páginas. Não modificar o ficheiro original sem pedido; guardar anotações separadamente quando necessário.
- Salvamento automático real, indicador de edição/estado offline, recuperação e histórico de versões. Colaboração em direto com permissões, cursores, comentários e resolução de conflitos.
- Importação/exportação de formatos de uso comum; começa com PDF/Markdown/HTML e DOCX onde a biblioteca escolhida assegurar uma qualidade aceitável. Não prometas compatibilidade integral, sem perdas, com Microsoft Word; define e testa subconjunto suportado e mostra limitações.
- Modelos originais: apontamentos de aula, Cornell, resumo, relatório, trabalho de grupo, preparação de exame e plano de estudo.

### Editor de apresentações

Ambiente próprio de slides com painel de miniaturas, canvas, propriedades de objetos, título/texto, imagens, formas, tabelas simples, alinhamento, guias, modelos, notas do apresentador, ordem dos slides, modo apresentação, undo/redo e autosave. Deve permitir apresentações profissionais, não apenas uma lista de caixas de texto.

Exportação PDF e, quando a biblioteca suportar efetivamente, PPTX com testes de abertura; tratar importação complexa de PowerPoint como fase independente e declarar limitações. Não reproduzir interface proprietária do Word/PowerPoint. Considerar integrações com editores externos autorizados como alternativa à construção de uma suíte Office completa.

### Ideia diferenciadora: mapa de conhecimento

Permitir ligar notas, tópicos, flashcards e documentos a conceitos e disciplinas. Visualização simples de relações entre conceitos (opcional), backlinks, páginas relacionadas e caminho de estudo. Não gerar relações sem identificar se são inferências da IA; permitir alteração/remoção. Não substituir pesquisa e pastas por um gráfico decorativo.

---

## 8. Centro de estudo e memorização

Cria um módulo que continua útil mesmo sem escola, videochamadas ou IA paga. A experiência deve ser pedagógica e prática, não dependente de pontos ou de animações gamificadas.

### Flashcards e revisão espaçada

- Criar baralhos por disciplina/tema; frente/verso, texto, imagem e áudio opcional, fórmulas e cartões de lacunas (cloze).
- Criação manual rápida ou a partir de um destaque, nota, documento próprio ou material autorizado.
- Estudo por cartões com revelar resposta, inverter, marcar dificuldade, repetir e filtrar pendentes.
- Algoritmo documentado de revisão espaçada, com datas calculadas a partir de desempenho real e opção de ajustar; não declarar que alguém memorizou definitivamente uma matéria.
- Histórico por cartão, taxa real de acertos, erros frequentes, fila de revisão e distribuição por assunto. Importação/exportação CSV com validação.
- Partilha voluntária de baralhos em turmas/grupos permitidos. Materiais de terceiros respeitam licenças e autoria.

### Revisão ativa e métodos de estudo

- Modo "tentar recordar" antes de revelar; perguntas curtas, escolha múltipla e exercícios escritos; listas de erros e revisão dirigida.
- Modo "explica por palavras tuas" com autoavaliação e feedback opcional da IA.
- Planeador de preparação para exame: dividir unidades, estimar esforço pelo aluno, criar sessões e replanear sem sobrecarregar.
- Resumos personalizáveis, mapa mental, vocabulário e lista de conceitos importantes.
- Temporizador de foco configurável, pausas, objetivos diários opt-in, duração das sessões e relatório pessoal; sem punições, pressão ou metas manipuladoras.
- Sugestões com base nas próximas tarefas, cartões atrasados e objetivos definidos pelo aluno, não em perfil psicológico nem em previsões invasivas.
- Um botão "Estudar este tema" numa nota/disciplina abre as revisões, recursos, questões e cartões associados, integrando realmente os módulos.

---

## 9. Calendário, horário escolar e planeamento pessoal

Implementar calendário com vista dia, semana, mês e agenda, navegação temporal e fuso horário. Distinguir categorias com texto/ícone e cor acessível: aula, exame, entrega, sessão de estudo, reunião, evento escolar e compromisso pessoal.

- Horário recorrente por semestre/período, disciplinas, salas, professores e duração, com exceções, feriados, mudanças de sala e cancelamentos.
- Gestão de horários pelo administrador e visualização por aluno/professor; validação de sobreposições e alterações publicadas.
- Agenda individual com criação/edição de sessões, repetição, objetivos, prioridades, blocos de tempo, conflitos, lembretes ajustáveis e remarcação.
- Separar a visibilidade de eventos privados da disponibilidade partilhada. Escolas não devem receber eventos pessoais detalhados sem ação e autorização do utilizador.
- Sincronização consistente entre trabalhos, exames, aulas e calendário. Não duplicar eventos ao editar a fonte. Usar fusos horários IANA e testar mudanças de hora e eventos recorrentes.
- Exportação/importação ICS; integrações Google/Microsoft opcionalmente e com consentimento/escopos mínimos.
- Central de notificações: mensagens, início de aula, entrega próxima, alteração de horário, revisão de flashcards e lembrete de estudo. Configurações por canal, quiet hours, opt-in de email/push, opção de desligar promoções ou mensagens motivacionais.
- Exemplos de lembrete acolhedor: "Está na hora da tua sessão de Matemática. Vamos começar pelos exercícios que escolheste?" Não infantilizar nem usar mensagens de culpa por falhar objetivos.

---

## 10. Mensagens, comunidades e colaboração internacional

Criar comunicação como parte do fluxo académico. Diferenciar explicitamente:

1. **Mensagens institucionais e canais de turma:** professores, alunos e grupos autorizados, avisos, perguntas, materiais e respostas em threads.
2. **Grupos privados de estudo:** membros convidados dentro de limites definidos, objetivos, recursos, calendário e tarefas colaborativas.
3. **Comunidades académicas externas:** organizadas por área, disciplina, tema e nível, com discussão de dúvidas, respostas, recursos e aprendizagem intercultural. Esta camada deve ser uma extensão opcional, isolada da escola e só lançada após validação jurídica, mecanismos de proteção de menores, moderação e operação demonstravelmente adequada.

### Funcionalidades

- Mensagens em tempo real, resposta a mensagem, threads, menções autorizadas, pesquisa, anexos validados, favoritos, fixação, estado de leitura quando permitido, edição/exclusão auditada conforme política e notificações offline.
- Fóruns por disciplina, perguntas com estados "sem resposta"/"respondida" e respostas úteis, filtros por temática, idioma, nível e comunidade. Não criar ranking baseado em popularidade pessoal.
- Descoberta de pessoas e comunidades por interesses académicos declarados: Matemática, Física, Programação, História, Línguas, etc.; evitar expor nome completo, idade exata, escola, localização, contactos ou dados sensíveis a estranhos.
- Perfis públicos mínimos e pseudónimos sempre que apropriado. Evitar recomendações baseadas em informações sensíveis. Criar opções para sair, bloquear, silenciar, denunciar e gerir visibilidade.
- Para menores e utilizadores de idade desconhecida, aplicar configurações restritivas por defeito; impedir mensagens privadas e chamadas não supervisionadas entre adultos desconhecidos e menores, contactos não solicitados e descoberta de perfis de menores. Não presumir que um simples campo de data de nascimento resolve a segurança. Definir regras por faixa etária/jurisdição com especialistas e permitir que uma escola desative integralmente as comunidades externas. Não ativar os espaços internacionais abertos na primeira versão escolar.
- Ferramentas de moderadores com denúncias, categorias, fila de análise, ações proporcionais, recurso, proteção das vítimas e rastreabilidade; mecanismos de antispam, assédio, abuso, grooming e partilha imprópria. Filtragem automatizada apenas auxilia a revisão humana e não garante segurança.

### Tradução integrada

- Cada pessoa escolhe idioma da interface, idioma de aprendizagem e idioma de tradução preferido.
- Traduzir mensagens e posts autorizados por pedido ou preferência. Manter original disponível, distinguir claramente texto traduzido e permitir reportar erro. Preservar termos de matemática, código, fórmulas, citações e contexto.
- Não sobrescrever mensagens originais nem reenviar dados privados desnecessários para fornecedores externos. Cache controlada por permissões, política de retenção e quotas.
- Legendas traduzidas em aulas internacionais como fase avançada, separando captação/transcrição/tradução e apresentando possíveis erros e latência. Nunca fingir tradução em tempo real sem um serviço funcional.
- Suportar inicialmente Português de Portugal e Inglês; preparar i18n para outras línguas e RTL, formatos locais, fusos horários, plurais e acessibilidade. Não concatenar textos da UI de forma que impossibilite traduções.

---

## 11. Inteligência artificial educativa — tutor e ferramentas

O tutor deve ajudar a aprender. Pode ser aberto globalmente ou dentro de uma nota, disciplina, documento, flashcard ou exercício. O contexto enviado deve mostrar quais materiais foram selecionados, respeitar acessos e minimizar dados. Não usar dados de outras turmas, alunos ou escolas como contexto.

### Tutor do aluno

- Explicar temas ao nível de ensino escolhido, em linguagem ajustável, passo a passo, com analogias, exemplos e questões para verificação de compreensão.
- Modo socrático (pistas e questões), modo explicação, modo revisão, simulação de perguntas de exame e apoio à organização de estudo.
- Ajudar a descobrir erros, corrigir tentativas e sugerir exercícios graduais.
- A partir de materiais autorizados, gerar sugestões de resumos, flashcards, perguntas, glossários e planos de revisão; o utilizador pré-visualiza, edita e aprova antes de guardar.
- Para respostas fundamentadas em ficheiros, citar documento/página/secção quando possível e distinguir essa fundamentação do conhecimento geral. Assumir incerteza, jamais inventar fontes ou afirmar que leu um ficheiro inacessível.
- Nas avaliações oficiais, respeitar as restrições institucionais e não dar respostas prontas a trabalhos que explicitamente proíbem IA; não disfarçar trabalho gerado como produção própria do aluno.
- Múltiplas conversas organizadas por disciplina e possibilidade de apagar histórico. Controlo claro sobre memória e armazenamento. Contenção de pedidos impróprios, proteção de menores e escalonamento apropriado quando necessário, sem apresentar o tutor como profissional de saúde ou substituto de professores.

### Assistente do professor (sempre opcional e com revisão)

- Ajudar a preparar planos de aula, materiais, perguntas, rubricas, exercícios diferenciados e explicações alternativas.
- Sugerir feedback a partir de uma rubrica e evidência, mas deixar a avaliação e publicação a cargo do professor.
- Resumir materiais selecionados; evitar enviar avaliações, dados pessoais ou trabalhos identificáveis para modelos externos sem autorização e configuração adequada.
- Resumos de aulas/transcrições apenas quando a funcionalidade de gravação/transcrição estiver habilitada segundo política própria e os participantes estiverem devidamente informados.

### Arquitetura de IA

Criar uma interface de serviço agnóstica ao fornecedor, com limites de pedidos, tokens, custos por organização/utilizador, chaves no servidor, timeout, tratamento de falhas, filtros de segurança, opt-in/opt-out e feature flags. Sem chave ou fornecedor aprovado, mostrar indisponibilidade transparente e utilizar funcionalidades determinísticas (flashcards manuais, calendário e pesquisa). Não criar respostas falsas para simular uma IA ativa. Para RAG futuro, indexação com ACL por documento/tenant, filtragem antes da recuperação, isolamento de dados, prevenção de prompt injection/extração de segredos, rastreio de fontes e exclusão dos índices quando o conteúdo for removido.

---

## 12. Design e identidade visual — nível SaaS premium

Quero um produto visualmente impecável, sólido e profissional. O público inclui estudantes adolescentes e adultos, professores, diretores e instituições. Evita uma estética infantil, excesso de personalização, aspeto de template administrativo genérico, demasiados cartões, gradientes gratuitos, glassmorphism exagerado, cores neon e grandes blocos de texto. Não reproduzas o layout visual exato de referências proprietárias.

### Direção visual

- Sistema original, moderno e minimalista, elevado padrão de tipografia, alinhamentos rigorosos e espaços respirados; cores semânticas acessíveis, neutros quentes/frios e um único acento principal discreto, espaços de trabalho focados.
- Tema claro refinado e tema escuro completo, preferência de sistema ou escolha persistida. Não inverter simplesmente todas as cores.
- Desktop: barra lateral compacta, header funcional, área principal larga; segunda coluna contextual apenas quando ajuda uma tarefa (calendário, propriedades do slide, participantes, etc.). Navegação recolhível e composição otimizada para ecrãs grandes.
- Tablet: layout adaptado com painéis alternáveis; mobile: navegação clara, agenda, tarefas, mensagens, revisão, entrada em aula, documentos legíveis e painéis em folha/modal quando útil; layouts de edição complexos podem ter capacidades móveis específicas honestamente identificadas.
- Criar design tokens para cor, tipografia, spacing, raios, sombras, motion e z-index; componentes consistentes e estados normal/hover/focus/disabled/loading/error/success.
- Microinterações rápidas, transições suaves entre estados e skeletons que respeitam prefers-reduced-motion. Sem movimentos que dificultam leitura ou desempenho. Não animar conteúdo essencial de forma a atrasar tarefas.
- Densidade ajustada para calendários/turmas e documentos; textos e etiquetas funcionalmente necessários, ícones consistentes com nomes acessíveis.
- Imagens de alta qualidade e relevantes apenas no site comercial e onboarding; não inserir fotografias decorativas em dashboards onde roubam espaço a dados e tarefas.

### Páginas públicas de venda (diferentes da aplicação autenticada)

Construir um site institucional original com apresentação do valor, demonstração realista do produto (imagens capturadas da aplicação, identificadas como demo se forem dados fictícios), funcionalidades para escolas/alunos/professores, explicação de segurança e privacidade sem alegações não demonstradas, contacto comercial, pedido de demonstração, perguntas frequentes, planos configuráveis, páginas legais como rascunhos a rever, login e registo. Sem testemunhos inventados, logos de clientes falsos, certificações inexistentes ou promessas de segurança absoluta. Otimizar SEO das páginas públicas, não indexar espaços privados e não expor dados de estudantes.

---

## 13. Modelo comercial e administração do serviço

Preparar o produto para dois mercados sem definir preços finais por mim:

- Conta individual: plano base e funcionalidades avançadas configuráveis (p. ex., quotas de IA, armazenamento e colaboração, nunca bloquear arbitrariamente acesso a dados pessoais ou exportação adequada).
- Licença escolar: organização, gestão de estudantes/professores, permissões, funcionalidades ativáveis, limites transparentes, apoio e pedido de demonstração. Estrutura para faturação por organização e/ou lugares ativos, por decidir com o proprietário.
- Gerir entitlements, quotas, períodos de avaliação e estados da organização sem acoplar permissões de segurança à faturação. Em caso de expiração, definir acesso de leitura/exportação e proteção dos dados conforme política contratual.
- Painel de superadmin com estado operacional, limites, gestão de planos, pedidos de suporte e auditoria. Acesso excecional a dados privados apenas mediante procedimento justificado, de duração limitada, com aprovação e logs.
- Pagamentos reais, faturação e impostos só após confirmação de fornecedor, requisitos legais e orçamento; modelo de dados e UI podem ser preparados sem simular transações. Nunca cobrar nem ativar serviços pagos por iniciativa própria.

---

## 14. Segurança, privacidade, acessibilidade e operação escolar

Trata este produto como software educacional que pode guardar dados de menores, classificações, comunicações e materiais institucionais. Segurança é requisito de base, não tarefa para o fim. A implementação não constitui automaticamente conformidade jurídica, RGPD ou certificação; documenta as medidas, lacunas e validações externas necessárias antes de venda real.

Requisitos técnicos e operacionais:

- Autenticação robusta, confirmação de email, recuperação segura, revogação de sessões, MFA para administradores, proteção contra brute force; convite com validade e utilização única; possibilidade de SSO OIDC/SAML e importação de matrículas numa fase institucional.
- Autorização server-side por tenant, papel, membership e recurso; regras de partilha explícitas, URLs assinadas expirantes e armazenamento privado. Testes de isolamento entre escolas e entre espaço pessoal/escolar.
- HTTPS em produção, gestão de segredos, cifragem adequada em repouso, política de CORS/CSRF, validação de inputs, sanitização de rich text, prevenção de XSS, SQL injection, SSRF, rate limits e segurança de uploads (tipo e tamanho validados, quarentena/análise quando adequada, sem execução de ficheiros).
- Logs estruturados sem conteúdos, palavras-passe, tokens ou dados de menores desnecessários; trilhos de auditoria para alterações administrativas, permissões, acessos excecionais, notas e exportações autorizadas, com retenção definida. Alertas de incidentes e capacidade de investigação.
- Backups, restauração testada, migrações reversíveis quando possível, plano de recuperação, monitorização e alertas de disponibilidade; definir metas reais e testar carga antes de alegar capacidade institucional.
- Inventário de dados e finalidades, minimização, políticas de retenção, acesso e correção/exportação/eliminação de acordo com regras aplicáveis; separar obrigações escolares e pessoais, evitar eliminação indevida de registos oficiais.
- Fluxos de convites, consentimentos/autorizações e contratação institucional a validar por jurisdição e idade; idade/verificação proporcionais, linguagem adequada, política para encarregados de educação e proteção de menores. Não assumir uma única idade legal global ou consentimento como base universal do processamento escolar.
- Preparar documentação para avaliação de impacto, contratos de tratamento/subprocessadores, localização/transferência de dados, direitos, incidentes e risco de IA com revisão jurídica e de segurança especializada. Sem publicidade comportamental direcionada a menores, venda de dados, análise emocional/biométrica ou monitorização invasiva.
- Gravações e IA: configurações inativas por defeito quando impliquem maior risco, transparência, finalidade, retenção e revisão das condições do fornecedor. Testes e documentos não devem utilizar dados reais de menores.
- Acessibilidade: objetivo WCAG 2.2 AA, contraste, teclado, leitor de ecrã, foco visível, labels, erros comunicados, zoom/reflow, estrutura semântica, suporte a legendas, alternativa a arrastar e largar, tempos de avaliação ajustáveis e ausência de dependência exclusiva da cor.

---

## 15. Arquitetura sugerida e decisões técnicas

Escolhe tecnologia com base no repositório e necessidades reais; justifica alternativas no documento de arquitetura. Se estiver vazio, preferência por:

- Frontend React + Next.js + TypeScript strict, CSS/Tailwind e componentes acessíveis próprios; React Hook Form e validação de schema (ex.: Zod) quando adequado. Considera PWA depois de a experiência online ser estável.
- Backend modular TypeScript, preferencialmente inicialmente num monólito modular (separação por domínio/auth/school/learning/studio/communication/calendar/billing), API com contratos testáveis, serviços e regras de negócio independentes do UI. Separar workers e serviços quando necessário, sem microserviços prematuros.
- PostgreSQL com migrações versionadas; ferramenta ORM/query builder adequada à equipa. Índices para queries reais, transações e constraints de unicidade e referência. Considera políticas de isolamento no banco como defesa adicional, não substituto de autorização no backend.
- Sessões e autenticação via biblioteca estabelecida, não inventar criptografia. Storage compatível S3 ou equivalente, com permissões de acesso. Redis/fila de trabalho apenas quando necessário para tarefas assíncronas, notificações, tradução, indexação e eventos.
- Comunicação de mensagens via WebSocket ou mecanismo realtime suportado, com autenticação, autorização do canal, persistência de histórico, deduplicação, acknowledgements e backfill ao reconectar.
- Chamadas por WebRTC através de serviço/SFU maduro (ex.: avaliar LiveKit ou alternativas, incluindo requisitos de STUN/TURN, firewall, largura de banda, custo, licenças e instalação local). Uma sala de aula não deve usar apenas ligações peer-to-peer em malha. Integrar SDK e infraestrutura efetivos; não construir codecs ou servidor multimédia do zero. Usar tokens de sala criados no servidor com privilégios mínimos e tempos de validade.
- Editores: avaliar Tiptap/ProseMirror ou alternativas para rich text; colaboração através de Yjs ou solução equivalente; canvas/whiteboard com motor adequado ou biblioteca permissível. Verificar licenças de código, fontes, ícones e SDKs antes de integrar recursos comerciais; documentar decisão e restrições. Não pressupor que edição, exportação e colaboração são incluídas gratuitamente.
- Pesquisa inicial com PostgreSQL e filtros de autorização, evoluindo para motor dedicado apenas se necessário. Internacionalização desde o início.
- Playwright E2E, testes unitários/de integração para serviços e permissões, lint, TypeScript, análise de acessibilidade com axe, medição Lighthouse em páginas públicas e cenários de carga/conexão nos módulos críticos.
- Configurar Docker Compose para serviços de desenvolvimento que precisem de infraestrutura, `.env.example` sem segredos, seeds fictícias e scripts de setup. Fornecer alternativa local sem credenciais pagas onde tecnicamente possível. Verificar ferramentas e documentação oficiais da versão escolhida antes de assumir APIs ou licenças.

### Modelo de dados (orientação, não criar todas as tabelas antecipadamente)

Definir esquemas por módulo conforme implementação: User, Profile, PersonalWorkspace, Organization, Membership, Role, Invitation, AcademicYear, Term, Course, ClassGroup, Subject, Enrollment, Module, Lesson, Resource, Assignment, Submission, Rubric, Grade, Assessment, Question, Attempt, Event, TimetableRule, StudySession, Reminder, Notebook, Folder, Document, DocumentVersion, Annotation, Deck, Flashcard, Review, ReviewSchedule, Conversation, ConversationMember, Message, Channel, Community, Report, ModerationAction, Meeting, MeetingParticipant, Whiteboard, Notification, FeatureEntitlement, AuditEvent e configurações por organização.

Para cada entidade define proprietário/tenant, chaves, relações, escopo de autorização, estados, regras de exclusão, campos temporais e índices. Separar registos institucionais de pessoais; modelar membros de conversas e ACLs de documentos explicitamente. Não guardar indicadores falsos. Usa IDs não previsíveis sem confiar neles como mecanismo de segurança.

---

## 16. Fluxos essenciais a validar

### Escola

Escola pede demo ou cria organização → administrador configura ano letivo e políticas → cria turma e disciplina → convida professor/alunos → professor publica recursos e agenda aula → aluno vê na agenda → participa → quadro é guardado com autorização → entregue trabalho → professor corrige → aluno consulta feedback. Os acessos devem continuar corretos se alguém trocar de turma ou organização.

### Aluno independente

Registo → cria disciplina pessoal → cria caderno e nota → destaca informação → converte em flashcard → revê cartões → agenda estudo → recebe notificação se habilitada → vê progresso real → exporta os dados adequados. Tudo isto deve funcionar mesmo sem se juntar a uma escola e sem subscrever IA.

### Colaboração

Professor partilha documento/material escolar → aluno comenta se autorizado; aluno partilha explicitamente uma nota pessoal com colega autorizado → alteração de permissões revoga acesso → pesquisa e downloads respeitam revogação. Dois utilizadores editam um recurso colaborativo sem perder alterações; reconexão apresenta estado real e conflitos tratáveis.

### Tutor

Aluno abre uma nota → escolhe trecho e permissão de uso → pede explicação ou sugestões de flashcards → recebe resposta ou erro transparente → aprova apenas cartões desejados → guarda no baralho autorizado. Para avaliações, IA é bloqueada/limitada conforme as políticas, sem acesso a conteúdo de outros alunos.

### Segurança

Utilizador de escola A tenta abrir URL/ID da escola B → recebe acesso negado sem revelar conteúdo. Aluno tenta alterar a nota ou papel via API → falha. Comunidade externa desativada numa escola → descoberta, API, notificações e links deixam de estar disponíveis nesse contexto. Sem fornecedor de vídeo/IA → UI comunica estado verdadeiro, sem simular chamada/resposta real.

---

## 17. Roadmap obrigatório — construir por fases, sem abandonar a visão

Este produto é grande. Não tentar implementar todos os módulos de forma superficial num único ciclo. Mantém toda a visão como backlog, com prioridades e dependências. Uma funcionalidade só é considerada concluída quando interface, regras de negócio, persistência, autorização, estados e testes relevantes funcionarem. Diferencia explicitamente **demo visual**, **MVP funcional**, **piloto supervisionado** e **produção autorizada**.

| Fase | Entrega e critério de saída |
|---|---|
| 0 — Fundamentos | Inspeção do projeto, arquitetura, mapa de rotas, design system, modelo de segurança, decisões de dados, ambiente local e plano de testes. |
| 1 — Núcleo integrado | Auth funcional real em desenvolvimento, espaços pessoais e organizações isolados, papéis, convites, dashboard, disciplinas, módulos de conteúdo, calendário, horário, notas persistentes, flashcards e sessões. E2E dos fluxos pessoal e institucional. |
| 2 — LMS escolar | Trabalhos, submissões, avaliações, feedback, pauta, administração, notificações programadas e importação/exportação controladas. Testes de autorização e regras de datas. |
| 3 — Colaboração | Chat e canais institucionais reais, documentos colaborativos, gestão de ficheiros, quadro e integração de aulas/chamadas efetivas em ambiente de teste com configuração explícita. Sem falsas videochamadas. |
| 4 — Estúdio avançado | Anotações em PDF, editor de apresentações, exportações validadas, métodos de estudo avançados, pesquisa e melhorias móveis. |
| 5 — IA e tradução | Adaptadores, tutor contextual, sugestões de estudo, tradução de texto e ferramentas docentes com limites, segurança, consentimento e avaliação de qualidade. Captions/tradução em direto apenas se serviço e validação permitirem. |
| 6 — Preparação comercial | Site público final, planos e entitlements, acessibilidade, desempenho, testes de carga, backups/restauro, documentação de privacidade/segurança e configuração de piloto. Pagamentos e SSO apenas com aprovação de fornecedores e requisitos. |
| 7 — Comunidades externas | Só depois de aprovação do proprietário e validação de proteção infantil, moderação, políticas e operação. Começar por grupos académicos restritos; expansão internacional pública é uma decisão posterior, não um default. |

As fases podem ser ajustadas com justificação, sem perder critérios. Se eu pedir apenas uma versão demonstrativa, criar dados fictícios e um rótulo claro de ambiente demo; não apresentar números, chamadas, resultados, IA ou transações simuladas como reais. A versão para vender deve ter um núcleo testado e um âmbito comercial honesto; recursos não implementados aparecem apenas num roadmap, ou claramente desativados por configuração dentro da app.

### Primeira sessão de implementação

1. Inspeciona o estado do projeto e procura instruções locais. Se houver alterações do utilizador, não as sobrescrevas.
2. Define um nome interno provisório, mapa de rotas e principais histórias de utilizador. Cria `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` e `docs/SECURITY_PRIVACY.md`, mantendo este prompt como referência. Regista decisões e pendências.
3. Implementa o design system e o layout real da aplicação, com navegação original, adaptativa e temas; constrói as páginas essenciais do núcleo com fluxo coerente. Evita componentes puramente decorativos e dados codificados na UI.
4. Implementa autenticação, autorização, dados e persistência do primeiro vertical slice antes de expandir. Exemplo: registar aluno → disciplina pessoal → nota → flashcard → revisão programada → calendário; em paralelo ou a seguir, organização → convite → disciplina de turma → aula/evento → visualização do aluno com isolamento.
5. Inicia testes e verifica a interface no navegador desktop e mobile, incluindo o conteúdo mais longo, estados especiais e contas diferentes. Corrige falhas reais e documenta limitações.
6. Entrega uma forma de execução local e contas fictícias de teste/seed sem passwords reutilizáveis em produção; relatório de ficheiros alterados, rotas implementadas, comandos e resultados dos testes, próximas tarefas e decisões que dependem de aprovação. Continua fase a fase conforme pedido expresso, sem misturar entrega com publicação externa.

---

## 18. Critérios de qualidade e testes de aceitação

### Funcionalidade e UX

- Não deixar botões, filtros, abas, pesquisa, modais ou links aparentarem funcionalidade se nada fizerem; implementar ou ocultar/indicar indisponibilidade honestamente.
- Operações reais com persistência após refresh/relogin, CRUD autorizado, feedback de sucesso/erro, validações, estados vazios, carregamento, offline e menus contextuais úteis.
- Datas, notificações, prazos, fusos e recorrências coerentes; ecrãs utilizáveis sem conteúdo inicial e com grandes volumes de dados, nomes longos e traduções.
- Componentes acessíveis, design responsivo, leitores de ecrã e navegação por teclado. Testar contraste, foco, overflow, interação tátil, modal/scroll, diálogos e modo escuro; corrigir problemas em vez de apenas listar.
- A experiência deve parecer uma plataforma coesa, não coleção de aplicações desconexas. Ex.: um trabalho da disciplina aparece no calendário; uma nota marcada gera um flashcard; uma sessão de estudo considera revisões; uma aula tem ligação ao material e quadro autorizado.

### Segurança e backend

- Testar identificação/autorização por papéis e organizações, acesso direto por IDs, permissões de documentos, operações em massa, revogação, canais de chat, convites, uploads, quotas e erros. Incluir testes negativos.
- Proteger rotas, ações server, APIs e queries. Testar concorrência, transações, reenvios duplicados, perda de ligação e dados inválidos. Não guardar segredos, credenciais de produção ou conteúdo real de estudantes no Git.
- Validar que componentes de IA, tradução, chamadas e billing inativos não ocultam falhas com respostas simuladas. Registar dependências externas, licenças, custos e pontos de falha.

### Definição de pronto para piloto

- Fluxos do âmbito escolhido passam testes unitários e E2E; build, lint e TypeScript passam ou falhas justificadas e corrigidas antes de claim de prontidão.
- Revisão real de UI e acessibilidade em viewports desktop/tablet/mobile, testes em browsers relevantes, instruções de instalação, migração, configuração e recuperação.
- Isolamento multi-tenant demonstrado por testes, backups/restauro verificados quando configurados, logs e plano de incidentes.
- Âmbito, limites, riscos, fornecedores, custos estimados/configuráveis e recursos não disponíveis documentados. Antes de piloto com estudantes reais: avaliação jurídica/privacidade, segurança, políticas de suporte/moderação, contratos e validação pela instituição. Não alegar que está pronto para comercialização integral sem evidência.

---

## 19. Referências funcionais para investigação (não copiar design)

- Microsoft Teams for Education — organização de reuniões, quadro, caderno de turma e trabalhos: https://support.microsoft.com/en-us/teams/education/quick-start/organize-class-meetings e https://support.microsoft.com/en-us/education/assignments/assignments
- Google Classroom — gestão de turmas, avaliações, feedback e organização: https://edu.google.com/workspace-for-education/products/classroom/editions/
- Quizlet — modos de estudo, prática e cartões: https://quizlet.com/features/study-modes
- Comissão Europeia — proteção dos dados de crianças no contexto de consentimento e comunicação adequada: https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_pt

Estuda ainda conceitos de LMS, editores colaborativos e acessibilidade usando documentação oficial das ferramentas efetivamente selecionadas. Não transcrevas interfaces, assets, marcas nem texto proprietário. Usa as referências para perceber padrões úteis, avaliar opções e criar uma solução melhor integrada e original.

## 20. Prioridades finais

1. Segurança, privacidade e controlo de acessos reais.
2. Qualidade de ensino e aprendizagem, com uma pedagogia que favorece autonomia.
3. Funcionalidades bem integradas, persistentes e testadas.
4. Experiência visual premium, consistente e acessível.
5. Separação pessoal/institucional, flexibilidade comercial e sustentabilidade técnica.

Começa agora por inspecionar o projeto e implementar a primeira fase verificável. Não me entregues apenas uma explicação do que poderias fazer: cria os ficheiros e funcionalidades, valida-os, comunica progressos de forma objetiva e pede autorização apenas para decisões de impacto significativo, serviços pagos, publicação, mudanças irreversíveis ou requisitos que não possam ser assumidos com segurança. O resultado deve ser a base de um produto educativo de verdade, não uma maquete bonita que só parece funcional.
