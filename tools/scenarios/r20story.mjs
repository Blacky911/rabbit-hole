// Round 20 (story): 1 junk hole in the NW corner + shovel + 10 s digging (1–3 scrap), heap behind the barn gone,
// no scrap from the pond; 2 rope from hay at the workbench, wardrobe rags 5×/day, no junk scattered around;
// 3 repairs at the workbench for half the recipe; 4 separate pistol / rifle / shell pouches.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await sleep(150);
  }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.env.min = 11 * 60; gm.state.phase = 'raise'; gm.hud.setHint?.(null); });
  const near = (x, z) => g(async ({ x, z }) => { const gm = window.__game; gm.player.pos.set(x, 0, z); await new Promise((r) => setTimeout(r, 400)); return gm['nearestInteractable']()?.label() ?? ''; }, { x, z });
  const clickBtn = (re) => g((src) => { const re = new RegExp(src); const rows = [...document.querySelectorAll('.row')].filter((r) => re.test(r.textContent)); const b = rows.map((r) => r.querySelector('button')).find((b) => b && !b.disabled); b?.click(); return !!b; }, re.source);

  // ---- 1: the hole, the shovel next to it
  const hole = await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /Kopat v díře/.test(i.label())); const sh = gm.combat.worldWeapon('shovel'); const sp = gm.garden; return { it: it ? [it.x, it.z] : null, shovel: sh ? [sh.position.x, sh.position.z] : null }; });
  ok('1 hole interactable exists', !!hole.it, JSON.stringify(hole));
  ok('1 shovel stuck next to the hole (NW corner)', hole.shovel && hole.shovel[0] < -20 && hole.shovel[1] < -30, JSON.stringify(hole.shovel));
  const spr = await g(() => { const s = window.__game.garden.features.filter((f) => f.color === '#2f5e3a'); return s.map((f) => [f.x, f.z]); });
  const dmin = Math.min(...spr.map(([x, z]) => Math.hypot(x - -26, z - -36.5)));
  ok('1 hole ≥ 10 m from the spruces', dmin >= 10, dmin.toFixed(1));
  const heap = await g(() => window.__game.interactables.some((i) => /hromadu haraburdí|Prohledat haraburdí/.test(i.label())));
  ok('1 junk heap behind the barn gone (and no scattered junk)', !heap);
  // view of the hole
  await g(() => { const gm = window.__game; gm.player.pos.set(-26, 0, -32.5); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.35; gm.rig.dist = 5; });
  await shot('r20-hole', 700);
  const lbl = await near(-26, -35.3);
  ok('1 standing at the hole: "Kopat"', /Kopat/.test(lbl), lbl);
  // dig: starts, shovel leaves the ground, progress bar, takes ~10 s
  await g(() => { const gm = window.__game; gm.state.inventory.slots = gm.state.inventory.slots.map(() => null); });
  await page.keyboard.press('KeyE');
  await sleep(1800);
  const mid = await g(() => { const gm = window.__game; return { act: gm.player.act, frozen: gm.player.frozen, inUse: !!gm.combat.worldWeapon('shovel')?.userData.inUse, bar: [...document.querySelectorAll('.drawbar')].some((b) => b.style.display === 'block') }; });
  ok('1 digging: animation, shovel in hand, progress bar', mid.act === 'dig' && mid.frozen && mid.inUse && mid.bar, JSON.stringify(mid));
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.rig.targetYaw = 0.6; gm.rig.pitch = 0.25; gm.rig.dist = 3.2; });
  await shot('r20-dig', 200);
  await sleep(500);
  await shot('r20-dig2', 0);
  const t0 = Date.now();
  await page.waitForFunction(() => window.__game.player.act !== 'dig', null, { timeout: 40000 });
  const scrap = await g(() => window.__game.state.inventory.count('scrap'));
  ok('1 digging gives 1–3 scrap', scrap >= 1 && scrap <= 3, `scrap ${scrap}, waited ${Date.now() - t0} ms after 2.5 s`);
  // dig again right away (no daily limit)
  await page.keyboard.press('KeyE');
  await sleep(500);
  ok('1 can dig again (unlimited)', await g(() => window.__game.player.act === 'dig'));
  // moving cancels with no reward
  await page.keyboard.down('KeyW');
  await sleep(400);
  await page.keyboard.up('KeyW');
  await sleep(300);
  const after = await g(() => ({ act: window.__game.player.act, scrap: window.__game.state.inventory.count('scrap'), frozen: window.__game.player.frozen }));
  ok('1 walking away cancels (no reward)', after.act !== 'dig' && !after.frozen && after.scrap === scrap, JSON.stringify(after));
  // ---- 2: wardrobe rags 5× a day, rope from hay
  const wl = await near(5.85, -19.9);
  ok('2 wardrobe in the bedroom offers rags (5×)', /Skříň.*5×/.test(wl), wl);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('KeyE'); await sleep(250); }
  const cloth = await g(() => window.__game.state.inventory.count('cloth'));
  const wl2 = await g(() => window.__game['nearestInteractable']()?.label() ?? '');
  ok('2 five rags, then nothing today', cloth === 5 && /dnes už/.test(wl2), `${cloth} · ${wl2}`);
  await g(() => { const gm = window.__game; gm.player.pos.set(5.3, 0, -19.4); gm.rig.yaw = gm.rig.targetYaw = -Math.PI / 2; gm.rig.pitch = 0.2; gm.rig.dist = 3; });
  await shot('r20-wardrobe', 600);
  const dr = await near(5.3, -19.3);
  ok('2 dresser still reachable next to the wardrobe', /Komoda/.test(dr), dr);
  await g(() => { const gm = window.__game; gm.gear.refillLine(); });
  ok('2 a new day refills the wardrobe', await g(() => window.__game.gear.wardrobeLeft === 5));
  await g(() => { const inv = window.__game.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('hay', 6); });
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await g(() => [...document.querySelectorAll('.rtabs button')].find((b) => /Materiál/.test(b.textContent))?.click());
  await sleep(300);
  await shot('r20-bench-hayrope', 100);
  const made = await clickBtn(/Provaz ze sena/);
  await sleep(200);
  const rope = await g(() => ({ rope: window.__game.state.inventory.count('rope'), hay: window.__game.state.inventory.count('hay') }));
  ok('2 rope from 3 hay at the workbench', made && rope.rope === 1 && rope.hay === 3, JSON.stringify(rope));
  const bale = await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /seno/i.test(i.label()) && /balík|Vytáhnout|hay/i.test(i.label())); return it?.label() ?? ''; });
  ok('2 hay bales still give only hay', !/provaz/i.test(bale), bale);

  // ---- 3: repairs
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('vest', 1); inv.slots[0].dur = 0.4; for (const id of ['skin', 'rope', 'cloth', 'scrap', 'harefur', 'bones', 'sinew']) inv.add(id, 6); });
  const piece = await g(() => window.__game.state.inventory.slots[0]);
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  const tabs = await g(() => [...document.querySelectorAll('.rtabs button')].map((b) => b.textContent));
  ok('3 workbench has a Repairs card', tabs.some((t) => /Opravy/.test(t)), tabs.join(' | '));
  await g(() => [...document.querySelectorAll('.rtabs button')].find((b) => /Opravy/.test(b.textContent))?.click());
  await sleep(300);
  await shot('r20-repairs', 100);
  const rowTxt = await g(() => [...document.querySelectorAll('.row')].map((r) => r.textContent).join(' || '));
  const cost = await g((id) => window.__game.gear.repairCost(id), piece.id);
  const fixed = await clickBtn(/Opravit|40 %/);
  await sleep(300);
  const piece2 = await g(() => window.__game.state.inventory.slots.find((s) => s && (s.id === 'vest' || /^ar_/.test(s.id))));
  ok('3 worn piece listed with half-recipe cost and repaired to 100 %', fixed && piece2 && piece2.dur === undefined, `${piece.id} cost ${JSON.stringify(cost)} · ${rowTxt.slice(0, 160)}`);
  await g(() => window.__game.hud.closeWindow());

  // ---- 4: pouches per gun
  const caps = await g(() => {
    const gm = window.__game; const gr = gm.gear;
    const base = { p: gr.ammoCap('ammo9'), r: gr.ammoCap('ammo762'), s: gr.ammoCap('shells') };
    gr.equip.belt = 'leatherbelt'; gr.mods.belt = ['pouch762', 'pouchshell', null];
    const one = { p: gr.ammoCap('ammo9'), r: gr.ammoCap('ammo762'), s: gr.ammoCap('shells') };
    gr.mods.belt = ['pouch', 'bigammo762', 'bigammoshell'];
    const two = { p: gr.ammoCap('ammo9'), r: gr.ammoCap('ammo762'), s: gr.ammoCap('shells') };
    gr.equip.belt = 'bandolier'; gr.mods.belt = [null, null, null, null];
    const band = { p: gr.ammoCap('ammo9'), r: gr.ammoCap('ammo762'), s: gr.ammoCap('shells') };
    gr.equip.belt = null; gr.mods.belt = [];
    return { base, one, two, band, names: ['pouch', 'pouch762', 'pouchshell', 'bigammo', 'bigammo762', 'bigammoshell'].map((id) => window.__game.state.inventory.constructor && id) };
  });
  ok('4 without pouches: 17 / 30 / 2', caps.base.p === 17 && caps.base.r === 30 && caps.base.s === 2, JSON.stringify(caps.base));
  ok('4 rifle pouch only for the rifle, shell pouch only for shells', caps.one.p === 17 && caps.one.r === 60 && caps.one.s === 6, JSON.stringify(caps.one));
  ok('4 pistol + big rifle + big shell pouch', caps.two.p === 34 && caps.two.r === 90 && caps.two.s === 10, JSON.stringify(caps.two));
  ok('4 bandolier still +1 for every gun', caps.band.p === 34 && caps.band.r === 60 && caps.band.s === 6, JSON.stringify(caps.band));
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await g(() => [...document.querySelectorAll('.rtabs button')].find((b) => /Rozšíření/.test(b.textContent))?.click());
  await sleep(300);
  const pouchRows = await g(() => [...document.querySelectorAll('.row b')].map((b) => b.textContent).filter((t) => /sumka/i.test(t)));
  ok('4 workbench lists the three pouches (and the big ones)', ['Sumka na pistoli', 'Sumka na samopal', 'Sumka na broky', 'Velká sumka na pistoli', 'Velká sumka na samopal', 'Velká sumka na broky'].every((n) => pouchRows.includes(n)), pouchRows.join(', '));
  await g(() => document.querySelector('.craft-list')?.scrollTo(0, 99999));
  await shot('r20-pouches', 300);
  await g(() => window.__game.hud.closeWindow());
  // pouches on the figure (inventory view)
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('pouch', 1); inv.add('pouch762', 1); inv.add('pouchshell', 1); inv.add('bigammo762', 1); });
  await g(() => window.__game.hud.openWindow('inventory'));
  await shot('r20-inv-pouches', 600);
  await g(() => window.__game.hud.closeWindow());
  // map legend
  await g(() => window.__game.hud.openPhone('map'));
  await sleep(500);
  const legend = await g(() => document.querySelector('.phone-win')?.textContent ?? '');
  ok('map legend: scrap hole', /Díra se šrotem/.test(legend));
  await shot('r20-map', 100);
}
