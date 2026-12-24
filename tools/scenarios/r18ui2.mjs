// Round 18b UI: A no cold in the story, B inventory / storage / loot stop time (workbench does not),
// C stack size shown in slots, D moving part of a stack (pick bar buttons, drag & drop dialog, gamepad).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  const sleep = (ms) => page.waitForTimeout(ms);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.keyboard.press('Space'); await sleep(150); }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.env.min = 10 * 60; gm.state.phase = 'raise'; });
  await sleep(300);

  // ---- A: no cold in the research story (freezing weather, soaking rain, outside)
  const a = await g(async () => {
    const gm = window.__game; const V = gm.vitals;
    gm.player.pos.set(0, 0, 25);
    gm.env.temp = -15; gm.env.rain = 1;
    V.warm = 10; V.wet = 1;
    await new Promise((r) => setTimeout(r, 2500));
    const frost = getComputedStyle(document.querySelector('.frost')).opacity;
    const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|');
    return { warm: V.warm, wet: V.wet, frost: +frost, cold: /zima/i.test(toasts), speed: gm.player.speedMul, no: V.noCold };
  });
  ok('A story: warmth stays full, clothes stay dry', a.no && a.warm === 100 && a.wet === 0, JSON.stringify(a));
  ok('A story: no frost edge, no "freezing" toast, no slowdown from cold', a.frost < 0.01 && !a.cold && a.speed > 0.9);

  // ---- B: time stops in the inventory, storage and loot windows; not at the workbench
  const clock = async (open) => {
    await g(open);
    await sleep(200);
    const t0 = await g(() => window.__game.env.min);
    await sleep(1500);
    const t1 = await g(() => window.__game.env.min);
    await g(() => window.__game.hud.closeWindow());
    return t1 - t0;
  };
  const dInv = await clock(() => window.__game.hud.openWindow('inventory'));
  const dDresser = await clock(() => window.__game.gear.openStorage('dresser'));
  const dFridge = await clock(() => window.__game.gear.openStorage('fridge'));
  const dBench = await clock(() => window.__game.gear.openCraft('bench'));
  // loot of a kill
  const dLoot = await clock(async () => {
    const gm = window.__game; const W = gm.wildlife; const Vc = gm.player.pos.constructor;
    gm.combat.give('knife');
    const an = W.spawn('hare', new Vc(0, 0, 10)); an.state = 'idle';
    W.hit(an, 999, an.pos.clone(), new Vc(0, 0, -1), 'pistol');
    gm.player.pos.set(0, 0, 11);
    for (let i = 0; i < 40 && !(an.t > 0.7); i++) await new Promise((r) => setTimeout(r, 100));
    W['process'](an);
  });
  await sleep(300);
  const dOpen = await clock(() => {});
  ok('B inventory stops time', dInv === 0, String(dInv));
  ok('B storage (dresser, fridge) stops time', dDresser === 0 && dFridge === 0, `${dDresser} ${dFridge}`);
  ok('B loot window stops time', dLoot === 0, String(dLoot));
  ok('B workbench and plain play keep time running', dBench > 0 && dOpen > 0, `${dBench} ${dOpen}`);

  // ---- C: stack size shown in every slot ("n/max" + fill bar), tooltip "per slot"
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); inv.add('plank', 7); inv.add('goulash', 5); inv.add('scrap', 3); inv.add('shells', 4); inv.add('vest', 1); gm.hud.openWindow('inventory'); });
  await sleep(500);
  const c = await g(() => [...document.querySelectorAll('.inv-grid .slot')].filter((s) => s.querySelector('.n')).map((s) => ({ n: s.querySelector('.n').textContent, bar: !!s.querySelector('.stk b'), tip: s.title })));
  const txt = c.map((x) => x.n).join(' ');
  ok('C inventory slots show n/max', /7\/20/.test(txt) && /5\/5/.test(txt) && /3\/20/.test(txt) && c.every((x) => x.bar), txt);
  ok('C shells in the backpack show the carry limit (4/4)', /4\/4/.test(txt), txt);
  ok('C tooltip: per slot max', c.some((x) => /Na políčko: max 20/.test(x.tip)), c[0]?.tip ?? '');
  const single = await g(() => [...document.querySelectorAll('.inv-grid .slot')].find((s) => s.title.startsWith('Kožená vesta'))?.querySelector('.n'));
  ok('C single items (vest) without a counter', !single);
  await shot('c01-inventory-stacks', 200);
  await g(() => window.__game.hud.closeWindow());
  await g(() => window.__game.gear.openStorage('dresser'));
  await sleep(400);
  const cs = await g(() => [...document.querySelectorAll('.stwin .slot .n')].map((n) => n.textContent).join(' '));
  ok('C storage window shows n/max too', /7\/20/.test(cs) && /4\/24/.test(cs) === false && /4\/4/.test(cs), cs);
  await shot('c02-storage-stacks', 200);

  // ---- D1: pick bar in the storage window (pick-and-put mode): Move 1 pc / Move all
  await g(() => [...document.querySelectorAll('.stwin .modes button')][1].click());
  await sleep(200);
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s?.id === 'plank'); document.querySelector(`.stwin [data-st="inv:${i}"]`).click(); });
  await sleep(200);
  const bar = await g(() => [...document.querySelectorAll('.stwin .pickbar button')].map((b) => b.textContent));
  ok('D pick bar offers Move all / Move 1 pc', bar.length === 2 && /vše/.test(bar[0]) && /1 ks/.test(bar[1]), JSON.stringify(bar));
  await shot('d01-pickbar', 200);
  await g(() => [...document.querySelectorAll('.stwin .pickbar button')][1].click());
  await sleep(200);
  const d1 = await g(() => { const gm = window.__game; return { inv: gm.state.inventory.count('plank'), st: gm.gear.storage.count('plank') }; });
  ok('D Move 1 pc → 6 in the backpack, 1 in the dresser', d1.inv === 6 && d1.st === 1, JSON.stringify(d1));
  await g(() => [...document.querySelectorAll('.stwin .pickbar button')][0]?.click());
  await sleep(200);
  const d2 = await g(() => { const gm = window.__game; return { inv: gm.state.inventory.count('plank'), st: gm.gear.storage.count('plank') }; });
  ok('D Move all → the rest goes across', d2.inv === 0 && d2.st === 7, JSON.stringify(d2));

  // ---- D2: drag & drop a stack → dialog, choose N with the slider / buttons
  const dragFromTo = async (fromSel, toSel) => {
    const a = await page.locator(fromSel).boundingBox();
    const b = await page.locator(toSel).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    await sleep(300);
  };
  const stPlank = await g(() => window.__game.gear.storage.slots.findIndex((s) => s?.id === 'plank'));
  const freeInv = await g(() => window.__game.state.inventory.slots.findIndex((s) => !s));
  await dragFromTo(`.stwin [data-st="st:${stPlank}"]`, `.stwin [data-st="inv:${freeInv}"]`);
  const dlg = await g(() => { const d = document.querySelector('.qty-dlg'); return d && { max: d.querySelector('input[type=range]').max, btns: [...d.querySelectorAll('.qbtns button')].map((b) => b.textContent) }; });
  ok('D drag a stack → dialog "Move all / Move N" (N up to 7)', dlg && dlg.max === '7' && /vše/.test(dlg.btns[0]) && /Přesunout \d+ ks/.test(dlg.btns[1]), JSON.stringify(dlg));
  await shot('d02-qty-dialog', 200);
  await g(() => { const r = document.querySelector('.qty-dlg input[type=range]'); r.value = '3'; r.dispatchEvent(new Event('input')); });
  await g(() => [...document.querySelectorAll('.qty-dlg .qbtns button')][1].click());
  await sleep(300);
  const d3 = await g(() => { const gm = window.__game; return { inv: gm.state.inventory.count('plank'), at: gm.state.inventory.slots[gm.state.inventory.slots.findIndex((s) => s?.id === 'plank')]?.count, st: gm.gear.storage.count('plank'), dlg: !!document.querySelector('.qty-dlg') }; });
  ok('D chose 3 → 3 planks in the backpack, 4 stay', d3.inv === 3 && d3.st === 4 && !d3.dlg, JSON.stringify(d3));
  // cancel keeps everything
  await dragFromTo(`.stwin [data-st="st:${stPlank}"]`, `.stwin [data-st="inv:${freeInv}"]`);
  await page.keyboard.press('Escape');
  await sleep(300);
  const d4 = await g(() => ({ st: window.__game.gear.storage.count('plank'), dlg: !!document.querySelector('.qty-dlg'), win: window.__game.hud.window }));
  ok('D Esc cancels the dialog (window stays open, nothing moved)', d4.st === 4 && !d4.dlg && d4.win === 'custom', JSON.stringify(d4));
  // a single item moves without a dialog
  await g(() => { const gm = window.__game; gm.gear.storage.add('vest', 1); gm.hud.refresh(); });
  await sleep(200);
  const stVest = await g(() => window.__game.gear.storage.slots.findIndex((s) => s?.id === 'vest'));
  const free2 = await g(() => window.__game.state.inventory.slots.findIndex((s) => !s));
  await dragFromTo(`.stwin [data-st="st:${stVest}"]`, `.stwin [data-st="inv:${free2}"]`);
  const d5 = await g(() => ({ dlg: !!document.querySelector('.qty-dlg'), vest: window.__game.state.inventory.count('vest') }));
  ok('D single item: no dialog', !d5.dlg && d5.vest >= 1, JSON.stringify(d5));

  // ---- D3: gamepad in the dialog: ◀ ▶ change N, A confirms (simulated pad)
  await dragFromTo(`.stwin [data-st="st:${stPlank}"]`, `.stwin [data-st="inv:${freeInv}"]`);
  const n0 = await g(() => +document.querySelector('.qty-dlg .qnum').value);
  const pad = await g(() => {
    const pn = window.__game.padNav;
    const mk = (nav, btn) => ({ nav, pressed: (b) => b === btn, connected: true });
    pn.update(mk('right'));
    pn.update(mk('right'));
    const n1 = +document.querySelector('.qty-dlg .qnum').value;
    pn.update(mk('left'));
    const n2 = +document.querySelector('.qty-dlg .qnum').value;
    pn.update(mk(null, 0)); // A
    return { n1, n2, open: !!document.querySelector('.qty-dlg') };
  });
  const d6 = await g(() => window.__game.gear.storage.count('plank'));
  ok('D gamepad: ▶▶◀ = N+1, A moves N', pad.n1 === Math.min(4, n0 + 2) && pad.n2 === pad.n1 - 1 && !pad.open && d6 === 4 - pad.n2, JSON.stringify({ n0, ...pad, st: d6 }));
  await g(() => window.__game.hud.closeWindow());

  // ---- D4: inside the inventory: drag a stack onto a free slot → dialog; pick-and-put "Move 1 pc"
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.slots = inv.slots.map(() => null); inv.slots[0] = { id: 'scrap', count: 9 }; gm.hud.openWindow('inventory'); });
  await sleep(400);
  await dragFromTo('.inv-grid [data-inv="0"]', '.inv-grid [data-inv="3"]');
  const inDlg = await g(() => !!document.querySelector('.qty-dlg'));
  await g(() => { const r = document.querySelector('.qty-dlg input[type=range]'); r.value = '4'; r.dispatchEvent(new Event('input')); [...document.querySelectorAll('.qty-dlg .qbtns button')][1].click(); });
  await sleep(300);
  const d7 = await g(() => window.__game.state.inventory.slots.slice(0, 4).map((s) => s?.count ?? 0).join(','));
  ok('D inventory drag → dialog → split 5 + 4', inDlg && d7 === '5,0,0,4', d7);
  await g(() => { document.querySelector('.inv-grid [data-inv="0"]').click(); });
  await sleep(200);
  const selBtns = await g(() => [...document.querySelectorAll('.invwin .acts button')].map((b) => b.textContent).filter((t) => /Přesunout/.test(t)));
  await g(() => [...document.querySelectorAll('.invwin .acts button')].find((b) => /Přesunout 1 ks/.test(b.textContent)).click());
  await sleep(200);
  // gamepad-style click (detail 0) on another slot puts one piece there
  await g(() => document.querySelector('.inv-grid [data-inv="6"]').dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true })));
  await sleep(200);
  const d8 = await g(() => window.__game.state.inventory.slots.slice(0, 7).map((s) => s?.count ?? 0).join(','));
  ok('D inventory pick: "Move 1 pc" then a slot → 1 piece moved', selBtns.length === 2 && d8 === '4,0,0,4,0,0,1', `${JSON.stringify(selBtns)} ${d8}`);
  await shot('d03-inventory-split', 200);
  await g(() => window.__game.hud.closeWindow());
}
