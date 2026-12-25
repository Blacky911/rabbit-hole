export default async function (page) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.locator('.farmstart button.primary', { hasText: 'Začít s plemenem' }).click();
  for (let i = 0; i < 30; i++) { await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); }); await page.waitForTimeout(150); }
  const r = await g(async () => {
    const gm = window.__game; const c = gm.combat;
    c.give('bow'); c.equip('bow');
    gm.state.inventory.add('arrow', 10);
    const out = [];
    for (let shot = 0; shot < 4; shot++) {
      c.mag.bow = 0; c.reloadT = 0; c.cd = 0; c.reload();
      for (let i = 0; i < 200 && (c.reloadT > 0 || c.mag.bow === 0); i++) await new Promise((r) => setTimeout(r, 50));
      const samples = [];
      gm.input.mouseDown = true; gm.input.mouseClicked = true;
      const t0 = performance.now();
      while (performance.now() - t0 < 1500) { gm.input.mouseDown = true; samples.push(`${c.drawT.toFixed(2)}/${c.cd.toFixed(2)}/${c.reloadT.toFixed(2)}/${gm.hud.window}/${gm.dialog.open}/${gm.input.enabled}`); await new Promise((r) => setTimeout(r, 150)); }
      gm.input.mouseDown = false;
      await new Promise((r) => setTimeout(r, 600));
      out.push(`shot${shot} mag=${c.mag.bow} ` + samples.join(' '));
    }
    return out;
  });
  console.log(r.join('\n'));
}
