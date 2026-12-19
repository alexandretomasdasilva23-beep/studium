import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = "http://localhost:3100", out = process.argv[2];
const list = JSON.parse(fs.readFileSync(out + "/index.json")); let n = 100;
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
await p.goto(B + "/entrar"); await p.fill("#email", "admin@demo.test"); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
for (const [t, u] of [["Gestão: visão geral", "/o/escola-demo/gestao"], ["Gestão: turmas", "/o/escola-demo/gestao?sec=turmas"], ["Gestão: membros", "/o/escola-demo/gestao?sec=membros"], ["Gestão: encarregados", "/o/escola-demo/gestao?sec=encarregados"], ["Gestão: convites", "/o/escola-demo/gestao?sec=convites"], ["Gestão: académico (escala e períodos)", "/o/escola-demo/gestao?sec=academico"], ["Gestão: auditoria", "/o/escola-demo/gestao?sec=auditoria"]]) {
  await p.goto(B + u, { waitUntil: "load" }); await p.waitForTimeout(500); n++; const f = `${String(n).padStart(3, "0")}-administrador.png`;
  await p.screenshot({ path: out + "/" + f, fullPage: true }); list.push({ f, role: "administrador", title: t, url: u });
}
fs.writeFileSync(out + "/index.json", JSON.stringify(list, null, 1)); await b.close(); console.log(list.length);
