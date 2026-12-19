-- 012 — V4: catálogo global de disciplinas, oferta da escola, ligação das salas e códigos de adesão
create table subject_definitions (
  id text primary key,
  area text not null,
  name_pt text not null,
  name_en text not null,
  aliases text not null default '',
  levels text[] not null default '{}',
  color text not null default 'teal',
  position integer not null default 0,
  status text not null default 'active' check (status in ('active','deprecated')),
  catalog_version integer not null default 1
);
create table catalog_meta (key text primary key, value text not null);

-- Disciplina que a escola efetivamente leciona (pode referenciar o catálogo ou ser local).
create table school_subjects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  definition_id text references subject_definitions(id),
  name text not null check (char_length(name) between 1 and 120),
  code text not null default '' check (char_length(code) <= 20),
  level text not null default '',
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create unique index school_subjects_def_idx on school_subjects(org_id, definition_id) where definition_id is not null;

-- Referências das salas/disciplinas existentes ao catálogo e à oferta (nulas nos dados antigos).
alter table subjects add column definition_id text references subject_definitions(id);
alter table subjects add column school_subject_id uuid references school_subjects(id) on delete set null;
create index subjects_definition_idx on subjects(definition_id) where definition_id is not null;
create unique index subjects_room_unique on subjects(class_group_id, school_subject_id) where school_subject_id is not null and archived_at is null;

-- Códigos de adesão: só o hash fica guardado; o código em claro é mostrado uma única vez.
create table join_codes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  class_group_id uuid not null,
  code_hash text not null unique,
  hint text not null,
  expires_at timestamptz not null,
  max_uses integer not null default 100 check (max_uses between 1 and 1000),
  uses integer not null default 0,
  revoked_at timestamptz,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  foreign key (class_group_id, org_id) references class_groups(id, org_id) on delete cascade
);
create index join_codes_class_idx on join_codes(class_group_id);
