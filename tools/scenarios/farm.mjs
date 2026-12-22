// Free play (farm): start breed, starter animals, feeding, nights, birth, mating, weaning, keep for breeding,
// selling, buying, processing, shop/book tabs, map markers, save → reload → continue.  Run with MODE=free.
export default async function (page, out) {
  // the processing mini-game is covered by r17d – here processing resolves instantly (quick)
  await page.evaluate(() => { window.__skipProc = true; });
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const skipDialogs = async () => {
    for (let i = 0; i < 40; i++) {
      const s = await g(() => ({ d: window.__game.dialog.open, b: window.__game.farm.busy }));
      if (!s.d && !s.b) return;
      if (s.d) await g(() => { window.__game.dialog.advance(); window.__game.dialog.advance(); });
      await page.waitForTimeout(250);
    }
  };
  const lookHutch = (box, dist, pitch) => g(({ box, dist, pitch }) => {
    const gm = window.__game;
    const a = gm.research.hutch.boxAnchors[box];
    const it = gm.interactables.find((i) => /^Box 2:/.test(i.label()));
    const c = gm.research.hutch.boxAnchors[1];
    const dx = it.x - c.x, dz = it.z - c.z, d = Math.hypot(dx, dz);
    gm.player.pos.set(a.x + (dx / d) * dist, 0, a.z + (dz / d) * dist);
    gm.rig.yaw = Math.atan2(dx / d, dz / d);
    gm.rig.pitch = pitch;
  }, { box, dist, pitch });
  await page.waitForFunction(() => window.__game?.farm && document.querySelector('.window.farmstart'));
  await page.waitForTimeout(500);
  const st0 = await g(() => ({ mode: window.__game.mode, phase: window.__game.state.phase, cards: document.querySelectorAll('.farmstart .fbox').length, hammer: window.__game.interactables.some((i) => i.enabled() && /kladivo/i.test(i.label())) }));
  ok('free mode + start window', st0.mode === 'free' && st0.phase === 'choose' && st0.cards === 9, JSON.stringify(st0));
  await page.locator('.farmstart .fbox', { hasText: 'Český albín' }).click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/02-start.png` });
  await page.locator('.farmstart .foot button.primary').click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/03-intro.png` });
  await skipDialogs();
  const s1 = await g(() => {
    const gm = window.__game;
    const f = gm.farm;
    return { started: f.started, phase: gm.state.phase, boxes: f.boxes.map((b) => b && `${b.breed}:${b.sex}:${b.count}:${b.age}:${b.preg}`), money: f.money, hutch: gm.research.hutch.built, table: gm.finale.tableBuilt, vis: f.vis.map((v) => v.list.length), food: gm.vitals.food, obj: document.querySelector('.objective')?.textContent ?? '' };
  });
  ok('starter animals', s1.started && s1.phase === 'raise' && s1.boxes[0]?.startsWith('ca:f:1') && s1.boxes[1]?.startsWith('ca:m:1') && s1.boxes[2]?.startsWith('ca:mix:5') && s1.hutch && s1.table, JSON.stringify(s1));
  ok('rabbit visuals', s1.vis[0] === 1 && s1.vis[1] === 1 && s1.vis[2] === 3, JSON.stringify(s1.vis));
  // look at the hutch
  await lookHutch(1, 2.2, 0.2);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/04-hutch.png` });

  // feeding through the window
  const stock = () => g(() => {
    const inv = window.__game.state.inventory;
    inv.add('pellets', 40);
    inv.add('hay', 20);
    inv.add('carrot', 10);
    inv.add('water', 3);
    inv.add('straw', 6);
  });
  await stock();
  // via the interactable at column 1
  await g(() => {
    const gm = window.__game;
    gm.interactables.find((i) => i.enabled() && /^Box 1:/.test(i.label())).act();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/05-boxes.png` });
  for (const i of [0, 1, 2]) {
    await page.locator('.farm .fbox').filter({ hasText: `Box ${i + 1}` }).first().click();
    await page.waitForTimeout(80);
    await page.locator('.farm button', { hasText: 'Nakrmit do potřeby' }).click();
    await page.waitForTimeout(80);
    await page.locator('.farm button', { hasText: 'Napojit' }).first().click();
    await page.waitForTimeout(80);
  }
  const s2 = await g(() => {
    const f = window.__game.farm;
    return f.boxes.slice(0, 3).map((b) => ({ v: f.fedValue(b), n: f.need(b), w: b.watered, fib: b.fed.hay + b.fed.carrot }));
  });
  ok('fed + watered by clicks', s2.every((x) => x.v >= x.n * 0.95 && x.w && x.fib > 0), JSON.stringify(s2));
  await page.screenshot({ path: `${out}/06-fed.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // one night: the starter doe gives birth (albino: the biggest litters)
  const night = async (feed = true) => {
    if (feed) {
      await stock();
      await g(() => {
        const f = window.__game.farm;
        const inv = window.__game.state.inventory;
        for (const b of f.boxes) if (b) {
          inv.add('pellets', 40);
          inv.add('pellets', 40);
          inv.add('hay', 20);
          inv.add('water', 1);
          f.autoFeed(b);
          f.water(b);
        }
      });
    }
    await g(() => { void window.__game.farm.sleep(); });
    await page.waitForTimeout(500);
    await skipDialogs();
  };
  const w0 = await g(() => window.__game.farm.boxes[2].weight);
  await night(false);
  const s3 = await g(() => {
    const f = window.__game.farm;
    return { day: f.day, litter: f.boxes[0].litter, young: f.boxes[2].weight, age: f.boxes[2].age, born: f.stats.born, ach: window.__game.achievements.has('farmlitter'), vis: f.vis[0].list.length, hour: window.__game.env.hour };
  });
  ok('night 1: birth', s3.day === 2 && s3.litter && s3.litter.count >= 6 && s3.ach && s3.vis > 1 && s3.age === 63 && s3.young > w0, JSON.stringify({ ...s3, w0 }));
  await lookHutch(0, 1.8, 0.35);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/07-litter.png` });

  // buy a Belgian giant doe and mate her with the albino buck
  const s4 = await g(() => {
    const f = window.__game.farm;
    const m0 = f.money;
    f.buy('bo', 'f');
    const i = f.boxes.findIndex((b) => b && b.breed === 'bo');
    const doe = f.boxes[i];
    f.rand = () => 0.1; // conceives
    f.mate(doe, f.boxes[1]);
    return { i, paid: m0 - f.money, preg: doe.preg, sire: doe.sire };
  });
  ok('buy + mate', s4.i === 3 && s4.paid === 900 && s4.preg === 0 && s4.sire === 'ca', JSON.stringify(s4));
  await night();
  await night();
  const s5 = await g(() => {
    const f = window.__game.farm;
    return { day: f.day, litter: f.boxes[0].litter, bo: f.boxes[3] && { preg: f.boxes[3].preg, litter: f.boxes[3].litter }, young: f.boxes[2] && { age: f.boxes[2].age, w: Math.round(f.boxes[2].weight) } };
  });
  ok('nights 2-3: weanable litter, giant pregnant', s5.day === 4 && s5.litter.age >= 30 && s5.bo.preg === 28 && s5.young.age === 91, JSON.stringify(s5));
  // wean through the window
  await g(() => window.__game.farm.openPanel('boxes'));
  await page.locator('.farm .fbox').filter({ hasText: 'Box 1' }).first().click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${out}/08-wean.png` });
  await page.locator('.farm button', { hasText: 'Odstavit mláďata' }).click();
  await page.waitForTimeout(150);
  const s6 = await g(() => {
    const f = window.__game.farm;
    const grp = f.boxes.find((b) => b && b.sex === 'mix' && b.age < 60);
    return { doe: f.boxes[0].litter, grp: grp && { n: grp.count, age: grp.age }, sel: f.sel };
  });
  ok('weaned into a free box', !s6.doe && s6.grp && s6.grp.n >= 6, JSON.stringify(s6));
  // keep a doe from the fattened group
  await page.locator('.farm .fbox').filter({ hasText: 'Box 3' }).first().click();
  await page.waitForTimeout(80);
  await page.locator('.farm button', { hasText: 'Nechat samici na chov' }).click();
  await page.waitForTimeout(80);
  const s7 = await g(() => window.__game.farm.boxes.map((b) => b && `${b.sex}:${b.count}`));
  ok('kept a doe', s7.filter((x) => x === 'f:1').length === 3 && s7[2] === 'mix:4', JSON.stringify(s7));
  // sell 2 + all of the young group
  const m1 = await g(() => window.__game.farm.money);
  await page.locator('.farm .fbox').filter({ hasText: 'Box 3' }).first().click();
  await page.waitForTimeout(80);
  await page.locator('.farm button', { hasText: /^💰 Prodat 1/ }).click();
  await page.waitForTimeout(80);
  const s8 = await g(() => ({ money: window.__game.farm.money, left: window.__game.farm.boxes[2].count, sold: window.__game.farm.stats.sold }));
  ok('sold one', s8.money > m1 + 100 && s8.left === 3 && s8.sold === 1, JSON.stringify({ m1, ...s8 }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // process one at the slaughter table
  await g(() => window.__game.interactables.find((i) => i.enabled() && /Porážkový stůl – zpracovat/.test(i.label())).act());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/09-table.png` });
  // make room in the backpack (the test stuffed it with feed)
  await g(() => { const inv = window.__game.state.inventory; for (const id of ['pellets', 'hay', 'carrot', 'straw', 'muck']) inv.remove(id, inv.count(id)); });
  const meat0 = await g(() => window.__game.state.inventory.count('meat'));
  await page.locator('.window button', { hasText: 'Box 3' }).click();
  await page.waitForFunction(() => document.querySelector('.window h2')?.textContent?.includes('Jatečný rozbor'), null, { timeout: 20000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/10-analysis.png` });
  const s9 = await g(() => ({ rec: window.__game.farm.records[0], meat: window.__game.state.inventory.count('meat'), left: window.__game.farm.boxes[2]?.count }));
  ok('processed', s9.rec && s9.rec.dp > 50 && s9.rec.dp < 62 && s9.meat > meat0 && s9.left === 2, JSON.stringify(s9));
  await page.locator('.window button', { hasText: 'Pokračovat' }).click();
  // shop + book
  await g(() => window.__game.farm.openPanel('shop'));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/11-shop.png` });
  const m2 = await g(() => window.__game.farm.money);
  await page.locator('.farm .shoprow button', { hasText: 'Maso' }).first().click();
  const m3 = await g(() => window.__game.farm.money);
  ok('sold meat', m3 === m2 + 90, `${m2} → ${m3}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/12-book.png` });
  const bk = await g(() => ({ tab: window.__game.farm.tab, rows: document.querySelectorAll('.farm table.rec tr').length }));
  ok('farm book on J', bk.tab === 'book' && bk.rows >= 2, JSON.stringify(bk));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // the giant (crossed with the albino buck) gives birth on the next night
  await night();
  const s10 = await g(() => ({ bo: window.__game.farm.boxes[3].litter, sire: window.__game.farm.boxes[3].sire }));
  ok('giant x albino litter', !!s10.bo && s10.sire === 'ca', JSON.stringify(s10));
  // objective + markers
  const s11 = await g(() => ({ obj: document.querySelector('.objective')?.innerText ?? '', mk: window.__game.markers().map((m) => m.k) }));
  ok('objective + markers', /farma/i.test(s11.obj) && s11.mk.length > 0, JSON.stringify(s11));
  await page.screenshot({ path: `${out}/13-hud.png` });
  // save → reload → continue
  const before = await g(() => { window.__game.save(); const f = window.__game.farm; return JSON.stringify({ b: f.boxes.map((b) => b && [b.name, b.count, b.age, b.litter?.count ?? 0]), m: f.money, d: f.day, r: f.records.length }); });
  await page.reload();
  await page.waitForTimeout(1500);
  await page.locator('.menu .start').first().click();
  await page.waitForFunction(() => window.__game?.farm?.started);
  await page.waitForTimeout(1500);
  const after = await g(() => { const f = window.__game.farm; return JSON.stringify({ b: f.boxes.map((b) => b && [b.name, b.count, b.age, b.litter?.count ?? 0]), m: f.money, d: f.day, r: f.records.length }); });
  const s12 = await g(() => ({ mode: window.__game.mode, phase: window.__game.state.phase, vis: window.__game.farm.vis.map((v) => v.list.length), table: window.__game.finale.tableBuilt, hutch: window.__game.research.hutch.built }));
  ok('reload keeps the farm', before === after && s12.mode === 'free' && s12.phase === 'raise' && s12.table && s12.hutch, `${after} ${JSON.stringify(s12)}`);
  await page.screenshot({ path: `${out}/14-reloaded.png` });
}
