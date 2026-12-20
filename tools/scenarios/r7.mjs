// Round 7 checks: worn gear visible, dresser storage, jumping for apples, tomatoes + soup, drawers toggle,
// floor height (dropped item visible), washing machine / coat rack, random rabbit names.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  const view = async (name, x, z, yaw, pitch, dist, hide = true) => {
    await g(([x, z, yaw, pitch, dist, hide]) => { const gm = window.__game; gm.player.root.visible = !hide; gm.player.pos.set(x, 0, z); gm.rig.yaw = gm.rig.targetYaw = yaw; gm.rig.pitch = pitch; gm.rig.dist = dist; gm.rig.lockZoom = false; }, [x, z, yaw, pitch, dist, hide]);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  await view('g1-gloves-bench', -15.3, -13.2, Math.PI / 2, 0.45, 2.4);
  // worn gear on the character
  await g(() => { const gm = window.__game; const inv = gm.state.inventory; for (const id of ['pot', 'vest', 'gloves', 'bag', 'luckypaw']) { inv.add(id, 1); gm.gear['equipFromSlot'](inv.slots.findIndex((s) => s && s.id === id)); } });
  await view('g2-worn', 0, 30, Math.PI * 0.8, 0.25, 3, false);
  // jump under an apple tree
  const r = await g(async () => {
    const gm = window.__game; const tr = gm.garden.appleTrees[0];
    gm.player.pos.set(tr.x + 0.8, 0, tr.z);
    const before = gm.state.inventory.count('apple');
    gm.input.press('Space');
    await new Promise((res) => setTimeout(res, 900));
    return [gm.garden.appleTrees.length, before, gm.state.inventory.count('apple')];
  });
  console.log('apple trees / apples before / after jump', JSON.stringify(r));
  // tomatoes
  console.log('tomato', await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => i.enabled() && /rajčata/.test(i.label())); it.act(); return gm.state.inventory.count('tomato'); }));
  // dresser storage
  await g(() => { const gm = window.__game; gm.state.inventory.add('plank', 3); gm.state.inventory.add('herbs', 2); gm.gear.openStorage(); });
  await page.waitForTimeout(300);
  await g(() => [...document.querySelectorAll('.window button')].find((b) => /materiál/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/g3-storage.png` });
  console.log('storage', await g(() => JSON.stringify(window.__game.gear.storage.slots.filter(Boolean))));
  await g(() => window.__game.hud.closeWindow());
  // drawers toggle
  console.log('drawer', await g(() => { const gm = window.__game; const it = () => gm.interactables.find((i) => /šuplík nočního|Zasunout/.test(i.label()) && Math.abs(i.x - 3.4) < 0.2); const a = it().label(); it().act(); const b = it().label(); it().act(); return [a, b, it().label(), gm.combat.drawerOpen]; }));
  // dropped item on the floor in the house
  await g(() => { const gm = window.__game; gm.player.pos.set(-1, 0, -19); gm.player.yaw = 0; gm.gear.dropItem('meat', 1); });
  await view('g4-floor', -1, -19, 0.3, 0.6, 2.5, false);
  await view('g5-laundry', 5.2, -16.5, -2.2, 0.45, 2.2);
  // random names
  await g(() => { const gm = window.__game; gm.research['breedState'].names = ['A', 'B', 'C']; gm.research['afterBuild'] && 0; });
}
