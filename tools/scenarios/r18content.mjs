// Round 18 content: smokehouse (3), unlimited splitting (3), no planks from junk (4), traps break + repair (7).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.env.min = 11 * 60; gm.state.phase = 'raise'; });
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);
  const clickBtn = (re) => g((src) => { const re = new RegExp(src); const rows = [...document.querySelectorAll('.row')].filter((r) => re.test(r.textContent)); const b = rows.map((r) => r.querySelector('button')).find((b) => b && !b.disabled); b?.click(); return !!b; }, re.source);

  // ---- 3: smokehouse at the workbench
  await g(() => { const inv = window.__game.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('plank', 4); inv.add('scrap', 2); inv.add('firewood', 6); inv.add('eel', 1); inv.add('fish', 1); });
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await g(() => [...document.querySelectorAll('.rtabs button')].find((b) => /Stavby/.test(b.textContent))?.click());
  await sleep(300);
  await shot('r18-bench-build', 100);
  const built = await clickBtn(/Udírna/);
  await sleep(300);
  await g(() => window.__game.hud.closeWindow());
  const sh = await g(() => { const s = window.__game.gear.smokehouse; return { built: s.built, pos: s.pos, flag: window.__game.gear.flags.smokehouse }; });
  ok('smokehouse crafted and standing', built && sh.built && sh.flag, JSON.stringify(sh));
  await g(() => { const gm = window.__game; const p = gm.gear.smokehouse.pos; gm.player.pos.set(p.x - 1.2, 0, p.z + 4.5); gm.rig.yaw = gm.rig.targetYaw = 0.25; gm.rig.pitch = 0.12; gm.rig.dist = 3.5; });
  await shot('r18-smokehouse', 600);
  const near = await g(async () => { const gm = window.__game; const p = gm.gear.smokehouse.pos; gm.player.pos.set(p.x, 0, p.z + 1.6); await new Promise((r) => setTimeout(r, 300)); return gm['nearestInteractable']()?.label() ?? ''; });
  ok('smokehouse interactable in front of the door', /Udírna/.test(near), near);
  await g(() => window.__game.gear.openCraft('smoke'));
  await sleep(300);
  await shot('r18-smoke-window', 100);
  const smoked = await clickBtn(/Uzený úhoř/);
  await sleep(200);
  const smoked2 = await clickBtn(/Uzená ryba/);
  await sleep(200);
  const inv1 = await g(() => { const i = window.__game.state.inventory; return { eel: i.count('smokedeel'), fish: i.count('smokedfish'), wood: i.count('firewood') }; });
  ok('smoked eel + smoked fish (firewood used)', smoked && smoked2 && inv1.eel === 1 && inv1.fish === 1 && inv1.wood === 2, JSON.stringify(inv1));
  await g(() => window.__game.hud.closeWindow());
  await sleep(300);
  await shot('r18-smokehouse-smoke', 1500);
  // the phone cookbook lists smokehouse recipes too
  await g(() => window.__game.hud.openPhone('cook'));
  await sleep(400);
  const tabs = await g(() => [...document.querySelectorAll('.rtabs button')].map((b) => b.textContent).join('|'));
  ok('phone cookbook has a Smokehouse tab', /Udírna/.test(tabs), tabs);
  await g(() => window.__game.hud.closeWindow());
  await sleep(300);
  // save/reload keeps it
  const re = await g(() => { const gm = window.__game; const d = gm.gear.serialize(); return d.flags.smokehouse === true; });
  ok('smokehouse flag in the save', re);

  // ---- 3: splitting as often as she likes
  const split = await g(async () => {
    const gm = window.__game; const N = gm.nature; N.splits = 12;
    const cb = gm.garden.choppingBlock; gm.combat.give('axe');
    gm.player.pos.set(cb.x, 0, cb.z + 0.95); gm.rig.yaw = gm.rig.targetYaw = 0;
    await new Promise((r) => setTimeout(r, 300));
    const lbl = gm['nearestInteractable']()?.label() ?? '';
    const w0 = gm.state.inventory.count('firewood');
    N['startChop']();
    for (let i = 0; i < 80 && N.chop; i++) await new Promise((r) => setTimeout(r, 100));
    return { lbl, got: gm.state.inventory.count('firewood') - w0 };
  });
  ok('chopping block works after 12 splits today', /Naštípat dříví$/.test(split.lbl) && split.got === 2, JSON.stringify(split));

  // ---- 4: no planks from the junk heap
  const junk = await g(async () => {
    const gm = window.__game; const G = gm.gear;
    const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null);
    const it = gm.interactables.find((i) => /hromadu haraburdí/.test(i.label()));
    let planks = 0; const seen = {};
    for (let k = 0; k < 40; k++) {
      G.junkLeft = 3; inv.slots = inv.slots.map(() => null);
      it.act();
      for (const s of inv.slots) if (s) { seen[s.id] = (seen[s.id] ?? 0) + s.count; if (s.id === 'plank') planks += s.count; }
    }
    return { found: !!it, planks, seen };
  });
  ok('junk heap never gives planks (40 searches)', junk.found && junk.planks === 0, JSON.stringify(junk));

  // ---- 7: a trap breaks one time in three; missing parts are mended at the workbench
  const tr = await g(async () => {
    const gm = window.__game; const T = gm.traps; const inv = gm.state.inventory;
    inv.slots = inv.slots.map(() => null);
    inv.add('trap', 1);
    gm.player.pos.set(0, 0, 20); gm.player.yaw = 0;
    T.place(inv.slots.findIndex((s) => s?.id === 'trap'));
    const t0 = T.list[0];
    // three springs: not broken (rnd 0.9), then broken (rnd 0 → first variant)
    T.spring(t0, true, 'Zajíc', () => 0.9);
    const ok1 = !t0.broken;
    t0.it.act(); // set again
    const rearmed = t0.armed;
    let r = 0; const seq = [0.1, 0.5]; // < 1/3 → breaks; 0.5 → variant index 2
    T.spring(t0, false, 'Liška', () => seq[r++]);
    const br = t0.broken;
    const lured = T.lure(new (gm.player.pos.constructor)(t0.x, 0, t0.z + 2));
    const lbl = t0.it.label();
    t0.it.act(); // pick it up
    return { ok1, rearmed, br, lured: !!lured, lbl, left: T.list.length, inv: inv.slots.filter(Boolean).map((s) => s.id).join(',') };
  });
  ok('trap sprung without breaking can be set again', tr.ok1 && tr.rearmed, JSON.stringify(tr));
  ok('trap breaks (random parts), does not lure, picked up as broken', tr.br === 'trapbroken_c' && !tr.lured && /Poškozená past/.test(tr.lbl) && tr.left === 0 && tr.inv === 'trapbroken_c');
  const statRate = await g(() => { const gm = window.__game; const T = gm.traps; let b = 0; const V = gm.player.pos.constructor; T.list.forEach(() => 0); for (let i = 0; i < 300; i++) { const t = { armed: true, lured: false, jaws: [], obj: { position: {} }, broken: undefined }; T.pose = () => {}; T.spring(t, true, 'x'); if (t.broken) b++; } return b / 300; });
  ok('breaks about 1/3 of the time', statRate > 0.24 && statRate < 0.43, String(statRate));
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await g(() => [...document.querySelectorAll('.rtabs button')].find((b) => /Lov a zbraně/.test(b.textContent))?.click());
  await sleep(300);
  const fixRow = await g(() => [...document.querySelectorAll('.row')].filter((r) => /Opravit past/.test(r.textContent)).map((r) => r.textContent.slice(0, 240)));
  ok('workbench shows exactly the one mend recipe (scrap + rope)', fixRow.length === 1 && /pružina i lanko/.test(fixRow[0]) && /šrot/i.test(fixRow[0]) && /provaz/i.test(fixRow[0]), JSON.stringify(fixRow));
  await g(() => { const inv = window.__game.state.inventory; inv.add('scrap', 1); inv.add('rope', 1); window.__game.hud.refresh(); });
  await sleep(300);
  await shot('r18-trap-mend', 100);
  const mended = await clickBtn(/Opravit past/);
  await sleep(300);
  const after = await g(() => window.__game.state.inventory.slots.filter(Boolean).map((s) => `${s.id}${s.count}`).join(','));
  ok('mended: a working trap back, parts used', mended && after === 'trap1', after);
  await g(() => window.__game.hud.closeWindow());
}
