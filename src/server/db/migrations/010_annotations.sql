-- 010 — Anotações privadas sobre PDFs da disciplina (destaques por página, coordenadas normalizadas 0–1)
create table file_annotations (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references files(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  page int not null check (page between 1 and 5000),
  x numeric(6,5) not null check (x between 0 and 1),
  y numeric(6,5) not null check (y between 0 and 1),
  w numeric(6,5) not null check (w > 0 and w <= 1),
  h numeric(6,5) not null check (h > 0 and h <= 1),
  color text not null default 'yellow' check (color in ('yellow','green','blue','pink')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index file_annotations_idx on file_annotations(file_id, user_id, page);
