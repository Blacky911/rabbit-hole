// close-ups of the worn carrying gear (pack modules incl. a quiver, belt modules, thigh bag)
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); }); await page.waitForTimeout(150); }
  await g(() => {
    const gm = window.__game;
    const G = gm.gear;
    G.equip.back = 'framepack';
    G.equip.belt = 'bandolier';
    G.equip.leg = 'deerlegbag';
    G.mods = { back: ['pocket', 'bigpouch', 'quiver'], belt: ['pouch', 'clothpocket', 'pocket', 'pouch'] };
    G.apply();
    gm.player.pos.set(-8, 0, 20);
  });
  for (const [name, off] of [['back', 0], ['side', Math.PI / 2], ['front', Math.PI], ['side2', -Math.PI / 2]]) {
    await g((off) => { const gm = window.__game; const r = gm.rig; r.yaw = r.targetYaw = gm.player.yaw + off; r.dist = 2.4; r.pitch = 0.15; }, off);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/look-${name}.png`, clip: { x: 340, y: 180, width: 600, height: 520 } });
  }
}
