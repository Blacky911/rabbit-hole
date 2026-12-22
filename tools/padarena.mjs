// Gamepad-only arena run: pick the Arena mode in the menu, start, walk the setup window, fight (RT), pause menu.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url = 'http://localhost:4173/', out = '.shots/padarena'] = process.argv.slice(2);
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
// D-pad: start → tester box → story card, right onto the Arena
for (const b of [12, 12, 15]) { await tap(b); console.log("  pad", b, await focus()); }
let f = await focus();
f = await seek((f) => f.startsWith('arena|'), [14, 12, 15, 13]);
ok('pad focus on arena card', f.startsWith('arena|'), f);
await tap(0);
f = await seek((f) => f.includes('Do arény'), [13]);
ok('pad focus on start', f.includes('Do arény'), f);
await page.screenshot({ path: `${out}/1-menu.png` });
await tap(0);
await page.waitForFunction(() => window.__game?.arena?.state === 'setup', null, { timeout: 20000 });
await page.waitForTimeout(800);
f = await seek((f) => f.includes('Do boje'), [13, 13, 15]);
ok('pad reaches Fight! button', f.includes('Do boje'), f);
await page.screenshot({ path: `${out}/2-setup.png` });
await tap(0);
await page.waitForFunction(() => window.__game.arena.state === 'fight', null, { timeout: 30000 });
const before = await page.evaluate(() => window.__game.combat.cd);
await page.evaluate(() => { window.__pad.buttons[7] = { pressed: true, value: 1 }; });
await page.waitForTimeout(200);
await page.evaluate(() => { window.__pad.buttons[7] = { pressed: false, value: 0 }; });
const after = await page.evaluate(() => ({ cd: window.__game.combat.cd, swing: window.__game.player.swing }));
ok('RT attacks', after.cd > before || after.swing >= 0, JSON.stringify({ before, after }));
await tap(9); // Start = pause
await page.waitForTimeout(300);
const pz = await page.evaluate(() => `${window.__game.hud.window}:${window.__game.hud.phoneApp}:${window.__game.paused}`);
ok('Start opens pause (Settings app in the phone)', pz === 'phone:system:true', pz);
await page.screenshot({ path: `${out}/3-pause.png` });
console.log(logs.join('\n') || 'no errors');
await browser.close();
