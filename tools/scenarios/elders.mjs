export default async function (page, out) {
  // the processing mini-game is covered by r17d – here processing resolves instantly (quick)
  await page.evaluate(() => { window.__skipProc = true; });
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
  // hutch with elders
  await g(() => { const gm = window.__game; gm.player.root.visible = false; gm.player.pos.set(6, 0, -2); gm.rig.yaw = gm.rig.targetYaw = 0.3; gm.rig.pitch = 0.3; gm.rig.dist = 4; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/e1-hutch.png` });
  await g(() => { window.__game.player.root.visible = true; });
  console.log('elders', JSON.stringify(await g(() => window.__game.research.elders)));
  // period 1 done -> real sleep (with the morning dialog)
  await g(() => {
    const gm = window.__game; const R = gm.research.raising;
    for (const r of R.rabbits) { R.weigh(r); r.weighedThisSession = true; const { weightRow, feedRow } = R.currentRows(r); weightRow.weightEntered = weightRow.weightTrue;
      R.feed(r, 'pellets', 6); r.watered = true; feedRow.feedEntered = R.fedGrams(r); }
    gm.research['sleep']();
  });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  const lines = [];
  for (let i = 0; i < 12 && (await g(() => window.__game.dialog.open)); i++) {
    lines.push(await page.$eval('.dialog .txt', (e) => e.textContent).catch(() => ''));
    await page.keyboard.press('Space'); await page.waitForTimeout(250); await page.keyboard.press('Space'); await page.waitForTimeout(250);
  }
  console.log('morning lines:', lines.filter(Boolean).map((l) => l.slice(0, 70)).join(' | '));
  await page.waitForTimeout(500);
  console.log('objective', JSON.stringify(await g(() => window.__game.research.objective().list.map((x) => x.text))));
  console.log('sleep blocked?', await g(() => { const gm = window.__game; gm.research['openSleep'](); const t = document.querySelector('.window')?.textContent ?? ''; gm.hud.closeWindow(); return t.includes('starší') || t.includes('older'); }));
  // collect the table parts by walking up to each and pressing E
  const parts = await g(() => window.__game.finale['parts'].map((p) => [p.pt.x, p.pt.z]));
  for (const [x, z] of parts) {
    await g(([x, z]) => window.__game.player.pos.set(x, 0, z + 0.6), [x, z]);
    await page.waitForTimeout(250);
    const nl = await g(() => window.__game['nearestInteractable']()?.label());
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(250);
    console.log('part prompt', nl);
  }
  console.log('parts taken', JSON.stringify(await g(() => window.__game.finale['parts'].map((p) => p.taken))));
  await g(() => { const gm = window.__game; gm.player.pos.set(8.5, 0, 0.5); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.5; });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/e2-tablesite.png` });
  await g(() => { window.__autoNail = true; window.__game.player.pos.set(8.5, 0, -1.6); });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 10; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.finale.tableBuilt, null, { timeout: 20000 });
  await g(() => { const inv = window.__game.state.inventory; inv.grow?.(0); });
  // fill the inventory so the loot must drop
  await g(() => { const inv = window.__game.state.inventory; for (let i = 0; i < inv.slots.length; i++) if (!inv.slots[i]) inv.slots[i] = { id: 'plank', count: 20 }; });
  for (let i = 0; i < 3; i++) {
    await g(() => window.__game.player.pos.set(8.5, 0, -1.6));
    await page.waitForTimeout(300);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(400);
    if (i === 0) await page.screenshot({ path: `${out}/e3-eldertable.png` });
    await page.click('.acts button.primary >> nth=0');
    await page.waitForTimeout(2500);
    if (i === 0) await page.screenshot({ path: `${out}/e4-result.png` });
    await page.click('.window button.primary');
    await page.waitForTimeout(500);
  }
  for (let i = 0; i < 4 && (await g(() => window.__game.dialog.open)); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  console.log('drops on ground', await g(() => window.__game.gear['drops'].filter((d) => d.count > 0).map((d) => d.id + 'x' + d.count).join(',')));
  console.log('elders alive', await g(() => window.__game.research.elders.filter((e) => e.alive).length), 'due', await g(() => window.__game.research.eldersDue()));
  await page.screenshot({ path: `${out}/e5-after.png` });
  // rags: clothesline + kitchen drawer
  await g(() => { const inv = window.__game.state.inventory; for (let i = 0; i < inv.slots.length; i++) if (inv.slots[i]?.id === 'plank') inv.slots[i] = null; });
  const rag = await g(() => { const gm = window.__game; const its = gm.interactables.filter((i) => i.enabled() && /šňůry|šuplík/.test(i.label())); its.forEach((i) => i.act()); return [its.map((i) => i.label()), gm.state.inventory.count('cloth')]; });
  console.log('rags', JSON.stringify(rag));
  await g(() => { const gm = window.__game; gm.player.root.visible = false; gm.player.pos.set(-10.5, 0, -6.5); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.25; gm.rig.dist = 5; });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/e6-line.png` });
}
