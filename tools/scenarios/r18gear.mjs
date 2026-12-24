// Round 18: refining (17), packs + modules (18), armour matrix with the legs slot (19), item weights (12).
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
  const clickBtn = (src) => g((src) => { const re = new RegExp(src); const rows = [...document.querySelectorAll('.row')].filter((r) => re.test(r.querySelector('b')?.textContent ?? '')); const b = rows.map((r) => r.querySelector('button')).find((b) => b && !b.disabled); b?.click(); return !!b; }, src);
  const tab = (src) => g((src) => [...document.querySelectorAll('.rtabs button')].find((b) => new RegExp(src).test(b.textContent))?.click(), src);
  const clear = () => g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); for (const s of Object.keys(gm.gear.equip)) gm.gear.equip[s] = null; gm.gear.mods.back = []; gm.gear.mods.belt = []; gm.gear.apply(); });

  // ---- 17: refining at the workbench
  await clear();
  await g(() => { const inv = window.__game.state.inventory; for (const [k, n] of [['scrap', 3], ['firewood', 1], ['harefur', 2], ['lard', 1], ['sinew', 1], ['rope', 1], ['bones', 2], ['fishbone', 1], ['cloth', 2], ['down', 2]]) inv.add(k, n); });
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await tab('Materiál');
  await sleep(200);
  await shot('g01-refining', 100);
  const made = [];
  for (const r of ['Kovový pásek', 'Vydělaná kůže', 'Pevná šňůra', 'Kostěná destička', 'Prošívaná vycpávka']) { made.push(await clickBtn(r)); await sleep(150); }
  const ref = await g(() => { const i = window.__game.state.inventory; return ['ironstrip', 'tanned', 'cord', 'boneplate', 'padding'].map((k) => `${k}${i.count(k)}`).join(' ') + ` | left: ${i.slots.filter(Boolean).map((s) => s.id + s.count).join(',')}`; });
  ok('refined: iron strip, tanned leather, 2 cords, bone plate (any bones), padding', made.every(Boolean) && /^ironstrip1 tanned1 cord2 boneplate1 padding1 \| left: (ironstrip1|tanned1|cord2|boneplate1|padding1|,)+$/.test(ref), ref);
  await g(() => window.__game.hud.closeWindow());

  // ---- 19: armour matrix
  const mx = await g(() => {
    const gm = window.__game;
    const R = [...document.querySelectorAll('x')]; void R;
    return { n: Object.keys(gm.gear.constructor.name ? {} : {}).length };
  });
  void mx;
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  const tabs = await g(() => [...document.querySelectorAll('.rtabs button')].map((b) => b.textContent.replace(/ · \d+/, '')).join('|'));
  ok('workbench cards: 4 armour kinds + accessories + carrying + materials…', ['Kožená', 'Kožešinová', 'Kostěná', 'Kančí', 'Doplňky', 'Rozšíření', 'Materiál', 'Stavby'].every((t) => tabs.includes(t)), tabs);
  const perKind = [];
  for (const k of ['Kožená', 'Kožešinová', 'Kostěná', 'Kančí']) {
    await tab(k);
    await sleep(200);
    perKind.push(await g(() => [...document.querySelectorAll('.row b')].map((b) => b.textContent)));
  }
  ok('12 pieces per kind (head/body/hands/legs × 3)', perKind.every((l) => l.length === 12), perKind.map((l) => l.length).join(','));
  ok('older pieces sit in the matrix (cap, vest, work gloves; ushanka, coat, fur gloves; scale vest)', perKind[0].includes('Kožená čepice') && perKind[0].includes('Kožená vesta') && perKind[0].includes('Pracovní rukavice') && perKind[1].includes('Liščí ušanka') && perKind[2].includes('Šupinová vesta'), perKind[0].slice(0, 4).join(', '));
  ok('names agree (Mistrovské kančí holenice, Dobrá kožešinová bunda…)', perKind[3].includes('Mistrovské kančí holenice') && perKind[1].includes('Hrubá kožešinová bunda') && perKind[2].includes('Dobré kostěné holenice'), perKind[3].slice(-4).join(', '));
  await tab('Kančí');
  await sleep(200);
  await shot('g02-boar-card', 100);
  await g(() => window.__game.hud.closeWindow());
  // craft a master boar piece from materials
  await clear();
  await g(() => { const inv = window.__game.state.inventory; inv.add('boarhide', 2); inv.add('staghide', 1); inv.add('ironstrip', 2); });
  await g(() => window.__game.gear.openCraft('bench'));
  await sleep(300);
  await tab('Kančí');
  await sleep(200);
  const crafted = await clickBtn('Mistrovské kančí holenice');
  await sleep(200);
  await g(() => window.__game.hud.closeWindow());
  const has = await g(() => window.__game.state.inventory.count('ar_boar_legs_3'));
  ok('crafted Mistrovské kančí holenice', crafted && has === 1);
  // stats: one full set of each quality
  const sets = await g(() => {
    const gm = window.__game; const out = {};
    for (const kind of ['leather', 'fur', 'bone', 'boar']) for (const tier of [1, 2, 3]) {
      for (const s of ['head', 'body', 'hands', 'legs']) {
        const legacy = { leather_head_1: 'cap', leather_body_1: 'vest', leather_hands_1: 'gloves', fur_head_2: 'furhat', fur_body_2: 'hidecoat', fur_hands_2: 'furgloves', bone_body_2: 'scalevest' }[`${kind}_${s}_${tier}`];
        gm.gear.equip[s] = legacy ?? `ar_${kind}_${s}_${tier}`;
      }
      gm.gear.apply();
      out[`${kind}${tier}`] = +gm.combat.armor.toFixed(2);
    }
    return out;
  });
  ok('sets get stronger with quality, boar strongest, leather weakest', sets.boar3 < sets.boar2 && sets.boar2 < sets.boar1 && sets.boar3 < sets.bone3 && sets.bone3 < sets.fur3 && sets.fur3 < sets.leather3 && sets.boar3 > 0.15, JSON.stringify(sets));
  // look on the character: one master set of each kind
  for (const kind of ['leather', 'fur', 'bone', 'boar']) {
    await g((kind) => { const gm = window.__game; for (const s of ['head', 'body', 'hands', 'legs']) gm.gear.equip[s] = `ar_${kind}_${s}_3`; gm.gear.apply(); gm.player.pos.set(0, 0, 14); gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.05; gm.rig.dist = 2.0; gm.player.yaw = 0; }, kind);
    await shot(`g03-set-${kind}`, 500);
    await page.keyboard.press('KeyI');
    await sleep(700);
    const box = await g(() => { const r = document.querySelector('.invwin .doll')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; });
    if (box) await page.screenshot({ path: `${out}/g03-doll-${kind}.png`, clip: box });
    await page.keyboard.press('KeyI');
    await sleep(300);
  }
  await g(() => { const gm = window.__game; for (const s of ['head', 'body', 'hands', 'legs']) gm.gear.equip[s] = `ar_fur_${s}_1`; gm.gear.apply(); });
  await shot('g03-set-fur1', 400);
  const warm = await g(() => window.__game.vitals.insulation());
  ok('crude fur set keeps warm (insulation ≥ 8)', warm >= 8, String(warm));

  // ---- 18: packs and modules
  await clear();
  const pk = await g(() => {
    const gm = window.__game; const inv = gm.state.inventory; const out = {};
    for (const id of ['huntpack', 'framepack', 'badgerpack', 'stagpack']) {
      inv.add(id, 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === id));
      out[id] = `${inv.size}/${gm.gear.mods.back.length}`;
    }
    inv.add('stagbelt', 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === 'stagbelt'));
    out.belt = gm.gear.mods.belt.length;
    for (const id of ['duckpouch', 'badgerpouch', 'boarpack', 'bigammo']) { inv.add(id, 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === id)); }
    out.size = inv.size;
    out.mods = [...gm.gear.mods.back, ...gm.gear.mods.belt].filter(Boolean).join(',');
    inv.add('badgerlegbag', 1); gm.gear.equipFromSlot(inv.slots.findIndex((x) => x?.id === 'badgerlegbag'));
    out.size2 = inv.size;
    return out;
  });
  ok('packs 8/2, 10/3, 12/3, 14/4; stag belt 5 mounts', pk.huntpack === '20/2' && pk.framepack === '22/3' && pk.badgerpack === '24/3' && pk.stagpack === '26/4' && pk.belt === 5, JSON.stringify(pk));
  ok('modules +2 +3 +5 and big ammo pouch; badger thigh bag +4', pk.size === 36 && /duckpouch/.test(pk.mods) && /bigammo/.test(pk.mods) && pk.size2 === 40, JSON.stringify(pk));
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 14); gm.rig.yaw = gm.rig.targetYaw = 0; gm.rig.pitch = 0.15; gm.rig.dist = 2.2; gm.player.yaw = Math.PI; });
  await shot('g04-stagpack-back', 500);
  // ---- 12: everything weighs something
  const wt = await g(() => {
    const gm = window.__game; const G = gm.gear; const inv = gm.state.inventory;
    const w0 = G.weight(); const l0 = G.load(); const s0 = G.speedMul();
    inv.add('plank', 10); inv.add('feather', 30);
    const l1 = G.load(); const s1 = G.speedMul();
    inv.add('boarhide', 10); inv.add('staghide', 10); inv.add('catfish', 5);
    const s2 = G.speedMul();
    return { w0: +w0.toFixed(2), l0: +l0.toFixed(2), l1: +l1.toFixed(2), s0: +s0.toFixed(3), s1: +s1.toFixed(3), s2: +s2.toFixed(3) };
  });
  ok('10 planks + 30 feathers = 12.3 kg load, slower; heavy load capped at −35 %', Math.abs(wt.l1 - wt.l0 - 12.3) < 0.01 && wt.s1 < wt.s0 && wt.s2 === 0.65, JSON.stringify(wt));
  await page.keyboard.press('KeyI');
  await sleep(600);
  const hdr = await g(() => document.querySelector('.invwin .weight')?.textContent ?? '');
  ok('inventory header shows gear + load', /výbava .* kg \+ náklad .* kg · rychlost −35 %/.test(hdr), hdr);
  await shot('g05-inventory', 300);
  await page.keyboard.press('KeyI');
  await sleep(300);
  // ---- old saves: no legs slot yet
  const old = await g(() => { const gm = window.__game; const d = JSON.parse(JSON.stringify(gm.gear.serialize())); delete d.equip.legs; d.equip.head = 'cap'; gm.gear.restore(d); return JSON.stringify({ legs: gm.gear.equip.legs, head: gm.gear.equip.head }); });
  ok('old save without the legs slot loads', old === '{"legs":null,"head":"cap"}', old);
}
