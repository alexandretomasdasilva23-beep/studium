# Roadmap

Legenda: ✅ MVP funcional (UI+regras+persistência+autorização+testes) · 🟡 parcial · ⬜ por fazer · ⛔ bloqueado por decisão externa.

## Fase 0 — Fundamentos ✅
Inspeção (repositório vazio), arquitetura, mapa de rotas, design system (tokens, tema claro/escuro, responsivo), modelo de segurança, ambiente local, plano de testes.

## Fase 1 — Núcleo integrado ✅ (esta entrega)
- ✅ Auth real (registo, login, sessões revogáveis, anti brute force, mudança de palavra-passe)
- ✅ Espaço pessoal + organizações isoladas, papéis, convites, auditoria
- ✅ Painel, disciplinas, módulos/lições (rascunho/publicação/disponibilização), agenda/horário com recorrência semanal e fusos, notas persistentes com versões, flashcards + SRS + CSV, foco, pesquisa
- ✅ Testes: 42 de serviços/segurança + 49 E2E (fluxos pessoal e institucional, isolamento, axe, responsivo)
- 🟡 **Lacunas conhecidas da Fase 1**: verificação de email e recuperação de palavra-passe (não há fornecedor de email; mailer de dev grava em `email_outbox`), MFA para administradores, notificações, upload de ficheiros, horário escolar com exceções de sala/feriados (só exceção por ocorrência), anos letivos/períodos como entidades, importação de matrículas, rate limiting genérico por IP, i18n além de pt-PT/en.

## Fase 2 — LMS escolar ✅ (MVP funcional) 
- ✅ **Trabalhos** individuais: instruções, abertura/prazo, política de atraso, pontuação, peso, rubrica; publicar cria *um* evento de calendário ligado (despublicar remove-o, sem duplicados).
- ✅ **Entregas** (texto/ligação) com histórico de versões, reentrega até à devolução, deteção de duplicados, estados (por entregar, em atraso, entregue, com atraso, devolvido).
- ✅ **Correção**: nota livre ou por critérios de rubrica, feedback, **devolução explícita** — o aluno nunca recebe nota/feedback antes (verificado no servidor e E2E); reabrir retira a devolução.
- ✅ **Testes/quizzes**: escolha múltipla, V/F e resposta aberta; janela, duração, tentativas, ordem aleatória estável, tempo extra individual, autosave, prazo aplicado no servidor (+30 s de tolerância de rede), submissão idempotente, correção automática das objetivas e **manual das abertas**, libertação controlada; respostas certas nunca vão ao aluno antes da libertação.
- ✅ **Pauta**: itens publicados com pesos, só notas devolvidas, melhor tentativa de teste, média ponderada (escala 0–20), vista do aluno só com as suas notas, exportação CSV (anti-injeção de fórmulas).
- ✅ **Notificações** in-app (novo trabalho/teste, nova entrega, resultado) e **lembretes programados** (prazos/testes a fechar em 48 h; idempotentes, gerados ao abrir a app — um worker/cron pode chamar o mesmo serviço).
- ✅ **Importação controlada** de convites por CSV (máx. 200 linhas, erros por linha, tokens mostrados uma vez); exportação CSV de pauta, baralhos, agenda ICS e dados pessoais.
- ✅ **Fecho parcial das lacunas da Fase 2**: trabalhos de grupo (entrega e nota partilhadas por todos os membros; grupos fixos após a primeira entrega), banco de perguntas por disciplina (etiquetas, cópias independentes nos testes) e escala de notas por escola (0–5/10/20/100).
- 🟡 **Lacunas da Fase 2**: quadros de projeto; anexos em entregas; anotações sobre entregas; períodos/trimestres configuráveis; pauta por períodos/exportação oficial; notificações por email/push, preferências e horas de silêncio; relatórios de plágio/IA (deliberadamente fora de âmbito); histórico de correções além da auditoria.

## Fecho de lacunas (segurança de conta) ✅
- ✅ **Recuperação de palavra-passe** e **verificação de email**: tokens aleatórios guardados com hash, uso único, expiração (30 min / 48 h), pedido novo invalida o anterior, resposta uniforme (não revela se o email existe), ligação baseada em `APP_URL` (nunca no cabeçalho Host), confirmação por botão (pré-visualizações não consomem o token); repor palavra-passe termina todas as sessões.
- ✅ **MFA TOTP** (RFC 6238): segredo cifrado (AES-256-GCM, `APP_SECRET`), anti-replay, 8 códigos de recuperação de uso único mostrados uma só vez, desafio de login de 5 min/5 tentativas, desativar exige palavra-passe + 2.º fator.
- ✅ **Limitador genérico** em BD (registo, pedidos de recuperação, MFA, uploads) além do bloqueio de login.
- ⛔ **Email real**: não há fornecedor. Sem `MAIL_TRANSPORT`, a recuperação/verificação aparecem como indisponíveis (nada é simulado). O modo `log` escreve na outbox e na consola e só serve para desenvolvimento (em produção exige `ALLOW_MAIL_LOG=true`). **Decisão tua: fornecedor SMTP/API de email.**
- ✅ **Sessões ativas** (listar/terminar só as próprias) e **eliminação de conta** (palavra-passe + MFA; apaga conteúdo pessoal e anonimiza; bloqueada se for o único administrador de uma escola; registos escolares ficam anonimizados na instituição).
- ✅ **Planeador de exame** (Fase 4, parcial): distribui as horas pelos dias até ao exame, véspera leve, aviso se for irrealista.
- ✅ **QR code para MFA**, **vista de encarregados de educação** (ligações criadas pela gestão; só notas devolvidas, prazos e estado de entrega; sem mensagens, notas pessoais nem conteúdo), **anexos em entregas** (máx. 5 × 10 MB, mesmas validações dos ficheiros; colegas não veem os anexos uns dos outros) e **PWA instalável** (manifest; sem service worker, logo sem modo offline).
- ⬜ Ainda por fazer: WebAuthn/passkeys, política de retenção automática, notificações por email, chat em tempo real, edição colaborativa em tempo real, quadro, vídeo próprio.

## Fase 3 — Colaboração 🟡 (MVP por disciplina)
- ✅ **Mensagens e avisos** por disciplina (só turma + docentes), apagar/moderar (apagamento lógico + auditoria), reportar, limitar a docentes, limite anti-spam (20/min), avisos notificam a turma. Atualização por *polling* (15 s), **não** é tempo real.
- ✅ **Ficheiros** por disciplina: lista de permissão de tipos, máx. 10 MB, verificação de assinatura (magic bytes), SHA-256, nomes saneados, descarregamento só autorizado, sempre como anexo com `nosniff` e CSP `sandbox`. Armazenamento em disco local atrás de uma interface (trocar por S3 compatível em produção).
- ✅ **Documentos partilhados** em Markdown, com permissão de edição por alunos e concorrência por revisões (conflito detetado, nada é sobrescrito).
- ✅ **Aulas em direto — agendamento**: cria evento no calendário e notifica; ligação https externa opcional. Sem gravação.
- ⛔/⬜ **Vídeo próprio (SFU/LiveKit)**: depende de decisão tua (fornecedor, custo, alojamento). Declarado como indisponível na interface.
- ⬜ **Chat em tempo real (WebSocket)**, mensagens diretas, menções, reações, presença; **edição colaborativa em tempo real** (Tiptap + Yjs); **quadro**; anexos em mensagens e entregas; antivírus/quarentena; URLs assinadas e S3; retenção/purga de ficheiros.

## Fase 4 — Estúdio avançado 🟡
- ✅ **Anotação de PDF** (pdf.js no cliente): destaques retangulares por página, 4 cores, **privados** por utilizador, coordenadas normalizadas, limite de 500 por ficheiro. Limitação: sem seleção/pesquisa de texto nem notas de margem ainda.
- ✅ **Apresentações a partir de notas** (Markdown, diapositivos separados por `---`; teclado e ecrã inteiro). Limitação declarada: **não** importa/exporta PPTX.
- ✅ **Planeador de exame**, **PWA instalável** (sem modo offline).
- ✅ **Períodos de avaliação** por escola (pauta e CSV filtráveis) e **rotina de retenção** (`npm run maintenance`: sessões, tokens, limites, notificações lidas >180 d, mensagens apagadas >30 d anonimizadas, ficheiros eliminados >30 d removidos do disco). Não apaga registos escolares.
- ⬜ Importação/exportação PPTX, seleção de texto em PDF, mapa de conhecimento, pesquisa dedicada avançada, service worker/offline.

## Fase 5 — IA e tradução ⬜
Adaptadores agnósticos, tutor contextual com citações, sugestões aprovadas pelo utilizador, ferramentas docentes, tradução de mensagens (original sempre visível), quotas/custos, RAG com ACL. ⛔ fornecedor, custos e avaliação de privacidade.

## Fase 6 — Preparação comercial ⬜
Site público final, planos/entitlements, WCAG 2.2 AA auditada, testes de carga, backups/restauro testados, documentação de privacidade/segurança, piloto. Pagamentos e SSO ⛔ aprovação.

## Fase 7 — Comunidades externas ⬜ (⛔ só após validação jurídica e de proteção de menores)

## Decisões que dependem do proprietário
1. Nome/marca definitivos e domínio. 2. Fornecedor de email transacional. 3. Fornecedor de vídeo (LiveKit cloud vs auto-alojado) e orçamento. 4. Fornecedor de IA, quotas e custos. 5. Alojamento/região dos dados (RGPD). 6. Modelo de preços e faturação. 7. Jurisdições-alvo (idade/consentimento). 8. Se pretende SSO (OIDC/SAML) logo no primeiro piloto.
