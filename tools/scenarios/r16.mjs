// Round 16 (reserve, story feedback): phone (map / cookbook / workshop / breed choice), no clock + 14-min day,
// fox carcass on the ground, house floor, arrow recovery, easing off the bow, fish gutting + fish recipes,
// storage rearranging, inventory without click-to-equip + fixed size, no ×5 feed, mucking out on day one,
// random elder names, side reel, game animal weights, taking gear apart.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const center = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const dragTo = async (from, to) => {
    await page.mouse.move(...from); await page.mouse.down();
    await page.mouse.move(from[0] + 10, from[1] + 10, { steps: 3 });
    await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  };

  // ---- 1 + 2: tutorial map step → the phone opens on the map
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  await g(() => { const gm = window.__game; gm.stats.moved = 10; gm.player.jumps = 1; gm.stats.crouched = true; });
  // round 19: the jump / crouch call in between
  for (let i = 0; i < 80 && (await g(() => window.__game.tutorial.step < 2)); i++) { await g(() => window.__game.dialog.open && window.__game.dialog.advance()); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.__game.tutorial.step === 2 && window.__game.dialog.open, null, { timeout: 20000 });
  await page.waitForTimeout(3500);
  const tut = await g(() => document.querySelector('.dialog .txt')?.textContent ?? '');
  ok('1 tutorial text: pink diamonds', /růžové kosočtverce|pink diamonds/.test(tut), tut.slice(0, 120));
  await page.screenshot({ path: `${out}/a01-tut-map.png` });
  for (let i = 0; i < 30 && (await g(() => window.__game.dialog.open)); i++) await space(1);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(700);
  const ph = await g(() => ({ w: window.__game.hud.window, app: window.__game.hud.phoneApp, map: window.__game.stats.mapOpened, cv: document.querySelector('.phone-win canvas')?.width }));
  ok('2 M opens the phone map', ph.w === 'phone' && ph.app === 'map' && ph.map && ph.cv > 250, JSON.stringify(ph));
  await page.screenshot({ path: `${out}/a02-phone-map.png` });
  for (let i = 0; i < 10 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(200); }
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(300);
  ok('2 M closes it', (await g(() => window.__game.hud.window)) === 'none');
  for (let i = 0; i < 10 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await space(1); }

  // ---- 4: no clock on screen
  const clk = await g(() => { const c = document.querySelector('.envw .clock'); return { txt: c?.textContent, vis: c ? getComputedStyle(c).display : 'none' }; });
  ok('4 no clock', !clk.txt && clk.vis === 'none', JSON.stringify(clk));
  // ---- 7: 14 minutes from morning to evening
  const rate = await g(async () => { const e = window.__game.env; const m0 = e.min; e.update(60, true); const d = e.min - m0; e.min = m0; return d; });
  ok('7 day = 14 min (60 s = 1 h)', Math.abs(rate - 60) < 0.01, `+${rate} min per 60 s`);

  // ---- 3: phone home + cookbook + workshop
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/a03-phone-home.png` });
  const apps = await g(() => [...document.querySelectorAll('.ph-hicon .l')].map((e) => e.textContent));
  ok('3 phone apps', apps.includes('Mapa') && apps.includes('Kuchařka') && apps.includes('Dílna'), JSON.stringify(apps));
  await g(() => window.__game.state.inventory.add('fish', 1));
  await g(() => window.__game.hud.phoneGo('cook'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/a04-phone-cook.png` });
  const cook = await g(() => ({ rows: document.querySelectorAll('.ph-app .row').length, btn: document.querySelectorAll('.ph-app .row button').length }));
  ok('3 cookbook = read-only recipe list', cook.rows >= 10 && cook.btn === 0, JSON.stringify(cook));
  await page.click('.ph-app .filters button:nth-child(2)');
  await page.waitForTimeout(300);
  const can = await g(() => [...document.querySelectorAll('.ph-app .row b')].map((e) => e.textContent));
  ok('3 cookbook filter "can make now"', can.length >= 1 && can.some((x) => /ryba/i.test(x)), JSON.stringify(can));
  await g(() => window.__game.hud.phoneGo('craft'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/a05-phone-craft.png` });
  await g(() => window.__game.hud.closeWindow());
  await page.waitForTimeout(300);

  // ---- 5: breed choice on the phone (build the hutch first)
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); window.__autoNail = true; });
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(500);
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  for (let i = 0; i < 30 && (await g(() => window.__game.state.phase)) !== 'choose'; i++) await space(2);
  await page.waitForFunction(() => window.__game.hud.window === 'phone', null, { timeout: 20000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/a06-breeds-empty.png` });
  await page.click('.bcard:nth-child(5)');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/a07-breeds-sel.png` });
  // round 17: portrait phone – all 9 tiles fit on the first screen, the details below them scroll
  const bs = await g(() => { const a = document.querySelector('.ph-app').getBoundingClientRect(); const gr = document.querySelector('.breeds').getBoundingClientRect(); return { cards: document.querySelectorAll('.bcard').length, fits: gr.bottom <= a.bottom + 1 && gr.right <= a.right + 1 }; });
  ok('5 breed choice on the phone: all 9 tiles on the first screen', bs.cards === 9 && bs.fits, JSON.stringify(bs));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok('5 breed choice cannot be closed', (await g(() => window.__game.hud.window)) === 'phone');
  const names = await g(() => window.__game.research.breedState.names.join(','));
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 30000 });
  for (let i = 0; i < 10 && (await g(() => window.__game.dialog.open)); i++) await space(2);
  // ---- 19: random elder names
  const elders = await g(() => window.__game.research.elders.map((e) => e.name));
  ok('19 elder names random (not Hnědka/Ušatec/Babča, not the test rabbits)', elders.length === 3 && !elders.includes('Hnědka') && elders.every((n) => !names.split(',').includes(n)), JSON.stringify(elders));

  // ---- 15 + 16: box panel – no ×5, mucking out on day one
  await g(() => { const gm = window.__game; gm.state.inventory.add('pellets', 6); gm.state.inventory.add('straw', 2); gm.research.openBox(0); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/a08-box.png` });
  const box = await g(() => ({ x5: [...document.querySelectorAll('.feedbtn')].filter((b) => /^×/.test(b.textContent)).length, clean: [...document.querySelectorAll('.acts button')].find((b) => /Vyčistit/.test(b.textContent))?.disabled }));
  ok('15 no ×5 button', box.x5 === 0, JSON.stringify(box));
  ok('16 clean enabled on day one', box.clean === false);
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Vyčistit/.test(b.textContent)).click());
  await page.waitForTimeout(300);
  const after = await g(() => ({ muck: window.__game.state.inventory.count('muck') + window.__game.gear.drops?.length, dis: [...document.querySelectorAll('.acts button')].find((b) => /Čisto/.test(b.textContent))?.disabled }));
  ok('16 cleaned once, then ✓', after.dis === true, JSON.stringify(after));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  for (let i = 0; i < 10 && (await g(() => window.__game.dialog.open)); i++) await space(2);

  // ---- 14 + 13 + 20 + 11: inventory
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.grow(10);
    for (const [id, n] of Object.entries({ sack: 1, framepack: 1, tench: 2, catfish: 1, pike: 1 })) inv.add(id, n);
    gm.combat.give('knife'); gm.hud.openWindow('inventory'); });
  await page.waitForTimeout(400);
  const sz0 = await g(() => { const r = document.querySelector('.invwin').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  // click sack, then click the back slot: must NOT equip any more
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'sack'); document.querySelector(`[data-inv="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/a09-inv-sel.png` });
  const sz1 = await g(() => { const r = document.querySelector('.invwin').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  await g(() => document.querySelector('[data-eq="back"]').click());
  await page.waitForTimeout(200);
  ok('13 click on slot does not equip', (await g(() => window.__game.gear.equip.back)) === null);
  ok('14 inventory window keeps its size', sz0.join() === sz1.join(), `${sz0} / ${sz1}`);
  // the button still equips
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Obléct/.test(b.textContent)).click());
  await page.waitForTimeout(200);
  ok('13 button equips', (await g(() => window.__game.gear.equip.back)) === 'sack');
  // drag & drop still equips (frame pack onto the back)
  await dragTo(await center(`[data-inv="${await g(() => window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'framepack'))}"]`), await center('[data-eq="back"]'));
  ok('13 drag & drop equips', (await g(() => window.__game.gear.equip.back)) === 'framepack');
  // 20: take the sack apart
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'sack'); document.querySelector(`[data-inv="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/a10-inv-salvage.png` });
  const c0 = await g(() => ({ cloth: window.__game.state.inventory.count('cloth'), rope: window.__game.state.inventory.count('rope') }));
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Rozebrat/.test(b.textContent)).click());
  await page.waitForTimeout(200);
  const c1 = await g(() => ({ sack: window.__game.state.inventory.count('sack'), cloth: window.__game.state.inventory.count('cloth'), rope: window.__game.state.inventory.count('rope'), crafted: !!window.__game.gear.crafted.sack }));
  ok('20 sack taken apart → cloth + rope', c1.sack === 0 && c1.cloth === c0.cloth + 1 && c1.rope === c0.rope + 1 && !c1.crafted, JSON.stringify([c0, c1]));
  // 11: gut fish
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'tench'); document.querySelector(`[data-inv="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/a11-inv-fish.png` });
  await g(() => { const c = window.__game.combat; if (!c.owned.includes('knife')) c.owned.push('knife'); });
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Vykuchat vše/.test(b.textContent)).click());
  await page.waitForTimeout(300);
  await g(() => [...document.querySelectorAll('.stwin .acts button')].find((b) => /Vzít vše/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  await g(() => { window.__game.hud.closeWindow(); window.__game.hud.openWindow('inventory'); });
  await page.waitForTimeout(200);
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'catfish'); document.querySelector(`[data-inv="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
  await page.waitForTimeout(150);
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Vykuchat/.test(b.textContent)).click());
  await page.waitForTimeout(300);
  await g(() => [...document.querySelectorAll('.stwin .acts button')].find((b) => /Vzít vše/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  const fish = await g(() => { const inv = window.__game.state.inventory; return Object.fromEntries(['tench', 'catfish', 'fillet', 'fishscale', 'fishbone', 'fishskin'].map((k) => [k, inv.count(k)])); });
  ok('11 fish gutted into fillets + materials', fish.tench === 0 && fish.catfish === 0 && fish.fillet === 5 && fish.fishscale === 4 && fish.fishbone === 4 && fish.fishskin === 1, JSON.stringify(fish));
  ok('11 empty fish piles are gone', (await g(() => window.__game.gear.piles.length)) === 0);
  await page.screenshot({ path: `${out}/a12-inv-fishparts.png` });
  await g(() => window.__game.hud.closeWindow());
  await g(() => { const gm = window.__game; gm.state.inventory.add('fishscale', 12); gm.state.inventory.add('cloth', 2); gm.state.inventory.add('sinew', 1); gm.gear.openCraft('bench'); [...document.querySelectorAll('.rtabs button')].find((b) => /Kostěná/.test(b.textContent)).click(); [...document.querySelectorAll('.row')].find((r) => /Šupinová vesta/.test(r.textContent)).querySelector('button').click(); gm.hud.closeWindow(); const j = gm.state.inventory.slots.findIndex((s) => s && s.id === 'scalevest'); gm.gear.equipFromSlot(j); });
  const eq = await g(() => window.__game.gear.equip);
  ok('11 scale vest worn', eq.body === 'scalevest', JSON.stringify(eq));

  // ---- 12: storage – drag inside the backpack, drag across, rearrange mode
  await g(() => window.__game.gear.openStorage('dresser'));
  await page.waitForTimeout(400);
  const fil = await g(() => window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'fillet'));
  const lastInv = await g(() => window.__game.state.inventory.size - 1);
  await dragTo(await center(`[data-st="inv:${fil}"]`), await center(`[data-st="inv:${lastInv}"]`));
  await g(() => document.querySelector('.qty-dlg .qbtns button')?.click()); // round 18: "how many?" → Move all
  await page.waitForTimeout(200);
  const st1 = await g(() => ({ at: window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'fillet'), stored: window.__game.gear.storage.count('fillet') }));
  ok('12 drag within the backpack', st1.at === lastInv && st1.stored === 0, JSON.stringify(st1));
  await dragTo(await center(`[data-st="inv:${lastInv}"]`), await center(`[data-st="st:5"]`));
  await g(() => document.querySelector('.qty-dlg .qbtns button')?.click()); // round 18: "how many?" → Move all
  await page.waitForTimeout(200);
  const st2 = await g(() => ({ slot5: window.__game.gear.storage.slots[5]?.id }));
  ok('12 drag into a chosen dresser slot', st2.slot5 === 'fillet', JSON.stringify(st2));
  // round 19: no rearrange mode – dragging inside the dresser moves the whole stack
  await dragTo(await center(`[data-st="st:5"]`), await center(`[data-st="st:11"]`));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/a13-storage-picked.png` });
  const st3 = await g(() => ({ s5: window.__game.gear.storage.slots[5]?.id ?? null, s11: window.__game.gear.storage.slots[11]?.id }));
  ok('12 rearrange mode moves inside the dresser', st3.s5 === null && st3.s11 === 'fillet', JSON.stringify(st3));
  await page.screenshot({ path: `${out}/a14-storage.png` });
  await g(() => window.__game.hud.closeWindow());

  // ---- 9 + 10: bow – ease off, arrow recovery
  await g(() => { const gm = window.__game; gm.combat.give('bow'); gm.state.inventory.add('arrow', 10); gm.combat.equip('bow'); gm.combat.mag.bow = 1; gm.combat.cd = 0; });
  await page.waitForTimeout(200);
  await page.mouse.move(640, 360);
  const lockedTry = await g(() => window.__game.input.locked);
  await g(() => { const i = window.__game.input; i.mouseDown = true; });
  await page.waitForTimeout(600);
  const drawn = await g(() => window.__game.combat.drawT);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(200);
  const after10 = await g(() => ({ d: window.__game.combat.drawT, mag: window.__game.combat.mag.bow, cancelled: window.__game.combat.drawCancelled }));
  await g(() => { window.__game.input.mouseDown = false; });
  await page.waitForTimeout(200);
  ok('10 Q eases off the draw (arrow stays nocked)', drawn > 0.05 && after10.d === 0 && after10.mag === 1, JSON.stringify({ drawn, ...after10, lockedTry }));
  const rec9 = await g(() => {
    const gm = window.__game; const W = gm.wildlife; let back = 0; let shot = 0;
    for (let k = 0; k < 40; k++) {
      const a = W.spawn('hare', new gm.player.pos.constructor(gm.player.pos.x + 3, 0, gm.player.pos.z));
      W.hit(a, 5, a.pos.clone(), a.pos.clone().normalize(), 'bow', 'arrow');
      W.hit(a, 99, a.pos.clone(), a.pos.clone().normalize(), 'bow', 'arrow');
      shot += 2; a.t = 5;
      const n0 = gm.state.inventory.count('arrow') + 0;
      back += W['makeLoot'](a).count('arrow');
      void n0;
      for (const k2 of ['haremeat', 'harefur']) gm.state.inventory.remove(k2, gm.state.inventory.count(k2));
    }
    return { back, shot };
  });
  ok('9 about half the arrows come back', rec9.back > rec9.shot * 0.3 && rec9.back < rec9.shot * 0.7, JSON.stringify(rec9));

  // ---- 6: fox carcass lies on the ground
  await g(() => { const gm = window.__game; const W = gm.wildlife; for (const a of [...W.animals]) W.remove(a); W.frozen = false;
    gm.player.pos.set(0, 0, 8); gm.rig.yaw = 0;
    const f = W.spawn('fox', new gm.player.pos.constructor(0, 0, 4.5)); W.kill(f); f.t = 0; f.yaw = 1.2;
    const d = W.spawn('deer', new gm.player.pos.constructor(2, 0, 3)); W.kill(d); d.yaw = 0.3;
    const h = W.spawn('hare', new gm.player.pos.constructor(-1.5, 0, 4.5)); W.kill(h); });
  await page.waitForTimeout(1500);
  const lie = await g(() => window.__game.wildlife.animals.map((a) => { const b = new a.root.constructor(); const box = new (a.root.constructor.prototype.constructor)(); void b; void box; let minY = 9, maxY = -9; a.body.updateWorldMatrix(true, true); a.body.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); minY = Math.min(minY, bb.min.y); maxY = Math.max(maxY, bb.max.y); } }); return [a.kind, +minY.toFixed(2), +maxY.toFixed(2)]; }));
  ok('6 carcasses lie on the ground (top above ground, bottom near 0)', lie.every(([, lo, hi]) => hi > 0.15 && lo > -0.12), JSON.stringify(lie));
  await page.screenshot({ path: `${out}/a15-carcasses.png` });
  // ---- 18: game animal weights
  const w = await g(() => { const W = window.__game.wildlife; const c = {}; window.__game.env.min = 7 * 60; for (let i = 0; i < 4000; i++) { const k = W.pickKind(); c[k] = (c[k] ?? 0) + 1; } return c; });
  ok('18 fox ~5–14 % at dawn (round 18: 8 kinds of game)', w.fox / 4000 > 0.05 && w.fox / 4000 < 0.14 && w.hare > w.pheasant && w.stag < w.boar, JSON.stringify(w));

  // ---- 8: living-room floor, 17: reel on the side
  await g(() => { const gm = window.__game; gm.player.pos.set(-2, 0, -19); gm.rig.yaw = Math.PI; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/a16-livingroom.png` });
  await g(() => { const gm = window.__game; gm.gear.dropAt('rod', 1, gm.player.pos.x + 0.6, gm.player.pos.z - 0.6); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/a17-rod.png` });
}
