-- 013 — Índices para leituras frequentes (contagem de não lidas, salas por escola)
create index if not exists notifications_unread_idx on notifications(user_id) where read_at is null;
create index if not exists subjects_org_idx on subjects(org_id) where scope = 'org';
