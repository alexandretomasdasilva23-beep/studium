-- 009 — Períodos de avaliação (trimestres/semestres) por organização
create table grading_periods (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  starts_on date not null,
  ends_on date not null,
  check (ends_on >= starts_on)
);
create index grading_periods_org_idx on grading_periods(org_id, starts_on);
