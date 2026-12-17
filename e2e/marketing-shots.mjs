// Gera as imagens de produto da landing a partir da própria aplicação com os dados FICTÍCIOS de demonstração.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = process.env.BASE_URL || "http://localhost:3100"; const OUT = new URL("../public/screens/", import.meta.url).pathname;
const b = await chromium.launch();
async function ctxFor(email) { const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); await p.goto(B + "/entrar"); await p.fill("input[name=email]", email); await p.fill("input[name=password]", "demo-password-123"); await p.click("button[type=submit]"); await p.waitForURL(/\/(app|o\/)/); return p; }
const shot = (p, n) => p.screenshot({ path: OUT + n, type: "jpeg", quality: 84 });
let p = await ctxFor("indep@demo.test");
await p.goto(B + "/app", { waitUntil: "load" }); await p.waitForTimeout(500); await shot(p, "dash-personal.jpg");
await p.goto(B + "/app/estudio", { waitUntil: "load" }); await p.click("a:has-text('Fotossíntese')"); await p.waitForTimeout(900); await shot(p, "studio.jpg");
p = await ctxFor("prof@demo.test");
await p.goto(B + "/o/escola-demo/disciplinas", { waitUntil: "load" });
const href = await p.locator('a[href*="/disciplinas/"]').filter({ hasText: "Matemática" }).first().getAttribute("href"); const sid = href.split("/disciplinas/")[1].split("/")[0];
await p.goto(`${B}/o/escola-demo/disciplinas/${sid}/pauta`, { waitUntil: "load" }); await p.waitForTimeout(400); await shot(p, "gradebook.jpg");
await p.goto(`${B}/o/escola-demo/disciplinas/${sid}/mensagens`, { waitUntil: "load" }); await p.waitForTimeout(400); await shot(p, "messages.jpg");
await p.goto(`${B}/o/escola-demo/agenda`, { waitUntil: "load" }); await p.waitForTimeout(400); await p.evaluate(() => window.scrollTo(0, 150)); await p.waitForTimeout(200); await shot(p, "agenda.jpg");
await b.close(); console.log("ok");
