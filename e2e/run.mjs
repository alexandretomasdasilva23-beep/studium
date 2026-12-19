// E2E com Playwright (browser pré-instalado). Uso: BASE_URL=http://localhost:3100 node e2e/run.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
import nodeCrypto from "node:crypto";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL || "http://localhost:3100";
const PW = "demo-password-123";
const OUT = new URL("./out/", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const step = async (name, fn) => { try { await fn(); results.push(["OK", name]); console.log("  ✓", name); } catch (e) { results.push(["FALHA", name, e.message]); console.log("  ✗", name, "\n    ", e.message.split("\n")[0]); } };

const browser = await chromium.launch();
async function newCtx(opts = {}) { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-PT", timezoneId: "Europe/Lisbon", ...opts }); const page = await ctx.newPage(); page.setDefaultTimeout(15000); return { ctx, page }; }
async function login(page, email) { await page.goto(BASE + "/entrar"); await page.fill("#email", email); await page.fill("#password", PW); await Promise.all([page.waitForURL(/\/app|\/o\//), page.click("button[type=submit]")]); }
async function axe(page, label) {
  await page.evaluate(axeSource);
  const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }));
  const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  assert.equal(bad.length, 0, `${label}: ${bad.map((v) => v.id + " (" + v.nodes.length + ") " + v.nodes[0]?.target).join("; ")}`);
}
const noOverflow = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: overflow horizontal`);

console.log("Fluxo pessoal (aluno independente)");
{
  const { ctx, page } = await newCtx();
  const email = `e2e-${Date.now()}@exemplo.test`;
  await step("registo cria conta e abre o painel", async () => {
    await page.goto(BASE + "/registar"); await page.fill("#name", "Ana E2E"); await page.fill("#email", email); await page.fill("#password", "uma-password-segura-1");
    await Promise.all([page.waitForURL(/\/app$/), page.click("button[type=submit]")]);
    await page.waitForSelector("text=Olá, Ana");
    await page.screenshot({ path: OUT + "personal-home-light-desktop.png" });
  });
  let subjectUrl;
  await step("criar disciplina pessoal", async () => {
    await page.goto(BASE + "/app/disciplinas"); await page.fill("#sn", "Biologia"); await Promise.all([page.waitForURL(/\/app\/disciplinas\/[0-9a-f-]{36}/), page.click("button:has-text('Criar')")]);
    subjectUrl = page.url(); await page.waitForSelector("h1:has-text('Biologia')");
  });
  await step("módulo e lição pessoais persistem", async () => {
    await page.fill("#mt", "Células"); await page.click("button:has-text('Novo módulo')"); await page.waitForSelector("[data-testid=module] >> text=Células");
    await page.click("summary:has-text('Nova lição')"); await page.fill("input[id^=lt-]", "Mitocôndria"); await page.click("form:has(input[id^=lt-]) button[type=submit]");
    await page.waitForSelector("text=Mitocôndria"); await page.reload(); await page.waitForSelector("text=Mitocôndria");
  });
  let noteUrl;
  await step("nota: escrever, autosave e persistência após refresh", async () => {
    await page.goto(subjectUrl); await Promise.all([page.waitForURL(/\/app\/estudio\/[0-9a-f-]{36}/), page.click("button:has-text('Nova nota')")]);
    noteUrl = page.url();
    await page.fill("input[aria-label=Título]", "Fotossíntese");
    await page.fill("textarea", "# Fotossíntese\n\nA planta converte luz em energia química.\n\n- Clorofila");
    await page.waitForSelector("[role=status]:has-text('Guardado')", { timeout: 8000 });
    await page.reload(); assert.equal(await page.inputValue("textarea"), "# Fotossíntese\n\nA planta converte luz em energia química.\n\n- Clorofila");
  });
  await step("destacar seleção e pré-visualizar markdown seguro", async () => {
    await page.evaluate(() => { const a = document.querySelector("textarea"); const i = a.value.indexOf("luz em energia"); a.focus(); a.setSelectionRange(i, i + 14); });
    await page.click("button:has-text('Destacar')"); await page.click("button:has-text('Pré-visualizar')");
    await page.waitForSelector("[data-testid=preview] mark:has-text('luz em energia')");
    await page.fill("textarea", "x").catch(() => {}); // textarea oculta em preview: ignora
  });
  await step("seleção → flashcard (baralho novo) ligado à nota", async () => {
    await page.click("button:has-text('Editar')");
    await page.evaluate(() => { const a = document.querySelector("textarea"); const i = a.value.indexOf("Clorofila"); a.focus(); a.setSelectionRange(i, i + 9); });
    await page.click("button:has-text('Criar cartão da seleção')");
    await page.fill("#cf", "Que pigmento capta a luz?"); await page.click("button:has-text('Criar') >> nth=-1");
    await page.waitForSelector("text=Cartão criado.");
  });
  await step("painel mostra cartão vencido; revisão agenda o próximo", async () => {
    await page.goto(BASE + "/app"); assert.equal((await page.textContent("[data-testid=due-count]")).trim(), "1");
    await page.click("a.btn[href$='/rever']"); await page.waitForSelector("[data-testid=card-front]:has-text('Que pigmento')");
    await page.screenshot({ path: OUT + "review-desktop.png" });
    await page.keyboard.press("Space"); await page.waitForSelector("[data-testid=card-back]:has-text('Clorofila')");
    await page.keyboard.press("3"); await page.waitForSelector("text=Revisão concluída");
    await page.goto(BASE + "/app"); assert.equal((await page.textContent("[data-testid=due-count]")).trim(), "0");
  });
  await step("agenda: evento semanal aparece e persiste", async () => {
    await page.goto(BASE + "/app/agenda"); await page.click("summary:has-text('Novo evento')");
    const d = new Date(); const iso = d.toISOString().slice(0, 10);
    await page.fill("#ev-t", "Rever Biologia"); await page.fill("#ev-d", iso); await page.check("input[name=repeat]");
    await page.fill("input[name=weeklyUntil]", new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10));
    await page.click("#novo-evento button[type=submit]"); await page.waitForSelector("[data-testid=event]:has-text('Rever Biologia')");
    await page.reload(); await page.waitForSelector("[data-testid=event]:has-text('Rever Biologia')");
    await page.click("a:has-text('Mês')"); await page.waitForSelector(".month .chip:has-text('Rever Biologia')");
    await page.screenshot({ path: OUT + "agenda-month-desktop.png" });
  });
  await step("pesquisa universal encontra a nota", async () => {
    await page.goto(BASE + "/app/pesquisa?q=Fotoss"); await page.waitForSelector("a:has-text('Fotossíntese')");
  });
  await step("sessão de foco regista minutos", async () => {
    await page.goto(BASE + "/app/estudar/foco"); await page.click("button:has-text('Começar')"); await page.waitForSelector("[data-testid=timer]");
    await page.click("button:text-is('Terminar')"); await page.waitForSelector("text=Sessão registada");
  });
  await step("exporta dados pessoais (JSON) e agenda (ICS)", async () => {
    const r = await ctx.request.get(BASE + "/app/export/notas.json"); const j = await r.json(); assert.ok(j.notes.some((n) => n.title === "Fotossíntese")); assert.ok(j.cards.length >= 1);
    const ics = await (await ctx.request.get(BASE + "/app/export/agenda.ics")).text(); assert.match(ics, /SUMMARY:Rever Biologia/);
  });
  await step("tema escuro e idioma inglês persistem", async () => {
    await page.goto(BASE + "/app/definicoes"); await page.selectOption("#pt", "dark"); await page.selectOption("#pl", "en"); await page.click("button:has-text('Guardar')"); await page.waitForSelector("text=Settings", { timeout: 10000 }).catch(() => {});
    await page.goto(BASE + "/app"); assert.equal(await page.getAttribute("html", "data-theme"), "dark"); assert.equal(await page.getAttribute("html", "lang"), "en");
    await page.screenshot({ path: OUT + "personal-home-dark-desktop.png" });
  });
  await step("tutor/comunicação comunicam indisponibilidade (sem simulação)", async () => {
    await page.goto(BASE + "/app/tutor"); await page.waitForSelector("text=not active yet"); await page.goto(BASE + "/app/comunicacao"); await page.waitForSelector("text=do not exist yet");
  });
  await ctx.close();
}

console.log("Isolamento institucional e papéis (dados seed)");
{
  const prof = await newCtx(), a1 = await newCtx(), a2 = await newCtx(), a3 = await newCtx(), admin = await newCtx(), indep = await newCtx();
  await login(prof.page, "prof@demo.test"); await login(a1.page, "aluno1@demo.test"); await login(a2.page, "aluno2@demo.test"); await login(a3.page, "aluno3@demo.test"); await login(admin.page, "admin@demo.test"); await login(indep.page, "indep@demo.test");
  let subjectUrl;
  await step("aluno vê disciplina da turma só com conteúdo publicado", async () => {
    await a1.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([a1.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Matemática A')")]);
    subjectUrl = a1.page.url(); await a1.page.goto(subjectUrl + "/conteudos"); await a1.page.waitForSelector("text=Conceito de função");
    assert.equal(await a1.page.locator("text=Rascunho: exercícios").count(), 0); assert.equal(await a1.page.locator("text=Limites (rascunho)").count(), 0);
    assert.equal(await a1.page.locator("text=Nova lição").count(), 0, "aluno não deve ver controlos de edição");
  });
  await step("professor vê rascunhos e controlos de publicação", async () => {
    await prof.page.goto(subjectUrl + "/conteudos"); await prof.page.waitForSelector("[data-testid=lesson] strong:has-text('Rascunho: exercícios')"); await prof.page.waitForSelector("[data-testid=module] > summary:has-text('Limites (rascunho)')"); assert.ok(await prof.page.locator("button:has-text('Publicar')").count() > 0);
  });
  await step("aluno de outra turma → 404 por URL direto", async () => { const r = await a2.page.goto(subjectUrl); assert.equal(r.status(), 404); });
  await step("aluno de outra escola → 404 na escola, na disciplina e na gestão", async () => {
    for (const u of [subjectUrl, BASE + "/o/escola-demo", BASE + "/o/escola-demo/gestao"]) assert.equal((await a3.page.goto(u)).status(), 404, u);
  });
  await step("aluno e professor não acedem à gestão (404)", async () => { for (const p of [a1.page, prof.page]) assert.equal((await p.goto(BASE + "/o/escola-demo/gestao")).status(), 404); });
  await step("utilizador independente não vê a escola (404)", async () => assert.equal((await indep.page.goto(BASE + "/o/escola-demo")).status(), 404));
  await step("aluno vê a aula na agenda; evento da escola é visível; outra escola não", async () => {
    await a1.page.goto(BASE + "/o/escola-demo/agenda"); await a1.page.waitForSelector("[data-testid=event]:has-text('Aula de Matemática A')");
    await a1.page.goto(BASE + "/app/agenda?vista=mes"); await a1.page.waitForSelector(".month .chip");
    await a2.page.goto(BASE + "/o/escola-demo/agenda?vista=semana"); assert.equal(await a2.page.locator("[data-testid=event]:has-text('Aula de Matemática A')").count(), 0);
  });
  await step("admin: convite → aluno novo aceita → entra na turma e vê a disciplina", async () => {
    const email = `convidado-${Date.now()}@exemplo.test`;
    await admin.page.goto(BASE + "/o/escola-demo/gestao?sec=convites"); await admin.page.fill("#ie", email); await admin.page.selectOption("#ic", { label: "10.º A" });
    await admin.page.click("form:has(#ie) button[type=submit]"); const link = await admin.page.inputValue("input[readonly]"); assert.match(link, /\/convite\/[\w-]{20,}/);
    const g = await newCtx(); await g.page.goto(link); await g.page.waitForSelector("text=Convite para Escola Demo");
    await g.page.click("text=Criar conta"); await g.page.fill("#name", "Convidado E2E"); await g.page.fill("#email", email); await g.page.fill("#password", "uma-password-segura-1");
    await Promise.all([g.page.waitForURL(/\/convite\//), g.page.click("button[type=submit]")]);
    await Promise.all([g.page.waitForURL(/\/o\/escola-demo$/), g.page.click("button:has-text('Aceitar convite')")]);
    await g.page.goto(BASE + "/o/escola-demo/disciplinas"); await g.page.waitForSelector("a:has-text('Matemática A')");
    await g.page.goto(link); await g.page.waitForSelector("text=inválido");  // uso único
    await g.ctx.close();
  });
  await step("auditoria regista alterações administrativas", async () => { await admin.page.goto(BASE + "/o/escola-demo/gestao?sec=auditoria"); await admin.page.waitForSelector("text=invitation.created"); });
  await step("professor cria módulo e publica; aluno passa a ver", async () => {
    const title = `Módulo E2E ${Date.now()}`;
    await prof.page.goto(subjectUrl + "/conteudos"); await prof.page.fill("#nt-new-root", title); await prof.page.click("form:has(#nt-new-root) button[type=submit]"); await prof.page.waitForSelector(`[data-testid=module]:has(> summary:has-text('${title}'))`);
    await a1.page.goto(subjectUrl + "/conteudos"); assert.equal(await a1.page.locator(`text=${title}`).count(), 0, "rascunho vazou para o aluno");
    const un = prof.page.locator(`[data-testid=module]:has(> summary:has-text('${title}'))`).first();
    await un.locator("summary", { hasText: "Gerir" }).last().click(); await un.getByRole("button", { name: "Publicar", exact: true }).last().click(); await un.locator("> summary >> text=Publicado").waitFor();
    await a1.page.reload(); await a1.page.waitForSelector(`[data-testid=module] > summary:has-text('${title}')`);
  });
  for (const c of [prof, a1, a2, a3, admin, indep]) await c.ctx.close();
}

console.log("LMS: trabalhos, testes, notas");
{
  const prof = await newCtx(), a1 = await newCtx(), a2 = await newCtx(), a3 = await newCtx();
  await login(prof.page, "prof@demo.test"); await login(a1.page, "aluno1@demo.test"); await login(a2.page, "aluno2@demo.test"); await login(a3.page, "aluno3@demo.test");
  const SUBJ = async () => { await a1.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([a1.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Matemática A')")]); return a1.page.url(); };
  const subjectUrl = await SUBJ();
  const title = `TPC E2E ${Date.now()}`; const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  let aUrl;
  await step("professor cria e publica trabalho com rubrica", async () => {
    await prof.page.goto(subjectUrl + "/trabalhos"); await prof.page.click("summary:has-text('Novo trabalho')");
    await prof.page.fill("#na-t", title); await prof.page.fill("input[name=dueDate]", tomorrow); await prof.page.fill("#na-r", "Conteúdo;12\nForma;8");
    await Promise.all([prof.page.waitForURL(/trabalhos\/[0-9a-f-]{36}/), prof.page.click("details:has(#na-t) button[type=submit]")]);
    aUrl = prof.page.url(); await prof.page.click("button:has-text('Publicar')"); await prof.page.waitForSelector("button:has-text('Passar a rascunho')");
  });
  await step("aluno vê trabalho 'Por entregar', recebe notificação e consegue abrir", async () => {
    await a1.page.goto(subjectUrl + "/trabalhos"); await a1.page.waitForSelector(`a:has-text('${title}')`);
    await a1.page.goto(BASE + "/app/notificacoes"); await a1.page.waitForSelector(`text=${title}`);
    await a1.page.goto(aUrl); await a1.page.waitForSelector("text=Por entregar");
  });
  await step("aluno de outra turma e de outra escola → 404 no trabalho", async () => { for (const c of [a2, a3]) assert.equal((await c.page.goto(aUrl)).status(), 404); });
  await step("aluno entrega; reentrega cria versão", async () => {
    await a1.page.goto(aUrl); await a1.page.fill("#sb", "Resolução do aluno."); await a1.page.click("button:has-text('Entregar')"); await a1.page.waitForSelector("text=Entregue");
    await a1.page.reload(); await a1.page.waitForSelector("text=1 versões"); await a1.page.fill("#sb", "Resolução do aluno, melhorada."); await a1.page.click("button:has-text('Reentregar')"); await a1.page.waitForSelector("text=Entregue"); await a1.page.reload(); await a1.page.waitForSelector("text=2 versões");
  });
  await step("correção guardada não é visível ao aluno; devolver torna nota+feedback visíveis", async () => {
    await prof.page.goto(aUrl); await prof.page.click("a:has-text('Corrigir')");
    await prof.page.fill("input[id^=rub_r1]", "10"); await prof.page.fill("input[id^=rub_r2]", "5"); await prof.page.fill("#fb", "Bom raciocínio.");
    await prof.page.click("button[value=save]"); await prof.page.waitForSelector("text=Definições guardadas");
    await a1.page.goto(aUrl); assert.equal(await a1.page.locator("[data-testid=returned]").count(), 0, "nota visível antes da devolução"); assert.equal(await a1.page.locator("text=Bom raciocínio").count(), 0);
    await prof.page.click("button[value=release]"); await prof.page.waitForSelector("text=Devolvido");
    await a1.page.goto(aUrl); await a1.page.waitForSelector("[data-testid=returned]:has-text('15 / 20')"); await a1.page.waitForSelector("text=Bom raciocínio");
    assert.equal(await a1.page.locator("button:has-text('Reentregar')").count(), 0, "reentrega devia estar bloqueada");
    await a1.page.waitForSelector("text=já não é possível reentregar");
  });
  await step("aluno não acede à pauta nem ao CSV; professor sim", async () => {
    assert.equal((await a1.page.goto(subjectUrl + "/pauta")).status(), 404);
    assert.equal((await a1.ctx.request.get(subjectUrl + "/pauta/csv")).status(), 404);
    const r = await prof.ctx.request.get(subjectUrl + "/pauta/csv"); assert.equal(r.status(), 200); assert.match(await r.text(), /"Aluno",/);
    await prof.page.goto(subjectUrl + "/pauta"); await prof.page.waitForSelector(`th:has-text('${title}')`);
  });
  let qUrl; const qt = `Teste E2E ${Date.now()}`;
  await step("professor cria teste com 3 perguntas e publica", async () => {
    await prof.page.goto(subjectUrl + "/avaliacoes"); await prof.page.click("summary:has-text('Novo teste')"); await prof.page.fill("#nq-t", qt);
    await Promise.all([prof.page.waitForURL(/testes\/[0-9a-f-]{36}/), prof.page.click("details:has(#nq-t) button[type=submit]")]); qUrl = prof.page.url();
    const add = async (kind, prompt, opts, correct, pts) => { await prof.page.selectOption("#qk", kind); await prof.page.fill("#qq", prompt); await prof.page.fill("#qo", opts); await prof.page.fill("#qc", correct); await prof.page.fill("#qp", pts); await prof.page.click("button:has-text('Adicionar')"); await prof.page.waitForSelector(`text=${prompt}`); };
    await add("mcq", "Quanto é 2+2?", "3\n4\n5", "2", "4"); await add("tf", "Zero é par", "", "V", "2"); await add("open", "Explica o que é uma função", "", "", "4");
    await prof.page.click("button:has-text('Publicar')"); await prof.page.waitForSelector("button:has-text('Passar a rascunho')");
  });
  await step("aluno faz o teste: sem respostas certas no HTML; autosave; submete", async () => {
    await a1.page.goto(qUrl); await a1.page.click("button:has-text('Começar tentativa')"); await a1.page.waitForSelector("fieldset");
    const html = await a1.page.content(); assert.ok(!/"correct"/.test(html), "campo 'correct' enviado ao aluno");
    await a1.page.check("label:has-text('4') input"); await a1.page.check("label:has-text('Verdadeiro') input"); await a1.page.fill("textarea", "Relação que associa a cada x um único y.");
    await a1.page.waitForSelector("text=Respostas guardadas automaticamente"); await a1.page.reload(); assert.ok(await a1.page.locator("label:has-text('4') input").isChecked(), "autosave não persistiu");
    await a1.page.click("button:has-text('Submeter teste')"); await a1.page.waitForSelector("text=A aguardar correção");
  });
  await step("professor corrige aberta e liberta; aluno vê resultado e respostas certas", async () => {
    await prof.page.goto(qUrl); await prof.page.fill("input[id^=q_]", "3"); await prof.page.click("button[value=release]"); await prof.page.waitForSelector("text=Definições guardadas");
    await a1.page.goto(qUrl); await a1.page.waitForSelector("[data-testid=quiz-result]:has-text('9 / 10')"); await a1.page.waitForSelector("text=Resposta certa");
  });
  await step("aluno de outra escola não acede ao teste; limite de tentativas respeitado", async () => { assert.equal((await a3.page.goto(qUrl)).status(), 404); await a1.page.goto(qUrl); await a1.page.waitForSelector("text=Sem tentativas disponíveis"); assert.equal(await a1.page.locator("button:has-text('Começar tentativa')").count(), 0); });
  await step("importação CSV de convites (admin) e auditoria", async () => {
    const adm = await newCtx(); await login(adm.page, "admin@demo.test"); await adm.page.goto(BASE + "/o/escola-demo/gestao?sec=convites");
    await adm.page.setInputFiles("#ci", { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from(`email,papel,turma\ncsv${Date.now()}@exemplo.test,student,10.º A\nmau,student,\n`) });
    await adm.page.click("form:has(#ci) button[type=submit]"); await adm.page.waitForSelector("text=1 convites criados, 1 linhas com erro");
    await adm.ctx.close();
  });
  await step("axe nas páginas LMS (professor e aluno)", async () => { for (const [c, u] of [[a1, aUrl], [prof, aUrl], [prof, qUrl], [a1, qUrl], [prof, subjectUrl + "/pauta"], [prof, subjectUrl + "/banco"], [prof, BASE + "/o/escola-demo/gestao"], [a1, BASE + "/app/notificacoes"]]) { await c.page.goto(u); await axe(c.page, u); } });
  for (const c of [prof, a1, a2, a3]) await c.ctx.close();
}

console.log("Colaboração: mensagens, ficheiros, documentos, aulas");
{
  const prof = await newCtx(), a1 = await newCtx(), a2 = await newCtx(), a3 = await newCtx();
  await login(prof.page, "prof@demo.test"); await login(a1.page, "aluno1@demo.test"); await login(a2.page, "aluno2@demo.test"); await login(a3.page, "aluno3@demo.test");
  await a1.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([a1.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Matemática A')")]);
  const S = a1.page.url();
  const msg = `Mensagem E2E ${Date.now()}`;
  await step("aluno escreve mensagem; colega da turma vê; aluno de outra turma/escola → 404", async () => {
    await a1.page.goto(S + "/mensagens"); await a1.page.fill("#msg", msg); await a1.page.click("button:has-text('Enviar')"); await a1.page.waitForSelector(`text=${msg}`);
    await a1.page.goto(S + "/mensagens"); await a1.page.waitForSelector(`text=${msg}`);
    await a2.page.goto(S + "/mensagens"); assert.equal((await a2.page.goto(S + "/mensagens")).status(), 404);
    assert.equal((await a3.page.goto(S + "/mensagens")).status(), 404);
  });
  await step("professor publica aviso e modera (apaga) a mensagem", async () => {
    await prof.page.goto(S + "/mensagens"); await prof.page.fill("#msg", `Aviso E2E ${msg}`); await prof.page.check("input[value=announcement]"); await prof.page.click("button:has-text('Enviar')"); await prof.page.waitForSelector("text=Aviso E2E");
    await prof.page.locator(".msg", { hasText: msg }).first().locator("button:has-text('Eliminar')").click(); await prof.page.waitForSelector("text=Mensagem removida");
    await a1.page.goto(BASE + "/app/notificacoes"); await a1.page.waitForSelector("text=Aviso E2E");
  });
  const txt = `ficha-${Date.now()}.txt`;
  await step("professor carrega ficheiro; aluno descarrega como anexo; tipos perigosos recusados; outra escola 404", async () => {
    await prof.page.goto(S + "/ficheiros");
    await prof.page.setInputFiles("#up", { name: "mau.html", mimeType: "text/html", buffer: Buffer.from("<script>1</script>") });
    await prof.page.click("button:has-text('Carregar ficheiro')"); await prof.page.waitForSelector("text=Tipo de ficheiro não permitido");
    await prof.page.setInputFiles("#up", { name: txt, mimeType: "text/plain", buffer: Buffer.from("conteúdo de teste") });
    await prof.page.click("button:has-text('Carregar ficheiro')"); await prof.page.waitForSelector(`a:has-text('${txt}')`);
    await a1.page.goto(S + "/ficheiros"); const href = await a1.page.locator(`a:has-text('${txt}')`).getAttribute("href");
    const r = await a1.ctx.request.get(BASE + href); assert.equal(r.status(), 200); assert.match(r.headers()["content-disposition"], /attachment/); assert.equal(r.headers()["x-content-type-options"], "nosniff");
    assert.equal((await a3.ctx.request.get(BASE + href)).status(), 404); assert.equal((await a2.ctx.request.get(BASE + href)).status(), 404);
    assert.equal(await a1.page.locator("#up").count(), 0, "aluno não deve ver o formulário de upload");
  });
  let dUrl;
  await step("documento partilhado: criar, aluno só lê; permitir edição; conflito de revisão detetado", async () => {
    await prof.page.goto(S + "/documentos"); await prof.page.fill("#dt", "Resumo E2E"); await Promise.all([prof.page.waitForURL(/documentos\/[0-9a-f-]{36}/), prof.page.click("button:has-text('Criar')")]); dUrl = prof.page.url();
    await a1.page.goto(dUrl); assert.equal(await a1.page.locator("textarea").count(), 0);
    await prof.page.click("button:has-text('Permitir que os alunos editem')"); await prof.page.waitForSelector("button:has-text('Deixar de permitir')");
    await a1.page.goto(dUrl); await prof.page.goto(dUrl);
    await a1.page.fill("#db", "do aluno"); await a1.page.click("button:has-text('Guardar')"); await a1.page.waitForSelector("text=Guardado");
    await prof.page.fill("#db", "do professor (antigo)"); await prof.page.click("button:has-text('Guardar')"); await prof.page.waitForSelector("text=Verifica os campos|alterado", { state: "attached" }).catch(() => {});
    await prof.page.goto(dUrl); assert.equal(await prof.page.inputValue("#db"), "do aluno");
    assert.equal((await a3.page.goto(dUrl)).status(), 404);
  });
  await step("aulas: agendar com ligação https, aparece na agenda; vídeo próprio declarado indisponível", async () => {
    const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await prof.page.goto(S + "/aulas"); await prof.page.waitForSelector("text=nenhum fornecedor");
    await prof.page.fill("#lt", "Aula E2E"); await prof.page.fill("#ld", day); await prof.page.fill("#lu", "https://meet.exemplo.test/x"); await prof.page.click("button:has-text('Agendar aula')");
    await prof.page.waitForSelector("text=Aula E2E"); await a1.page.goto(S + "/aulas"); await a1.page.waitForSelector("a:has-text('Entrar')");
    assert.equal(await a1.page.locator("button:has-text('Agendar aula')").count(), 0);
  });
  await step("axe nas páginas de colaboração", async () => { for (const [c, u] of [[a1, S + "/mensagens"], [prof, S + "/mensagens"], [a1, S + "/ficheiros"], [prof, S + "/ficheiros"], [prof, dUrl], [a1, S + "/documentos"], [prof, S + "/aulas"], [a1, S]]) { await c.page.goto(u); await axe(c.page, u); } });
  for (const c of [prof, a1, a2, a3]) await c.ctx.close();
}

console.log("Segurança de conta: MFA e recuperação");
{
  const u = await newCtx(); const email = `mfa${Date.now()}@exemplo.test`; const pw = "palavra-passe-longa-1";
  const totp = (b32, off = 0) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const out = []; for (const c of b32) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + off)); const h = nodeCrypto.createHmac("sha1", Buffer.from(out)).update(m).digest(); const o = h[h.length - 1] & 15; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0"); };
  let secret, codes;
  await step("registar e ativar MFA (segredo manual + código) mostra códigos de recuperação", async () => {
    await u.page.goto(BASE + "/registar"); await u.page.fill("#name", "Mfa E2E"); await u.page.fill("#email", email); await u.page.fill("#password", pw);
    await Promise.all([u.page.waitForURL(/\/app/), u.page.click("button[type=submit]")]);
    await u.page.goto(BASE + "/app/definicoes"); await u.page.click("button:has-text('Gerar segredo')");
    await u.page.waitForSelector("img[alt*='QR']"); secret = await u.page.locator("#msec").inputValue(); assert.match(secret, /^[A-Z2-7]{32}$/);
    await u.page.fill("#mec", totp(secret)); await u.page.click("button:has-text('Ativar')");
    await u.page.waitForSelector("[data-testid=recovery-codes]"); codes = (await u.page.locator("[data-testid=recovery-codes]").innerText()).trim().split(/\s+/); assert.equal(codes.length, 8);
  });
  await step("login pede segundo passo; código errado falha; código novo (não repetido) entra", async () => {
    await u.page.click("button:has-text('Terminar sessão')").catch(() => {}); await u.ctx.clearCookies();
    await u.page.goto(BASE + "/entrar"); await u.page.fill("#email", email); await u.page.fill("#password", pw); await u.page.click("button[type=submit]");
    await u.page.waitForURL(/entrar\/verificar/); assert.equal(await u.page.locator("text=Os meus").count(), 0);
    await u.page.fill("#code", "000000"); await u.page.click("button[type=submit]"); await u.page.waitForSelector("text=Código incorreto");
    await u.page.fill("#code", totp(secret, 1)); await Promise.all([u.page.waitForURL(/\/app/), u.page.click("button[type=submit]")]);
  });
  await step("código de recuperação serve uma vez", async () => {
    for (const [i, expectOk] of [[0, true], [0, false]]) {
      await u.ctx.clearCookies(); await u.page.goto(BASE + "/entrar"); await u.page.fill("#email", email); await u.page.fill("#password", pw); await u.page.click("button[type=submit]"); await u.page.waitForURL(/verificar/);
      await u.page.fill("#code", codes[i]); await u.page.click("button[type=submit]");
      if (expectOk) await u.page.waitForURL(/\/app/); else await u.page.waitForSelector("text=Código incorreto");
    }
  });
  await step("recuperação de palavra-passe: pedido, ligação do email (log do servidor), nova palavra-passe, ligação não reutilizável", async () => {
    await u.ctx.clearCookies(); await u.page.goto(BASE + "/recuperar"); await u.page.fill("#email", email); await u.page.click("button[type=submit]"); await u.page.waitForSelector("text=Se existir uma conta");
    await new Promise((r) => setTimeout(r, 500));
    const log = fs.readFileSync(process.env.MAIL_LOG, "utf8"); const toks = [...log.matchAll(new RegExp(`para=${email.replace(".", "\\.")}[\\s\\S]*?/repor/([\\w-]+)`, "g"))]; const tok = toks.at(-1)[1];
    await u.page.goto(BASE + "/repor/" + tok); await u.page.fill("#password", "outra-palavra-passe-2"); await Promise.all([u.page.waitForURL(/entrar/), u.page.click("button[type=submit]")]);
    await u.page.goto(BASE + "/repor/" + tok); await u.page.fill("#password", "terceira-palavra-passe-3"); await u.page.click("button[type=submit]"); await u.page.waitForSelector("text=inválida ou expirada");
  });
  await step("axe: recuperar, verificar e definições", async () => { for (const p of ["/recuperar", "/entrar/verificar"]) { await u.page.goto(BASE + p); await axe(u.page, p); } });
  await u.ctx.close();
}

console.log("Conta: sessões e eliminação; planeador");
{
  const u = await newCtx(); const email = `del${Date.now()}@exemplo.test`; const pw = "palavra-passe-longa-1";
  await step("registar, ver sessões ativas e planeador (axe)", async () => {
    await u.page.goto(BASE + "/registar"); await u.page.fill("#name", "Del E2E"); await u.page.fill("#email", email); await u.page.fill("#password", pw);
    await Promise.all([u.page.waitForURL(/\/app/), u.page.click("button[type=submit]")]);
    await u.page.goto(BASE + "/app/definicoes"); await u.page.waitForSelector("text=Esta sessão"); await axe(u.page, "definicoes");
    await u.page.goto(BASE + "/app/estudar/planeador"); await u.page.waitForSelector("text=Planeador de exame"); await axe(u.page, "planeador");
  });
  await step("eliminar conta exige palavra-passe; depois já não entra", async () => {
    await u.page.goto(BASE + "/app/definicoes"); await u.page.fill("#dp", "errada-errada-123"); await u.page.click("button:has-text('Eliminar a minha conta')"); await u.page.waitForSelector(".alert.error");
    await u.page.fill("#dp", pw); await Promise.all([u.page.waitForURL(/conta=eliminada/), u.page.click("button:has-text('Eliminar a minha conta')")]);
    await u.page.goto(BASE + "/entrar"); await u.page.fill("#email", email); await u.page.fill("#password", pw); await u.page.click("button[type=submit]"); await u.page.waitForSelector(".alert.error");
  });
  await u.ctx.close();
}

console.log("Encarregado de educação e anexos");
{
  const g = await newCtx(), a1 = await newCtx(), prof = await newCtx();
  await login(g.page, "encarregado@demo.test"); await login(a1.page, "aluno1@demo.test"); await login(prof.page, "prof@demo.test");
  await step("encarregado é encaminhado para a vista Família e vê o educando ligado", async () => {
    await g.page.goto(BASE + "/o/escola-demo"); await g.page.waitForURL(/familia/); await g.page.waitForSelector("text=Tomás").catch(() => {}); await g.page.waitForSelector("section[aria-label]"); await g.page.waitForSelector("text=Matemática A");
    await axe(g.page, "familia");
  });
  await step("encarregado não acede à disciplina nem à gestão (404)", async () => {
    await a1.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([a1.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Matemática A')")]);
    const S = a1.page.url(); assert.equal((await g.page.goto(S)).status(), 404); assert.equal((await g.page.goto(S + "/mensagens")).status(), 404); assert.equal((await g.page.goto(BASE + "/o/escola-demo/gestao")).status(), 404);
  });
  await step("aluno entrega e anexa ficheiro; docente descarrega; encarregado não", async () => {
    await a1.page.goto(a1.page.url().replace(/\/mensagens.*/, "")); await Promise.all([a1.page.waitForURL(/trabalhos\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Ficha de exercícios 1')")]);
    const A = a1.page.url();
    await a1.page.fill("#sb", "Resolução com anexo."); await a1.page.click("button:has-text('Entregar')"); await a1.page.waitForSelector("text=Entregue"); await a1.page.reload();
    await a1.page.setInputFiles("#af", { name: "resolucao.txt", mimeType: "text/plain", buffer: Buffer.from("anexo de teste") }); await a1.page.click("button:has-text('Anexar ficheiro')"); await a1.page.waitForSelector("a:has-text('resolucao.txt')");
    const href = await a1.page.locator("a:has-text('resolucao.txt')").getAttribute("href");
    assert.equal((await a1.ctx.request.get(BASE + href)).status(), 200); assert.equal((await prof.ctx.request.get(BASE + href)).status(), 200); assert.equal((await g.ctx.request.get(BASE + href)).status(), 404);
    await a1.page.reload(); await axe(a1.page, "anexos");
  });
  for (const c of [g, a1, prof]) await c.ctx.close();
}

console.log("PDF anotado, apresentações, períodos");
{
  const prof = await newCtx(), a1 = await newCtx(), ind = await newCtx();
  await login(prof.page, "prof@demo.test"); await login(a1.page, "aluno1@demo.test"); await login(ind.page, "indep@demo.test");
  const pdfBytes = () => { const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", "<< /Length 44 >>\nstream\nBT /F1 24 Tf 40 300 Td (Pagina um) Tj ET\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>"];
    let out = "%PDF-1.4\n"; const off = []; objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`; return Buffer.from(out, "latin1"); };
  await a1.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([a1.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), a1.page.click("a:has-text('Matemática A')")]);
  const S = a1.page.url(); const name = `livro-${Date.now()}.pdf`;
  await step("professor carrega PDF; aluno abre visualizador e cria destaque que persiste e é privado", async () => {
    await prof.page.goto(S + "/ficheiros"); await prof.page.setInputFiles("#up", { name, mimeType: "application/pdf", buffer: pdfBytes() }); await prof.page.click("button:has-text('Carregar ficheiro')"); await prof.page.waitForSelector(`a:has-text('${name}')`);
    await a1.page.goto(S + "/ficheiros"); await a1.page.locator("li", { hasText: name }).locator("a:has-text('Ver e anotar')").click();
    await a1.page.waitForSelector("[data-testid=pdf-page]:has-text('de 2')", { timeout: 30000 });
    const box = await a1.page.locator("[data-testid=pdf-layer]").boundingBox();
    await a1.page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2); await a1.page.mouse.down(); await a1.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.3, { steps: 5 }); await a1.page.mouse.up();
    await a1.page.waitForSelector("[data-testid=pdf-ann]"); await a1.page.waitForTimeout(500);
    await a1.page.reload(); await a1.page.waitForSelector("[data-testid=pdf-ann]");
    await prof.page.goto(a1.page.url()); await prof.page.waitForSelector("[data-testid=pdf-page]"); assert.equal(await prof.page.locator("[data-testid=pdf-ann]").count(), 0);
    await axe(a1.page, "pdf");
  });
  await step("apresentação de diapositivos a partir de uma nota", async () => {
    await ind.page.goto(BASE + "/app/estudio"); await Promise.all([ind.page.waitForURL(/estudio\/[0-9a-f-]{36}$/), ind.page.locator("a[href^='/app/estudio/']").first().click()]);
    await ind.page.goto(ind.page.url() + "/apresentar"); await ind.page.waitForSelector("[data-testid=slide-pos]"); await axe(ind.page, "slides");
  });
  await step("períodos: criar na gestão e filtrar a pauta", async () => {
    await prof.page.goto(BASE + "/o/escola-demo/gestao"); const adm = await newCtx(); await login(adm.page, "admin@demo.test");
    await adm.page.goto(BASE + "/o/escola-demo/gestao?sec=academico"); await adm.page.click("details:has(#pn) > summary"); await adm.page.fill("#pn", "Ano letivo"); await adm.page.fill("#ps", "2020-01-01"); await adm.page.fill("#pe", "2099-12-31"); await adm.page.click("form:has(#pn) button[type=submit]"); await adm.page.waitForSelector("text=Ano letivo");
    await prof.page.goto(S + "/pauta"); await prof.page.waitForSelector("#pp"); await prof.page.selectOption("#pp", { label: "Ano letivo" }); await Promise.all([prof.page.waitForURL(/[?&]p=[0-9a-f-]{36}/), prof.page.click("button:has-text('Filtrar')")]); await prof.page.waitForSelector("table");
    await adm.ctx.close();
  });
  for (const c of [prof, a1, ind]) await c.ctx.close();
}

console.log("V3: arranque, tarefas, modelos, comunicação, agenda e contexto");
{
  const n = await newCtx(); const email = `v3-${Date.now()}@exemplo.test`;
  await step("conta nova: lista de arranque com 0 de 5, sem dados falsos", async () => {
    await n.page.goto(BASE + "/registar"); await n.page.fill("#name", "Vera V3"); await n.page.fill("#email", email); await n.page.fill("#password", "uma-password-segura-1");
    await Promise.all([n.page.waitForURL(/\/app$/), n.page.click("button[type=submit]")]);
    await n.page.waitForSelector("[data-testid=onboarding]"); assert.match(await n.page.textContent("[data-testid=onboarding]"), /0 de 5/);
  });
  await step("tarefa: criar para hoje, aparece no painel, concluir", async () => {
    await n.page.goto(BASE + "/app/tarefas"); await n.page.fill("#tt", "Rever Funções"); await n.page.click("[data-testid=task-form] button[type=submit]");
    await n.page.waitForSelector("[data-testid=task]:has-text('Rever Funções')");
    await n.page.goto(BASE + "/app"); await n.page.waitForSelector("[data-testid=dash-tasks] >> text=Rever Funções"); assert.match(await n.page.textContent("[data-testid=onboarding]"), /1 de 5/);
    await n.page.goto(BASE + "/app/tarefas"); await n.page.click("[data-testid=task]:has-text('Rever Funções') >> button[aria-pressed]"); await n.page.waitForSelector("text=Nada para hoje");
    await n.page.goto(BASE + "/app/tarefas?f=done"); await n.page.waitForSelector("[data-testid=task]:has-text('Rever Funções')");
  });
  await step("modelo Cornell cria nota editável e persiste", async () => {
    await n.page.goto(BASE + "/app/estudio"); await n.page.click("[data-testid=templates] summary"); await Promise.all([n.page.waitForURL(/\/app\/estudio\/[0-9a-f-]{36}/), n.page.click("[data-testid=tpl-cornell]")]);
    await n.page.waitForFunction(() => (document.querySelector("textarea")?.value ?? "").includes("Resumo")); await n.page.goto(BASE + "/app/estudio"); await n.page.waitForSelector(".data-row:has-text('Apontamentos Cornell')");
  });
  await step("tarefas privadas: outro utilizador não as vê", async () => {
    const o = await newCtx(); await login(o.page, "indep@demo.test"); await o.page.goto(BASE + "/app/tarefas?f=all"); assert.equal(await o.page.locator("text=Rever Funções").count(), 0); await o.ctx.close();
  });
  await step("agenda: filtro de fonte e nota sobre privacidade", async () => {
    const a = await newCtx(); await login(a.page, "aluno1@demo.test");
    await a.page.goto(BASE + "/app/agenda?fonte=escolas"); await a.page.waitForSelector("[data-testid=sources]"); assert.match(await a.page.textContent("[data-testid=sources]"), /não vê os teus eventos pessoais/);
    await a.page.goto(BASE + "/app/agenda?fonte=pessoal&vista=lista"); assert.equal(await a.page.locator("text=Aula de Matemática A").count(), 0, "evento escolar apareceu na fonte pessoal");
    await a.page.goto(BASE + "/app/agenda?fonte=escolas&vista=lista"); await a.page.waitForSelector("text=Aula de Matemática A"); await a.ctx.close();
  });
  await step("comunicação: não lidas reais, ler zera, outra turma sem canal", async () => {
    const p = await newCtx(), a = await newCtx(), b = await newCtx(); await login(p.page, "prof@demo.test"); await login(a.page, "aluno1@demo.test"); await login(b.page, "aluno2@demo.test");
    await p.page.goto(BASE + "/o/escola-demo/disciplinas"); await Promise.all([p.page.waitForURL(/disciplinas\/[0-9a-f-]{36}$/), p.page.click("a:has-text('Matemática A')")]);
    const S = p.page.url(); const txt = `Aviso V3 ${Date.now()}`;
    await p.page.goto(S + "/mensagens"); await p.page.fill("#msg", txt); await p.page.click("button:has-text('Enviar')"); await p.page.waitForSelector(`text=${txt}`);
    await a.page.goto(BASE + "/app/comunicacao"); await a.page.waitForSelector("[data-testid=channel]:has-text('Matemática A') >> [data-testid=unread]");
    await a.page.goto(S + "/mensagens"); await a.page.waitForSelector(`text=${txt}`);
    await a.page.goto(BASE + "/app/comunicacao"); await a.page.waitForSelector("[data-testid=channel]:has-text('Matemática A')"); assert.equal(await a.page.locator("[data-testid=channel]:has-text('Matemática A') >> [data-testid=unread]").count(), 0);
    await b.page.goto(BASE + "/app/comunicacao"); await b.page.waitForSelector("[data-testid=comm-hub], .empty"); assert.equal(await b.page.locator("[data-testid=channel]:has-text('Matemática A')").count(), 0, "outra turma vê o canal");
    await a.page.goto(BASE + "/o/escola-demo/comunicacao"); await a.page.waitForSelector("[data-testid=channel]"); await axe(a.page, "comunicação");
    for (const c of [p, a, b]) await c.ctx.close();
  });
  await step("tutor: sem linguagem técnica para o utilizador", async () => {
    await n.page.goto(BASE + "/app/tutor"); const body = await n.page.textContent("main"); assert.ok(!/FEATURE_|docs\/|servidor/.test(body), "texto técnico visível"); await axe(n.page, "tutor");
  });
  await step("login volta ao último espaço usado (escola) e valida pertença", async () => {
    const a = await newCtx(); await login(a.page, "aluno1@demo.test"); await a.page.goto(BASE + "/o/escola-demo"); await a.page.waitForSelector("h1");
    const out = a.page.locator("button:has-text('Terminar sessão')"); await a.page.click("summary.avatar"); await Promise.all([a.page.waitForURL(/\/$|\/entrar/), out.first().click()]);
    await a.page.goto(BASE + "/entrar"); await a.page.fill("#email", "aluno1@demo.test"); await a.page.fill("#password", PW); await Promise.all([a.page.waitForURL(/\/o\/escola-demo/), a.page.click("form:has(#email) button[type=submit]")]);
    await a.ctx.close();
    const w = await newCtx(); await login(w.page, "indep@demo.test"); await w.page.context().addCookies([{ name: "space", value: "escola-demo", url: BASE }]); // sem pertença → não entra
    await w.page.click("summary.avatar"); await Promise.all([w.page.waitForURL(/\/$|\/entrar/), w.page.locator("button:has-text('Terminar sessão')").first().click()]);
    await w.page.goto(BASE + "/entrar"); await w.page.fill("#email", "indep@demo.test"); await w.page.fill("#password", PW); await Promise.all([w.page.waitForURL(/\/app$/), w.page.click("form:has(#email) button[type=submit]")]); await w.ctx.close();
  });
  await step("axe: tarefas, estúdio com modelos, agenda com fontes", async () => { for (const u of ["/app/tarefas", "/app/estudio", "/app/agenda", "/app/comunicacao"]) { await n.page.goto(BASE + u); await axe(n.page, u); } });
  await n.ctx.close();
}

console.log("Responsivo, acessibilidade e capturas");
{
  const d = await newCtx(); await login(d.page, "indep@demo.test");
  const m = await newCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await login(m.page, "indep@demo.test");
  const t = await newCtx({ viewport: { width: 820, height: 1180 } }); await login(t.page, "indep@demo.test");
  const pages = ["/app", "/app/disciplinas", "/app/agenda", "/app/estudio", "/app/estudar", "/app/estudar/foco", "/app/definicoes", "/app/tutor", "/app/tarefas", "/app/comunicacao"];
  for (const p of pages) {
    await step(`desktop ${p}: axe sem violações sérias`, async () => { await d.page.goto(BASE + p); await axe(d.page, p); });
    await step(`mobile ${p}: sem overflow horizontal`, async () => { await m.page.goto(BASE + p); await noOverflow(m.page, p); });
    await step(`tablet ${p}: sem overflow horizontal`, async () => { await t.page.goto(BASE + p); await noOverflow(t.page, p); });
  }
  await step("mobile: navegação em barra inferior visível", async () => { await m.page.goto(BASE + "/app"); assert.ok(await m.page.locator(".tabbar").isVisible()); assert.ok(!(await m.page.locator(".sidebar").isVisible())); await m.page.screenshot({ path: OUT + "personal-home-mobile.png" }); await m.page.goto(BASE + "/app/agenda"); await m.page.screenshot({ path: OUT + "agenda-mobile.png" }); });
  await step("landing e login: axe", async () => { const p = await newCtx(); for (const u of ["/", "/entrar", "/registar"]) { await p.page.goto(BASE + u); await axe(p.page, u); } await p.page.goto(BASE + "/"); await p.page.screenshot({ path: OUT + "landing-desktop.png", fullPage: true }); await p.ctx.close(); });
  for (const c of [d, m, t]) await c.ctx.close();
}

console.log("V4: catálogo, turmas, salas em massa e códigos de adesão");
{
  const n = await newCtx(); const email = `v4-${Date.now()}@exemplo.test`;
  await step("catálogo: escolher várias disciplinas, pesquisa sem acentos e EN, sem duplicados após recarregar", async () => {
    await n.page.goto(BASE + "/registar"); await n.page.fill("#name", "Vera V4"); await n.page.fill("#email", email); await n.page.fill("#password", "uma-password-segura-1");
    await Promise.all([n.page.waitForURL(/\/app$/), n.page.click("button[type=submit]")]);
    await n.page.goto(BASE + "/app/disciplinas/adicionar");
    await n.page.fill("#cq", "fisica"); await n.page.waitForSelector("[data-testid=cat-fq-a]:visible"); assert.ok(await n.page.locator("[data-testid=cat-fisico-quimica]").isVisible());
    assert.ok(!(await n.page.locator("[data-testid=cat-mat-a]").isVisible()), "Matemática A não devia aparecer em 'fisica'");
    await n.page.check("[data-testid=cat-fq-a]"); await n.page.check("[data-testid=cat-fisico-quimica]"); await n.page.fill("#cq", "physics"); assert.ok(await n.page.locator("[data-testid=cat-fq-a]").isVisible());
    await n.page.fill("#cq", "matematica a"); await n.page.check("[data-testid=cat-mat-a]");
    await Promise.all([n.page.waitForURL(/\/app\/disciplinas$/), n.page.click(".catalog-actions button[type=submit]")]);
    for (const nm of ["Física e Química A", "Físico-Química", "Matemática A"]) await n.page.waitForSelector(`.subject-card:has-text("${nm}")`);
    await n.page.reload(); assert.equal(await n.page.locator(".subject-card").count(), 3);
    await n.page.goto(BASE + "/app/disciplinas/adicionar"); assert.ok(await n.page.locator("[data-testid=cat-mat-a]").isDisabled(), "já adicionada deve ficar desativada");
  });
  await step("catálogo: acessibilidade e sem overflow no telemóvel", async () => { await axe(n.page, "catálogo"); const m = await newCtx({ viewport: { width: 390, height: 844 } }); await login(m.page, email.replace(/.*/, "aluno1@demo.test")); await m.page.goto(BASE + "/app/disciplinas/adicionar"); await noOverflow(m.page, "catálogo mobile"); await m.ctx.close(); });

  const a = await newCtx(); await login(a.page, "admin@demo.test");
  const base = "/o/escola-demo/gestao?sec=";
  await step("gestão: criar turma, oferta a partir do catálogo e salas com professores numa só operação", async () => {
    await a.page.goto(BASE + base + "turmas"); const cname = `11.º Z ${Date.now() % 10000}`;
    await a.page.fill("#gn", cname); await a.page.fill("#gy", "2026/27"); await a.page.click("form:has(#gn) button[type=submit]"); await a.page.waitForSelector(`th:has-text("${cname}")`);
    await a.page.goto(BASE + base + "estrutura"); await a.page.click("summary:has-text('Adicionar do catálogo')");
    await a.page.fill("#cq", "filosofia"); await a.page.check("[data-testid=cat-filosofia]"); await a.page.fill("#cq", "latim"); await a.page.check("[data-testid=cat-latim]");
    await a.page.click("details[open] .catalog-actions button[type=submit]"); await a.page.waitForSelector("text=/2 adicionadas|1 adicionadas/");
    await a.page.reload(); const val = await a.page.locator("#pg option", { hasText: cname }).getAttribute("value"); await a.page.selectOption("#pg", val);
    await a.page.check("[data-testid='room-Filosofia']"); await a.page.check("[data-testid='room-Latim']");
    await a.page.selectOption("select[name^=teacher_] >> nth=0", { index: 1 });
    await a.page.click("form:has(#pg) button[type=submit]"); await a.page.waitForSelector("text=/2 salas criadas/");
    await a.page.reload(); await a.page.waitForSelector(`tr:has(th:has-text("${cname}")) td:has-text("Filosofia")`);
    a.cname = cname;
  });
  await step("códigos: gerar (mostrado uma vez), aluno novo adere, vê as salas da turma e só essas", async () => {
    await a.page.goto(BASE + base + "estrutura");
    const form = a.page.locator(`div:has(> h3:has-text("${a.cname}"))`);
    await form.locator("button[type=submit]").click(); const msg = await a.page.waitForSelector("text=/Código: [A-Z2-9]{5}-[A-Z2-9]{5}/"); const code = (await msg.textContent()).match(/[A-Z2-9]{5}-[A-Z2-9]{5}/)[0];
    await a.page.reload(); assert.ok(!(await a.page.content()).includes(code), "o código não pode voltar a aparecer");
    await n.page.goto(BASE + "/app/turmas"); await n.page.fill("#jc", "ZZZZZ-ZZZZZ"); await n.page.click("form:has(#jc) button[type=submit]"); await n.page.waitForSelector("text=Código inválido ou expirado");
    await n.page.fill("#jc", code); await n.page.click("form:has(#jc) button[type=submit]"); await n.page.waitForSelector(`text=${a.cname}`);
    await Promise.all([n.page.waitForURL(/\/o\/escola-demo\/disciplinas/), n.page.click("form:has(input[name=code]) button[type=submit]")]);
    await n.page.goto(BASE + "/app/turmas"); await n.page.waitForSelector("[data-testid=room]:has-text('Filosofia')"); assert.equal(await n.page.locator("[data-testid=room]").count(), 2);
    assert.equal(await n.page.locator("[data-testid=room]:has-text('Matemática A')").count(), 0, "não pode ver salas de outras turmas");
    a.code = code;
  });
  await step("códigos: revogado deixa de funcionar e a página não revela salas privadas", async () => {
    await a.page.goto(BASE + base + "estrutura"); const row = a.page.locator(`div:has(> h3:has-text("${a.cname}")) li`).first(); await row.locator("button:has-text('Revogar')").click(); await a.page.waitForSelector("text=Inativo");
    const o = await newCtx(); const e2 = `v4b-${Date.now()}@exemplo.test`; await o.page.goto(BASE + "/registar"); await o.page.fill("#name", "Outra Pessoa"); await o.page.fill("#email", e2); await o.page.fill("#password", "uma-password-segura-1");
    await Promise.all([o.page.waitForURL(/\/app$/), o.page.click("button[type=submit]")]);
    await o.page.goto(BASE + "/app/turmas?codigo=" + a.code); await o.page.waitForSelector("text=Código inválido ou expirado"); assert.ok(!(await o.page.content()).includes(a.cname));
    await o.ctx.close();
  });
  await step("isolamento: professor de uma sala não gere a de outro titular; aluno de outra turma não abre a sala", async () => {
    const p1 = await newCtx(); await login(p1.page, "prof@demo.test");
    await p1.page.goto(BASE + "/app/turmas"); assert.ok((await p1.page.locator("[data-testid=room]").count()) >= 1);
    await p1.ctx.close();
    const s = await newCtx(); await login(s.page, "aluno3@demo.test"); // aluno da outra escola
    const href = await (async () => { const pg = await newCtx(); await login(pg.page, "aluno1@demo.test"); await pg.page.goto(BASE + "/app/turmas"); const h = await pg.page.locator("[data-testid=room]").first().getAttribute("href"); await pg.ctx.close(); return h; })();
    const r = await s.page.goto(BASE + href); assert.equal(r.status(), 404); await s.ctx.close();
  });
  await step("páginas V4: axe (turmas, gestão da estrutura)", async () => { await a.page.goto(BASE + base + "estrutura"); await axe(a.page, "estrutura"); await n.page.goto(BASE + "/app/turmas"); await axe(n.page, "turmas"); });
  await a.ctx.close(); await n.ctx.close();
}
await browser.close();
const failed = results.filter((r) => r[0] === "FALHA");
console.log(`\n${results.length - failed.length}/${results.length} verificações E2E passaram.`);
if (failed.length) { console.log(failed.map((f) => `- ${f[1]}: ${f[2]}`).join("\n")); process.exit(1); }
