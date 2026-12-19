-- 014 — Quadros / Estúdio Visual
-- Um objeto = uma linha versionada (fusão por objeto). `rev` = revisão do quadro em que o objeto mudou pela última vez.
create table if not exists boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  org_id uuid references organizations(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  kind text not null default 'personal' check (kind in ('personal','subject','group','class')),
  name text not null check (char_length(name) between 1 and 120),
  settings jsonb not null default '{}'::jsonb,
  revision bigint not null default 0,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists boards_owner_idx on boards(owner_id) where deleted_at is null;
create index if not exists boards_subject_idx on boards(subject_id) where deleted_at is null;

create table if not exists board_objects (
  board_id uuid not null references boards(id) on delete cascade,
  id text not null,
  type text not null,
  data jsonb not null,
  rev bigint not null,
  deleted boolean not null default false,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (board_id, id)
);
create index if not exists board_objects_rev_idx on board_objects(board_id, rev);

create table if not exists board_members (
  board_id uuid not null references boards(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('manager','editor','commenter','viewer')),
  invited_by uuid references users(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
create index if not exists board_members_user_idx on board_members(user_id);

create table if not exists board_favorites (
  user_id uuid not null references users(id) on delete cascade,
  board_id uuid not null references boards(id) on delete cascade,
  primary key (user_id, board_id)
);
create table if not exists board_views (
  user_id uuid not null references users(id) on delete cascade,
  board_id uuid not null references boards(id) on delete cascade,
  view jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, board_id)
);
create table if not exists board_comments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  author_id uuid not null references users(id) on delete cascade,
  object_id text,
  x double precision not null default 0,
  y double precision not null default 0,
  parent_id uuid references board_comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists board_comments_board_idx on board_comments(board_id, created_at);
create table if not exists board_versions (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  revision bigint not null,
  label text not null default '',
  snapshot jsonb not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists board_versions_board_idx on board_versions(board_id, created_at desc);
