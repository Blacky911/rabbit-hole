// Modular carrying (packs / belts with mounts, modules, thigh bag, weight → speed), rod & smoker as items,
// old-save migration, bow draw + arrow kinds (damage, loot, R cycles).  Run with MODE=free.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 40; i++) {
    const s = await g(() => ({ d: window.__game.dialog.open, b: window.__game.farm.busy }));
    if (!s.d && !s.b) break;
    await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); });
    await page.waitForTimeout(200);
  }
  const st = () => g(() => {
    const gm = window.__game;
    const G = gm.gear;
    return { size: gm.state.inventory.size, kg: +G.weight().toFixed(2), speed: +G.speedMul().toFixed(3), equip: { ...G.equip }, mods: JSON.parse(JSON.stringify(G.mods)), cap9: G.ammoCap('ammo9'), capArrow: G.ammoCap('arrow') };
  });
  let s = await st();
  ok('base: 12 slots, no weight, 5 arrows of a kind', s.size === 12 && s.kg === 0 && s.speed === 1 && s.capArrow === 5 && s.cap9 === 17, JSON.stringify(s));
  // give items and equip through the inventory window (clicks)
  await g(() => {
    const inv = window.__game.state.inventory;
    for (const id of ['bag', 'leatherbelt', 'legbag', 'pocket', 'pouch', 'quiver', 'bigpouch', 'clothpocket']) inv.add(id, 1);
    window.__game.hud.openWindow('inventory');
  });
  await page.waitForTimeout(300);
  const equipById = async (id) => {
    const idx = await g((id) => window.__game.state.inventory.slots.findIndex((x) => x && x.id === id), id);
    await page.locator(`.invwin [data-inv="${idx}"]`).click();
    await page.waitForTimeout(100);
    await page.locator('.invwin .acts button.primary').first().click();
    await page.waitForTimeout(150);
  };
  for (const id of ['bag', 'leatherbelt', 'legbag', 'pouch', 'quiver', 'pocket', 'bigpouch']) await equipById(id);
  s = await st();
  ok('carriers + modules equipped', s.equip.back === 'bag' && s.equip.belt === 'leatherbelt' && s.equip.leg === 'legbag' && s.mods.belt.includes('pouch') && s.mods.belt.includes('quiver') && s.mods.back.filter(Boolean).length === 2, JSON.stringify(s));
  ok('slots: 12 + bag 6 + leg 2 + pocket 2 + bigpouch 4 = 26', s.size === 26, `${s.size}`);
  ok('ammo: pouch doubles 9 mm, quiver +20 arrows', s.cap9 === 34 && s.capArrow === 25, JSON.stringify(s));
  ok('weight slows her', s.kg > 2.5 && s.speed < 0.97, JSON.stringify(s));
  await page.screenshot({ path: `${out}/02-inventory.png` });
  // no free mount for the rag pocket (bag 2 full, belt 3: pouch, quiver, + one free?) – fill and try one more
  const full = await g(() => {
    const G = window.__game.gear;
    const inv = window.__game.state.inventory;
    const i = inv.slots.findIndex((x) => x && x.id === 'clothpocket');
    const a = G.attachMod(i); // belt has a third mount
    inv.add('clothpocket', 1);
    const j = inv.slots.findIndex((x) => x && x.id === 'clothpocket');
    const b = G.attachMod(j); // nothing free now
    return { a, b, mods: JSON.parse(JSON.stringify(G.mods)) };
  });
  ok('mounts are limited', full.a && !full.b, JSON.stringify(full));
  // detach a module by clicking its mount
  await g(() => window.__game.hud.refresh());
  await page.waitForTimeout(150);
  await page.locator('.invwin [data-mnt="back:0"]').click();
  await page.waitForTimeout(150);
  s = await st();
  ok('click on a mount takes the module off', s.mods.back[0] === null, JSON.stringify(s.mods));
  // swap the pack: modules move over
  const sw = await g(() => {
    const G = window.__game.gear;
    const inv = window.__game.state.inventory;
    inv.add('framepack', 1);
    const i = inv.slots.findIndex((x) => x && x.id === 'framepack');
    G.equipFromSlot(i);
    return { back: G.equip.back, mods: [...G.mods.back], bag: inv.count('bag'), size: inv.size };
  });
  ok('frame pack takes over the modules', sw.back === 'framepack' && sw.mods.length === 3 && sw.mods.filter(Boolean).length === 1 && sw.bag === 1, JSON.stringify(sw));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // look at her from behind and from the side
  await g(() => { const gm = window.__game; gm.player.pos.set(-8, 0, 20); gm.rig.yaw = gm.player.yaw + Math.PI; gm.rig.dist = 3; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/03-back.png` });
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.player.yaw + Math.PI / 2; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/04-side.png` });

  // rod & smoker are real items
  const rod = await g(() => {
    const gm = window.__game;
    const fish = gm.interactables.find((i) => /molo|Molo|pier/i.test(i.label()));
    const before = fish.label();
    gm.state.inventory.add('rod', 1);
    const after = fish.label();
    return { before, after, has: gm.gear.has('rod') };
  });
  ok('rod in the bag enables fishing', /potřebuješ prut/.test(rod.before) && /Rybařit/.test(rod.after) && rod.has, JSON.stringify(rod));
  const craft = await g(() => { const { RECIPES } = window.__gearRecipes ?? {}; return true; });
  void craft;

  // the test runs long: keep her fed (hunger drains HP) and the day from ending
  await g(() => { const gm = window.__game; setInterval(() => { gm.vitals.food = gm.vitals.warm = 100; gm.combat.hp = 100; gm.env.min = Math.min(gm.env.min, 12 * 60); }, 200); });
  const cap = await g(() => {
    const inv = window.__game.state.inventory;
    const a = inv.add('arrow', 50);
    const b = inv.add('arrowhunt', 50);
    return { a, b, total: inv.count('arrow') + inv.count('arrowhunt') };
  });
  ok('round 17: each arrow kind has its own limit (basic quiver 25, hunting 5 loose)', cap.total === 30 && cap.b === 5, JSON.stringify(cap));

  // bow: draw strength and arrow kinds
  const bow = await g(async () => {
    const gm = window.__game;
    const c = gm.combat;
    const W = gm.wildlife;
    const V = gm.player.pos.constructor;
    c.give('bow');
    c.equip('bow');
    const frames = [];
    if (!c.__wrapped) {
      const orig = c.update.bind(c);
      c.update = (dt, blocked) => { frames.push(`${blocked ? 'B' : '-'}${gm.input.mouseDown ? 'D' : 'u'}${c.drawT > 0 ? 'w' : '.'}${c.mag.bow}`); if (frames.length > 400) frames.shift(); orig(dt, blocked); };
      c.__wrapped = true;
    }
    const shoot = async (hold, type) => {
      frames.length = 0;
      W.animals.slice().forEach((a) => W.remove(a));
      W.spawnT = 9999;
      W.frozen = true; // a still target
      gm.aim['toggled'] = true; // round 17: aimed shot (hip fire with the bow scatters)
      gm.player.pos.set(0, 0, 20);
      gm.player.crouched = false;
      const a = W.spawn('deer', new V(0.6, 0, 13));
      a.state = 'idle'; a.t = -999; a.hp = 999;
      gm.player.yaw = Math.PI; gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.02;
      for (const k of ['arrow', 'arrowhunt', 'arrowwar']) gm.state.inventory.remove(k, gm.state.inventory.count(k));
      c.arrowType = type;
      c.mag.bow = 0;
      c.reloadT = 0;
      c.cd = 0;
      gm.state.inventory.add(type, 2);
      c.reload();
      for (let i = 0; i < 200 && (c.reloadT > 0 || c.mag.bow === 0); i++) await new Promise((r) => setTimeout(r, 50));
      // aim straight at the middle of the deer's body (this tests damage, not aiming)
      const center = a.pos.clone().setY(0.75);
      gm.aimTarget = () => center.clone();
      await new Promise((r) => setTimeout(r, 200));
      const magBefore = c.mag.bow;
      gm.input.mouseDown = true;
      gm.input.mouseClicked = true; // like a real button press
      const t0 = performance.now();
      let paused = 0;
      const unpause = () => { gm.vitals.food = gm.vitals.warm = 100; gm.combat.hp = 100; if (gm.hud.window !== 'none' || gm.paused) { paused++; gm.hud.closeWindow(); gm.paused = false; } };
      let maxDraw = 0;
      const fStart = frames.length;
      while (performance.now() - t0 < hold) { maxDraw = Math.max(maxDraw, c.drawT); unpause(); gm.input.mouseDown = true; gm.rig.yaw = gm.rig.targetYaw = 0; await new Promise((r) => setTimeout(r, 30)); }
      gm.input.mouseDown = false;
      for (let i = 0; i < 40 && a.hp === 999; i++) { unpause(); await new Promise((r) => setTimeout(r, 50)); }
      return { dmg: +(999 - a.hp).toFixed(1), spoiled: !!a.spoiled, nocked: c.nocked, fr: frames.filter((f, i, a) => i === 0 || f !== a[i - 1]).slice(-20).join(' '), paused, win: gm.hud.window, dlg: gm.dialog.open, st: gm.state.phase, ph: gm.state.phase, en: gm.input.enabled, dead: gm.player.dead, magBefore, magAfter: c.mag.bow, cur: c.current, maxDraw: +maxDraw.toFixed(2), inv: gm.state.inventory.count(type), fired: frames.slice(fStart).some((f) => f.endsWith('0')), aim: gm.aimTarget().toArray().map((v) => +v.toFixed(1)) };
    };
    const quick = await shoot(150, 'arrow');
    const full = await shoot(2500, 'arrow');
    const hunt = await shoot(2500, 'arrowhunt');
    const war = await shoot(2500, 'arrowwar');
    return { quick, full, hunt, war };
  });
  ok('longer draw = more damage', bow.full.dmg > bow.quick.dmg * 1.8 && bow.quick.dmg > 0, JSON.stringify(bow));
  ok('hunting arrows hit game harder, war arrows spoil the loot', bow.hunt.dmg > bow.full.dmg * 1.4 && bow.war.spoiled && !bow.hunt.spoiled, JSON.stringify(bow));
  // R cycles the arrow kind
  const cyc = await g(async () => {
    const gm = window.__game;
    const c = gm.combat;
    const inv = gm.state.inventory;
    for (const k of ['arrow', 'arrowhunt', 'arrowwar']) inv.remove(k, inv.count(k));
    inv.add('arrow', 3); inv.add('arrowwar', 3);
    const before = c.mag.bow > 0 ? c.nocked : c.arrowType;
    gm.input.press('KeyR');
    await new Promise((r) => setTimeout(r, 300));
    for (let i = 0; i < 80 && c.mag.bow === 0; i++) await new Promise((r) => setTimeout(r, 50));
    return { before, after: c.nocked, mag: c.mag.bow, hud: document.querySelector('.wbar')?.textContent };
  });
  ok('R switches the arrow kind', cyc.before !== cyc.after && cyc.mag === 1, JSON.stringify(cyc));
  await page.screenshot({ path: `${out}/05-bow.png` });
  // draw meter visible while drawing
  const meter = await g(async () => {
    const gm = window.__game;
    gm.combat.cd = 0;
    gm.input.mouseDown = true;
    await new Promise((r) => setTimeout(r, 500));
    const vis = getComputedStyle(document.querySelector('.drawbar')).display;
    return vis;
  });
  await page.screenshot({ path: `${out}/06-drawing.png` });
  await g(() => { window.__game.input.mouseDown = false; });
  ok('draw meter shows while drawing', meter === 'block', meter);

  // old save migration: belt "pouch", 8-slot bag, rod/smoker flags
  const mig = await g(() => {
    const gm = window.__game;
    const G = gm.gear;
    const inv = gm.state.inventory;
    inv.slots = new Array(20).fill(null);
    G.restore({ equip: { head: null, body: null, hands: null, back: 'bag', charm: null, belt: 'pouch' }, flags: { rod: true, smoker: true }, crafted: {} });
    return { equip: { ...G.equip }, mods: JSON.parse(JSON.stringify(G.mods)), rod: inv.count('rod'), smoker: inv.count('smoker'), flags: G.flags, size: inv.size, cap9: G.ammoCap('ammo9') };
  });
  ok('old save migrates', mig.equip.belt === 'ropebelt' && mig.mods.belt[0] === 'pouch' && mig.mods.back[0] === 'pocket' && mig.rod === 1 && mig.smoker === 1 && !mig.flags.rod && mig.cap9 === 34, JSON.stringify(mig));
}
