// Simulates an Xbox controller via a fake navigator.getGamepads and drives the menu + gameplay.
import { chromium } from 'playwright-core';
const [url = 'http://localhost:5173/', out = '.shots/pad'] = process.argv.slice(2);
import fs from 'node:fs';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));
await page.addInitScript(() => {
  const st = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], ts: 0 };
  window.__pad = st;
  navigator.getGamepads = () => [{ id: 'Xbox fake', connected: true, mapping: 'standard', index: 0, timestamp: ++st.ts, buttons: st.buttons, axes: st.axes }];
});
const tap = async (i) => { await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await page.waitForTimeout(150); await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await page.waitForTimeout(150); };
const axes = (a) => page.evaluate((a) => { window.__pad.axes = a; }, a);
await page.goto(url);
await page.waitForTimeout(1500);
// D-pad down until focus reaches the start button, then A
for (let i = 0; i < 4; i++) await tap(13);
await page.screenshot({ path: `${out}/1-menu.png` });
await tap(0);
await page.waitForTimeout(2500);
for (let i = 0; i < 4; i++) await tap(0); // advance dialog
await tap(3); // Y = skip tutorial
await page.waitForTimeout(500);
const p0 = await page.evaluate(() => window.__game ? [window.__game.player.pos.x, window.__game.player.pos.z] : null);
await axes([0, -1, 0, 0]); // run north
await page.waitForTimeout(2500);
await axes([0, 0, 1, 0]); // aim east
await page.waitForTimeout(800);
const p1 = await page.evaluate(() => [window.__game.player.pos.x, window.__game.player.pos.z, window.__game.player.yaw, window.__game.hud.keyLabel]);
await tap(12); // inventory
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/2-inv.png` });
await tap(1); // B close
await tap(8); // map
await page.waitForTimeout(300);
const win = await page.evaluate(() => window.__game.hud.window);
await tap(1);
console.log('start', JSON.stringify(p0), 'after', JSON.stringify(p1), 'mapwin', win, 'errors', logs.join(';') || 'none');
await browser.close();
