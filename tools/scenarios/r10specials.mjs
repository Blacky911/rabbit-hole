// Round 10: each breed's special attack runs start → end without errors (driven manually), screenshot mid-attack.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  await g(() => { window.__game.tutorial && (window.__game.tutorial.finished = true); window.__game.env.min = 12 * 60; });
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const dist = { hyla: 2.5, nzw: 8, cal: 2.5, bo: 3, mb: 4, cs: 7, bf: 9, vb: 4, ca: 5 };
  for (const b of ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca']) {
    const r = await g(async ([b, d]) => {
      const gm = window.__game;
      const e = gm.finale.preview(b, 0, 0);
      e.state = 'chase';
      if (b === 'ca') e.hp = e.maxHp * 0.5;
      e['spCd'] = 0;
      gm.player.pos.set(0, 0, d);
      gm.camFocus = e.pos.clone().setY(1);
      gm.rig.yaw = gm.rig.targetYaw = 0.6; gm.rig.dist = 9; gm.rig.pitch = 0.35;
      const seen = new Set();
      const before = gm.combat.enemies.length;
      for (let i = 0; i < 200; i++) {
        e.update(1 / 30, gm.player.pos, true);
        seen.add(e.state);
        if (i === 18) window.__mid = true;
        await new Promise((r) => setTimeout(r, 8));
        if (seen.has('special') && e.state !== 'special') break;
      }
      const res = { states: [...seen].join(','), summoned: gm.combat.enemies.length - before, end: e.state };
      e.vis.root.removeFromParent();
      for (const x of gm.combat.enemies.slice(before)) x.vis.root.removeFromParent();
      gm.combat.enemies.length = before;
      gm.camFocus = null;
      return res;
    }, [b, dist[b]]);
    ok(`special ${b}`, r.states.includes('special') && r.end !== 'special' && (b !== 'ca' || r.summoned === 2), JSON.stringify(r));
  }
  // mid-attack shots for a few
  for (const b of ['nzw', 'vb', 'bf', 'cs']) {
    await g(([b, d]) => {
      const gm = window.__game;
      const e = gm.finale.preview(b, 0, 0);
      e.state = 'chase'; e['spCd'] = 0;
      gm.player.pos.set(0, 0, d);
      gm.camFocus = new (gm.player.pos.constructor)(0, 1, d / 2);
      gm.rig.yaw = gm.rig.targetYaw = 1.2; gm.rig.dist = 10; gm.rig.pitch = 0.35;
      window.__sp = e;
      window.__spT = setInterval(() => e.update(1 / 30, gm.player.pos, true), 33);
    }, [b, dist[b]]);
    await page.waitForTimeout(b === 'cs' ? 650 : b === 'bf' ? 1300 : b === 'vb' ? 1500 : 1000);
    await page.screenshot({ path: `${out}/special-${b}.png` });
    await g(() => { clearInterval(window.__spT); window.__sp.vis.root.removeFromParent(); });
    await page.waitForTimeout(800);
  }
  // shovel squash
  await g(() => { const gm = window.__game; const e = gm.finale.preview('nzw', 0, 0); e.state = 'chase'; e.squash(); window.__sq = e; gm.player.pos.set(0, 0, 5); gm.camFocus = e.pos.clone().setY(0.8); gm.rig.yaw = gm.rig.targetYaw = 0.4; gm.rig.dist = 6; window.__spT = setInterval(() => e.update(1 / 30, gm.player.pos, true), 33); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/squash.png` });
  const sq = await g(() => window.__sq.vis.root.scale.y / window.__sq.vis.root.scale.x);
  ok('shovel squash flattens', sq < 0.4, sq.toFixed(2));
  await page.waitForTimeout(3500);
  const sq2 = await g(() => window.__sq.vis.root.scale.y / window.__sq.vis.root.scale.x);
  ok('squash springs back', sq2 > 0.9, sq2.toFixed(2));
}
