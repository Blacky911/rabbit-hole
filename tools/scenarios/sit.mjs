// Side close-up of Max sitting + greenhouse kale.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(1500);
  await g(() => { const gm = window.__game; const m = gm.max.pos; gm.player.root.visible = false; gm.player.pos.set(m.x + 0.6, 0, m.z + 0.55); gm.rig.yaw = Math.PI / 2; gm.rig.pitch = 0.12; gm.rig.dist = 2.6; });
  await page.waitForTimeout(2500);
  console.log('max', JSON.stringify(await g(() => { const m = window.__game.max; return { x: m.pos.x, z: m.pos.z, st: m.state ?? m.mode }; })));
  await page.screenshot({ path: `${out}/x1-maxsit.png` });
  await g(() => { const gm = window.__game; gm.research.kales.forEach((c) => { c.obj.visible = true; }); gm.player.pos.set(-25, 0, 13.5); gm.rig.yaw = 0; gm.rig.pitch = 0.6; gm.rig.dist = 4; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/x2-kale.png` });
}
