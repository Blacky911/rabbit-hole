// Survival: the mutant comes every night. The first night it runs away, then it returns stronger every night
// (after it is killed with its whole brood, the next night brings a new mutant of another breed). Day = getting
// ready: feed and water the rabbits, hunt, fish, cook, craft, patch the fence where the claw marks are and fix the
// hutch. Night = defence until dawn: the mutant first gnaws through the fence, then goes for the hutch whenever
// she is not close to it – every broken box costs a rabbit. The rabbits are the lives; hunger and cold kill,
// ammunition is scarce (an occasional parcel from the neighbour). Score = nights survived (top 10 in localStorage).
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { getLang, t } from '../core/i18n';
import { BREEDS, type BreedId } from '../data/breeds';
import { ITEMS } from '../data/items';
import { makeRabbit, type RabbitVisual } from '../entities/rabbits';
import type { Line } from '../ui/dialog';
import { h } from '../ui/dom';
import type { MapMarker } from '../ui/map';
import { breedName } from '../ui/raisingPanels';
import { GARDEN_HALF, HOUSE_SPOTS, LAYOUT } from '../world/layout';
import { HUTCH, hutchPoint } from '../world/hutch';
import { box, rng } from '../world/lowpoly';
import type { Boss } from './boss';
import type { Game } from './game';
import { FEED_SPOTS } from './research';
import { saveKey } from './modes';
import type { WeaponId } from './weapons';

const BOXES = 6;
const BEST_KEY = 'rh.survival.best';
/** mutants in the order they come (a new breed after each one killed), then random */
const MUTANTS: BreedId[] = ['hyla', 'nzw', 'cal', 'mb', 'cs', 'bf', 'vb', 'bo', 'ca'];
const FEED_PRIORITY = ['hay', 'dandelion', 'carrot', 'kale', 'pellets'];
/** HP repaired per plank / per piece of firewood */
const PLANK_FIX = 25;
const WOOD_FIX = 12;
/** a new weak spot in the fence each morning */
const FENCE_START = 50;
/** the next box's wall: what the hutch has again after a box is broken open */
const HUTCH_AFTER = 50;
/** gnawing damage per second by tier (× breed strength): a giant needs ~17 s for a sound hutch, ~8 s per next box */
const GNAW = [6, 3, 1.5];
const H = GARDEN_HALF;

/** fence sections the mutant tries (the claw marks show the next one in the morning) */
const SIDES: { cs: string; en: string; x: number; z: number; ox: number; oz: number }[] = [
  { cs: 'severní', en: 'north', x: 6, z: -H, ox: 0, oz: -1 },
  { cs: 'východní', en: 'east', x: H, z: 4, ox: 1, oz: 0 },
  { cs: 'západní', en: 'west', x: -H, z: -4, ox: -1, oz: 0 },
  { cs: 'jižní', en: 'south', x: -14, z: H, ox: 0, oz: 1 },
];

/** buildings the mutants walk around (centre + size) */
const BLOCKS = [LAYOUT.house, LAYOUT.shed, LAYOUT.barn, LAYOUT.greenhouse].map((b) => ({ x1: b.x - b.w / 2, x2: b.x + b.w / 2, z1: b.z - b.d / 2, z2: b.z + b.d / 2 }));
/** the hutch body (turned a quarter: its length runs north–south) – gnawed from whichever side they reach */
const HUTCH_RECT = { x1: LAYOUT.hutch.x - 0.6, x2: LAYOUT.hutch.x + 0.6, z1: LAYOUT.hutch.z - 2.05, z2: LAYOUT.hutch.z + 2.05 };

/** parameter (0..1) where the segment a→b enters the rectangle, or null (Liang–Barsky) */
function hitRect(ax: number, az: number, bx: number, bz: number, r: { x1: number; x2: number; z1: number; z2: number }): number | null {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  for (const [p, q] of [
    [-dx, ax - r.x1],
    [dx, r.x2 - ax],
    [-dz, az - r.z1],
    [dz, r.z2 - az],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return null;
    }
  }
  return t0;
}

/** next point on the way from → to: straight, or round the corner of the first building in the way */
function route(from: THREE.Vector3, to: THREE.Vector3, m: number): THREE.Vector3 {
  let best: { t: number; r: (typeof BLOCKS)[number] } | null = null;
  for (const b of BLOCKS) {
    const r = { x1: b.x1 - m, x2: b.x2 + m, z1: b.z1 - m, z2: b.z2 + m };
    // already inside the margin (pushed along a wall): keep heading for the corner
    const t = hitRect(from.x, from.z, to.x, to.z, r);
    if (t !== null && (!best || t < best.t)) best = { t, r };
  }
  if (!best) return to;
  const r = best.r;
  const e = 0.6;
  const corners = [
    [r.x1 - e, r.z1 - e],
    [r.x2 + e, r.z1 - e],
    [r.x1 - e, r.z2 + e],
    [r.x2 + e, r.z2 + e],
  ];
  let pick = corners[0];
  let cost = Infinity;
  for (const c of corners) {
    const a = Math.hypot(c[0] - from.x, c[1] - from.z);
    if (a < 1) continue; // standing on it – the next one
    // a corner reachable without crossing the building (shrunk a little so sliding along a wall still counts)
    const inner = { x1: r.x1 + 0.6, x2: r.x2 - 0.6, z1: r.z1 + 0.6, z2: r.z2 - 0.6 };
    if (hitRect(from.x, from.z, c[0], c[1], inner) !== null) continue;
    const k = a + Math.hypot(to.x - c[0], to.z - c[1]);
    if (k < cost) {
      cost = k;
      pick = c;
    }
  }
  return new THREE.Vector3(pick[0], 0, pick[1]);
}

const NAMES = {
  cs: ['Mrkvička', 'Bobek', 'Ušatka', 'Chlupáč', 'Hopsalka', 'Fousek', 'Kulička', 'Čumáček', 'Vločka', 'Žolík', 'Pírko', 'Kokos', 'Ťapka', 'Karamel', 'Bambule', 'Pepík'],
  en: ['Clover', 'Bobby', 'Hazel', 'Thumper', 'Daisy', 'Whiskers', 'Pepper', 'Nibbles', 'Mochi', 'Biscuit', 'Poppy', 'Cocoa', 'Luna', 'Pip', 'Maple', 'Nugget'],
};
const BREED_MIX: BreedId[] = ['hyla', 'nzw', 'cal', 'mb', 'cs', 'ca', 'vb', 'bf', 'bo'];

interface SRabbit {
  name: string;
  breed: BreedId;
  fed: boolean;
  watered: boolean;
  /** days in a row without feed (2 = dies in the morning) */
  hunger: number;
}

export interface SurvEntry {
  /** nights survived */
  n: number;
  /** rabbits left */
  r: number;
  /** mutants killed */
  k: number;
  d: string;
  name: string;
}

type RaidKind = 'fence' | 'hutch' | 'flee' | 'gone';

const css = `
.surv { width:min(900px, 96vw); }
.surv h2 .sub { font-size:13px; color:var(--ink-dim); font-weight:600; }
.surv .small { font-size:12.5px; color:var(--ink-dim); line-height:1.45; }
.surv .grid { display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; margin:8px 0; }
.surv .sbox { border:1px solid var(--line); border-radius:9px; padding:6px 9px; background:rgba(255,255,255,0.04); font-size:12px; line-height:1.3; }
.surv .sbox b { font-size:13px; }
.surv .sbox.dead { opacity:.45; }
.surv .tier { grid-column:1 / -1; font-size:11px; text-transform:uppercase; letter-spacing:1px; color:var(--ink-dim); margin-top:2px; }
.surv .bars { display:grid; grid-template-columns:auto 1fr auto; gap:5px 10px; align-items:center; font-size:13px; margin:8px 0; }
.surv .bar { height:10px; border-radius:5px; background:rgba(255,255,255,0.1); overflow:hidden; }
.surv .bar i { display:block; height:100%; }
.surv .acts { display:flex; gap:6px; flex-wrap:wrap; margin-top:8px; }
.surv .acts button { font-size:13px; padding:6px 10px; }
.surv .warn { color:#ffb86b; font-weight:700; }
.surv .ok { color:var(--good); font-weight:700; }
.surv table.best { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:4px; }
.surv table.best td { padding:3px 5px; border-bottom:1px solid var(--line); }
.surv table.best td.n { font-weight:800; color:var(--accent); }
.surv table.best tr.me td { background:rgba(255,207,74,0.12); }
.surv ul { margin:6px 0; padding-left:20px; font-size:13px; line-height:1.5; }
.surv-res { width:min(560px, 94vw); text-align:center; }
.surv-res .big { font:900 46px var(--display); color:var(--accent); margin:4px 0; }
.surv-res .btns { display:flex; gap:8px; justify-content:center; margin-top:14px; flex-wrap:wrap; }
`;

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s - m * 60);
  return `${m}:${r < 10 ? '0' : ''}${r}`;
};

export class Survival {
  boxes: (SRabbit | null)[] = new Array(BOXES).fill(null);
  /** the coming night (1 = the first) */
  night = 1;
  /** nights survived */
  survived = 0;
  hutchHp = 100;
  fenceHp = FENCE_START;
  /** index into SIDES: where the mutant will try the fence tonight */
  side = 0;
  /** current mutant: breed and how many nights it has come */
  mutant: { breed: BreedId; nights: number } = { breed: 'hyla', nights: 0 };
  kills = 0;
  lost = 0;
  /** nights in a row without losing a rabbit */
  safeStreak = 0;
  lostTonight = 0;
  state: 'intro' | 'day' | 'night' | 'dawn' | 'over' = 'intro';
  busy = false;
  /** fight time of the current night (s) */
  nightT = 0;
  nightLen = 120;
  private fleeing = false;
  /** night 1: how long the giant has been inside the garden */
  private insideT = 0;
  private nextIdx = 1;
  private rand = rng(Date.now() % 100000);
  private vis: (RabbitVisual | null)[] = new Array(BOXES).fill(null);
  private walk: { pos: THREE.Vector3; target: THREE.Vector3; wait: number; yaw: number }[] = [];
  private boards: THREE.Group;
  private track = new Map<Boss, { hp: number; hitT: number; kind: RaidKind; col: number; goal: boolean }>();
  private warned = { dusk: false, late: false };
  private best: SurvEntry[] = [];
  private lastRank = -1;

  constructor(private g: Game) {
    h('style', '', css, document.head);
    try {
      this.best = JSON.parse(localStorage.getItem(BEST_KEY) ?? '[]');
    } catch {
      this.best = [];
    }
    for (let i = 0; i < BOXES; i++) this.walk.push({ pos: new THREE.Vector3(), target: new THREE.Vector3(), wait: 0, yaw: 0 });
    // planks nailed over the weak spot of the fence (one per 25 %)
    this.boards = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = box(2.6, 0.16, 0.05, i % 2 ? '#9a6a3c' : '#b07a45', { y: 0.25 + i * 0.24, rz: (i % 2 ? 1 : -1) * 0.06 });
      b.castShadow = true;
      this.boards.add(b);
    }
    this.boards.visible = false;
    g.scene.add(this.boards);

    const I = (it: Parameters<Game['interactables']['push']>[0]) => g.interactables.push(it);
    const day = () => this.state === 'day' && g.state.phase === 'raise' && !this.busy;
    const hp = hutchPoint(0, HUTCH.depth / 2 + 0.9);
    I({
      x: hp.x,
      z: hp.z,
      radius: 1.7,
      label: () => `${L('Králíkárna', 'Hutch')} (${this.alive()}/${BOXES} 🐇 · ${Math.round(this.hutchHp)} %) – ${L('krmení a opravy', 'feeding and repairs')}`,
      enabled: day,
      act: () => this.openPanel(),
    });
    I({
      x: 0,
      z: 0,
      radius: 1.8,
      label: () => `${L('Zpevnit plot', 'Reinforce the fence')} (${Math.round(this.fenceHp)} %) – ${this.fixCost()}`,
      enabled: () => day() && this.fenceHp < 100,
      act: () => this.repair('fence'),
    });
    // the fence spot moves with the side – keep the interactable on it
    this.fenceSpot = g.interactables[g.interactables.length - 1];
    I({
      x: FEED_SPOTS.bed.x,
      z: FEED_SPOTS.bed.z,
      radius: 1.8,
      label: () => L('Počkat na setmění (začne noc)', 'Wait for nightfall (the night begins)'),
      enabled: day,
      act: () => this.openWait(),
    });
  }

  private fenceSpot: { x: number; z: number };

  // ------------------------------------------------------------------ geometry
  private get S() {
    return SIDES[this.side % SIDES.length];
  }

  /** inside / outside of the fence gap, a spawn point in the forest and a far point to flee to */
  private pt(k: 'in' | 'out' | 'spawn' | 'far', side = this.S): THREE.Vector3 {
    const d = k === 'in' ? -2.2 : k === 'out' ? 2.6 : k === 'spawn' ? 7 : 11;
    return new THREE.Vector3(side.x + side.ox * d, 0, side.z + side.oz * d);
  }

  private outside(p: THREE.Vector3): boolean {
    return Math.abs(p.x) > H - 0.3 || Math.abs(p.z) > H - 0.3;
  }

  private placeBoards(): void {
    const s = this.S;
    this.boards.position.set(s.x - s.ox * 0.25, 0, s.z - s.oz * 0.25);
    this.boards.rotation.y = s.ox !== 0 ? Math.PI / 2 : 0;
    const n = Math.ceil(this.fenceHp / 25);
    this.boards.children.forEach((b, i) => (b.visible = i < n));
    this.boards.visible = true;
    const ip = this.pt('in');
    this.fenceSpot.x = ip.x;
    this.fenceSpot.z = ip.z;
  }

  // ------------------------------------------------------------------ start
  begin(): void {
    const g = this.g;
    g.hideStoryPickups(true);
    g.research.restore({ built: true, raising: null, turboLeft: 0, turbo: false, elders: [] });
    g.vitals.floor = 0;
    g.state.phase = 'raise';
    g.combat.safeCode = String(1000 + Math.floor(this.rand() * 9000));
    const names = [...NAMES[getLang() === 'en' ? 'en' : 'cs']].sort(() => this.rand() - 0.5);
    for (let i = 0; i < BOXES; i++) this.boxes[i] = { name: names[i], breed: BREED_MIX[i], fed: false, watered: !!g.gear.flags.autowater, hunger: 0 };
    this.mutant = { breed: MUTANTS[0], nights: 0 };
    this.side = 0;
    this.placeBoards();
    this.syncVisuals();
    const stand = hutchPoint(0, HUTCH.depth / 2 + 1.9);
    g.player.pos.set(stand.x, 0, stand.z);
    g.player.yaw = HUTCH.faceYaw;
    g.rig.yaw = HUTCH.faceYaw;
    g.research.spawnSessionFood();
    g.music('garden');
    this.openStart();
  }

  private openStart(): void {
    this.g.hud.openCustom(
      'surv',
      (el) => {
        h('h2', '', `🌙 ${L('Přežití', 'Survival')}`, el);
        const ul = h('ul', '', undefined, el);
        for (const [cs, en] of [
          ['Každou noc přijde mutant. První noc se ještě zalekne a uteče – pak se vrací, každou noc silnější. Když ho zabiješ i s potomstvem, další noc přijde nový, jiného plemene.', 'A mutant comes every night. The first night it gets scared and runs – then it returns, stronger every night. Kill it with its whole brood and the next night brings a new one of another breed.'],
          ['Šest králíků v králíkárně jsou tvoje životy. Mutant nejdřív prokouše plot, pak jde po králíkárně, kdykoli nejsi poblíž. Každý rozbitý box = jeden sežraný králík.', 'The six rabbits in the hutch are your lives. The mutant first gnaws through the fence, then goes for the hutch whenever you are not close. Every broken box = one rabbit eaten.'],
          ['Ve dne se připrav: nakrm a napoj králíky (bez krmiva 2 dny uhynou), zpevni plot tam, kde jsou stopy drápů, oprav králíkárnu (prkna, polínka a kladivo), lov, rybař, vař, vyráběj.', 'Get ready during the day: feed and water the rabbits (2 days without feed and they die), reinforce the fence where the claw marks are, fix the hutch (planks, firewood and the hammer), hunt, fish, cook, craft.'],
          ['Hlad a zima tu zabíjejí. Munice je vzácná – občas ti něco nechá soused na zápraží. Ve 20:00 se setmí a začne noc. Vydrž do svítání.', 'Hunger and cold kill here. Ammunition is scarce – sometimes the neighbour leaves some on the doorstep. Night falls at 20:00. Hold out until dawn.'],
        ] as const)
          h('li', '', L(cs, en), ul);
        h('h3', '', `🏆 ${L('Nejvíc přežitých nocí', 'Most nights survived')}`, el).style.cssText = 'margin:10px 0 2px;font-size:13px';
        this.renderTable(el, -1, 5);
        const acts = h('div', 'acts', undefined, el);
        acts.style.justifyContent = 'flex-end';
        h('button', '', `🏠 ${L('Hlavní menu', 'Main menu')}`, acts).onclick = () => this.g.toMainMenu();
        h('button', 'primary', `🌅 ${L('Začít', 'Start')}`, acts).onclick = () => void this.startDay1();
      },
      false,
    );
  }

  private async startDay1(): Promise<void> {
    const g = this.g;
    g.hud.closeWindow();
    this.busy = true;
    await g.say([
      {
        who: 'narrator',
        name: L('Den 1', 'Day 1'),
        text: L(
          `V lese za plotem se v noci něco ozývalo. Na ${this.S.cs}m plotě jsou ráno hluboké stopy drápů a prkna jsou nahnilá. V králíkárně máš šest králíků – ${this.boxes.map((r) => r!.name).join(', ')}.`,
          `Something was howling in the forest behind the fence last night. This morning there are deep claw marks on the ${this.S.en} fence and its boards are rotten. Six rabbits live in the hutch – ${this.boxes.map((r) => r!.name).join(', ')}.`,
        ),
      },
      {
        who: 'narrator',
        name: L('Příprava', 'Getting ready'),
        text: L(
          `Zbraně leží po zahradě jako vždycky. Kód k trezoru s brokovnicí v ložnici je ${this.g.combat.safeCode} (najdeš ho i v úkolech). Granule a seno jsou ve stodole, voda u domu, kladivo na ponku v kůlně, prkna a šrot se válí po zahradě, polínka naštípeš u špalku. Ve 20:00 se setmí.`,
          `Weapons lie around the garden as always. The code of the gun safe in the bedroom is ${this.g.combat.safeCode} (it is in your objectives too). Pellets and hay are in the barn, water by the house, the hammer on the shed workbench, planks and scrap lie around the garden, split firewood at the chopping block. Night falls at 20:00.`,
        ),
      },
    ]);
    this.state = 'day';
    this.busy = false;
    g.refreshObjective();
    g.save();
  }

  // ------------------------------------------------------------------ rabbits
  alive(): number {
    return this.boxes.filter(Boolean).length;
  }

  private names(): string[] {
    const used = new Set(this.boxes.filter(Boolean).map((r) => r!.name));
    const pool = NAMES[getLang() === 'en' ? 'en' : 'cs'].filter((n) => !used.has(n));
    return pool.length ? pool : [L('Ušák', 'Bunny')];
  }

  private feedAll(): void {
    const inv = this.g.state.inventory;
    let fed = 0;
    let short = 0;
    for (const r of this.boxes) {
      if (!r || r.fed) continue;
      const id = FEED_PRIORITY.find((k) => inv.count(k) > 0);
      if (!id) {
        short++;
        continue;
      }
      inv.remove(id, 1);
      r.fed = true;
      fed++;
    }
    if (fed) this.g.sfx('pour_feed');
    if (short) events.emit('toast', { text: L(`Na ${short} králík${short > 1 ? 'y' : 'a'} nezbylo krmivo – seno a granule jsou ve stodole, zelenina na záhonech.`, `No feed left for ${short} rabbit${short > 1 ? 's' : ''} – hay and pellets are in the barn, greens in the beds.`), kind: 'bad' });
    this.changed();
  }

  private waterAll(): void {
    if (!this.boxes.some((r) => r && !r.watered)) return;
    if (!this.g.state.inventory.remove('water', 1)) {
      events.emit('toast', { text: L('Nemáš vodu – natoč ji u kohoutku na boku domu.', 'No water – fill the bucket at the tap by the house.'), kind: 'bad' });
      return;
    }
    for (const r of this.boxes) if (r) r.watered = true;
    this.g.sfx('pour_feed', { pitch: 1.4 });
    this.changed();
  }

  private hasHammer(): boolean {
    return this.g.state.inventory.count('hammer') > 0 || this.g.combat.owned.includes('hammer' as WeaponId);
  }

  private fixCost(): string {
    return L(`prkno +${PLANK_FIX} %, polínko +${WOOD_FIX} %`, `plank +${PLANK_FIX}%, firewood +${WOOD_FIX}%`);
  }

  /** nail planks (or firewood) onto the fence gap / the hutch */
  repair(what: 'fence' | 'hutch'): void {
    const inv = this.g.state.inventory;
    if (!this.hasHammer()) {
      events.emit('toast', { text: L('Potřebuješ kladivo – leží na ponku v kůlně.', 'You need the hammer – it is on the shed workbench.'), kind: 'bad' });
      return;
    }
    const cur = what === 'fence' ? this.fenceHp : this.hutchHp;
    if (cur >= 100) return;
    let add = 0;
    if (inv.remove('plank', 1)) add = PLANK_FIX;
    else if (inv.remove('firewood', 1)) add = WOOD_FIX;
    else {
      events.emit('toast', { text: L('Nemáš prkna ani polínka – prkna se válí po zahradě (haraburdí), polínka naštípeš u špalku.', 'No planks or firewood – planks lie around the garden (junk), split firewood at the chopping block.'), kind: 'bad' });
      return;
    }
    const v = Math.min(100, cur + add);
    if (what === 'fence') {
      this.fenceHp = v;
      this.placeBoards();
    } else this.hutchHp = v;
    this.g.sfx('hammer');
    this.g.shake(0.05);
    events.emit('toast', { text: `${what === 'fence' ? L('Plot', 'Fence') : L('Králíkárna', 'Hutch')}: ${Math.round(v)} %`, kind: 'good' });
    this.changed();
  }

  private changed(): void {
    this.syncVisuals();
    this.g.hud.refresh();
    this.g.refreshObjective();
  }

  openPanel(): void {
    this.g.sfx('ui_open');
    this.g.hud.openCustom('surv', (el) => this.render(el));
  }

  private render(el: HTMLDivElement): void {
    const g = this.g;
    const h2 = h('h2', '', `🐇 ${L('Králíkárna', 'Hutch')} `, el);
    h('span', 'sub', `· ${L('den', 'day')} ${this.night} · ${L('přežito nocí', 'nights survived')}: ${this.survived}`, h2);
    const grid = h('div', 'grid', undefined, el);
    const card = (i: number) => {
      const r = this.boxes[i];
      const c = h('div', `sbox${r ? '' : ' dead'}`, undefined, grid);
      h('small', '', `Box ${i + 1}`, c).style.cssText = 'display:block;color:var(--ink-dim)';
      if (!r) {
        h('b', '', L('✖ prázdný', '✖ empty'), c);
        return;
      }
      h('b', '', r.name, c);
      h('div', '', breedName(BREEDS[r.breed]).replace(/\s*\(.*\)\s*/, ''), c).style.color = 'var(--ink-dim)';
      h('div', '', `${r.fed ? '🍽️' : '⭕'} ${r.watered ? '💧' : '⭕'}${r.hunger ? ` · ${L('hladový', 'hungry')} ⚠` : ''}`, c);
    };
    h('div', 'tier', L('Horní patro', 'Upper tier'), grid);
    for (let i = 3; i < 6; i++) card(i);
    h('div', 'tier', L('Spodní patro', 'Lower tier'), grid);
    for (let i = 0; i < 3; i++) card(i);
    const bars = h('div', 'bars', undefined, el);
    const bar = (label: string, v: number) => {
      h('span', '', label, bars);
      const b = h('div', 'bar', undefined, bars);
      const f = h('i', '', undefined, b);
      f.style.width = `${v}%`;
      f.style.background = v > 60 ? 'var(--good)' : v > 30 ? '#f0c020' : 'var(--bad)';
      h('b', '', `${Math.round(v)} %`, bars);
    };
    bar(L('Králíkárna', 'Hutch'), this.hutchHp);
    bar(`${L('Plot', 'Fence')} (${L(this.S.cs, this.S.en)})`, this.fenceHp);
    const inv = g.state.inventory;
    const feed = FEED_PRIORITY.reduce((s, k) => s + inv.count(k), 0);
    h('p', 'small', `${L('Krmivo v batohu', 'Feed in your bag')}: ${feed} · ${L('voda', 'water')}: ${inv.count('water')} · ${L('prkna', 'planks')}: ${inv.count('plank')} · ${L('polínka', 'firewood')}: ${inv.count('firewood')} · ${L('kladivo', 'hammer')}: ${this.hasHammer() ? '✔' : '✖'}`, el);
    const acts = h('div', 'acts', undefined, el);
    const hungry = this.boxes.filter((r) => r && !r.fed).length;
    const fb = h('button', hungry ? 'primary' : '', `🍽️ ${L('Nakrmit všechny', 'Feed them all')} (${hungry}× ${L('krmivo', 'feed')})`, acts);
    fb.disabled = !hungry;
    fb.onclick = () => this.feedAll();
    if (!g.gear.flags.autowater) {
      const thirsty = this.boxes.some((r) => r && !r.watered);
      const wb = h('button', thirsty ? 'primary' : '', `💧 ${L('Napojit všechny (1× voda)', 'Water them all (1× water)')}`, acts);
      wb.disabled = !thirsty;
      wb.onclick = () => this.waterAll();
    }
    const rb = h('button', '', `🔨 ${L('Opravit králíkárnu', 'Fix the hutch')} (${this.fixCost()})`, acts);
    rb.disabled = this.hutchHp >= 100;
    rb.onclick = () => this.repair('hutch');
    h(
      'p',
      'small',
      L(
        `Krmivo: 1 kus (seno, pampeliška, mrkev, kapusta nebo granule) na králíka a den. Bez krmiva 2 dny = uhyne. Plot zpevníš přímo u díry na ${this.S.cs}m plotě (značka na mapě). Za každé 3 přežité noci ti soused přiveze králíka do prázdného boxu.`,
        `Feed: 1 piece (hay, dandelion, carrot, kale or pellets) per rabbit and day. 2 days without feed = it dies. Reinforce the fence right at the gap in the ${this.S.en} fence (marked on the map). For every 3 nights survived the neighbour brings a rabbit into an empty box.`,
      ),
      el,
    );
    h('button', '', L('Zavřít', 'Close'), el).onclick = () => g.hud.closeWindow();
  }

  private openWait(): void {
    const warnings = this.warnings();
    this.g.hud.openCustom('surv', (el) => {
      h('h2', '', `🌙 ${L('Počkat na setmění?', 'Wait for nightfall?')}`, el);
      h('p', 'small', L('Noc začne hned. Mutant přijde k plotu – buď připravená.', 'The night begins right away. The mutant will come to the fence – be ready.'), el);
      if (warnings.length) {
        h('p', 'warn', L('Ještě není vše hotovo:', 'Not everything is done yet:'), el);
        const ul = h('ul', '', undefined, el);
        for (const w of warnings) h('li', '', w, ul);
      } else h('p', 'ok', L('Všechno je připravené.', 'Everything is ready.'), el);
      const acts = h('div', 'acts', undefined, el);
      h('button', 'primary', `🌙 ${L('Ať přijde noc', 'Let the night come')}`, acts).onclick = () => {
        this.g.hud.closeWindow();
        void this.startNight();
      };
      h('button', '', L('Ještě ne', 'Not yet'), acts).onclick = () => this.g.hud.closeWindow();
    });
  }

  private warnings(): string[] {
    const w: string[] = [];
    const hungry = this.boxes.filter((r) => r && !r.fed);
    if (hungry.length) w.push(L(`Nenakrmení králíci: ${hungry.map((r) => r!.name).join(', ')}`, `Unfed rabbits: ${hungry.map((r) => r!.name).join(', ')}`));
    if (this.boxes.some((r) => r && !r.watered)) w.push(L('Králíci nemají vodu.', 'The rabbits have no water.'));
    if (this.fenceHp < 100) w.push(L(`Plot (${this.S.cs}) jen ${Math.round(this.fenceHp)} %.`, `Fence (${this.S.en}) only ${Math.round(this.fenceHp)}%.`));
    if (this.hutchHp < 100) w.push(L(`Králíkárna jen ${Math.round(this.hutchHp)} %.`, `Hutch only ${Math.round(this.hutchHp)}%.`));
    if (this.g.combat.hp < 60) w.push(L(`Máš jen ${Math.round(this.g.combat.hp)} HP – najez se nebo se vylečl.`, `You only have ${Math.round(this.g.combat.hp)} HP – eat or heal.`));
    return w;
  }

  // ------------------------------------------------------------------ night
  private boost(): number {
    return 0.25 * (this.night - 1);
  }

  async startNight(): Promise<void> {
    const g = this.g;
    if (this.state !== 'day') return;
    this.state = 'night';
    this.busy = true;
    g.hud.closeWindow();
    this.fleeing = false;
    this.insideT = 0;
    this.lostTonight = 0;
    this.track.clear();
    this.nightT = 0;
    this.nightLen = g.tester ? 45 : Math.min(180, 90 + 10 * this.night);
    const breed = BREEDS[this.mutant.breed];
    await g.fade(() => {
      g.state.phase = 'boss';
      g.setTimeOfDay('night');
      g.finale.ensureFlashlight();
      const at = this.pt('spawn');
      const boss = g.finale.spawnArenaMutant(breed, this.boost(), at);
      boss.yaw = Math.atan2(-this.S.ox, -this.S.oz);
      boss.vis.root.rotation.y = boss.yaw;
      boss.roam = true;
      // from the 4th night it brings company
      const extra = Math.min(3, Math.floor((this.night - 2) / 2));
      for (let i = 0; i < extra; i++) {
        const side = new THREE.Vector3(-this.S.oz, 0, this.S.ox).multiplyScalar((i - (extra - 1) / 2) * 3.2);
        g.finale.spawnExtra(1, at.clone().add(side).addScaledVector(new THREE.Vector3(this.S.ox, 0, this.S.oz), 2)).roam = true;
      }
      const name = breedName(breed).replace(/\s*\(.*\)\s*/, '').toUpperCase();
      g.combat.showBoss(true, `${L('MUTANT', 'MUTANT')} · ${name}${this.mutant.nights ? ` · ${L('NOC', 'NIGHT')} ${this.mutant.nights + 1}` : ''}`, L(breed.boss.traitCs, breed.boss.traitEn));
      g.music('tension');
    }, 600);
    g.sfx('mutant_roar', { volume: 0.8, pitch: 0.8 });
    g.shake(0.3);
    events.emit('toast', {
      text: this.mutant.nights
        ? L(`🌙 Noc ${this.night}: mutant je zpátky – silnější! Slyšíš ho u ${this.S.cs}ho plotu.`, `🌙 Night ${this.night}: the mutant is back – stronger! You hear it at the ${this.S.en} fence.`)
        : L(`🌙 Noc ${this.night}: u ${this.S.cs}ho plotu něco řve!`, `🌙 Night ${this.night}: something roars at the ${this.S.en} fence!`),
      kind: 'bad',
    });
    g.finale.startFight();
    g.combat.dmgTaken = 0;
    this.busy = false;
    g.refreshObjective();
  }

  /** the AI target of every enemy: the fence from outside, the hutch when she is away, her when close */
  private steer(dt: number): void {
    const g = this.g;
    const p = g.player.pos;
    const list = g.combat.enemies;
    list.forEach((e, idx) => {
      if (!e.alive) {
        e.raid = null;
        return;
      }
      let m = this.track.get(e);
      if (!m) {
        m = { hp: e.hp, hitT: 0, kind: 'fence', col: idx % 3, goal: true };
        this.track.set(e, m);
        e.onRaid = (b, d, there) => this.onRaid(b, d, there);
        e.roam = true;
      }
      // her hits make it turn on her (Max biting it far from her does not)
      if (e.hp < m.hp - 0.01 && e.pos.distanceTo(p) < 25) m.hitT = 4;
      m.hp = e.hp;
      m.hitT -= dt;
      const out = this.outside(e.pos);
      if (this.fleeing && e.tier === 0) {
        m.kind = 'flee';
        const goal = out ? this.pt('far') : this.pt('in');
        e.raid = out ? goal : route(e.pos, goal, e.radius * 0.8 + 0.4);
        m.goal = e.raid === goal;
        e.raidReach = m.goal ? 1 : 0.5;
        return;
      }
      if (out) {
        m.kind = 'fence';
        e.raid = this.pt('out');
        e.raidReach = 0.9;
        m.goal = true;
        return;
      }
      const dp = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (this.alive() > 0 && m.hitT <= 0 && dp > 7 && !g.player.dead) {
        m.kind = 'hutch';
        const R = HUTCH_RECT;
        const dx = Math.max(R.x1 - e.pos.x, 0, e.pos.x - R.x2);
        const dz = Math.max(R.z1 - e.pos.z, 0, e.pos.z - R.z2);
        if (Math.hypot(dx, dz) < e.radius * 0.8 + 0.6) {
          // at the hutch: gnaw the box column nearest to it
          m.col = Math.max(0, Math.min(2, Math.round((e.pos.z - LAYOUT.hutch.z) / HUTCH.boxW) + 1));
          // face the nearest point of the hutch and stay there
          e.raid = new THREE.Vector3(Math.max(R.x1, Math.min(R.x2, e.pos.x)), 0, Math.max(R.z1, Math.min(R.z2, e.pos.z)));
          m.goal = true;
          e.raidReach = e.radius * 0.8 + 0.9;
          return;
        }
        // in front of the doors
        const hp = hutchPoint((m.col - 1) * HUTCH.boxW, HUTCH.depth / 2 + e.radius * 0.8 + 0.4);
        const goal = new THREE.Vector3(hp.x, 0, hp.z);
        const next = route(e.pos, goal, e.radius * 0.8 + 0.4);
        e.raid = next;
        m.goal = false;
        e.raidReach = next === goal ? 0.3 : 0.5;
      } else e.raid = null;
    });
  }

  private onRaid(e: Boss, dt: number, there: boolean): void {
    const m = this.track.get(e);
    if (!m || !there || !m.goal || this.state !== 'night') return;
    const rate = GNAW[e.tier] * e.breed.boss.damage * (1 + 0.15 * this.boost());
    if (m.kind === 'fence') {
      if (this.fenceHp > 0) {
        this.fenceHp = Math.max(0, this.fenceHp - rate * dt);
        if (Math.random() < dt * 2) this.g.sfx('wood_split', { volume: 0.5, pitch: 0.7 + Math.random() * 0.3 });
        const n = Math.ceil(this.fenceHp / 25);
        this.boards.children.forEach((b, i) => (b.visible = i < n));
        if (this.fenceHp <= 0) {
          this.g.sfx('bone_crack', { volume: 1, pitch: 0.6 });
          this.g.sfx('mutant_roar', { volume: 1 });
          this.g.shake(0.5);
          events.emit('toast', { text: L(`Mutant prorazil ${this.S.cs} plot!`, `The mutant broke through the ${this.S.en} fence!`), kind: 'bad' });
        }
      } else {
        // through the gap
        const ip = this.pt('in');
        e.teleport(ip.x + (Math.random() - 0.5) * 1.5, ip.z + (Math.random() - 0.5) * 1.5);
        e.takeKnock(new THREE.Vector3(-this.S.ox, 0, -this.S.oz), 3);
      }
    } else if (m.kind === 'hutch') {
      this.hutchHp = Math.max(0, this.hutchHp - rate * dt);
      if (Math.random() < dt * 1.5) this.g.sfx('rabbit_squeak', { pitch: 1.5, volume: 0.5 });
      if (this.hutchHp <= 0) this.eat(m.col);
    } else if (m.kind === 'flee') {
      if (!this.outside(e.pos)) {
        const op = this.pt('out');
        e.teleport(op.x, op.z);
      } else void this.endNight('fled');
    }
  }

  /** a box breaks: the rabbit in it is eaten */
  private eat(col: number): void {
    const order = [col, col + 3, 0, 1, 2, 3, 4, 5];
    const i = order.find((k) => this.boxes[k]);
    if (i === undefined) return;
    const r = this.boxes[i]!;
    this.boxes[i] = null;
    this.lost++;
    this.lostTonight++;
    this.hutchHp = HUTCH_AFTER;
    const at = this.g.research.hutch.boxAnchors[i]?.clone() ?? new THREE.Vector3(HUTCH.x, 0.8, HUTCH.z);
    this.g.combat.gore.spray(at.setY(at.y + 0.4), new THREE.Vector3(0, 1, 0), 60, 4, 1);
    this.g.sfx('rabbit_squeak', { pitch: 1.8, volume: 1 });
    this.g.sfx('splat', { volume: 1 });
    this.g.shake(0.25);
    this.syncVisuals();
    const left = this.alive();
    events.emit('toast', { text: left ? L(`💀 Mutant sežral králíka ${r.name}! Zbývá ${left}.`, `💀 The mutant ate ${r.name}! ${left} left.`) : L(`💀 Mutant sežral posledního králíka – ${r.name}.`, `💀 The mutant ate the last rabbit – ${r.name}.`), kind: 'bad' });
    if (!left) this.gameOver('rabbits');
  }

  update(dt: number, blocked: boolean): void {
    this.updateRabbits(dt);
    const g = this.g;
    if (this.state === 'day' && !this.busy) {
      // hunger and cold kill in this mode
      if (g.combat.hp <= 0 && !g.player.dead) {
        g.player.dead = true;
        g.sfx('player_death');
        this.gameOver(g.vitals.food <= 0 ? 'hunger' : 'cold');
        return;
      }
      const hr = g.env.hour;
      if (hr >= 18 && !this.warned.dusk) {
        this.warned.dusk = true;
        events.emit('toast', { text: L('🌇 Je 18:00 – za dvě hodiny se setmí. Dokonči přípravy!', '🌇 It is 18:00 – night falls in two hours. Finish your preparations!'), kind: 'info' });
      }
      if (hr >= 19.5 && !this.warned.late) {
        this.warned.late = true;
        events.emit('toast', { text: L('🌒 Za půl hodiny je tma. Mutant se blíží…', '🌒 Dark in half an hour. The mutant is coming…'), kind: 'bad' });
        g.sfx('mutant_growl', { volume: 0.4, pitch: 0.7 });
      }
      if (g.env.late && !g.dialog.open) void this.startNight();
    }
    if (this.state === 'night' && !this.busy) {
      this.steer(dt);
      if (!blocked && g.combat.active && !g.player.dead) {
        this.nightT += dt;
        // the first night it only tests her: it runs off after a while or when hurt
        if (this.night === 1 && !this.fleeing) {
          const giant = g.combat.enemies.find((e) => e.tier === 0 && e.alive);
          const inside = giant && !this.outside(giant.pos);
          if (giant && ((inside && (this.insideT += dt) > 30) || giant.hp < giant.maxHp * 0.55)) {
            this.fleeing = true;
            g.sfx('mutant_roar', { pitch: 1.3, volume: 1 });
            events.emit('toast', { text: L('Mutant zakvílel a dává se na útěk!', 'The mutant howls and turns to run!'), kind: 'good' });
          }
        }
        if (this.nightT >= this.nightLen) void this.endNight('dawn');
      }
    }
  }

  /** the night ends: dawn, the mutant fled, or it was killed with its whole brood */
  async endNight(kind: 'dawn' | 'fled' | 'killed'): Promise<void> {
    const g = this.g;
    if (this.state !== 'night') return;
    this.state = 'dawn';
    this.busy = true;
    const c = g.combat;
    const giantAlive = kind !== 'killed' && (kind === 'fled' || c.enemies.some((e) => e.alive && e.tier === 0));
    c.active = false;
    c.showBoss(false);
    for (const e of c.enemies) e.raid = null;
    if (kind === 'killed') {
      g.music(null);
      g.sfx('victory_sting');
      await new Promise((r) => setTimeout(r, 1800));
    }
    const head =
      kind === 'killed'
        ? L(`Mutant je mrtvý i s celým potomstvem! Do rána je klid.`, `The mutant is dead with its whole brood! Peace until morning.`)
        : kind === 'fled'
          ? L('Mutant utekl zpátky do lesa. Ale vrátí se…', 'The mutant fled back into the forest. But it will be back…')
          : L('Rozednívá se. Mutant se stáhl zpátky do lesa – vrátí se silnější.', 'Dawn breaks. The mutant has withdrawn into the forest – it will come back stronger.');
    await g.say([{ who: 'narrator', name: L(`Noc ${this.night}`, `Night ${this.night}`), text: head }]);
    let lines: Line[] = [];
    await g.fade(() => {
      g.finale.clearFight();
      g.setTimeOfDay('day');
      g.rig.lockRotate = false;
      g.rig.lockZoom = false;
      g.state.phase = 'raise';
      lines = this.morning(kind, giantAlive);
    }, 1200);
    g.music('garden');
    this.state = 'day';
    await g.say(lines);
    this.busy = false;
    g.refreshObjective();
    g.save();
  }

  /** bookkeeping of a new morning; returns the report */
  private morning(kind: 'dawn' | 'fled' | 'killed', giantAlive: boolean): Line[] {
    const g = this.g;
    const A = g.achievements;
    const out: string[] = [];
    this.survived++;
    if (this.lostTonight === 0) this.safeStreak++;
    else this.safeStreak = 0;
    if (kind === 'killed') {
      this.kills++;
      A.unlock('survkill');
    }
    A.unlock('surv1');
    if (this.survived >= 5) A.unlock('surv5');
    if (this.survived >= 10) A.unlock('surv10');
    if (this.safeStreak >= 3) A.unlock('survsafe');
    const nights = this.lostTonight ? L(`Přišla jsi o ${this.lostTonight} králík${this.lostTonight > 1 ? 'y' : 'a'}.`, `You lost ${this.lostTonight} rabbit${this.lostTonight > 1 ? 's' : ''}.`) : L('Všichni králíci přežili.', 'All the rabbits made it.');
    // the mutant of tomorrow
    if (giantAlive) this.mutant.nights++;
    else {
      const k = this.kills;
      this.mutant = { breed: k < MUTANTS.length ? MUTANTS[k] : MUTANTS[Math.floor(this.rand() * MUTANTS.length)], nights: 0 };
    }
    this.night++;
    // rabbits: feed of the past day
    for (let i = 0; i < BOXES; i++) {
      const r = this.boxes[i];
      if (!r) continue;
      if (r.fed) r.hunger = 0;
      else if (++r.hunger >= 2) {
        this.boxes[i] = null;
        this.lost++;
        out.push(L(`💀 ${r.name} uhynul hlady.`, `💀 ${r.name} died of hunger.`));
        continue;
      } else out.push(L(`⚠ ${r.name} včera nedostal žrát – dnes ho nakrm, jinak uhyne.`, `⚠ ${r.name} got no feed yesterday – feed it today or it dies.`));
      r.fed = false;
      r.watered = !!g.gear.flags.autowater;
    }
    // the neighbour: a rabbit for every 3 nights, ammo every other morning (and after a kill)
    if (this.survived % 3 === 0) {
      const i = this.boxes.findIndex((b) => !b);
      if (i >= 0) {
        const name = this.names()[0];
        this.boxes[i] = { name, breed: BREED_MIX[Math.floor(this.rand() * BREED_MIX.length)], fed: false, watered: !!g.gear.flags.autowater, hunger: 0 };
        g.research.hutch.doors[i].rotation.y = 0;
        out.push(L(`🐇 Soused ti přinesl nového králíka – ${name} je v boxu ${i + 1}.`, `🐇 The neighbour brought you a new rabbit – ${name} is in box ${i + 1}.`));
      }
    }
    if (this.survived % 2 === 1 || kind === 'killed') out.push(this.parcel(kind === 'killed'));
    // tomorrow's weak spot
    this.side = (this.side + 1 + Math.floor(this.rand() * 2)) % SIDES.length;
    this.fenceHp = FENCE_START;
    this.warned = { dusk: false, late: false };
    this.placeBoards();
    out.push(
      L(
        `Na ${this.S.cs}m plotě jsou čerstvé stopy drápů – tam se dnes v noci pokusí dostat. Zpevni ho (${Math.round(this.fenceHp)} %).`,
        `Fresh claw marks on the ${this.S.en} fence – that is where it will try tonight. Reinforce it (${Math.round(this.fenceHp)}%).`,
      ),
    );
    g.gear.refillLine();
    g.nature.newDay();
    g.research.spawnSessionFood();
    g.nextMorning(this.survived);
    this.syncVisuals();
    const res: Line[] = [
      {
        who: 'narrator',
        name: L(`Den ${this.night}`, `Day ${this.night}`),
        text: L(`Přežila jsi ${this.survived}. noc. ${nights} V králíkárně: ${this.alive()}/${BOXES}.`, `You survived night ${this.survived}. ${nights} In the hutch: ${this.alive()}/${BOXES}.`),
      },
    ];
    for (let i = 0; i < out.length; i += 3) res.push({ who: 'narrator', name: L('Ráno', 'Morning'), text: out.slice(i, i + 3).join('\n') });
    if (!this.alive()) setTimeout(() => this.gameOver('rabbits'), 300);
    return res;
  }

  /** a small ammo parcel on the doorstep, for the guns she has (or shells) */
  private parcel(big: boolean): string {
    const g = this.g;
    const owned = g.combat.owned;
    const opts: { id: string; n: number }[] = [];
    if (owned.includes('shotgun')) opts.push({ id: 'shells', n: 4 });
    if (owned.includes('pistol')) opts.push({ id: 'ammo9', n: 9 });
    if (owned.includes('vz58')) opts.push({ id: 'ammo762', n: 10 });
    if (owned.includes('bow')) opts.push({ id: 'arrow', n: 5 });
    if (!opts.length) opts.push({ id: 'shells', n: 4 }, { id: 'ammo9', n: 9 });
    const o = opts[Math.floor(this.rand() * opts.length)];
    const n = big ? Math.round(o.n * 1.5) : o.n;
    const name = ITEMS[o.id] ? t(ITEMS[o.id].name) : o.id;
    const dropped = g.gear.giveOrDrop(o.id, n);
    let s = L(`📦 Soused ti nechal na zápraží balíček: ${n}× ${name}.`, `📦 The neighbour left a parcel on the doorstep: ${n}× ${name}.`);
    if (big) {
      g.gear.giveOrDrop('goulash', 1);
      s += L(' A hrnec guláše – za toho mutanta!', ' And a pot of goulash – for that mutant!');
    }
    if (dropped) s += L(' (Část se nevešla – leží na zemi.)', ' (Some did not fit – it is on the ground.)');
    return s;
  }

  onDeath(): void {
    this.gameOver('killed');
  }

  // ------------------------------------------------------------------ game over + records
  private gameOver(reason: 'killed' | 'rabbits' | 'hunger' | 'cold'): void {
    const g = this.g;
    if (this.state === 'over') return;
    this.state = 'over';
    this.busy = true;
    g.state.phase = 'results';
    localStorage.removeItem(saveKey(g.mode)); // the run is over – nothing to continue
    const entry: SurvEntry = { n: this.survived, r: this.alive(), k: this.kills, d: new Date().toISOString().slice(0, 10), name: g.state.playerName };
    const list = [...this.best, entry].sort((a, b) => b.n - a.n || b.r - a.r || b.k - a.k).slice(0, 10);
    this.best = list;
    this.lastRank = list.indexOf(entry);
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(list));
    } catch {
      /* storage full */
    }
    g.music('tension');
    const why = {
      killed: L('Mutant tě dostal.', 'The mutant got you.'),
      rabbits: L('Mutant sežral všechny králíky.', 'The mutant ate all the rabbits.'),
      hunger: L('Umřela jsi hlady.', 'You starved to death.'),
      cold: L('Umrzla jsi.', 'You froze to death.'),
    }[reason];
    setTimeout(() => {
      g.combat.active = false;
      g.combat.showBoss(false);
      g.hud.openCustom(
        'surv surv-res',
        (el) => {
          const t2 = h('h2', '', L('Konec', 'Game over'), el);
          t2.style.cssText = 'justify-content:center;color:var(--bad)';
          h('div', 'small', why, el);
          h('div', 'big', `🌙 ${this.survived}`, el);
          h('div', 'small', `${L('přežitých nocí', 'nights survived')} · ${L('zabití mutanti', 'mutants killed')}: ${this.kills} · ${L('ztracení králíci', 'rabbits lost')}: ${this.lost}`, el);
          if (this.lastRank === 0 && this.survived > 0) h('div', 'ok', L('Nový rekord!', 'New record!'), el).style.margin = '6px 0';
          this.renderTable(el, this.lastRank, 5);
          const b = h('div', 'btns', undefined, el);
          h('button', 'primary', `🏠 ${L('Hlavní menu (nová hra)', 'Main menu (new game)')}`, b).onclick = () => location.reload();
        },
        false,
      );
    }, 1600);
  }

  private renderTable(parent: HTMLElement, me: number, max: number): void {
    if (!this.best.length) {
      h('div', 'small', L('Zatím žádný záznam – buď první!', 'No records yet – be the first!'), parent);
      return;
    }
    const tb = h('table', 'best', undefined, parent);
    this.best.slice(0, max).forEach((e, i) => {
      const r = h('tr', i === me ? 'me' : '', undefined, tb);
      h('td', '', `${i + 1}.`, r);
      h('td', 'n', `🌙 ${e.n}`, r);
      h('td', '', `🐇 ${e.r}`, r);
      h('td', '', `☠ ${e.k}`, r);
      h('td', '', e.name, r);
      h('td', '', e.d.split('-').reverse().join('. '), r).style.cssText = 'font-size:11px;color:var(--ink-dim);white-space:nowrap';
    });
  }

  // ------------------------------------------------------------------ visuals
  syncVisuals(): void {
    const hutch = this.g.research.hutch;
    for (let i = 0; i < BOXES; i++) {
      const r = this.boxes[i];
      if (r && !this.vis[i]) {
        const v = makeRabbit(r.breed, this.nextIdx++ * 13);
        v.setGrowth(0.95);
        const w = this.walk[i];
        hutch.boxPoint(i, 0, 0, w.pos);
        w.target.copy(w.pos);
        v.root.position.copy(w.pos);
        this.g.scene.add(v.root);
        this.vis[i] = v;
        hutch.doors[i].rotation.y = 0;
      } else if (!r && this.vis[i]) {
        this.vis[i]!.root.removeFromParent();
        this.vis[i] = null;
        hutch.doors[i].rotation.y = -1.4;
      }
      if (r) {
        if (this.g.gear.flags.autowater) r.watered = true;
        hutch.setBoxState(i, { food: r.fed, water: r.watered, dirty: false });
      } else hutch.setBoxState(i, { food: false, water: false, dirty: false });
    }
  }

  private updateRabbits(dt: number): void {
    const hutch = this.g.research.hutch;
    for (let i = 0; i < BOXES; i++) {
      const v = this.vis[i];
      const r = this.boxes[i];
      if (!v || !r) continue;
      const s = this.walk[i];
      s.wait -= dt;
      // scared and huddled in the back while a mutant is around
      const scared = this.state === 'night';
      if (s.wait <= 0) {
        s.wait = scared ? 0.4 + this.rand() * 0.6 : 1.5 + this.rand() * 3.5;
        if (scared) hutch.boxPoint(i, (this.rand() - 0.5) * 0.7, -0.3, s.target);
        else if (r.fed && this.rand() < 0.35) hutch.boxPoint(i, 0.38, 0.2, s.target);
        else hutch.boxPoint(i, (this.rand() - 0.5) * 0.7, (this.rand() - 0.5) * 0.4, s.target);
      }
      const dx = s.target.x - s.pos.x;
      const dz = s.target.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      let speed = 0;
      if (d > 0.05) {
        const step = Math.min(d, dt * (scared ? 1.6 : 0.8));
        s.pos.x += (dx / d) * step;
        s.pos.z += (dz / d) * step;
        speed = 0.6;
        s.yaw = Math.atan2(dx, dz);
      }
      v.root.position.copy(s.pos);
      v.root.rotation.y = s.yaw;
      v.update(dt, { speed, eating: d <= 0.05 && r.fed && !scared });
    }
  }

  // ------------------------------------------------------------------ hud
  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    const g = this.g;
    if (this.state === 'intro') return { title: L('Přežití', 'Survival'), text: L('Přečti si pravidla', 'Read the rules'), list: [] };
    if (this.state === 'over') return { title: L('Přežití', 'Survival'), text: L(`Konec – přežito nocí: ${this.survived}`, `Game over – nights survived: ${this.survived}`), list: [] };
    if (this.state === 'night' || this.state === 'dawn') {
      const left = Math.max(0, this.nightLen - this.nightT);
      const list = [
        { text: `🐇 ${L('Králíci', 'Rabbits')}: ${this.alive()}/${BOXES}`, done: this.lostTonight === 0 },
        { text: this.fenceHp > 0 ? `${L('Plot', 'Fence')}: ${Math.round(this.fenceHp)} %` : L('Plot je prolomený!', 'The fence is broken!'), done: this.fenceHp > 0 },
        { text: `${L('Králíkárna', 'Hutch')}: ${Math.round(this.hutchHp)} %`, done: this.hutchHp > 30 },
        { text: `${L('Mutantů naživu', 'Mutants alive')}: ${g.combat.alive.length}`, done: false },
      ];
      if (this.night === 1) list.push({ text: L('Zažeň ho – první noc uteče', 'Drive it off – the first night it runs'), done: this.fleeing });
      return { title: `🌙 ${L('Noc', 'Night')} ${this.night}`, text: `🌅 ${L('Do svítání', 'Until dawn')} ${fmt(left)}`, list };
    }
    const rs = this.boxes.filter((r): r is SRabbit => !!r);
    const list: { text: string; done: boolean }[] = [
      { text: `${L('Nakrmit králíky', 'Feed the rabbits')} ${rs.filter((r) => r.fed).length}/${rs.length}`, done: rs.every((r) => r.fed) },
    ];
    if (!g.gear.flags.autowater) list.push({ text: `${L('Napojit', 'Water')} ${rs.filter((r) => r.watered).length}/${rs.length}`, done: rs.every((r) => r.watered) });
    list.push(
      { text: `${L('Zpevnit plot', 'Reinforce the fence')} (${L(this.S.cs, this.S.en)}) ${Math.round(this.fenceHp)} %`, done: this.fenceHp >= 100 },
      { text: `${L('Králíkárna', 'Hutch')} ${Math.round(this.hutchHp)} %`, done: this.hutchHp >= 100 },
    );
    if (!g.combat.safeOpen) list.push({ text: `${L('Trezor v ložnici – kód', 'Bedroom safe – code')} ${g.combat.safeCode}`, done: false });
    const mb = BREEDS[this.mutant.breed];
    list.push({ text: `${L('Noc', 'Night')} ${this.night}: ${breedName(mb).replace(/\s*\(.*\)\s*/, '')}${this.mutant.nights ? L(' (vrací se silnější)', ' (back, stronger)') : L(' (nový mutant)', ' (a new mutant)')}`, done: false });
    return { title: `🌙 ${L('Přežití', 'Survival')} · ${L('den', 'day')} ${this.night}`, text: `🐇 ${rs.length}/${BOXES} · ${L('přežito nocí', 'nights')}: ${this.survived} · ${L('noc ve 20:00', 'night at 20:00')}`, list };
  }

  markers(): MapMarker[] {
    if (this.state !== 'day' || this.g.state.phase !== 'raise') return [];
    const m: MapMarker[] = [];
    const inv = this.g.state.inventory;
    const rs = this.boxes.filter((r): r is SRabbit => !!r);
    const care = rs.some((r) => !r.fed || !r.watered) || this.hutchHp < 100;
    if (care) m.push({ x: HUTCH.x, z: HUTCH.z, k: 'goal', big: true });
    if (rs.some((r) => !r.fed) && FEED_PRIORITY.every((k) => inv.count(k) === 0)) m.push({ x: FEED_SPOTS.sack.x, z: FEED_SPOTS.sack.z, k: 'pellets' });
    if (rs.some((r) => !r.watered) && inv.count('water') === 0) m.push({ x: FEED_SPOTS.tap.x, z: FEED_SPOTS.tap.z, k: 'water' });
    if (this.fenceHp < 100) {
      const ip = this.pt('in');
      m.push({ x: ip.x, z: ip.z, k: 'goal', big: true });
    }
    if (!this.g.combat.safeOpen) m.push({ x: HOUSE_SPOTS.safe.x, z: HOUSE_SPOTS.safe.z, k: 'goal' });
    m.push({ x: FEED_SPOTS.bed.x, z: FEED_SPOTS.bed.z, k: 'sleep' });
    return m;
  }

  // ------------------------------------------------------------------ save
  serialize(): object {
    return {
      boxes: this.boxes,
      night: this.night,
      survived: this.survived,
      hutchHp: this.hutchHp,
      fenceHp: this.fenceHp,
      side: this.side,
      mutant: this.mutant,
      kills: this.kills,
      lost: this.lost,
      streak: this.safeStreak,
    };
  }

  restore(d: Partial<{ boxes: (SRabbit | null)[]; night: number; survived: number; hutchHp: number; fenceHp: number; side: number; mutant: Survival['mutant']; kills: number; lost: number; streak: number }>): void {
    const g = this.g;
    this.boxes = new Array(BOXES).fill(null);
    (d.boxes ?? []).slice(0, BOXES).forEach((r, i) => {
      if (r && r.breed in BREEDS) this.boxes[i] = { ...r, hunger: r.hunger ?? 0 };
    });
    this.night = d.night ?? 1;
    this.survived = d.survived ?? 0;
    this.hutchHp = d.hutchHp ?? 100;
    this.fenceHp = d.fenceHp ?? FENCE_START;
    this.side = d.side ?? 0;
    this.mutant = d.mutant && d.mutant.breed in BREEDS ? d.mutant : { breed: MUTANTS[0], nights: 0 };
    this.kills = d.kills ?? 0;
    this.lost = d.lost ?? 0;
    this.safeStreak = d.streak ?? 0;
    this.state = 'day';
    g.hideStoryPickups(true);
    if (!g.research.hutch.built) g.research.restore({ built: true, raising: null, turboLeft: 0, turbo: false, elders: [] });
    g.vitals.floor = 0;
    g.research.spawnSessionFood();
    this.warned = { dusk: g.env.hour >= 18, late: g.env.hour >= 19.5 };
    this.placeBoards();
    this.syncVisuals();
  }

}
