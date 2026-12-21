// Gamepad-only farm run: pick Free play in the menu, choose a breed, open the hutch window, feed, switch tabs, farm book (D-pad down).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url = 'http://localhost:4173/', out = '.shots/padfarm'] = process.argv.slice(2);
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
if (f.startsWith('arena|')) { await tap(13); f = await focus(); }
if (f.startsWith('survival|')) { await tap(14); f = await focus(); }
console.log('  focus', f);
ok('pad focus on free-play card', f.startsWith('free|'), f);
await tap(0);
f = await seek((f) => /Nová farma|Začít farmu/.test(f), [13]);
ok('pad focus on start', /Nová farma|Začít farmu/.test(f), f);
await tap(0);
await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'), null, { timeout: 20000 });
await page.waitForTimeout(800);
f = await seek((f) => f.includes('Burgundský'), [12, 12, 14, 14, 13]);
ok('pad on a breed card', f.includes('Burgundský'), f);
await tap(0);
f = await seek((f) => f.includes('Začít s plemenem'), [13]);
ok('pad on start button', f.includes('Burgundský') && f.includes('Začít'), f);
await page.screenshot({ path: `${out}/1-start.png` });
await tap(0);
await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
for (let i = 0; i < 12 && (await page.evaluate(() => window.__game.dialog.open || window.__game.farm.busy)); i++) await tap(0);
const st = await page.evaluate(() => window.__game.farm.boxes.map((b) => b && b.breed));
ok('farm started with Burgundy', st[0] === 'bf' && st[2] === 'bf', JSON.stringify(st));
// open the hutch window (as if pressing A at the hutch) and feed with the pad
await page.evaluate(() => { const inv = window.__game.state.inventory; inv.add('pellets', 30); inv.add('hay', 10); window.__game.farm.openPanel('boxes'); });
await page.waitForTimeout(400);
f = await seek((f) => f.includes('Nakrmit do potřeby'), [13, 15]);
ok('pad reaches feed button', f.includes('Nakrmit do potřeby'), f);
await tap(0);
const fed = await page.evaluate(() => { const f = window.__game.farm; const r = f.boxes[f.sel]; return f.fedValue(r) >= f.need(r) * 0.95; });
ok('fed with A', fed);
for (let i = 0; i < 5; i++) await tap(12);
console.log('  at', await focus());
await tap(14);
f = await focus();
console.log('  focus', f);
await tap(0);
ok('shop tab via pad', await page.evaluate(() => window.__game.farm.tab === 'shop'));
await page.screenshot({ path: `${out}/2-shop.png` });
await tap(1); // B closes
await page.waitForTimeout(300);
await tap(13); // D-pad down = farm book
await page.waitForTimeout(300);
ok('D-pad down opens the farm book', await page.evaluate(() => window.__game.hud.window === 'custom' && window.__game.farm.tab === 'book'));
await page.screenshot({ path: `${out}/3-book.png` });
console.log(logs.join('\n') || 'no errors');
await browser.close();
