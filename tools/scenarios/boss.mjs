// Jump straight to the boss fight via debug helpers.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const breed = process.env.BREED || 'mb';
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  const order = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs'];
  await page.click(`.bcard:nth-child(${order.indexOf(breed) + 1})`);
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/b00-hutch.png` });
  await g(() => { const gm = window.__game; const R = gm.research.raising;
    for (let k = 0; k <= 10; k++) { for (const r of R.rabbits) { R.weigh(r); const { feedRow } = R.currentRows(r); if (feedRow) { R.feed(r, 'pellets', Math.ceil(R.recommended(r) / 100)); r.watered = true; r.dirty = 0; } } if (k < 10) R.sleep(); } });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  await g(async () => { const gm = window.__game; const f = gm.finale; const R = gm.research.raising;
    for (const r of R.rabbits) if (R.rabbits.indexOf(r) !== f.mutantIdx) { f.results.push({ name: r.name, liveWeight: 2000, carcass: 1100, dp: 55.12, skin: 200 }); }
    gm.combat.safeCode = '5512'; gm.state.phase = 'evening'; gm.setTimeOfDay('evening'); });
  await g(() => { window.__game.finale['night'](); });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 });
  await space(2);
  await page.waitForFunction(() => !!window.__game.finale.boss, null, { timeout: 60000 });
  await g(() => { window.__game.finale['mutT'] = 0.99; });
  await page.waitForFunction(() => window.__game.finale['mutT'] >= 1, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/b01-mutant.png` });
  await space(8);
  await page.waitForFunction(() => window.__game.combat.active, null, { timeout: 20000 });
  await g(() => { const c = window.__game.combat; for (const w of ['stick','shovel','pitchfork','knife','axe','scythe','pistol','shotgun','chainsaw']) c.give(w); window.__game.state.inventory.add('shells', 20); window.__game.state.inventory.add('ammo9', 30); });
  await g(() => { window.__game.finale.boss.state = 'chase'; });
  const hits = ['Digit2','Digit3','Digit4','Digit5','Digit6','Digit8','Digit9','Digit8','Digit9'];
  for (const k of hits) {
    await g(() => { const gm = window.__game; const b = gm.finale.boss; b.state = 'stunned'; b['t'] = 0; gm.player.pos.set(b.pos.x + 0.3, 0, b.pos.z + b.radius + 1.2); gm.combat.iframes = 9; });
    await page.mouse.move(640, 200);
    await page.keyboard.press(k);
    await page.waitForTimeout(150);
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(900);
  }
  console.log('bosshp', JSON.stringify(await g(() => ({ hp: window.__game.finale.boss.hp, max: window.__game.finale.boss.maxHp, r: window.__game.finale.boss.radius }))));
  await page.screenshot({ path: `${out}/b02-fight.png` });
  await g(() => { const gm = window.__game; gm.rig.dist = 6; gm.rig.pitch = 0.45; const b = gm.finale.boss; b.state = 'stunned'; b['t'] = -100; gm.player.pos.set(b.pos.x - 3, 0, b.pos.z + 3); gm.setTimeOfDay('dawn'); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/b03-wounds.png` });
}
