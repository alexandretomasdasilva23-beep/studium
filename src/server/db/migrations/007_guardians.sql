-- 007 — Encarregados de educação: ligações explícitas (criadas pela gestão da escola) a alunos da mesma organização
create table guardian_links (
  org_id uuid not null references organizations(id) on delete cascade,
  guardian_id uuid not null,
  student_id uuid not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (org_id, guardian_id, student_id),
  foreign key (org_id, guardian_id) references memberships(org_id, user_id) on delete cascade,
  foreign key (org_id, student_id) references memberships(org_id, user_id) on delete cascade
);
create index guardian_links_student_idx on guardian_links(org_id, student_id);
