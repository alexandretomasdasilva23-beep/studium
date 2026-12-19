// Capturas de demonstração do módulo Quadros (requer o seed de demonstração e o servidor em BASE_URL).
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:3100", OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
async function as(email, vp = { width: 1440, height: 900 }) { const ctx = await b.newContext({ viewport: vp, locale: "pt-PT" }); const p = await ctx.newPage(); await p.goto(BASE + "/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123"); await Promise.all([p.waitForURL(/\/app|\/o\//), p.click("form:has(#email) button[type=submit]")]); return p; }
async function open(p, name) { await p.goto(BASE + "/app/quadros"); const link = p.locator(`[data-testid=board-item] a.board-title:has-text("${name}")`).first(); await Promise.all([p.waitForURL(/\/app\/quadros\/[0-9a-f-]{36}$/), link.click()]); await p.waitForSelector("[data-testid=board-editor]"); await p.waitForTimeout(400); await p.click("[data-testid=zoom-fit]"); await p.waitForTimeout(300); }
const shot = (p, f) => p.screenshot({ path: `${OUT}/${f}.png` });
const i = await as("indep@demo.test");
await i.goto(BASE + "/app/quadros"); await i.waitForSelector("[data-testid=board-item]"); await shot(i, "01-biblioteca");
await open(i, "Mapa mental"); await shot(i, "02-mapa-mental");
await open(i, "Notas Cornell"); await shot(i, "03-notas-cornell-folhas");
await open(i, "Exercícios de funções"); await shot(i, "04-exercicios-plano-cartesiano");
await i.click("[data-testid=open-share]"); await i.waitForSelector("[data-testid=share-dialog]"); await i.fill("[data-testid=share-email]", "aluno2@demo.test"); await i.selectOption("[data-testid=share-role]", "editor"); await i.click("[data-testid=share-add]"); await i.waitForSelector("[data-testid=share-member]:has-text('aluno2@demo.test')"); await shot(i, "05-partilha-permissoes");
await i.keyboard.press("Escape"); await open(i, "Mapa mental"); await i.click("[data-testid=open-comments]"); await i.waitForTimeout(600); await shot(i, "06-comentarios");
const t = await as("prof@demo.test"); await open(t, "Aula — Funções"); await shot(t, "07-quadro-de-aula-professor");
await t.click("button[aria-label='Painel de propriedades']"); await t.waitForTimeout(150); await t.click("button[aria-label='Painel de propriedades']"); await t.waitForSelector("[data-testid=set-student-access]"); await shot(t, "08-acesso-dos-alunos");
const s = await as("aluno1@demo.test"); await open(s, "Aula — Funções"); await shot(s, "09-aluno-so-leitura");
const m = await as("indep@demo.test", { width: 390, height: 800 }); await open(m, "Mapa mental"); await shot(m, "10-telemovel");
await b.close();
