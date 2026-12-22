// Inventory: icons, paper doll, drag & drop (equip, move, drop outside), pad-style click move.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => {
    const gm = window.__game; const inv = gm.state.inventory;
    // real extra room (a grown inventory without gear would not survive the next gear change)
    gm.gear.equip.back = 'framepack'; gm.gear.mods.back = ['bigpouch', 'bigpouch', null]; gm.gear.apply();
    for (const [id, n] of Object.entries({ plank: 3, pot: 1, gloves: 1, sack: 1, vest: 1, meat: 2, skin: 1, paw: 2, bones: 1, goulash: 1, bandage: 2, scrap: 3, cloth: 2, rope: 1, kale: 2, turbo: 1, ammo762: 30, tabletop: 1, tableleg: 2, luckypaw: 1, bag: 1 })) inv.add(id, n);
    console.log('inv', JSON.stringify(inv.slots.map((s) => s && s.id)));
    gm.hud.openWindow('inventory');
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/i1-inv.png` });
  const center = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const dragTo = async (from, to) => {
    await page.mouse.move(...from); await page.mouse.down();
    await page.mouse.move(from[0] + 10, from[1] + 10, { steps: 3 });
    await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  };
  const idxOf = (id) => g((id) => window.__game.state.inventory.slots.findIndex((s) => s && s.id === id), id);
  // drag pot onto head slot
  await dragTo(await center(`[data-inv="${await idxOf('pot')}"]`), await center('[data-eq="head"]'));
  // drag vest onto the head slot (wrong) -> stays
  await dragTo(await center(`[data-inv="${await idxOf('vest')}"]`), await center('[data-eq="head"]'));
  // drag vest onto body
  await dragTo(await center(`[data-inv="${await idxOf('vest')}"]`), await center('[data-eq="body"]'));
  // move plank to last slot
  const last = await g(() => window.__game.state.inventory.size - 1);
  await dragTo(await center(`[data-inv="${await idxOf('plank')}"]`), await center(`[data-inv="${last}"]`));
  // drag meat outside the window -> dropped
  await dragTo(await center(`[data-inv="${await idxOf('meat')}"]`), [30, 700]);
  // gamepad-style: select gloves (programmatic click = detail 0) then the Equip button
  await g(() => { const i = window.__game.state.inventory.slots.findIndex((s) => s && s.id === 'gloves'); document.querySelector(`[data-inv="${i}"]`).click(); });
  await page.waitForTimeout(200);
  // (v0.16: clicking a slot no longer equips – the Equip button does)
  await g(() => [...document.querySelectorAll('.acts button')].find((b) => /Obléct|Equip/.test(b.textContent)).click());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/i2-after.png` });
  console.log(JSON.stringify(await g(() => { const gm = window.__game; return { equip: gm.gear.equip, plankAt: gm.state.inventory.slots.findIndex((s) => s && s.id === 'plank'), size: gm.state.inventory.size, meat: gm.state.inventory.count('meat'), armor: gm.combat.armor }; })));
  // un-equip pot by dragging it out of the window -> dropped on the ground
  await dragTo(await center('[data-eq="head"]'), [30, 700]);
  console.log(JSON.stringify(await g(() => ({ head: window.__game.gear.equip.head, pot: window.__game.state.inventory.count('pot') }))));
  await g(() => window.__game.hud.closeWindow());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/i3-dropped.png` });
}
