// Brood kill check (all breeds via BREED=…): awkward BunnyBoost amount, kill giant → 3 → 6 with every
// weapon's damage in turn; the fight must end (victory) and the HP bar must reach exactly 0.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const breed = process.env.BREED || 'cs';
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    if (window.__tester) gm.setTester(true);
    gm.player.pos.set(3.25, 0, -7); });
  await page.waitForTimeout(300);
  await g(() => { window.__autoNail = true; });
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/f00-nailgame.png` });
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  const order = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'];
  await page.screenshot({ path: `${out}/f00b-breeds.png` });
  await page.click(`.bcard:nth-child(${order.indexOf(breed) + 1})`);
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  // fast-forward fattening
  await g(() => {
    const gm = window.__game; const R = gm.research.raising; gm.research.elders.forEach((e) => (e.alive = false));
    const C = gm.tester ? 1 : 5;
    for (let k = 0; k <= C; k++) {
      for (const r of R.rabbits) {
        R.weigh(r);
        const { weightRow, feedRow } = R.currentRows(r);
        weightRow.weightEntered = weightRow.weightTrue;
        if (feedRow) {
          const need = R.recommended(r);
          R.feed(r, 'pellets', Math.ceil(need * 0.9 / 100));
          R.feed(r, 'hay', 2);
          if (r === R.rabbits[2]) R.feed(r, 'turbo', 2);
          r.watered = true; r.dirty = 0;
          feedRow.feedEntered = R.fedGrams(r);
        }
      }
      if (k < C) R.sleep();
    }
    gm.research['syncVisuals']();
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/f01-grown.png` });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  // assemble the table
  await g(() => { const gm = window.__game; gm.state.inventory.add('tabletop', 1); gm.state.inventory.add('tableleg', 4); gm.player.pos.set(8.5, 0, -1.6); });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForTimeout(800);
  console.log("before slaughter", await g(() => { const gm = window.__game; return JSON.stringify({ ph: gm.state.phase, tb: gm.finale.tableBuilt, win: gm.hud.window, dlg: gm.dialog.open, inv: gm.state.inventory.count("tableleg") }); }));
  // slaughter two
  for (let i = 0; i < 2; i++) {
    await g(() => window.__game.player.pos.set(8.5, 0, -1.6));
    await page.waitForTimeout(300);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(300);
    await page.click('.acts button.primary >> nth=0');
    await page.waitForTimeout(3200);
    if (i === 0) await page.screenshot({ path: `${out}/f02-result.png` });
    await page.click('.window button.primary');
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(4);
  await page.screenshot({ path: `${out}/f03-evening.png` });
  // craft + sleep
  await g(() => window.__game.player.pos.set(-15.2, 0, -14));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/f04-craft.png` });
  for (let i = 0; i < 3; i++) await page.click('.window button.primary', { timeout: 2000 }).catch(() => {});
  await page.keyboard.press('Escape');
  await g((mg) => { const gm = window.__game; const R = gm.research.raising; R.rabbits[gm.finale.mutantIdx].mutagen = mg; }, Number(process.env.MUTAGEN || 7.3));
  await g(() => window.__game.player.pos.set(4.8, 0, -22.05));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/f04b-sleep-confirm.png` });
  await page.click('.window button.primary', { timeout: 3000 }).catch(() => console.log('no sleep confirm'));
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 });
  await space(2);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/f05-mutation.png` });
  await page.waitForFunction(() => !!window.__game.finale.boss, null, { timeout: 60000 });
  await g(() => { window.__game.finale['mutT'] = 0.99; });
  await space(10);
  await page.waitForFunction(() => window.__game.combat.active, null, { timeout: 20000 });
  const code = await g(() => window.__game.combat.safeCode);
  console.log('safecode', code);
  const info = await g(() => { const c = window.__game.combat; return { max: c.broodMax, pend: c.pendingHp, boss: window.__game.finale.boss.maxHp }; });
  // damage of every weapon (shotgun = one pellet) + Max's bite
  const dmgs = [8, 16, 10, 18, 22, 25, 15, 14, 40, 30, 42, 25, 35, 10, 15, 35];
  let i = 0;
  const t0 = Date.now();
  for (let round = 0; round < 400; round++) {
    const st = await g((d) => {
      const gm = window.__game;
      for (const e of gm.combat.alive) { if (e.state === 'intro') e.state = 'chase'; e.takeHit(d, gm.player.pos, 0.2); }
      gm.combat.iframes = 99;
      return { alive: gm.combat.alive.length, timers: gm.finale['spawnTimers'].length, active: gm.combat.active, hp: gm.combat.broodHp(), killed: !!gm.finale['bossKilledAt'] };
    }, dmgs[i++ % dmgs.length]);
    if (st.killed) break;
    await page.waitForTimeout(st.alive ? 60 : 400);
    if (Date.now() - t0 > 240000) break;
  }
  const end = await g(() => { const gm = window.__game; return { killed: !!gm.finale['bossKilledAt'], hp: gm.combat.broodHp(), bar: document.querySelector('.bossbar .num')?.textContent, enemies: gm.combat.enemies.length }; });
  console.log(`${end.killed ? 'OK  ' : 'FAIL'} brood ${process.env.BREED} start=${JSON.stringify(info)} end=${JSON.stringify(end)}`);
}
