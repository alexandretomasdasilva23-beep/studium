-- 008 — Anexos de entregas (armazenamento atrás de src/server/storage.ts)
create table submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  mime text not null,
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null,
  storage_key text not null,
  created_at timestamptz not null default now()
);
create index submission_files_idx on submission_files(submission_id);
