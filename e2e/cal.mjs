import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB" }); const p = await ctx.newPage();
await p.goto("http://localhost:3100/entrar"); await p.fill("#email", "aluno1@demo.test"); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
await p.goto("http://localhost:3100/app/agenda"); await p.locator("body > form button, [data-testid=lang] button", { hasText: /^EN$/ }).first().click().catch(async () => { await p.click("button:has-text(\"EN\")"); }); await p.waitForTimeout(1500); await p.goto("http://localhost:3100/app/agenda"); await p.screenshot({ path: process.argv[2], clip: { x: 200, y: 280, width: 420, height: 360 } }); await b.close();
