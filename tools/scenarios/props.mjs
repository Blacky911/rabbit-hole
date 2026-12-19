// Close-ups of world props: shed tools, stuck axe, barn scythe + rifle crate, drawer pistol, safe, table site, ammo icons.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  const view = async (name, x, z, yaw, pitch, dist, extra) => {
    await g(({ x, z, yaw, pitch, dist, extra }) => {
      const gm = window.__game;
      if (extra) new Function('gm', extra)(gm);
      gm.player.root.visible = false;
      gm.player.pos.set(x, 0, z);
      gm.rig.yaw = yaw;
      gm.rig.targetYaw = yaw;
      gm.rig.pitch = pitch;
      gm.rig.dist = dist;
    }, { x, z, yaw, pitch, dist, extra });
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  await view('p1-shed', -27, -19.6, Math.PI / 2, 0.35, 2.6, 'gm.combat.chainsawUnlocked = true;');
  await view('p1b-shovel-out', -28.8, -14.5, 0, 0.3, 2.6);
  await view('p4b-scythe-out', 28.5, -14.5, 0, 0.3, 3);
  await view('p2-shovel', -29.2, -19.8, Math.PI, 0.25, 2.2);
  await view('p3-axe', 26.6, 7.6, Math.PI / 2, 0.3, 2.4);
  await view('p4-scythe', 29, -21, Math.PI, 0.25, 2.2);
  await view('p5-crate', 33.2, -21.6, -Math.PI / 2, 0.8, 1.5, "gm.combat['openCrate']();");
  await view('p6-drawer', 4.6, -30.4, -Math.PI / 2, 0.7, 1.2, "const it = gm.interactables.find((i) => i.label().includes('šuplík') || i.label().includes('drawer')); it && it.act();");
  await view('p7-safe', 2.6, -27.2, Math.PI, 0.35, 1.2, "gm.combat.safeOpen = true; gm.combat['safeDoor'].rotation.y = -1.9;");
  await view('p8-table', 15.5, -1.2, 0, 0.55, 4, "gm.state.phase = 'slaughter';");
  await g(() => {
    const gm = window.__game;
    gm.state.phase = 'collect';
    gm.state.inventory.add('ammo9', 16);
    gm.state.inventory.add('ammo762', 30);
    gm.state.inventory.add('shells', 4);
  });
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/p9-inv.png` });
}
