// Round 17 block B: crafting tabs + fewer recipes, loot windows (kills + gutted fish), knife only, hunter's charm,
// quivers per arrow kind (5 loose, +20 per quiver, 2 per belt, on the back), traps, junk heap, planks, bin,
// ground cleared overnight.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  await page.waitForTimeout(400);
  const inv = (id) => g((id) => window.__game.state.inventory.count(id), id);

  // 11 + 18: tabs, fewer recipes, multi-animal needs
  await g(() => window.__game.gear.openCraft('bench'));
  await page.waitForTimeout(300);
  const tabs = await g(() => [...document.querySelectorAll('.rtabs button')].map((b) => b.textContent));
  ok('18 workbench tabs', tabs.length >= 5 && tabs.some((x) => /Oblečení/.test(x)) && tabs.some((x) => /Rozšíření/.test(x)), JSON.stringify(tabs));
  await page.screenshot({ path: `${out}/b01-craft-gear.png` });
  const counts = await g(() => { const R = window.__game.gear.constructor; return null; });
  void counts;
  const n = await g(() => { const gm = window.__game; let all = 0; for (const b of document.querySelectorAll('.rtabs button')) { b.click(); all += document.querySelectorAll('.craft-list .row').length; } return all; });
  ok('11 fewer bench recipes (≤ 40)', n <= 40, String(n));
  await page.locator('.rtabs button', { hasText: 'Rozšíření' }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/b02-craft-carry.png` });
  const big = await g(() => [...document.querySelectorAll('.craft-list .row')].find((r) => /Velká srnčí/.test(r.textContent))?.querySelector('.small:last-child')?.textContent ?? '');
  ok('18 +4 pouch needs deer, fox and hare', /Srnčí kůže/.test(big) && /Liščí/.test(big) && /Zaječí/.test(big), big);
  await g(() => window.__game.hud.closeWindow());
  // 9: planks from firewood, the junk heap
  await g(() => { const gm = window.__game; gm.state.inventory.add('firewood', 3); gm.gear.openCraft('bench'); [...document.querySelectorAll('.rtabs button')].find((b) => /Materiál/.test(b.textContent)).click(); [...document.querySelectorAll('.craft-list .row')].find((r) => /Prkno/.test(r.textContent)).querySelector('button').click(); gm.hud.closeWindow(); });
  ok('9 plank from 3 firewood', (await inv('plank')) === 1 && (await inv('firewood')) === 0);
  const junk = await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /haraburdí/.test(i.label()) && /hromadu/.test(i.label())); if (!it) return null; const before = gm.state.inventory.slots.filter(Boolean).reduce((n, s) => n + s.count, 0); it.act(); it.act(); it.act(); it.act(); const after = gm.state.inventory.slots.filter(Boolean).reduce((n, s) => n + s.count, 0); return { gained: after - before, left: gm.gear.junkLeft, x: it.x, z: it.z }; });
  ok('9 junk heap: 3 searches a day, 2 things each', junk && junk.gained === 6 && junk.left === 0, JSON.stringify(junk));
  await g(([x, z]) => { const gm = window.__game; gm.player.pos.set(x + 2.5, 0, z + 1); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(-2.5, -1) + Math.PI; gm.rig.pitch = 0.25; gm.rig.dist = 3; }, [junk.x, junk.z]);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/b03-junk.png` });

  // 15: kills need the knife
  const knifeFirst = await g(() => { const gm = window.__game; const c = gm.combat; c.owned = c.owned.filter((w) => w !== 'knife'); if (!c.owned.includes('axe')) c.owned.push('axe'); const W = gm.wildlife; const a = W.spawn('fox', gm.player.pos.clone().add(new gm.player.pos.constructor(1.5, 0, 0))); W.hit(a, 999, a.pos.clone(), a.pos.clone().normalize(), 'pistol'); a.t = 5; W.process(a); return { win: gm.hud.window }; });
  ok('15 axe is not enough – knife only', knifeFirst.win === 'none', JSON.stringify(knifeFirst));
  // 14 + 18: loot window, drag one thing, take all → carcass gone
  await g(() => { const c = window.__game.combat; c.owned.push('knife'); const W = window.__game.wildlife; W.process(W.animals.find((a) => a.state === 'dead')); });
  await page.waitForTimeout(400);
  const loot = await g(() => [...document.querySelectorAll('.stwin [data-st^="st:"]')].filter((e) => e.title).map((e) => e.title + '×' + (e.querySelector('.n')?.textContent ?? 1)));
  ok('18 fox gives fur, claws and a fang', loot.some((x) => /Liščí kožešina|kožešin/i.test(x)) && loot.some((x) => /Drápy/.test(x)) && loot.some((x) => /tesák/i.test(x)), JSON.stringify(loot));
  await page.screenshot({ path: `${out}/b04-loot.png` });
  const from = await page.locator('.stwin [data-st="st:0"]').boundingBox();
  const to = await page.locator('.stwin [data-st^="inv:"]').last().boundingBox();
  await page.mouse.move(from.x + 28, from.y + 28); await page.mouse.down(); await page.mouse.move(from.x + 40, from.y + 40, { steps: 3 }); await page.mouse.move(to.x + 28, to.y + 28, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const dragged = await g(() => window.__game.wildlife.animals.find((a) => a.state === 'dead')?.loot?.slots.filter(Boolean).length ?? -1);
  ok('14 drag one thing out of the kill', dragged >= 1 && dragged < loot.length, `${dragged}/${loot.length}`);
  await page.locator('.stwin .acts button', { hasText: 'Vzít vše' }).click();
  await page.waitForTimeout(500);
  const gone = await g(() => ({ dead: window.__game.wildlife.animals.filter((a) => a.state === 'dead').length, win: window.__game.hud.window, claw: window.__game.state.inventory.count('claw') }));
  ok('14 everything taken → the carcass is gone', gone.dead === 0 && gone.win === 'none' && gone.claw >= 2, JSON.stringify(gone));

  // 19: hunter's charm = +1 of each material
  const charm = await g(() => { const gm = window.__game; const W = gm.wildlife; const a = W.spawn('hare', gm.player.pos.clone()); a.state = 'dead'; const l0 = W['makeLoot'](a); gm.gear.equip.charm = 'huntcharm'; gm.gear.apply(); const l1 = W['makeLoot'](a); gm.gear.equip.charm = null; gm.gear.apply(); W['remove'](a); return { m0: l0.count('haremeat'), m1: l1.count('haremeat'), f0: l0.count('harefur'), f1: l1.count('harefur') }; });
  ok('19 hunter\'s charm: +1 of every material', charm.m1 === charm.m0 + 1 && charm.f1 === charm.f0 + 1, JSON.stringify(charm));

  // 23: arrows – 5 per kind loose, +20 per quiver of that kind, 2 quivers per belt, quiver on the back
  const q = await g(() => { const gm = window.__game; const G = gm.gear; const inv = gm.state.inventory; for (const k of ['arrow', 'arrowhunt', 'arrowwar']) inv.remove(k, inv.count(k)); const out = {};
    out.loose = [inv.add('arrow', 50), inv.add('arrowhunt', 50)];
    inv.add('quiver', 1); G.wear('quiver'); out.onBack = G.equip.back;
    out.withQ = inv.add('arrow', 50) + out.loose[0];
    out.hunt = inv.add('arrowhunt', 50) + out.loose[1];
    inv.add('ropebelt', 1); G.wear('ropebelt'); inv.add('quiverhunt', 1); G.wear('quiverhunt'); inv.add('quiverwar', 1); G.wear('quiverwar');
    out.belt = G.mods.belt.slice(); out.hunt2 = inv.add('arrowhunt', 50) + out.hunt;
    inv.add('quiver', 1); out.third = G.wear('quiver') && G.mods.belt.filter((m) => m && m.startsWith('quiver')).length; return out; });
  ok('23 5 arrows of each kind without a quiver', q.loose[0] === 5 && q.loose[1] === 5, JSON.stringify(q.loose));
  ok('23 quiver straight on the back, +20 basic only', q.onBack === 'quiver' && q.withQ === 25 && q.hunt === 5, JSON.stringify(q));
  ok('23 hunting quiver on the belt → 25 hunting arrows; max 2 quivers on a belt', q.hunt2 === 25 && q.belt.filter((m) => m && m.startsWith('quiver')).length === 2 && q.third !== 3, JSON.stringify(q));
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 30); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.15; gm.rig.dist = 2.2; gm.hud.closeWindow(); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/b05-quivers.png` });

  // 8: trap – the animal walks to it, gets caught (or bolts)
  const tr = await g(async () => { const gm = window.__game; gm.state.inventory.add('trap', 1); const i = gm.state.inventory.slots.findIndex((s) => s && s.id === 'trap'); gm.player.pos.set(-5, 0, 32); gm.player.yaw = 0; gm.traps.place(i); return gm.traps.list.length; });
  ok('8 trap set', tr === 1);
  await g(() => { const gm = window.__game; gm.player.pos.set(-5, 0, 10); });
  const res = await g(async () => { const gm = window.__game; const T = gm.traps.list[0]; let caught = 0; let fled = 0;
    for (let k = 0; k < 12; k++) { T.armed = true; T.lured = false; const a = gm.wildlife.spawn('hare', new gm.player.pos.constructor(T.x + 6, 0, T.z + 2)); a.state = 'wander'; a.life = 30; a.target.set(T.x + 8, 0, T.z);
      for (let t = 0; t < 400 && a.state !== 'dead' && a.state !== 'flee'; t++) gm.wildlife['step'](a, 0.05, gm.player.pos, false);
      if (a.state === 'dead') caught++; else if (a.state === 'flee') fled++; gm.wildlife['remove'](a); }
    return { caught, fled, armed: T.armed }; });
  ok('8 game walks into the trap: ~3/4 caught, the rest bolt', res.caught + res.fled === 12 && res.caught >= 6 && res.fled >= 1, JSON.stringify(res));
  await g(() => { const gm = window.__game; const T = gm.traps.list[0]; gm.player.pos.set(T.x + 2, 0, T.z + 1.5); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(-2, -1.5) + Math.PI; gm.rig.pitch = 0.45; gm.rig.dist = 2.5; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/b06-trap.png` });

  // 10: bin + ground cleared after the night
  const bin = await g(async () => { const gm = window.__game; gm.state.inventory.add('apple', 3); const i = gm.state.inventory.slots.findIndex((s) => s && s.id === 'apple'); gm.hud.openWindow('inventory'); document.querySelector(`[data-inv="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await new Promise((r) => setTimeout(r, 200)); const b1 = () => [...document.querySelectorAll('.acts button')].find((b) => /koše|zničit/.test(b.textContent)); b1().click(); await new Promise((r) => setTimeout(r, 200)); const ask = b1().textContent; b1().click(); await new Promise((r) => setTimeout(r, 200)); return { ask, left: gm.state.inventory.count('apple') }; });
  ok('10 bin asks once, then destroys', /zničit/.test(bin.ask) && bin.left === 0, JSON.stringify(bin));
  const night = await g(() => { const gm = window.__game; gm.hud.closeWindow(); gm.gear.dropItem('apple', 2); gm.state.inventory.add('fish', 1); return gm.gear['drops'].filter((d) => d.count > 0).length; });
  await g(() => { window.__game.gear.refillLine(); });
  const after = await g(() => window.__game.gear['drops'].filter((d) => d.count > 0).length);
  ok('10 things left on the ground are gone after the night', night >= 1 && after === 0, `${night} → ${after}`);
}
