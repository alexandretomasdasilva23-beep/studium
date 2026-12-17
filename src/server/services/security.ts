import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Db } from "../db/client";
import { q1 } from "../db/util";
import { RateLimitError, ValidationError } from "../errors";
import { hashPassword, hashToken, newToken, validatePassword, verifyPassword } from "../auth/password";
import { audit } from "../authz";
import { destroyAllSessions } from "./auth";

/* ───────── Limitador genérico (janela fixa, em BD → funciona com várias instâncias) ───────── */
export async function rateLimit(db: Db, key: string, max: number, windowSec: number) {
  const r = await q1<{ hits: number; windowStart: Date }>(db, `
    insert into rate_limits(key, hits, window_start) values ($1,1,now())
    on conflict (key) do update set
      hits = case when rate_limits.window_start < now() - make_interval(secs => $2::int) then 1 else rate_limits.hits + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => $2::int) then now() else rate_limits.window_start end
    returning hits, window_start`, [key.slice(0, 200), windowSec]);
  if (r && r.hits > max) throw new RateLimitError(Math.max(1, Math.ceil(windowSec - (Date.now() - r.windowStart.getTime()) / 1000)));
}

/* ───────── Email: só existe se houver transporte configurado (sem simulação) ───────── */
export type MailMode = "off" | "log";
// "log" é só para desenvolvimento/testes: em produção exige opt-in explícito (ALLOW_MAIL_LOG=true), porque escreve ligações de recuperação nos logs.
export const mailMode = (): MailMode => (process.env.MAIL_TRANSPORT === "log" && (process.env.NODE_ENV !== "production" || process.env.ALLOW_MAIL_LOG === "true") ? "log" : "off");
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""); // nunca derivar do cabeçalho Host
export const mailFrom = () => process.env.MAIL_FROM || "";
async function sendMail(db: Db, to: string, subject: string, body: string) {
  if (mailMode() === "off") return;
  await db.query("insert into mail_outbox(to_email, subject, body, status) values ($1,$2,$3,'pending')", [to, subject, body]);
  console.log(`[mail:log] de=${mailFrom() || "(sem remetente)"} para=${to} assunto=${subject}\n${body}`);
}

/* ───────── Recuperação de palavra-passe e verificação de email ───────── */
const RESET_MIN = 30, VERIFY_H = 48;
async function issue(db: Db, userId: string, kind: "reset" | "verify", ttlMs: number): Promise<string> {
  await db.query("delete from auth_tokens where user_id=$1 and kind=$2 and used_at is null", [userId, kind]); // invalida pedidos anteriores
  const token = newToken();
  await db.query("insert into auth_tokens(user_id, kind, token_hash, expires_at) values ($1,$2,$3,$4)", [userId, kind, hashToken(token), new Date(Date.now() + ttlMs)]);
  return token;
}
/** Resposta sempre igual (não revela se o email existe). Sem transporte de email, não faz nada. */
export async function requestPasswordReset(db: Db, emailRaw: string, ipKey = "na") {
  const email = emailRaw.trim().toLowerCase().slice(0, 254);
  await rateLimit(db, `reset:ip:${ipKey}`, 20, 3600);
  await rateLimit(db, `reset:email:${email}`, 3, 3600);
  if (mailMode() === "off") return;
  const u = await q1<{ id: string }>(db, "select id from users where lower(email)=lower($1) and disabled_at is null", [email]);
  if (!u) return;
  const token = await issue(db, u.id, "reset", RESET_MIN * 60_000);
  await sendMail(db, email, "Repor palavra-passe", `Para repor a palavra-passe abre (válido ${RESET_MIN} min, uso único):\n${appUrl()}/repor/${token}\n\nSe não pediste, ignora esta mensagem.`);
}
async function consume(db: Db, token: string, kind: "reset" | "verify"): Promise<string | null> {
  const r = await q1<{ userId: string }>(db, "update auth_tokens set used_at=now() where token_hash=$1 and kind=$2 and used_at is null and expires_at > now() returning user_id", [hashToken(token), kind]);
  return r?.userId ?? null;
}
export async function resetPassword(db: Db, token: string, next: string) {
  const err = validatePassword(next); if (err) throw new ValidationError(err, "password");
  const uid = await consume(db, token, "reset");
  if (!uid) throw new ValidationError("token_invalid");
  await db.query("update users set password_hash=$2 where id=$1", [uid, await hashPassword(next)]);
  await db.query("delete from login_attempts where key=(select 'login:'||lower(email) from users where id=$1)", [uid]);
  await destroyAllSessions(db, uid);
  await audit(db, null, uid, "auth.password_reset", "user", uid);
}
export async function requestEmailVerification(db: Db, userId: string) {
  if (mailMode() === "off") throw new ValidationError("mail_unavailable");
  await rateLimit(db, `verify:${userId}`, 3, 3600);
  const u = await q1<{ email: string; emailVerifiedAt: Date | null }>(db, "select email, email_verified_at from users where id=$1", [userId]);
  if (!u || u.emailVerifiedAt) return;
  const token = await issue(db, userId, "verify", VERIFY_H * 3600_000);
  await sendMail(db, u.email, "Confirmar email", `Confirma o teu email (válido ${VERIFY_H} h):\n${appUrl()}/verificar-email/${token}`);
}
export async function verifyEmail(db: Db, token: string) {
  const uid = await consume(db, token, "verify");
  if (!uid) throw new ValidationError("token_invalid");
  await db.query("update users set email_verified_at=now() where id=$1 and email_verified_at is null", [uid]);
}

/* ───────── MFA (TOTP, RFC 6238) ───────── */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf: Buffer): string { let bits = 0, v = 0, out = ""; for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(v << (5 - bits)) & 31]; return out; }
export function base32Decode(s: string): Buffer { let bits = 0, v = 0; const out: number[] = []; for (const c of s.replace(/=+$/, "").toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
export function totp(secret: Buffer, step: number): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(msg).digest(); const o = h[h.length - 1]! & 15;
  const code = (((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1_000_000;
  return String(code).padStart(6, "0");
}
const stepNow = (now = Date.now()) => Math.floor(now / 30_000);
function secretKey(): Buffer {
  const s = process.env.APP_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("APP_SECRET é obrigatório em produção");
  return createHash("sha256").update(s || "studium-dev-only-secret").digest();
}
const enc = (plain: string) => { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", secretKey(), iv); const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]); return [iv, c.getAuthTag(), ct].map((b) => b.toString("base64")).join("."); };
const dec = (s: string) => { const [iv, tag, ct] = s.split(".").map((p) => Buffer.from(p ?? "", "base64")); const d = createDecipheriv("aes-256-gcm", secretKey(), iv!); d.setAuthTag(tag!); return Buffer.concat([d.update(ct!), d.final()]).toString("utf8"); };
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function mfaEnabled(db: Db, userId: string): Promise<boolean> {
  return !!(await q1(db, "select 1 from user_mfa where user_id=$1 and enabled_at is not null", [userId]));
}
/** Inicia a configuração (ainda não ativa). Devolve o segredo para ser introduzido na app autenticadora. */
export async function mfaBegin(db: Db, userId: string, email: string) {
  if (await mfaEnabled(db, userId)) throw new ValidationError("mfa_already");
  const secret = randomBytes(20);
  await db.query("insert into user_mfa(user_id, secret_enc) values ($1,$2) on conflict (user_id) do update set secret_enc=$2, enabled_at=null, recovery_hashes='{}', last_step=0", [userId, enc(secret.toString("base64"))]);
  const b32 = base32(secret);
  return { secret: b32, uri: `otpauth://totp/${encodeURIComponent("Studium")}:${encodeURIComponent(email)}?secret=${b32}&issuer=Studium&algorithm=SHA1&digits=6&period=30` };
}
async function checkCode(db: Db, userId: string, code: string): Promise<boolean> {
  const m = await q1<{ secretEnc: string; lastStep: string }>(db, "select secret_enc, last_step from user_mfa where user_id=$1", [userId]);
  if (!m || !/^\d{6}$/.test(code.trim())) return false;
  const secret = Buffer.from(dec(m.secretEnc), "base64"); const cur = stepNow();
  for (const s of [cur - 1, cur, cur + 1]) {
    if (safeEq(totp(secret, s), code.trim())) {
      if (s <= Number(m.lastStep)) return false; // anti-replay: cada código só serve uma vez
      await db.query("update user_mfa set last_step=$2 where user_id=$1", [userId, s]);
      return true;
    }
  }
  return false;
}
export function newRecoveryCodes(): string[] { return Array.from({ length: 8 }, () => `${randomInt(0, 1e5).toString().padStart(5, "0")}-${randomInt(0, 1e5).toString().padStart(5, "0")}`); }
export async function mfaEnable(db: Db, userId: string, code: string): Promise<string[]> {
  await rateLimit(db, `mfa:enable:${userId}`, 10, 900);
  const m = await q1<{ enabledAt: Date | null }>(db, "select enabled_at from user_mfa where user_id=$1", [userId]);
  if (!m || m.enabledAt) throw new ValidationError("mfa_not_started");
  if (!(await checkCode(db, userId, code))) throw new ValidationError("mfa_code");
  const codes = newRecoveryCodes();
  await db.query("update user_mfa set enabled_at=now(), recovery_hashes=$2 where user_id=$1", [userId, codes.map(hashToken)]);
  await audit(db, null, userId, "auth.mfa_enabled", "user", userId);
  return codes; // mostrados uma única vez
}
export async function mfaDisable(db: Db, userId: string, password: string, code: string) {
  await rateLimit(db, `mfa:disable:${userId}`, 10, 900);
  const u = await q1<{ passwordHash: string }>(db, "select password_hash from users where id=$1", [userId]);
  if (!u || !(await verifyPassword(password, u.passwordHash))) throw new ValidationError("invalid_credentials", "password");
  if (!(await verifySecondFactor(db, userId, code))) throw new ValidationError("mfa_code");
  await db.query("delete from user_mfa where user_id=$1", [userId]);
  await audit(db, null, userId, "auth.mfa_disabled", "user", userId);
}
/** Código TOTP ou código de recuperação (uso único). */
export async function verifySecondFactor(db: Db, userId: string, input: string): Promise<boolean> {
  const code = input.trim();
  if (await checkCode(db, userId, code)) return true;
  const h = hashToken(code.toLowerCase());
  const r = await q1<{ n: number }>(db, "with u as (update user_mfa set recovery_hashes=array_remove(recovery_hashes,$2) where user_id=$1 and $2 = any(recovery_hashes) returning 1) select count(*)::int n from u", [userId, h]);
  return (r?.n ?? 0) > 0;
}

/** Passo 2 do início de sessão: palavra-passe certa → desafio de curta duração (5 min, 5 tentativas). */
export async function createMfaChallenge(db: Db, userId: string): Promise<string> {
  const token = newToken();
  await db.query("delete from mfa_challenges where expires_at < now()");
  await db.query("insert into mfa_challenges(token_hash, user_id, expires_at) values ($1,$2,$3)", [hashToken(token), userId, new Date(Date.now() + 5 * 60_000)]);
  return token;
}
export async function completeMfaChallenge(db: Db, token: string, code: string): Promise<string> {
  const c = await q1<{ userId: string; attempts: number }>(db, "update mfa_challenges set attempts=attempts+1 where token_hash=$1 and expires_at > now() and attempts < 5 returning user_id, attempts", [hashToken(token)]);
  if (!c) throw new ValidationError("mfa_expired");
  if (!(await verifySecondFactor(db, c.userId, code))) throw new ValidationError("mfa_code");
  await db.query("delete from mfa_challenges where token_hash=$1", [hashToken(token)]);
  return c.userId;
}

/* ───────── Sessões ativas ───────── */
export type SessionInfo = { id: string; userAgent: string | null; createdAt: Date; lastSeenAt: Date; current: boolean };
export async function listSessions(db: Db, userId: string, currentToken?: string): Promise<SessionInfo[]> {
  const cur = currentToken ? hashToken(currentToken) : "";
  return (await db.query<Record<string, unknown>>("select id, user_agent, created_at, last_seen_at, (token_hash=$2) as current from sessions where user_id=$1 and expires_at > now() order by created_at desc", [userId, cur]))
    .map((r) => ({ id: r.id as string, userAgent: r.user_agent as string | null, createdAt: r.created_at as Date, lastSeenAt: r.last_seen_at as Date, current: r.current as boolean }));
}
export async function revokeSession(db: Db, userId: string, id: string) {
  await db.query("delete from sessions where id::text=$1 and user_id=$2", [id, userId]); // só sessões próprias
}

/* ───────── Eliminação de conta ─────────
 * Apaga o conteúdo pessoal (notas, cartões, agenda, estudo, espaço pessoal) e anonimiza a conta.
 * Registos escolares (entregas, notas, mensagens) ficam anonimizados na escola: são registos da instituição. */
export async function deleteAccount(db: Db, userId: string, password: string, code?: string) {
  await rateLimit(db, `delete:${userId}`, 5, 900);
  const u = await q1<{ passwordHash: string }>(db, "select password_hash from users where id=$1 and disabled_at is null", [userId]);
  if (!u || !(await verifyPassword(password, u.passwordHash))) throw new ValidationError("invalid_credentials", "password");
  if (await mfaEnabled(db, userId)) { if (!code || !(await verifySecondFactor(db, userId, code))) throw new ValidationError("mfa_code"); }
  const sole = await q1<{ n: number }>(db, `select count(*)::int n from memberships m where m.user_id=$1 and m.role='org_admin' and m.status='active'
    and not exists (select 1 from memberships o where o.org_id=m.org_id and o.role='org_admin' and o.status='active' and o.user_id<>$1)`, [userId]);
  if ((sole?.n ?? 0) > 0) throw new ValidationError("last_admin"); // transferir a administração primeiro
  await db.tx(async (t) => {
    for (const sql of [
      "delete from reviews where user_id=$1", "delete from card_state where user_id=$1", "delete from cards where deck_id in (select id from decks where user_id=$1)",
      "delete from decks where user_id=$1", "delete from documents where user_id=$1", "delete from events where scope='personal' and user_id=$1",
      "delete from study_sessions where user_id=$1", "delete from subjects where scope='personal' and user_id=$1", "delete from notifications where user_id=$1",
      "delete from sessions where user_id=$1", "delete from user_mfa where user_id=$1", "delete from auth_tokens where user_id=$1", "delete from mfa_challenges where user_id=$1",
    ]) await t.query(sql, [userId]);
    await t.query("update memberships set status='suspended' where user_id=$1", [userId]);
    await t.query("update users set email='removido-'||id||'@invalid.local', name='Utilizador removido', password_hash='!', disabled_at=now(), email_verified_at=null where id=$1", [userId]);
    await audit(t, null, null, "account.deleted", "user", userId);
  });
}
