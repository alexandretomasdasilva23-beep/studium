import { createDb, migrate } from "../src/server/db/client";
async function main() {
  const db = await createDb({ url: process.env.DATABASE_URL || undefined });
  const ran = await migrate(db);
  console.log(ran.length ? `Migrações aplicadas: ${ran.join(", ")}` : "Base de dados já atualizada.");
  await db.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
