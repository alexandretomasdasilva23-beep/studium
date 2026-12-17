/**
 * Camada de acesso a dados mínima, agnóstica do driver.
 *  - Sem DATABASE_URL: PostgreSQL embebido (PGlite), persistente em .data/pglite — zero credenciais.
 *  - Com DATABASE_URL: PostgreSQL real via node-postgres.
 * Ambos falam SQL PostgreSQL; as migrações são as mesmas.
 */
import fs from "node:fs";
import path from "node:path";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Executa fn numa transação; reverte em caso de erro. */
  tx<R>(fn: (db: Db) => Promise<R>): Promise<R>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export type DbOptions = { url?: string; memory?: boolean; dir?: string };

export async function createDb(opts: DbOptions = {}): Promise<Db> {
  if (opts.url) return createPgDb(opts.url);
  if (process.env.NODE_ENV === "production" && !opts.memory && process.env.ALLOW_EMBEDDED_DB !== "true")
    throw new Error("DATABASE_URL não definido: em produção é obrigatório um PostgreSQL externo (ou ALLOW_EMBEDDED_DB=true só para demonstrações de instância única).");
  return createPgliteDb(opts);
}

async function createPgliteDb(opts: DbOptions): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  let dataDir: string | undefined;
  if (!opts.memory) {
    dataDir = opts.dir ?? path.join(process.cwd(), ".data", "pglite");
    fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(dataDir), { recursive: true });
  }
  // PGlite (WASM) não mantém o event loop vivo por si; evita saída silenciosa em scripts/CLIs.
  const keepAlive = setInterval(() => {}, 1000);
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  type Runner = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; exec: (sql: string) => Promise<unknown> };
  const wrap = (r: Runner, inTx: boolean): Db => ({
    async query<T>(sql: string, params: unknown[] = []) {
      return (await r.query(sql, params)).rows as T[];
    },
    async exec(sql: string) {
      await r.exec(sql);
    },
    async tx<R>(fn: (db: Db) => Promise<R>): Promise<R> {
      if (inTx) return fn(wrap(r, true)); // aninhado: reutiliza a transação
      return pg.transaction(async (t) => fn(wrap(t as unknown as Runner, true)));
    },
    async close() {
      clearInterval(keepAlive);
      await pg.close();
    },
  });
  return wrap(pg as unknown as Runner, false);
}

async function createPgDb(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX) || 10, ssl: /sslmode=/.test(url) ? undefined : process.env.DATABASE_SSL === "disable" ? false : /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: process.env.DATABASE_SSL_STRICT !== "false" } });
  const wrap = (q: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }, inTx: boolean): Db => ({
    async query<T>(sql: string, params: unknown[] = []) {
      return (await q.query(sql, params)).rows as T[];
    },
    async exec(sql: string) {
      await q.query(sql);
    },
    async tx<R>(fn: (db: Db) => Promise<R>): Promise<R> {
      if (inTx) return fn(wrap(q, true));
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn(wrap(client, true));
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  });
  return wrap(pool, false);
}

/** Aplica migrações SQL versionadas de src/server/db/migrations (ordem lexicográfica). */
export async function migrate(db: Db, dir = path.join(process.cwd(), "src/server/db/migrations")) {
  await db.exec(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  const files = fs.readdirSync(/* turbopackIgnore: true */ dir).filter((f) => f.endsWith(".sql")).sort();
  const ran: string[] = [];
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(/* turbopackIgnore: true */ path.join(dir, f), "utf8");
    await db.tx(async (t) => {
      await t.exec(sql);
      await t.query("insert into schema_migrations(name) values ($1)", [f]);
    });
    ran.push(f);
  }
  return ran;
}

declare global {
  // eslint-disable-next-line no-var
  var __studiumDb: Promise<Db> | undefined;
}

/** Singleton por processo (sobrevive ao hot reload em desenvolvimento). */
export function getDb(): Promise<Db> {
  if (!globalThis.__studiumDb) {
    globalThis.__studiumDb = (async () => {
      const db = await createDb({ url: process.env.DATABASE_URL || undefined });
      await migrate(db);
      return db;
    })();
  }
  return globalThis.__studiumDb;
}
