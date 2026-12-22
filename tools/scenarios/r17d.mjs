// Processing mini-game (feedback item 16): tutorial, all 5 steps with the mouse, a keyboard run with a skipped step
// (practice elder), a gamepad run (fake pad) with a timed-out organ, results + save still recorded as before.
export default async function (page, out) {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); } };
  const P = (fn, arg) => page.evaluate(fn, arg);
  const waitStep = (s) => page.waitForFunction((s) => { const p = window.__proc; return p && p.phase === 'play' && p.step === s && p.doneT < 0; }, s, { timeout: 30000 }).catch(async (e) => { console.log('DBG waitStep', s, await P(() => JSON.stringify({ step: window.__proc?.step, ph: window.__proc?.phase, doneT: window.__proc?.doneT, t: window.__proc?.t }))); throw e; });
  const waitAfter = (s) => page.waitForFunction((s) => { const p = window.__proc; return !p || p.phase !== 'play' || p.step > s; }, s, { timeout: 120000 }).catch(async (e) => { console.log('DBG waitAfter', s, await P(() => JSON.stringify({ step: window.__proc?.step, ph: window.__proc?.phase, doneT: window.__proc?.doneT, t: window.__proc?.t }))); throw e; });
  const center = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7); });
  await page.waitForTimeout(300);
  await g(() => { window.__autoNail = true; });
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(500);
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 90000 });
  await space(6);
  await page.click('.bcard:nth-child(6)');
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForFunction(() => window.__game.state.phase === 'raise', null, { timeout: 20000 });
  await g(() => {
    const gm = window.__game; const R = gm.research.raising; gm.research.elders.forEach((e) => (e.alive = false));
    for (let k = 0; k <= 5; k++) {
      for (const r of R.rabbits) {
        R.weigh(r);
        const { weightRow, feedRow } = R.currentRows(r);
        weightRow.weightEntered = weightRow.weightTrue;
        if (feedRow) { R.feed(r, 'pellets', Math.ceil(R.recommended(r) * 0.9 / 100)); R.feed(r, 'hay', 2); r.watered = true; r.dirty = 0; feedRow.feedEntered = R.fedGrams(r); }
      }
      if (k < 5) R.sleep();
    }
    gm.research['syncVisuals']();
  });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 20000 });
  await space(6);
  await g(() => { const gm = window.__game; gm.state.inventory.add('tabletop', 1); gm.state.inventory.add('tableleg', 4); gm.player.pos.set(8.5, 0, -1.6); });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(300); }
  await page.waitForFunction(() => window.__game.finale.tableBuilt && !window.__game.dialog.open && window.__game.hud.window === 'none', null, { timeout: 20000 });
  ok('phase slaughter + table', await g(() => window.__game.state.phase === 'slaughter'));

  if (process.env.PADONLY) await g(() => localStorage.setItem('rh.procgame.tut', '1'));
  else {
  // ---------------------------------------------------------------- run 1: mouse only, with the first-time tutorial
  await g(() => window.__game.player.pos.set(8.5, 0, -1.6));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  const meat0 = await g(() => window.__game.state.inventory.count('meat'));
  await page.click('.acts button.primary >> nth=0');
  await page.waitForSelector('.window.procgame', { timeout: 20000 });
  const intro = await g(() => window.__proc?.phase);
  ok('minigame opens at processing (tutorial first time)', intro === 'intro', intro);
  await page.screenshot({ path: `${out}/p00-intro.png` });
  await page.click('.procgame .pg-foot button.primary');
  // step 0: stun – click when the marker is in the zone
  await waitStep(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/p01-stun.png` });
  await page.waitForFunction(() => { const p = window.__proc; return Math.abs(p.pos - p.zc) < 0.06 || p.step !== 0 || p.doneT >= 0; }, null, { timeout: 20000, polling: 'raf' });
  await page.click('.procgame .pg-act');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/p01b-stun-hit.png` });
  // a miss gives one more try
  if (await P(() => window.__proc.step === 0 && window.__proc.doneT < 0)) {
    await page.waitForFunction(() => { const p = window.__proc; return Math.abs(p.pos - p.zc) < 0.06 || p.step !== 0 || p.doneT >= 0; }, null, { timeout: 20000, polling: 'raf' });
    await page.click('.procgame .pg-act');
  }
  await waitAfter(0);
  // step 1: bleed – hold the mouse button, release in the band
  await waitStep(1);
  await page.waitForTimeout(300);
  const [hx, hy] = await center('.procgame .pg-act');
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.waitForFunction(() => { const p = window.__proc; return p.depth >= (p.band[0] + p.band[1]) / 2 - 0.02; }, null, { timeout: 20000, polling: 'raf' });
  await page.screenshot({ path: `${out}/p02-bleed-hold.png` });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/p02b-bleed-cut.png` });
  await waitAfter(1);
  // step 2: skin – follow the moving zone with the mouse
  await waitStep(2);
  const tr = await page.locator('.procgame .pg-track').boundingBox();
  let shot2 = false;
  for (let i = 0; i < 600 && (await P(() => window.__proc?.step === 2 && window.__proc.doneT < 0)); i++) {
    const z = await P(() => window.__proc.zone);
    await page.mouse.move(tr.x + tr.width * z, tr.y + tr.height / 2);
    if (!shot2 && (await P(() => window.__proc.prog > 0.45))) { shot2 = true; await page.screenshot({ path: `${out}/p03-skin.png` }); }
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/p03b-skin-done.png` });
  await waitAfter(2);
  // step 3: evisceration – click the right button for every organ
  await waitStep(3);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/p04-evisc.png` });
  for (let i = 0; i < 8 && (await P(() => window.__proc?.step === 3 && window.__proc.doneT < 0)); i++) {
    await page.waitForFunction(() => !window.__proc.fly || window.__proc.doneT >= 0, null, { timeout: 20000 }).catch(async () => console.log('DBG', await P(() => { const p = window.__proc; return JSON.stringify({ fly: p.fly, oi: p.oi, t: p.t, doneT: p.doneT, ph: p.phase, alive: p.alive }); })));
    if (await P(() => window.__proc.doneT >= 0)) break;
    const keep = await P(() => ['liver', 'kidney'].includes(window.__proc.order[window.__proc.oi]));
    await page.click(`.procgame .pg-sort button >> nth=${keep ? 1 : 0}`);
    if (i === 1) { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/p04b-evisc-fly.png` }); }
    await page.waitForTimeout(150);
  }
  await waitAfter(3);
  // step 4: weigh – an early click is refused, then record when stable
  await waitStep(4);
  await page.waitForTimeout(200);
  await page.click('.procgame .pg-act');
  const early = await P(() => window.__proc.early);
  await page.screenshot({ path: `${out}/p05-weigh.png` });
  await page.waitForFunction(() => window.__proc.t >= window.__proc.stableAt, null, { timeout: 20000 });
  await page.waitForTimeout(150);
  await page.click('.procgame .pg-act');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/p05b-weigh-done.png` });
  await page.waitForFunction(() => window.__proc?.phase === 'summary', null, { timeout: 20000 });
  const sc1 = await P(() => window.__proc.scores);
  ok('mouse: every step completed', sc1.every((s) => s > 0), JSON.stringify(sc1.map((s) => +s.toFixed(2))));
  ok('weighing refused an early click', early === 1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/p06-summary.png` });
  await page.click('.procgame .pg-foot button.primary');
  await page.waitForFunction(() => document.querySelector('.window h2')?.textContent?.includes('Výsledek rozboru'), null, { timeout: 20000 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/p07-result.png` });
  const r1 = await g(() => { const gm = window.__game; const r = gm.finale.results[0]; return { r, code: gm.combat.safeCode, txt: document.querySelector('.window').textContent, meat: gm.state.inventory.count('meat') }; });
  const dpOk = r1.r && Math.abs(r1.r.carcass - Math.round((r1.r.liveWeight * r1.r.dp) / 100)) <= 1 && r1.r.dp > 50 && r1.r.dp < 65;
  ok('result recorded (dp from the breed model)', dpOk, JSON.stringify(r1.r));
  ok('safe code = first dp', r1.code === String(Math.round(r1.r.dp * 100)).padStart(4, '0').slice(0, 4), r1.code);
  ok('result shows processing rating', /Zpracování/.test(r1.txt) && /kůže [ABC]/.test(r1.txt));
  ok('meat given (+bonus for 3 stars)', r1.meat >= meat0 + 2, `${meat0} -> ${r1.meat}`);
  await page.click('.window button.primary');
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------- practice elder: keyboard only + skip a step
  await g(() => { const gm = window.__game; const e = gm.research.elders[0]; e.alive = true; gm.research['slaughterElder'](e); });
  await page.waitForSelector('.window.procgame', { timeout: 20000 });
  ok('no tutorial the second time', await P(() => window.__proc?.phase === 'play'));
  await waitStep(0);
  await page.waitForFunction(() => { const p = window.__proc; return Math.abs(p.pos - p.zc) < 0.06 || p.step !== 0 || p.doneT >= 0; }, null, { timeout: 20000, polling: 'raf' });
  await page.keyboard.press('Space');
  await waitAfter(0);
  await waitStep(1);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => { const p = window.__proc; return p.depth >= (p.band[0] + p.band[1]) / 2 - 0.02; }, null, { timeout: 20000, polling: 'raf' });
  await page.keyboard.up('Space');
  await waitAfter(1);
  await waitStep(2);
  // skinning with the arrow keys (hold the key towards the zone)
  let held = '';
  for (let i = 0; i < 900 && (await P(() => window.__proc?.step === 2 && window.__proc.doneT < 0)); i++) {
    const d = await P(() => window.__proc.zone - window.__proc.cur);
    const want = Math.abs(d) < 0.04 ? '' : d > 0 ? 'ArrowRight' : 'ArrowLeft';
    if (want !== held) { if (held) await page.keyboard.up(held); if (want) await page.keyboard.down(want); held = want; }
    await page.waitForTimeout(25);
  }
  if (held) await page.keyboard.up(held);
  await waitAfter(2);
  await waitStep(3);
  for (let i = 0; i < 8 && (await P(() => window.__proc?.step === 3 && window.__proc.doneT < 0)); i++) {
    await page.waitForFunction(() => !window.__proc.fly || window.__proc.doneT >= 0, null, { timeout: 60000 });
    if (await P(() => window.__proc.doneT >= 0)) break;
    const keep = await P(() => ['liver', 'kidney'].includes(window.__proc.order[window.__proc.oi]));
    await page.keyboard.press(keep ? 'ArrowRight' : 'ArrowLeft');
    await page.waitForTimeout(120);
  }
  await waitAfter(3);
  await waitStep(4);
  // skip the weighing (two-step confirm)
  await page.click('.procgame .pg-foot button >> nth=0');
  const stillThere = await P(() => window.__proc.step === 4 && window.__proc.doneT < 0);
  await page.screenshot({ path: `${out}/p08-skip-confirm.png` });
  await page.click('.procgame .pg-foot button >> nth=0');
  ok('skip needs a confirmation, then moves on', stillThere && (await P(() => window.__proc.doneT >= 0 && window.__proc.scores[4] === 0)));
  await page.waitForFunction(() => window.__proc?.phase === 'summary', null, { timeout: 60000 });
  const sc2 = await P(() => window.__proc.scores);
  ok('keyboard run completes (skipped step = 0, rest > 0)', sc2[4] === 0 && sc2.filter((s, i) => i !== 4).every((s) => s > 0), JSON.stringify(sc2.map((s) => +s.toFixed(2))));
  await page.screenshot({ path: `${out}/p09-summary-kb.png` });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.window h2')?.textContent?.includes('Cvičný rozbor'), null, { timeout: 20000 });
  ok('elder processed', await g(() => !window.__game.research.elders[0].alive));
  await page.click('.window button.primary');
  for (let i = 0; i < 6 && (await g(() => window.__game.dialog.open)); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(250); }
  await page.waitForTimeout(300);

  }
  const dump = () => P(() => { const p = window.__proc; return JSON.stringify(p ? { step: p.step, ph: p.phase, doneT: p.doneT, t: p.t, pos: p.pos, zc: p.zc, tries: p.tries, depth: p.depth, holding: p.holding, oi: p.oi, fly: p.fly, focus: document.querySelector('.padfocus')?.textContent } : { win: window.__game.hud.window, h2: document.querySelector('.window h2')?.textContent }); });
  let wn = 0;
  const W = (fn, arg, opt) => { const tag = ++wn; return page.waitForFunction(fn, arg, { ...opt, timeout: 90000 }).catch(async (e) => { console.log('DBG wait', tag, await dump()); throw e; }); };
  // ---------------------------------------------------------------- run 2: gamepad (fake pad) with a timed-out organ
  await g(() => {
    const st = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], ts: 0 };
    window.__pad = st;
    navigator.getGamepads = () => [{ id: 'Xbox fake', connected: true, mapping: 'standard', index: 0, timestamp: ++st.ts, buttons: st.buttons, axes: st.axes }];
  });
  const btn = (i, on) => g(([i, on]) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [i, on]);
  const tap = async (i) => { await btn(i, true); await page.waitForTimeout(400); await btn(i, false); await page.waitForTimeout(250); };
  await g(() => window.__game.player.pos.set(8.5, 0, -1.6));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  await page.click('.acts button.primary >> nth=0');
  await waitStep(0);
  await page.waitForTimeout(300);
  ok('pad focus on the stun button', await P(() => document.querySelector('.padfocus')?.classList.contains('pg-act')));
  await W(() => { const p = window.__proc; return Math.abs(p.pos - p.zc) < 0.06 || p.step !== 0 || p.doneT >= 0; }, null, { timeout: 20000, polling: 'raf' });
  await tap(0);
  if (await P(() => window.__proc.step === 0 && window.__proc.doneT < 0)) {
    await W(() => { const p = window.__proc; return Math.abs(p.pos - p.zc) < 0.06 || p.step !== 0 || p.doneT >= 0; }, null, { timeout: 20000, polling: 'raf' });
    await tap(0);
  }
  await waitAfter(0);
  await waitStep(1);
  await page.waitForTimeout(300);
  await btn(0, true);
  await W(() => { const p = window.__proc; return p.depth >= (p.band[0] + p.band[1]) / 2 - 0.02; }, null, { timeout: 20000, polling: 'raf' });
  await btn(0, false);
  await waitAfter(1);
  await waitStep(2);
  for (let i = 0; i < 600 && (await P(() => window.__proc?.step === 2 && window.__proc.doneT < 0)); i++) {
    await g(() => { const p = window.__proc; const d = p.zone - p.cur; window.__pad.axes[0] = Math.abs(d) < 0.03 ? 0 : Math.max(-1, Math.min(1, d * 8)); });
    await page.waitForTimeout(25);
  }
  await g(() => { window.__pad.axes[0] = 0; });
  await waitAfter(2);
  await waitStep(3);
  // let the first organ time out, then sort the rest with LB / RB
  await W(() => window.__proc.oi >= 1 || window.__proc.fly, null, { timeout: 20000 });
  const timedOut = await P(() => window.__proc.fly && !window.__proc.fly.ok);
  for (let i = 0; i < 8 && (await P(() => window.__proc?.step === 3 && window.__proc.doneT < 0)); i++) {
    await W(() => !window.__proc.fly || window.__proc.doneT >= 0, null, { timeout: 20000 });
    if (await P(() => window.__proc.doneT >= 0)) break;
    const keep = await P(() => ['liver', 'kidney'].includes(window.__proc.order[window.__proc.oi]));
    await tap(keep ? 5 : 4);
  }
  ok('timed-out organ counts as wrong but does not block', timedOut && (await P(() => window.__proc.correct === 5)), String(await P(() => window.__proc.correct)));
  await waitAfter(3);
  await waitStep(4);
  await W(() => window.__proc.t >= window.__proc.stableAt, null, { timeout: 20000 });
  await page.waitForTimeout(200);
  await tap(0);
  await W(() => window.__proc?.phase === 'summary', null, { timeout: 20000 });
  const sc3 = await P(() => window.__proc.scores);
  ok('gamepad run completes', sc3.every((s) => s > 0), JSON.stringify(sc3.map((s) => +s.toFixed(2))));
  if (process.env.PADONLY) return;
  await page.waitForTimeout(300);
  await tap(0);
  await W(() => document.querySelector('.window h2')?.textContent?.includes('Výsledek rozboru'), null, { timeout: 20000 });
  const r2 = await g(() => window.__game.finale.results.map((r) => [r.name, r.dp, r.carcass]));
  ok('two results recorded', r2.length === 2, JSON.stringify(r2));
  await tap(0);
  await W(() => window.__game.dialog.open, null, { timeout: 20000 });
  await g(() => { navigator.getGamepads = () => []; });
  await space(4);
  await W(() => window.__game.state.phase === 'evening' && !window.__game.dialog.open, null, { timeout: 20000 });
  const saved = await g(() => { const d = JSON.parse(localStorage.getItem('rh.save.v1') || '{}'); return JSON.stringify(d).includes('"dp"'); });
  ok('evening + saved with results', saved);
}
