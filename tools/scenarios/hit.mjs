export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.research['building'] = 0.999; gm.player.pos.set(3.25, 0, -7); });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  await page.click('.bcard:nth-child(5)');
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  await g(() => { const gm = window.__game; const R = gm.research.raising;
    for (let k = 0; k <= 10; k++) { for (const r of R.rabbits) { R.weigh(r); const { feedRow } = R.currentRows(r); if (feedRow) { R.feed(r, 'pellets', Math.ceil(R.recommended(r) / 100)); r.watered = true; } } if (k < 10) R.sleep(); } });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  await g(() => { const gm = window.__game; gm.state.phase = 'evening'; window.__game.finale['night'](); });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 });
  await space(2);
  await page.waitForFunction(() => !!window.__game.finale.boss, null, { timeout: 60000 });
  await g(() => { window.__game.finale['mutT'] = 0.99; });
  await space(10);
  await page.waitForFunction(() => window.__game.combat.active, null, { timeout: 20000 });
  const res = await g(() => {
    const gm = window.__game; const c = gm.combat; const b = gm.finale.boss; b.state = 'chase';
    const out = [];
    for (const w of ['stick', 'shovel', 'axe', 'scythe', 'knife', 'pitchfork']) {
      c.give(w);
      b.state = 'stunned'; b['t'] = -100;
      gm.player.pos.set(b.pos.x, 0, b.pos.z + b.radius + 1.0);
      gm.player.yaw = Math.PI; // face north (towards the boss)
      const before = b.hp;
      c['meleeStrike'](w);
      out.push(`${w}: ${Math.round(before - b.hp)} (r=${b.radius.toFixed(2)})`);
    }
    for (const w of ['pistol', 'vz58', 'shotgun']) {
      c.give(w);
      gm.player.pos.set(b.pos.x, 0, b.pos.z + b.radius + 3);
      gm.player.yaw = Math.PI;
      const before = b.hp;
      c['fireGun'](w);
      out.push(`${w}: ${Math.round(before - b.hp)}`);
    }
    return out.join(' | ');
  });
  console.log('HITS', res);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/h1.png` });
}
