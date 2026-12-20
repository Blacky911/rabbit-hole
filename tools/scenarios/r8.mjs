// Round 8 checks: bow + arrows, Max menu (ear / rump / belly scratching, bone, fetch), texts.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); });
  const cam = async (yaw, pitch, dist) => g(([yaw, pitch, dist]) => { const gm = window.__game; gm.rig.yaw = gm.rig.targetYaw = yaw; gm.rig.pitch = pitch; gm.rig.dist = dist; gm.rig.lockZoom = false; }, [yaw, pitch, dist]);
  const shot = async (name, wait = 0) => { if (wait) await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); };

  // ---- bow in the shed
  const spot = await g(() => { const gm = window.__game; const it = gm.interactables.find((i) => /Luk/.test(i.label())); gm.player.pos.set(it.x - 1.6, 0, it.z + 0.2); gm.player.root.visible = false; return [it.x, it.z]; });
  console.log('bow spot', JSON.stringify(spot));
  await cam(-Math.PI / 2, 0.35, 2.2);
  await shot('b1-bow-shed', 1300);
  await g(() => { const gm = window.__game; gm.player.root.visible = true; const it = gm.interactables.find((i) => i.enabled() && /Luk/.test(i.label())); it.act(); const q = gm.interactables.find((i) => i.enabled() && /šípy/.test(i.label())); q && q.act(); });
  console.log('bow', await g(() => { const gm = window.__game; return JSON.stringify({ cur: gm.combat.current, mag: gm.combat.mag.bow, arrows: gm.state.inventory.count('arrow') }); }));
  await g(() => { const gm = window.__game; gm.player.pos.set(0, 0, 30); });
  await cam(Math.PI * 0.75, 0.2, 2.6);
  await shot('b2-hold-bow', 1200);
  // shoot: arrow flies, mag empties, reload takes an arrow from the inventory
  await g(() => { const gm = window.__game; gm.combat['attack'](); });
  await shot('b3-arrow-flying', 120);
  await page.waitForTimeout(1200);
  console.log('after shot', await g(() => { const gm = window.__game; return JSON.stringify({ mag: gm.combat.mag.bow, arrows: gm.state.inventory.count('arrow'), effects: gm.combat['effects'].filter((e) => e.kind === 'arrow').length }); }));
  // arrows recipe
  console.log('arrows recipe', await g(() => { const gm = window.__game; const inv = gm.state.inventory; inv.add('plank', 1); inv.add('scrap', 1); const before = inv.count('arrow'); gm.gear.openCraft('bench'); const row = [...document.querySelectorAll('.window b')].find((b) => /Šípy/.test(b.textContent)); const btn = row?.closest('div')?.parentElement?.querySelector('button'); btn?.click(); gm.hud.closeWindow(); return [before, inv.count('arrow')]; }));
  await g(() => window.__game.combat.equip(null));

  // ---- Max
  const toMax = async () => g(() => { const gm = window.__game; const m = gm.max.pos; gm.player.pos.set(m.x + 1.2, 0, m.z + 0.6); });
  await toMax();
  await page.waitForTimeout(500);
  await g(() => { const gm = window.__game; gm.state.inventory.add('bones', 2); gm.interactables.find((i) => i.enabled() && /^Max/.test(i.label())).act(); });
  await shot('m0-menu', 400);
  await g(() => window.__game.hud.closeWindow());
  for (const [kind, yawOff] of [['ears', 1.3], ['butt', 0.6], ['belly', 1.0]]) {
    await toMax();
    await page.waitForTimeout(300);
    await g((k) => window.__game.max['startScene'](k), kind);
    const yaw = await g(() => window.__game.player.yaw);
    await cam(yaw + Math.PI + yawOff, 0.25, 2.4);
    await shot(`m1-${kind}`, 1500);
    console.log(kind, await g(() => { const gm = window.__game; return JSON.stringify({ frozen: gm.player.frozen, act: gm.player.act, scene: gm.max['scene']?.kind }); }));
    await page.waitForTimeout(3600);
    console.log(kind, 'after', await g(() => { const gm = window.__game; return JSON.stringify({ frozen: gm.player.frozen, act: gm.player.act, scene: gm.max['scene']?.kind ?? null }); }));
  }
  // bone
  await toMax();
  await page.waitForTimeout(300);
  await g(() => window.__game.max['startScene']('bone'));
  const yaw = await g(() => window.__game.player.yaw);
  await cam(yaw + Math.PI + 1.2, 0.3, 2.6);
  await shot('m2-bone-give', 700);
  await shot('m3-bone-chew', 1600);
  console.log('bone', await g(() => { const gm = window.__game; return JSON.stringify({ frozen: gm.player.frozen, bones: gm.state.inventory.count('bones') }); }));
  await page.waitForTimeout(6500);
  console.log('bone after', await g(() => { const gm = window.__game; return JSON.stringify({ eaten: gm.max.bonesEaten, scene: gm.max['scene']?.kind ?? null }); }));
  // fetch
  await toMax();
  await page.waitForTimeout(300);
  await cam(0.3, 0.35, 6);
  await g(() => window.__game.max['throwToy']('ball'));
  await shot('m4-throw', 380);
  await shot('m5-fly', 500);
  const track = [];
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(500);
    track.push(await g(() => { const gm = window.__game; const f = gm.max['fetch']; return f ? f.state : 'done'; }));
    if (i === 3) await shot('m6-chase');
    if (track[track.length - 1] === 'done') break;
  }
  console.log('fetch states', track.join(','));
  await shot('m7-returned', 300);
  // stick too
  await g(() => window.__game.max['throwToy']('stick'));
  const track2 = [];
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(500);
    track2.push(await g(() => { const gm = window.__game; const f = gm.max['fetch']; return f ? f.state : 'done'; }));
    if (track2[track2.length - 1] === 'carry' && !track2.slice(0, -1).includes('carry')) await shot('m8-stick-carry');
    if (track2[track2.length - 1] === 'done') break;
  }
  console.log('stick states', track2.join(','));
  // not available in combat
  console.log('menu in combat', await g(() => { const gm = window.__game; gm.combat.active = true; const it = gm.interactables.find((i) => /^Max/.test(i.label())); const r = it.enabled(); gm.combat.active = false; return r; }));
}
