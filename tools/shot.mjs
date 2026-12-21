// Usage: node tools/shot.mjs <url> <outdir> [scenario]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url = 'http://localhost:5173/', out = '.shots', scenario = 'basic'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
if (process.env.TESTER) await page.addInitScript(() => (window.__tester = true));
await page.goto(url);
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/00-menu.png` });
await page.fill('.menu input', 'Testerka');
if (process.env.MODE) await page.locator(`.menu .mode[data-mode=${process.env.MODE}]`).click();
if (process.env.ARENA_ALL) await page.locator('.menu .tester input').check();
await page.locator('.menu .start').last().click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/01-start.png` });
const steps = (await import(`./scenarios/${scenario}.mjs`)).default;
await steps(page, out);
fs.writeFileSync(`${out}/console.txt`, logs.join('\n'));
console.log(logs.filter((l) => /error|warn/i.test(l)).slice(0, 20).join('\n') || 'no errors');
await browser.close();
