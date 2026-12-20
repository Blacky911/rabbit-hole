export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const space = async (n = 8) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(120); } };
  await page.click('.dialog .skip').catch(() => {});
  await page.waitForTimeout(300);
  await g(() => {
    const gm = window.__game; const inv = gm.state.inventory;
    for (const [id, n] of Object.entries({ plank: 8, mesh: 3, nails: 2, hammer: 1, sheet: 2, straw: 3, hinge: 3 })) inv.add(id, n);
    gm.player.pos.set(3.25, 0, -7);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/r01-site.png` });
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/r02-building.png` });
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(6);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/r03-breeds.png` });
  await page.click('.bcard:nth-child(5)');
  await page.waitForTimeout(200);
  await page.click('.foot button.primary');
  await page.waitForFunction(() => window.__game.dialog.open, null, { timeout: 60000 });
  await space(14);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/r04-hutch.png` });
  // get feed + water
  await g(() => { const inv = window.__game.state.inventory; inv.add('pellets', 15); inv.add('hay', 6); inv.add('water', 3); });
  // stand at box 1 and open it
  await g(() => window.__game.player.pos.set(3.85, 0, -7));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/r05-box.png` });
  for (let i = 0; i < 4; i++) await page.click('.feedbtn >> nth=0');
  await page.click('.feedbtn >> nth=1');
  await page.click('.acts button >> nth=0');
  await page.click('.acts button >> nth=2');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/r06-scale.png` });
  await page.waitForTimeout(1500);
  await page.click('.scale button.primary');
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  const ins = await page.$$('.log input');
  if (ins[0]) await ins[0].fill('450');
  await page.screenshot({ path: `${out}/r07-log.png` });
  await page.keyboard.press('KeyJ');
  console.log('state', JSON.stringify(await g(() => ({ phase: window.__game.state.phase, s: window.__game.research.raising?.session }))));
}
