import { createDb, migrate, type Db } from "@/server/db/client";
import { register } from "@/server/services/auth";
import type { Actor } from "@/server/authz";

export async function testDb(): Promise<Db> {
  const db = await createDb({ memory: true });
  await migrate(db);
  return db;
}
let n = 0;
export async function mkUser(db: Db, name = "Utilizador"): Promise<Actor & { email: string; name: string }> {
  const email = `u${++n}-${Math.random().toString(36).slice(2, 7)}@exemplo.test`;
  const u = await register(db, { email, name, password: "palavra-passe-de-teste-1" });
  return { id: u.id, isPlatformAdmin: false, email, name };
}
export const day = (d: string, t = "10:00") => ({ date: d, startTime: t, endTime: t.replace(/^(\d\d)/, (h) => String(Number(h) + 1).padStart(2, "0")) });
