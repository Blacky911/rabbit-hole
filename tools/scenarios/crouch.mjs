// Crouch (Ctrl / C toggle, Space stands up), slower sneaking, game animals notice her late, silent double hit,
// animals getting round the house / greenhouse / shed corners.  Run with MODE=free (daytime garden with game).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 40; i++) {
    const s = await g(() => ({ d: window.__game.dialog.open, b: window.__game.farm.busy }));
    if (!s.d && !s.b) break;
    await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); });
    await page.waitForTimeout(200);
  }
  await g(() => { const gm = window.__game; gm.wildlife.animals.slice().forEach((a) => gm.wildlife.remove(a)); gm.wildlife.spawnT = 9999; gm.player.pos.set(-8, 0, 20); gm.rig.yaw = 0; });
  await page.mouse.click(640, 360);
  await page.waitForTimeout(300);
  await page.keyboard.press('ControlLeft');
  await page.waitForTimeout(400);
  ok('Ctrl crouches', await g(() => window.__game.player.crouched));
  // pose from the side
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.player.yaw + Math.PI / 2; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/02-crouch-side.png` });
  await g(() => { window.__game.rig.yaw = 0; });
  const walk = async () => {
    const p0 = await g(() => window.__game.player.pos.clone());
    const t0 = Date.now();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    const p1 = await g(() => window.__game.player.pos.clone());
    return Math.hypot(p1.x - p0.x, p1.z - p0.z) / ((Date.now() - t0) / 1000);
  };
  const vC = await walk();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/03-crouch-back.png` });
  await page.keyboard.press('ControlLeft');
  await page.waitForTimeout(300);
  ok('Ctrl again stands up', !(await g(() => window.__game.player.crouched)));
  const vS = await walk();
  ok('crouched is slower', vC < vS * 0.65, `${vC.toFixed(2)} vs ${vS.toFixed(2)}`);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(200);
  const y0 = await g(() => window.__game.player.pos.y);
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  const sp = await g(() => ({ c: window.__game.player.crouched, y: window.__game.player.pos.y }));
  ok('C crouches, Space stands up without a jump', !sp.c && sp.y - y0 < 0.05, JSON.stringify(sp));

  // detection
  const det = (crouch, dist) => g(async ({ crouch, dist }) => {
    const gm = window.__game;
    const W = gm.wildlife;
    W.animals.slice().forEach((a) => W.remove(a));
    const V = gm.player.pos.constructor;
    gm.player.pos.set(-8, 0, 20);
    gm.player.vel.set(0, 0, 0);
    gm.player.crouched = crouch;
    const a = W.spawn('deer', new V(-8 + dist, 0, 20));
    a.state = 'idle';
    a.t = -999;
    let alertSeen = 0;
    for (let i = 0; i < 25; i++) { await new Promise((r) => setTimeout(r, 100)); alertSeen = Math.max(alertSeen, a.alert ?? 0); }
    return { st: a.state, alert: +alertSeen.toFixed(2) };
  }, { crouch, dist });
  const d1 = await det(false, 8);
  ok('standing: a deer at 8 m bolts', d1.st === 'flee', JSON.stringify(d1));
  const d2 = await det(true, 8);
  ok('crouched: a deer at 8 m keeps grazing', d2.st === 'idle' && d2.alert === 0, JSON.stringify(d2));
  const d3 = await det(true, 3.5);
  ok('crouched close: it stops to look first', d3.alert > 0.3, JSON.stringify(d3));
  await page.screenshot({ path: `${out}/04-deer-close.png` });
  // silent double hit
  const sh = await g(() => {
    const gm = window.__game;
    const W = gm.wildlife;
    W.animals.slice().forEach((a) => W.remove(a));
    const V = gm.player.pos.constructor;
    gm.player.crouched = true;
    const a = W.spawn('hare', new V(-6, 0, 20));
    a.state = 'idle';
    a.t = -999;
    W.hit(a, 10, a.pos.clone(), new V(1, 0, 0), 'knife');
    gm.player.crouched = false;
    return a.state;
  });
  ok('silent hit kills an 18 HP hare with 10 dmg', sh === 'dead', sh);

  // stuck test: walk round buildings
  const cases = [
    ['house N→S', 'deer', [0, -27.5], [0, -10]],
    ['house W→E', 'fox', [-9, -20], [10, -21]],
    ['greenhouse', 'hare', [-16, 1], [-16, 10]],
    ['shed', 'deer', [-16, -18], [-16, -9]],
    ['barn', 'hare', [18, -20.5], [18, -9]],
  ];
  for (const [name, kind, from, to] of cases) {
    const r = await g(async ({ kind, from, to }) => {
      const gm = window.__game;
      const W = gm.wildlife;
      W.animals.slice().forEach((a) => W.remove(a));
      const V = gm.player.pos.constructor;
      gm.player.pos.set(30, 0, 30);
      const a = W.spawn(kind, new V(from[0], 0, from[1]));
      a.state = 'wander';
      a.life = 999;
      a.target = new V(to[0], 0, to[1]);
      // never standing on one spot for 3 s of game time while it wants to walk
      const samples = [];
      for (let i = 0; i < 400 && a.state === 'wander' && a.t < 40; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (a.state === 'wander') samples.push([a.t, a.pos.x, a.pos.z]);
      }
      let worst = Infinity;
      for (let i = 0; i < samples.length; i++) {
        const k = samples.findIndex((s) => s[0] - samples[i][0] >= 3);
        if (k < 0) break;
        worst = Math.min(worst, Math.hypot(samples[k][1] - samples[i][1], samples[k][2] - samples[i][2]));
      }
      return { st: a.state, d: +Math.hypot(a.pos.x - to[0], a.pos.z - to[1]).toFixed(1), worst3s: +worst.toFixed(2), gameT: +a.t.toFixed(1) };
    }, { kind, from, to });
    ok(`never stuck round the ${name}`, r.worst3s > 0.8, JSON.stringify(r));
  }
  // fleeing into the house wall
  const fl = await g(async () => {
    const gm = window.__game;
    const W = gm.wildlife;
    W.animals.slice().forEach((a) => W.remove(a));
    const V = gm.player.pos.constructor;
    gm.player.pos.set(0.5, 0, -32);
    const a = W.spawn('deer', new V(0, 0, -26.5));
    a.state = 'idle';
    a.t = -999;
    const p0 = a.pos.clone();
    let maxStuck = 0;
    for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); maxStuck = Math.max(maxStuck, a.stuckT ?? 0); if (!W.animals.includes(a)) break; }
    return { gone: !W.animals.includes(a), moved: +a.pos.distanceTo(p0).toFixed(1), maxStuck: +maxStuck.toFixed(2) };
  });
  ok('fleeing deer gets round the house', fl.gone || fl.moved > 8, JSON.stringify(fl));
}
