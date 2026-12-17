-- 005 — Segurança de conta: recuperação de palavra-passe, verificação de email, MFA (TOTP), limitador genérico, outbox de email
create table auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('reset','verify')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index auth_tokens_user_idx on auth_tokens(user_id, kind);

create table mail_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  created_at timestamptz not null default now()
);

create table rate_limits (
  key text primary key,
  hits int not null default 0,
  window_start timestamptz not null default now()
);

create table user_mfa (
  user_id uuid primary key references users(id) on delete cascade,
  secret_enc text not null,
  enabled_at timestamptz,
  recovery_hashes text[] not null default '{}',
  last_step bigint not null default 0
);

create table mfa_challenges (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  attempts int not null default 0
);
