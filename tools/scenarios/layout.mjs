// Aerial overview of the garden layout + the map window.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  const shot = async (name, x, z, yaw, pitch, dist) => {
    await g(({ x, z, yaw, pitch, dist }) => {
      const gm = window.__game;
      gm.player.pos.set(x, 0, z);
      gm.rig.yaw = gm.rig.targetYaw = yaw;
      gm.rig.pitch = pitch;
      gm.rig.dist = dist;
      gm.rig.lockZoom = false;
      gm.rig.occluders = [];
    }, { x, z, yaw, pitch, dist });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  await shot('l1-north', 0, 0, 0, 1.0, 40);
  await shot('l2-south', 0, 10, Math.PI, 0.9, 40);
  await shot('l3-gate', 0, 40, 0, 0.35, 6);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/l4-map.png` });
}
