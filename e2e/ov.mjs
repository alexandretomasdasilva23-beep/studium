import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
await p.goto("http://localhost:3100/entrar"); await p.fill("#email", "admin@demo.test"); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
for (const u of ["/o/escola-demo/gestao?sec=estrutura"]) { await p.goto("http://localhost:3100" + u); console.log(u, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); }
await b.close();
