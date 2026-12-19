-- 015 — V5 Fase 1: árvore de conteúdos (unidades › temas › lições), recursos tipados,
-- publicação agendada, arquivo, progresso por ação explícita e modelos reutilizáveis.
-- Compatível: só adiciona colunas/tabelas; as lições antigas continuam válidas.
alter table modules add column if not exists parent_id uuid references modules(id) on delete cascade;
alter table modules add column if not exists kind text not null default 'unit';
alter table modules add column if not exists description text not null default '';
alter table modules add column if not exists objectives text not null default '';
alter table modules add column if not exists est_minutes int;
alter table modules add column if not exists publish_at timestamptz;
alter table modules add column if not exists archived_at timestamptz;
alter table modules drop constraint if exists modules_status_check;
alter table modules add constraint modules_status_check check (status in ('draft','published','scheduled'));
alter table modules add constraint modules_kind_check check (kind in ('unit','chapter','topic','week'));
alter table modules add constraint modules_est_check check (est_minutes is null or est_minutes between 1 and 6000);
create index if not exists modules_parent_idx on modules(parent_id);

alter table lessons add column if not exists ref_id uuid;
alter table lessons add column if not exists est_minutes int;
alter table lessons add column if not exists required boolean not null default true;
alter table lessons add column if not exists completion text not null default 'manual';
alter table lessons add column if not exists publish_at timestamptz;
alter table lessons add column if not exists archived_at timestamptz;
alter table lessons drop constraint if exists lessons_kind_check;
alter table lessons add constraint lessons_kind_check check (kind in ('text','link','file','board','assignment','quiz'));
alter table lessons drop constraint if exists lessons_status_check;
alter table lessons add constraint lessons_status_check check (status in ('draft','published','scheduled'));
alter table lessons add constraint lessons_completion_check check (completion in ('manual','none'));
alter table lessons add constraint lessons_est_check check (est_minutes is null or est_minutes between 1 and 6000);

-- O aluno marca explicitamente o que concluiu (nunca inferido por cliques ou tempo de ecrã).
create table if not exists lesson_progress (
  lesson_id uuid not null references lessons(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (lesson_id, user_id)
);
create index if not exists lesson_progress_user_idx on lesson_progress(user_id);

-- Modelos de módulo: só estrutura e texto. Nunca respostas, notas, comentários nem alunos.
create table if not exists content_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  org_id uuid references organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  tree jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists content_templates_owner_idx on content_templates(owner_id);
