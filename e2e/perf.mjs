import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const log = process.argv[2]; const B = "http://localhost:3100";
const count = () => (fs.readFileSync(log, "utf8").match(/^\[q\]/gm) ?? []).length;
const b = await chromium.launch();
async function run(email, pages) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(B + "/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
  for (const u of pages) { await p.goto(B + u).catch(() => {}); await p.goto(B + "/entrar").catch(() => {}); const c0 = count(); const t0 = Date.now(); await p.goto(B + u, { waitUntil: "load" }); await p.waitForTimeout(150); console.log(String(count() - c0).padStart(4), "q", String(Date.now() - t0).padStart(5), "ms", email.split("@")[0], u.slice(0, 70)); }
  await ctx.close();
}
const subj = process.argv[3], org = "/o/escola-demo";
await run("indep@demo.test", ["/app", "/app/agenda", "/app/tarefas", "/app/disciplinas", "/app/estudio", "/app/estudar", "/app/comunicacao", "/app/turmas", "/app/disciplinas/adicionar"]);
await run("aluno1@demo.test", [org, org + "/disciplinas", org + "/agenda", org + "/comunicacao", "/app/turmas", `${org}/disciplinas/${subj}`, `${org}/disciplinas/${subj}/trabalhos`, `${org}/disciplinas/${subj}/mensagens`]);
await run("prof@demo.test", [org, `${org}/disciplinas/${subj}/pauta`, `${org}/disciplinas/${subj}/trabalhos`]);
await run("admin@demo.test", [org, org + "/gestao?sec=estrutura", org + "/gestao?sec=turmas", org + "/gestao?sec=membros"]);
await b.close();
