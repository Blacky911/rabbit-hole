export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.click('.dialog .skip').catch(() => {});
  await g(() => { const gm = window.__game; gm.rig.dist = 4.5; gm.rig.pitch = 0.35; gm.player.pos.set(5, 0, 30); });
  await page.mouse.move(640, 700);
  await page.mouse.move(645, 710);
  await page.waitForTimeout(1200);
  console.log(JSON.stringify(await g(() => ({ yaw: window.__game.player.yaw, mx: window.__game.input.mouseX }))));
  await page.screenshot({ path: `${out}/10-front.png` });
  await page.mouse.move(1200, 360);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/11-side.png` });
}
