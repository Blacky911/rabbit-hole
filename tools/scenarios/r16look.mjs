// Round 16 visuals: living-room floor (no grass through it), the rod with its reel on the side (held + icon).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.click('.dialog .skip').catch(() => {});
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(150); }
  // living room: stand at the sofa, look over the floor towards the TV and the kitchen
  for (const [x, z, yaw, pitch, n] of [[-1.5, -19, 0.6, 0.9, 1], [-4, -18.5, -0.9, 1.0, 2], [2, -18.2, 2.6, 1.1, 3]]) {
    await g(([x, z, yaw, pitch]) => { const gm = window.__game; gm.player.pos.set(x, 0, z); gm.rig.yaw = yaw; gm.rig.pitch = pitch; }, [x, z, yaw, pitch]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/l0${n}-house.png` });
  }
  // the rod: icon in the inventory + held while fishing at the pier
  await g(() => { const gm = window.__game; gm.state.inventory.add('rod', 1); gm.state.inventory.add('worm', 3); gm.hud.openWindow('inventory'); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/l04-rod-icon.png` });
  await g(() => window.__game.hud.closeWindow());
  await g(() => { const gm = window.__game; const P = gm.garden.pier; gm.player.pos.set(P.x2 + 0.2, 0, P.z); gm.player.yaw = -Math.PI / 2; gm.nature.fishing.start(false); gm.nature.fishing['run'].wait = 30; });
  await page.waitForTimeout(3500);
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.player.yaw + Math.PI / 2 + 0.3; gm.rig.pitch = 0.15; gm.rig.dist = 1.3; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/l05-rod-held.png` });
}
