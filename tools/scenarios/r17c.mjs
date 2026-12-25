// Round 17c (story feedback): varied game animal mix + more foxes, fox scarf over the vest, moon + stars at night,
// binoculars (B / d-pad ←) with animal labels, aim mode (right click / LT) with per-weapon sights, zoom and spread.
// Run with MODE=free.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 500, clip) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) }); };
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); }); await page.waitForTimeout(120); }
  // keep her fed and warm, the clock at noon
  await g(() => { const gm = window.__game; window.__keep = setInterval(() => { gm.vitals.food = 100; gm.vitals.warm = 100; gm.combat.hp = gm.combat.maxHp; if (!gm.env.override && !window.__freeClock) gm.env.min = 12 * 60; }, 200); });

  // ---- 1 + 6: game animal mix
  const mix = await g(() => {
    const W = window.__game.wildlife; const env = window.__game.env;
    const res = {};
    for (const hr of [8, 12]) {
      env.min = hr * 60;
      W.recent = [];
      const seq = []; for (let i = 0; i < 4000; i++) seq.push(W.pickKind());
      let run = 1, maxRun = 1; for (let i = 1; i < seq.length; i++) { run = seq[i] === seq[i - 1] ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
      const share = {}; for (const k of seq) share[k] = (share[k] ?? 0) + 1 / seq.length;
      let pairs = 0; for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]) pairs++;
      res[hr] = { maxRun, share: Object.fromEntries(Object.entries(share).map(([k, v]) => [k, Math.round(v * 1000) / 10])), repeat: Math.round((pairs / seq.length) * 1000) / 10 };
    }
    return res;
  });
  ok('1 never 3× the same kind in a row', mix[8].maxRun <= 2 && mix[12].maxRun <= 2, JSON.stringify(mix));
  ok('1 all kinds come (morning)', ['hare', 'fox', 'pheasant', 'deer'].every((k) => mix[8].share[k] > 5));
  const foxDay = (mix[8].share.fox * 7.5 + mix[12].share.fox * 6.5) / 14;
  ok('6 fox ≈ 8–12 % over the day (round 18 added boar, duck, badger, stag)', foxDay >= 7.5 && foxDay <= 12.5, `${foxDay.toFixed(1)} % (morning ${mix[8].share.fox}, midday ${mix[12].share.fox})`);
  ok('1 hare still the most common', mix[8].share.hare >= Math.max(mix[8].share.fox, mix[8].share.deer));

  // ---- 3: fox scarf over the vest / scale vest / coat
  for (const body of ['vest', 'scalevest', 'hidecoat']) {
    await g((body) => { const gm = window.__game; const G = gm.gear; G.equip.body = body; G.equip.charm = 'foxscarf'; G.apply(); gm.player.pos.set(-4, 0, 34); gm.player.frozen = true; gm.player.yaw = 0;
      const r = gm.rig; r.yaw = r.targetYaw = 0.35; r.dist = 1.6; r.pitch = 0.12; }, body);
    await shot(`c03-scarf-${body}`, 900, { x: 140, y: 120, width: 500, height: 480 });
  }
  const scarf = await g(() => { const p = window.__game.player; let n = 0; for (const o of Object.values(p.gearObjs)) if (o) o.traverse(() => n++); return n; });
  ok('3 scarf + vest built', scarf > 5);
  await g(() => { const G = window.__game.gear; G.equip.body = null; G.equip.charm = null; G.apply(); window.__game.rig.dist = 4.3; window.__game.player.frozen = false; });

  // ---- 4: moon + stars at night
  await g(() => { const gm = window.__game; gm.env.w0 = gm.env.w1 = 'clear'; gm.setTimeOfDay('night'); gm.player.pos.set(-14, 0, 21);
    const r = gm.rig; r.yaw = r.targetYaw = Math.atan2(-Math.cos(0.42), -Math.sin(0.42)); r.pitch = -0.35; });
  await shot('c04-night-sky', 1200);
  const sky = await g(() => { const s = window.__game.env.nightSky; return { stars: s.stars, moon: s.moonA, vis: s.group.visible, dark: window.__game.env.dark }; });
  ok('4 night: stars + moon visible', sky.stars > 0.8 && sky.moon > 0.8 && sky.vis, JSON.stringify(sky));
  await g(() => { const gm = window.__game; const r = gm.rig; r.yaw = r.targetYaw = Math.atan2(-Math.cos(0.42), -Math.sin(0.42)) + 0.25; r.pitch = 0.12; gm.player.pos.set(-30, 0, 20); });
  await shot('c04-night-pond', 1000);
  await g(() => { const gm = window.__game; gm.env.w0 = gm.env.w1 = 'overcast'; });
  await page.waitForTimeout(500);
  const sky2 = await g(() => { const s = window.__game.env.nightSky; return { stars: s.stars, moon: s.moonA }; });
  ok('4 overcast night: no stars, moon hidden', sky2.stars < 0.05 && sky2.moon < 0.3, JSON.stringify(sky2));
  await g(() => { const gm = window.__game; gm.env.w0 = gm.env.w1 = 'clear'; window.__freeClock = true; gm.setTimeOfDay('day'); gm.env.min = 19.6 * 60; });
  await page.waitForTimeout(400);
  const dusk = await g(() => ({ d: window.__game.env.dark, s: window.__game.env.nightSky.stars }));
  await shot('c04-dusk', 10);
  await g(() => { window.__game.env.min = 12 * 60; window.__freeClock = false; });
  await page.waitForFunction(() => window.__game.env.dark === 0 && !window.__game.env.nightSky.group.visible, null, { timeout: 8000 }).catch(() => {});
  const day = await g(() => ({ d: window.__game.env.dark, v: window.__game.env.nightSky.group.visible }));
  ok('4 stars fade in at dusk, gone by day', dusk.d > 0.3 && dusk.d < 1 && dusk.s > 0 && day.d === 0 && !day.v, JSON.stringify({ dusk, day }));
  await g(() => { const gm = window.__game; gm.setTimeOfDay('dawn'); });
  await page.waitForTimeout(300);
  const dawn = await g(() => window.__game.env.nightSky.stars);
  ok('4 dawn: stars faded out', dawn < 0.05, String(dawn));
  await g(() => window.__game.setTimeOfDay('day'));

  // ---- 5: binoculars
  await g(() => {
    const gm = window.__game; const W = gm.wildlife; const V = gm.player.pos.constructor;
    W.newDay(); W.frozen = true;
    gm.player.pos.set(-35, 0, 40); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.0;
    [['fox', -36.5, 22], ['pheasant', -32, 12], ['hare', -37, 4], ['deer', -31, -6]].forEach(([k, x, z]) => { const a = W.spawn(k, new V(x, 0, z)); a.state = 'idle'; a.t = -999; a.life = 999; a.yaw = Math.PI / 2; });
    gm.combat.give('pistol'); gm.combat.mag.pistol = 10; gm.combat.equip('pistol');
  });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyB');
  await page.waitForTimeout(1200);
  await g(() => { const gm = window.__game; gm.player.yaw = Math.PI; });
  await shot('c05-binoculars', 300);
  const bn = await g(() => { const gm = window.__game; return { on: gm.aim.binos, fov: gm.rig.camera.fov, labels: gm.aim.shownLabels(), hidden: !gm.player.root.visible, ov: getComputedStyle(document.querySelector('.aimov')).display }; });
  ok('5 B raises the binoculars (zoom, overlay, body hidden)', bn.on && bn.fov < 14 && bn.hidden && bn.ov === 'block', JSON.stringify(bn));
  ok('5 animal labels with distance', bn.labels.some((l) => /Liška · \d+ m/.test(l)) && bn.labels.some((l) => /Bažant/.test(l)) && bn.labels.length >= 3, JSON.stringify(bn.labels));
  const before = await g(() => window.__game.combat.mag.pistol);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(400);
  ok('5 no shooting through the binoculars', (await g(() => window.__game.combat.mag.pistol)) === before);
  await page.keyboard.press('KeyB');
  await page.waitForFunction(() => window.__game.rig.camera.fov > 57.5, null, { timeout: 8000 }).catch(() => {});
  const bn2 = await g(() => { const gm = window.__game; return { on: gm.aim.binos, fov: gm.rig.camera.fov, vis: gm.player.root.visible, labels: gm.aim.shownLabels().length }; });
  ok('5 B again puts them away', !bn2.on && bn2.fov > 55 && bn2.vis && bn2.labels === 0, JSON.stringify(bn2));

  // ---- 7: aim mode with each weapon
  await g(() => { const gm = window.__game; for (const w of ['vz58', 'shotgun', 'bow']) gm.combat.give(w); gm.combat.mag.vz58 = 30; gm.combat.mag.shotgun = 8; gm.combat.mag.bow = 1; gm.state.inventory.add('arrow', 5); });
  const fovs = {};
  for (const w of ['pistol', 'vz58', 'shotgun', 'bow']) {
    await g((w) => window.__game.combat.equip(w), w);
    await page.waitForTimeout(200);
    await page.mouse.click(640, 360, { button: 'right' });
    await page.waitForTimeout(1000);
    const st = await g(() => { const gm = window.__game; return { aim: gm.aim.aiming, fov: Math.round(gm.rig.camera.fov), sight: gm.aim.sight?.kind, cross: document.body.classList.contains('rh-sight'), mul: gm.aim.spreadMul(gm.combat.current) }; });
    fovs[w] = st;
    await shot(`c07-aim-${w}`, 100);
    await page.mouse.click(640, 360, { button: 'right' });
    await page.waitForTimeout(700);
    const off = await g(() => { const gm = window.__game; return { aim: gm.aim.aiming, fov: Math.round(gm.rig.camera.fov), mul: gm.aim.spreadMul(gm.combat.current) }; });
    ok(`7 ${w}: right click toggles aim on/off`, st.aim && !off.aim && st.fov < off.fov && st.mul < off.mul, JSON.stringify({ st, off }));
  }
  ok('7 sights: pistol iron, rifle iron sights (round 18), shotgun red dot, bow crosshair', fovs.pistol.sight === 'iron' && fovs.vz58.sight === 'rifle' && fovs.shotgun.sight === 'reddot' && fovs.bow.sight === 'cross' && !fovs.bow.cross && fovs.pistol.cross);
  ok('7 rifle zooms the most', fovs.vz58.fov < fovs.pistol.fov && fovs.vz58.fov < fovs.shotgun.fov);
  // shooting while aimed works
  await g(() => window.__game.combat.equip('pistol'));
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(600);
  const m0 = await g(() => window.__game.combat.mag.pistol);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(400);
  ok('7 can shoot while aiming', (await g(() => window.__game.combat.mag.pistol)) === m0 - 1);
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(400);
  // bow: right click toggles aim, Q eases off the drawn bow
  await g(() => { const gm = window.__game; gm.combat.equip('bow'); gm.combat.mag.bow = 1; });
  await page.waitForTimeout(300);
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.waitForFunction(() => window.__game.player.drawingBow, null, { timeout: 8000 }).catch(() => {});
  const drawing = await g(() => window.__game.player.drawingBow);
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForFunction(() => window.__game.aim.aiming, null, { timeout: 8000 }).catch(() => {});
  const st2 = await g(() => ({ drawing: window.__game.player.drawingBow, aim: window.__game.aim.aiming }));
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => !window.__game.player.drawingBow, null, { timeout: 8000 }).catch(() => {});
  const st3 = await g(() => ({ drawing: window.__game.player.drawingBow, mag: window.__game.combat.mag.bow }));
  await page.mouse.up();
  ok('7 bow: right click = aim (draw kept), Q = ease off', drawing && st2.drawing && st2.aim && !st3.drawing && st3.mag === 1, JSON.stringify({ drawing, st2, st3 }));
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(300);
  // melee: no aim mode
  await g(() => { const gm = window.__game; gm.combat.give('knife'); gm.combat.equip('knife'); });
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(300);
  ok('7 melee weapon: no aim mode', !(await g(() => window.__game.aim.aiming)));

  // ---- gamepad: LT held = aim, d-pad ← = binoculars
  await g(() => {
    const st = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], ts: 0 };
    window.__pad = st;
    navigator.getGamepads = () => [{ id: 'Xbox fake', connected: true, mapping: 'standard', index: 0, timestamp: ++st.ts, buttons: st.buttons, axes: st.axes }];
    window.__game.combat.equip('vz58');
  });
  await g(() => { window.__pad.buttons[6] = { pressed: true, value: 1 }; });
  await page.waitForFunction(() => window.__game.aim.aiming, null, { timeout: 8000 }).catch(() => {});
  const lt = await g(() => ({ aim: window.__game.aim.aiming, sight: window.__game.aim.sight?.kind }));
  await g(() => { window.__pad.buttons[6] = { pressed: false, value: 0 }; });
  await page.waitForFunction(() => !window.__game.aim.aiming, null, { timeout: 8000 }).catch(() => {});
  const lt2 = await g(() => window.__game.aim.aiming);
  ok('pad: LT held aims (rifle sights), released stops', lt.aim && lt.sight === 'rifle' && !lt2, JSON.stringify(lt));
  await g(() => { window.__pad.buttons[14] = { pressed: true, value: 1 }; });
  await page.waitForTimeout(250);
  await g(() => { window.__pad.buttons[14] = { pressed: false, value: 0 }; });
  await page.waitForTimeout(600);
  const pb = await g(() => window.__game.aim.binos);
  await g(() => { window.__pad.buttons[14] = { pressed: true, value: 1 }; });
  await page.waitForTimeout(250);
  await g(() => { window.__pad.buttons[14] = { pressed: false, value: 0 }; });
  await page.waitForTimeout(400);
  ok('pad: d-pad ← toggles the binoculars', pb && !(await g(() => window.__game.aim.binos)));
  await g(() => clearInterval(window.__keep));
}
