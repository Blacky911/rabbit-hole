// Round 17 #17: the Rabbits app (articles, breeds) and grandpa's Magnum shells in the top of a dwarf spruce.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  await page.waitForTimeout(500);
  await g(() => window.__game.hud.openPhone('rabbits'));
  await page.waitForTimeout(400);
  const arts = await g(() => [...document.querySelectorAll('.ph-art .hd')].map((e) => e.textContent));
  ok('17 rabbits app with articles', arts.length >= 6, JSON.stringify(arts));
  await page.locator('.ph-art .hd', { hasText: 'smrčky' }).click();
  await page.waitForTimeout(300);
  const body = await g(() => document.querySelector('.ph-art.open .bd')?.textContent ?? '');
  ok('17 the hint reads like a normal article', /špičky toho třetího/.test(body), body.slice(0, 80));
  await page.screenshot({ path: `${out}/s01-article.png` });
  await page.locator('.ph-tabs button', { hasText: 'Plemena' }).click();
  await page.waitForTimeout(300);
  ok('17 breeds tab', (await g(() => document.querySelectorAll('.ph-art').length)) === 9);
  await page.screenshot({ path: `${out}/s02-breeds.png` });
  await g(() => window.__game.hud.closeWindow());
  // the spruce grove + the box near the tip
  const sec = await g(() => { const s = window.__game.garden.secretShells; return s && { x: s.x, z: s.z, y: s.obj.getWorldPosition(new s.obj.position.constructor()).y }; });
  ok('17 secret box exists high in a spruce', sec && sec.y > 1.6 && sec.y < 2.6, JSON.stringify(sec));
  await g(([x, z]) => { const gm = window.__game; gm.player.pos.set(x + 4, 0, z + 1.5); gm.rig.yaw = gm.rig.targetYaw = Math.atan2(-4, -1.5) + Math.PI; gm.rig.pitch = 0.12; gm.rig.dist = 2.5; }, [sec.x, sec.z]);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/s03-spruces.png` });
  // walking under it does nothing, a jump takes it
  await g(([x, z]) => window.__game.player.pos.set(x + 0.8, 0, z), [sec.x, sec.z]);
  await page.waitForTimeout(500);
  ok('17 not taken from the ground', (await g(() => window.__game.state.inventory.count('magnum'))) === 0);
  await g(([x, z]) => { const p = window.__game.player; p.pos.set(x + 0.8, 0.8, z); }, [sec.x, sec.z]);
  await page.waitForTimeout(200);
  const got = await g(() => ({ n: window.__game.state.inventory.count('magnum'), f: window.__game.gear.found.magnum, vis: window.__game.garden.secretShells.obj.visible }));
  ok('17 jump → 6 Magnum shells', got.n === 6 && got.f && !got.vis, JSON.stringify(got));
  // Magnum loads first and hits harder
  const sh = await g(() => { const gm = window.__game; const c = gm.combat; gm.state.inventory.add('shells', 4); c.mag.shotgun = 0; c.owned?.add?.('shotgun'); c.current = 'shotgun'; c.shellType = 'magnum'; c.reload(); c.reloadT = 0.0001; return true; });
  await page.waitForTimeout(400);
  const ld = await g(() => { const c = window.__game.combat; return { mag: c.mag.shotgun, mi: c.magnumIn, left: window.__game.state.inventory.count('magnum'), shells: window.__game.state.inventory.count('shells') }; });
  ok('17 Magnum loaded when picked', ld.mi === 6 && ld.left === 0 && ld.mag === 6, JSON.stringify(ld));
}
