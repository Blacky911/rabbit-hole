export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  // skip tutorial
  await page.click('.dialog .skip').catch(() => {});
  await page.waitForTimeout(500);
  const shots = [
    ['02-house', 0, -18, 0],
    ['03-inside', 2, -27, 0],
    ['04-barn', 24, -14, 0],
    ['05-shed', -22, -16, 0],
    ['06-greenhouse', -18, 14, 0],
    ['07-pond', -24, 30, 0],
  ];
  for (const [name, x, z] of shots) {
    await g(([x, z]) => { const p = window.__game.player; p.pos.set(x, 0, z); }, [x, z]);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
  await g(() => { const p = window.__game.player; p.pos.set(0, 0, 38); });
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/08-map.png` });
  await page.keyboard.press('KeyM');
  // close-up of player
  await g(() => { const gm = window.__game; gm.rig.dist = 7; gm.player.pos.set(5, 0, 30); });
  await page.mouse.move(640, 600);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/09-player.png` });
}
