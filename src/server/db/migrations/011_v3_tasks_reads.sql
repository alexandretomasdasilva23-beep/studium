-- 011 — V3: tarefas pessoais e estado de leitura dos canais (mensagens não lidas)
create table tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid references subjects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  due_on date,
  priority smallint not null default 2 check (priority between 1 and 3),
  est_minutes integer check (est_minutes is null or est_minutes between 5 and 600),
  status text not null default 'todo' check (status in ('todo','done')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index tasks_user_idx on tasks(user_id, status, due_on);

create table channel_reads (
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);
