// Round 10: game animals (models, flee, kill, process), ammo carry limits + pouch.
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
  // line-up of the four animals in front of the camera
  await g(() => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    gm.player.pos.set(0, 0, 14); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.12; gm.rig.dist = 4.5;
    ['hare', 'fox', 'pheasant', 'deer'].forEach((k, i) => { const a = W.spawn(k, new V(-3 + i * 2, 0, 9)); a.state = 'idle'; a.t = -999; a.yaw = Math.PI / 2; });
    window.__noScare = true;
  });
  // keep them from fleeing while we look: player far away for the flee check → move them each frame instead
  await g(() => { const W = window.__game.wildlife; for (const a of W.animals) a.life = 999; });
  await page.waitForTimeout(100);
  await g(() => { const gm = window.__game; gm.wildlife.frozen = true; gm.player.pos.set(0, 0, 13); });
  await shot('animals', 400);
  await g(() => { const gm = window.__game; gm.rig.dist = 2.2; gm.rig.pitch = 0.05; gm.player.pos.set(-2, 0, 11.5); });
  await shot('animals-close', 400);
  await g(() => { const gm = window.__game; gm.wildlife.frozen = false; gm.player.pos.set(0, 0, 10); });
  await page.waitForTimeout(600);
  const states = await g(() => window.__game.wildlife.animals.map((a) => a.state));
  ok('animals scared when close (flee/fly)', states.some((s) => s === 'flee' || s === 'fly'), states.join(','));
  // kill each with direct hits, check drops after processing
  await g(() => { const gm = window.__game; gm.wildlife.newDay(); gm.combat.give('knife'); });
  const kinds = ['hare', 'fox', 'pheasant', 'deer'];
  for (const k of kinds) {
    const r = await g(async (k) => {
      const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
      const a = W.spawn(k, new V(0, 0, 10));
      W.hit(a, 999, a.pos.clone().setY(0.3), new V(0, 0, -1), 'pistol');
      gm.player.pos.set(0, 0, 11);
      for (let i = 0; i < 40 && !(a.t > 0.7); i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      const it = gm['nearestInteractable']();
      const lbl = it?.label();
      if (!gm.combat.owned.includes('knife')) gm.combat.owned.push('knife');
      it?.act();
      // round 17: the kill opens a loot window – take everything, the carcass goes
      await new Promise((r) => setTimeout(r, 200));
      [...document.querySelectorAll('.stwin .acts button')].find((b) => /Vzít vše/.test(b.textContent))?.click();
      await new Promise((r) => setTimeout(r, 300));
      return { lbl, left: W.animals.length };
    }, k);
    ok(`kill + process ${k}`, /Zpracovat/.test(r.lbl ?? '') && r.left === 0, JSON.stringify(r));
  }
  const inv = await g(() => { const i = window.__game.state.inventory; return ['haremeat', 'harefur', 'foxfur', 'pheasantmeat', 'feather', 'venison', 'deerhide'].map((k) => `${k}${i.count(k)}`).join(' '); });
  ok('drops in inventory', !/0( |$)/.test(inv), inv);
  // dead pheasant falls from the sky
  const fall = await g(async () => { const gm = window.__game; const V = gm.player.pos.constructor; const a = gm.wildlife.spawn('pheasant', new V(5, 0, 5)); a.pos.y = 4; a.state = 'fly'; gm.wildlife.hit(a, 99, a.pos.clone(), new V(0, 0, -1), 'vz58'); for (let i = 0; i < 60 && a.pos.y > 0; i++) await new Promise((r) => setTimeout(r, 100)); return a.pos.y; });
  ok('shot pheasant falls to the ground', fall < 0.01, String(fall));
  // ammo limits
  const am = await g(() => {
    const gm = window.__game; const inv = gm.state.inventory;
    inv.slots = inv.slots.map(() => null); // round 17: the loot (bones, claws, sinew…) filled the backpack
    const a = inv.add('ammo9', 40); const s = inv.add('shells', 10);
    inv.add('ropebelt', 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === 'ropebelt'));
    inv.add('pouch', 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === 'pouch'));
    const a2 = inv.add('ammo9', 40); const s2 = inv.add('shells', 10);
    gm.combat.give('pistol'); gm.combat.give('shotgun');
    return { a, s, a2, s2, magP: gm.combat.mag.pistol, magS: gm.combat.mag.shotgun, belt: gm.gear.equip.belt };
  });
  ok('ammo caps 17/4 then pouch 34/8, mags 17 & 4', am.a === 17 && am.s === 4 && am.a2 === 17 && am.s2 === 4 && am.magP === 17 && am.magS === 4, JSON.stringify(am));
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 4); gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.1; gm.rig.dist = 2.6; });
  await shot('pouch-on', 700);
  // live spawn: walk-in from the fence
  const live = await g(async () => { const gm = window.__game; gm.player.pos.set(-30, 0, 30); const a = gm.wildlife.spawn('deer'); const p0 = a.pos.clone(); await new Promise((r) => setTimeout(r, 3000)); return { moved: p0.distanceTo(a.pos), st: a.state }; });
  ok('spawned animal walks in', live.moved > 1, JSON.stringify(live));
}
