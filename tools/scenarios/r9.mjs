// Round 9 checks: pose resets (Max's legs!), map legend, shelf storage + rope, chopping, hay, barn crate,
// safe away from the bed, apples (look up / jump), ladder + roof, pier + fishing, bench, compost → beds,
// HP bars, ammo refresh, crafting scroll + icons, one-off finds after reload.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  const shot = async (name, wait = 0) => { if (wait) await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const cam = async (yaw, pitch, dist) => g(([yaw, pitch, dist]) => { const gm = window.__game; gm.rig.yaw = gm.rig.targetYaw = yaw; gm.rig.pitch = pitch; gm.rig.dist = dist; }, [yaw, pitch, dist]);
  const at = async (x, z, yaw) => { await g(([x, z, yaw]) => { const gm = window.__game; gm.player.pos.set(x, 0, z); gm.player.vel.set(0, 0, 0); if (yaw !== undefined) { gm.rig.yaw = yaw; } }, [x, z, yaw]); await page.waitForTimeout(250); };
  const near = async () => g(() => window.__game['nearestInteractable']()?.label() ?? null);
  const actNear = async () => g(() => { const it = window.__game['nearestInteractable'](); it && it.act(); return it ? it.label() : null; });
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);

  // ---------------------------------------------------------------- 1) pose resets (deterministic)
  const dogRes = await g(() => {
    const d = window.__game.max.dog;
    const snap = () => { const a = []; d.root.traverse((o) => a.push(o.position.x, o.position.y, o.position.z)); return a; };
    for (let i = 0; i < 60; i++) d.update(0.05, { speed: 0, sit: false, act: 'none' });
    const base = snap();
    let worst = 0;
    for (const act of ['lie', 'tilt', 'kick', 'belly', 'lie']) {
      for (let i = 0; i < 160; i++) d.update(0.05, { speed: 0, sit: act === 'tilt', act });
      for (let i = 0; i < 80; i++) d.update(0.05, { speed: 0, sit: false, act: 'none' });
      const now = snap();
      worst = Math.max(worst, ...now.map((v, i) => Math.abs(v - base[i])));
    }
    // and while running
    for (let i = 0; i < 40; i++) d.update(0.05, { speed: 1, act: 'none' });
    for (let i = 0; i < 80; i++) d.update(0.05, { speed: 0, sit: false, act: 'none' });
    worst = Math.max(worst, ...snap().map((v, i) => Math.abs(v - base[i])));
    return worst;
  });
  ok('dog pose resets after every act (max drift m)', dogRes < 0.01, dogRes.toFixed(4));
  const plRes = await g(() => {
    const gm = window.__game;
    const p = gm.player;
    const snap = () => { const a = []; p.root.traverse((o) => a.push(o.position.y, o.rotation.x)); return a; };
    p.frozen = true;
    const step = (n) => { for (let i = 0; i < n; i++) p.update(0.05, gm.input, gm.rig.yaw, null, gm.garden.colliders); };
    step(40);
    const base = snap();
    let worst = 0;
    for (const a of ['kneel', 'kneelLow', 'bend', 'throw', 'give', 'cast', 'rod', 'reel', 'show', 'chop', 'climb', 'pick', 'sit']) {
      p.startAct(a);
      p.seated = a === 'sit';
      step(60);
      p.act = 'none';
      p.seated = false;
      step(60);
      worst = Math.max(worst, ...snap().map((v, i) => Math.abs(v - base[i])));
    }
    p.frozen = false;
    return worst;
  });
  ok('player pose resets after every act', plRes < 0.02, plRes.toFixed(4));
  // the real bone scene: Max's front legs are back on the ground afterwards
  await g(() => { const gm = window.__game; gm.state.inventory.add('bones', 1); const m = gm.max.pos; gm.player.pos.set(m.x + 1.2, 0, m.z + 0.6); });
  await g(() => { const gm = window.__game; gm.max['startScene']('bone'); for (let i = 0; i < 220; i++) gm.max.update(0.05); for (let i = 0; i < 60; i++) gm.max.update(0.05); });
  const legs = await g(() => { const d = window.__game.max.dog.root; const ys = []; d.traverse((o) => { if (o.type === 'Group' && Math.abs(o.position.x) === 0.12) ys.push(+o.position.y.toFixed(3)); }); return ys; });
  ok('Max front legs back under him after the bone', legs.slice(0, 2).every((y) => Math.abs(y - 0.42) < 0.01), JSON.stringify(legs));
  await g(() => { const gm = window.__game; const m = gm.max.pos; gm.player.pos.set(m.x + 2.2, 0, m.z + 1.5); });
  await cam(0.9, 0.25, 3.2);
  await shot('r01-max-after-bone', 800);

  // ---------------------------------------------------------------- shelf storage + rope coil
  const SH = await g(() => ({ x: -16 + 0.5, z: -14 - 2.5 + 0.3 }));
  await at(SH.x - 0.6, SH.z + 1.0, 0);
  ok('rope coil is the nearest thing', /provaz/.test(await near() ?? ''), await near());
  await actNear();
  ok('rope coil gives 3 rope', (await g(() => window.__game.state.inventory.count('rope'))) >= 3);
  await at(SH.x + 0.2, SH.z + 1.0, 0);
  ok('shelf storage prompt', /Regál/.test(await near() ?? ''), await near());
  await g(() => { const gm = window.__game; gm.state.inventory.add('ammo9', 8); gm.combat.give('pistol'); });
  await actNear();
  await shot('r02-shelf', 400);
  // put the 9 mm rounds on the shelf and back: the weapon bar must update at once
  const wb1 = await g(() => document.querySelector('.wbar')?.textContent);
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; const i = inv.slots.findIndex((s) => s && s.id === 'ammo9'); document.querySelectorAll('.window .inv-grid')[0].children[i].click(); });
  const wb2 = await g(() => document.querySelector('.wbar')?.textContent);
  ok('weapon bar updates after moving ammo', wb1 !== wb2, `${wb1} -> ${wb2}`);
  await g(() => window.__game.hud.closeWindow());
  await cam(Math.PI * 0.85, 0.2, 3);
  await shot('r03-shelf-view', 600);

  // ---------------------------------------------------------------- chopping firewood
  const cb = await g(() => window.__game.garden.choppingBlock);
  await at(cb.x, cb.z + 1.0, 0);
  ok('chopping prompt', /štípat/.test(await near() ?? ''), await near());
  await actNear();
  await cam(-0.9, 0.2, 3.2);
  await shot('r04-chop-up', 330);
  await shot('r05-chop-split', 350);
  await page.waitForFunction(() => !window.__game.nature['chop'], null, { timeout: 20000 });
  ok('firewood +2', (await g(() => window.__game.state.inventory.count('firewood'))) === 2);

  // ---------------------------------------------------------------- hay bale
  const bale = await g(() => window.__game.garden.hayBales[0]);
  await at(bale.x + 1.5, bale.z, Math.PI / 2);
  const hay0 = await g(() => window.__game.state.inventory.count('hay'));
  // (since round 9's last fix bales give hay only on feeding days – this test runs before the research)
  const feeding = await g(() => window.__game.state.phase === 'raise');
  ok('hay bale prompt only on feeding days', feeding ? /seno/.test(await near() ?? '') : (await near()) === null, String(await near()));
  if (feeding) {
    await actNear();
    ok('hay from bale', (await g(() => window.__game.state.inventory.count('hay'))) === hay0 + 6);
  }

  // ---------------------------------------------------------------- barn: crate where the bale was
  await at(18, -11.5);
  await cam(-0.8, 0.5, 6);
  await shot('r06-barn-crate', 900);

  // ---------------------------------------------------------------- safe vs bed (evening)
  const sel = await g(() => {
    const gm = window.__game;
    const ph = gm.state.phase;
    gm.state.phase = 'evening';
    gm.combat.safeOpen = true;
    const s = { x: 3.62, z: -20 + 1.32 };
    const res = [];
    for (const [dx, dz] of [[0, -0.9], [0.3, -0.8], [-0.3, -0.9], [0, -1.2]]) {
      gm.player.pos.set(s.x + dx, 0, s.z + dz);
      res.push(gm['nearestInteractable']()?.label());
    }
    gm.combat.safeOpen = false;
    gm.state.phase = ph;
    return res;
  });
  ok('in front of the open safe you never get "sleep"', sel.every((l) => !/spát/.test(l ?? '')), JSON.stringify(sel));
  await at(3.62, -20 - 0.4);
  await cam(0, 0.6, 3);
  await shot('r07-safe', 900);

  // ---------------------------------------------------------------- apples
  const tree = await g(() => { const t = window.__game.garden.appleTrees[0]; return { x: t.x, z: t.z }; });
  await at(tree.x + 1.1, tree.z, 0);
  await cam(0, 0.32, 4);
  const lab1 = await near();
  await cam(0, 0.02, 4);
  const lab2 = await near();
  ok('apple: look up to pick', /podívej/.test(lab1 ?? '') && /Utrhnout/.test(lab2 ?? ''), `${lab1} | ${lab2}`);
  const ap0 = await g(() => window.__game.state.inventory.count('apple'));
  for (let i = 0; i < 4; i++) { await actNear(); await page.waitForTimeout(100); }
  const ap1 = await g(() => window.__game.state.inventory.count('apple'));
  ok('3 low apples by E (4th needs a jump)', ap1 - ap0 === 3, `${ap1 - ap0}`);
  await shot('r08-apple-pick');
  await g(() => { const gm = window.__game; gm.player['vy'] = 4.3; gm.player.canJump = true; });
  await page.waitForTimeout(700);
  ok('jump picks a high apple', (await g(() => window.__game.state.inventory.count('apple'))) === ap1 + 1);

  // ---------------------------------------------------------------- ladder + roof
  const Ld = await g(() => window.__game.garden.ladder);
  await at(Ld.footX + 0.6, Ld.z, -Math.PI / 2);
  ok('ladder prompt', /žebříku/.test(await near() ?? ''), await near());
  await actNear();
  await cam(Math.PI / 2 + 0.6, 0.2, 4);
  await shot('r09-climb', 900);
  await page.waitForFunction(() => !window.__game.roof['climb'], null, { timeout: 30000 });
  const up = await g(() => { const p = window.__game.player; return { y: +p.pos.y.toFixed(2), x: +p.pos.x.toFixed(2), frozen: p.frozen }; });
  ok('on the roof after climbing', up.y > 3 && !up.frozen, JSON.stringify(up));
  // walk up the roof towards the ridge (keyboard W, camera looking north-ish)
  await cam(Math.PI + 0.2, 0.25, 5);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const walk = await g(() => { const p = window.__game.player.pos; return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), ry: window.__game.garden.roofY(p.x, p.z) }; });
  ok('walking on the roof follows the slope', walk.ry !== null && Math.abs(walk.y - walk.ry) < 0.05, JSON.stringify(walk));
  await shot('r10-roof-walk', 200);
  await g(() => { const gm = window.__game; gm.player.pos.set(2, gm.garden.roofY(2, -20), -20.3); });
  await page.waitForTimeout(200);
  ok('ridge prompt', /hřeben/.test(await near() ?? ''), (await near()) + JSON.stringify(await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /hřeben/.test(i.label())); return { p: gm.player.pos, f: gm.floorY, fr: gm.player.frozen, sc: gm.player.scripted, en: it.enabled(), sit: gm.roof['sitT'] }; })));
  await actNear();
  await cam(Math.PI + 0.5, 0.3, 4);
  await shot('r11-ridge-sit', 900);
  await page.waitForFunction(() => window.__game.roof['sitT'] < 0, null, { timeout: 30000 });
  // walk off the edge → fall
  await g(() => { const gm = window.__game; gm.player.pos.set(3, gm.garden.roofY(3, -15.2), -15.2); });
  await cam(Math.PI, 0.3, 5);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__game.player.pos.z > -14.3, null, { timeout: 20000 });
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.__game.player.pos.y < 0.05, null, { timeout: 20000 }).catch(() => {});
  const fell = await g(() => { const p = window.__game.player.pos; return { y: +p.y.toFixed(2), z: +p.z.toFixed(2), inside: window.__game.garden.isInsideHouse(p.x, p.z, p.y) }; });
  ok('walking off the roof edge lands outside', fell.y < 0.05 && !fell.inside, JSON.stringify(fell));
  // climb up + down again
  await at(Ld.footX + 0.6, Ld.z, -Math.PI / 2);
  await actNear();
  await page.waitForFunction(() => !window.__game.roof['climb'], null, { timeout: 30000 });
  await g(() => { const gm = window.__game; const L = gm.garden.ladder; gm.player.pos.set(L.topX - 0.75, gm.garden.roofY(L.topX - 0.75, L.z), L.z); });
  await page.waitForTimeout(200);
  ok('climb down prompt', /Slézt/.test(await near() ?? ''), await near());
  await actNear();
  await page.waitForFunction(() => !window.__game.roof['climb'], null, { timeout: 30000 });
  ok('down again', (await g(() => window.__game.player.pos.y)) < 0.05);

  // ---------------------------------------------------------------- pier + fishing
  const P = await g(() => window.__game.garden.pier);
  await g(() => { const gm = window.__game; gm.state.inventory.add('rod', 1); gm.state.inventory.add('worm', 20); });
  await at(P.x1 + 1.2, P.z, Math.PI / 2);
  // walk west along the pier
  await page.keyboard.down('KeyW');
  await page.waitForFunction((x) => window.__game.player.pos.x < x, P.x1 - 1.5, { timeout: 20000 }).catch(() => {});
  await page.keyboard.up('KeyW');
  const onPier = await g(() => { const p = window.__game.player.pos; return { x: +p.x.toFixed(2), y: +p.y.toFixed(2) }; });
  ok('walked onto the pier (deck height)', onPier.y > 0.2 && onPier.x < P.x1 - 1, JSON.stringify(onPier));
  await g(([x, z]) => { window.__game.player.pos.set(x, 0.24, z); }, [P.x2 + 0.45, P.z]);
  await page.waitForTimeout(300);
  ok('pier fishing prompt', /mola/.test(await near() ?? ''), await near());
  await cam(Math.PI / 2 + 0.9, 0.25, 4);
  // force every kind of catch once (and junk + nothing)
  const kinds = [{ id: 'catfish' }, { id: 'eel' }, { id: 'pike' }, { id: 'rope', junk: ['zamotanou šňůru', 'a tangled cord'] }, { id: null }];
  for (const [n, res] of kinds.entries()) {
    const before = await g((id) => (id ? window.__game.state.inventory.count(id) : 0), res.id);
    await g((res) => { const gm = window.__game; gm.nature.fishing.start(false); gm.nature.fishing['run'].res = res; gm.nature.fishing['run'].wait = 1.0; }, res);
    if (n === 0) { await shot('r12-cast', 250); await shot('r13-wait', 900); }
    await page.waitForFunction(() => ['reel', 'show'].includes(window.__game.nature.fishing['run']?.stage) || !window.__game.nature.fishing.busy, null, { timeout: 15000 });
    if (n === 0) await shot('r14-reel', 400);
    await page.waitForFunction(() => window.__game.nature.fishing['run']?.stage === 'show' || !window.__game.nature.fishing.busy, null, { timeout: 15000 });
    if (n === 0 || n === 1) await shot(`r15-show-${res.id}`, 300);
    await page.waitForFunction(() => !window.__game.nature.fishing.busy, null, { timeout: 15000 });
    const after = await g((id) => (id ? window.__game.state.inventory.count(id) : 0), res.id);
    ok(`fishing result ${res.id}`, res.id ? after === before + 1 : true, `${before}->${after}`);
  }
  const frozen = await g(() => window.__game.player.frozen);
  ok('player free after fishing', !frozen);
  // shore fishing elsewhere
  await at(-21, 22 + 5 + 0.9, Math.PI);
  ok('shore fishing prompt', /břehu/.test(await near() ?? ''), await near());
  // bench
  const bn = await g(() => window.__game.garden.bench);
  await at(bn.x - 0.6, bn.z, Math.PI / 2);
  ok('bench prompt', /lavičku/.test(await near() ?? ''), await near());
  await g(() => { window.__game.combat.hp = 60; });
  await actNear();
  await page.waitForTimeout(800);
  ok('bench fishing prompt while seated', /lavičky/.test(await near() ?? ''), await near());
  await cam(Math.PI / 2 + 0.7, 0.25, 3.5);
  await shot('r16-bench-sit', 300);
  await g(() => { const gm = window.__game; gm.nature.fishing.start(true); gm.nature.fishing['run'].res = { id: 'amur' }; gm.nature.fishing['run'].wait = 0.8; });
  await page.waitForFunction(() => window.__game.nature.fishing['run']?.stage === 'show', null, { timeout: 15000 });
  await shot('r17-bench-catch', 200);
  await page.waitForFunction(() => !window.__game.nature.fishing.busy, null, { timeout: 15000 });
  const hp = await g(() => window.__game.combat.hp);
  ok('resting on the bench heals', hp > 60, String(Math.round(hp)));
  await shot('r18-hpbar', 100);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyS');
  ok('moving gets her up', !(await g(() => window.__game.player.seated)));

  // ---------------------------------------------------------------- compost → beds
  await g(() => { const gm = window.__game; gm.state.inventory.add('muck', 2); });
  await at(20 - 1.8, 16 + 1.5 + 0.2, 0);
  ok('dump muck prompt', /hnůj/.test(await near() ?? ''), await near());
  await actNear();
  await g(() => window.__game.nature.newDay());
  ok('compost ripe overnight', (await g(() => window.__game.nature.compostRipe)) === 1);
  await at(20, 16 + 1.5 + 0.2, 0);
  ok('scoop compost prompt', /kompost/.test(await near() ?? ''), await near());
  await actNear();
  await at(11 - 8 - 0.6, 24 - 4 + 1.35, 0);
  ok('spread compost prompt', /záhony/.test(await near() ?? ''), await near());
  await actNear();
  ok('beds fertilised', await g(() => window.__game.nature.fertilized));

  // ---------------------------------------------------------------- map: legend + parts colour
  await g(() => { const gm = window.__game; gm.hud.openWindow('map'); });
  await shot('r19-bigmap', 600);
  const legend = await g(() => document.querySelector('.legend')?.textContent);
  ok('legend lists Max and fishing', /Max/.test(legend) && /Rybaření/.test(legend), legend);
  await g(() => window.__game.hud.closeWindow());

  // ---------------------------------------------------------------- crafting: scroll stays, icons
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.add('herbs', 4); inv.add('honey', 2); gm.gear.openCraft('bench'); });
  await page.waitForTimeout(300);
  await shot('r20-craft-icons');
  const scroll = await g(async () => {
    const l = document.querySelector('.craft-list');
    l.scrollTop = l.scrollHeight;
    const before = l.scrollTop;
    const row = [...document.querySelectorAll('.craft-list b')].find((b) => /Měsíčková/.test(b.textContent));
    row.closest('div').parentElement.querySelector('button').click();
    await new Promise((r) => setTimeout(r, 50));
    return [before, document.querySelector('.craft-list').scrollTop];
  });
  ok('craft list keeps its scroll position', scroll[0] > 50 && Math.abs(scroll[0] - scroll[1]) < 2, JSON.stringify(scroll));
  const noIcon = await g(() => [...document.querySelectorAll('.craft-list > div')].filter((r) => r.querySelector('button') && !r.querySelector('.slot')).map((r) => r.querySelector('b')?.textContent));
  ok('every bench recipe has an icon', noIcon.length === 0, JSON.stringify(noIcon));
  await g(() => window.__game.hud.closeWindow());
  await g(() => { const gm = window.__game; gm.state.inventory.add('fish', 1); gm.state.inventory.add('carrot', 4); gm.gear.openCraft('kitchen'); });
  await page.waitForTimeout(300);
  await shot('r21-kitchen');
  await g(() => window.__game.hud.closeWindow());

  // ---------------------------------------------------------------- gloves only once after a reload
  await at(-16 - 3 + 0.6 + 1.0, -14 + 0.5);
  const gl = await near();
  await actNear();
  const saved = await g(() => window.__game.save());
  console.log('gloves', gl, 'saved', saved);
}
