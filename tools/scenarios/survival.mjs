// Survival: rules window, day prep (feed, water, hutch + fence repair), night 1 (fence gnawed through, hutch raid,
// the mutant flees), morning report, night 2 via the bed (kill the whole brood → new breed, parcel), save → reload,
// night 3 (a rabbit eaten, death → game over + records), hunger death in a new game.  Run with MODE=survival.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const skipDialogs = async () => {
    for (let i = 0; i < 60; i++) {
      const s = await g(() => ({ d: window.__game.dialog.open, b: window.__game.survival.busy }));
      if (!s.d && !s.b) return;
      if (s.d) await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); });
      await page.waitForTimeout(250);
    }
  };
  const S = () => g(() => {
    const gm = window.__game;
    const s = gm.survival;
    return { state: s.state, phase: gm.state.phase, night: s.night, survived: s.survived, alive: s.alive(), hutch: Math.round(s.hutchHp), fence: Math.round(s.fenceHp), side: s.side, mutant: s.mutant, kills: s.kills, lost: s.lost, enemies: gm.combat.alive.length, active: gm.combat.active, hp: gm.combat.hp };
  });

  await page.waitForFunction(() => window.__game?.survival && document.querySelector('.window.surv'));
  await page.waitForTimeout(500);
  const s0 = await g(() => {
    const gm = window.__game;
    const s = gm.survival;
    return { mode: gm.mode, phase: gm.state.phase, state: s.state, boxes: s.boxes.filter(Boolean).length, code: gm.combat.safeCode, floor: gm.vitals.floor, hutch: gm.research.hutch.built, li: document.querySelectorAll('.surv li').length, weapons: gm.interactables.filter((i) => i.enabled() && /^Sebrat|^Take/.test(i.label())).length };
  });
  ok('survival mode + rules window', s0.mode === 'survival' && s0.state === 'intro' && s0.boxes === 6 && /^\d{4}$/.test(s0.code) && s0.floor === 0 && s0.hutch && s0.li === 4, JSON.stringify(s0));
  await page.screenshot({ path: `${out}/02-rules.png` });
  await page.locator('.surv button', { hasText: 'Začít' }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/03-intro.png` });
  await skipDialogs();
  let s = await S();
  ok('day 1', s.state === 'day' && s.phase === 'raise' && s.night === 1 && s.alive === 6 && s.fence === 50, JSON.stringify(s));

  // the fence gaps are reachable (inside point not inside a collider) and outside is free
  const gaps = await g(() => {
    const gm = window.__game;
    const sv = gm.survival;
    const res = [];
    for (let i = 0; i < 4; i++) {
      sv.side = i;
      for (const k of ['in', 'out']) {
        const p = sv.pt(k);
        const r = gm.garden.colliders.resolve(p.x, p.z, 1.2, true, false);
        res.push(`${i}${k}:${Math.hypot(r.x - p.x, r.z - p.z).toFixed(2)}`);
      }
    }
    sv.side = 0;
    sv.placeBoards();
    return res;
  });
  ok('fence gaps free of colliders', gaps.every((x) => +x.split(':')[1] < 0.05), gaps.join(' '));

  // hutch window: feed, water, repair
  await g(() => {
    const gm = window.__game;
    const inv = gm.state.inventory;
    inv.add('hay', 4);
    inv.add('carrot', 4);
    inv.add('water', 1);
    inv.add('plank', 4);
    inv.add('firewood', 2);
    gm.survival.hutchHp = 60;
    const hp = gm.interactables.find((i) => i.enabled() && /^Králíkárna/.test(i.label()));
    gm.player.pos.set(hp.x, 0, hp.z);
    gm.rig.yaw = Math.PI / 2;
  });
  await page.waitForTimeout(300);
  const label = await g(() => document.querySelector('.prompt')?.textContent ?? '');
  ok('hutch prompt', /Králíkárna/.test(label), label);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  const hasHammer = await g(() => window.__game.survival.hasHammer());
  if (!hasHammer) await g(() => window.__game.state.inventory.add('hammer', 1));
  await page.screenshot({ path: `${out}/04-hutch-panel.png` });
  await page.locator('.surv button', { hasText: 'Nakrmit všechny' }).click();
  await page.waitForTimeout(100);
  await page.locator('.surv button', { hasText: 'Napojit všechny' }).click();
  await page.waitForTimeout(100);
  await page.locator('.surv button', { hasText: 'Opravit králíkárnu' }).click();
  await page.waitForTimeout(100);
  const fed = await g(() => {
    const sv = window.__game.survival;
    return { fed: sv.boxes.filter((r) => r?.fed).length, wat: sv.boxes.filter((r) => r?.watered).length, hutch: sv.hutchHp, hay: window.__game.state.inventory.count('hay'), plank: window.__game.state.inventory.count('plank') };
  });
  ok('feed + water + hutch repair by clicks', fed.fed === 6 && fed.wat === 6 && fed.hutch === 85 && fed.hay === 0 && fed.plank === 3, JSON.stringify(fed));
  await page.screenshot({ path: `${out}/05-hutch-done.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // fence repair at the gap
  await g(() => {
    const gm = window.__game;
    const p = gm.survival.pt('in');
    gm.player.pos.set(p.x - 0.5 * gm.survival.S.ox, 0, p.z - 0.8 * gm.survival.S.oz);
    gm.rig.yaw = 0;
    gm.rig.pitch = 0.2;
  });
  await page.waitForTimeout(400);
  const fl = await g(() => document.querySelector('.prompt')?.textContent ?? '');
  ok('fence prompt', /Zpevnit plot/.test(fl), fl);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(200);
  s = await S();
  ok('fence repaired with a plank', s.fence === 75, JSON.stringify(s));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/06-fence.png` });
  await g(() => window.__game.hud.openWindow('map'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/07-map.png` });
  await page.keyboard.press('Escape');

  // ---- night 1: auto at 20:00
  await g(() => { window.__game.env.min = 20 * 60 - 0.5; });
  await page.waitForFunction(() => window.__game.survival.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  s = await S();
  const out1 = await g(() => { const e = window.__game.combat.enemies[0]; return { x: e.pos.x, z: e.pos.z, raid: !!e.raid }; });
  ok('night 1 starts at 20:00, mutant outside', s.phase === 'boss' && s.enemies === 1 && s.mutant.breed === 'hyla' && Math.abs(out1.z) > 45, JSON.stringify({ s, out1 }));
  // watch it come to the fence (camera near the gap)
  await g(() => {
    const gm = window.__game;
    const p = gm.survival.pt('in');
    gm.player.pos.set(p.x - 1, 0, p.z + 5);
    gm.rig.yaw = 0;
  });
  await page.waitForFunction(() => window.__game.survival.fenceHp < 70, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/08-night-fence.png` });
  // player far away (house) → it breaks in and goes for the hutch
  await g(() => { window.__game.survival.fenceHp = 3; window.__game.player.pos.set(-30, 0, 30); });
  await page.waitForFunction(() => window.__game.survival.fenceHp <= 0, null, { timeout: 20000 });
  await page.waitForFunction(() => { const e = window.__game.combat.enemies[0]; return Math.abs(e.pos.z) < 44; }, null, { timeout: 20000 });
  ok('broke through the fence', true);
  await page.waitForFunction(() => window.__game.survival.hutchHp < 80, null, { timeout: 40000 });
  s = await S();
  ok('hutch raided while she is away', s.hutch <= 80, JSON.stringify(s));
  await g(() => {
    const gm = window.__game;
    const e = gm.combat.enemies[0];
    gm.player.pos.set(e.pos.x - 9, 0, e.pos.z + 3);
    gm.rig.yaw = Math.atan2(-(e.pos.x - gm.player.pos.x), -(e.pos.z - gm.player.pos.z));
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/09-night-hutch.png` });
  // a box breaks → rabbit eaten
  await g(() => { window.__game.survival.hutchHp = 1; window.__game.player.pos.set(-30, 0, 30); });
  await page.waitForFunction(() => window.__game.survival.alive() === 5, null, { timeout: 20000 });
  s = await S();
  ok('box broken → rabbit eaten', s.alive === 5 && s.lost === 1 && s.hutch >= 25, JSON.stringify(s));
  // hurt it → it flees
  await g(() => { const e = window.__game.combat.enemies[0]; e.takeHit(e.maxHp * 0.5, window.__game.player.pos.clone(), 0); });
  await page.waitForFunction(() => window.__game.survival.state !== 'night', null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/10-fled.png` });
  await skipDialogs();
  s = await S();
  ok('night 1 survived (fled), day 2', s.state === 'day' && s.phase === 'raise' && s.survived === 1 && s.night === 2 && s.mutant.breed === 'hyla' && s.mutant.nights === 1 && s.fence === 50 && s.side !== 0, JSON.stringify(s));
  const d2 = await g(() => ({ min: window.__game.env.min, ach: JSON.parse(localStorage.getItem('rh.achievements') ?? '{}').surv1, lock: window.__game.rig.lockRotate, fedReset: window.__game.survival.boxes.filter((r) => r?.fed).length, inv: window.__game.state.inventory.slots.filter(Boolean).map((x) => `${x.id}×${x.count}`) }));
  ok('morning reset', d2.min < 372 && !!d2.ach && !d2.lock && d2.fedReset === 0, JSON.stringify(d2));
  await page.screenshot({ path: `${out}/11-day2.png` });

  // ---- night 2 via the bed (rabbits NOT fed today) → kill the whole brood
  await g(() => {
    const gm = window.__game;
    const it = gm.interactables.find((i) => i.enabled() && /setmění/.test(i.label()));
    it.act();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/12-wait.png` });
  const warn = await g(() => document.querySelectorAll('.surv li').length);
  ok('wait window warns', warn >= 2, `${warn}`);
  await page.locator('.surv button', { hasText: 'Ať přijde noc' }).click();
  await page.waitForFunction(() => window.__game.survival.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
  const n2 = await g(() => ({ hp: window.__game.finale.boss.maxHp, len: window.__game.survival.nightLen }));
  ok('night 2 stronger', n2.hp > 400 && n2.len === 110, JSON.stringify(n2));
  for (let i = 0; i < 80; i++) {
    const st = await g(() => {
      const gm = window.__game;
      gm.combat.hp = gm.combat.maxHp;
      for (const e of gm.combat.alive) e.takeHit(9999, gm.player.pos.clone(), 0);
      return gm.survival.state;
    });
    if (st !== 'night') break;
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await skipDialogs();
  s = await S();
  ok('night 2 kill → new breed', s.state === 'day' && s.kills === 1 && s.survived === 2 && s.mutant.breed === 'nzw' && s.mutant.nights === 0, JSON.stringify(s));
  const hung = await g(() => window.__game.survival.boxes.filter((r) => r && r.hunger === 1).length);
  ok('unfed rabbits are hungry', hung === 5, `${hung}`);
  const ach = await g(() => JSON.parse(localStorage.getItem('rh.achievements') ?? '{}'));
  ok('survkill achievement', !!ach.survkill);

  // ---- save → reload → continue
  await g(() => window.__game.save());
  const before = await g(() => JSON.stringify(window.__game.survival.serialize()));
  await page.reload();
  await page.waitForTimeout(1200);
  await page.locator('.menu .start').first().click();
  await page.waitForFunction(() => window.__game?.survival?.state === 'day');
  await page.waitForTimeout(1500);
  const after = await g(() => JSON.stringify(window.__game.survival.serialize()));
  const vis = await g(() => window.__game.survival.vis.filter(Boolean).length);
  ok('reload keeps the run', before === after && vis === 5, `${vis} ${after}`);
  await page.screenshot({ path: `${out}/13-reloaded.png` });

  // ---- night 3: companions? (night 3 → 0) ; death → game over
  await g(() => { window.__game.env.min = 20 * 60 - 0.3; });
  await page.waitForFunction(() => window.__game.survival.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
  const n3 = await g(() => ({ breed: window.__game.finale.boss.breed.id, n: window.__game.combat.enemies.length }));
  ok('night 3: the new mutant', n3.breed === 'nzw', JSON.stringify(n3));
  await page.waitForTimeout(800);
  await g(() => { const c = window.__game.combat; c.iframes = 0; c.dashT = 0; c.hurt(9999, window.__game.player.pos.clone().add({ x: 1, y: 0, z: 0, isVector3: true }), 1); });
  await page.waitForFunction(() => document.querySelector('.window.surv-res'), null, { timeout: 20000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/14-gameover.png` });
  const go = await g(() => ({ best: JSON.parse(localStorage.getItem('rh.survival.best') ?? '[]'), save: !!localStorage.getItem('rh.save.survival.v1'), big: document.querySelector('.surv-res .big')?.textContent }));
  ok('game over: record, save cleared', go.best.length === 1 && go.best[0].n === 2 && !go.save, JSON.stringify(go));

  // ---- new game: hunger kills
  await Promise.all([page.waitForNavigation(), page.locator('.surv-res button').first().click()]);
  await page.waitForTimeout(1000);
  await page.fill('.menu input', 'Testerka');
  await page.locator('.menu .start').last().click();
  await page.waitForFunction(() => window.__game?.survival && document.querySelector('.window.surv'));
  await page.locator('.surv button', { hasText: 'Začít' }).click();
  await page.waitForTimeout(800);
  await skipDialogs();
  const rec = await g(() => document.querySelectorAll('.surv table.best tr').length);
  await g(() => { const gm = window.__game; gm.vitals.food = 0; gm.combat.hp = 0.3; });
  await page.waitForFunction(() => document.querySelector('.window.surv-res'), null, { timeout: 20000 });
  const hd = await g(() => document.querySelector('.surv-res')?.textContent ?? '');
  ok('hunger kills', /hlady/.test(hd), hd.slice(0, 80));
  await page.screenshot({ path: `${out}/15-hunger.png` });
  void rec;
}
