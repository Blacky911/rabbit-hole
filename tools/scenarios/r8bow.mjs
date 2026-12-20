export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(150); }
  await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /Luk/.test(i.label())); gm.player.pos.set(it.x, 0, it.z - 2.0); gm.player.root.visible = false; gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.3; gm.rig.dist = 1.5; gm.rig.lockZoom = false; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/b1-bow-shed2.png` });
}
