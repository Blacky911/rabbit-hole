// Manual save from the pause menu.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { localStorage.removeItem('rh.save.v1'); const gm = window.__game; gm.player.pos.set(3, 0, 12); gm.hud.openWindow('pause'); gm.paused = true; });
  await page.waitForTimeout(300);
  await page.locator('.pause button', { hasText: 'Uložit' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/s01-pause-saved.png` });
  console.log('saved', await g(() => { const d = JSON.parse(localStorage.getItem('rh.save.v1') || 'null'); return d && d.pos; }));
}
