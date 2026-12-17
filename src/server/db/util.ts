import type { Db } from "./client";

const camelKey = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
function camelRow<T>(row: Record<string, unknown>): T {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) o[camelKey(k)] = v;
  return o as T;
}
/** Consulta devolvendo chaves camelCase. */
export async function q<T>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<Record<string, unknown>>(sql, params)).map((r) => camelRow<T>(r));
}
export async function q1<T>(db: Db, sql: string, params: unknown[] = []): Promise<T | null> {
  return (await q<T>(db, sql, params))[0] ?? null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
