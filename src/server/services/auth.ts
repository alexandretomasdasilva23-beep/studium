import type { Db } from "../db/client";
import { q1 } from "../db/util";
import { hashPassword, hashToken, newToken, validatePassword, verifyPassword } from "../auth/password";
import { RateLimitError, ValidationError } from "../errors";
import { z } from "zod";
import { isValidTimeZone } from "@/lib/tz";

export type User = { id: string; email: string; name: string; locale: "pt-PT" | "en"; theme: "system" | "light" | "dark"; timezone: string; isPlatformAdmin: boolean; emailVerifiedAt: Date | null };
const USER_COLS = "id, email, name, locale, theme, timezone, is_platform_admin, email_verified_at";

const SESSION_DAYS = 14;
const MAX_FAILS = 5;
const LOCK_MIN = 15;

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(120),
  password: z.string(),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
  timezone: z.string().default("Europe/Lisbon"),
});

export async function register(db: Db, input: unknown): Promise<User> {
  const p = registerSchema.safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? ""));
  const { email, name, password, locale } = p.data;
  const timezone = isValidTimeZone(p.data.timezone) ? p.data.timezone : "Europe/Lisbon";
  const pwErr = validatePassword(password);
  if (pwErr) throw new ValidationError(pwErr, "password");
  const exists = await q1(db, "select 1 from users where lower(email)=lower($1)", [email]);
  if (exists) throw new ValidationError("email_taken", "email");
  const hash = await hashPassword(password);
  const u = await q1<User>(db, `insert into users(email, name, password_hash, locale, timezone) values ($1,$2,$3,$4,$5) returning ${USER_COLS}`, [email, name, hash, locale, timezone]);
  return u!;
}

/** Verifica credenciais com bloqueio progressivo (anti brute force) e resposta uniforme. */
export async function authenticate(db: Db, emailRaw: string, password: string): Promise<User> {
  const email = emailRaw.trim().toLowerCase();
  const key = `login:${email}`;
  const att = await q1<{ failures: number; lockedUntil: Date | null; firstAt: Date }>(db, "select failures, locked_until, first_at from login_attempts where key=$1", [key]);
  if (att?.lockedUntil && att.lockedUntil > new Date()) throw new RateLimitError(Math.ceil((att.lockedUntil.getTime() - Date.now()) / 1000));
  const row = await q1<User & { passwordHash: string; disabledAt: Date | null }>(db, `select ${USER_COLS}, password_hash, disabled_at from users where lower(email)=lower($1)`, [email]);
  // Executa sempre um hash para equalizar tempo quando o utilizador não existe.
  const ok = row && !row.disabledAt ? await verifyPassword(password, row.passwordHash) : (await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "=="), false);
  if (!ok) {
    const windowExpired = !att || att.firstAt.getTime() < Date.now() - LOCK_MIN * 60_000;
    const failures = windowExpired ? 1 : att.failures + 1;
    const lockedUntil = failures >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null;
    await db.query(
      `insert into login_attempts(key, failures, first_at, locked_until) values ($1,$2,now(),$3)
       on conflict (key) do update set failures=$2, first_at = case when $4 then now() else login_attempts.first_at end, locked_until=$3`,
      [key, failures, lockedUntil, windowExpired],
    );
    throw new ValidationError("invalid_credentials");
  }
  await db.query("delete from login_attempts where key=$1", [key]);
  const { passwordHash: _p, disabledAt: _d, ...user } = row!;
  void _p; void _d;
  return user;
}

export async function createSession(db: Db, userId: string, userAgent?: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.query("insert into sessions(user_id, token_hash, user_agent, expires_at) values ($1,$2,$3,$4)", [userId, hashToken(token), userAgent?.slice(0, 200) ?? null, expiresAt]);
  return { token, expiresAt };
}

export async function userFromSession(db: Db, token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const u = await q1<User>(
    db,
    `select u.id, u.email, u.name, u.locale, u.theme, u.timezone, u.is_platform_admin, u.email_verified_at
     from sessions s join users u on u.id = s.user_id
     where s.token_hash=$1 and s.expires_at > now() and u.disabled_at is null`,
    [hashToken(token)],
  );
  return u;
}

export async function destroySession(db: Db, token: string) {
  await db.query("delete from sessions where token_hash=$1", [hashToken(token)]);
}
export async function destroyAllSessions(db: Db, userId: string) {
  await db.query("delete from sessions where user_id=$1", [userId]);
}

export async function updatePreferences(db: Db, userId: string, input: { name?: string; locale?: string; theme?: string; timezone?: string }) {
  const p = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    locale: z.enum(["pt-PT", "en"]).optional(),
    theme: z.enum(["system", "light", "dark"]).optional(),
    timezone: z.string().refine(isValidTimeZone).optional(),
  }).safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? ""));
  const d = p.data;
  await db.query(
    "update users set name=coalesce($2,name), locale=coalesce($3,locale), theme=coalesce($4,theme), timezone=coalesce($5,timezone) where id=$1",
    [userId, d.name ?? null, d.locale ?? null, d.theme ?? null, d.timezone ?? null],
  );
}

export async function changePassword(db: Db, userId: string, current: string, next: string) {
  const row = await q1<{ passwordHash: string }>(db, "select password_hash from users where id=$1", [userId]);
  if (!row || !(await verifyPassword(current, row.passwordHash))) throw new ValidationError("invalid_credentials", "current");
  const err = validatePassword(next);
  if (err) throw new ValidationError(err, "password");
  await db.query("update users set password_hash=$2 where id=$1", [userId, await hashPassword(next)]);
  await destroyAllSessions(db, userId); // revoga sessões após mudança de palavra-passe
}
