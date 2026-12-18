import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = "http://localhost:3100", out = "/home/user/studium/e2e/redesign/";
const b = await chromium.launch();
// 1) visitante com browser em inglês
let ctx = await b.newContext({ locale: "en-GB", viewport: { width: 1440, height: 900 } }); let p = await ctx.newPage();
await p.goto(B + "/"); console.log("lang attr (browser EN):", await p.getAttribute("html", "lang"), "|", (await p.locator("h1").first().innerText()).slice(0, 70));
await p.screenshot({ path: out + "lang-landing-en.png" });
// 2) trocar para PT e voltar a EN
await p.click("button[aria-label=Português]"); await p.waitForFunction(() => document.documentElement.lang === "pt-PT").catch(() => {}); console.log("após PT:", await p.getAttribute("html", "lang"), "|", (await p.locator("h1").first().innerText()).slice(0, 50));
await p.click("button[aria-label=English]"); await p.waitForFunction(() => document.documentElement.lang === "en").catch(() => {}); console.log("após EN:", await p.getAttribute("html", "lang"));
// 3) login em inglês e menu de conta
await p.goto(B + "/entrar"); await p.fill("#email", "aluno1@demo.test"); await p.fill("#password", "demo-password-123"); await p.click("button[type=submit]"); await p.waitForURL(/\/(app|o)/);
console.log("logado:", await p.getAttribute("html", "lang"), "|", (await p.locator("nav a").first().innerText()).trim());
await p.click("summary.avatar"); await p.screenshot({ path: out + "lang-menu.png" });
await p.click(".menu-panel button[aria-label=English]"); await p.waitForLoadState("load"); await p.waitForTimeout(500);
console.log("logado após EN:", await p.getAttribute("html", "lang"));
await b.close();
