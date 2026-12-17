-- 002 — Aprendizagem: disciplinas (pessoais e de turma), módulos, lições, estúdio, estudo, agenda.

create table subjects (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('personal','org')),
  user_id uuid references users(id) on delete cascade,
  org_id uuid references organizations(id) on delete cascade,
  class_group_id uuid,
  teacher_id uuid references users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  color text not null default 'teal' check (color in ('teal','blue','violet','rose','amber','green','slate')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (scope = 'personal' and user_id is not null and org_id is null and class_group_id is null) or
    (scope = 'org' and user_id is null and org_id is not null and class_group_id is not null)
  ),
  foreign key (class_group_id, org_id) references class_groups(id, org_id) on delete cascade
);
create index subjects_user_idx on subjects(user_id) where scope = 'personal';
create index subjects_group_idx on subjects(class_group_id) where scope = 'org';

create table modules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  position int not null default 0,
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now()
);
create index modules_subject_idx on modules(subject_id, position);

create table lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references modules(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  kind text not null default 'text' check (kind in ('text','link')),
  body text not null default '',
  url text,
  position int not null default 0,
  status text not null default 'draft' check (status in ('draft','published')),
  available_from timestamptz,
  created_at timestamptz not null default now()
);
create index lessons_module_idx on lessons(module_id, position);

-- Notas pessoais: sempre privadas ao dono. Professores/administradores NÃO as leem.
create table documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  title text not null default '' check (char_length(title) <= 200),
  content text not null default '' check (char_length(content) <= 500000),
  tags text[] not null default '{}',
  favorite boolean not null default false,
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index documents_user_idx on documents(user_id, updated_at desc);
create index documents_fts_idx on documents using gin (to_tsvector('simple', title || ' ' || content));

create table document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  title text not null,
  content text not null,
  created_at timestamptz not null default now()
);
create index document_versions_idx on document_versions(document_id, created_at desc);

create table decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index decks_user_idx on decks(user_id);

create table cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references decks(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null default 'basic' check (kind in ('basic','cloze')),
  front text not null check (char_length(front) between 1 and 4000),
  back text not null default '' check (char_length(back) <= 4000),
  source_document_id uuid references documents(id) on delete set null,
  created_at timestamptz not null default now()
);
create index cards_deck_idx on cards(deck_id);

create table card_state (
  card_id uuid primary key references cards(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  due_at timestamptz not null default now(),
  interval_days double precision not null default 0,
  ease double precision not null default 2.5,
  reps int not null default 0,
  lapses int not null default 0,
  last_reviewed_at timestamptz
);
create index card_state_due_idx on card_state(user_id, due_at);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references cards(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 4),
  reviewed_at timestamptz not null default now(),
  interval_before double precision not null,
  interval_after double precision not null
);
create index reviews_user_idx on reviews(user_id, reviewed_at desc);

create table events (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('personal','org')),
  user_id uuid references users(id) on delete cascade,
  org_id uuid references organizations(id) on delete cascade,
  class_group_id uuid,
  subject_id uuid references subjects(id) on delete set null,
  kind text not null check (kind in ('class','exam','assignment','study','meeting','school','personal')),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null default 'Europe/Lisbon',
  recur_weekly boolean not null default false,
  recur_until date,
  exceptions date[] not null default '{}',
  created_by uuid not null references users(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  check (
    (scope = 'personal' and user_id is not null and org_id is null and class_group_id is null) or
    (scope = 'org' and user_id is null and org_id is not null)
  ),
  foreign key (class_group_id, org_id) references class_groups(id, org_id) on delete cascade
);
create index events_user_idx on events(user_id, starts_at) where scope = 'personal';
create index events_org_idx on events(org_id, class_group_id, starts_at) where scope = 'org';

create table study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  goal text not null default '' check (char_length(goal) <= 300),
  started_at timestamptz not null default now(),
  planned_minutes int not null check (planned_minutes between 1 and 480),
  actual_minutes int check (actual_minutes between 0 and 600),
  completed_at timestamptz
);
create index study_sessions_user_idx on study_sessions(user_id, started_at desc);
