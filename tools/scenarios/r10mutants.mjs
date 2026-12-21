// Round 10: every breed mutates differently – line-up screenshots + a live special attack of each.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); window.__game.env.min = 12 * 60; });
  const breeds = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'];
  for (const b of breeds) {
    await g((b) => {
      const gm = window.__game;
      for (const e of window.__prev ?? []) e.vis.root.removeFromParent();
      const e = gm.finale.preview(b, 0, 6);
      e.yaw = 0.6; e.vis.root.rotation.y = 0.6;
      window.__prev = [e];
      gm.player.pos.set(6, 0, 3); gm.camFocus = e.pos.clone().setY(1.2); gm.rig.yaw = gm.rig.targetYaw = 0.5; gm.rig.pitch = 0.25; gm.rig.dist = 4.2;
    }, b);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/mut-${b}.png` });
  }
  // HP + brood size per breed
  console.log(await g(() => {
    const gm = window.__game;
    return ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'].map((b) => { const e = gm.finale.preview(b, 0, -40); e.vis.root.removeFromParent(); const S = e.breed.boss; return `${b}:${e.maxHp}hp ${S.mid}m/${S.splitting}x${S.small}`; }).join('  ');
  }));
}
