// debug: night path of the mutant
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.waitForFunction(() => window.__game?.survival && document.querySelector('.window.surv'));
  await page.locator('.surv button', { hasText: 'Začít' }).click();
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); }); await page.waitForTimeout(200); }
  const side = +(process.env.SIDE ?? 0);
  await g((side) => { const s = window.__game.survival; s.side = side; s.placeBoards(); s.fenceHp = 3; window.__game.player.pos.set(-30, 0, 30); window.__game.env.min = 20 * 60 - 0.3; }, side);
  await page.waitForFunction(() => window.__game.survival.state === 'night' && window.__game.combat.active, null, { timeout: 20000 });
  for (let i = 0; i < 30; i++) {
    const s = await g(() => { const gm = window.__game; const e = gm.combat.enemies[0]; const m = gm.survival.track.get(e); return `${e.pos.x.toFixed(1)},${e.pos.z.toFixed(1)} ${e.state} ${m?.kind} raid=${e.raid ? e.raid.x.toFixed(1) + ',' + e.raid.z.toFixed(1) : '-'} fence=${gm.survival.fenceHp.toFixed(0)} hutch=${gm.survival.hutchHp.toFixed(0)} t=${gm.survival.nightT.toFixed(1)}`; });
    console.log(s);
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: `${out}/dbg.png` });
}
