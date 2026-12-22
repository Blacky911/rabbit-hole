// Round 16: the farm on the phone – Market and Farm book apps (MODE=free).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await page.waitForFunction(() => document.querySelectorAll('.farmstart .fbox').length > 0, null, { timeout: 20000 });
  await page.locator('.farmstart .fbox', { hasText: 'Český albín' }).click();
  await page.waitForTimeout(300);
  await page.locator('.farmstart .foot button.primary').click();
  await page.waitForFunction(() => window.__game.farm.started, null, { timeout: 30000 });
  // intro captions come after a fade: keep skipping until nothing has been open for a while
  for (let quiet = 0, i = 0; quiet < 8 && i < 120; i++) {
    if (await g(() => window.__game.dialog.open)) { quiet = 0; await page.keyboard.press('Space'); } else quiet++;
    await page.waitForTimeout(250);
  }
  await g(() => window.__game.hud.closeWindow());
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(500);
  const apps = await g(() => [...document.querySelectorAll('.ph-hicon .l')].map((e) => e.textContent));
  ok('farm phone apps', apps.includes('Trh') && apps.includes('Kniha chovu'), JSON.stringify(apps));
  await g(() => window.__game.hud.phoneGo('market'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/m01-market.png` });
  const m0 = await g(() => window.__game.farm.money);
  await g(() => { window.__game.state.inventory.add('honey', 2); window.__game.hud.refresh(); });
  await g(() => [...document.querySelectorAll('.ph-app button')].find((b) => /Med|Honey/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  const m1 = await g(() => window.__game.farm.money);
  ok('sold honey from the phone market', m1 > m0, `${m0} → ${m1}`);
  await g(() => window.__game.hud.phoneGo('farmbook'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/m02-book.png` });
}
