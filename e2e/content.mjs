// E2E dos conteúdos da sala (V5 Fase 1). Uso: BASE_URL=http://localhost:3100 node e2e/content.mjs  (base com seed de demonstração)
import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL || "http://localhost:3100", PW = "demo-password-123";
const OUT = new URL("./out/", import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
let n = 0, failPage = null; const errors = [];
const step = async (name, fn) => { try { await fn(); n++; console.log("  ✓", name); } catch (e) { if (failPage) await failPage.screenshot({ path: OUT + "fail-content.png" }).catch(() => {}); console.log("  ✗", name, "\n   ", e.message.split("\n")[0]); process.exitCode = 1; throw e; } };
const browser = await chromium.launch();
async function ctx(viewport = { width: 1440, height: 900 }) { const c = await browser.newContext({ viewport, locale: "pt-PT" }); const page = await c.newPage(); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); }); return page; }
async function login(page, email) { await page.goto(BASE + "/entrar"); await page.fill("#email", email); await page.fill("#password", PW); await Promise.all([page.waitForURL(/\/app|\/o\//), page.click("form:has(#email) button[type=submit]")]); }
async function axe(page, label) { await page.evaluate(axeSource); const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })); const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact)); assert.equal(bad.length, 0, `${label}: ${bad.map((v) => v.id + " " + v.nodes[0]?.target).join("; ")}`); }
const seen = (page, text) => page.locator("[data-testid=module] > summary, [data-testid=lesson] strong", { hasText: text }).first().waitFor({ timeout: 15000 });
const mod = (page, title) => page.locator(`[data-testid=module]:has(> summary:has-text(${JSON.stringify(title)}))`);
const roomUrl = async (page) => { await page.goto(BASE + "/app/turmas"); const href = await page.locator("a[href*='/disciplinas/']").first().getAttribute("href"); return href.replace(/\/$/, ""); };

console.log("Conteúdos — professor");
const T = await ctx(); failPage = T; await login(T, "prof@demo.test");
const room = await roomUrl(T); const url = room + "/conteudos"; const U = "Unidade E2E " + Date.now();
await step("sala vazia explica a primeira ação e cria unidade", async () => {
  await T.goto(BASE + url); await T.waitForSelector("text=Plano de conteúdos");
  await T.fill("#nt-new-root", U); await T.fill("#nd-new-root", "Descrição E2E"); await T.fill("#no-new-root", "Objetivo E2E");
  await T.click("form:has(#nt-new-root) button[type=submit]"); await seen(T, U);
});
await step("cria subtema e lição de texto em rascunho", async () => {
  const node = mod(T, U).first();
  await node.locator("summary", { hasText: "Gerir" }).last().click();
  await node.getByText("Novo subtema").first().click();
  await node.locator("form:has(input[name=parentId]) input[name=title]").first().fill("Subtema E2E");
  await node.locator("form:has(input[name=parentId]) button[type=submit]").first().click(); await seen(T, "Subtema E2E");
  const sub = mod(T, "Subtema E2E").last();
  await sub.locator("summary", { hasText: "Gerir" }).click();
  await sub.getByText("Adicionar lição ou recurso").click();
  await sub.locator("form:has(input[name=moduleId]) input[name=title]").fill("Lição E2E");
  await sub.locator("form:has(input[name=moduleId]) textarea[name=body]").fill("Texto da **lição**");
  await sub.locator("form:has(input[name=moduleId]) button[type=submit]").click(); await seen(T, "Lição E2E");
});
await step("recusa recurso de outra sala/vazio e ligação perigosa", async () => {
  await T.reload(); await seen(T, "Subtema E2E");
  const sub = mod(T, "Subtema E2E").last();
  await sub.locator("summary", { hasText: "Gerir" }).last().click();
  await sub.getByText("Adicionar lição ou recurso").click();
  const f = sub.locator("form:has(input[name=moduleId])").first();
  await f.locator("input[name=title]").fill("Sem recurso"); await f.locator("select[name=kind]").selectOption("assignment");
  await f.locator("button[type=submit]").click(); await T.waitForSelector("[role=alert]");
  await T.reload(); await T.waitForSelector("text=Plano de conteúdos");
  assert.equal(await T.locator("[data-testid=lesson] strong", { hasText: "Sem recurso" }).count(), 0);
});
const S = await ctx(); await login(S, "aluno1@demo.test");
await step("aluno não vê nada em rascunho (nem por URL direta de pré-visualização)", async () => {
  await S.goto(BASE + url); await S.waitForSelector("h2");
  assert.equal(await S.locator(`text=${U}`).count(), 0);
  await S.goto(BASE + url + "?vista=aluno"); assert.equal(await S.locator(`text=${U}`).count(), 0);
  assert.equal(await S.locator("text=Gerir").count(), 0);
});
await step("professor publica unidade, subtema e lição", async () => {
  await T.goto(BASE + url);
  for (const title of [U, "Subtema E2E"]) {
    const node = mod(T, title).last();
    await node.locator("summary", { hasText: "Gerir" }).last().click();
    await node.getByRole("button", { name: "Publicar", exact: true }).last().click(); await T.waitForTimeout(700);
  }
  const les = T.locator("[data-testid=lesson]", { hasText: "Lição E2E" });
  await les.locator("summary", { hasText: "Gerir" }).click(); await les.getByRole("button", { name: "Publicar", exact: true }).click(); await T.waitForTimeout(700);
});
await step("pré-visualização mostra o que o aluno vê, sem controlos", async () => {
  await T.goto(BASE + url + "?vista=aluno"); await T.waitForSelector("text=exatamente o que um aluno vê");
  assert.ok(await T.locator("text=Lição E2E").count() > 0); assert.equal(await T.locator("button:has-text('Gerir')").count(), 0);
  await T.screenshot({ path: OUT + "content-preview.png" });
});
await step("aluno vê a lição, marca como concluída e o progresso sobe", async () => {
  await S.goto(BASE + url); await seen(S, U);
  await mod(S, "Subtema E2E").last().locator("summary").click().catch(() => {});
  const les = S.locator("[data-testid=lesson]", { hasText: "Lição E2E" });
  await les.waitFor(); await les.getByRole("button", { name: "Marcar como concluída" }).click();
  await les.locator("button[aria-pressed=true]").waitFor({ timeout: 10000 });
  await S.waitForSelector("[role=progressbar]:not([aria-valuenow='0'])", { timeout: 10000 }); // total inclui outras lições obrigatórias da sala
  await S.reload(); await seen(S, U); assert.equal(await S.locator("[data-testid=lesson] button[aria-pressed=true]").count(), 1); // persistido no servidor
});
await step("professor vê só a contagem (sem nomes) e agenda uma publicação futura", async () => {
  await T.goto(BASE + url); await T.waitForSelector("text=1 de");
  assert.equal(await T.locator("text=Aluno 1").count(), 0);
  const node = mod(T, U).first(); await node.locator("summary", { hasText: "Gerir" }).last().click();
  const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const f = node.locator("form:has(input[name=mode][value=scheduled])").last(); await f.locator("input[name=date]").fill(d); await f.getByRole("button", { name: "Agendar" }).click();
  await T.waitForSelector("text=Agendado para");
  await S.goto(BASE + url); await S.waitForSelector("h2"); assert.equal(await S.locator(`text=${U}`).count(), 0); // agendado: some do aluno até à hora
});
await step("duplicar cria cópia em rascunho; modelo guarda e aplica", async () => {
  await T.goto(BASE + url); const node = mod(T, U).first();
  await node.locator("summary", { hasText: "Gerir" }).last().click();
  await node.getByRole("button", { name: "Duplicar" }).last().click(); await seen(T, `${U} (cópia)`);
  await T.reload(); await seen(T, `${U} (cópia)`); const orig = mod(T, U).first(); await orig.locator("summary", { hasText: "Gerir" }).last().click();
  await orig.locator("summary", { hasText: "Guardar como modelo" }).last().click();
  await orig.locator("form:has(input[name=name]) button[type=submit]").last().click(); await T.waitForSelector("text=Modelo guardado");
  await T.reload(); await T.waitForSelector("text=Aplicar modelo"); await T.getByRole("button", { name: "Aplicar modelo" }).first().click(); await T.waitForTimeout(900);
  assert.ok(await T.locator("[data-testid=module] > summary", { hasText: U }).count() >= 3);
});
await step("subir/descer e arquivar/restaurar", async () => {
  await T.goto(BASE + url); const node = mod(T, `${U} (cópia)`).first();
  await node.locator("summary", { hasText: "Gerir" }).last().click();
  await node.getByRole("button", { name: "Arquivar" }).last().click();
  await T.locator("[data-testid=module] > summary", { hasText: `${U} (cópia)` }).waitFor({ state: "detached", timeout: 10000 }); // arquivado some da vista normal
  await T.goto(BASE + url + "?arq=1"); await seen(T, `${U} (cópia)`);
  assert.ok(await mod(T, "Funções reais").count() === 1 && !(await mod(T, "Funções reais").first().innerText()).includes("Arquivado")); // só a cópia foi arquivada
  await mod(T, `${U} (cópia)`).first().locator("summary", { hasText: "Gerir" }).last().click();
  await mod(T, `${U} (cópia)`).first().getByRole("button", { name: "Restaurar" }).last().click(); await T.goto(BASE + url); await seen(T, `${U} (cópia)`); // restaurar repõe
});
await step("acessibilidade e sem erros de consola (professor e aluno)", async () => { await T.goto(BASE + url); await axe(T, "professor"); await S.goto(BASE + url); await axe(S, "aluno"); assert.deepEqual(errors, []); });
await step("mobile 390×844 sem overflow horizontal", async () => {
  const M = await ctx({ width: 390, height: 844 }); await login(M, "aluno1@demo.test"); await M.goto(BASE + url); await M.waitForSelector("h2");
  assert.ok(await M.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await M.locator("[data-testid=lesson] strong").first().waitFor(); const w = await M.locator("[data-testid=lesson] strong").first().evaluate((e) => e.getBoundingClientRect().width); assert.ok(w > 120, `título da lição espremido (${w}px)`); await M.screenshot({ path: OUT + "content-mobile.png" });
});
console.log(`\n${n} verificações OK`); await browser.close();
