// Mutant arena: setup screen, loadout, fight start, clock, victory + best times, retry, death, other mutant, pause menu.
export default async function (page, out) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const all = !!process.env.ARENA_ALL;
  await page.waitForFunction(() => window.__game?.arena?.state === 'setup' && document.querySelector('.window.arena'));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/02-setup.png` });
  const st = await g(() => {
    const a = window.__game.arena;
    return { mode: window.__game.mode, phase: window.__game.state.phase, unlocked: ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'].filter((b) => a.unlocked(b)).length, cards: document.querySelectorAll('.arena .acard').length, locked: document.querySelectorAll('.arena .acard.locked').length, wild: window.__game.wildlife.animals.length };
  });
  ok('arena mode + setup', st.mode === 'arena' && st.cards === 9, JSON.stringify(st));
  ok('unlocks', all ? st.unlocked === 9 : st.unlocked === 1 && st.locked === 8);
  // pick weapons + gear by clicking
  await g(() => { const a = window.__game.arena; a.prefs.weapons = []; a.prefs.gear = {}; a.prefs.heals = 0; window.__game.hud.refresh(); });
  const clickText = async (sel, text) => {
    const els = page.locator(sel, { hasText: text });
    await els.first().click();
    await page.waitForTimeout(80);
  };
  await clickText('.arena .opt', 'Vidle');
  await clickText('.arena .opt', 'SA vz. 58');
  await clickText('.arena .opt', 'Brokovnice');
  await clickText('.arena .opt', 'Sekera');
  await clickText('.arena .opt', 'Kosa'); // 5th → refused
  await clickText('.arena .opt', 'Hrnec');
  await clickText('.arena .opt', 'Vesta');
  await clickText('.arena .opt', 'Těžká');
  await clickText('.arena .opt', '2×');
  if (all) await clickText('.arena .acard', 'Burgundský');
  const pr = await g(() => window.__game.arena.prefs);
  ok('loadout clicks', pr.weapons.length === 4 && !pr.weapons.includes('scythe') && pr.gear.head === 'pot' && pr.gear.body === 'vest' && pr.diff === 'hard' && pr.heals === 2, JSON.stringify(pr));
  await page.screenshot({ path: `${out}/03-setup-picked.png` });
  await clickText('.arena .foot button', 'Do boje');
  await page.waitForFunction(() => window.__game.arena.state === 'intro');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/04-intro.png` });
  await page.waitForFunction(() => window.__game.arena.state === 'fight', null, { timeout: 30000 });
  const f = await g(() => {
    const gm = window.__game;
    const c = gm.combat;
    return { owned: c.owned, mag: c.mag, inv: gm.state.inventory.slots.filter(Boolean).map((s) => `${s.id}×${s.count}`), armor: c.armor, hp: c.hp, enemies: c.enemies.length, breed: gm.finale.boss.breed.id, bossHp: gm.finale.boss.maxHp, broodMax: c.broodMax, active: c.active, phase: gm.state.phase };
  });
  ok('fight started with loadout', f.owned.length === 4 && f.active && f.enemies === 1 && f.inv.some((x) => x.startsWith('ammo762')) && f.inv.includes('goulash×2'), JSON.stringify(f));
  await page.waitForTimeout(1500);
  const t1 = await g(() => window.__game.arena.time);
  ok('clock runs', t1 > 0.3, `t=${t1.toFixed(2)}`);
  // let the mutant hit her for real for a moment, then shoot it
  await g(() => { const gm = window.__game; gm.player.pos.set(gm.finale.boss.pos.x, 0, gm.finale.boss.pos.z + 2.5); });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/05-fight.png` });
  // kill everything (bursts included) until victory
  for (let i = 0; i < 80; i++) {
    const s = await g(() => {
      const gm = window.__game;
      gm.combat.hp = gm.combat.maxHp;
      for (const e of gm.combat.alive) e.takeHit(9999, gm.player.pos.clone(), 0);
      return gm.arena.state;
    });
    if (s === 'over') break;
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => document.querySelector('.window.arena-res'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/06-victory.png` });
  const v = await g(() => ({ best: JSON.parse(localStorage.getItem('rh.arena.best')), ach: JSON.parse(localStorage.getItem('rh.achievements') ?? '{}'), dmg: window.__game.combat.dmgTaken }));
  ok('time recorded', Object.values(v.best).flat().length === 1, JSON.stringify(v.best));
  ok('achievement arena', !!v.ach.arena);
  // again → die
  await clickText('.arena-res button', 'Znovu');
  await page.waitForFunction(() => window.__game.arena.state === 'fight', null, { timeout: 30000 });
  const r = await g(() => ({ hp: window.__game.combat.hp, enemies: window.__game.combat.enemies.length, alive: window.__game.combat.alive.length, dead: window.__game.player.dead, t: window.__game.arena.time }));
  ok('retry resets', r.hp === 100 && r.enemies === 1 && r.alive === 1 && !r.dead && r.t < 1, JSON.stringify(r));
  await page.waitForTimeout(800);
  await g(() => { const c = window.__game.combat; c.iframes = 0; c.dashT = 0; c.hurt(9999, window.__game.player.pos.clone().add({ x: 1, y: 0, z: 0, isVector3: true }), 1); });
  await page.waitForFunction(() => document.querySelector('.window.arena-res'), null, { timeout: 20000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/07-death.png` });
  // other mutant → setup
  await clickText('.arena-res button', 'Jiný mutant');
  await page.waitForFunction(() => window.__game.arena.state === 'setup' && document.querySelector('.window.arena'));
  const s2 = await g(() => ({ enemies: window.__game.combat.enemies.length, dead: window.__game.player.dead, owned: window.__game.combat.owned.length, scene: window.__game.scene.children.length }));
  ok('back to setup clean', s2.enemies === 0 && !s2.dead && s2.owned === 0, JSON.stringify(s2));
  await page.screenshot({ path: `${out}/08-setup-again.png` });
  // evening + rain, start, pause menu
  await clickText('.arena .opt', 'Večer');
  await clickText('.arena .opt', 'Déšť');
  await clickText('.arena .foot button', 'Do boje');
  await page.waitForFunction(() => window.__game.arena.state === 'fight', null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/09-evening-rain.png` });
  await g(() => { window.__game.hud.openWindow('pause'); window.__game.paused = true; });
  await page.waitForTimeout(300);
  const t2 = await g(() => window.__game.arena.time);
  await page.waitForTimeout(1000);
  const t3 = await g(() => window.__game.arena.time);
  ok('clock stops in pause', t3 === t2, `${t2} ${t3}`);
  const pause = await g(() => [...document.querySelectorAll('.window.pause button')].map((b) => b.textContent));
  ok('pause: menu, no save', pause.some((x) => x.includes('Hlavní menu')) && !pause.some((x) => x.includes('Uložit')), pause.join(' | '));
  await page.screenshot({ path: `${out}/10-pause.png` });
  await Promise.all([page.waitForNavigation(), clickText('.window.pause button', 'Hlavní menu')]);
  await page.waitForTimeout(800);
  const menu = await g(() => ({ menu: !!document.querySelector('.menu'), on: document.querySelector('.menu .mode.on')?.dataset.mode, start: document.querySelector('.menu .start:not([style*="none"])')?.textContent }));
  ok('back in main menu, arena remembered', menu.menu && menu.on === 'arena', JSON.stringify(menu));
  await page.screenshot({ path: `${out}/11-menu.png` });
}
