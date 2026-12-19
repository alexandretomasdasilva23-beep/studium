# Studium V3 — matriz de funcionalidades

Estados: `não existe` · `protótipo` · `parcial` · `funcional local` · `integrado e testado` · `dependência externa`.
Atualizada após a primeira fatia do V3 (P0 + parte de P1). Evidência = teste automático (U = unitário `tests/`, E = E2E `e2e/run.mjs`). Contagens: ver o fim do documento.

## P0 — Contexto, escala e conteúdo honesto
| Requisito | Rota | Estado | Evidência | Lacuna / próximo passo |
|---|---|---|---|---|
| Contexto Pessoal/Escola claro (seletor, papel, restaurar último espaço após login, validado no servidor) | seletor no cabeçalho; `loginAction` | integrado e testado | E: «login volta ao último espaço», sem pertença → `/app` | Seletor mais evidente (separar «Pessoal» e «Escolas» com papéis) |
| Eventos escolares na agenda pessoal só das turmas inscritas; filtro de fonte (Tudo/Pessoal/Escolas) | `/app/agenda?fonte=` | integrado e testado | SQL já limitava por turma/papel; E: filtro e nota de privacidade | Ligar/desligar por escola/disciplina individual |
| Largura útil em ecrãs largos | CSS global | funcional local | capturas 1920×1080 | Layout específico por página (calendário/pauta em largura total) |
| Tutor sem linguagem técnica | `/app/tutor` | integrado e testado | E: sem `FEATURE_`/`docs/` | Tutor real: dependência externa (fornecedor, custo, privacidade) |
| Estúdio sem texto «Privada: só tu vês esta nota» na biblioteca | `/app/estudio` | funcional local | revisão visual | — |
| Idioma PT/EN persistente, seletor visível | todas | integrado e testado | E: `lang.mjs` (manual) + E2E | Capturas da landing continuam em PT |

## P1 — Estudante independente
| Requisito | Rota | Estado | Evidência | Lacuna / próximo passo |
|---|---|---|---|---|
| Arranque guiado calculado de dados reais, desaparece ao concluir | `/app` | integrado e testado | E: 0 de 5 → 1 de 5 | Escolha de objetivos/preferências no registo |
| Tarefas pessoais (CRUD, prioridade, estimativa, disciplina, hoje/semana/atrasadas), privadas | `/app/tarefas` | integrado e testado | U: 3 testes (incl. isolamento vs docente/admin/outro aluno); E: criar → painel → concluir | Recorrência; ligar tarefa a bloco de calendário; tarefas no calendário |
| Modelos opt-in de apontamentos (9 + 3 docentes), PT/EN | `/app/estudio` | integrado e testado | U: ids únicos, PT/EN; E: Cornell cria nota editável | Modelos de baralho/quiz de exemplo |
| Estúdio: pastas, tipos, editor rico, importação/exportação, apresentações editáveis | `/app/estudio` | parcial | Markdown + destaques + PDF anotável + apresentação por `---` | Editor rico, pastas, upload genérico, editor de slides, DOCX/PPTX |
| Disciplinas pessoais com tópicos, notas e baralhos ligados | `/app/disciplinas/[id]` | parcial | módulos/lições existem | Tópicos hierárquicos, «Estudar este tópico», objetivos |
| Agenda: dia/semana/mês/lista, filtros, ICS | `/app/agenda` | funcional local | E existentes | Criar no intervalo, recorrências além de semanal, lembretes, horário oficial |
| Revisão espaçada, foco, planeador de exame | `/app/estudar` | funcional local | testes existentes | Modos adicionais (escrita, associação, cloze), histórico de foco editável |

## P2 — Escola
| Requisito | Estado | Evidência | Lacuna |
|---|---|---|---|
| Trabalhos, entregas, correção, devolução, pauta, períodos, escala, grupos, banco de perguntas, testes | integrado e testado | U + E das fases 2–3 | Dashboard docente mais orientado a «próxima aula»; horário oficial recorrente |
| Gestão: turmas, membros, convites, encarregados, auditoria, escala/períodos | integrado e testado | E | Cursos/anos letivos, atribuição de professores a horários, importação além de convites |

## P3 — Comunicação
| Requisito | Rota | Estado | Evidência | Lacuna |
|---|---|---|---|---|
| Central que agrega canais das turmas com não lidas reais, por escola e global | `/app/comunicacao`, `/o/[slug]/comunicacao` | integrado e testado | U: não lidas, ler zera, apagadas, outra turma sem canal; E: duas contas + isolamento + axe | Pesquisa em mensagens, fixar, threads, menções |
| Atualização entre sessões | — | parcial (atualização periódica; **não** é tempo real) | AutoRefresh nas disciplinas | SSE/WebSocket autenticado: exige decisão de alojamento |
| Mensagens diretas e grupos privados | — | não existe | — | Só após regras de proteção de menores (decisão do operador) |

## P4–P7
| Módulo | Estado | Nota |
|---|---|---|
| Quadro colaborativo, apresentações editáveis, edição colaborativa | não existe | Próxima fatia de código (quadro persistente primeiro) |
| Aulas em vídeo | dependência externa | Fornecedor WebRTC/SFU, custo e alojamento por decidir |
| Tutor IA / tradução | dependência externa | Fornecedor, orçamento e revisão de privacidade por decidir; nada é simulado |
| Email, notificações push | dependência externa | Fornecedor de email por decidir |
| Comunidades externas | não existe | Condicionado a política de idade/moderação (P7) |
| Prontidão para piloto (carga, backups, revisão jurídica/segurança) | não existe | Necessita especialistas e decisão do proprietário |

## Segurança verificada nesta fatia
Tarefas só do próprio utilizador (U: docente, admin e outro aluno recebem 404/lista vazia); canais só das turmas inscritas; `markChannelRead` exige acesso à disciplina; restauro de contexto valida a pertença no servidor (cookie `space` nunca concede acesso); parâmetros SQL coerentes com PostgreSQL real.

## V4 — arquitetura académica (ver `docs/V4_ARCHITECTURE.md`)
| Requisito | Rota | Estado | Evidência | Lacuna / próximo passo |
|---|---|---|---|---|
| Catálogo PT/EN pesquisável (99 definições, seed versionada) | `/app/disciplinas/adicionar` | integrado e testado | U: integridade, pesquisa sem acentos/EN, seed idempotente; E: pesquisa, seleção, sem duplicados, axe | Ampliar para centenas; validar nomes/anos com a DGE; níveis/país/curso por escola |
| Escolha múltipla + criação personalizada (pessoal) | idem + `/app/disciplinas` | integrado e testado | U + E | Personalizar nome/cor antes de adicionar; tópicos opcionais; plano inicial |
| Oferta de disciplinas da escola (catálogo + local) | `Gestão › Estrutura` | integrado e testado | U + E | Importação CSV com pré-visualização; carga letiva/créditos; nível/curso |
| Salas em massa por turma, com professor | `Gestão › Estrutura` | integrado e testado | U (obrigatórias vs opcionais, duplicados, outra escola, papel) + E | Assistente de configuração; ano letivo como entidade; co-docentes |
| Código de adesão (turma → aluno), pré-visualização, revogação, validade, limite | `/app/turmas`, `Gestão › Estrutura` | integrado e testado | U (idempotência, sem elevação de papel, erro único, expirado/revogado/esgotado, rate limit) + E | Códigos por sala; aprovação de pedidos; limite por IP; gerar também por docentes na UI |
| «Minhas turmas» (cartões por escola, pesquisa) | `/app/turmas` | funcional local | U + E | Próxima aula, trabalhos pendentes, favoritos, arquivadas |
| Autorização por titular da sala | transversal | integrado e testado | U + E | Matrícula explícita por sala (Enrollment) e transferências |
| Migração compatível (salas antigas ligadas ao catálogo por nome exato) | seed/arranque | funcional local | U | Rever manualmente salas sem correspondência |
