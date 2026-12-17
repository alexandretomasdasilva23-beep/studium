import fs from "node:fs";
import path from "node:path";
if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) { console.error("Reset local recusado (produção ou DATABASE_URL definido)."); process.exit(1); }
fs.rmSync(path.join(process.cwd(), ".data", "pglite"), { recursive: true, force: true });
console.log("Base de dados local (PGlite) removida.");
