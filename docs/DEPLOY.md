# Alojar o Studium como um site normal

Estado: o código está preparado (PostgreSQL externo + armazenamento S3 + imagem Docker). **O alojamento em si não foi feito** — exige contas e credenciais do operador. Testado: migrações, seeds e os 80 testes E2E contra PostgreSQL 16 real; armazenamento S3 testado com servidor falso. **Não testado**: um fornecedor de nuvem real, domínio/HTTPS, carga.

## Arquitetura
Servidor Node persistente (Next.js) + PostgreSQL + armazenamento de objetos privado. **Não serve na Netlify** (funções sem estado nem disco). Serve em Render, Railway, Fly.io, um VPS com Docker, etc.

## Passos (exemplo com serviços gratuitos/baratos)
1. **Base de dados**: criar um PostgreSQL (Neon, Supabase, Render, Railway…). Copiar a `DATABASE_URL` (com `sslmode=require`).
2. **Ficheiros**: criar um bucket **privado** (Cloudflare R2, AWS S3, Backblaze B2…) e uma chave de acesso só para esse bucket.
3. **Alojar a aplicação** a partir do `Dockerfile` (ou `npm run build` + `npm run start`) com estas variáveis:
   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | da base de dados |
   | `APP_SECRET` | ≥32 caracteres aleatórios (`openssl rand -hex 32`) |
   | `APP_URL` | `https://o-teu-dominio` (usado em ligações de email) |
   | `COOKIE_SECURE` | `true` |
   | `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | do bucket |
   As migrações correm sozinhas no primeiro arranque. Verificação de saúde: `/api/health`.
4. **Primeiro administrador**: **não** correr `db:seed` em produção (contas de demonstração com palavra-passe pública; o script recusa). Abre o site, regista-te e cria a escola; ficas administrador dela.
5. **Domínio + HTTPS**: ligar o domínio na plataforma (HTTPS é automático na maioria).

## Antes de abrir ao público
- Documentos legais são **rascunhos**; é preciso revisão jurídica (RGPD, menores) e de segurança independente.
- Sem email real configurado, a recuperação de palavra-passe e a verificação de email ficam indisponíveis.
- Fazer cópias de segurança da base de dados e do bucket.
- Registo aberto a qualquer pessoa: decidir se queres fechá-lo antes de divulgar o link.
- Não usar dados reais de alunos antes de tudo isto.

## Segurança já imposta pelo código
Em produção a aplicação **recusa arrancar** sem `DATABASE_URL` (salvo `ALLOW_EMBEDDED_DB=true`, só para demonstração de instância única) e recusa guardar ficheiros em disco sem `S3_BUCKET` (salvo `ALLOW_LOCAL_FILES=true`).

## Render (passo a passo)
1. Pôr o código num repositório GitHub teu (o `render.yaml` está na raiz).
2. Criar o bucket privado (ex.: Cloudflare R2) e uma chave só para ele.
3. Na Render: **New → Blueprint** → escolher o repositório. A Render cria o serviço web e a base de dados `studium-db` e liga a `DATABASE_URL` sozinha; o `APP_SECRET` é gerado automaticamente.
4. Preencher quando pedido: `APP_URL`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
5. Depois do primeiro deploy, abrir o endereço `….onrender.com`, registar-te e criar a escola.
6. O `render.yaml` usa planos gratuitos (sem cartão): o serviço adormece quando inativo (o primeiro pedido demora) e a base de dados gratuita é temporária — confirmar o prazo na Render. Para um site a sério, mudar `plan` para um plano pago.
