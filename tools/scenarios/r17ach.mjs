// Round 17 #21: badges belong to a player name (several players on one computer).
export default async function (page) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const ok = (name, cond, extra = '') => console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`);
  const r = await g(() => {
    const a = window.__game.achievements;
    const out = {};
    // legacy shared record is handed to the first player
    localStorage.setItem('rh.achievements', JSON.stringify({ fish: 1 }));
    localStorage.setItem('rh.achievements.extra', JSON.stringify({ fish: ['pike'] }));
    a.setOwner('Anna');
    out.annaLegacy = a.has('fish') && a.extra.fish?.[0] === 'pike' && localStorage.getItem('rh.achievements') === null;
    a.unlock('snack');
    a.setOwner('Bob');
    out.bobEmpty = !a.has('fish') && !a.has('snack');
    a.unlock('roof');
    a.setOwner(' anna ');
    out.annaBack = a.has('fish') && a.has('snack') && !a.has('roof');
    a.setOwner('Bob');
    out.bobKeeps = a.has('roof') && !a.has('snack');
    return out;
  });
  for (const [k, v] of Object.entries(r)) ok(k, v);
}
