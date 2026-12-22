// Round 10: clock + sun, weather looks, vitals HUD, fridge storage, achievements window.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const shot = async (name, wait = 400) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 6); gm.rig.yaw = gm.rig.targetYaw = Math.PI * 0.85; gm.rig.pitch = 0.25; });
  for (const [w, hr] of [['sunny', 6.2], ['sunny', 12], ['sunny', 18.8], ['sunny', 20], ['partly', 10], ['overcast', 11], ['rain', 13], ['storm', 15], ['snow', 9]]) {
    await g(([w, hr]) => { const e = window.__game.env; e.w0 = e.w1 = w; e.min = hr * 60; if (w === 'snow') e.cover = 0.8; else e.cover = 0; }, [w, hr]);
    await shot(`env-${w}-${hr}`, 900);
    if (hr === 20) ok('clock hidden after 20:00', await g(() => document.querySelector('.envw .clock').style.display === 'none'));
  }

  // clock speed: 7 minutes for 14 hours
  const r = await g(async () => { const e = window.__game.env; e.w0 = e.w1 = 'sunny'; e.min = 360; const m0 = e.min; await new Promise((r) => setTimeout(r, 3000)); return e.min - m0; });
  ok('clock runs (headless fps caps dt; 14-min day)', r > 1 && r < 3.75, r.toFixed(2));
  // vitals
  const v0 = await g(async () => { const v = window.__game.vitals; v.food = 50; window.__game.env.w0 = window.__game.env.w1 = 'snow'; window.__game.env.min = 7 * 60; const w0 = v.warm; await new Promise((r) => setTimeout(r, 2500)); return { food: v.food, dw: v.warm - w0, feels: v.feels() }; });
  ok('hunger drops, cold in snow', v0.food < 50 && v0.dw < 0, JSON.stringify(v0));
  await g(() => { const v = window.__game.vitals; v.warm = 10; });
  await shot('vitals-cold', 600);
  // warm clothes
  const ins = await g(() => { const gm = window.__game; for (const id of ['furhat', 'hidecoat', 'furgloves', 'foxscarf']) { gm.state.inventory.add(id, 1); } const inv = gm.state.inventory; for (const id of ['furhat', 'hidecoat', 'furgloves', 'foxscarf']) gm.gear.equipFromSlot(inv.slots.findIndex((s) => s?.id === id)); return gm.vitals.insulation(); });
  ok('warm clothes insulation', ins >= 11, String(ins));
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 4); gm.rig.yaw = gm.rig.targetYaw = Math.PI; gm.rig.pitch = 0.1; gm.rig.dist = 3; });
  await shot('warm-clothes', 800);
  // fridge
  await g(() => { const gm = window.__game; gm.state.inventory.add('apple', 3); gm.state.inventory.add('goulash', 1); gm.player.pos.set(-1.75, 0, -23.4); gm.rig.yaw = gm.rig.targetYaw = Math.PI; });
  await page.waitForTimeout(300);
  const lbl = await g(() => window.__game['nearestInteractable']()?.label());
  ok('fridge prompt', /Lednice/.test(lbl ?? ''), lbl);
  await g(() => window.__game['nearestInteractable']().act());
  await shot('fridge', 500);
  await page.click('.window button:has-text("Uložit všechno jídlo")');
  await page.click('.window button:has-text("svačinu")');
  const fr = await g(() => ({ fridge: window.__game.gear.fridge.slots.filter(Boolean).map((s) => s.id + s.count), food: window.__game.vitals.food, left: window.__game.vitals.fridgeLeft }));
  ok('fridge stores food + snack', fr.fridge.length >= 2 && fr.left === 1, JSON.stringify(fr));
  await shot('fridge-after', 300);
  await page.keyboard.press('Escape');
  // achievements
  await g(() => { window.__game.hud.closeWindow(); window.__game.hud.openWindow('pause'); window.__game.paused = true; });
  await page.waitForTimeout(300);
  ok('pause has achievements button', await g(() => /Úspěchy/.test(document.querySelector('.window')?.innerText ?? '') || (window.__game.hud.openWindow('pause'), /Úspěchy/.test(document.querySelector('.window')?.innerText ?? ''))));
  await g(() => window.__game.achievements.open());
  await shot('achievements', 400);
}
