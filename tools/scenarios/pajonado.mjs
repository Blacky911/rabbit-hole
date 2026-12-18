export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.click('.dialog .skip').catch(() => {});
  const views = [['p1-front', 0, 3.2, 0.25, 0], ['p2-face', 0, 1.6, 0.2, 0], ['p3-side', Math.PI / 2, 3, 0.25, 0], ['p4-back', Math.PI, 3, 0.3, 0], ['p5-game', 0, 10.5, 0.74, 1]];
  for (const [name, yaw, dist, pitch, walk] of views) {
    await g(([yaw, dist, pitch]) => { const gm = window.__game; gm.player.pos.set(5, 0, 30); gm.player.yaw = 0; gm.rig.yaw = yaw; gm.rig['targetYaw'] = yaw; gm.rig.dist = dist; gm.rig.pitch = pitch; gm.input.lastKbm = 0; }, [yaw, dist, pitch]);
    await g((walk) => { const gm = window.__game; gm.player.frozen = !walk; }, walk);
    if (walk) await page.keyboard.down('KeyA');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${name}.png` });
    if (walk) await page.keyboard.up('KeyA');
  }
}
