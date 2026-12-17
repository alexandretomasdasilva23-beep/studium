# Especificação de produto — Studium (nome provisório)

Fonte principal: [`PROMPT_MASTER.md`](./PROMPT_MASTER.md). Este documento traduz-o para o estado **implementado** e as decisões tomadas. O nome é configurável (`APP_NAME`); **não existe marca definida**.

## Níveis de maturidade (vocabulário obrigatório)
| Nível | Significado |
|---|---|
| Demo visual | Só aparência, sem persistência. **Nada no produto está neste nível.** |
| MVP funcional | UI + regras + persistência + autorização + testes. **Fase 1 está aqui.** |
| Piloto supervisionado | MVP + revisão jurídica/privacidade/segurança + operação definida. **Não atingido.** |
| Produção autorizada | Piloto validado + contratos + monitorização + backups testados. **Não atingido.** |

## Nome interno, espaços e rotas
Espaços: **Pessoal** (`/app/*`) e **Organização** (`/o/:slug/*`). Um utilizador alterna no seletor do cabeçalho; os dados nunca se misturam automaticamente.

| Rota | Papel | Estado |
|---|---|---|
| `/`, `/entrar`, `/registar`, `/privacidade`, `/termos` | público | ✅ (legais = rascunho) |
| `/convite/:token` | convidado | ✅ uso único, expira, email tem de coincidir |
| `/app` | pessoal | ✅ painel: dia, cartões vencidos, notas recentes, disciplinas, minutos de estudo |
| `/app/disciplinas[/:id]` | pessoal | ✅ módulos/lições, notas e baralhos da disciplina |
| `/app/agenda` | pessoal | ✅ semana/mês, recorrência semanal, fusos IANA, exportação ICS; vista combinada com escolas |
| `/app/estudio[/:id]` | pessoal | ✅ editor Markdown com autosave, versões, lixeira, destaque, seleção→cartão |
| `/app/estudar`, `/app/estudar/:deck`, `/rever`, `/foco` | pessoal | ✅ baralhos, SRS, CSV, estatísticas, foco |
| `/app/pesquisa` | pessoal | ✅ pesquisa universal com filtro de dono |
| `/app/definicoes` | pessoal | ✅ perfil, idioma, tema, fuso, palavra-passe, sessões, exportação |
| `/app/tutor`, `/app/comunicacao` | pessoal | ⛔ **indisponível, comunicado honestamente** |
| `/o/:slug` | membro | ✅ painel por papel (aluno/professor/gestor) |
| `/o/:slug/disciplinas[/:id]` | membro da turma | ✅ rascunho/publicação, disponibilização por data |
| `/o/:slug/disciplinas/:id/trabalhos/:aid[/corrigir/:sid]` | aluno / professor | ✅ entrega, versões, correção, devolução |
| `/o/:slug/disciplinas/:id/testes/:qid` | aluno / professor | ✅ tentativa com autosave e prazo; edição de perguntas, correção, tempo extra |
| `/o/:slug/disciplinas/:id/pauta[/csv]` | professor/gestão | ✅ pauta ponderada e exportação |
| `/o/:slug/disciplinas/:id/{mensagens,ficheiros,documentos[/:did],aulas}` | membro da turma / docente | ✅ colaboração por disciplina (polling, sem tempo real) |
| `/app/notificacoes` | todos | ✅ in-app + lembretes de prazo |
| `/o/:slug/agenda` | membro | ✅ eventos por turma ou escola; criação por professor/gestor |
| `/o/:slug/gestao` | org_admin/coordenador | ✅ turmas, membros/papéis, convites, auditoria |

## Histórias de utilizador cobertas pela Fase 1
1. *Aluno independente:* registo → disciplina → nota → destaque → cartão → revisão agendada → agenda → foco → exportação. (E2E ✅)
2. *Escola:* criar organização → turmas → convidar professor/aluno → disciplina → módulo (rascunho→publicado) → aula na agenda → aluno vê. (E2E ✅)
3. *Segurança:* aluno de outra escola/turma → 404; aluno/professor na gestão → 404; notas pessoais invisíveis a professores/admins. (testes + E2E ✅)

## Fora do âmbito da Fase 1 (ver ROADMAP)
Trabalhos de grupo, anexos de ficheiros, mensagens e canais, aulas em direto e quadro, documentos colaborativos, anotação de PDF, apresentações, IA, tradução, comunidades externas, pagamentos, SSO, notificações, upload de ficheiros, verificação de email/recuperação de palavra-passe.

## Decisões e pendências
Ver `ARCHITECTURE.md` §Decisões e `ROADMAP.md` §Decisões que dependem do proprietário.
