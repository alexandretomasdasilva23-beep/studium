# V5 — Matriz de funcionalidade (Classroom, ensino, avaliação e gestão pedagógica)

Estado verificado de cada secção do documento V5. **Só consta como "feito" o que tem código, testes e evidência.**
Legenda: ✅ feito e testado · 🟡 parcial · ⬜ por implementar · ⛔ bloqueado por decisão/infraestrutura externa.

## Fase 0 — Auditoria (feita)
Já existiam (V1–V4): salas por disciplina/turma, módulos+lições planos, trabalhos com rubrica e correção, testes e banco de perguntas simples,
pauta, ficheiros e anotações de PDF, mensagens, aulas agendadas (sem vídeo), encarregados, catálogo e códigos de adesão (V4), quadros (V4+).
Os módulos/lições eram uma lista plana com só dois tipos (texto, ligação) e sem agendamento, progresso nem modelos.

## §3 Conteúdos, currículo e módulos — Fase 1 (esta entrega)
| Requisito | Estado | Evidência |
|---|---|---|
| Árvore de unidades › temas › lições (até 4 níveis; unidade/capítulo/tema/semana) | ✅ | `services/content.ts`, `tests/content.test.ts` |
| Objetivos, descrição, duração estimada | ✅ | idem + E2E `e2e/content.mjs` |
| Recursos tipados: texto, ligação, ficheiro, quadro, trabalho, teste (da MESMA sala) | ✅ | recusa recursos de outra sala (teste) |
| Rascunho / agendado / publicado / retirado; arquivar e restaurar sem perder progresso | ✅ | testes de visibilidade; agendado abre quando chega a hora (calculado no servidor) |
| Pré-visualização como aluno sem utilizador artificial | ✅ | mesmo filtro do aluno; teste e E2E |
| Reordenar com botões (alternativa de teclado), mover entre temas, duplicar | ✅ | sem ciclos, profundidade limitada, nada de progresso copiado |
| Conclusão por ação explícita ("Marcar como concluída"); docente vê só contagens | ✅ | nunca identifica quem concluiu (teste) |
| Obrigatória/opcional; lição só de leitura | ✅ | não conta para o progresso |
| Modelos (guardar módulo, aplicar como cópia independente em rascunho) | 🟡 | só estrutura, texto e ligações; recursos ligados NÃO são copiados (o utilizador é avisado); só o autor vê os seus modelos |
| Título de recurso ligado nunca revela rascunhos ao aluno | ✅ | teste |
| Arrastar e largar | ⬜ | há alternativa por botões, falta o gesto |
| Editor de texto rico (tabelas, fórmulas, imagens inline) | ⬜ | hoje: Markdown simples |
| PDFs/ficheiros carregados diretamente numa lição | 🟡 | liga-se a ficheiros já carregados na sala |
| Vídeos licenciados, apresentações, flashcards como recurso | ⬜ | |
| Desbloqueio por pré-requisito; disponibilização por grupo/alunos | ⬜ | só "todos os alunos da sala" |
| Notificar alunos quando algo agendado abre | ⬜ | precisa de tarefa agendada fiável |
| Partilha de modelos entre docentes/escola; reutilização entre anos | ⬜ | |
| Currículo oficial | ⬜ | **nada é apresentado como currículo oficial**; os objetivos são texto livre editável |

## Restantes secções (não iniciadas nesta entrega)
| Secção | Estado | Notas |
|---|---|---|
| §1 Minhas turmas / estrutura da sala com menu secundário | ⬜ | existe a lista de disciplinas e abas básicas |
| §2 Painel docente (pendências, agenda, ações em massa) | ⬜ | |
| §4 Planeamento de aulas e calendário pedagógico | ⬜ | |
| §5 Construtor profissional de trabalhos (tipos, cópias por aluno, extensões) | 🟡 | trabalhos básicos existem (V2/V3) |
| §6 Centro de correção, rubricas versionadas, devolução em lote | 🟡 | correção e anotação de PDF existem |
| §7 Pauta (escalas, pesos, períodos, auditoria) | 🟡 | pauta e períodos existem; faltam escalas/qualitativa/exportação CSV completa |
| §8 Testes (tipos de pergunta, banco, tentativas) | 🟡 | testes simples existem |
| §9 Modo Aula, §10 Caderno, §11 Biblioteca, §12 Grupos | ⬜ | |
| §13 Discussões completas, §14 Revisão de erros, §15 Relatórios, §16 Operação escolar | ⬜ | |
| §17 Portal de encarregados | 🟡 | vínculo e vista básica existem |
| §18 Ferramentas, §19 Portefólio/IA | ⬜ | IA continua não configurada: sem respostas simuladas |

## Limitações e dependências externas
- Publicação agendada é avaliada **na leitura** (sem tarefa em segundo plano): funciona, mas não envia aviso à hora exata. ⛔ precisa de decisão sobre trabalhos agendados/e-mail.
- Armazenamento de ficheiros e e-mail reais continuam por configurar no alojamento (ver `docs/DEPLOY.md`).
- Nada aqui foi sujeito a revisão independente de segurança/privacidade; **não usar com alunos reais**.
