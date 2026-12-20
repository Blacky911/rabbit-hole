export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(150); }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  const t0 = await g(() => performance.now());
  for (const kind of (process.env.KINDS ?? 'ears,butt,belly,bone').split(',')) {
    await g(() => { const gm = window.__game; const m = gm.max.pos; gm.player.pos.set(m.x + 1.2, 0, m.z + 0.6); gm.state.inventory.add('bones', 1); });
    await page.waitForTimeout(400);
    await g((k) => window.__game.max['startScene'](k), kind);
    await page.waitForTimeout(kind === 'bone' ? 4000 : 1800);
    for (const [i, off] of [[0, 1.57], [1, -1.57]]) {
      await g((off) => { const gm = window.__game; const y = gm.player.yaw + off; gm.rig.yaw = gm.rig.targetYaw = y; gm.rig.pitch = 0.2; gm.rig.dist = 2.3; gm.rig.lockZoom = false; }, off);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${out}/v-${kind}-${i}.png` });
    }
    // wait for the scene to finish
    for (let k = 0; k < 40 && (await g(() => !!window.__game.max['scene'])); k++) await page.waitForTimeout(500);
  }
}
