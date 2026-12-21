// Gamepad-only survival run: pick Survival in the menu, start, rules window, hutch window (D-pad down), feed, wait for the night.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url = 'http://localhost:4173/', out = '.shots/padsurv'] = process.argv.slice(2);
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
const tap = async (i) => { await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await page.waitForTimeout(300); await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await page.waitForTimeout(250); };
const focus = () => page.evaluate(() => { const f = document.querySelector('.padfocus'); return f ? (f.dataset.mode ?? '') + '|' + f.textContent.trim().slice(0, 30) : ''; });
const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
const seek = async (want, dirs) => {
  for (let i = 0; i < 24; i++) {
    const f = await focus();
    if (want(f)) return f;
    await tap(dirs[i % dirs.length]);
  }
  return await focus();
};
await page.goto(url);
await page.waitForTimeout(1500);
for (const b of [12, 12, 15]) await tap(b);
let f = await focus();
f = await seek((f) => f.startsWith('survival|'), [15, 13, 14]);
ok('pad focus on survival card', f.startsWith('survival|'), f);
await tap(0);
f = await seek((f) => /Začít přežívat|Nová hra/.test(f), [13]);
ok('pad focus on start', /Začít přežívat|Nová hra/.test(f), f);
await tap(0);
await page.waitForFunction(() => window.__game?.survival && document.querySelector('.window.surv'), null, { timeout: 20000 });
await page.waitForTimeout(800);
f = await seek((f) => f.includes('Začít'), [13, 15]);
ok('pad on rules start button', f.includes('Začít'), f);
await page.screenshot({ path: `${out}/1-rules.png` });
await tap(0);
await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
for (let i = 0; i < 12 && (await page.evaluate(() => window.__game.dialog.open || window.__game.survival.busy)); i++) await tap(0);
ok('day 1 started', await page.evaluate(() => window.__game.survival.state === 'day'));
await page.evaluate(() => { const inv = window.__game.state.inventory; inv.add('hay', 10); inv.add('water', 1); });
await tap(13); // D-pad down = hutch window
await page.waitForTimeout(400);
ok('D-pad down opens the hutch window', await page.evaluate(() => window.__game.hud.window === 'custom' && !!document.querySelector('.window.surv')));
f = await seek((f) => f.includes('Nakrmit všechny'), [13, 15]);
ok('pad reaches feed button', f.includes('Nakrmit všechny'), f);
await tap(0);
ok('fed with A', await page.evaluate(() => window.__game.survival.boxes.every((r) => !r || r.fed)));
f = await seek((f) => f.includes('Napojit'), [15, 13]);
await tap(0);
ok('watered with A', await page.evaluate(() => window.__game.survival.boxes.every((r) => !r || r.watered)));
await page.screenshot({ path: `${out}/2-hutch.png` });
await tap(1); // B closes
await page.waitForTimeout(300);
ok('B closes', await page.evaluate(() => window.__game.hud.window === 'none'));
await page.evaluate(() => window.__game.survival.openWait());
await page.waitForTimeout(300);
f = await seek((f) => f.includes('Ať přijde noc'), [13, 14, 15]);
ok('pad on night button', f.includes('Ať přijde noc'), f);
await tap(0);
await page.waitForFunction(() => window.__game.survival.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
ok('night started with the pad', true);
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}/3-night.png` });
console.log(logs.join('\n') || 'no errors');
await browser.close();
