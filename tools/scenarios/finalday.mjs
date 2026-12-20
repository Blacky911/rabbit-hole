export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const breed = process.env.BREED || 'cs';
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); });
  await page.waitForTimeout(300);
  await g(() => { window.__autoNail = true; });
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/f00-nailgame.png` });
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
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
    const gm = window.__game; const R = gm.research.raising; gm.research.elders.forEach((e) => (e.alive = false));
    for (let k = 0; k <= 5; k++) {
      for (const r of R.rabbits) {
        R.weigh(r);
        const { weightRow, feedRow } = R.currentRows(r);
        if (k < 5) weightRow.weightEntered = weightRow.weightTrue;
        if (feedRow) {
          const need = R.recommended(r);
          R.feed(r, 'pellets', Math.ceil(need * 0.9 / 100));
          R.feed(r, 'hay', 2);
          if (r === R.rabbits[2]) R.feed(r, 'turbo', 2);
          r.watered = true; r.dirty = 0;
          feedRow.feedEntered = R.fedGrams(r);
        }
      }
      if (k < 5) R.sleep();
    }
    gm.research['syncVisuals']();
  });
  // final day: weighed but NOT logged -> the professor must not call yet
  await page.waitForTimeout(2500);
  const before = await g(() => ({ dlg: window.__game.dialog.open, ph: window.__game.state.phase, fin: window.__game.research.raising.finished }));
  console.log('final day, not logged:', JSON.stringify(before));
  // box panel on the final day
  await g(() => { const gm = window.__game; gm.player.pos.set(3.85, 0, -8.3); gm.research['openBox'](0); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/n1-finalbox.png` });
  const btns = await page.$$eval('.acts button', (bs) => bs.map((b) => b.textContent));
  console.log('box buttons:', JSON.stringify(btns));
  await page.click('.acts button:has-text("Deník")');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/n2-logbook.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const feedOn = await g(() => window.__game.interactables.filter((i) => i.enabled() && /granule|seno|vodu|Mrkev|mrkev|Pampeliška|kapust/i.test(i.label())).map((i) => i.label()));
  console.log('feed interactables enabled on final day:', JSON.stringify(feedOn));
  await g(() => { const R = window.__game.research.raising; for (const r of R.rabbits) { const { weightRow } = R.currentRows(r); weightRow.weightEntered = weightRow.weightTrue; } });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  console.log('after logging: professor calls', JSON.stringify(await g(() => window.__game.state.phase)));
  await page.screenshot({ path: `${out}/n3-call.png` });
}
