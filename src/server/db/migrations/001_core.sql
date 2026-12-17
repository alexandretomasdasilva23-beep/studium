-- 001 — Núcleo: identidade, organizações (multi-tenant), memberships, convites, auditoria.
-- Princípio: todo o dado institucional leva org_id; chaves compostas impedem referências cruzadas entre tenants.

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null check (char_length(name) between 1 and 120),
  password_hash text not null,
  locale text not null default 'pt-PT' check (locale in ('pt-PT','en')),
  theme text not null default 'system' check (theme in ('system','light','dark')),
  timezone text not null default 'Europe/Lisbon',
  is_platform_admin boolean not null default false,
  email_verified_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index users_email_uq on users (lower(email));

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions(user_id);

create table login_attempts (
  key text primary key,
  failures int not null default 0,
  first_at timestamptz not null default now(),
  locked_until timestamptz
);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  status text not null default 'active' check (status in ('active','suspended','trial')),
  -- Funcionalidades de maior risco desativadas por defeito (ver docs/SECURITY_PRIVACY.md)
  settings jsonb not null default '{"external_communities":false,"recordings":false,"ai_tutor":false,"guardian_access":false}',
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('student','teacher','coordinator','org_admin','guardian','moderator')),
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index memberships_user_idx on memberships(user_id);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  email text not null,
  role text not null check (role in ('student','teacher','coordinator','org_admin','guardian','moderator')),
  class_group_id uuid,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references users(id),
  revoked_at timestamptz,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);
create index invitations_org_idx on invitations(org_id);

create table class_groups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  school_year text not null default '',
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, name, school_year)
);
alter table invitations add constraint invitations_group_fk
  foreign key (class_group_id, org_id) references class_groups(id, org_id) on delete set null (class_group_id);

create table class_group_members (
  class_group_id uuid not null,
  org_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('student','teacher')),
  created_at timestamptz not null default now(),
  primary key (class_group_id, user_id),
  foreign key (class_group_id, org_id) references class_groups(id, org_id) on delete cascade,
  foreign key (org_id, user_id) references memberships(org_id, user_id) on delete cascade
);
create index cgm_user_idx on class_group_members(user_id);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references organizations(id) on delete set null,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_org_idx on audit_events(org_id, created_at desc);

-- Mailer de desenvolvimento: nenhum email real é enviado sem fornecedor configurado.
create table email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);
