import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [email, url] = process.argv.slice(2); const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
await p.goto("http://localhost:3100/entrar"); await p.fill("#email", email); await p.fill("#password", "demo-password-123"); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|o)/);
await p.goto("http://localhost:3100" + url); await p.waitForTimeout(300); console.log("@@MARK"); await p.goto("http://localhost:3100" + url); await p.waitForTimeout(300); console.log("@@END"); await b.close();
