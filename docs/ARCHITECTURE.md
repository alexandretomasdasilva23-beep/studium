# Arquitetura

## Stack (Fase 1)
- **Next.js 16 (App Router) + React 19 + TypeScript strict**, CSS próprio com *design tokens* (sem Tailwind; componentes acessíveis próprios).
- **Monólito modular**: `src/server/services/{auth,orgs,learning,study,calendar,dashboard}` com regras de negócio **independentes da UI**; `src/server/authz.ts` centraliza autorização; `src/server/actions/*` (Server Actions) são finas.
- **PostgreSQL** com migrações SQL versionadas (`src/server/db/migrations`). Sem `DATABASE_URL`, usa **PGlite** (PostgreSQL real em WASM, em `.data/pglite`) → zero credenciais para desenvolver/testar. Com `DATABASE_URL`, usa `pg` (docker-compose incluído). Mesmo SQL em ambos.
- **Sem ORM** nesta fase (SQL explícito, parametrizado): decisão para manter a autorização e os índices visíveis; reavaliar (Drizzle/Kysely) quando o esquema crescer.
- **Auth própria mínima sobre primitivas padrão**: `scrypt` (Node), tokens aleatórios de 256 bits guardados só como SHA-256, cookie `httpOnly`+`SameSite=Lax`(+`__Host-`/Secure em produção). Sem criptografia inventada. Migração para biblioteca estabelecida/OIDC prevista na fase institucional.
- **i18n** desde o início: `pt-PT` e `en`, frases completas por chave (sem concatenação), `lang`/`dir` no `<html>`, formatação com `Intl`.

## Mapa de módulos
```
src/app/…            rotas (server components) — públicas, /app (pessoal), /o/[slug] (organização)
src/components/…     Shell, AgendaView, NoteEditor, Review, FocusTimer, …
src/server/services  domínio (auth, orgs, learning, study, calendar, dashboard)
src/server/authz.ts  Actor, memberships, acesso a disciplinas, auditoria
src/lib/…            funções puras testadas: srs, recurrence, tz, markdown, slug, format
```

## Modelo de segurança (resumo; detalhe em SECURITY_PRIVACY.md)
1. **Isolamento por tenant**: todas as tabelas institucionais têm `org_id`; **chaves estrangeiras compostas** (`(class_group_id, org_id)`, `(org_id, user_id)`) impedem ligações entre escolas ao nível da BD.
2. **Autorização server-side** em cada serviço (`requireMember/requireOrgRole/requireSubject`). Sem membership → **NotFound** (não revela existência). Papel insuficiente dentro da própria escola → `Forbidden` (mostrado como 404 nas páginas).
3. **Privacidade pessoal**: `documents`, `decks`, `cards`, `card_state`, `reviews`, `study_sessions` e eventos pessoais filtram sempre por `user_id = actor`. Não existe caminho de leitura para professores/admins/plataforma.
4. **Rascunhos** nunca saem do servidor para estudantes (filtro na query, não na UI).
5. **Escalada de privilégios**: só `org_admin` atribui/retira `org_admin`; último admin protegido; convites não alteram papel de membros existentes.
6. **Markdown** é escapado antes de formatar (renderer próprio de conjunto fechado de etiquetas; links só http/https/mailto) — testado contra XSS.

## Decisões (registo)
| # | Decisão | Alternativas / motivo |
|---|---|---|
| D1 | PGlite em dev, PostgreSQL em produção | SQLite divergiria do alvo; Docker indisponível em todos os ambientes |
| D2 | SQL explícito sem ORM | Transparência de autorização/índices; revisitar |
| D3 | Editor Markdown com pré-visualização na Fase 1 | Tiptap/ProseMirror + Yjs previstos na Fase 3/4 (colaboração real exige CRDT); não prometemos edição colaborativa nem DOCX |
| D4 | Revisão espaçada: variante SM-2 própria (abaixo) | FSRS é alternativa futura; requer dados de revisão (já guardamos `reviews`) |
| D5 | Vídeo: **LiveKit (SFU)** recomendado para a Fase 3, **não integrado** | Exige decisão de custo/alojamento do proprietário; sem simulação |
| D6 | IA: interface agnóstica por fazer; **sem fornecedor = indisponível** | Fase 5 |
| D7 | Eventos recorrentes só semanais (hora de parede no fuso do evento) | Suficiente para horários escolares; RRULE completa mais tarde |

## Algoritmo de revisão espaçada (`src/lib/srs.ts`)
Classificações 1–4. Facilidade inicial 2,5 (mín. 1,3).
- **Falhei (1)**: lapso+1, reps=0, facilidade−0,2, repete em 10 min.
- **Difícil (2)**: facilidade−0,15; intervalo = 1 d (novo) ou ×1,2.
- **Bom (3)**: 1 d → 3 d → intervalo×facilidade.
- **Fácil (4)**: facilidade+0,15; 3 d (novo) ou intervalo×facilidade×1,3.
É um **agendador**, não uma medida de memorização; a UI avisa. Cada revisão fica em `reviews` para métricas reais (taxa de acerto, cartões com mais lapsos).

## Concorrência e consistência
- Notas: **revisão otimista** (`revision`); gravação com revisão obsoleta devolve conflito (UI bloqueia edição e pede recarregar) — nunca sobrescreve silenciosamente. Histórico de versões (≥5 min entre snapshots, máx. 30).
- Convites: aceitação atómica (`UPDATE … WHERE accepted_at IS NULL … RETURNING`) → só uma de várias tentativas simultâneas tem sucesso (testado).
- Revisões: `SELECT … FOR UPDATE` no estado do cartão.

## Operação local
`npm run setup` (instala, migra, semeia) → `npm run dev`. `npm test` (testes de serviços/segurança, BD em memória). `npm run build && npm start` + `npm run e2e` (Playwright + axe).
Atenção: **PGlite aceita um único processo por diretório de dados**; não correr seed/migrate enquanto o servidor está ativo (usar `DATABASE_URL` + Postgres real para multi-processo).
