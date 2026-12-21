// Shovel squash: a flattened mutant (also mid special attack) and a flattened animal neither move nor attack
// until they spring back; then they carry on.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  await page.waitForFunction(() => window.__game);
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.skip?.(); window.__game.dialog.advance(); }); await page.waitForTimeout(100); }
  for (const breed of ['nzw', 'hyla', 'bf']) {
    const r = await g((breed) => {
      const gm = window.__game;
      const V = gm.player.pos.constructor;
      const pl = new V(0, 0, 3);
      const e = gm.finale.preview(breed, 0, 0);
      e.state = 'chase';
      // let it start whatever it does (special / bite), then hit it with the shovel
      for (let i = 0; i < 6; i++) e.update(1 / 30, pl, true);
      if (breed === 'bf') e.startSpecial(pl); // hit in the middle of its special attack
      const before = e.state;
      e.squash();
      const p0 = e.pos.clone();
      const states = new Set();
      let maxMove = 0;
      for (let i = 0; i < 75; i++) { // 2.5 s
        e.update(1 / 30, pl, true);
        states.add(e.state);
        maxMove = Math.max(maxMove, e.pos.distanceTo(p0));
      }
      const flatEnd = e.vis.root.scale.y / e.vis.root.scale.x;
      for (let i = 0; i < 90; i++) e.update(1 / 30, pl, true); // +3 s
      const after = e.state;
      const moved = e.pos.distanceTo(p0);
      e.vis.root.removeFromParent();
      return { before, states: [...states], maxMove: +maxMove.toFixed(3), flatEnd: +flatEnd.toFixed(2), after, moved: +moved.toFixed(2) };
    }, breed);
    ok(`${breed}: flat = stunned, no move/attack`, r.states.length === 1 && r.states[0] === 'stunned' && r.maxMove < 0.05, JSON.stringify(r));
    ok(`${breed}: back in action after`, r.after !== 'stunned' && r.moved > 0.3, JSON.stringify(r));
  }
  // animal
  const a = await g(async () => {
    const gm = window.__game;
    const V = gm.player.pos.constructor;
    gm.player.pos.set(-30, 0, 30);
    const an = gm.wildlife.spawn('deer', new V(0, 0, 10));
    an.state = 'idle';
    an.t = -999;
    an.hp = 999;
    gm.wildlife.hit(an, 1, an.pos.clone(), new V(0, 0, -1), 'shovel');
    const p0 = an.pos.clone();
    await new Promise((r) => setTimeout(r, 1000));
    const d1 = an.pos.distanceTo(p0);
    for (let i = 0; i < 100 && an.squash > 0; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 1500));
    return { d1: +d1.toFixed(3), d2: +an.pos.distanceTo(p0).toFixed(2), st: an.state, sq: an.squash };
  });
  ok('animal lies still while flat, then runs', a.d1 < 0.02 && a.d2 > 0.5, JSON.stringify(a));
}
