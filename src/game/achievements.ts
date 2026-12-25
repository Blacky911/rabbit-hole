// Achievements: small badges for things worth doing. Kept across games (localStorage), listed in the pause menu,
// announced with a toast + jingle when earned.
import { events } from '../core/events';
import { L } from '../core/L';
import { h } from '../ui/dom';
import type { Game } from './game';

export interface AchDef {
  id: string;
  icon: string;
  cs: string;
  en: string;
  descCs: string;
  descEn: string;
  /** a badge of a dropped mode (Arena, Survival – round 20): listed only once earned */
  legacy?: boolean;
}

export const ACHIEVEMENTS: AchDef[] = [
  { id: 'hutch', icon: '🔨', cs: 'Tesařka', en: 'Carpenter', descCs: 'Postav králíkárnu.', descEn: 'Build the hutch.' },
  { id: 'table', icon: '🪚', cs: 'Stůl stojí', en: 'The table stands', descCs: 'Sestav porážkový stůl.', descEn: 'Assemble the slaughter table.' },
  { id: 'snack', icon: '🥪', cs: 'Svačinka', en: 'Snack time', descCs: 'Dej si něco z lednice.', descEn: 'Grab a bite from the fridge.' },
  { id: 'full', icon: '😋', cs: 'Plné bříško', en: 'Full belly', descCs: 'Najez se do sytosti 100 %.', descEn: 'Eat until 100% satiety.' },
  { id: 'chef', icon: '👩‍🍳', cs: 'Šéfkuchařka', en: 'Head chef', descCs: 'Uvař 5 různých jídel.', descEn: 'Cook 5 different dishes.' },
  { id: 'fish', icon: '🎣', cs: 'První úlovek', en: 'First catch', descCs: 'Chyť rybu.', descEn: 'Catch a fish.' },
  { id: 'catfish', icon: '🐟', cs: 'Lovkyně sumců', en: 'Catfish hunter', descCs: 'Chyť sumce.', descEn: 'Catch a catfish.' },
  { id: 'allfish', icon: '👑', cs: 'Rybářská královna', en: 'Fishing queen', descCs: 'Chyť všech 6 druhů ryb.', descEn: 'Catch all 6 fish species.' },
  { id: 'hunter', icon: '🏹', cs: 'Lovkyně', en: 'Huntress', descCs: 'Ulov první zvíře na zahradě.', descEn: 'Hunt your first garden animal.' },
  { id: 'boar', icon: '🐗', cs: 'Na divočáka', en: 'Boar hunt', descCs: 'Ulov divočáka.', descEn: 'Hunt a wild boar.' },
  { id: 'stag', icon: '🫎', cs: 'Král lesa', en: 'King of the forest', descCs: 'Ulov vzácného jelena.', descEn: 'Hunt the rare red stag.' },
  { id: 'allgame8', icon: '🎖️', cs: 'Mistryně lovu', en: 'Master huntress', descCs: 'Ulov všech 8 druhů zvěře.', descEn: 'Hunt all 8 kinds of game.' },
  { id: 'allgame', icon: '🦌', cs: 'Velká čtyřka', en: 'The big four', descCs: 'Ulov zajíce, lišku, bažanta i srnu.', descEn: 'Hunt a hare, a fox, a pheasant and a deer.' },
  { id: 'warm', icon: '🧣', cs: 'Zachumlaná', en: 'All bundled up', descCs: 'Obleč se tak, aby teplo z oblečení bylo aspoň 8.', descEn: 'Wear clothes with total warmth of at least 8.' },
  { id: 'storm', icon: '⛈️', cs: 'Bouřlivačka', en: 'Storm chaser', descCs: 'Vydrž venku v bouřce celou minutu.', descEn: 'Stay outside in a thunderstorm for a minute.' },
  { id: 'snow', icon: '❄️', cs: 'Sněhová vločka', en: 'Snowflake', descCs: 'Buď venku, když sněží.', descEn: 'Be outside while it snows.' },
  { id: 'roof', icon: '🏠', cs: 'Na střeše světa', en: 'Top of the world', descCs: 'Posaď se na hřeben střechy.', descEn: 'Sit on the roof ridge.' },
  { id: 'fall', icon: '🤕', cs: 'Au!', en: 'Ouch!', descCs: 'Seskoč ze střechy.', descEn: 'Jump off the roof.' },
  { id: 'apple', icon: '🍎', cs: 'Newtonova', en: 'Newtonian', descCs: 'Utrhni ve výskoku jablko z vrcholku stromu.', descEn: 'Jump for an apple from the top of a tree.' },
  { id: 'max', icon: '🐕', cs: 'Nejlepší kamarádka', en: 'Best friend', descCs: 'Hoď Maxovi míček nebo klacek a nech si ho přinést.', descEn: 'Play fetch with Max.' },
  { id: 'squash', icon: '🥞', cs: 'Placka', en: 'Pancake', descCs: 'Zplacatit mutanta lopatou.', descEn: 'Flatten a mutant with the shovel.' },
  { id: 'victory', icon: '🏆', cs: 'Krotitelka mutantů', en: 'Mutant tamer', descCs: 'Poraz zmutovaného králíka i s potomstvem.', descEn: 'Defeat the mutant rabbit and its brood.' },
  { id: 'nohit', icon: '✨', cs: 'Nedotknutelná', en: 'Untouchable', descCs: 'Poraz mutanta bez jediného zranění.', descEn: 'Defeat the mutant without taking a hit.' },
  { id: 'breeds3', icon: '🧬', cs: 'Genetička', en: 'Geneticist', descCs: 'Poraz mutanty tří různých plemen.', descEn: 'Defeat mutants of three different breeds.' },
  { id: 'arena', icon: '⚔️', cs: 'Gladiátorka', en: 'Gladiator', descCs: 'Vyhraj souboj v Aréně mutantů.', descEn: 'Win a fight in the Mutant arena.', legacy: true },
  { id: 'arenafast', icon: '⏱️', cs: 'Bleskovka', en: 'Lightning fast', descCs: 'V aréně (normální nebo těžká) poraz mutanta do 1:30.', descEn: 'In the arena (normal or hard) kill a mutant within 1:30.', legacy: true },
  { id: 'arena9', icon: '👑', cs: 'Šampionka arény', en: 'Arena champion', descCs: 'Poraz v aréně všech 9 plemen mutantů.', descEn: 'Beat all 9 mutant breeds in the arena.', legacy: true },
  { id: 'farmlitter', icon: '🐣', cs: 'Porodní bába', en: 'Midwife', descCs: 'Ve Volném hraní se dočkej prvního vrhu.', descEn: 'Get your first litter in Free play.' },
  { id: 'farmherd', icon: '🐇', cs: 'Králičí farma', en: 'Rabbit ranch', descCs: 'Měj na farmě najednou 30 králíků (i s mláďaty).', descEn: 'Keep 30 rabbits on the farm at once (kits included).' },
  { id: 'farmmoney', icon: '💰', cs: 'Podnikatelka', en: 'Entrepreneur', descCs: 'Vydělej na farmě 10 000 Kč.', descEn: 'Earn 10,000 CZK on the farm.' },
  { id: 'farmbreeds', icon: '🌈', cs: 'Sbírka plemen', en: 'Breed collector', descCs: 'Chovej na farmě všech 9 plemen (postupně).', descEn: 'Keep all 9 breeds on the farm (over time).' },
  { id: 'surv1', icon: '🌙', cs: 'Až do rána', en: 'Till morning', descCs: 'V Přežití přežij první noc.', descEn: 'Survive the first night in Survival.', legacy: true },
  { id: 'surv5', icon: '🕯️', cs: 'Pět nocí', en: 'Five nights', descCs: 'V Přežití přežij 5 nocí.', descEn: 'Survive 5 nights in Survival.', legacy: true },
  { id: 'surv10', icon: '🌕', cs: 'Noční hlídka', en: 'Night watch', descCs: 'V Přežití přežij 10 nocí.', descEn: 'Survive 10 nights in Survival.', legacy: true },
  { id: 'survkill', icon: '🪓', cs: 'Lovkyně mutantů', en: 'Mutant slayer', descCs: 'V Přežití zabij mutanta i s potomstvem dřív, než se rozední.', descEn: 'In Survival, kill a mutant and its brood before dawn.', legacy: true },
  { id: 'survsafe', icon: '🛡️', cs: 'Ochránkyně', en: 'Guardian', descCs: 'V Přežití vydrž 3 noci za sebou bez ztráty králíka.', descEn: 'In Survival, get through 3 nights in a row without losing a rabbit.', legacy: true },
  { id: 'raidkill', icon: '🪓', cs: 'Lovkyně mutantů', en: 'Mutant slayer', descCs: 'Ve Volném hraní zabij mutanta při nočním nájezdu.', descEn: 'In Free play, kill a mutant during a night raid.' },
  { id: 'raidsafe', icon: '🛡️', cs: 'Ochránkyně', en: 'Guardian', descCs: 'Ve Volném hraní ubraň při nočním nájezdu všechny králíky.', descEn: 'In Free play, get all the rabbits through a night raid.' },
  { id: 'grade1', icon: '🎓', cs: 'Výborně!', en: 'Excellent!', descCs: 'Obhaj práci za 1.', descEn: 'Defend the thesis with an A.' },
];

// Badges belong to a player name: several people may play on one computer. The old shared record (before
// v0.17) is handed over once, to the first player who starts after the update.
const LEGACY = 'rh.achievements';
const LEGACY_EXTRA = 'rh.achievements.extra';
const norm = (name: string) => name.trim().toLowerCase() || '?';

export class Achievements {
  got: Record<string, number> = {};
  /** extra progress kept across games (fish species, game animals, dishes, beaten breeds) */
  extra: Record<string, string[]> = {};
  private stormT = 0;
  private key = '';
  private keyExtra = '';

  constructor(private g: Game) {
    this.setOwner(g.state.playerName);
    g.hud.onAchievements = () => this.open();
    g.hud.achRender = (el) => this.render(el);
  }

  /** switch to the badges of player `name` (called again when a save with another name is loaded) */
  setOwner(name: string): void {
    this.key = `${LEGACY}@${norm(name)}`;
    this.keyExtra = `${LEGACY_EXTRA}@${norm(name)}`;
    this.got = {};
    this.extra = {};
    try {
      if (localStorage.getItem(this.key) === null && localStorage.getItem(LEGACY) !== null) {
        localStorage.setItem(this.key, localStorage.getItem(LEGACY)!);
        localStorage.setItem(this.keyExtra, localStorage.getItem(LEGACY_EXTRA) ?? '{}');
        localStorage.removeItem(LEGACY);
        localStorage.removeItem(LEGACY_EXTRA);
      }
      this.got = JSON.parse(localStorage.getItem(this.key) ?? '{}');
      this.extra = JSON.parse(localStorage.getItem(this.keyExtra) ?? '{}');
    } catch {
      /* ignore */
    }
  }

  has(id: string): boolean {
    return !!this.got[id];
  }

  unlock(id: string): void {
    if (this.got[id]) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    this.got[id] = Date.now();
    try {
      localStorage.setItem(this.key, JSON.stringify(this.got));
    } catch {
      /* ignore */
    }
    this.g.sfx('achievement');
    events.emit('toast', { text: `${a.icon} ${L('Úspěch', 'Achievement')}: ${L(a.cs, a.en)} – ${L(a.descCs, a.descEn)}`, kind: 'good' });
  }

  /** add `val` to a progress set; returns its size */
  note(set: string, val: string): number {
    const arr = (this.extra[set] ??= []);
    if (!arr.includes(val)) {
      arr.push(val);
      try {
        localStorage.setItem(this.keyExtra, JSON.stringify(this.extra));
      } catch {
        /* ignore */
      }
    }
    return arr.length;
  }

  caughtFish(id: string): void {
    this.unlock('fish');
    if (id === 'catfish') this.unlock('catfish');
    if (this.note('fish', id) >= 6) this.unlock('allfish');
  }

  hunted(kind: string): void {
    this.unlock('hunter');
    const n = this.note('game', kind);
    const seen = this.extra.game ?? [];
    if (['hare', 'fox', 'pheasant', 'deer'].every((k) => seen.includes(k))) this.unlock('allgame');
    if (n >= 8) this.unlock('allgame8');
    if (kind === 'boar') this.unlock('boar');
    if (kind === 'stag') this.unlock('stag');
  }

  cooked(id: string): void {
    if (this.note('dishes', id) >= 5) this.unlock('chef');
  }

  beatBreed(breed: string, noHit: boolean): void {
    this.unlock('victory');
    if (noHit) this.unlock('nohit');
    if (this.note('breeds', breed) >= 3) this.unlock('breeds3');
  }

  /** periodic checks (weather, satiety, clothes) */
  update(dt: number): void {
    const g = this.g;
    const p = g.player.pos;
    const out = !g.garden.isInsideHouse(p.x, p.z, p.y);
    if (out && g.env.storm) {
      this.stormT += dt;
      if (this.stormT > 60) this.unlock('storm');
    } else this.stormT = 0;
    if (out && g.env.snow > 0.3) this.unlock('snow');
    if (g.vitals.food >= 99.5 && !g.vitals.noHunger) this.unlock('full');
    if (g.vitals.insulation() >= 8) this.unlock('warm');
  }

  open(): void {
    if (this.g.hud.window === 'phone') this.g.hud.phoneGo('ach');
    else this.g.hud.openPhone('ach');
  }

  /** the badge list (the phone's Badges app) */
  render(el: HTMLDivElement): void {
    {
      const list = ACHIEVEMENTS.filter((a) => !a.legacy || this.got[a.id]);
      const n = list.filter((a) => this.got[a.id]).length;
      h('h2', '', `${L('Získáno', 'Earned')} ${n} / ${list.length} · ${this.g.state.playerName}`, el);
      const grid = h('div', '', undefined, el);
      grid.style.cssText = 'display:grid;grid-template-columns:1fr;gap:6px';
      for (const a of list) {
        const ok = !!this.got[a.id];
        const c = h('div', '', undefined, grid);
        c.style.cssText = `display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:8px;background:${ok ? 'rgba(255,207,74,.14)' : 'rgba(0,0,0,.25)'};opacity:${ok ? 1 : 0.55}`;
        const ic = h('div', '', ok ? a.icon : '🔒', c);
        ic.style.cssText = 'font-size:26px;width:34px;text-align:center';
        const tx = h('div', '', undefined, c);
        h('div', '', L(a.cs, a.en), tx).style.cssText = `font-weight:800;color:${ok ? 'var(--accent)' : 'inherit'}`;
        h('div', '', L(a.descCs, a.descEn), tx).style.cssText = 'font-size:12px;color:var(--ink-dim)';
      }
      const fish = this.extra.fish?.length ?? 0;
      const game = this.extra.game?.length ?? 0;
      const dishes = this.extra.dishes?.length ?? 0;
      h('div', '', L(`Druhy ryb ${fish}/6 · zvěř ${game}/4 · uvařená jídla ${dishes} · poražená plemena ${this.extra.breeds?.length ?? 0}`, `Fish species ${fish}/6 · game ${game}/4 · dishes cooked ${dishes} · breeds beaten ${this.extra.breeds?.length ?? 0}`), el).style.cssText = 'margin-top:10px;font-size:12px;color:var(--ink-dim)';
    }
  }
}
