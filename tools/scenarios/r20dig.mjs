// quick look at the digging pose (several frames of one swing)
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await g(() => { const gm = window.__game; gm.tutorial && (gm.tutorial.finished = true); gm.env.min = 11 * 60; gm.state.phase = 'raise'; gm.player.pos.set(-26, 0, -35.3); });
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyE');
  await g(() => { const gm = window.__game; gm.rig.yaw = gm.rig.targetYaw = 1.2; gm.rig.pitch = 0.2; gm.rig.dist = 3.2; });
  for (let i = 0; i < 5; i++) { await page.waitForTimeout(260); await page.screenshot({ path: `${out}/dig${i}.png` }); }
}
