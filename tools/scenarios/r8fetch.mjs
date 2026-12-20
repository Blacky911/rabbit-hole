// Deterministic fetch check: step Max's logic directly (headless rendering is too slow for real time).
export default async function (page) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(150); }
  for (const [toy, yaw] of [['ball', 0], ['stick', 0], ['ball', Math.PI / 2], ['ball', Math.PI], ['stick', -Math.PI / 2]]) {
    const r = await g(([toy, yaw]) => {
      const gm = window.__game; const m = gm.max;
      gm.player.pos.set(m.pos.x + 1.5, 0, m.pos.z + 2.5);
      gm.rig.yaw = gm.rig.targetYaw = yaw; gm.rig.update(0.016, gm.player.pos, null, false);
      m['throwToy'](toy);
      const log = []; let last = '';
      for (let i = 0; i < 700; i++) {
        m.update(0.05);
        // the player stands still meanwhile; emulate the player loop for the frozen flag
        const st = m['fetch'] ? m['fetch'].state : 'done';
        if (st !== last) { const o = m['toys'][toy].position.clone(); m['toys'][toy].parent.localToWorld(o); log.push(`${st}@${(i * 0.05).toFixed(1)}s(${o.x.toFixed(1)},${o.y.toFixed(2)},${o.z.toFixed(1)})`); last = st; }
        if (st === 'done') break;
      }
      return log.join(' → ') + ` | frozen=${gm.player.frozen} act=${gm.player.act}`;
    }, [toy, yaw]);
    console.log(toy, yaw.toFixed(2), r);
  }
}
