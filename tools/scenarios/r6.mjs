// Round 6 checks: garden actions (herbs, berries, honey, worms, muck, fishing), kitchen, backpack swap,
// automatic drinker, dandelion spawn zones, table parts highlight, house drawers.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); });
  await page.waitForTimeout(300);
  await g(() => { window.__autoNail = true; });
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 14; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  await page.click('.bcard:nth-child(6)');
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  // helper inside the page: act on the nearest enabled interactable whose label matches
  await g(() => {
    window.__act = (re, near) => {
      const gm = window.__game;
      let best = null; let bd = 1e9;
      for (const it of gm.interactables) {
        if (!it.enabled() || !new RegExp(re).test(it.label())) continue;
        const d = near ? Math.hypot(it.x - near[0], it.z - near[1]) : 0;
        if (d < bd) { bd = d; best = it; }
      }
      if (!best) return 'none:' + re;
      gm.player.pos.set(best.x, 0, best.z);
      best.act();
      return best.label();
    };
  });
  const inv = () => g(() => Object.fromEntries(window.__game.state.inventory.slots.filter(Boolean).map((s) => [s.id, s.count])));
  // dandelions never inside buildings
  console.log('dandelions', await g(() => {
    const gm = window.__game; const L = { house: [0, -20, 14, 10], shed: [-16, -14, 6, 5], barn: [18, -15, 10, 8], gh: [-16, 5, 8, 5] };
    const bad = gm.research['dandelions'].filter((d) => Object.values(L).some(([x, z, w, dd]) => Math.abs(d.x - x) < w / 2 + 0.5 && Math.abs(d.z - z) < dd / 2 + 0.5));
    return `${gm.research['dandelions'].length} spawned, ${bad.length} inside buildings`;
  }));
  // garden actions
  for (const re of ['Natrhat (třezalku|sléz|heřmánek|levanduli|měsíček)', 'Natrhat (třezalku|sléz|heřmánek|levanduli|měsíček)', 'Natrhat bobule', 'Úl – vybrat med', 'Prohrabat kompost']) console.log('act', await g(([re]) => window.__act(re, [0, 0]), [re]));
  await page.waitForTimeout(600);
  console.log('inv after picking', JSON.stringify(await inv()));
  // muck from cleaning a box, then dump it on the compost
  await g(() => { const gm = window.__game; const R = gm.research.raising; R.rabbits[0].dirty = 2; gm.state.inventory.add('straw', 1); gm.research['openBox'](0); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/r1-box.png` });
  await g(() => { const b = [...document.querySelectorAll('.window button')].find((x) => /Vyčistit|podest/i.test(x.textContent)); b && b.click(); window.__game.hud.closeWindow(); });
  console.log('muck', await g(() => window.__game.state.inventory.count('muck')), await g(() => window.__act('Vysypat hnůj', null)), 'load', await g(() => window.__game.nature.compostLoad));
  // fishing: craft rod via the workbench UI
  await g(() => { const gm = window.__game; gm.state.inventory.add('rope', 1); gm.state.inventory.add('scrap', 3); gm.state.inventory.add('cloth', 2); gm.gear.openCraft('bench'); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/r2-bench.png` });
  await g(() => { for (const row of document.querySelectorAll('.craft-list > div')) if (/Rybářský prut|Dýmák/.test(row.textContent)) row.querySelector('button')?.click(); window.__game.hud.closeWindow(); });
  console.log('flags', JSON.stringify(await g(() => window.__game.gear.flags)));
  console.log('fish act', await g(() => window.__act('Rybařit', null)));
  await page.waitForTimeout(2300);
  console.log('worms/fish', await g(() => [window.__game.state.inventory.count('worm'), window.__game.state.inventory.count('fish')]));
  // smoker hive -> 2 honey
  console.log('hive2', await g(() => window.__act('Úl – vybrat med \\(dýmák\\)', [0, 0])), await g(() => window.__game.state.inventory.count('honey')));
  // kitchen during the research (meat from the older rabbits)
  await g(() => { const gm = window.__game; gm.state.inventory.add('meat', 1); gm.state.inventory.add('fish', 1); window.__act('Kuchyň – vařit', null); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/r3-kitchen.png` });
  await g(() => { for (const row of document.querySelectorAll('.craft-list > div')) if (/guláš|kapr/i.test(row.textContent)) row.querySelector('button')?.click(); window.__game.hud.closeWindow(); });
  console.log('cooked', await g(() => [window.__game.state.inventory.count('goulash'), window.__game.state.inventory.count('friedfish')]));
  // automatic drinker
  await g(() => { const gm = window.__game; gm.state.inventory.add('plank', 1); gm.state.inventory.add('scrap', 2); gm.gear.openCraft('bench'); });
  await page.waitForTimeout(300);
  await g(() => { for (const row of document.querySelectorAll('.craft-list > div')) if (/napáječka/.test(row.textContent)) row.querySelector('button')?.click(); window.__game.hud.closeWindow(); });
  console.log('watered after craft', await g(() => window.__game.research.raising.rabbits.map((r) => r.watered).join(',')));
  await g(() => { const gm = window.__game; gm.research.raising.sleep(); gm.research.syncVisuals(); });
  console.log('watered next day', await g(() => window.__game.research.raising.rabbits.map((r) => r.watered).join(',')));
  // backpack: wear the sack, fill 4 slots in the middle (tail slots stay occupied), then put on the bag
  const bp = await g(() => {
    const gm = window.__game; const inv = gm.state.inventory;
    inv.slots = inv.slots.map(() => null); inv.slots.length = 12;
    inv.add('sack', 1); inv.add('bag', 1);
    gm.gear['equipFromSlot'](inv.slots.findIndex((s) => s && s.id === 'sack'));
    const n = inv.size;
    for (let i = n - 4; i < n; i++) inv.slots[i] = { id: 'plank', count: 1 };
    const before = inv.size;
    gm.gear['equipFromSlot'](inv.slots.findIndex((s) => s && s.id === 'bag'));
    return `size ${before} -> ${inv.size}, back=${gm.gear.equip.back}, planks=${inv.count('plank')}, sack in inv=${inv.count('sack')}`;
  });
  console.log('backpack', bp);
  // table parts highlighted (period 2 morning)
  await g(() => { const gm = window.__game; gm.research.raising.session = 1; gm.player.root.visible = false; gm.player.pos.set(5, 0, -9.5); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.35; gm.rig.dist = 4; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/r4-tablepart.png` });
  await g(() => { const gm = window.__game; gm.player.pos.set(8.5, 0, -0.5); gm.rig.yaw = gm.rig.targetYaw = 0.4; gm.rig.pitch = 0.45; gm.rig.dist = 5; });
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/r5-tablesite.png` });
  console.log('objective', await g(() => document.querySelector('.objective')?.textContent));
  // drawers
  await g(() => { const gm = window.__game; window.__act('šuplík nočního', null); gm.player.pos.set(3.4, 0, -23.4); gm.rig.yaw = gm.rig.targetYaw = Math.PI * 0.1; gm.rig.pitch = 0.75; gm.rig.dist = 1.6; });
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/r6-nightstand.png` });
  await g(() => { const gm = window.__game; window.__act('Prohledat šuplík', null); gm.player.pos.set(-4.3, 0, -23.6); gm.rig.yaw = gm.rig.targetYaw = -0.3; gm.rig.pitch = 0.6; gm.rig.dist = 1.6; });
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/r7-kitchendrawer.png` });
}
