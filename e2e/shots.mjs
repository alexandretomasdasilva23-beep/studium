import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [, , tag = "a", ...only] = process.argv;
const B = "http://localhost:3100"; const out = "/home/user/studium/e2e/redesign";
const b = await chromium.launch();
async function login(ctx, email) { const p = await ctx.newPage(); await p.goto(B + "/entrar"); await p.fill('input[name=email]', email); await p.fill('input[name=password]', "demo-password-123"); await p.click('button[type=submit]'); await p.waitForURL(/\/(app|o\/)/, { timeout: 15000 }); return p; }
const sets = {
  prof: ["prof@demo.test", [["org-home", "/o/escola-demo"], ["subject", "/o/escola-demo/disciplinas/@mat"], ["assign", "/o/escola-demo/disciplinas/@mat/trabalhos"], ["pauta", "/o/escola-demo/disciplinas/@mat/pauta"], ["msgs", "/o/escola-demo/disciplinas/@mat/mensagens"], ["content", "/o/escola-demo/disciplinas/@mat/conteudos"]]],
  aluno: ["aluno1@demo.test", [["s-home", "/o/escola-demo"], ["s-subject", "/o/escola-demo/disciplinas/@mat"], ["s-assign", "/o/escola-demo/disciplinas/@mat/trabalhos"], ["s-aval", "/o/escola-demo/disciplinas/@mat/avaliacoes"]]],
  indep: ["indep@demo.test", [["p-home", "/app"]]],
  admin: ["admin@demo.test", [["a-home", "/o/escola-demo"], ["a-gestao", "/o/escola-demo/gestao"]]],
  vazio: ["vazio@demo.test", [["e-home", "/app"]]],
};
const vps = { d: { width: 1440, height: 900 }, m: { width: 390, height: 844 } };
for (const [k, [email, pages]] of Object.entries(sets)) {
  if (only.length && !only.includes(k)) continue;
  for (const [vn, vp] of Object.entries(vps)) {
    if (vn === "m" && !["aluno", "indep"].includes(k)) continue;
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, ...(process.env.DARK ? { colorScheme: "dark" } : {}) });
    const p = await login(ctx, email);
    let mat = null;
    for (const [n, path] of pages) {
      let u = path;
      if (u.includes("@mat")) { if (!mat) { await p.goto(B + "/o/escola-demo/disciplinas"); const href = await p.locator('a[href*="/disciplinas/"]').filter({ hasText: "Matemática" }).first().getAttribute("href"); mat = href.split("/disciplinas/")[1].split("/")[0]; } u = u.replace("@mat", mat); }
      await p.goto(B + u, { waitUntil: "load" }); await p.waitForTimeout(400);
      await p.screenshot({ path: `${out}/${tag}-${vn}-${n}.png`, fullPage: false });
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (ov > 1) console.log("OVERFLOW", vn, n, ov);
    }
    await ctx.close();
  }
}
await b.close(); console.log("ok");
