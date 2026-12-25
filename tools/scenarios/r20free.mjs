// Round 20 – Free play with Survival merged in (Arena dropped): bars always on, weapons in the garden + safe code,
// boar / badger / stag fight back (crouching avoids it), knock-out → bed next morning −20 % money, night raid:
// claw marks, fence + hutch repair, night with a half-HP mutant without a brood, a rabbit eaten, kill → bounty,
// morning report, save → reload keeps the raid state.  Run with MODE=free (TESTER=1 optional).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);
  const seen = [];
  const skipDialogs = async () => {
    for (let i = 0; i < 60; i++) {
      const s = await g(() => ({ d: window.__game.dialog.open, b: window.__game.farm.busy, t: document.querySelector('.dialog')?.textContent ?? '' }));
      if (!s.d && !s.b) return;
      if (s.d) seen.push(s.t);
      if (s.d) await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); });
      await sleep(250);
    }
  };
  await page.evaluate(() => { window.__skipProc = true; });
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  const intro = await g(() => document.querySelector('.farmstart')?.textContent ?? '');
  ok('start window mentions animals fighting back + raids', /divočák, jelen a jezevec/.test(intro) && /mutant/.test(intro), intro.slice(0, 120));
  await page.locator('.farmstart .foot button.primary').click();
  await sleep(1500);
  await skipDialogs();
  await g(() => { const gm = window.__game; gm.env.min = 10 * 60; });

  // ---- bars + weapons + safe code
  const ui = await g(() => {
    const gm = window.__game;
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const hp = document.querySelector('.cbar');
    const vits = [...document.querySelectorAll('.vit')].map(vis);
    return { hp: vis(hp), hpFull: gm.combat.hp === gm.combat.maxHp, vits, weapons: ['pistol', 'vz58', 'shotgun', 'shovel', 'axe', 'bow'].map((w) => !!gm.combat.worldWeapon(w) || gm.combat.pickups.some((p) => !p.taken)), code: gm.combat.safeCode, obj: document.querySelector('.objective')?.textContent ?? '' };
  });
  ok('HP bar on screen even at full HP', ui.hp && ui.hpFull, JSON.stringify(ui));
  ok('satiety + warmth bars on screen', ui.vits.length >= 2 && ui.vits.every(Boolean), JSON.stringify(ui.vits));
  ok('weapons lie in the garden', ui.weapons.every(Boolean));
  ok('safe code random + in the objectives', ui.code !== '0000' && ui.obj.includes(ui.code), `${ui.code} · ${ui.obj.slice(0, 200)}`);
  await shot('f20-hud', 300);

  // ---- angry animals
  const spawn = (kind, dx, dz, crouch = false) => g(({ kind, dx, dz, crouch }) => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    for (const a of [...W.animals]) W.remove(a);
    gm.player.pos.set(0, 0, 14); gm.player.crouched = crouch; gm.player.yaw = 0;
    gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.15; gm.rig.dist = 4.5;
    gm.combat.hp = gm.combat.maxHp; gm.combat.iframes = 0; gm.combat.refreshHud();
    const a = W.spawn(kind, new V(dx, 0, 14 + dz)); a.state = 'idle'; a.t = 0; a.life = 999; a.pos.y = 0; a.root.visible = true; a.yaw = Math.atan2(-dx, -dz);
    return a.state;
  }, { kind, dx, dz, crouch });
  // boar: 4 m away, standing → charges and hurts
  await spawn('boar', 0, -4.5);
  await sleep(600);
  const b1 = await g(() => window.__game.wildlife.animals[0]?.state);
  await shot('f20-boar-charge', 200);
  await page.waitForFunction(() => window.__game.combat.hp < window.__game.combat.maxHp, null, { timeout: 20000 }).catch(() => {});
  const b2 = await g(() => ({ hp: window.__game.combat.hp, st: window.__game.wildlife.animals[0]?.state }));
  ok('boar close by charges at her', b1 === 'charge', b1);
  ok('…and hurts her (15–20 before armour)', b2.hp <= 85 && b2.hp >= 80, JSON.stringify(b2));
  await shot('f20-boar-hit', 100);
  // crouched next to a boar: nothing
  await spawn('boar', 0, -4.5, true);
  await sleep(1500);
  const b3 = await g(() => ({ st: window.__game.wildlife.animals[0]?.state, hp: window.__game.combat.hp, max: window.__game.combat.maxHp }));
  ok('crouched she can sneak past a boar', b3.st !== 'charge' && b3.hp === b3.max, JSON.stringify(b3));
  await g(() => { window.__game.player.crouched = false; });
  // badger: bites when she is right next to it
  await spawn('badger', 0, -2.4);
  await page.waitForFunction(() => window.__game.combat.hp < window.__game.combat.maxHp, null, { timeout: 15000 }).catch(() => {});
  const bd = await g(() => ({ hp: window.__game.combat.hp, st: window.__game.wildlife.animals[0]?.state }));
  ok('badger bites (6–8)', bd.hp >= 92 && bd.hp <= 94, JSON.stringify(bd));
  // stag: does not attack unprovoked, a wound turns it
  await spawn('stag', 0, -9);
  await sleep(900);
  const s1 = await g(() => window.__game.wildlife.animals[0]?.state);
  await g(() => { const gm = window.__game; const a = gm.wildlife.animals[0]; gm.wildlife.hit(a, 10, a.pos.clone().setY(1), new (gm.player.pos.constructor)(0, 0, -1), 'pistol'); });
  await sleep(300);
  const s2 = await g(() => window.__game.wildlife.animals[0]?.state);
  ok('stag runs from her, but a wounded one attacks', s1 !== 'charge' && s2 === 'charge', `${s1} → ${s2}`);
  await page.waitForFunction(() => window.__game.combat.hp < window.__game.combat.maxHp, null, { timeout: 20000 }).catch(() => {});
  ok('stag antlers hurt (18–22)', await g(() => { const c = window.__game.combat; return c.maxHp - c.hp >= 18 && c.maxHp - c.hp <= 22; }), String(await g(() => window.__game.combat.hp)));
  await shot('f20-stag', 100);

  // ---- knock-out: HP 0 from a boar → bed next morning, −20 % money, half HP
  const k0 = await g(() => ({ day: window.__game.farm.day, money: window.__game.farm.money }));
  await spawn('boar', 0, -3);
  await g(() => { const c = window.__game.combat; c.hp = 4; c.refreshHud(); });
  await page.waitForFunction(() => window.__game.player.dead, null, { timeout: 20000 }).catch(() => {});
  await shot('f20-ko', 300);
  await page.waitForFunction(() => window.__game.dialog.open && window.__game.farm.day > 1, null, { timeout: 20000 }).catch(() => {});
  await shot('f20-ko-morning', 600);
  seen.length = 0;
  await skipDialogs();
  const koTxt = seen.join(' | ');
  const k1 = await g(() => { const gm = window.__game; return { day: gm.farm.day, money: gm.farm.money, hp: gm.combat.hp, max: gm.combat.maxHp, dead: gm.player.dead, bed: Math.hypot(gm.player.pos.x - 3, gm.player.pos.z - -19), pos: gm.player.pos.toArray().map((v) => +v.toFixed(1)) }; });
  ok('KO: next morning in bed, half HP', k1.day === k0.day + 1 && !k1.dead && Math.abs(k1.hp - k1.max / 2) < 3, JSON.stringify(k1));
  ok('KO costs 20 % of her money', k1.money === k0.money - Math.round(k0.money * 0.2), `${k0.money} → ${k1.money}`);
  ok('KO morning report says she passed out', /Ráno😵/.test(koTxt), koTxt.slice(0, 120));

  // ---- raid: claw marks in the morning
  await g(() => { const gm = window.__game; for (const a of [...gm.wildlife.animals]) gm.wildlife.remove(a); gm.combat.hp = gm.combat.maxHp; gm.combat.refreshHud(); });
  const line = await g(() => { const r = window.__game.farm.raids; r.skip = 0; r.rand = () => 0; const l = r.morning(5); r.rand = Math.random; return l; });
  const r0 = await g(() => { const gm = window.__game; const r = gm.farm.raids; const it = gm.interactables.find((i) => /Zpevnit plot/.test(i.label())); return { pending: r.pending, fence: r.fenceHp, side: r.side, boards: r.boards.visible, it: it ? [it.x, it.z] : null, obj: document.querySelector('.objective')?.textContent ?? '', mk: gm.markers().filter((m) => m.k === 'goal' && m.big).length }; });
  ok('raid morning: claw marks + warning line', r0.pending && r0.fence === 50 && r0.boards && /stopy obřích drápů/.test(line), JSON.stringify(r0).slice(0, 200));
  await g(() => window.__game.refreshObjective());
  const obj = await g(() => document.querySelector('.objective')?.textContent ?? '');
  ok('objectives: reinforce the fence + mutant tonight', /Zpevnit plot/.test(obj) && /V noci přijde mutant/.test(obj), obj.slice(0, 220));
  // reinforce: hammer + planks at the gap
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.add('hammer', 1); inv.add('plank', 3); inv.add('firewood', 2); });
  const lbl = await g(async () => { const gm = window.__game; const it = gm.interactables.find((i) => /Zpevnit plot/.test(i.label())); gm.player.pos.set(it.x, 0, it.z); await new Promise((r) => setTimeout(r, 400)); return gm['nearestInteractable']()?.label() ?? ''; });
  ok('fence gap interactable', /Zpevnit plot/.test(lbl), lbl);
  await page.keyboard.press('KeyE'); await sleep(250); await page.keyboard.press('KeyE'); await sleep(250);
  const f1 = await g(() => window.__game.farm.raids.fenceHp);
  ok('two planks → fence 100 %', f1 === 100, String(f1));
  await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /Zpevnit plot/.test(i.label())) ?? { x: 0, z: 0 }; const s = gm.farm.raids; void s; gm.rig.yaw = gm.rig.targetYaw = Math.atan2(-it.x, -it.z) + Math.PI; gm.rig.pitch = 0.15; gm.rig.dist = 4; });
  await shot('f20-fence', 500);
  // hutch repair from its back side
  await g(() => { window.__game.farm.raids.hutchHp = 60; });
  const hl = await g(async () => { const gm = window.__game; const it = gm.interactables.find((i) => /Opravit králíkárnu/.test(i.label())); gm.player.pos.set(it.x, 0, it.z); await new Promise((r) => setTimeout(r, 400)); return gm['nearestInteractable']()?.label() ?? ''; });
  await page.keyboard.press('KeyE'); await sleep(250);
  const h1 = await g(() => window.__game.farm.raids.hutchHp);
  ok('hutch mended (+25 per plank)', /Opravit králíkárnu/.test(hl) && h1 === 85, `${hl} · ${h1}`);

  // ---- save → reload keeps the raid
  await g(() => window.__game.save());
  const saved = await g(() => JSON.parse(localStorage.getItem('rh.save.free.v1')).farm.raids);
  ok('raid state saved', saved.pending && saved.fenceHp === 100 && saved.hutchHp === 85, JSON.stringify(saved));

  // ---- the night: bed → "Start the night"
  const heads0 = await g(() => window.__game.farm.heads());
  const money0 = await g(() => window.__game.farm.money);
  await g(async () => { const gm = window.__game; const it = gm.interactables.find((i) => /Jít spát/.test(i.label())); gm.player.pos.set(it.x, 0, it.z); await new Promise((r) => setTimeout(r, 400)); });
  await page.keyboard.press('KeyE');
  await sleep(500);
  const sleepWin = await g(() => document.querySelector('.window')?.textContent ?? '');
  ok('bed on a raid day: "Start the night"', /Dnes v noci přijde mutant/.test(sleepWin) && /Začít noc/.test(sleepWin), sleepWin.slice(0, 120));
  await page.locator('.window button', { hasText: 'Začít noc' }).click();
  await page.waitForFunction(() => window.__game.farm.raids.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
  await page.waitForFunction(() => window.__game.combat.enemies[0]?.state !== 'intro', null, { timeout: 30000 }).catch(() => {});
  const n0 = await g(() => { const gm = window.__game; const b = gm.combat.enemies[0]; const full = b.constructor.hpFor(b.breed, 0, 0); return { phase: gm.state.phase, hp: b.hp, max: b.maxHp, full, pending: gm.combat.pendingHp, n: gm.combat.enemies.length, bar: getComputedStyle(document.querySelector('.bossbar')).display }; });
  ok('night: one mutant with half the story HP, no brood', n0.phase === 'boss' && n0.n === 1 && n0.max === Math.round(n0.full * 0.5) && n0.pending === 0 && n0.bar !== 'none', JSON.stringify(n0));
  await g(() => { const gm = window.__game; const b = gm.combat.enemies[0]; gm.player.pos.set(b.pos.x * 0.8, 0, b.pos.z * 0.8); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(gm.player.pos.x - b.pos.x, gm.player.pos.z - b.pos.z); gm.rig.pitch = 0.15; });
  await shot('f20-night', 800);
  // the mutant at the hutch while she is far: a rabbit is eaten
  await g(() => { const gm = window.__game; const r = gm.farm.raids; r.fenceHp = 0; r.hutchHp = 4; const b = gm.combat.enemies[0]; b.teleport(gm.research.hutch.boxAnchors[1].x + 1.6, gm.research.hutch.boxAnchors[1].z); gm.player.pos.set(-20, 0, -30); });
  await page.waitForFunction((h) => window.__game.farm.heads() < h, heads0, { timeout: 60000 }).catch(() => {});
  const ate = await g(() => { const gm = window.__game; const b = gm.combat.enemies[0]; const r = gm.farm.raids; return { heads: gm.farm.heads(), lost: r.lostTonight, dbg: b && { st: b.state, alive: b.alive, pos: b.pos.toArray().map((v) => +v.toFixed(1)), raid: b.raid?.toArray().map((v) => +v.toFixed(1)), m: r.track.get(b), hh: r.hutchHp, rs: r.state, nt: +r.nightT.toFixed(1), act: gm.combat.active, pl: gm.player.pos.toArray().map((v) => +v.toFixed(1)), dead: gm.player.dead, n: gm.combat.enemies.length, win: gm.hud.window, paused: gm.paused, dlg: gm.dialog.open, stop: gm.timeStopped?.(), busy: gm.farm.busy, rbusy: r.busy } }; });
  ok('mutant gnawed the hutch open and ate a rabbit', ate.heads === heads0 - 1 && ate.lost.length === 1, JSON.stringify(ate));
  await g(() => { const gm = window.__game; const b = gm.combat.enemies[0]; gm.player.pos.set(b.pos.x - 4, 0, b.pos.z + 2); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(4, -2); });
  await shot('f20-hutch-raid', 500);
  // kill it → no burst, bounty, morning report (the dice say "raid" – the next morning must still be quiet)
  await g(() => { window.__game.farm.raids.rand = () => 0; });
  await g(() => { const gm = window.__game; const b = gm.combat.enemies[0]; const V = gm.player.pos.constructor; gm.combat['damageEnemy'](b, 99999, b.vis.root, b.pos.clone().setY(1), new V(0, 1, 0), new V(0, 0, 1), 'pistol', false); });
  await sleep(2500);
  const burst = await g(() => window.__game.combat.enemies.length);
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  const killTxt = await g(() => document.querySelector('.dialog')?.textContent ?? '');
  ok('killed: no brood, raid report', burst <= 1 && /Noční nájezd/.test(killTxt), `${burst} · ${killTxt.slice(0, 100)}`);
  await skipDialogs();
  await page.waitForFunction(() => !window.__game.farm.busy && window.__game.farm.raids.state === 'day', null, { timeout: 30000 }).catch(() => {});
  await skipDialogs();
  const m1 = await g(() => { const gm = window.__game; return { phase: gm.state.phase, day: gm.farm.day, money: gm.farm.money, pending: gm.farm.raids.pending, skip: gm.farm.raids.skip, ach: !!gm.achievements.got.raidkill, enemies: gm.combat.enemies.length, override: gm.env.override, active: gm.combat.active }; });
  ok('morning after: day + 1, bounty paid, raid over', m1.phase === 'raise' && m1.money >= money0 + 400 && !m1.pending && m1.enemies === 0 && !m1.active && m1.override === null && m1.ach, JSON.stringify(m1));
  ok('never two raids in a row (dice forced "raid", the morning after stays quiet)', !m1.pending && m1.skip === 0, JSON.stringify(m1));
  await g(() => { window.__game.farm.raids.rand = Math.random; });
  await shot('f20-morning', 300);
  // badges: arena / survival ones hidden, raid ones listed
  await g(() => window.__game.hud.openPhone('ach'));
  await sleep(500);
  const ach = await g(() => document.querySelector('.phone-win')?.textContent ?? '');
  ok('badges: no arena/survival, raid badges listed', !/Gladiátorka|V Přežití/.test(ach) && /Lovkyně mutantů/.test(ach) && /Ochránkyně/.test(ach));
  await g(() => window.__game.hud.closeWindow());
}
