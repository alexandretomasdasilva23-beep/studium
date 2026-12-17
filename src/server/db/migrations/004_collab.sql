-- 004 — Colaboração por disciplina: mensagens/avisos, ficheiros, documentos partilhados, aulas em direto (agendamento)
alter table events drop constraint if exists events_kind_check;
alter table events add constraint events_kind_check check (kind in ('class','exam','assignment','study','meeting','school','personal','lesson'));
alter table subjects add column chat_locked boolean not null default false;

create table messages (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  author_id uuid references users(id) on delete set null,
  kind text not null default 'message' check (kind in ('message','announcement')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references users(id) on delete set null
);
create index messages_subject_idx on messages(subject_id, created_at desc);

create table message_reports (
  message_id uuid not null references messages(id) on delete cascade,
  reporter_id uuid not null references users(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (message_id, reporter_id)
);

create table files (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  uploader_id uuid references users(id) on delete set null,
  name text not null,
  mime text not null,
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null,
  storage_key text not null unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index files_subject_idx on files(subject_id, created_at desc);

create table shared_docs (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 200000),
  revision integer not null default 1,
  student_edit boolean not null default false,
  created_by uuid references users(id) on delete set null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index shared_docs_subject_idx on shared_docs(subject_id) where deleted_at is null;

create table live_lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  join_url text,
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_by uuid references users(id) on delete set null
);
create index live_lessons_subject_idx on live_lessons(subject_id, starts_at);
alter table events add column lesson_id uuid references live_lessons(id) on delete cascade;
