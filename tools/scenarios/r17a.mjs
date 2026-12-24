// Round 17 block A: portrait Android phone (home, back/home/recent nav, map + legend arrow, messages, help,
// settings = pause), the tutorial hangs up before the map, story without temperature/weather, logbook app +
// "write to logbook" on the scale.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const st = () => g(() => ({ w: window.__game.hud.window, app: window.__game.hud.phoneApp, paused: window.__game.paused }));

  // tutorial: the map step comes after the professor hangs up
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  await g(() => { window.__game.stats.moved = 10; window.__game.player.jumps = 1; window.__game.stats.crouched = true; });
  // round 19: the jump / crouch call in between
  for (let i = 0; i < 80 && (await g(() => window.__game.tutorial.step < 2)); i++) { await g(() => window.__game.dialog.open && window.__game.dialog.advance()); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.__game.tutorial.step === 2 && window.__game.dialog.open, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await g(() => window.__game.dialog.advance());
  const tut = await g(() => document.querySelector('.dialog .txt')?.textContent ?? '');
  ok('13 professor hangs up before the map', /zavěsím/.test(tut), tut.slice(0, 160));
  await page.screenshot({ path: `${out}/a01-call.png` });
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  const toasts = await g(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
  ok('13 call ended toast', /Hovor ukončen/.test(toasts), toasts);
  const msgs = await g(() => window.__game.hud.messages.length);
  ok('13 call lines kept in Messages', msgs >= 4, String(msgs));
  ok('12 story: no temperature/weather panel', await g(() => { const e = window.__game.env.panel; return getComputedStyle(e).display === 'none'; }));

  await page.waitForTimeout(400);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(700);
  console.log('after M', JSON.stringify(await g(() => ({ ...{ w: window.__game.hud.window, d: window.__game.dialog.open, txt: document.querySelector('.dialog .txt')?.textContent, step: window.__game.tutorial.step, p: window.__game.paused }, els: document.querySelectorAll('.window').length }))));
  await page.waitForTimeout(1200);
  ok('13 the professor does not call while the phone is open', !(await g(() => window.__game.dialog.open)));
  const ph = await g(() => { const w = document.querySelector('.phone-win').getBoundingClientRect(); return { h: w.height, w: w.width, cv: document.querySelector('.ph-map canvas')?.width, me: !!document.querySelector('.legend canvas.me'), map: window.__game.stats.mapOpened }; });
  ok('13 phone is portrait', ph.h > ph.w * 1.8, JSON.stringify(ph));
  ok('22 legend draws the map arrow', ph.me && ph.cv > 250 && ph.map);
  await page.screenshot({ path: `${out}/a02-map.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok('13 Esc from a directly opened app = back to the game', (await st()).w === 'none', JSON.stringify(await st()));
  await page.waitForTimeout(1500);
  ok('13 next call comes after the phone is closed', await g(() => window.__game.dialog.open && window.__game.tutorial.step === 3));
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(500);
  await g(() => window.__game.hud.phoneGo('map'));
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok('13 Esc = back to the home screen', JSON.stringify(await st()).includes('"app":"home"'), JSON.stringify(await st()));
  await page.screenshot({ path: `${out}/a03-home.png` });
  const apps = await g(() => [...document.querySelectorAll('.ph-hicon .l')].map((e) => e.textContent));
  ok('13 apps on the home screen', ['Mapa', 'Zprávy', 'Kuchařka', 'Dílna', 'Nápověda', 'Nastavení', 'Odznaky'].every((a) => apps.includes(a)) && !apps.includes('Deník'), JSON.stringify(apps));
  await g(() => window.__game.hud.phoneGo('msgs'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/a04-messages.png` });
  ok('13 messages app shows the call', (await g(() => document.querySelectorAll('.ph-bub').length)) >= 4);
  await page.click('.ph-navb:nth-child(3)');
  await page.waitForTimeout(300);
  ok('13 recent apps', (await g(() => [...document.querySelectorAll('.ph-rcard')].map((e) => e.textContent).join(','))).includes('Zprávy'));
  await page.screenshot({ path: `${out}/a05-recent.png` });
  await page.click('.ph-navb:nth-child(2)');
  await page.waitForTimeout(200);
  await g(() => window.__game.hud.phoneGo('help'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/a06-help.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok('13 back from help → home', (await st()).app === 'home', JSON.stringify(await st()));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok('13 Esc on home closes the phone', (await st()).w === 'none', JSON.stringify(await st()));


  // Esc in the game = Settings app, game paused; back + back resumes
  for (let i = 0; i < 10 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await space(1); }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const p1 = await st();
  ok('13 pause = Settings app in the phone', p1.w === 'phone' && p1.app === 'system' && p1.paused, JSON.stringify(p1));
  await page.screenshot({ path: `${out}/a07-pause.png` });
  await page.locator('.ph-sys button', { hasText: 'Úspěchy' }).click();
  await page.waitForTimeout(600);
  ok('13 badges app', (await st()).app === 'ach', JSON.stringify({ ...(await st()), d: await g(() => window.__game.dialog.open) }));
  await page.screenshot({ path: `${out}/a08-badges.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  const p2 = await st();
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  const p3 = await st();
  ok('13 back (badges → settings), back → resumed', p2.w === 'phone' && p2.app === 'system' && p2.paused && p3.w === 'none' && !p3.paused, JSON.stringify([p2, p3]));

  // logbook app + the scale's "write to logbook"
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); window.__autoNail = true; });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  await page.waitForFunction(() => document.querySelectorAll('.bcard').length > 0, null, { timeout: 30000 });
  await page.screenshot({ path: `${out}/a09-breeds.png` });
  await page.click('.bcard:nth-child(6)');
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  await g(() => window.__game.hud.closeWindow());
  await g(() => window.__game.research['weigh'](0));
  await page.waitForFunction(() => [...document.querySelectorAll('.scale button')].some((b) => /Zapsat/.test(b.textContent) && !b.disabled), null, { timeout: 8000 });
  await page.screenshot({ path: `${out}/a10-scale.png` });
  await page.locator('.scale button', { hasText: 'Zapsat' }).click();
  await page.waitForTimeout(300);
  const lg = await g(() => { const R = window.__game.research.raising; const r = R.rabbits[0]; const { weightRow } = R.currentRows(r); return { e: weightRow.weightEntered, t: weightRow.weightTrue, w: window.__game.hud.window }; });
  ok('20 scale button writes the weight', lg.e !== null && lg.e === lg.t && lg.w === 'none', JSON.stringify(lg));
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(500);
  const lb = await st();
  ok('20 J opens the logbook app', lb.w === 'phone' && lb.app === 'log', JSON.stringify(lb));
  await page.screenshot({ path: `${out}/a11-logbook.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok('20 Esc closes the logbook (back to the game)', (await st()).w === 'none');
}
