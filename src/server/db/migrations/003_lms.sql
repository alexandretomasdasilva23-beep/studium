-- 003 — LMS escolar: trabalhos, submissões, avaliações (quizzes), notificações.
-- Notas e feedback só são visíveis ao aluno depois de `released_at` (devolução explícita pelo professor).

create table assignments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  instructions text not null default '' check (char_length(instructions) <= 20000),
  opens_at timestamptz,
  due_at timestamptz not null,
  allow_late boolean not null default true,
  max_points numeric(6,2) not null default 20 check (max_points > 0 and max_points <= 1000),
  weight numeric(5,2) not null default 1 check (weight >= 0 and weight <= 100),
  rubric jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);
create index assignments_subject_idx on assignments(subject_id);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  version_count int not null default 1,
  grade_points numeric(6,2),
  rubric_scores jsonb not null default '{}',
  feedback text not null default '' check (char_length(feedback) <= 20000),
  graded_by uuid references users(id),
  graded_at timestamptz,
  released_at timestamptz,
  unique (assignment_id, student_id)
);
create index submissions_student_idx on submissions(student_id);

create table submission_versions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 100000),
  link text,
  created_at timestamptz not null default now()
);
create index submission_versions_idx on submission_versions(submission_id, created_at);

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  instructions text not null default '' check (char_length(instructions) <= 20000),
  opens_at timestamptz,
  closes_at timestamptz,
  duration_min int check (duration_min between 1 and 600),
  max_attempts int not null default 1 check (max_attempts between 1 and 10),
  shuffle boolean not null default false,
  weight numeric(5,2) not null default 1 check (weight >= 0 and weight <= 100),
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create index quizzes_subject_idx on quizzes(subject_id);

create table quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('mcq','tf','open')),
  prompt text not null check (char_length(prompt) between 1 and 4000),
  options jsonb not null default '[]',
  correct jsonb, -- mcq: índice; tf: boolean; open: null. NUNCA enviado ao aluno antes da libertação.
  points numeric(6,2) not null default 1 check (points >= 0 and points <= 100)
);
create index quiz_questions_idx on quiz_questions(quiz_id, position);

create table quiz_accommodations (
  quiz_id uuid not null references quizzes(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  extra_minutes int not null check (extra_minutes between 0 and 600),
  primary key (quiz_id, student_id)
);

create table quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  attempt_no int not null,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  answers jsonb not null default '{}',
  auto_score numeric(7,2),
  manual_scores jsonb not null default '{}',
  feedback text not null default '',
  released_at timestamptz,
  unique (quiz_id, student_id, attempt_no)
);
create index quiz_attempts_student_idx on quiz_attempts(student_id);

alter table events add column assignment_id uuid references assignments(id) on delete cascade;
alter table events add column quiz_id uuid references quizzes(id) on delete cascade;
create unique index events_assignment_uq on events(assignment_id) where assignment_id is not null;
create unique index events_quiz_uq on events(quiz_id) where quiz_id is not null;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  org_id uuid references organizations(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  href text,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on notifications(user_id, created_at desc);
