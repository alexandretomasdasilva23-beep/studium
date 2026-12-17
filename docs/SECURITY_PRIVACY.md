# Segurança e privacidade

> **Esta implementação não constitui conformidade RGPD nem certificação.** Antes de qualquer piloto com estudantes reais são necessárias: avaliação jurídica/privacidade (incl. menores e encarregados de educação), avaliação de impacto (AIPD), contratos de tratamento/subprocessadores, revisão de segurança independente e plano de incidentes.

## Medidas implementadas (com evidência)
| Área | Medida | Evidência |
|---|---|---|
| Autenticação | scrypt (N=16384), política mínima (10 car., lista de comuns), sessões com token aleatório guardado como hash, expiração 14 d, revogação total ao mudar a palavra-passe | `tests/security.test.ts` › autenticação |
| Brute force | bloqueio de 15 min após 5 falhas por email; resposta uniforme (não revela se a conta existe; tempo equalizado) | idem |
| Sessão/cookies | `httpOnly`, `SameSite=Lax`, `__Host-` + `Secure` com `COOKIE_SECURE=true`; Server Actions do Next validam origem (CSRF) | `src/server/session.ts` |
| Isolamento multi-tenant | `org_id` + FKs compostas; autorização em serviço; NotFound sem revelar | testes “isolamento entre escolas” + E2E (404) |
| RBAC | papéis por membership; só `org_admin` mexe em `org_admin`; último admin protegido | testes “papéis e escalada” |
| Privacidade pessoal | notas/cartões/sessões/eventos pessoais só do dono (nem professores, admins escola ou plataforma) | testes “privacidade do espaço pessoal” |
| Convites | token 256 bits (hash em BD), 7 dias, uso único atómico, email tem de coincidir, revogável | testes “convites” (incl. concorrência) |
| XSS | Markdown escapado antes de formatar; links limitados a http/https/mailto; CSP-friendly (sem HTML cru) | `tests/lib.test.ts` |
| CSV | importação validada (tamanho/linhas); exportação neutraliza injeção de fórmulas | código + testes CSV |
| Cabeçalhos | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` | `next.config.ts` |
| Auditoria | criação/alteração de org, convites, papéis, turmas, disciplinas, módulos, eventos; **sem conteúdos nem segredos** | `audit_events`, vista em Gestão |
| Logs | apenas mensagens de erro genéricas; sem conteúdo de utilizadores | `actions/shared.ts` |
| Notas e feedback | só visíveis ao aluno após `released_at`; listagens e vista do aluno nunca selecionam a nota antes; alunos não veem entregas de colegas nem contagens | `tests/lms.test.ts`, E2E |
| Avaliações | respostas certas nunca no payload do aluno antes da libertação; prazo/tentativas validados no servidor; submissão idempotente; perguntas imutáveis após haver tentativas | `tests/lms.test.ts`, E2E |
| Pauta/CSV | só gestão da disciplina; aluno só as suas notas; CSV neutraliza `=+-@` | testes + E2E (404 para aluno/outra escola) |
| Mensagens | só turma + docentes; outra turma/escola → 404; apagadas nunca devolvem o corpo; autor/docente apagam; reporte e limite anti-spam | `tests/collab.test.ts`, E2E |
| Ficheiros | autorização por disciplina em cada download; tipos permitidos, tamanho e assinatura validados; anexo + nosniff + CSP sandbox; chave de armazenamento nunca vem do utilizador | testes + E2E |
| Documentos/Aulas | edição só com permissão; conflitos não sobrescrevem; ligações só https | testes |
| Conta | tokens de recuperação/verificação só como hash, uso único, expiram; MFA TOTP cifrado + anti-replay; limitador em BD; resposta uniforme na recuperação | `tests/account.test.ts`, E2E |
| Eliminação de conta | exige palavra-passe (+MFA); apaga conteúdo pessoal; anonimiza; sessões revogadas; registos escolares mantidos anonimizados (a política de retenção é decisão da escola) | `tests/account.test.ts`, E2E |
| Grupos/banco/escala | grupos só definidos por docentes da disciplina; aluno só vê o seu grupo; nota de grupo replicada e retirada em conjunto; banco só para docentes; escala só `org_admin` | `tests/lms.test.ts` |
| Encarregados | só veem educandos explicitamente ligados pela gestão; sem acesso a disciplinas, mensagens ou notas por devolver | `tests/lms.test.ts`, E2E |
| Anexos de entregas | só o aluno (e docentes da disciplina) acedem; colegas e outras escolas → 404; bloqueados após devolução | `tests/lms.test.ts`, E2E |
| Anotações PDF | privadas por utilizador (query filtra por `user_id`); só em PDFs de disciplinas acessíveis; coordenadas validadas | `tests/collab.test.ts`, E2E |
| Retenção | `npm run maintenance` (executar periodicamente); não apaga registos escolares | `tests/maintenance.test.ts` |
| Acessibilidade | axe (WCAG 2.0/2.1/2.2 A/AA) sem violações sérias nas páginas testadas; foco visível; skip link; `prefers-reduced-motion`; sem dependência só de cor | `e2e/run.mjs` |

## Predefinições de privacidade
Por organização (`organizations.settings`): **gravações, tutor IA, comunidades externas e acesso de encarregados = `false`**. Não existe código de gravação/IA/comunidades ativo. Sem fornecedor, as UIs dizem “indisponível” (sem respostas simuladas).

## Inventário de dados (Fase 1)
| Dado | Finalidade | Titular do acesso | Retenção (proposta, a validar) |
|---|---|---|---|
| Conta (nome, email, hash, idioma, fuso) | autenticação/serviço | próprio; sistema | enquanto conta ativa; eliminação a pedido |
| Notas, versões, cartões, revisões, sessões de estudo, eventos pessoais | estudo pessoal | **apenas o próprio** | até o titular apagar/exportar; exportação JSON/CSV/ICS disponível |
| Membership, turmas, disciplinas, módulos, eventos de turma | gestão escolar | membros autorizados da organização | política da escola/contrato |
| Convites (email, papel) | onboarding | gestores da org | expiram em 7 d |
| Entregas, versões, notas, feedback, tentativas de teste, respostas | ensino/avaliação | aluno (próprio); professor/gestão da disciplina | política da escola/contrato (a definir; não apagar registos oficiais indevidamente) |
| Mensagens, ficheiros, documentos, aulas | colaboração escolar | membros da turma; docentes/gestão moderam | política da escola (a definir) |
| Notificações | avisos in-app | próprio utilizador | a definir (sugestão: 90 d) |
| Auditoria | segurança/accountability | gestores da org | a definir (ex.: 12 meses) |
| `email_outbox` (apenas dev) | simulação de envio | — | apagar em produção; mailer real por configurar |

## Lacunas e riscos conhecidos (a fechar antes do piloto)
1. Sem verificação de email, recuperação de palavra-passe, MFA, nem rate-limit por IP/rotas além do login.
2. Cifragem em repouso, backups/restauro, monitorização e alertas dependem da infraestrutura de produção (não configurada).
3. Eliminação/anonimização de contas e retenção automática por política ainda não implementadas (apenas exportação).
4. Fluxo de menores/encarregados de educação, consentimentos e idade: **não implementado**; requer decisão por jurisdição.
5. Sem CSP restritiva (Next injeta scripts inline); avaliar *nonces*.
6. PGlite é para desenvolvimento; produção exige PostgreSQL gerido, RLS como defesa adicional (opcional) e testes de carga.
7. Dependências externas (vídeo, IA, email, armazenamento) por escolher: custos, licenças, localização de dados e subprocessadores por documentar.
8. Modo avaliação **não** impede fraude (sem vigilância por webcam/biometria, por desenho); relógio do cliente é só informativo — o servidor decide o prazo.
9. Lembretes são gerados lazily; sem worker, um utilizador inativo não recebe lembrete até abrir a app. Sem email/push.
11. Sem antivírus/quarentena de ficheiros e sem S3 com URLs assinadas: o disco local não serve para produção multi-instância. Mensagens não são cifradas de ponta a ponta e são legíveis por moderação da escola (declarar na política).
10. Auditoria não cobre ainda leitura de dados sensíveis (apenas alterações administrativas).
