# Studium — plataforma educativa digital (nome provisório)

Ensinar, aprender e estudar no mesmo lugar: espaço **pessoal** privado + **organizações escolares** isoladas, com disciplinas, trabalhos/testes/pauta, agenda, estúdio de notas, flashcards com revisão espaçada e foco.
Especificação mestra: [`docs/PROMPT_MASTER.md`](docs/PROMPT_MASTER.md) · Estado: **Fase 3 (parcial) — colaboração por disciplina sobre o LMS escolar** (ver [`docs/ROADMAP.md`](docs/ROADMAP.md)). Ainda **não** é um piloto nem está pronto para estudantes reais ([`docs/SECURITY_PRIVACY.md`](docs/SECURITY_PRIVACY.md)).

## Executar localmente (sem Docker nem credenciais)
```bash
cp .env.example .env     # opcional
npm run setup            # instala, migra e semeia dados FICTÍCIOS
npm run dev              # http://localhost:3000
```
Contas de desenvolvimento (palavra-passe `demo-password-123`, apenas dev):
`admin@demo.test` · `prof@demo.test` · `aluno1@demo.test` (10.º A) · `aluno2@demo.test` (10.º B) · `indep@demo.test` (sem escola) · outra escola: `admin2@demo.test`, `aluno3@demo.test`, e o encarregado `encarregado@demo.test` (educando: aluno1).

PostgreSQL real: `docker compose up -d` e `DATABASE_URL=postgres://studium:studium@localhost:5432/studium npm run db:migrate`.
⚠️ PGlite só admite **um processo** por diretório: pare o servidor antes de `db:seed`/`db:reset`.

## Testes
```bash
npm run typecheck && npm test                      # 91 testes de serviços/segurança/LMS (BD em memória)
npm run build && ALLOW_EMBEDDED_DB=true ALLOW_LOCAL_FILES=true npx next start -p 3100 &          # depois:
BASE_URL=http://localhost:3100 npm run e2e         # 102 verificações Playwright + axe + responsivo
BASE_URL=http://localhost:3100 node e2e/boards.mjs   # 30 passos do módulo Quadros (editor, partilha, permissões, exportação)
BASE_URL=http://localhost:3100 node e2e/content.mjs  # 12 verificações dos conteúdos da sala (V5): árvore, agendamento, progresso, modelos, mobile
```
Capturas em `e2e/out/`.
