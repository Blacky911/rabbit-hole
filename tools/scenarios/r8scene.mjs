// Deterministic check that each Max scene ends, frees the player and (for the bone) counts it.
export default async function (page) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) { await g(() => window.__game.dialog.skip()); await page.waitForTimeout(150); }
  for (const k of ['ears', 'butt', 'belly', 'bone']) {
    console.log(k, await g((k) => {
      const gm = window.__game; const m = gm.max; gm.state.inventory.add('bones', 1);
      gm.player.pos.set(m.pos.x + 1.2, 0, m.pos.z + 0.6);
      m['startScene'](k);
      let freeAt = -1, endAt = -1;
      for (let i = 0; i < 300; i++) { m.update(0.05); if (freeAt < 0 && !gm.player.frozen) freeAt = i * 0.05; if (!m['scene']) { endAt = i * 0.05; break; } }
      return JSON.stringify({ freeAt: +freeAt.toFixed(2), endAt: +endAt.toFixed(2), eaten: m.bonesEaten, act: gm.player.act });
    }, k));
  }
}
