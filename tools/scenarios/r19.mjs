// Round 19 (story notes): 1 no feed on the map, 2 ammo limit counts loaded rounds, 3 bin under the grid,
// 4 no stack bar, 5 clothes wear out (bar + weaker bonuses), 6 tutorial jump + crouch, 7 hint above the weapons,
// 8 fullscreen buttons, 9 storage click = Move 1 / Move all, drag in the backpack moves all, dialog default 1,
// 10 quiver on the workbench + bow without an arrow, 11 bedroom window over the bed, 12 box panel, 13 scale width.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);

  // ---- 6 + 7: tutorial asks for a jump and a crouch; the hint sits above the weapon bar
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.advance()); await sleep(120); }
  await g(() => { window.__game.stats.moved = 10; });
  await page.waitForFunction(() => window.__game.tutorial.step === 1, null, { timeout: 20000 });
  await sleep(500);
  const call = await g(() => window.__game.hud.messages.map((m) => m.text ?? m).join(' ') + ' ' + (document.querySelector('.dialog .txt')?.textContent ?? ''));
  for (let i = 0; i < 30 && !/přikrčíte/.test(await g(() => window.__game.hud.messages.map((m) => m.text ?? '').join(' '))); i++) { await g(() => window.__game.dialog.open && window.__game.dialog.advance()); await sleep(150); }
  const call2 = await g(() => window.__game.hud.messages.map((m) => m.text ?? '').join(' '));
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.advance()); await sleep(120); }
  await sleep(300);
  await g(() => { window.__game.combat.give('pistol'); window.__game.combat.give('knife'); });
  await sleep(600);
  const hint = await g(() => {
    const hb = document.querySelector('.hintbar'); const wb = document.querySelector('.wbar');
    const a = hb.getBoundingClientRect(); const b = wb.getBoundingClientRect();
    return { txt: hb.textContent, shown: getComputedStyle(hb).display !== 'none', wbar: getComputedStyle(wb).display !== 'none', overlap: !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right), a: [a.top, a.bottom], b: [b.top, b.bottom] };
  });
  ok('6 tutorial call explains jumping and crouching', /vyskočíte/i.test(call2) && /přikrčíte/i.test(call2), call2.slice(-200)); void call;
  ok('6 hint: jump + crouch', hint.shown && /Vyskoč/.test(hint.txt) && /přikrč/.test(hint.txt), hint.txt);
  ok('7 hint does not overlap the weapon tiles', hint.wbar && !hint.overlap, JSON.stringify(hint));
  await shot('t01-tutorial-hint');
  await page.mouse.click(640, 360);
  await page.keyboard.press('Space');
  await sleep(500);
  ok('6 not done after the jump alone', await g(() => window.__game.tutorial.step === 1 && window.__game.player.jumps > 0));
  await page.keyboard.press('KeyC');
  await sleep(800);
  ok('6 jump + crouch → next step (map)', await g(() => window.__game.tutorial.step === 2), String(await g(() => window.__game.tutorial.step)));
  await page.keyboard.press('KeyC');
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await sleep(150); }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.hud.setHint(null); gm.env.min = 10 * 60; });

  // ---- 8: fullscreen button in Settings (pause)
  await page.keyboard.press('Escape');
  await sleep(500);
  const fsBtn = await g(() => [...document.querySelectorAll('.ph-sys button')].map((b) => b.textContent).find((t) => /Celá obrazovka/.test(t)));
  ok('8 Settings has a full screen button', !!fsBtn, fsBtn);
  await shot('f01-settings');
  await page.locator('.ph-sys button', { hasText: 'Celá obrazovka' }).click();
  await sleep(600);
  const fs1 = await g(() => ({ fs: !!document.fullscreenElement, btn: [...document.querySelectorAll('.ph-sys button')].map((b) => b.textContent).find((t) => /Celá obrazovka/.test(t)) }));
  ok('8 the button turns full screen on (label follows)', fs1.fs && /zapnutá/.test(fs1.btn), JSON.stringify(fs1));
  await page.keyboard.press('KeyF');
  await sleep(500);
  ok('8 F leaves full screen', !(await g(() => !!document.fullscreenElement)));
  await page.keyboard.press('Escape');
  await sleep(400);
  await g(() => { const gm = window.__game; gm.hud.closeWindow(); gm.paused = false; });

  // ---- 2: ammo limit counts the rounds in the guns; a found gun brings only what fits
  const am = await g(() => {
    const gm = window.__game; const C = gm.combat; const inv = gm.state.inventory;
    const reset = () => { inv.slots = inv.slots.map(() => null); C.owned = C.owned.filter((w) => !['vz58', 'shotgun', 'bow', 'pistol'].includes(w)); C.mag = { pistol: 0, shotgun: 0, vz58: 0, bow: 0 }; C.magnumIn = 0; };
    const r = {};
    reset();
    r.add30 = inv.add('ammo762', 30);
    C.give('vz58');
    r.vz58AfterFull = C.mag.vz58;
    reset();
    C.give('vz58');
    r.vz58Fresh = C.mag.vz58;
    r.add762 = inv.add('ammo762', 30);
    reset();
    C.give('shotgun');
    r.shotgunMag = C.mag.shotgun;
    r.addShells = inv.add('shells', 4);
    reset();
    r.shellsLoose = inv.add('shells', 4);
    reset();
    inv.add('ammo9', 10);
    C.give('pistol');
    r.pistolMag = C.mag.pistol;
    reset();
    C.give('bow');
    r.bowMag = C.mag.bow;
    // with an ammo pouch on a belt: twice as much
    reset();
    gm.gear.equip.belt = 'ropebelt'; gm.gear.mods.belt = ['pouch762', 'pouchshell']; gm.gear.apply();
    C.give('shotgun');
    r.pouchShotgun = C.mag.shotgun;
    r.pouchShells = inv.add('shells', 10);
    r.cap762 = gm.gear.ammoCap('ammo762');
    gm.gear.equip.belt = null; gm.gear.mods.belt = []; gm.gear.apply();
    reset();
    C.give('pistol'); C.give('knife');
    return r;
  });
  ok('2 SA vz. 58 found with 30 loose rounds in the pocket → only the gun (0 loaded)', am.add30 === 30 && am.vz58AfterFull === 0, JSON.stringify(am));
  ok('2 SA vz. 58 loaded (30) → no loose rounds fit', am.vz58Fresh === 30 && am.add762 === 0);
  ok('2 shotgun without a pouch: 2 shells in total', am.shotgunMag === 2 && am.addShells === 0 && am.shellsLoose === 2);
  ok('2 pistol: 10 loose → only 7 in the found gun', am.pistolMag === 7);
  ok('10 the bow comes without an arrow', am.bowMag === 0);
  ok('2 pouches per gun (round 20): shell pouch = 6 shells in total, rifle pouch 7.62 = 60', am.pouchShotgun === 4 && am.pouchShells === 2 && am.cap762 === 60, JSON.stringify(am));

  // ---- 3 + 4 + 5: bin under the grid, no stack bar, condition bar on clothes
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('plank', 7); inv.add('vest', 1); inv.add('ar_leather_legs_1', 1); inv.add('goulash', 3); gm.hud.openWindow('inventory'); });
  await sleep(500);
  const ui = await g(() => {
    const bin = document.querySelector('.slot.bin');
    const slots = [...document.querySelectorAll('.inv-grid .slot')];
    const plank = slots.find((s) => s.title.startsWith('Prkno'));
    const vest = slots.find((s) => s.title.startsWith('Kožená vesta'));
    const gr = document.querySelector('.inv-grid').getBoundingClientRect(); const br = bin.getBoundingClientRect();
    return { inDoll: !!bin.closest('.doll'), inRight: !!bin.closest('.inv-right'), below: br.top >= gr.bottom - 2, right: br.left > gr.left + gr.width / 2, plankBar: !!plank?.querySelector('.stk'), plankN: plank?.querySelector('.n')?.textContent, vestBar: !!vest?.querySelector('.stk b'), vestTip: vest?.title };
  });
  ok('3 bin outside the figure, right column under the grid', !ui.inDoll && ui.inRight && ui.below, JSON.stringify(ui));
  ok('4 stacks keep n/max but no coloured bar', ui.plankN === '7/20' && !ui.plankBar);
  ok('5 clothes show a condition bar + "Stav 100 %"', ui.vestBar && /Stav 100 %/.test(ui.vestTip), ui.vestTip);
  // wear the vest, take hits
  const w = await g(async () => {
    const gm = window.__game; const C = gm.combat; const G = gm.gear;
    G.wear('vest');
    const a0 = C.armor;
    C.active = true;
    const hpMax = C.hp;
    for (let i = 0; i < 4; i++) { C.iframes = 0; C.dashT = 0; C.hurt(25, gm.player.pos.clone().setX(gm.player.pos.x + 1), 0); C.hp = hpMax; }
    const dur = G.dur.body;
    const a1 = C.armor;
    // take it off: the inventory piece keeps its condition; back on: still the same
    G['unequip']('body');
    const slot = gm.state.inventory.slots.find((s) => s?.id === 'vest');
    const inInv = slot?.dur;
    G.wear('vest');
    const back = G.dur.body;
    C.active = false;
    return { a0, a1, dur, inInv, back };
  });
  ok('5 hits wear the vest down', w.dur < 1 && w.dur >= 0, JSON.stringify(w));
  ok('5 a worn vest protects less (min 0.5 of the bonus)', w.a1 > w.a0 && 1 - w.a1 >= (1 - 0.72) * 0.5 - 1e-6);
  ok('5 the condition travels with the piece (inventory ↔ worn)', Math.abs(w.inInv - w.dur) < 1e-9 && Math.abs(w.back - w.dur) < 1e-9);
  await g(() => window.__game.hud.refresh());
  await sleep(400);
  const dollBar = await g(() => { const s = document.querySelector('[data-eq="body"]'); const b = s?.querySelector('.stk b'); return b ? { w: b.style.width, c: b.style.background, t: s.title } : null; });
  ok('5 worn piece shows its condition on the figure', dollBar && parseFloat(dollBar.w) < 100, JSON.stringify(dollBar));
  await shot('i01-inventory');
  // save → load keeps it
  const sv = await g(() => { const gm = window.__game; gm.save(); const d = JSON.parse(localStorage.getItem('rh.save.v1')); return d.gear?.dur?.body; });
  ok('5 condition is saved', typeof sv === 'number' && sv < 1, String(sv));

  // ---- 9a: drag inside the backpack moves the whole stack, no dialog
  const dragFromTo = async (fromSel, toSel) => {
    const a = await page.locator(fromSel).boundingBox();
    const b = await page.locator(toSel).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    await sleep(300);
  };
  const pi = await g(() => window.__game.state.inventory.slots.findIndex((s) => s?.id === 'plank'));
  const fi = await g(() => window.__game.state.inventory.slots.findIndex((s) => !s));
  await dragFromTo(`.inv-grid [data-inv="${pi}"]`, `.inv-grid [data-inv="${fi}"]`);
  const m1 = await g(([fi]) => ({ dlg: !!document.querySelector('.qty-dlg'), at: window.__game.state.inventory.slots[fi] }), [fi]);
  ok('9 drag inside the backpack: whole stack, no dialog', !m1.dlg && m1.at?.id === 'plank' && m1.at.count === 7, JSON.stringify(m1));
  await g(() => window.__game.hud.closeWindow());

  // ---- 9b: storage – no mode buttons, click = Move 1 / Move all, drag across = dialog starting at 1
  await g(() => window.__game.gear.openStorage('fridge'));
  await sleep(400);
  const modes = await g(() => [...document.querySelectorAll('.stwin button')].map((b) => b.textContent).filter((t) => /Klik =/.test(t)));
  ok('9 no "Click = …" mode buttons', modes.length === 0, JSON.stringify(modes));
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s?.id === 'goulash'); document.querySelector(`.stwin [data-st="inv:${i}"]`).click(); });
  await sleep(300);
  const bar = await g(() => [...document.querySelectorAll('.stwin .pickbar button')].map((b) => b.textContent));
  ok('9 click on a stack → Přesunout 1 / Přesunout vše', bar.length === 2 && /Přesunout 1/.test(bar[0]) && /Přesunout vše/.test(bar[1]), JSON.stringify(bar));
  await shot('s01-storage-pick');
  await g(() => [...document.querySelectorAll('.stwin .pickbar button')][0].click());
  await sleep(300);
  const s1 = await g(() => ({ inv: window.__game.state.inventory.count('goulash'), st: window.__game.gear.fridge.count('goulash') }));
  ok('9 Move 1 → 2 + 1', s1.inv === 2 && s1.st === 1, JSON.stringify(s1));
  const stG = await g(() => window.__game.gear.fridge.slots.findIndex((s) => s?.id === 'goulash'));
  await g(() => window.__game.gear.fridge.add('goulash', 3));
  await g(() => window.__game.hud.refresh());
  await sleep(300);
  const freeInv = await g(() => window.__game.state.inventory.slots.findIndex((s) => !s));
  await dragFromTo(`.stwin [data-st="st:${stG}"]`, `.stwin [data-st="inv:${freeInv}"]`);
  const dlg = await g(() => { const d = document.querySelector('.qty-dlg'); return d && { n: d.querySelector('input.qnum').value, max: d.querySelector('input[type=range]').max }; });
  ok('9 drag across → dialog, default 1', dlg && dlg.n === '1' && dlg.max === '4', JSON.stringify(dlg));
  await shot('s02-qty-default');
  await page.keyboard.press('Escape');
  await sleep(300);
  // inside the fridge: drag moves the whole stack
  const fFree = await g(() => window.__game.gear.fridge.slots.findIndex((s) => !s));
  await dragFromTo(`.stwin [data-st="st:${stG}"]`, `.stwin [data-st="st:${fFree}"]`);
  const s2 = await g(([f]) => ({ dlg: !!document.querySelector('.qty-dlg'), at: window.__game.gear.fridge.slots[f] }), [fFree]);
  ok('9 drag inside the storage: whole stack, no dialog', !s2.dlg && s2.at?.count === 4, JSON.stringify(s2));
  // a worn-out piece keeps its condition through the storage
  await g(() => { const gm = window.__game; gm.gear['unequip']('body'); });
  await g(() => window.__game.hud.refresh());
  await sleep(300);
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s?.id === 'vest'); document.querySelector(`.stwin [data-st="inv:${i}"]`).click(); });
  await sleep(200);
  await g(() => [...document.querySelectorAll('.stwin .pickbar button')].find((b) => /vše/.test(b.textContent))?.click());
  await sleep(300);
  await g(() => window.__game.hud.closeWindow());
  await g(() => window.__game.gear.openStorage('dresser'));
  await sleep(400);
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s?.id === 'vest'); document.querySelector(`.stwin [data-st="inv:${i}"]`).click(); });
  await sleep(200);
  await g(() => [...document.querySelectorAll('.stwin .pickbar button')].find((b) => /vše/.test(b.textContent))?.click());
  await sleep(300);
  const vd = await g(() => window.__game.gear.storage.slots.find((s) => s?.id === 'vest'));
  ok('5 a worn vest keeps its condition in the dresser', vd && vd.dur < 1, JSON.stringify(vd));
  await shot('s03-dresser-vest');
  await g(() => window.__game.hud.closeWindow());

  // ---- 1: no dandelions / carrots / kale markers
  const mk = await g(() => { const gm = window.__game; gm.state.phase = 'raise'; return [...new Set(gm.research.markers().map((m) => m.k))]; });
  ok('1 no feed markers on the map', !mk.some((k) => ['dandelion', 'carrot', 'kale'].includes(k)), JSON.stringify(mk));
  await g(() => { window.__game.state.phase = 'collect'; });

  // ---- 10: the quiver lies on the workbench next to the gloves
  const q = await g(() => { const it = window.__game.interactables.find((i) => /Toulec se šípy/.test(i.label?.() ?? '')); return it && { x: it.x, z: it.z }; });
  ok('10 quiver spot exists', !!q, JSON.stringify(q));
  await g(([x, z]) => { const gm = window.__game; gm.player.pos.set(x + 1.3, 0, z + 0.2); gm.player.yaw = -Math.PI / 2; gm.rig.yaw = Math.PI / 2 + 0.25; gm.rig.pitch = 0.55; gm.rig.dist = 2.0; }, [q.x, q.z]);
  await sleep(1500);
  await shot('q01-workbench');
  const lbl = await g(() => window.__game.nearestInteractable?.()?.label?.() ?? document.querySelector('.prompt')?.textContent);
  console.log('nearest:', lbl);

  // ---- 11: bedroom window centred over the bed
  const bed = await g(() => { const it = window.__game.interactables.find((i) => /spát|Spát|postel/i.test(i.label?.() ?? '')); return it && { x: it.x, z: it.z, l: it.label() }; });
  console.log('bed spot', JSON.stringify(bed));
  if (bed) {
    await g(([x, z]) => { const gm = window.__game; gm.player.pos.set(x, 0, z + 1.6); gm.player.yaw = Math.PI; gm.rig.yaw = 0; gm.rig.pitch = 0.05; gm.rig.dist = 1.0; }, [bed.x, bed.z]);
    await sleep(1500);
    await shot('w01-bedroom-window');
  }

  // ---- 12 + 13: build the hutch, pick a breed → box panel and scale keep their width
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null);
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); window.__autoNail = true; });
  await sleep(300);
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await sleep(300); }
  await page.waitForFunction(() => window.__game.dialog.open || document.querySelectorAll('.bcard').length > 0, null, { timeout: 90000 });
  for (let i = 0; i < 20 && !(await g(() => document.querySelectorAll('.bcard').length > 0)); i++) { await g(() => window.__game.dialog.open && window.__game.dialog.advance()); await sleep(200); }
  await page.waitForFunction(() => document.querySelectorAll('.bcard').length > 0, null, { timeout: 30000 });
  await page.click('.bcard:nth-child(6)');
  await page.click('.foot button.primary');
  for (let i = 0; i < 200 && (await g(() => window.__game.state.phase !== 'raise')); i++) { await g(() => window.__game.dialog.open && window.__game.dialog.advance()); await sleep(250); }
  for (let i = 0; i < 40 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.advance()); await sleep(150); }
  await g(() => window.__game.hud.closeWindow());
  const widths = [];
  for (const kit of [{}, { pellets: 3 }, { pellets: 18, hay: 12, carrot: 7, dandelion: 15, kale: 9, water: 3, straw: 2 }]) {
    await g((kit) => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); for (const [id, n] of Object.entries(kit)) inv.add(id, n); gm.hud.closeWindow(); gm.research['openBox'](0); }, kit);
    await sleep(400);
    widths.push(await g(() => { const w = document.querySelector('.boxp'); const b = [...w.querySelectorAll('.acts button')].map((x) => Math.round(x.getBoundingClientRect().width)); const fb = [...w.querySelectorAll('.feedbtn')].map((x) => Math.round(x.getBoundingClientRect().height)); return { w: Math.round(w.getBoundingClientRect().width), b, fbH: [...new Set(fb)] }; }));
    await shot(`b0${widths.length}-box`, 100);
  }
  // after feeding / watering the labels change
  await g(() => { const gm = window.__game; [...document.querySelectorAll('.boxp .acts button')][0].click(); });
  await sleep(300);
  widths.push(await g(() => { const w = document.querySelector('.boxp'); return { w: Math.round(w.getBoundingClientRect().width), b: [...w.querySelectorAll('.acts button')].map((x) => Math.round(x.getBoundingClientRect().width)) }; }));
  await shot('b04-box-watered', 100);
  const ws = new Set(widths.map((x) => x.w));
  const bs = new Set(widths.map((x) => x.b.join(',')).filter((x) => x.split(',').length === 4));
  ok('12 box window keeps its width', ws.size === 1, JSON.stringify(widths));
  ok('12 action buttons keep their widths (one row)', bs.size <= 1 && widths.every((x) => new Set(x.b).size <= 1), JSON.stringify([...bs]));
  ok('12 feed buttons one line each', widths.every((x) => !x.fbH || x.fbH.length <= 1));
  await g(() => window.__game.hud.closeWindow());
  await g(() => window.__game.research['weigh'](0));
  const sw = [];
  for (let i = 0; i < 12; i++) { sw.push(await g(() => { const e = document.querySelector('.scale'); return e ? [Math.round(e.getBoundingClientRect().width), document.querySelector('.scale .lcd').textContent] : null; })); await sleep(250); }
  await shot('v01-scale', 50);
  const swSet = new Set(sw.filter(Boolean).map((x) => x[0]));
  ok('13 scale window keeps its width', swSet.size === 1, JSON.stringify(sw));
}
