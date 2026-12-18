export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.click('.dialog .skip').catch(() => {});
  for (const [name, yaw] of [['face-front', Math.PI], ['face-3q', Math.PI - 0.7], ['face-back', 0.4]]) {
    await g((yaw) => { const gm = window.__game; gm.player.pos.set(5, 0, 30); gm.player.frozen = true; gm.player.yaw = 0;
      gm.camFocus = gm.player.pos.clone().setY(0.6); gm.rig.yaw = yaw; gm.rig['targetYaw'] = yaw; gm.rig.dist = 0.9; gm.rig.pitch = 0.05; }, yaw);
    await page.mouse.move(640, 2);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
}
