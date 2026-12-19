import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = "http://localhost:3100", out = process.argv[2];
const b = await chromium.launch();
async function go(email, vw, vh, tag, pages) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh } }); const p = await ctx.newPage();
  await p.goto(B + "/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
  for (const [n, u, act] of pages) { await p.goto(B + u, { waitUntil: "load" }); await p.waitForTimeout(400); if (act) await act(p); await p.screenshot({ path: `${out}/${n}-${tag}.png`, fullPage: true }); }
  await ctx.close();
}
for (const [vw, vh, tag] of [[1440, 900, "w"], [390, 844, "m"]]) {
  await go("indep@demo.test", vw, vh, tag, [["cat-empty", "/app/disciplinas/adicionar"], ["cat-sel", "/app/disciplinas/adicionar", async (p) => { await p.fill("#cq", "fisica"); await p.check("[data-testid=cat-fq-a]"); }], ["disciplinas", "/app/disciplinas"]]);
  await go("admin@demo.test", vw, vh, tag, [["estrutura", "/o/escola-demo/gestao?sec=estrutura"]]);
  await go("aluno1@demo.test", vw, vh, tag, [["turmas", "/app/turmas"]]);
}
await b.close();
