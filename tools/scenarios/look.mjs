// Generic camera views from env VIEWS = JSON [[name,x,z,yaw,pitch,dist,extraJs?], ...]
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  if (process.env.PRE) await g((js) => new Function('gm', js)(window.__game), process.env.PRE);
  for (const [name, x, z, yaw, pitch, dist, extra] of JSON.parse(process.env.VIEWS || '[]')) {
    await g(({ x, z, yaw, pitch, dist, extra }) => {
      const gm = window.__game;
      if (extra) new Function('gm', extra)(gm);
      gm.player.root.visible = !!window.__showPlayer;
      gm.player.pos.set(x, 0, z);
      gm.rig.yaw = gm.rig.targetYaw = yaw;
      gm.rig.pitch = pitch;
      gm.rig.dist = dist;
      gm.rig.lockZoom = false;
      gm.rig.occluders = [];
    }, { x, z, yaw, pitch, dist, extra });
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
}
