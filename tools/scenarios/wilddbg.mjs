// debug: trace a wandering animal round a building. FROM / TO = "x,z", KIND
export default async function (page) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); }); await page.waitForTimeout(150); }
  const from = (process.env.FROM ?? '0,-27.5').split(',').map(Number);
  const to = (process.env.TO ?? '0,-10').split(',').map(Number);
  const kind = process.env.KIND ?? 'deer';
  const log = await g(async ({ from, to, kind }) => {
    const gm = window.__game;
    const W = gm.wildlife;
    W.spawnT = 9999;
    W.animals.slice().forEach((a) => W.remove(a));
    const V = gm.player.pos.constructor;
    gm.player.pos.set(30, 0, 30);
    const a = W.spawn(kind, new V(from[0], 0, from[1]));
    a.state = 'wander';
    a.life = 999;
    a.target = new V(to[0], 0, to[1]);
    W.unstick = function (x) { x.stuckT = 0; out.push('UNSTICK'); };
    const out = [];
    for (let i = 0; i < 140 && a.state === 'wander'; i++) {
      await new Promise((r) => setTimeout(r, 400));
      out.push(`${a.pos.x.toFixed(1)},${a.pos.z.toFixed(1)} st=${(a.stuckT ?? 0).toFixed(2)} t=${a.t.toFixed(1)}`);
    }
    return out;
  }, { from, to, kind });
  console.log(log.join('\n'));
}
