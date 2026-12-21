// One-off finds survive save → reload → continue (gloves on the bench, rope coil, shelf storage).
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  for (let i = 0; i < 20 && (await g(() => window.__game.dialog.open)); i++) {
    await g(() => window.__game.dialog.skip());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  const r = await g(() => {
    const gm = window.__game;
    const take = (re) => { const it = gm.interactables.find((i) => i.enabled() && re.test(i.label())); it?.act(); return !!it; };
    const a = take(/rukavice/), b = take(/provaz/);
    gm.gear.shelf.add('scrap', 3);
    return [a, b, gm.save()];
  });
  console.log('taken+saved', JSON.stringify(r));
  for (let k = 0; k < 2; k++) {
    await page.reload();
    await page.waitForTimeout(1500);
    await page.locator('.menu .start').first().click();
    await page.waitForTimeout(2500);
    const st = await g(() => {
      const gm = window.__game;
      const en = (re) => gm.interactables.some((i) => i.enabled() && re.test(i.label()));
      return { gloves: en(/rukavice/), rope: en(/provaz/), invGloves: gm.state.inventory.count('gloves'), shelfScrap: gm.gear.shelf.count('scrap') };
    });
    console.log(`${!st.gloves && !st.rope && st.invGloves === 1 && st.shelfScrap === 3 ? 'OK  ' : 'FAIL'} reload ${k + 1}`, JSON.stringify(st));
    await g(() => window.__game.save());
  }
}
