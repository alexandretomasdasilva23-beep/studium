import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [, , tag, vw = "1440", vh = "900", dark] = process.argv; const B = "http://localhost:3100";
const b = await chromium.launch();
const jobs = [
  [null, [["login", "/entrar"]]],
  ["indep@demo.test", [["disc", "/app/disciplinas"], ["estudio", "/app/estudio"], ["estudar", "/app/estudar"], ["foco", "/app/estudar/foco"], ["defs", "/app/definicoes"], ["notif", "/app/notificacoes"], ["comm", "/app/comunicacao"], ["tutor", "/app/tutor"], ["agenda", "/app/agenda"], ["rever", "/app/estudar/rever"]]],
  ["aluno1@demo.test", [["o-disc", "/o/escola-demo/disciplinas"], ["o-agenda", "/o/escola-demo/agenda"]]],
  ["encarregado@demo.test", [["familia", "/o/escola-demo/familia"]]],
];
for (const [email, pages] of jobs) {
  const ctx = await b.newContext({ viewport: { width: +vw, height: +vh }, ...(dark === "dark" ? { colorScheme: "dark" } : {}) });
  const p = await ctx.newPage();
  if (email) { await p.goto(B + "/entrar"); await p.fill("input[name=email]", email); await p.fill("input[name=password]", "demo-password-123"); await p.click("button[type=submit]"); await p.waitForURL(/\/(app|o\/)/); }
  for (const [n, path] of pages) { await p.goto(B + path, { waitUntil: "load" }); await p.waitForTimeout(350); await p.screenshot({ path: `/home/user/studium/e2e/redesign/${tag}-${n}.png` }); const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (ov > 1) console.log("OVERFLOW", n, ov); }
  await ctx.close();
}
await b.close(); console.log("ok");
