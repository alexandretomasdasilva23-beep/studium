import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = "http://localhost:3100", out = process.argv[2];
const b = await chromium.launch();
let n = 0; const list = [];
async function shot(p, role, title, url) {
  try {
    await p.goto(B + url, { waitUntil: "load" }); await p.waitForTimeout(500);
    if ((await p.title()).match(/404|not found/i)) return;
    n++; const f = `${String(n).padStart(3, "0")}-${role}.png`;
    await p.screenshot({ path: out + "/" + f, fullPage: true });
    list.push({ f, role, title, url });
  } catch (e) { console.log("skip", url, e.message.slice(0, 60)); }
}
async function login(email) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(B + "/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123");
  await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/); return [ctx, p];
}
// Público
{ const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  for (const [t, u] of [["Página inicial", "/"], ["Entrar", "/entrar"], ["Criar conta", "/registar"], ["Privacidade (rascunho)", "/privacidade"], ["Termos (rascunho)", "/termos"]]) await shot(p, "publico", t, u);
  await ctx.close(); }
async function org(email, role, extra) {
  const [ctx, p] = await login(email);
  const base = "/o/escola-demo";
  for (const [t, u] of [["Painel da escola", base], ["Disciplinas", base + "/disciplinas"], ["Agenda da escola", base + "/agenda"], ["Comunicação", base + "/comunicacao"], ...extra]) await shot(p, role, t, u);
  await p.goto(B + base + "/disciplinas"); const subs = [...new Set(await p.$$eval(`a[href^="${base}/disciplinas/"]`, as => as.map(a => a.getAttribute("href")).filter(h => /disciplinas\/[0-9a-f-]{36}$/.test(h))))].slice(0, 2);
  for (const s of subs) {
    await shot(p, role, "Disciplina", s);
    for (const [t, sub] of [["Conteúdos", "/conteudos"], ["Trabalhos", "/trabalhos"], ["Avaliações", "/avaliacoes"], ["Pauta", "/pauta"], ["Mensagens", "/mensagens"], ["Ficheiros", "/ficheiros"], ["Documentos", "/documentos"], ["Aulas", "/aulas"], ["Banco de perguntas", "/banco"]]) await shot(p, role, t, s + sub);
    if (s === subs[0]) {
      await p.goto(B + s + "/trabalhos"); const as = await p.$$eval(`a[href*="/trabalhos/"]`, a => [...new Set(a.map(x => x.getAttribute("href")))].filter(h => /trabalhos\/[0-9a-f-]{36}$/.test(h)));
      if (as[0]) { await shot(p, role, "Trabalho", as[0]); if (role === "professor") { await p.goto(B + as[0]); const c = await p.$$eval(`a[href*="/corrigir/"]`, a => a.map(x => x.getAttribute("href"))); if (c[0]) await shot(p, role, "Correção de entrega", c[0]); } }
      await p.goto(B + s + "/avaliacoes"); const qs = await p.$$eval(`a[href*="/testes/"]`, a => [...new Set(a.map(x => x.getAttribute("href")))]);
      if (qs[0]) await shot(p, role, "Teste", qs[0]);
    }
  }
  await ctx.close();
}
await org("prof@demo.test", "professor", [["Gestão da escola", "/o/escola-demo/gestao"]]);
await org("aluno1@demo.test", "aluno", []);
async function personal(email, role) {
  const [ctx, p] = await login(email);
  for (const [t, u] of [["Painel", "/app"], ["Tarefas", "/app/tarefas"], ["Agenda", "/app/agenda"], ["Disciplinas", "/app/disciplinas"], ["Estúdio", "/app/estudio"], ["Estudar", "/app/estudar"], ["Planeador de exame", "/app/estudar/planeador"], ["Foco", "/app/estudar/foco"], ["Comunicação", "/app/comunicacao"], ["Tutor", "/app/tutor"], ["Notificações", "/app/notificacoes"], ["Definições", "/app/definicoes"]]) await shot(p, role, t, u);
  await p.goto(B + "/app/estudio"); const d = await p.$$eval(`a[href^="/app/estudio/"]`, a => a.map(x => x.getAttribute("href")).filter(h => /estudio\/[0-9a-f-]{36}$/.test(h)));
  if (d[0]) { await shot(p, role, "Editor de nota", d[0]); await shot(p, role, "Apresentação", d[0] + "/apresentar"); }
  await p.goto(B + "/app/disciplinas"); const s = await p.$$eval(`a[href^="/app/disciplinas/"]`, a => a.map(x => x.getAttribute("href")).filter(h => /disciplinas\/[0-9a-f-]{36}$/.test(h)));
  if (s[0]) await shot(p, role, "Disciplina pessoal", s[0]);
  await ctx.close();
}
await personal("indep@demo.test", "estudante-independente");
{ const [ctx, p] = await login("encarregado@demo.test"); await shot(p, "encarregado", "Vista de família", "/o/escola-demo/familia"); await ctx.close(); }
{ const [ctx, p] = await login("vazio@demo.test"); await shot(p, "conta-nova", "Painel de conta nova (arranque guiado)", "/app"); await ctx.close(); }
await b.close();
import("node:fs").then(fs => fs.writeFileSync(out + "/index.json", JSON.stringify(list, null, 1)));
console.log(list.length, "capturas");
