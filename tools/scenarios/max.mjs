export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; gm.player.pos.set(-1, 0, -19); gm.player.yaw = Math.PI; });
  await page.mouse.move(640, 2);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/m1.png` });
  await g(() => { const gm = window.__game; gm.rig.dist = 3.2; gm.rig.pitch = 0.3; gm.camFocus = gm.max.pos.clone().setY(-0.4); gm.rig.yaw = 0.6; gm.rig['targetYaw'] = 0.6; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/m2.png` });
  await g(() => { const gm = window.__game; gm.camFocus = null; gm.combat.give('vz58'); gm.rig.dist = 4; gm.rig.yaw = 2.4; gm.rig['targetYaw'] = 2.4; gm.player.pos.set(0,0,0); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/m3-vz58.png` });
}
