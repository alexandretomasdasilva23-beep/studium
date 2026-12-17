import fs from "node:fs";
import path from "node:path";
import { createDb, migrate } from "../src/server/db/client";
import { runMaintenance } from "../src/server/services/maintenance";
/** Limpeza/retenção. Parar o servidor antes se usar PGlite (processo único). */
async function main() {
  const db = await createDb({ url: process.env.DATABASE_URL || undefined });
  await migrate(db);
  const { report, fileKeys } = await runMaintenance(db);
  const root = path.resolve(process.env.FILES_DIR || path.join(process.cwd(), ".data", "files"));
  let removed = 0;
  for (const k of fileKeys) { if (/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(k)) { fs.rmSync(path.join(root, k), { force: true }); removed++; } }
  console.log("Manutenção concluída:", JSON.stringify({ ...report, ficheirosRemovidosDoDisco: removed }));
  await db.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
