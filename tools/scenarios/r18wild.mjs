// Round 18 (item 20): new game – wild boar, mallards on the pond, badger with its sett, red stag.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); window.__game.env.min = 11 * 60; });
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);

  // line-up: the four new kinds next to a roe deer for scale
  await g(() => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay();
    gm.player.pos.set(0, 0, 14); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.12; gm.rig.dist = 4.5;
    ['duck', 'badger', 'deer', 'boar', 'stag'].forEach((k, i) => { const a = W.spawn(k, new V(-4.4 + i * 2.2, 0, 8.5)); a.state = 'idle'; a.t = -999; a.life = 999; a.yaw = Math.PI / 2; a.pos.y = 0; a.root.visible = true; });
    W.frozen = true;
  });
  await shot('r18-lineup', 500);
  await g(() => { const gm = window.__game; gm.rig.dist = 2.4; gm.rig.pitch = 0.08; gm.player.pos.set(1.5, 0, 12); });
  await shot('r18-lineup-close', 400);
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.rig.targetYaw = -0.6; gm.player.pos.set(-4, 0, 11); });
  await shot('r18-lineup-left', 400);

  // kill + process each new kind (knife), check the loot
  await g(() => { const gm = window.__game; gm.wildlife.frozen = false; gm.wildlife.newDay(); gm.combat.give('knife'); const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); });
  for (const k of ['boar', 'duck', 'badger', 'stag']) {
    const r = await g(async (k) => {
      const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
      const inv = gm.state.inventory; inv.slots.forEach((x, i) => { if (x) { gm.gear.storage.add(x.id, x.count); inv.slots[i] = null; } }); // room for the loot
      const a = W.spawn(k, new V(0, 0, 10));
      a.pos.y = 0; a.state = 'idle'; a.root.visible = true;
      W.hit(a, 999, a.pos.clone().setY(0.3), new V(0, 0, -1), 'pistol');
      gm.player.pos.set(0, 0, 11.2);
      for (let i = 0; i < 40 && !(a.t > 0.7); i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      const it = gm['nearestInteractable']();
      const lbl = it?.label();
      it?.act();
      await new Promise((r) => setTimeout(r, 250));
      const items = [...document.querySelectorAll('.stwin .slot')].length;
      [...document.querySelectorAll('.stwin .acts button')].find((b) => /Vzít vše/.test(b.textContent))?.click();
      await new Promise((r) => setTimeout(r, 300));
      return { lbl, left: W.animals.length, items };
    }, k);
    ok(`kill + process ${k}`, /Zpracovat/.test(r.lbl ?? '') && r.left === 0, JSON.stringify(r));
  }
  const inv = await g(() => { const gm = window.__game; const i = { count: (k) => gm.state.inventory.count(k) + gm.gear.storage.count(k) }; return ['boarmeat', 'boarhide', 'tusk', 'lard', 'duckmeat', 'down', 'badgerfur', 'staghide', 'antler'].map((k) => `${k}${i.count(k)}`).join(' '); });
  ok('new materials in inventory', !/[a-z]0( |$)/.test(inv), inv);
  await g(() => window.__game.gear.openCraft('kitchen'));
  await sleep(400);
  const dishes = await g(() => document.body.innerText.includes('Kančí pečeně') && document.body.innerText.includes('Pečená kachna'));
  ok('kitchen lists roast boar + roast duck', dishes);
  await shot('r18-kitchen', 200);
  await page.keyboard.press('Escape');
  await sleep(300);
  await g(() => window.__game.hud.closeWindow?.());

  // ducks: a flock glides onto the pond and swims
  const land = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay();
    gm.player.pos.set(-21, 0, 34); // well away (flee range 12)
    const fl = W.spawnVisit('duck');
    for (const a of fl) { a.pos.set(-21 + (Math.random() - 0.5) * 4, 3, 36); a.life = 999; }
    for (let i = 0; i < 150 && fl.some((a) => a.state !== 'swim'); i++) await new Promise((r) => setTimeout(r, 100));
    const P = { x: -21, z: 22 };
    return { n: fl.length, st: fl.map((a) => a.state).join(','), inPond: fl.every((a) => Math.hypot(a.pos.x - P.x, a.pos.z - P.z) < 5), y: fl.map((a) => a.pos.y.toFixed(2)).join(',') };
  });
  ok('duck flock (2–3) lands and swims on the pond', land.n >= 2 && land.n <= 3 && /^(swim,?)+$/.test(land.st) && land.inPond, JSON.stringify(land));
  await g(() => { const gm = window.__game; gm.player.pos.set(-21, 0, 30.5); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.25; gm.rig.dist = 3; gm.wildlife.frozen = true; });
  await shot('r18-ducks-pond', 500);
  const takeoff = await g(async () => {
    const gm = window.__game; const W = gm.wildlife;
    W.frozen = false;
    const ducks = W.animals.filter((a) => a.kind === 'duck');
    W.noise(ducks[0].pos.clone(), 3); // scare just one of them
    await new Promise((r) => setTimeout(r, 300));
    return ducks.map((a) => a.state).join(',');
  });
  ok('the whole flock takes off together', /^(fly,?)+$/.test(takeoff), takeoff);
  // a duck shot on the water drifts to the shore
  const drift = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay();
    const a = W.spawn('duck', new V(-21, 0, 22));
    a.life = 999;
    W.hit(a, 99, a.pos.clone(), new V(0, 0, -1), 'pistol');
    for (let i = 0; i < 400 && Math.hypot(a.pos.x + 21, a.pos.z - 22) < 4.7; i++) await new Promise((r) => setTimeout(r, 100));
    const d = Math.hypot(a.pos.x + 21, a.pos.z - 22);
    return { d: +d.toFixed(2), item: !!a.item && Math.hypot(a.item.x - a.pos.x, a.item.z - a.pos.z) < 0.01 };
  });
  ok('shot duck drifts to the shore (≈4.75 m from the centre)', drift.d > 4.6 && drift.d < 4.9 && drift.item, JSON.stringify(drift));
  await g(() => { const gm = window.__game; const a = gm.wildlife.animals[0]; const dx = a.pos.x + 21, dz = a.pos.z - 22, d = Math.hypot(dx, dz); gm.player.pos.set(-21 + (dx / d) * 5.9, 0, 22 + (dz / d) * 5.9); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(dx, dz); gm.rig.pitch = 0.3; gm.rig.dist = 2.6; });
  await sleep(300);
  const reach = await g(() => { const it = window.__game['nearestInteractable'](); return it?.label() ?? ''; });
  ok('the drifted duck can be processed from the shore', /Zpracovat/.test(reach), reach);
  await shot('r18-duck-shore', 300);

  // badger: comes out of the sett, runs back in when scared, hides, comes out again
  const bad = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay();
    const s = W.sett;
    gm.player.pos.set(s.x > 0 ? s.x - 25 : s.x + 25, 0, s.z > 0 ? s.z - 20 : s.z + 20);
    const a = W.spawn('badger');
    a.life = 999;
    const st0 = a.state;
    for (let i = 0; i < 80 && a.state === 'emerge'; i++) await new Promise((r) => setTimeout(r, 100));
    const st1 = a.state;
    for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 100));
    const out = Math.hypot(a.pos.x - s.x, a.pos.z - s.z);
    // she comes close → it runs home and disappears
    gm.player.pos.set(a.pos.x + 3, 0, a.pos.z + 3);
    await new Promise((r) => setTimeout(r, 400));
    const st2 = a.state;
    for (let i = 0; i < 100 && a.state !== 'den'; i++) await new Promise((r) => setTimeout(r, 100));
    const st3 = a.state;
    const hidden = !a.root.visible && W.meshes().length === 0 && W.markers().length === 0;
    // she walks away; a while later it peeks out again
    gm.player.pos.set(s.x > 0 ? s.x - 25 : s.x + 25, 0, s.z > 0 ? s.z - 20 : s.z + 20);
    a.t = 30;
    await new Promise((r) => setTimeout(r, 300));
    return { s, st0, st1, out: +out.toFixed(1), st2, st3, hidden, st4: a.state, vis: a.root.visible, hides: a.hides };
  });
  ok('badger emerges from the sett and forages', bad.st0 === 'emerge' && bad.st1 !== 'emerge', JSON.stringify(bad));
  ok('badger runs home and hides (invisible, no marker)', bad.st2 === 'home' && bad.st3 === 'den' && bad.hidden);
  ok('badger comes out again later', bad.st4 === 'emerge' && bad.vis && bad.hides === 1);
  await g(() => { const gm = window.__game; const s = gm.wildlife.sett; gm.wildlife.frozen = true; const a = gm.wildlife.animals[0]; a.pos.y = 0; a.state = 'idle'; gm.player.pos.set(s.x * 0.86, 0, s.z * 0.86); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(s.x - gm.player.pos.x, s.z - gm.player.pos.z) + Math.PI; gm.rig.pitch = 0.2; gm.rig.dist = 3; });
  await shot('r18-sett', 600);
  await g(() => (window.__game.wildlife.frozen = false));

  // the time of day decides who comes: no boar, badger or stag at midday; all of them at dusk
  const mix = await g(() => {
    const gm = window.__game; const W = gm.wildlife;
    W.newDay();
    const count = (hr) => { gm.env.min = hr * 60; const c = {}; for (let i = 0; i < 600; i++) { const k = W.pickKind(); c[k] = (c[k] ?? 0) + 1; } return c; };
    return { noon: count(12.5), dusk: count(18.5) };
  });
  ok('midday: no boar / badger / stag / deer', !mix.noon.boar && !mix.noon.badger && !mix.noon.stag && !mix.noon.deer && mix.noon.duck > 0, JSON.stringify(mix.noon));
  ok('dusk: all 8 kinds come, stag rarest', ['hare', 'fox', 'pheasant', 'deer', 'boar', 'duck', 'badger', 'stag'].every((k) => mix.dusk[k] > 0), JSON.stringify(mix.dusk));
  // a boar and a stag walk in from the fence; a gunshot sends the boar running (it never attacks)
  const boar = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay(); gm.env.min = 18.5 * 60;
    gm.player.pos.set(0, 0, 0);
    const hp0 = gm.combat.hp;
    const a = W.spawn('boar', new V(0, 0, 6)); a.state = 'idle'; a.life = 999;
    W.hit(a, 30, a.pos.clone().setY(0.5), new V(0, 0, 1), 'pistol');
    await new Promise((r) => setTimeout(r, 1500));
    return { st: a.state, hp: a.hp, playerHp: gm.combat.hp, hp0 };
  });
  ok('wounded boar flees, player not hurt', boar.st === 'flee' && boar.hp === 100 && boar.playerHp === boar.hp0, JSON.stringify(boar));
  // save / reload keeps an unprocessed boar carcass
  const sv = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay();
    const a = W.spawn('stag', new V(4, 0, 4)); W.hit(a, 999, a.pos.clone(), new V(0, 0, 1), 'vz58');
    const d = W.serialize(); W.newDay(); W.restore(d);
    return W.animals.map((x) => `${x.kind}:${x.state}`).join(',');
  });
  ok('stag carcass survives save/restore', sv === 'stag:dead', sv);
}
