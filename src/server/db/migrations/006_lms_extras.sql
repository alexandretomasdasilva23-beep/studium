-- 006 — Escala de notas por organização, trabalhos de grupo, banco de perguntas
alter table organizations add column grade_scale int not null default 20 check (grade_scale in (5,10,20,100));
alter table assignments add column group_mode boolean not null default false;

create table assignment_groups (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80)
);
create table assignment_group_members (
  group_id uuid not null references assignment_groups(id) on delete cascade,
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  primary key (group_id, student_id),
  unique (assignment_id, student_id)
);

create table question_bank (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('mcq','tf','open')),
  prompt text not null check (char_length(prompt) between 1 and 4000),
  options jsonb not null default '[]',
  correct jsonb,
  points numeric(6,2) not null default 1 check (points >= 0 and points <= 100),
  tag text not null default '' check (char_length(tag) <= 40),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index question_bank_idx on question_bank(subject_id, tag);
