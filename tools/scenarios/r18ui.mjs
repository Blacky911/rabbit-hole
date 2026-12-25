// Round 18 (UI and fixes): 1 no hunger in the story, 2 the phone stops time, 5 the bin, 6 blood dries, 8 carcasses
// gone overnight, 9 vz. 58 iron sights, 10 3D figure in the inventory, 13 no goulash task, 14 nothing sunk into floors,
// 15 just "Pistol", 16 shotgun shell kinds.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.env.min = 10 * 60; });
  await page.waitForTimeout(300);

  // ---- 1 no hunger in the research story
  await g(() => { window.__game.vitals.food = 5; });
  await page.waitForTimeout(1500);
  const v1 = await g(() => { const gm = window.__game; return { food: gm.vitals.food, no: gm.vitals.noHunger, toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|') }; });
  ok('1 story: satiety stays full, no hunger toast', v1.no && v1.food === 100 && !/Kručí/.test(v1.toasts), JSON.stringify(v1));
  const v2 = await g(() => { const gm = window.__game; gm.combat.hp = 50; gm.state.inventory.add('apple', 1); const r = gm.vitals.eat('apple'); return { r, hp: gm.combat.hp, apples: gm.state.inventory.count('apple') }; });
  ok('1 story: an apple heals instead', v2.r && v2.hp === 58 && v2.apples === 0, JSON.stringify(v2));

  // ---- 2 the phone stops the game world
  const t0 = await g(() => window.__game.env.min);
  await page.waitForTimeout(1500);
  const t1 = await g(() => window.__game.env.min);
  await g(() => window.__game.hud.openPhone('map'));
  const tp0 = await g(() => window.__game.env.min);
  await page.waitForTimeout(2000);
  const tp1 = await g(() => window.__game.env.min);
  await g(() => window.__game.hud.phoneGo('ach'));
  await page.waitForTimeout(800);
  const tp2 = await g(() => window.__game.env.min);
  await g(() => window.__game.hud.closeWindow());
  await page.waitForTimeout(1500);
  const t2 = await g(() => window.__game.env.min);
  ok('2 clock runs without the phone', t1 > t0, `${t0}→${t1}`);
  ok('2 clock stops with the phone open (map, badges)', tp1 === tp0 && tp2 === tp0, `${tp0}→${tp1}→${tp2}`);
  ok('2 clock runs again after closing', t2 > tp2, `${tp2}→${t2}`);
  // since round 18b the inventory stops time too
  await g(() => window.__game.hud.openWindow('inventory'));
  const ti0 = await g(() => window.__game.env.min);
  await page.waitForTimeout(1500);
  const ti1 = await g(() => window.__game.env.min);
  ok('2 inventory stops time too', ti1 === ti0, `${ti0}→${ti1}`);

  // ---- 10 3D figure + 5 the bin
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.add('scrap', 3); inv.add('vest', 1); inv.add('pot', 1); gm.gear.wear('vest'); gm.gear.wear('pot'); gm.hud.refresh(); });
  await page.waitForTimeout(600);
  const c = await g(() => { const cv = document.querySelector('.doll canvas.doll3d'); return cv && { w: cv.width, h: cv.height, bin: !!document.querySelector('.invwin [data-bin]'), svg: !!document.querySelector('.doll svg') }; });
  ok('10 inventory shows a 3D figure (canvas, no drawn silhouette)', c && c.w > 0 && !c.svg, JSON.stringify(c));
  await shot('i01-inventory-3d', 300);
  // drag on the figure → camera turns
  const y0 = await g(() => window.__doll.yaw);
  const cb = await page.locator('.doll canvas.doll3d').boundingBox();
  await page.mouse.move(cb.x + 165, cb.y + 200);
  await page.mouse.down();
  await page.mouse.move(cb.x + 265, cb.y + 205, { steps: 8 });
  await page.mouse.up();
  const y1 = await g(() => window.__doll.yaw);
  ok('10 drag turns the camera round her', Math.abs(y1 - y0) > 0.5, `${y0.toFixed(2)}→${y1.toFixed(2)}`);
  await shot('i02-inventory-turned', 300);
  // 5: drag scrap into the bin → gone without asking
  ok('5 the bin is in the inventory', c && c.bin);
  const si = await g(() => window.__game.state.inventory.slots.findIndex((s) => s?.id === 'scrap'));
  const sb = await page.locator(`.inv-grid [data-inv="${si}"]`).boundingBox();
  const bb = await page.locator('.invwin [data-bin]').boundingBox();
  await page.mouse.move(sb.x + 30, sb.y + 30);
  await page.mouse.down();
  await page.mouse.move(bb.x + 34, bb.y + 34, { steps: 10 });
  await page.screenshot({ path: `${out}/i03-drag-to-bin.png` });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await g(() => ({ scrap: window.__game.state.inventory.count('scrap'), confirm: [...document.querySelectorAll('.invwin button')].some((b) => /Opravdu|Do koše/.test(b.textContent)) }));
  ok('5 drag into the bin destroys at once (no confirm button)', after.scrap === 0 && !after.confirm, JSON.stringify(after));
  // gamepad-style: pick (select) an item, then press the bin
  await g(() => { window.__game.state.inventory.add('rope', 2); window.__game.hud.refresh(); });
  const ri = await g(() => window.__game.state.inventory.slots.findIndex((s) => s?.id === 'rope'));
  await page.locator(`.inv-grid [data-inv="${ri}"]`).click();
  await page.locator('.invwin [data-bin]').click();
  await page.waitForTimeout(200);
  ok('5 select + bin (gamepad way) destroys', (await g(() => window.__game.state.inventory.count('rope'))) === 0);
  // worn piece dragged straight to the bin
  const pb = await page.locator('.doll [data-eq="head"]').boundingBox();
  await page.mouse.move(pb.x + 30, pb.y + 30);
  await page.mouse.down();
  await page.mouse.move(bb.x + 34, bb.y + 34, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  ok('5 worn pot dragged to the bin is gone', await g(() => !window.__game.gear.equip.head && window.__game.state.inventory.count('pot') === 0));
  // drop onto the figure = put on
  await g(() => { window.__game.state.inventory.add('cap', 1); window.__game.hud.refresh(); });
  const ci = await g(() => window.__game.state.inventory.slots.findIndex((s) => s?.id === 'cap'));
  if (ci >= 0) {
    const cb2 = await page.locator(`.inv-grid [data-inv="${ci}"]`).boundingBox();
    await page.mouse.move(cb2.x + 30, cb2.y + 30);
    await page.mouse.down();
    await page.mouse.move(cb.x + 165, cb.y + 150, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    ok('10 drop onto the 3D figure = equip', await g(() => window.__game.gear.equip.head === 'cap'));
    await shot('i04-cap-on', 300);
  }
  await g(() => window.__game.hud.closeWindow());

  // ---- 6 blood dries, 8 carcasses gone overnight
  const b = await g(() => {
    const gm = window.__game; const go = gm.combat.gore;
    go.clearPuddles(); go.puddle(1, 12, 0.3); go.puddle(1.3, 12, 0.3);
    const n0 = go.puddleCount; go.update(200); const n1 = go.puddleCount; go.update(45); const n2 = go.puddleCount;
    go.puddle(1, 12, 0.3); const n3 = go.puddleCount; gm.gear.clearGround(); const n4 = go.puddleCount;
    return { n0, n1, n2, n3, n4 };
  });
  ok('6 blood still there after 3 h 20 min, gone after 4 h', b.n0 === 2 && b.n1 === 2 && b.n2 === 0, JSON.stringify(b));
  ok('6 blood gone overnight', b.n3 === 1 && b.n4 === 0);
  const cc = await g(async () => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    const a = W.spawn('hare', new V(2, 0, 10));
    W.hit(a, 999, a.pos.clone().setY(0.3), new V(0, 0, -1), 'pistol');
    await new Promise((r) => setTimeout(r, 400));
    const dead = W.animals.filter((x) => x.state === 'dead').length;
    gm.gear.refillLine(); // what every night's sleep calls (story / farm)
    return { dead, left: W.animals.filter((x) => x.state === 'dead').length };
  });
  ok('8 unlooted carcass gone overnight', cc.dead === 1 && cc.left === 0, JSON.stringify(cc));

  // ---- 13 no goulash in the evening tasks
  const ev = await g(() => { const gm = window.__game; const ph = gm.state.phase; gm.state.phase = 'evening'; const o = gm.finale.objective(); gm.state.phase = ph; return o.list.map((x) => x.text); });
  ok('13 evening tasks without goulash', !ev.some((x) => /guláš/i.test(x)), JSON.stringify(ev));

  // ---- 15 just "Pistol"
  const pn = await g(() => { const gm = window.__game; gm.combat.give('pistol'); gm.combat.refreshHud(); return { hud: document.querySelector('.wbar')?.textContent ?? '', all: document.body.innerHTML.includes('Glock') }; });
  ok('15 no Glock anywhere on screen', !pn.all && /Pistole/.test(pn.hud), pn.hud);

  // ---- 16 shotgun shell kinds
  const s16 = await g(async () => {
    const gm = window.__game; const c = gm.combat; const inv = gm.state.inventory;
    c.give('shotgun'); c.mag.shotgun = 0; c.magnumIn = 0; inv.add('shells', 4); inv.add('magnum', 6); c.equip('shotgun');
    c['reload']();
    for (let i = 0; i < 300 && (c.reloadT > 0 || c.mag.shotgun === 0); i++) await new Promise((r) => setTimeout(r, 100));
    const a = { mag: c.mag.shotgun, mi: c.magnumIn, kind: c.loadedShell(), tag: document.querySelector('.wslot.on .a')?.textContent };
    return a;
  });
  ok('16 ordinary shells load first (picked kind)', s16.kind === 'shells' && s16.mi === 0 && s16.mag > 0 && /·/.test(s16.tag), JSON.stringify(s16));
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => window.__game.combat.magnumIn > 0 && window.__game.combat['reloadT'] <= 0, null, { timeout: 40000 }).catch(() => {});
  const s16b = await g(() => { const c = window.__game.combat; const inv = window.__game.state.inventory; return { mag: c.mag.shotgun, mi: c.magnumIn, kind: c.loadedShell(), shells: inv.count('shells'), magnum: inv.count('magnum'), tag: document.querySelector('.wslot.on .a')?.textContent, cls: document.querySelector('.wslot.on .a')?.className }; });
  ok('16 R switches to Magnum (shells go back to the pocket – round 19: 2 without a pouch)', s16b.kind === 'magnum' && s16b.mi === s16b.mag && s16b.shells === 2 && /M/.test(s16b.tag) && /magnum/.test(s16b.cls), JSON.stringify(s16b));
  await shot('s16-magnum-hud', 200);
  const dmg = await g(() => { const c = window.__game.combat; const save = c.serialize(); return { shell: save.shell, mi: save.magnumIn }; });
  ok('16 shell kind saved', dmg.shell === 'magnum' && dmg.mi > 0, JSON.stringify(dmg));

  // ---- 9 vz. 58: iron sights, no scope
  await g(() => { const gm = window.__game; gm.combat.give('vz58'); gm.combat.equip('vz58'); gm.player.pos.set(0, 0, 14); gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.05; gm.aim.toggled = true; });
  await page.waitForTimeout(1500);
  const sg = await g(() => { const s = document.querySelector('.aimov svg')?.innerHTML ?? ''; return { scope: s.includes('smask'), wood: s.includes('rwood'), fov: window.__game.rig.camera.fov }; });
  ok('9 vz. 58 aims with open sights (no scope)', !sg.scope && sg.wood && sg.fov > 28, JSON.stringify(sg));
  await shot('s09-vz58-sights', 200);
  await g(() => { window.__game.aim.toggled = false; });
  await page.waitForTimeout(800);

  // ---- 14 nothing sunk into a floor (all pickups, weapons, ammo; things dropped in every building)
  const floors = await g(() => {
    const gm = window.__game; const out = [];
    const check = (name, o, x, z, given) => {
      o.updateMatrixWorld(true);
      let min = Infinity;
      o.traverse((m) => { if (m.isMesh && m.geometry.type !== 'RingGeometry' && m.geometry.type !== 'OctahedronGeometry') { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); min = Math.min(min, b.min.y); } });
      const floor = given ?? gm.garden.surfaceY(x, z);
      out.push({ name, min: +min.toFixed(3), floor: +floor.toFixed(3), sunk: min < floor - 0.01 && !/-24\.8,-36\.2/.test(name) });
    };
    for (const p of gm.combat.pickups) if (!p.taken) check(`combat@${p.x.toFixed(1)},${p.z.toFixed(1)}`, p.obj, p.x, p.z, p.obj.position.y > 0.3 ? p.obj.position.y : undefined);
    for (const p of gm.pickups) if (p.count > 0) check(`pickup ${p.def.item}`, p.root, p.def.x, p.def.z, p.def.y);
    // drop a few things in the middle of every building
    for (const f of gm.garden.features.filter((f) => /shed|barn|greenhouse|house/.test(f.label ?? ''))) {
      for (const id of ['ammo762', 'plank', 'shells']) {
        gm.gear.dropAt(id, 1, f.x + 0.4, f.z + 0.7);
        const d = gm.gear['drops'][gm.gear['drops'].length - 1];
        check(`drop ${id} in ${f.label}`, d.obj, f.x + 0.4, f.z + 0.7);
      }
    }
    return out;
  });
  const sunkList = floors.filter((f) => f.sunk);
  ok('14 nothing sunk into a floor (pickups, weapons, ammo, drops in 4 buildings)', sunkList.length === 0 && floors.length > 20, `${floors.length} checked ${JSON.stringify(sunkList)}`);
  const inB = floors.filter((f) => /in place/.test(f.name)).map((f) => `${f.name}:${f.floor}`);
  console.log('   floors:', inB.join(' '));
  const barn = await g(() => { const gm = window.__game; const a = gm.combat.pickups[gm.combat.pickups.length - 1]; return { x: a.x, z: a.z, y: +a.obj.position.y.toFixed(3), floor: +gm.garden.surfaceY(a.x, a.z).toFixed(3) }; });
  ok('14 barn ammo can stands on the barn floor', barn.y >= barn.floor - 0.001 && barn.floor > 0, JSON.stringify(barn));
  await g(() => window.__game.gear.clearGround());
  await g(([x, z]) => { const gm = window.__game; gm.combat.equip(null); gm.player.pos.set(x + 1.8, 0, z + 0.6); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(-1.8, -0.6) + Math.PI; gm.rig.pitch = 0.45; gm.rig.dist = 1.8; }, [barn.x, barn.z]);
  await shot('f01-barn-ammo', 1500);
}
