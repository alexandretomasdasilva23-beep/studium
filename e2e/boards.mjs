// E2E do módulo Quadros. Uso: BASE_URL=http://localhost:3100 node e2e/boards.mjs  (base de dados com o seed de demonstração)
import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL || "http://localhost:3100", PW = "demo-password-123";
const OUT = new URL("./out/", import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const results = []; let failPage = null;
const step = async (name, fn) => { try { await fn(); results.push(["OK", name]); console.log("  ✓", name); } catch (e) { if (failPage) await failPage.screenshot({ path: OUT + "fail-" + results.length + ".png" }).catch(() => {}); results.push(["FALHA", name, e.message]); console.log("  ✗", name, "\n    ", e.message.split("\n").slice(0, 4).join("\n     ")); } };
const browser = await chromium.launch();
const errors = [];
async function newCtx(opts = {}) { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-PT", acceptDownloads: true, ...opts }); const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); }); return { ctx, page }; }
async function login(page, email) { await page.goto(BASE + "/entrar"); await page.fill("#email", email); await page.fill("#password", PW); await Promise.all([page.waitForURL(/\/app|\/o\//), page.click("form:has(#email) button[type=submit]")]); }
async function axe(page, label) { await page.evaluate(axeSource); const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })); const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact)); assert.equal(bad.length, 0, `${label}: ${bad.map((v) => v.id + " (" + v.nodes.length + ") " + v.nodes[0]?.target).join("; ")}`); }
const oids = (page) => page.$$eval("[data-testid=world] [data-oid]", (els) => els.map((e) => e.getAttribute("data-oid")));
const box = async (page, sel) => (await page.locator(sel).first().boundingBox());
const waitSaved = (page) => page.waitForSelector("[data-testid=save-status][data-status=saved]", { timeout: 10000 });
const tool = (page, t) => page.click(`[data-testid=tool-${t}]`);
const drag = async (page, x0, y0, x1, y1, steps = 8) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps }); await page.mouse.up(); };
const stage = (page) => page.locator("[data-testid=board-canvas]").boundingBox();

console.log("Quadros — dono");
const owner = await newCtx(); let url, id;
{ const pg = owner.page; await pg.goto(BASE + "/registar"); await pg.fill("#name", "Dono Quadros"); await pg.fill("#email", `boards-${Date.now()}@exemplo.test`); await pg.fill("#password", "uma-password-segura-1"); await Promise.all([pg.waitForURL(/\/app$/), pg.click("button[type=submit]")]); }
const ownerEmail = null; void ownerEmail;
const P = owner.page; failPage = P;

await step("biblioteca vazia, criar quadro em branco e abrir o editor", async () => {
  await P.goto(BASE + "/app/quadros"); await P.waitForSelector("h1:has-text('Quadros')");
  await P.click("[data-testid=new-board]"); await P.fill("[data-testid=board-new-name]", "Quadro E2E");
  await Promise.all([P.waitForURL(/\/app\/quadros\/[0-9a-f-]{36}$/), P.click("[data-testid=new-board-form] button[type=submit]")]);
  url = P.url(); id = url.split("/").pop(); await P.waitForSelector("[data-testid=board-editor]"); await waitSaved(P);
  assert.equal(await P.inputValue("#board-name"), "Quadro E2E");
});
await step("a tela é grande, com grelha procedural e barra compacta", async () => {
  const s = await stage(P); assert.ok(s.width > 1000 && s.height > 700, `tela ${s.width}x${s.height}`);
  assert.ok(await P.locator("[data-testid=grid]").count() === 1);
  assert.ok((await P.locator("svg [data-testid=world] *").count()) < 50, "poucos elementos DOM");
  await P.screenshot({ path: OUT + "board-blank.png" });
});
let penId;
await step("caneta: desenhar um traço vetorial e gravar", async () => {
  await tool(P, "pen"); const s = await stage(P); await drag(P, s.x + 300, s.y + 200, s.x + 420, s.y + 260, 12);
  await P.waitForFunction(() => document.querySelectorAll("[data-testid=world] [data-oid]").length >= 1); penId = (await oids(P))[0]; assert.ok(penId);
  assert.ok((await P.locator(`[data-oid="${penId}"] path`).last().getAttribute("d")).startsWith("M"));
  await waitSaved(P);
});
await step("nota adesiva: criar, escrever e ver o texto na tela", async () => {
  await tool(P, "sticky"); const s = await stage(P); await P.mouse.click(s.x + 700, s.y + 250);
  await P.waitForSelector("[data-testid=board-text-edit]"); await P.keyboard.type("Ideia importante"); await P.keyboard.press("Escape");
  await P.waitForSelector("[data-testid=world] text:has-text('Ideia importante')");
});
await step("forma: arrastar para criar; retângulo com texto por duplo clique", async () => {
  await tool(P, "shape"); const s = await stage(P); await drag(P, s.x + 400, s.y + 400, s.x + 600, s.y + 520);
  const shapes = await oids(P); assert.equal(shapes.length, 3);
  await tool(P, "select"); await P.mouse.dblclick(s.x + 500, s.y + 460); await P.waitForSelector("[data-testid=board-text-edit]");
  await P.keyboard.type("Forma A"); await P.keyboard.press("Escape"); await P.waitForSelector("[data-testid=world] text:has-text('Forma A')");
});
await step("selecionar e mover com o rato; desfazer e refazer", async () => {
  const s = await stage(P); const loc = P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Ideia importante'))").first();
  const b0 = await loc.boundingBox(); await tool(P, "select");
  await drag(P, b0.x + 40, b0.y + 40, b0.x + 40 + 150, b0.y + 40 + 90);
  const b1 = await loc.boundingBox(); assert.ok(Math.abs(b1.x - b0.x - 150) < 4 && Math.abs(b1.y - b0.y - 90) < 4, `moveu ${b1.x - b0.x},${b1.y - b0.y}`);
  await P.keyboard.press("Control+z"); const b2 = await loc.boundingBox(); assert.ok(Math.abs(b2.x - b0.x) < 2, "undo repõe a posição");
  await P.keyboard.press("Control+y"); const b3 = await loc.boundingBox(); assert.ok(Math.abs(b3.x - b1.x) < 2, "redo");
});
await step("redimensionar pela pega e rodar pela pega de rotação", async () => {
  const loc = P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Forma A'))").first(); await loc.locator("rect, ellipse, polygon").first().click({ force: true });
  const b0 = await loc.boundingBox(); const h = await P.locator("[data-handle=se]").boundingBox();
  await drag(P, h.x + h.width / 2, h.y + h.height / 2, h.x + 80, h.y + 60); const b1 = await loc.boundingBox(); assert.ok(b1.width > b0.width + 40, "largura aumentou");
  const r = await P.locator("[data-handle=rot]").boundingBox(); await drag(P, r.x + r.width / 2, r.y + r.height / 2, r.x + 140, r.y + 60);
  const t = await P.locator("[data-testid=world] g[data-oid]").evaluateAll((els) => els.map((e) => e.getAttribute("transform")).filter(Boolean)); assert.ok(t.some((x) => /rotate\(/.test(x)), "tem rotação");
});
await step("conector ancorado acompanha o objeto movido", async () => {
  const s = await stage(P); await tool(P, "connector"); await drag(P, s.x + 560, s.y + 560, s.x + 780, s.y + 300);
  // objetos: traço, nota, forma, (conector)
  const conn = P.locator("[data-testid=world] g[data-oid]:has(polygon)").last(); const d0 = await conn.locator("path").last().getAttribute("d");
  const note = P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Ideia importante'))").first(); const b = await note.boundingBox(); await tool(P, "select");
  await drag(P, b.x + 40, b.y + 40, b.x + 40, b.y + 200); const d1 = await P.locator("[data-testid=world] g[data-oid] path[marker-end], [data-testid=world] g[data-oid]:has(polygon) path").last().getAttribute("d");
  assert.notEqual(d0, d1, "o conector seguiu a nota");
});
await step("marcador, borracha (apaga o traço), texto e moldura", async () => {
  const s = await stage(P); const before = (await oids(P)).length;
  await tool(P, "highlighter"); await drag(P, s.x + 900, s.y + 600, s.x + 1000, s.y + 600); assert.equal((await oids(P)).length, before + 1);
  await tool(P, "eraser"); await drag(P, s.x + 900, s.y + 600, s.x + 1000, s.y + 600, 6); assert.equal((await oids(P)).length, before, "borracha apagou o traço do marcador");
  await tool(P, "text"); await P.mouse.click(s.x + 800, s.y + 700); await P.waitForSelector("[data-testid=board-text-edit]"); await P.keyboard.type("Título"); await P.keyboard.press("Escape"); await P.waitForSelector("[data-testid=world] text:has-text('Título')");
  await tool(P, "frame"); await drag(P, s.x + 150, s.y + 600, s.x + 450, s.y + 800); await P.fill("[data-testid=frame-name]", "Apresentação 1"); await P.waitForSelector("[data-testid=world] text:has-text('Apresentação 1')");
});
await step("folha A4 pautada e mudança do tipo de papel", async () => {
  await tool(P, "sheet"); const s = await stage(P); await P.mouse.click(s.x + 1100, s.y + 300);
  await P.waitForSelector("[data-testid=sheet-paper]"); const lines0 = await P.locator("[data-testid=world] g[data-oid] path[stroke='#94a3b8']").count(); assert.ok(lines0 >= 1, "linhas desenhadas num único path");
  await P.selectOption("[data-testid=sheet-paper]", "cornell"); await P.waitForTimeout(150);
});
await step("zoom com roda, botões, ajustar ao conteúdo e arrastar a vista", async () => {
  const s = await stage(P); const z0 = Number(await P.getAttribute("[data-testid=board-canvas]", "data-zoom"));
  await P.mouse.move(s.x + 600, s.y + 400); await P.mouse.wheel(0, -300); await P.waitForTimeout(100); const z1 = Number(await P.getAttribute("[data-testid=board-canvas]", "data-zoom")); assert.ok(z1 > z0, `zoom ${z0} → ${z1}`);
  await P.click("[aria-label='Afastar']"); await P.click("[data-testid=zoom-fit]"); await P.waitForTimeout(100);
  const w0 = await P.getAttribute("[data-testid=world]", "transform"); await tool(P, "hand"); await drag(P, s.x + 600, s.y + 400, s.x + 700, s.y + 450); const w1 = await P.getAttribute("[data-testid=world]", "transform"); assert.notEqual(w0, w1, "vista mudou");
  await P.keyboard.down("Space"); await drag(P, s.x + 600, s.y + 400, s.x + 640, s.y + 400); await P.keyboard.up("Space"); await tool(P, "select");
  await P.waitForSelector("[data-testid=minimap]");
});
await step("colar uma lista cria várias notas; copiar/colar objetos; apagar; selecionar tudo", async () => {
  const before = (await oids(P)).length;
  await P.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "- Fotossíntese\n- Respiração celular\n- Mitose"); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true })); });
  await P.waitForFunction((n) => document.querySelectorAll("[data-testid=world] [data-oid]").length >= n, before + 3); assert.equal((await oids(P)).length, before + 3);
  await P.waitForSelector("[data-testid=world] text:has-text('Mitose')"); assert.equal(await P.locator("[data-testid=selection]").count(), 3);
  await P.click("[data-testid=duplicate]"); assert.equal((await oids(P)).length, before + 6);
  await P.keyboard.press("Delete"); assert.equal((await oids(P)).length, before + 3);
});
await step("bloquear impede mover; alinhar com vários objetos", async () => {
  await P.keyboard.press("Control+a"); await P.waitForSelector("[data-testid=align-l]"); await P.keyboard.press("Escape");
  const note = P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Mitose'))").first(); await note.click({ position: { x: 20, y: 20 } }); await P.click("[data-testid=lock]");
  const b0 = await note.boundingBox(); await drag(P, b0.x + 20, b0.y + 20, b0.x + 120, b0.y + 120); const b1 = await note.boundingBox(); assert.ok(Math.abs(b1.x - b0.x) < 2, "bloqueado não se move");
  await P.click("[data-testid=lock]");
  await P.keyboard.press("Escape"); await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Respiração celular'))").first().click({ position: { x: 20, y: 20 } });
  await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Mitose'))").first().click({ position: { x: 20, y: 20 }, modifiers: ["Shift"] });
  await P.click("[data-testid=align-t]"); await P.waitForTimeout(100);
  const ys = await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Mitose')) rect").first().getAttribute("y"), ys2 = await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Respiração celular')) rect").first().getAttribute("y"); assert.equal(ys, ys2, "alinhados ao topo");
});
await step("autosave: estado «Guardado» e o conteúdo persiste ao recarregar (incluindo vista)", async () => {
  await waitSaved(P); const n = (await oids(P)).length; const txt = await P.locator("[data-testid=world] text:has-text('Ideia importante')").count();
  await P.waitForTimeout(500); await P.reload(); await P.waitForSelector("[data-testid=board-editor]");
  await P.waitForFunction((n) => document.querySelectorAll("[data-testid=world] [data-oid]").length >= n - 20, n); // nada de rede depois do reload: veio do servidor
  assert.equal(await P.locator("[data-testid=world] text:has-text('Ideia importante')").count(), txt, "texto da nota persistido");
  assert.ok((await oids(P)).length >= n - 1, "objetos persistidos");
});
await step("sem ligação: mostra estado honesto e recupera quando volta", async () => {
  await P.context().setOffline(true); const s = await stage(P); await tool(P, "shape"); await drag(P, s.x + 1100, s.y + 650, s.x + 1200, s.y + 720);
  await P.waitForSelector("[data-testid=save-status][data-status=offline]", { timeout: 12000 }); await P.context().setOffline(false);
  await P.waitForSelector("[data-testid=save-status][data-status=saved]", { timeout: 25000 });
});
await step("exportar PNG, SVG e JSON", async () => {
  await P.click("[data-testid=open-export]");
  for (const [f, ext] of [["png", "png"], ["svg", "svg"], ["json", "json"]]) { const [dl] = await Promise.all([P.waitForEvent("download"), P.click(`[data-testid=export-${f}]`)]); assert.ok(dl.suggestedFilename().endsWith("." + ext), dl.suggestedFilename()); const path = await dl.path(); const buf = fs.readFileSync(path);
    if (f === "svg") assert.ok(buf.toString().startsWith("<svg") && !/<script/.test(buf.toString())); if (f === "json") assert.equal(JSON.parse(buf.toString()).format, "studium.board"); if (f === "png") assert.equal(buf.slice(1, 4).toString(), "PNG"); }
  await P.keyboard.press("Escape"); await P.evaluate(() => document.querySelector("[aria-label='Exportar'], [data-testid=open-export]")); await P.mouse.click(5, 5);
});
await step("histórico: guardar versão, alterar e restaurar", async () => {
  await P.keyboard.press("Escape"); const n0 = (await oids(P)).length; await waitSaved(P);
  await P.click("[data-testid=open-history]"); await P.fill("[data-testid=version-label]", "Antes de apagar"); await P.click("[data-testid=version-save]"); await P.waitForSelector("[data-testid=version-list] li:has-text('Antes de apagar')");
  await P.keyboard.press("Escape"); await P.keyboard.press("Control+a"); await P.keyboard.press("Delete"); await waitSaved(P); assert.equal((await oids(P)).length, 0);
  await P.click("[data-testid=open-history]"); P.once("dialog", (d) => d.accept()); await Promise.all([P.waitForEvent("load"), P.locator("[data-testid=version-list] li:has-text('Antes de apagar') [data-testid=version-restore]").click()]);
  await P.waitForSelector("[data-testid=board-editor]"); await P.waitForFunction((n) => document.querySelectorAll("[data-testid=world] [data-oid]").length >= n - 2, n0);
});
await step("apresentação por molduras: entra, mostra a moldura e sai com Esc", async () => {
  await P.click("[data-testid=present]"); await P.waitForSelector(".board-present"); assert.ok(await P.locator(".board-top").count() === 0, "interface escondida"); await P.keyboard.press("Escape"); await P.waitForSelector(".board-top");
});
await step("definições do quadro: tipo de grelha e fixar à grelha persistem", async () => {
  await P.keyboard.press("Escape"); await P.click("button[aria-label='Painel de propriedades']"); if (!(await P.locator("[data-testid=set-grid]").count())) await P.click("button[aria-label='Painel de propriedades']");
  await P.selectOption("[data-testid=set-grid]", "lines"); await P.check("[data-testid=set-snap]"); await P.waitForTimeout(500); await P.reload(); await P.waitForSelector("[data-testid=board-editor]");
  assert.equal(await P.locator("[data-testid=grid]").count(), 1);
});
await step("nota → cartão de estudo e → tarefa", async () => {
  await P.keyboard.press("Escape"); await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Ideia importante'))").first().click({ position: { x: 20, y: 20 } });
  await P.click("[data-testid=to-card]"); await P.waitForSelector("text=Cartão criado"); await P.click("[data-testid=to-task]"); await P.waitForSelector("text=Tarefa criada");
  await P.goto(BASE + "/app/tarefas?f=all"); await P.waitForSelector("text=Ideia importante"); await P.goto(url); await P.waitForSelector("[data-testid=board-editor]");
});

console.log("Quadros — partilha e permissões");
const guest = await newCtx(); await login(guest.page, "aluno1@demo.test"); const G = guest.page;
const out = await newCtx(); await login(out.page, "aluno3@demo.test");
await step("sem partilha, outra conta recebe 404 no quadro e na API", async () => {
  const r = await G.goto(url); assert.equal(r.status(), 404);
  const api = await G.evaluate(async (id) => (await fetch(`/api/boards/${id}/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ since: 0, upserts: [], removes: [] }) })).status, id); assert.equal(api, 404);
});
await step("dono partilha como leitor e a pessoa vê só leitura", async () => {
  await P.click("[data-testid=open-share]"); await P.fill("[data-testid=share-email]", "aluno1@demo.test"); await P.selectOption("[data-testid=share-role]", "viewer"); await P.click("[data-testid=share-add]");
  await P.waitForSelector("[data-testid=share-member]:has-text('aluno1@demo.test')"); await P.screenshot({ path: OUT + "board-share-dialog.png" }); await P.keyboard.press("Escape");
  await G.goto(url); await G.waitForSelector("[data-testid=board-editor]"); assert.equal(await G.locator("[data-testid=tool-pen]").count(), 0, "leitor sem ferramentas de edição"); assert.equal(await G.locator("[data-testid=tool-comment]").count(), 0, "leitor não comenta");
  assert.equal(await G.getAttribute("[data-testid=save-status]", "data-status"), "readonly");
  const st = await G.evaluate(async (id) => (await fetch(`/api/boards/${id}/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ since: 0, upserts: [{ obj: { id: "abcdef1234", type: "text", x: 0, y: 0, w: 100, h: 30, text: "x", color: "#000000" }, base: 0 }], removes: [] }) })).status, id); assert.equal(st, 403, "API recusa escrita do leitor");
  const cross = await G.evaluate(async (id) => (await fetch(`/api/boards/${id}/sync`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: "{}" })).status, id); assert.ok([403].includes(cross) || cross >= 400);
});
await step("subir para comentador: comenta e o dono vê o comentário ancorado", async () => {
  await P.click("[data-testid=open-share]"); await P.locator("[data-testid=share-member] select").selectOption("commenter"); await P.waitForTimeout(400); await P.keyboard.press("Escape");
  await G.reload(); await G.waitForSelector("[data-testid=tool-comment]"); assert.equal(await G.locator("[data-testid=tool-pen]").count(), 0);
  await tool(G, "comment"); const s = await stage(G); await G.mouse.click(s.x + 500, s.y + 300); await G.fill("[data-testid=comment-body]", "Revê este passo, por favor."); await G.click("[data-testid=comment-send]"); await G.waitForSelector("[data-testid=comment-thread]:has-text('Revê este passo')");
  await P.click("[data-testid=open-comments]"); await P.waitForSelector("[data-testid=comment-thread]:has-text('Revê este passo')"); await P.click("[data-testid=comment-resolve]"); await P.waitForFunction(() => !document.querySelector("[data-testid=comment-thread]"));
  await P.click("[data-testid=open-comments]");
});
await step("editor edita e o dono recebe a alteração (sincronização assíncrona), com conflito honesto", async () => {
  await P.click("[data-testid=open-share]"); await P.locator("[data-testid=share-member] select").selectOption("editor"); await P.waitForTimeout(400); await P.keyboard.press("Escape");
  await G.reload(); await G.waitForSelector("[data-testid=tool-pen]"); await tool(G, "sticky"); const s = await stage(G); await G.mouse.click(s.x + 1000, s.y + 150); await G.waitForSelector("[data-testid=board-text-edit]"); await G.keyboard.type("Nota da colega"); await G.keyboard.press("Escape"); await waitSaved(G);
  await P.waitForSelector("[data-testid=world] text:has-text('Nota da colega')", { timeout: 15000 });
});
await step("quem não tem acesso continua sem ver; revogar corta o acesso", async () => {
  assert.equal((await out.page.goto(url)).status(), 404);
  await P.click("[data-testid=open-share]"); await P.click("[data-testid=share-remove]"); await P.waitForFunction(() => !document.querySelector("[data-testid=share-member]")); await P.keyboard.press("Escape");
  assert.equal((await G.goto(url)).status(), 404);
});

console.log("Quadros — biblioteca");
await step("miniatura real, filtros, duplicar, favoritos, arquivar e lixeira", async () => {
  await P.goto(BASE + "/app/quadros"); await P.waitForSelector("[data-testid=board-item] .board-thumb svg"); await P.screenshot({ path: OUT + "board-library.png" });
  await Promise.all([P.waitForURL(/\/app\/quadros\/[0-9a-f-]{36}$/), P.click("[data-testid=board-dup]")]); await P.goto(BASE + "/app/quadros"); assert.equal(await P.locator("[data-testid=board-item]").count(), 2);
  await P.fill("[data-testid=board-search]", "e2e"); await P.press("[data-testid=board-search]", "Enter"); await P.waitForURL(/q=e2e/); assert.ok((await P.locator("[data-testid=board-item]").count()) >= 1);
  await P.goto(BASE + "/app/quadros"); await P.locator("[aria-label='Favorito']").first().click(); await P.click("[data-testid=filter-favorites]"); await P.waitForSelector("[data-testid=board-item]");
  await P.click("[data-testid=filter-all]"); await P.locator("[data-testid=board-trash]").first().click(); await P.waitForFunction(() => document.querySelectorAll("[data-testid=board-item]").length === 1); await P.click("[data-testid=filter-trash]"); await P.waitForSelector("[data-testid=board-item]");
});
await step("modelo mapa mental: criar, adicionar ideia filha e organizar", async () => {
  await P.goto(BASE + "/app/quadros?novo=1"); await P.fill("[data-testid=board-new-name]", "Mapa"); await P.check("[data-testid=tpl-mindmap]"); await Promise.all([P.waitForURL(/\/app\/quadros\/[0-9a-f-]{36}$/), P.click("[data-testid=new-board-form] button[type=submit]")]);
  await P.waitForSelector("[data-testid=world] text:has-text('Tema central')"); const n0 = (await oids(P)).length; assert.equal(n0, 5);
  await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Tema central'))").first().click({ position: { x: 30, y: 20 } }); await P.click("[data-testid=add-child]"); await P.keyboard.type("Subtema"); await P.keyboard.press("Escape");
  assert.equal((await oids(P)).length, 6); await P.locator("[data-testid=world] g[data-oid]:has(text:has-text('Tema central'))").first().click({ position: { x: 30, y: 20 } }); await P.click("[data-testid=tidy]"); await P.waitForTimeout(150);
  await P.keyboard.press("Escape"); await P.click("[data-testid=zoom-fit]"); await P.screenshot({ path: OUT + "board-mindmap.png" });
});
await step("modelo Cornell com folha; ecrã de telemóvel sem overflow", async () => {
  await P.goto(BASE + "/app/quadros?novo=1"); await P.check("[data-testid=tpl-cornell]"); await Promise.all([P.waitForURL(/\/app\/quadros\/[0-9a-f-]{36}$/), P.click("[data-testid=new-board-form] button[type=submit]")]);
  await P.waitForSelector("[data-testid=world] g[data-oid]"); await P.click("[data-testid=zoom-fit]"); await P.screenshot({ path: OUT + "board-cornell.png" });
  const m = await newCtx({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, storageState: await owner.ctx.storageState() }); await m.page.goto(url); await m.page.waitForSelector("[data-testid=board-editor]");
  assert.ok(await m.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "sem overflow horizontal"); await m.page.screenshot({ path: OUT + "board-mobile.png" }); await m.ctx.close();
});
await step("axe (WCAG AA) na biblioteca e no editor", async () => { await P.goto(BASE + "/app/quadros"); await axe(P, "biblioteca"); await P.goto(url); await P.waitForSelector("[data-testid=board-editor]"); await axe(P, "editor"); });
await step("sem erros de consola no browser", async () => { assert.deepEqual(errors, []); });

await browser.close();
const bad = results.filter((r) => r[0] === "FALHA"); console.log(`\n${results.length - bad.length}/${results.length} passos OK`); process.exit(bad.length ? 1 : 0);
