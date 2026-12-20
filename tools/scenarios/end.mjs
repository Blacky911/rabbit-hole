export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    window.__autoNail = true; gm.player.pos.set(3.25, 0, -7); });
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  await page.click('.bcard:nth-child(5)');
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  await g(() => { const gm = window.__game; const R = gm.research.raising;
    for (let k = 0; k <= 5; k++) { for (const r of R.rabbits) { R.weigh(r); const { feedRow } = R.currentRows(r); if (feedRow) { R.feed(r, 'pellets', Math.ceil(R.recommended(r) / 100)); r.watered = true; } } if (k < 5) R.sleep(); } });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  await g(() => { const gm = window.__game; gm.state.phase = 'evening'; window.__game.finale['night'](); });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 });
  await space(2);
  await page.waitForFunction(() => !!window.__game.finale.boss, null, { timeout: 60000 });
  await g(() => { window.__game.finale['mutT'] = 0.99; });
  await space(10);
  await page.waitForFunction(() => window.__game.combat.active, null, { timeout: 20000 });
  await g(() => { window.__game.finale.boss.state = 'chase'; });
  for (let round = 0; round < 10; round++) {
    await g(() => { const gm = window.__game; for (const e of gm.combat.alive) { e.state = 'chase'; e.takeHit(9999, gm.player.pos, 0.5); } });
    await page.waitForTimeout(3000);
    const st = await g(() => ({ alive: window.__game.combat.alive.length, pend: window.__game.combat.pendingHp, ph: window.__game.state.phase, dlg: window.__game.dialog.open }));
    console.log('brood', JSON.stringify(st));
    if (round === 1) await page.screenshot({ path: `${out}/e1-brood.png` });
    if (st.dlg || st.ph === 'results') break;
  }
  for (let i = 0; i < 5; i++) { await space(4); await page.waitForTimeout(2500); }
  await page.screenshot({ path: `${out}/e2-results.png` });
  await page.click('.defence .btns button.primary').catch((e) => console.log('noresults', e.message));
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/e3-credits.png` });
}
