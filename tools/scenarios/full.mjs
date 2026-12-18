export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const breed = process.env.BREED || 'cs';
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(9, 0, -6.5); });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  const order = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs'];
  await page.click(`.bcard:nth-child(${order.indexOf(breed) + 1})`);
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  // fast-forward fattening
  await g(() => {
    const gm = window.__game; const R = gm.research.raising;
    for (let k = 0; k <= 10; k++) {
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
      if (k < 10) R.sleep();
    }
    gm.research['syncVisuals']();
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/f01-grown.png` });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  // slaughter two
  for (let i = 0; i < 2; i++) {
    await g(() => window.__game.player.pos.set(15.5, 0, -2.6));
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
  await g(() => window.__game.player.pos.set(-28.5, 0, -20));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/f04-craft.png` });
  for (let i = 0; i < 3; i++) await page.click('.window button.primary').catch(() => {});
  await page.keyboard.press('Escape');
  await g(() => window.__game.player.pos.set(3.6, 0, -33));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 });
  await space(2);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/f05-mutation.png` });
  await space(6);
  await page.waitForFunction(() => window.__game.combat.active, null, { timeout: 20000 });
  const code = await g(() => window.__game.combat.safeCode);
  console.log('safecode', code);
  // give weapons and fight
  await g(() => { const c = window.__game.combat; c.give('axe'); c.give('shotgun'); c.give('shovel'); window.__game.state.inventory.add('shells', 10);
    const b = window.__game.finale.boss; window.__game.player.pos.set(b.pos.x, 0, b.pos.z + 4); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/f06-fight.png` });
  // attack: aim mouse at boss (screen center-ish above player)
  for (let i = 0; i < 6; i++) {
    await g(() => { const b = window.__game.finale.boss; window.__game.player.pos.set(b.pos.x, 0, b.pos.z + b.radius + 1.0); window.__game.combat.iframes = 5; });
    await page.mouse.move(640, 250);
    await page.keyboard.press(['Digit3','Digit1','Digit2'][i % 3]);
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(600);
  }
  await page.screenshot({ path: `${out}/f07-wounds.png` });
  await g(() => { const gm = window.__game; gm.rig.dist = 5; gm.rig.pitch = 0.4; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/f08-closeup.png` });
  console.log('bosshp', JSON.stringify(await g(() => ({ hp: window.__game.finale.boss.hp, max: window.__game.finale.boss.maxHp, php: window.__game.combat.hp }))));
  // kill
  await g(() => { const b = window.__game.finale.boss; b.hp = 1; window.__game.combat.iframes = 5; window.__game.player.pos.set(b.pos.x, 0, b.pos.z + b.radius + 1.0); });
  await page.keyboard.press('Digit1');
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(800);
  await page.mouse.down(); await page.mouse.up();
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 30000 }).catch(() => {});
  await space(6);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/f09-results.png` });
}
