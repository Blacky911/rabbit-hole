// Mutant arena: pick a mutant (unlocked by beating it in the story) and a loadout, then fight it in the garden
// against the clock. Same AI, special attacks and brood splitting as the story's night fight; no hunger, cold or game.
import * as THREE from 'three';
import { events } from '../core/events';
import { L, num } from '../core/L';
import { t } from '../core/i18n';
import { BREEDS, type BreedData, type BreedId } from '../data/breeds';
import { ITEMS } from '../data/items';
import { h } from '../ui/dom';
import { iconEl } from '../ui/icons';
import { breedName } from '../ui/raisingPanels';
import { Boss } from './boss';
import { GEAR, type EquipSlot } from './gear';
import { WEAPON_ORDER, WEAPONS, weaponName, type WeaponId } from './weapons';
import type { Game } from './game';

type Diff = 'easy' | 'normal' | 'hard';
type Time = 'evening' | 'night';
type Wx = 'clear' | 'rain' | 'storm' | 'snow';

export interface ArenaPrefs {
  breed: BreedId;
  diff: Diff;
  time: Time;
  wx: Wx;
  weapons: WeaponId[];
  gear: Partial<Record<EquipSlot, string | null>>;
  heals: number;
}

export interface ArenaEntry {
  /** seconds */
  t: number;
  dmg: number;
  w: WeaponId[];
  /** date (YYYY-MM-DD) */
  d: string;
  name: string;
}

const PREFS_KEY = 'rh.arena.prefs';
const BEST_KEY = 'rh.arena.best';
const MAX_WEAPONS = 4;
const MAX_HEALS = 3;
const HEAL_ITEM = 'goulash';
const BREED_ORDER: BreedId[] = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'];
/** always open, so the arena is playable before the story is finished */
const STARTER: BreedId = 'hyla';
const DIFFS: { id: Diff; boost: number; cs: string; en: string }[] = [
  { id: 'easy', boost: 0, cs: 'Lehká', en: 'Easy' },
  { id: 'normal', boost: 0.5, cs: 'Normální', en: 'Normal' },
  { id: 'hard', boost: 1, cs: 'Těžká', en: 'Hard' },
];
const WXS: { id: Wx; icon: string; cs: string; en: string; env: 'clear' | 'rain' | 'storm' | 'snow' }[] = [
  { id: 'clear', icon: '🌙', cs: 'Jasno', en: 'Clear', env: 'clear' },
  { id: 'rain', icon: '🌧️', cs: 'Déšť', en: 'Rain', env: 'rain' },
  { id: 'storm', icon: '⛈️', cs: 'Bouřka', en: 'Storm', env: 'storm' },
  { id: 'snow', icon: '❄️', cs: 'Sněžení', en: 'Snow', env: 'snow' },
];
/** wearable choices per slot (backpacks do nothing in a fight) */
const GEAR_SLOTS: { slot: EquipSlot; cs: string; en: string; items: string[] }[] = [
  { slot: 'head', cs: 'Hlava', en: 'Head', items: ['pot', 'cap', 'furhat', 'wreath', 'ar_bone_head_2', 'ar_boar_head_3'] },
  { slot: 'body', cs: 'Tělo', en: 'Body', items: ['vest', 'hidecoat', 'scalevest', 'ar_bone_body_3', 'ar_boar_body_3'] },
  { slot: 'hands', cs: 'Ruce', en: 'Hands', items: ['gloves', 'furgloves', 'ar_boar_hands_3'] },
  // round 18: trousers / greaves
  { slot: 'legs', cs: 'Nohy', en: 'Legs', items: ['ar_leather_legs_1', 'ar_fur_legs_2', 'ar_bone_legs_2', 'ar_boar_legs_3'] },
  { slot: 'charm', cs: 'Talisman', en: 'Charm', items: ['luckypaw', 'foxscarf'] },
  // a belt comes with its mounts full of ammo pouches (and a quiver when the bow is taken)
  { slot: 'belt', cs: 'Opasek', en: 'Belt', items: ['leatherbelt', 'bandolier'] },
];
/** where the fight starts: the player on the lawn south of the hutch, the mutant towards the house */
const PLAYER_AT = new THREE.Vector3(0, 0, 14);
const MUTANT_AT = new THREE.Vector3(1.5, 0, 1.5);

const css = `
.arena { width:min(1180px, 96vw); }
.arena .cols { display:grid; grid-template-columns: 0.9fr 1.1fr; gap:20px; }
.arena h3 { margin:10px 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:1px; color:var(--ink-dim); display:flex; justify-content:space-between; }
.arena h3:first-child { margin-top:0; }
.arena .bgrid { display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; }
.arena .acard { display:flex; flex-direction:column; align-items:flex-start; text-align:left; padding:6px 9px; gap:2px; line-height:1.15; }
.arena .acard b { font-size:13px; }
.arena .acard small { font-size:11px; color:var(--ink-dim); }
.arena .acard.sel, .arena .opt.sel { border-color:var(--accent); background:rgba(255,207,74,0.15); box-shadow:0 0 0 1px var(--accent) inset; color:var(--ink); }
.arena .acard.locked { opacity:.5; }
.arena .trait { font-size:12.5px; margin:8px 0 2px; line-height:1.4; }
.arena .trait b { color:#ff8a7e; }
.arena .row { display:flex; flex-wrap:wrap; gap:5px; }
.arena .opt { padding:4px 8px; font-size:12px; display:inline-flex; align-items:center; gap:4px; }
.arena .opt .ic { width:20px; height:20px; font-size:12px; }
.arena .grow { display:grid; grid-template-columns:62px 1fr; align-items:center; gap:4px 8px; }
.arena .grow > span { font-size:12px; color:var(--ink-dim); }
.arena .stats { font-size:12px; color:var(--ink-dim); margin-top:8px; }
.arena .foot { display:flex; gap:8px; justify-content:flex-end; margin-top:14px; }
.arena .foot .primary { font-size:17px; padding:10px 22px; }
.arena table.best { width:100%; border-collapse:collapse; font-size:12.5px; }
.arena table.best td { padding:3px 4px; border-bottom:1px solid var(--line); }
.arena table.best td.t { font-weight:800; color:var(--accent); font-variant-numeric:tabular-nums; }
.arena table.best tr.me td { background:rgba(255,207,74,0.12); }
.arena .muted { font-size:12px; color:var(--ink-dim); }
.arena-res { width:min(560px, 94vw); text-align:center; }
.arena-res .big { font:900 44px var(--display); color:var(--accent); margin:4px 0; font-variant-numeric:tabular-nums; }
.arena-res .sub { color:var(--ink-dim); font-size:13px; }
.arena-res .rec { color:var(--good); font-weight:800; margin:6px 0; }
.arena-res .btns { display:flex; gap:8px; justify-content:center; margin-top:14px; flex-wrap:wrap; }
`;

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${num(Math.floor(r * 10) / 10, 1)}`;
}

function shortName(b: BreedData): string {
  return breedName(b).replace(/\s*\(.*\)\s*/, '');
}

export class Arena {
  prefs: ArenaPrefs = { breed: STARTER, diff: 'normal', time: 'night', wx: 'clear', weapons: ['pitchfork', 'shotgun'], gear: { body: 'vest' }, heals: 2 };
  state: 'setup' | 'intro' | 'fight' | 'over' = 'setup';
  /** fight time (game seconds; stops while paused or a window is open) */
  time = 0;
  private best: Record<string, ArenaEntry[]> = {};
  /** index of the last result in its table (highlighted) */
  private lastRank = -1;
  private lastKey = '';

  constructor(private g: Game) {
    h('style', '', css, document.head);
    try {
      this.prefs = { ...this.prefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
      this.best = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
    } catch {
      /* corrupted storage – defaults */
    }
    this.prefs.weapons = this.prefs.weapons.filter((w) => w in WEAPONS).slice(0, MAX_WEAPONS);
    // the ammo pouch used to be a belt
    if (this.prefs.gear.belt === 'pouch') this.prefs.gear.belt = 'leatherbelt';
    if (!(this.prefs.breed in BREEDS)) this.prefs.breed = STARTER;
  }

  // ------------------------------------------------------------------ unlocks + records
  unlocked(b: BreedId): boolean {
    return b === STARTER || this.g.tester || (this.g.achievements.extra.breeds ?? []).includes(b);
  }

  private key(b = this.prefs.breed, d = this.prefs.diff): string {
    return `${b}:${d}`;
  }

  table(b = this.prefs.breed, d = this.prefs.diff): ArenaEntry[] {
    return this.best[this.key(b, d)] ?? [];
  }

  private record(e: ArenaEntry): number {
    const k = this.key();
    const list = [...this.table(), e].sort((a, b) => a.t - b.t).slice(0, 10);
    this.best[k] = list;
    this.lastKey = k;
    this.lastRank = list.indexOf(e);
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(this.best));
    } catch {
      /* storage full */
    }
    return this.lastRank;
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------ flow
  /** called by Game.start(): an empty night garden and the setup screen */
  begin(): void {
    const g = this.g;
    g.hideStoryPickups();
    g.combat.armArena([]);
    g.vitals.setVisible(false);
    g.hud.onSave = null;
    g.state.phase = 'boss'; // no hunger / cold / game animals, Max on guard
    this.applyScene();
    g.player.pos.copy(PLAYER_AT);
    g.rig.yaw = 0;
    g.music('tension');
    this.openSetup();
  }

  private applyScene(): void {
    const g = this.g;
    const wx = WXS.find((w) => w.id === this.prefs.wx) ?? WXS[0];
    g.env.newDay(0, wx.env);
    g.setTimeOfDay(this.prefs.time);
    if (this.prefs.time === 'night') g.finale.ensureFlashlight();
  }

  openSetup(): void {
    this.state = 'setup';
    this.g.combat.active = false;
    this.g.combat.showBoss(false);
    this.g.hud.openCustom('arena', (el) => this.renderSetup(el), false);
  }

  private renderSetup(el: HTMLDivElement): void {
    const P = this.prefs;
    const re = () => {
      this.savePrefs();
      this.g.hud.refresh();
    };
    const head = h('h2', '', `⚔️ ${L('Aréna mutantů', 'Mutant arena')}`, el);
    h('small', '', L('Poraz mutanta i s potomstvem co nejrychleji', 'Kill the mutant and its brood as fast as you can'), head);
    const cols = h('div', 'cols', undefined, el);
    const left = h('div', '', undefined, cols);
    const right = h('div', '', undefined, cols);

    // --- mutant
    const opened = BREED_ORDER.filter((b) => this.unlocked(b)).length;
    const hm = h('h3', '', L('Mutant', 'Mutant'), left);
    h('span', '', `${opened}/${BREED_ORDER.length} ${L('odemčeno', 'unlocked')}`, hm);
    const grid = h('div', 'bgrid', undefined, left);
    const boost = DIFFS.find((d) => d.id === P.diff)!.boost;
    for (const id of BREED_ORDER) {
      const b = BREEDS[id];
      const open = this.unlocked(id);
      const c = h('button', `acard${P.breed === id ? ' sel' : ''}${open ? '' : ' locked'}`, undefined, grid);
      h('b', '', `${open ? '' : '🔒 '}${shortName(b)}`, c);
      if (open) {
        const best = this.table(id)[0];
        h('small', '', `❤ ${Boss.hpFor(b, boost, 0)} · ${best ? `🏆 ${fmt(best.t)}` : L('bez času', 'no time yet')}`, c);
      } else h('small', '', L('Poraz ho ve Výzkumu', 'Beat it in Research'), c);
      c.onclick = () => {
        if (!open) {
          events.emit('toast', { text: L(`${shortName(b)}: odemkneš, až tohoto mutanta porazíš v příběhu (Výzkum).`, `${shortName(b)}: unlocked once you beat this mutant in the story (Research).`), kind: 'info' });
          return;
        }
        P.breed = id;
        re();
      };
    }
    const sb = BREEDS[P.breed];
    const S = sb.boss;
    const tr = h('div', 'trait', undefined, left);
    h('b', '', `${L(sb.boss.traitCs, sb.boss.traitEn)}`, tr);
    h(
      'div',
      'muted',
      `${L('Obr se roztrhne na', 'The giant bursts into')} ${S.mid} ${L('menší', 'smaller ones')}${S.splitting ? `, ${S.splitting}× ${L('z nich na', 'of them into')} ${S.small} ${L('malé', 'small ones')}` : ''} · ${L('rychlost', 'speed')} ${num(S.speed, 2)}× · ${L('síla', 'strength')} ${num(S.damage, 2)}×`,
      tr,
    );

    // --- best times of the selected mutant + difficulty
    const hb = h('h3', '', `🏆 ${L('Nejlepší časy', 'Best times')}`, left);
    h('span', '', `${shortName(sb)} · ${L(DIFFS.find((d) => d.id === P.diff)!.cs, DIFFS.find((d) => d.id === P.diff)!.en)}`, hb);
    this.renderTable(left, this.table(), this.lastKey === this.key() ? this.lastRank : -1, 5);

    // --- difficulty, time, weather
    const opt = (parent: HTMLElement, label: string, on: boolean, click: () => void, icon?: string) => {
      const b = h('button', `opt${on ? ' sel' : ''}`, undefined, parent);
      if (icon) iconEl(icon, b, 'span');
      h('span', '', label, b);
      b.onclick = click;
      return b;
    };
    h('h3', '', L('Obtížnost', 'Difficulty'), left);
    const rd = h('div', 'row', undefined, left);
    for (const d of DIFFS)
      opt(rd, L(d.cs, d.en), P.diff === d.id, () => {
        P.diff = d.id;
        re();
      });
    h('h3', '', L('Čas a počasí', 'Time and weather'), left);
    const rt = h('div', 'row', undefined, left);
    for (const [id, cs, en] of [
      ['evening', '🌇 Večer', '🌇 Evening'],
      ['night', '🌑 Noc', '🌑 Night'],
    ] as const)
      opt(rt, L(cs, en), P.time === id, () => {
        P.time = id;
        this.applyScene();
        re();
      });
    h('span', '', ' ', rt).style.width = '10px';
    for (const w of WXS)
      opt(rt, `${w.icon} ${L(w.cs, w.en)}`, P.wx === w.id, () => {
        P.wx = w.id;
        this.applyScene();
        re();
      });

    // --- weapons
    const hw = h('h3', '', L('Zbraně', 'Weapons'), right);
    h('span', '', `${P.weapons.length}/${MAX_WEAPONS}`, hw);
    const rw = h('div', 'row', undefined, right);
    for (const id of WEAPON_ORDER) {
      const on = P.weapons.includes(id);
      opt(rw, weaponName(id), on, () => {
        if (on) P.weapons = P.weapons.filter((x) => x !== id);
        else if (P.weapons.length >= MAX_WEAPONS) {
          events.emit('toast', { text: L(`Do arény si vezmeš nejvýš ${MAX_WEAPONS} zbraně – nejdřív nějakou odeber.`, `You can take at most ${MAX_WEAPONS} weapons – remove one first.`), kind: 'bad' });
          return;
        } else P.weapons = [...P.weapons, id];
        re();
      });
    }

    // --- gear + heals
    h('h3', '', L('Výbava', 'Gear'), right);
    const gg = h('div', 'grow', undefined, right);
    for (const s of GEAR_SLOTS) {
      h('span', '', L(s.cs, s.en), gg);
      const r = h('div', 'row', undefined, gg);
      opt(r, '—', !P.gear[s.slot], () => {
        P.gear[s.slot] = null;
        re();
      });
      for (const it of s.items)
        opt(
          r,
          t(ITEMS[it].name),
          P.gear[s.slot] === it,
          () => {
            P.gear[s.slot] = it;
            re();
          },
          it,
        );
    }
    h('span', '', L('Léčení', 'Healing'), gg);
    const rh = h('div', 'row', undefined, gg);
    for (let n = 0; n <= MAX_HEALS; n++)
      opt(
        rh,
        `${n}×`,
        P.heals === n,
        () => {
          P.heals = n;
          re();
        },
        n ? HEAL_ITEM : undefined,
      );
    const st = this.stats();
    h(
      'div',
      'stats',
      `🛡 ${L('přijaté poškození', 'damage taken')} ${Math.round(st.armor * 100)} % · 🗡 ${L('na blízko', 'melee')} ${Math.round(st.melee * 100)} % · 🎯 ${L('kritický zásah', 'critical hit')} ${Math.round(st.crit * 100)} % · ♨ ${t(ITEMS[HEAL_ITEM].name)} = +50 HP [H / Y]`,
      right,
    );

    const foot = h('div', 'foot', undefined, el);
    h('button', '', `🏠 ${L('Hlavní menu', 'Main menu')}`, foot).onclick = () => this.g.toMainMenu();
    const go = h('button', 'primary', `⚔️ ${L('Do boje!', 'Fight!')}`, foot);
    go.onclick = () => {
      if (!P.weapons.length) {
        events.emit('toast', { text: L('Vyber si aspoň jednu zbraň.', 'Pick at least one weapon.'), kind: 'bad' });
        return;
      }
      void this.startFight();
    };
  }

  private stats(): { armor: number; melee: number; crit: number } {
    let armor = 1;
    let melee = 1;
    let crit = 0.05;
    for (const id of Object.values(this.prefs.gear)) {
      const d = id ? GEAR[id] : null;
      if (!d) continue;
      if (d.armor) armor *= d.armor;
      if (d.melee) melee *= d.melee;
      if (d.crit) crit += d.crit;
    }
    return { armor, melee, crit };
  }

  private renderTable(parent: HTMLElement, list: ArenaEntry[], me: number, max: number): void {
    if (!list.length) {
      h('div', 'muted', L('Zatím žádný čas – buď první!', 'No times yet – be the first!'), parent);
      return;
    }
    const tb = h('table', 'best', undefined, parent);
    list.slice(0, max).forEach((e, i) => {
      const r = h('tr', i === me ? 'me' : '', undefined, tb);
      h('td', '', `${i + 1}.`, r);
      h('td', 't', fmt(e.t), r);
      h('td', '', `❤−${e.dmg}`, r);
      h('td', '', e.w.map((w) => weaponName(w)).join(', '), r).style.cssText = 'font-size:11px;color:var(--ink-dim)';
      h('td', '', e.d.split('-').reverse().join('. '), r).style.cssText = 'font-size:11px;color:var(--ink-dim);white-space:nowrap';
    });
  }

  /** fresh world + loadout, the mutant roars, then the clock runs */
  async startFight(): Promise<void> {
    const g = this.g;
    const P = this.prefs;
    this.savePrefs();
    g.hud.closeWindow();
    this.state = 'intro';
    this.time = 0;
    const breed = BREEDS[P.breed];
    const boost = DIFFS.find((d) => d.id === P.diff)!.boost;
    let boss!: Boss;
    await g.fade(() => {
      this.applyScene();
      // loadout: gear first (belt pouches raise the ammo limit), then a full ammo supply and the dishes
      for (const s of GEAR_SLOTS) g.gear.equip[s.slot] = P.gear[s.slot] ?? null;
      g.gear.dur = {}; // brand new gear for every fight
      const belt = g.gear.equip.belt;
      const n = belt ? GEAR[belt].mounts ?? 0 : 0;
      g.gear.mods = { back: [], belt: Array.from({ length: n }, (_, k) => (P.weapons.includes('bow') && k === n - 1 ? 'quiver' : 'pouch')) };
      g.gear.apply();
      const inv = g.state.inventory;
      inv.slots = new Array(inv.size).fill(null);
      for (const id of P.weapons) {
        const a = WEAPONS[id].ammoItem;
        if (a) inv.add(a, g.gear.ammoCap(a));
      }
      if (P.heals) inv.add(HEAL_ITEM, P.heals);
      g.combat.armArena(P.weapons);
      g.player.dead = false;
      g.player.forcedVel = null;
      g.player.pos.copy(PLAYER_AT);
      g.rig.yaw = 0;
      boss = g.finale.spawnArenaMutant(breed, boost, MUTANT_AT);
      boss.yaw = 0;
      boss.vis.root.rotation.y = 0;
      g.camFocus = MUTANT_AT.clone().setY(1.6);
      g.combat.showBoss(true, `${L('MUTANT', 'MUTANT')} · ${shortName(breed).toUpperCase()}`, L(breed.boss.traitCs, breed.boss.traitEn));
      g.music('tension');
      events.emit('inventoryChanged');
    }, 300);
    g.sfx('mutation_sting');
    g.sfx('mutant_roar', { volume: 0.9, pitch: 0.85 });
    boss.vis.play('roar');
    g.shake(0.4);
    await new Promise((r) => setTimeout(r, 1700));
    g.camFocus = null;
    g.finale.startFight();
    g.combat.dmgTaken = 0;
    this.state = 'fight';
    events.emit('toast', { text: L('⚔️ BOJ! Čas běží.', '⚔️ FIGHT! The clock is running.'), kind: 'bad' });
    g.refreshObjective();
  }

  update(dt: number, blocked: boolean): void {
    if (this.state === 'fight' && this.g.combat.active && !blocked && !this.g.player.dead) this.time += dt;
  }

  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    const P = this.prefs;
    const best = this.table()[0];
    if (this.state === 'setup') return { title: L('Aréna mutantů', 'Mutant arena'), text: L('Vyber mutanta a výbavu', 'Pick a mutant and your gear'), list: [] };
    const c = this.g.combat;
    return {
      title: `⚔️ ${L('Aréna', 'Arena')} · ${shortName(BREEDS[P.breed])}`,
      text: `⏱ ${fmt(this.time)}`,
      list: [
        { text: `${L('Přijaté poškození', 'Damage taken')}: ${c.dmgTaken}`, done: c.dmgTaken === 0 },
        { text: `${L('Zbývá mutantů', 'Mutants left')}: ${c.alive.length}`, done: this.state === 'over' && c.alive.length === 0 },
        { text: `🏆 ${L('Rekord', 'Record')}: ${best ? fmt(best.t) : '—'}`, done: this.state === 'over' && c.alive.length === 0 && this.lastRank === 0 && this.lastKey === this.key() },
      ],
    };
  }

  // ------------------------------------------------------------------ endings
  victory(): void {
    const g = this.g;
    if (this.state !== 'fight') return;
    this.state = 'over';
    g.combat.active = false;
    g.combat.showBoss(false);
    g.music(null);
    g.sfx('victory_sting');
    const prev = this.table()[0];
    const entry: ArenaEntry = { t: Math.round(this.time * 10) / 10, dmg: g.combat.dmgTaken, w: [...this.prefs.weapons], d: new Date().toISOString().slice(0, 10), name: g.state.playerName };
    const rank = this.record(entry);
    const A = g.achievements;
    A.unlock('arena');
    if (A.note('arena', this.prefs.breed) >= BREED_ORDER.length) A.unlock('arena9');
    if (this.prefs.diff !== 'easy' && entry.t <= 90) A.unlock('arenafast');
    if (!g.combat.tookHit) A.unlock('nohit');
    g.refreshObjective();
    setTimeout(() => {
      g.music('results');
      g.hud.openCustom(
        'arena-res arena',
        (el) => {
          h('h2', '', `🏆 ${L('Vítězství!', 'Victory!')}`, el).style.justifyContent = 'center';
          h('div', 'sub', `${shortName(BREEDS[this.prefs.breed])} · ${L(DIFFS.find((d) => d.id === this.prefs.diff)!.cs, DIFFS.find((d) => d.id === this.prefs.diff)!.en)}`, el);
          h('div', 'big', `⏱ ${fmt(entry.t)}`, el);
          h('div', 'sub', `${L('Přijaté poškození', 'Damage taken')}: ${entry.dmg} HP${entry.dmg === 0 ? L(' – bez škrábnutí!', ' – not a scratch!') : ''}`, el);
          if (rank === 0) h('div', 'rec', prev ? L(`Nový rekord! (o ${num(prev.t - entry.t, 1)} s rychleji)`, `New record! (${num(prev.t - entry.t, 1)} s faster)`) : L('První zapsaný čas!', 'First time on the board!'), el);
          else if (rank > 0) h('div', 'rec', L(`${rank + 1}. místo v tabulce`, `Rank ${rank + 1} on the board`), el);
          else h('div', 'sub', L('Do první desítky to tentokrát nestačilo.', 'Not quite enough for the top ten.'), el);
          this.renderTable(el, this.table(), rank, 5);
          this.endButtons(el);
        },
        false,
      );
    }, 1600);
  }

  onDeath(): void {
    const g = this.g;
    if (this.state !== 'fight') return;
    this.state = 'over';
    g.music('tension');
    const c = g.combat;
    const left = Math.max(0, Math.ceil(c.broodHp()));
    const pct = Math.round((1 - left / Math.max(1, c.broodMax)) * 100);
    setTimeout(() => {
      c.active = false;
      g.hud.openCustom(
        'arena-res arena',
        (el) => {
          const t2 = h('h2', '', L('Sežrána…', 'Eaten…'), el);
          t2.style.cssText = 'justify-content:center;color:var(--bad)';
          h('div', 'sub', `${shortName(BREEDS[this.prefs.breed])} · ⏱ ${fmt(this.time)}`, el);
          h('div', 'big', `${pct} %`, el).style.color = 'var(--bad)';
          h('div', 'sub', L(`z mutanta a jeho potomstva jsi zničila – zbývalo ${left} HP.`, `of the mutant and its brood destroyed – ${left} HP left.`), el);
          this.endButtons(el);
        },
        false,
      );
    }, 1500);
  }

  private endButtons(el: HTMLElement): void {
    const b = h('div', 'btns', undefined, el);
    const again = h('button', 'primary', `↻ ${L('Znovu', 'Again')}`, b);
    again.onclick = () => void this.startFight();
    h('button', '', `🐰 ${L('Jiný mutant / výbava', 'Other mutant / gear')}`, b).onclick = () => {
      this.g.finale.clearFight();
      this.g.combat.armArena([]);
      this.g.player.dead = false;
      this.g.player.pos.copy(PLAYER_AT);
      this.g.music('tension');
      this.openSetup();
    };
    h('button', '', `🏠 ${L('Hlavní menu', 'Main menu')}`, b).onclick = () => this.g.toMainMenu();
  }
}
