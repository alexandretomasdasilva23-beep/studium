import type { Db } from "../db/client";

export type MaintenanceReport = Record<string, number> & { fileKeys?: never };
/**
 * Rotina de retenção/limpeza (idempotente). Executar periodicamente (cron/worker): `npm run maintenance`.
 * Não apaga registos escolares (entregas, notas, auditoria): a retenção desses é da escola/contrato.
 * Devolve as chaves de armazenamento de ficheiros eliminados há > 30 dias para remoção física.
 */
export async function runMaintenance(db: Db, now = new Date()): Promise<{ report: Record<string, number>; fileKeys: string[] }> {
  const del = async (sql: string, params: unknown[] = []) => (await db.query<{ id?: string }>(sql + " returning 1 as id", params)).length;
  const report: Record<string, number> = {};
  report.sessions = await del("delete from sessions where expires_at < $1", [now]);
  report.authTokens = await del("delete from auth_tokens where expires_at < $1 or used_at < $2", [now, new Date(now.getTime() - 7 * 86400_000)]);
  report.mfaChallenges = await del("delete from mfa_challenges where expires_at < $1", [now]);
  report.rateLimits = await del("delete from rate_limits where window_start < $1", [new Date(now.getTime() - 86400_000)]);
  report.loginAttempts = await del("delete from login_attempts where first_at < $1 and (locked_until is null or locked_until < $2)", [new Date(now.getTime() - 86400_000), now]);
  report.notifications = await del("delete from notifications where created_at < $1 and (read_at is not null or created_at < $2)", [new Date(now.getTime() - 180 * 86400_000), new Date(now.getTime() - 365 * 86400_000)]);
  report.mailOutbox = await del("delete from mail_outbox where created_at < $1", [new Date(now.getTime() - 30 * 86400_000)]);
  // Mensagens apagadas há > 30 dias: o texto é anonimizado (o registo de moderação fica na auditoria).
  report.messagesScrubbed = (await db.query("update messages set body='[removida]' where deleted_at < $1 and body <> '[removida]' returning 1", [new Date(now.getTime() - 30 * 86400_000)])).length;
  const old = await db.query<{ storage_key: string }>("delete from files where deleted_at < $1 returning storage_key", [new Date(now.getTime() - 30 * 86400_000)]);
  report.files = old.length;
  return { report, fileKeys: old.map((r) => r.storage_key) };
}
