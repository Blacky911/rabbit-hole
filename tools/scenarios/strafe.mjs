// Phase-1 checks: strafe/back-pedal gait, sprint rules, W+A arc steering, phone size, carrots in beds.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  // phone: measure height on two lines of different length
  const ph1 = await g(() => document.querySelector('.dialog.phone')?.getBoundingClientRect().height ?? -1);
  await page.waitForTimeout(3000);
  const ph2 = await g(() => document.querySelector('.dialog.phone')?.getBoundingClientRect().height ?? -1);
  await page.screenshot({ path: `${out}/02-phone.png` });
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { const gm = window.__game; gm.rig.yaw = 0; gm.rig.pitch = 0.25; gm.player.pos.set(0, 0, 30); });
  const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); };
  const rel = async (keys) => { for (const k of keys) await page.keyboard.up(k); await page.waitForTimeout(400); };
  const st = () => g(() => { const gm = window.__game; const p = gm.player; return { dlg: gm.dialog.open, win: gm.hud.window, paused: gm.paused, fr: p.frozen, lock: !!document.pointerLockElement, yaw: +p.yaw.toFixed(2), v: +p.vel.length().toFixed(2), camYaw: +window.__game.rig.yaw.toFixed(2) }; });
  await hold(['KeyD'], 700); console.log('strafe D', JSON.stringify(await st()));
  await page.screenshot({ path: `${out}/03-strafe.png` }); await rel(['KeyD']);
  await hold(['ShiftLeft', 'KeyD'], 700); console.log('shift+D (no sprint expected, ~3.6)', JSON.stringify(await st())); await rel(['ShiftLeft', 'KeyD']);
  await hold(['ShiftLeft', 'KeyW', 'KeyA'], 900); console.log('shift+W+A (sprint, yaw turning)', JSON.stringify(await st())); await rel(['ShiftLeft', 'KeyW', 'KeyA']);
  await hold(['KeyS'], 700); console.log('back S (~2.5)', JSON.stringify(await st()));
  await page.screenshot({ path: `${out}/04-back.png` }); await rel(['KeyS']);
  // carrots
  await g(() => { const gm = window.__game; gm.research.carrots.forEach((c) => (c.obj.visible = true)); gm.player.pos.set(-6, 0, 14); gm.rig.yaw = Math.PI; gm.rig.pitch = 0.7; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/05-carrots.png` });
  console.log('phone h', ph1, ph2);
}
