import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = "http://localhost:3100", out = "/home/user/studium/e2e/redesign/";
const b = await chromium.launch();
const sets = [["vazio@demo.test", [["v3-onboard", "/app"], ["v3-tasks-empty", "/app/tarefas"]]], ["aluno1@demo.test", [["v3-comm", "/app/comunicacao"], ["v3-agenda-src", "/app/agenda?fonte=escolas"]]], ["indep@demo.test", [["v3-studio", "/app/estudio"], ["v3-dash", "/app"]]], ["prof@demo.test", [["v3-org-comm", "/o/escola-demo/comunicacao"]]]];
for (const [vw, vh, tag] of [[1920, 1080, "w"], [390, 844, "m"]]) {
  for (const [email, pages] of sets) {
    const ctx = await b.newContext({ viewport: { width: vw, height: vh } }); const p = await ctx.newPage();
    await p.goto(B + "/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
    for (const [n, u] of pages) {
      await p.goto(B + u, { waitUntil: "load" }); await p.waitForTimeout(400);
      if (n === "v3-studio") { await p.click("[data-testid=templates] summary"); await p.waitForTimeout(200); }
      await p.screenshot({ path: `${out}${n}-${tag}.png` });
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (ov > 1) console.log("OVERFLOW", tag, n, ov);
    }
    await ctx.close();
  }
}
await b.close(); console.log("ok");
