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

## Fase 2 — LMS escolar ⬜
Trabalhos (individual/grupo, rubricas, prazos, atrasos, reentregas), submissões e versões, testes/quizzes com banco de perguntas e autosave, correção e feedback, pauta com escalas/pesos e CSV, notificações programadas, importação/exportação controladas. Testes de autorização e regras de datas.

## Fase 3 — Colaboração ⬜
Chat e canais institucionais (WebSocket, histórico, ACL por canal), documentos colaborativos (Tiptap + Yjs), ficheiros (S3 compatível, URLs assinadas, validação/quarentena), quadro, aulas em direto via SFU (LiveKit — ⛔ decisão de custo/alojamento), presença transparente, gravação desativada por defeito.

## Fase 4 — Estúdio avançado ⬜
Anotação de PDF, apresentações (PDF/PPTX com limitações declaradas), métodos de estudo avançados (planeador de exame, mapa de conhecimento), pesquisa dedicada, melhorias móveis/PWA.

## Fase 5 — IA e tradução ⬜
Adaptadores agnósticos, tutor contextual com citações, sugestões aprovadas pelo utilizador, ferramentas docentes, tradução de mensagens (original sempre visível), quotas/custos, RAG com ACL. ⛔ fornecedor, custos e avaliação de privacidade.

## Fase 6 — Preparação comercial ⬜
Site público final, planos/entitlements, WCAG 2.2 AA auditada, testes de carga, backups/restauro testados, documentação de privacidade/segurança, piloto. Pagamentos e SSO ⛔ aprovação.

## Fase 7 — Comunidades externas ⬜ (⛔ só após validação jurídica e de proteção de menores)

## Decisões que dependem do proprietário
1. Nome/marca definitivos e domínio. 2. Fornecedor de email transacional. 3. Fornecedor de vídeo (LiveKit cloud vs auto-alojado) e orçamento. 4. Fornecedor de IA, quotas e custos. 5. Alojamento/região dos dados (RGPD). 6. Modelo de preços e faturação. 7. Jurisdições-alvo (idade/consentimento). 8. Se pretende SSO (OIDC/SAML) logo no primeiro piloto.
