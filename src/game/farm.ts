// Free play: the player's own rabbit farm. No supervisor, no deadline. Six hutch boxes hold single
// rabbits (breeding does and bucks) or weaned litters kept together for fattening. Every night in bed moves the
// farm on by one period (14 days): rabbits grow by the breed's reference curve and the feed they got, does carry
// for 31 days, kits stay with the mother until weaning (30 days). Rabbits can be sold alive, processed at the
// slaughter table (dressing percentage like in the story) or kept for breeding; money buys breeding stock of any
// breed and ammunition. Hunger and cold stay on but never kill (Vitals.floor). Round 20 (Survival merged in): boars,
// stags and badgers fight back, now and then a mutant raids the hutch at night (raids.ts); HP 0 = she passes out
// and wakes up in bed the next morning, 20 % of her money poorer.
import * as THREE from 'three';
import { events } from '../core/events';
import { L, num } from '../core/L';
import { getLang, t } from '../core/i18n';
import { BREED_ORDER, BREEDS, endAge, refWeight, startAge, type BreedData, type BreedId } from '../data/breeds';
import { ITEMS } from '../data/items';
import { makeRabbit, SWATCH, type RabbitVisual } from '../entities/rabbits';
import type { Line } from '../ui/dialog';
import { h } from '../ui/dom';
import { iconEl } from '../ui/icons';
import type { MapMarker } from '../ui/map';
import { breedName, feedName } from '../ui/raisingPanels';
import { outcomeText, processGame, quickOutcome, quickProcessing, setQuickProcessing } from '../ui/processGame';
import { PROP_ZONES } from '../world/garden';
import { HUTCH, hutchPoint } from '../world/hutch';
import { rng } from '../world/lowpoly';
import type { Game } from './game';
import { FEEDS, type FeedId } from './raising';
import { FEED_SPOTS } from './research';
import { Raids } from './raids';

/** days of farm time per night */
export const PERIOD = 14;
const GESTATION = 31;
const WEAN = 30;
const BIRTH_W = 60;
const BOXES = 6;
const START_MONEY = 1500;
const TESTER_MONEY = 20000;
/** live-weight price (CZK per kg) paid by the buyer */
const LIVE_PRICE = 70;
const TABLE = PROP_ZONES.table;

/** game estimates for the farm (not used by the research story): mature weight (g), born per litter,
 *  breeding age (days), price of a breeding rabbit (CZK). Czech Albin has the largest litters. */
const FARM: Record<BreedId, { adult: number; litter: number; mature: number; price: number }> = {
  hyla: { adult: 4600, litter: 9.5, mature: 120, price: 450 },
  nzw: { adult: 4800, litter: 8.5, mature: 130, price: 600 },
  cal: { adult: 4300, litter: 8, mature: 130, price: 650 },
  bo: { adult: 6500, litter: 7.5, mature: 180, price: 900 },
  mb: { adult: 4700, litter: 7.5, mature: 140, price: 700 },
  cs: { adult: 4500, litter: 7, mature: 140, price: 600 },
  bf: { adult: 4200, litter: 8, mature: 130, price: 750 },
  vb: { adult: 4300, litter: 7, mature: 140, price: 700 },
  ca: { adult: 4000, litter: 10.5, mature: 130, price: 650 },
};

/** what the buyer pays for products (CZK per piece) */
const PRODUCTS: { id: string; price: number }[] = [
  { id: 'meat', price: 90 },
  { id: 'skin', price: 60 },
  { id: 'honey', price: 80 },
  { id: 'paw', price: 15 },
];
/** ammunition for hunting */
const AMMO_SHOP: { id: string; n: number; price: number }[] = [
  { id: 'ammo9', n: 17, price: 250 },
  { id: 'ammo762', n: 30, price: 450 },
  { id: 'shells', n: 7, price: 220 },
  { id: 'arrow', n: 10, price: 150 },
];
const NAMES = {
  cs: {
    f: ['Mrkvička', 'Hopsalka', 'Kulička', 'Bambule', 'Pírko', 'Ťapka', 'Vločka', 'Bublina', 'Rozárka', 'Sněhulka', 'Žužu', 'Pecka', 'Ušatka', 'Kopretina', 'Fidorka', 'Bětka', 'Micinka', 'Jahůdka'],
    m: ['Bobek', 'Chlupáč', 'Ušák', 'Fousek', 'Skokan', 'Čumáček', 'Dráček', 'Kapučíno', 'Žolík', 'Ořech', 'Pepík', 'Brambůrek', 'Kokos', 'Karamel', 'Rambo', 'Hugo', 'Lupínek', 'Hopík'],
  },
  en: {
    f: ['Clover', 'Hazel', 'Daisy', 'Pepper', 'Mochi', 'Juniper', 'Bramble', 'Toffee', 'Willow', 'Poppy', 'Maple', 'Luna', 'Rosie', 'Hoppy'],
    m: ['Bobby', 'Thumper', 'Peanut', 'Biscuit', 'Whiskers', 'Nibbles', 'Cocoa', 'Pumpkin', 'Pickle', 'Waffles', 'Rambo', 'Hugo', 'Nugget', 'Pip'],
  },
};
const FEED_ORDER: FeedId[] = ['pellets', 'hay', 'carrot', 'dandelion', 'kale'];

type Sex = 'f' | 'm' | 'mix';

export interface FarmRabbit {
  id: number;
  breed: BreedId;
  name: string;
  /** 1 = a single rabbit; more = a weaned litter kept together */
  count: number;
  sex: Sex;
  /** days */
  age: number;
  /** live weight per head (g) */
  weight: number;
  /** genetic growth potential */
  indiv: number;
  /** feed units given this period */
  fed: Record<FeedId, number>;
  watered: boolean;
  /** periods since the last cleaning */
  dirty: number;
  /** days since a successful mating (pregnant doe) */
  preg: number | null;
  /** mated this period, did not conceive (reported next morning) */
  missed?: boolean;
  /** kits suckling with the doe */
  litter: { count: number; age: number; weight: number } | null;
  /** sire's breed of the current pregnancy / litter (crossbreeding is allowed) */
  sire?: BreedId | null;
}

export interface FarmRecord {
  breed: BreedId;
  name: string;
  live: number;
  carcass: number;
  dp: number;
  day: number;
}

interface Vis {
  key: string;
  list: { vis: RabbitVisual; pos: THREE.Vector3; target: THREE.Vector3; wait: number; yaw: number; kit: boolean }[];
}

type Tab = 'boxes' | 'shop' | 'book';

const css = `
.farm { width:min(1060px, 96vw); }
.farm .tabs { display:flex; gap:6px; margin:0 0 12px; flex-wrap:wrap; }
.farm .tabs button.sel { border-color:var(--accent); color:var(--accent); }
.farm .money { color:var(--accent); font-weight:900; }
.farm .cols { display:grid; grid-template-columns: 0.8fr 1.2fr; gap:16px; }
.farm .hutchgrid { display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; align-content:start; }
.farm .small { font-size:12px; color:var(--ink-dim); }
.farm .foot { display:flex; justify-content:space-between; align-items:center; margin-top:14px; gap:12px; }
.farm .ok { color:var(--good); font-weight:700; } .farm .warn { color:#ffb86b; font-weight:700; }
.farm .tier { grid-column:1 / -1; font-size:11px; text-transform:uppercase; letter-spacing:1px; color:var(--ink-dim); margin-top:4px; }
.farm .fbox { display:flex; flex-direction:column; align-items:flex-start; text-align:left; gap:2px; padding:6px 8px; min-height:78px; line-height:1.15; }
.farm .fbox b { font-size:13px; }
.farm .fbox small { font-size:11px; color:var(--ink-dim); }
.farm .fbox .st { font-size:12px; letter-spacing:1px; }
.farm .fbox.sel { border-color:var(--accent); background:rgba(255,207,74,0.15); box-shadow:0 0 0 1px var(--accent) inset; color:var(--ink); }
.farm .fbox.empty { opacity:.6; }
.farm .det h3 { margin:0 0 6px; font-size:18px; }
.farm .stat { display:grid; grid-template-columns: 1fr auto; gap:3px 16px; font-size:13.5px; margin-bottom:8px; }
.farm .stat b { text-align:right; }
.farm .feedrow { display:flex; gap:6px; flex-wrap:wrap; margin:6px 0 10px; }
.farm .feedbtn { display:flex; gap:6px; align-items:center; padding:5px 8px; font-size:12.5px; }
.farm .feedbtn .ic { width:24px; height:24px; }
.farm .acts { display:flex; gap:6px; flex-wrap:wrap; margin-top:6px; }
.farm .acts button { font-size:13px; padding:6px 10px; }
.farm .bgrid { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }
.farm .bcard2 { border:1px solid var(--line); border-radius:9px; padding:8px 10px; background:rgba(255,255,255,0.04); font-size:12px; }
.farm .bcard2 h4 { margin:0 0 4px; font-size:13.5px; display:flex; gap:6px; align-items:center; }
.farm .bcard2 .sw { width:18px; height:18px; border-radius:50%; border:2px solid rgba(255,255,255,0.5); flex:none; }
.farm .bcard2 .row { display:flex; gap:5px; margin-top:6px; }
.farm .bcard2 button { font-size:12px; padding:4px 8px; flex:1; }
.farm .shoprow { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:4px 0; }
.farm .shoprow button { font-size:12.5px; padding:5px 9px; display:inline-flex; gap:5px; align-items:center; }
.farm .shoprow .ic { width:22px; height:22px; }
.farm h4.sec { margin:12px 0 4px; font-size:12px; text-transform:uppercase; letter-spacing:1px; color:var(--ink-dim); }
.farm table.rec { width:100%; border-collapse:collapse; font-size:12.5px; }
.farm table.rec td, .farm table.rec th { padding:3px 5px; border-bottom:1px solid var(--line); text-align:left; }
.farm table.rec th { font-size:11px; color:var(--ink-dim); text-transform:uppercase; }
.farm .scroll { max-height:46vh; overflow:auto; padding-right:4px; }
.farm .bar { height:9px; border-radius:5px; background:rgba(255,255,255,0.1); overflow:hidden; margin:2px 0 2px; }
.farm .bar i { display:block; height:100%; background:var(--good); }
.farmstart { width:min(980px, 96vw); }
`;

function emptyFed(): Record<FeedId, number> {
  return { pellets: 0, hay: 0, carrot: 0, dandelion: 0, kale: 0, turbo: 0 };
}

/** reference live weight at any age: suckling kits → the study curve → towards the mature weight */
export function weightAt(b: BreedData, age: number): number {
  const a0 = startAge(b);
  const a1 = endAge(b);
  if (age <= 0) return BIRTH_W;
  if (age < a0) return BIRTH_W + ((refWeight(b, a0) - BIRTH_W) * age) / a0;
  if (age <= a1) return refWeight(b, age);
  const w1 = refWeight(b, a1);
  return w1 + (FARM[b.id].adult - w1) * (1 - Math.exp(-(age - a1) / 70));
}

function swatchCss(id: BreedId): string {
  if (id === 'cs') return 'radial-gradient(circle at 30% 35%, #111 0 18%, transparent 19%), radial-gradient(circle at 70% 70%, #111 0 14%, transparent 15%), #f4f4f0';
  if (id === 'cal') return 'radial-gradient(circle at 50% 50%, #f4f4f0 0 55%, #2b2420 56%)';
  return SWATCH[id];
}

/** share of her money a knock-out costs (doctor, medicine) */
const KO_LOSS = 0.2;
const kg = (g: number) => `${num(g / 1000, 2)} kg`;
const czk = (n: number) => `${num(Math.round(n))} Kč`;

export class Farm {
  boxes: (FarmRabbit | null)[] = new Array(BOXES).fill(null);
  money = START_MONEY;
  /** total income */
  earned = 0;
  /** farm day (one per night); farm time = (day - 1) × PERIOD days */
  day = 1;
  stats = { born: 0, litters: 0, sold: 0, processed: 0 };
  records: FarmRecord[] = [];
  /** true once the starting breed was picked */
  started = false;
  busy = false;
  private nextId = 1;
  private vis: Vis[] = [];
  private rand = rng(Date.now() % 100000);
  private tab: Tab = 'boxes';
  private sel = 0;
  private startSel: BreedId = 'ca';
  /** night raids from the forest (the former Survival mode) */
  readonly raids: Raids;
  private koBusy = false;

  constructor(private g: Game) {
    h('style', '', css, document.head);
    this.raids = new Raids(g, {
      eatFrom: (i) => this.eatFrom(i),
      heads: () => this.heads(),
      afterNight: (lines, during) => this.sleep(lines, during),
      addMoney: (n) => {
        this.money += n;
        this.earned += n;
      },
    });
    for (let i = 0; i < BOXES; i++) this.vis.push({ key: '', list: [] });
    const I = (it: Parameters<Game['interactables']['push']>[0]) => g.interactables.push(it);
    const on = () => this.started && g.state.phase === 'raise' && !this.busy;
    // phone apps: the online market (buy breeding rabbits, sell products, ammo) and the farm book
    const money = (el: HTMLDivElement) => (h('div', 'money', `💰 ${czk(this.money)} · ${L('den', 'day')} ${this.day}`, el).style.marginBottom = '6px');
    g.hud.phoneApps.push(
      { id: 'market', icon: '🛒', color: '#2f9a8a', cls: 'farm', name: () => L('Trh', 'Market'), visible: () => this.started, render: (el) => (money(el), this.renderShop(el)) },
      { id: 'farmbook', icon: '📖', color: '#8a5a2b', cls: 'farm', name: () => L('Kniha chovu', 'Farm book'), visible: () => this.started, render: (el) => (money(el), this.renderBook(el)) },
    );
    // one spot per column of boxes (lower + upper)
    for (let c = 0; c < 3; c++) {
      const bp = hutchPoint((c - 1) * HUTCH.boxW, HUTCH.depth / 2 + 0.6);
      I({
        x: bp.x,
        z: bp.z,
        radius: 0.95,
        label: () => {
          const a = this.boxes[c];
          const b = this.boxes[c + 3];
          const n = (r: FarmRabbit | null) => (r ? r.name : '—');
          return `${L('Box', 'Box')} ${c + 1}: ${n(a)} · ${L('Box', 'Box')} ${c + 4}: ${n(b)}`;
        },
        enabled: on,
        act: () => {
          this.sel = this.boxes[c] || !this.boxes[c + 3] ? c : c + 3;
          this.openPanel('boxes');
        },
      });
    }
    I({
      x: TABLE.x,
      z: TABLE.z + 0.9,
      radius: 1.6,
      label: () => L('Porážkový stůl – zpracovat králíka', 'Slaughter table – process a rabbit'),
      enabled: on,
      act: () => this.openTable(),
    });
    I({
      x: FEED_SPOTS.bed.x,
      z: FEED_SPOTS.bed.z,
      radius: 1.8,
      label: () => L(`Jít spát (ukončit den, +${PERIOD} dní na farmě)`, `Go to bed (end the day, +${PERIOD} farm days)`),
      enabled: on,
      act: () => this.openSleep(),
    });
  }

  // ------------------------------------------------------------------ start
  /** new farm: hutch and table already stand, the player picks the starting breed */
  begin(): void {
    const g = this.g;
    g.hideStoryPickups(true);
    g.research.restore({ built: true, raising: null, turboLeft: 0, turbo: false, elders: [] });
    g.finale.placeTable();
    g.state.phase = 'choose';
    g.music('garden');
    if (g.tester) this.money = TESTER_MONEY;
    // the shotgun is in the bedroom safe – a new code for every farm (shown in the objectives)
    g.combat.safeCode = String(1000 + Math.floor(this.rand() * 9000));
    g.combat.onPlayerDeath = () => void this.knockOut();
    this.openStart();
  }

  /** the mutant ate a rabbit from box i: a kit of a litter first, then one of a group, else the box's rabbit */
  private eatFrom(i: number): string | null {
    const r = this.boxes[i];
    if (!r) return null;
    let name = r.name;
    if (r.litter && r.litter.count > 0) {
      r.litter.count--;
      name = L(`mládě samice ${r.name}`, `a kit of ${r.name}`);
      if (r.litter.count <= 0) r.litter = null;
    } else if (r.count > 1) r.count--;
    else this.boxes[i] = null;
    this.syncVisuals();
    return name;
  }

  /** HP 0 (an angry animal, a raiding mutant): she passes out and wakes up in bed the next morning */
  async knockOut(): Promise<void> {
    if (this.koBusy) return;
    this.koBusy = true;
    const g = this.g;
    g.music('tension');
    await new Promise((r) => setTimeout(r, 1600));
    const lost = Math.round(this.money * KO_LOSS);
    this.money -= lost;
    const lines = [
      L(`😵 Omdlela jsi… Probrala ses až ráno ve vlastní posteli. Ošetření a léky tě stály ${czk(lost)}.`, `😵 You passed out… You came round in your own bed the next morning. Treatment and medicine cost you ${czk(lost)}.`),
    ];
    await this.sleep(lines, () => {
      lines.push(...this.raids.abort());
      g.combat.resetForRetry();
      g.combat.hp = Math.round(g.combat.maxHp * 0.5);
      g.combat.refreshHud();
    });
    this.koBusy = false;
  }

  private openStart(): void {
    const g = this.g;
    g.hud.openCustom(
      'farmstart',
      (el) => {
        el.classList.add('farm');
        h('h2', '', `🌻 ${L('Volné hraní – tvoje farma', 'Free play – your farm')}`, el);
        h(
          'p',
          'small',
          L(
            `Žádný vedoucí, žádný termín. Vyber plemeno, se kterým začneš: dostaneš březí samici, samce a skupinku mladých na výkrm. Další plemena můžeš kdykoli dokoupit. Každá noc v posteli = ${PERIOD} dní v chovu. Pozor: divočák, jelen a jezevec se umí bránit a občas v noci přijde z lesa mutant – zbraně leží po zahradě.`,
            `No supervisor, no deadline. Pick the breed you start with: you get a pregnant doe, a buck and a group of young rabbits to fatten. You can buy other breeds any time. Every night in bed = ${PERIOD} days on the farm. Careful: boars, stags and badgers fight back, and now and then a mutant comes out of the forest at night – the weapons lie around the garden.`,
          ),
          el,
        );
        this.breedGrid(el, (id) => {
          this.startSel = id;
          g.hud.refresh();
        }, this.startSel);
        const foot = h('div', 'foot', undefined, el);
        h('span', 'small', L(`Na začátek máš ${czk(this.money)}.`, `You start with ${czk(this.money)}.`), foot);
        const ok = h('button', 'primary', `${L('Začít s plemenem', 'Start with')}: ${breedName(BREEDS[this.startSel])}`, foot);
        ok.onclick = () => this.startFarm(this.startSel);
      },
      false,
    );
  }

  /** breed cards with the farm numbers; `pick` makes them selectable */
  private breedGrid(el: HTMLElement, pick: ((id: BreedId) => void) | null, sel: BreedId | null, shop = false): void {
    const grid = h('div', 'bgrid', undefined, el);
    for (const id of BREED_ORDER) {
      const b = BREEDS[id];
      const f = FARM[id];
      const card = (pick ? h('button', `bcard2 fbox ${sel === id ? 'sel' : ''}`, undefined, grid) : h('div', 'bcard2', undefined, grid)) as HTMLElement;
      const t = h('h4', '', undefined, card);
      h('span', 'sw', undefined, t).style.background = swatchCss(id);
      h('span', '', breedName(b).replace(/\s*\(.*\)\s*/, ''), t);
      h(
        'div',
        '',
        `${L('Vrh', 'Litter')} ≈ ${num(f.litter, 1)} · ${L('dospělý', 'adult')} ${kg(f.adult)} · ${L('výkrm do', 'fattening to')} ${endAge(b)} ${L('dní', 'days')} · ${L('výtěžnost', 'dressing')} ${num(b.dp, 1)} %`,
        card,
      ).style.color = 'var(--ink-dim)';
      if (pick) card.onclick = () => pick(id);
      if (shop) {
        const row = h('div', 'row', undefined, card);
        for (const sex of ['f', 'm'] as const) {
          const bt = h('button', '', `${sex === 'f' ? '♀' : '♂'} ${czk(f.price)}`, row);
          bt.title = sex === 'f' ? L('Koupit samici', 'Buy a doe') : L('Koupit samce', 'Buy a buck');
          bt.disabled = this.money < f.price || this.freeBox() < 0;
          bt.onclick = () => this.buy(id, sex);
        }
      }
    }
  }

  private async startFarm(id: BreedId): Promise<void> {
    const g = this.g;
    g.hud.closeWindow();
    this.busy = true;
    const b = BREEDS[id];
    await g.fade(() => {
      const mat = FARM[id].mature;
      const doe = this.make(id, 'f', mat + 40, this.namePool('f').pop()!);
      doe.preg = 21; // kits come after the first night
      doe.sire = id;
      this.boxes[0] = doe;
      this.boxes[1] = this.make(id, 'm', mat + 60, this.namePool('m').pop()!);
      const young = this.make(id, 'mix', startAge(b) + 7, `${L('Mladí', 'Young')} 1`);
      young.count = 5;
      this.boxes[2] = young;
      this.started = true;
      g.state.phase = 'raise';
      g.research.spawnSessionFood();
      this.syncVisuals();
      const stand = hutchPoint(0, HUTCH.depth / 2 + 1.9);
      g.player.pos.set(stand.x, 0, stand.z);
      g.player.yaw = HUTCH.faceYaw;
      g.rig.yaw = HUTCH.faceYaw;
    });
    this.g.achievements.note('farmbreeds', id);
    await g.say([
      {
        who: 'narrator',
        name: L('Tvoje farma', 'Your farm'),
        text: L(
          `Králíkárna stojí, porážkový stůl taky. Ve spodních boxech: březí samice ${this.boxes[0]!.name}, samec ${this.boxes[1]!.name} a pět mladých na výkrm – plemeno ${b.nameCs}.`,
          `The hutch is up, so is the slaughter table. In the lower boxes: the pregnant doe ${this.boxes[0]!.name}, the buck ${this.boxes[1]!.name} and five young ones to fatten – ${b.nameEn}.`,
        ),
      },
      {
        who: 'narrator',
        name: L('Jak na to', 'How it works'),
        text: L(
          'U králíkárny [E] krmíš, napájíš a čistíš boxy, připouštíš, odstavuješ mláďata, prodáváš a nakupuješ. Granule a seno jsou ve stodole, voda u domu, zelenina na záhonech a ve skleníku. Na porážkovém stole zpracuješ králíka na maso a kůži. Den končí spánkem v posteli. Přehled farmy: [J].',
          'At the hutch [E] you feed, water and clean the boxes, mate, wean, sell and buy. Pellets and hay are in the barn, water by the house, greens in the beds and the greenhouse. At the slaughter table you process a rabbit for meat and skin. The day ends in bed. Farm overview: [J].',
        ),
      },
    ]);
    this.busy = false;
    g.refreshObjective();
    g.save();
  }

  /** names matching the sex (Czech names have a grammatical gender) */
  private namePool(sex: 'f' | 'm'): string[] {
    const used = new Set(this.boxes.filter(Boolean).map((r) => r!.name));
    const pool = [...NAMES[getLang() === 'en' ? 'en' : 'cs'][sex]].filter((n) => !used.has(n));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.length ? pool : [sex === 'f' ? L('Ušatka', 'Bunny') : L('Ušák', 'Buck')];
  }

  private make(breed: BreedId, sex: Sex, age: number, name: string): FarmRabbit {
    const indiv = 0.93 + this.rand() * 0.14;
    return {
      id: this.nextId++,
      breed,
      name,
      count: 1,
      sex,
      age,
      weight: weightAt(BREEDS[breed], age) * (0.94 + this.rand() * 0.12),
      indiv,
      fed: emptyFed(),
      watered: !!this.g.gear.flags.autowater,
      dirty: 0,
      preg: null,
      litter: null,
    };
  }

  private freeBox(): number {
    return this.boxes.findIndex((b) => !b);
  }

  // ------------------------------------------------------------------ rules
  /** feed requirement for the period in pellet-equivalent units */
  need(r: FarmRabbit): number {
    const b = BREEDS[r.breed];
    const young = r.age < endAge(b);
    let n = r.count * (young ? 0.5 + 0.5 * Math.min(1, r.weight / refWeight(b, endAge(b))) : 1.2);
    if (r.preg !== null) n += 0.4;
    if (r.litter) n += 0.8 + r.litter.count * (r.litter.age >= 18 ? 0.2 : 0.05);
    // ×3: a ration is one unit of feed from the inventory, so a full hutch takes a scoop or two a day
    return Math.max(2, Math.round(n * 3));
  }

  fedValue(r: FarmRabbit): number {
    return FEED_ORDER.reduce((s, k) => s + r.fed[k] * FEEDS[k].equiv, 0);
  }

  private fiberShare(r: FarmRabbit): number {
    const all = FEED_ORDER.reduce((s, k) => s + r.fed[k] * FEEDS[k].equiv, 0);
    const fib = FEED_ORDER.reduce((s, k) => s + (FEEDS[k].fiber ? r.fed[k] * FEEDS[k].equiv : 0), 0);
    return all > 0 ? fib / all : 0;
  }

  private canMate(r: FarmRabbit): boolean {
    return r.sex === 'f' && r.count === 1 && r.age >= FARM[r.breed].mature && r.preg === null && !r.litter;
  }

  private bucks(): FarmRabbit[] {
    return this.boxes.filter((r): r is FarmRabbit => !!r && r.sex === 'm' && r.count === 1 && r.age >= FARM[r.breed].mature);
  }

  /** price of one live rabbit */
  price(r: FarmRabbit): number {
    const meat = (r.weight / 1000) * LIVE_PRICE;
    const breeding = r.sex !== 'mix' && r.age >= FARM[r.breed].mature ? FARM[r.breed].price * 0.6 : 0;
    return Math.round(Math.max(meat, breeding) / 5) * 5;
  }

  heads(): number {
    return this.boxes.reduce((n, r) => n + (r ? r.count + (r.litter?.count ?? 0) : 0), 0);
  }

  // ------------------------------------------------------------------ actions
  private feed(r: FarmRabbit, id: FeedId, n: number): void {
    const inv = this.g.state.inventory;
    if (!inv.remove(id, n)) return;
    r.fed[id] += n;
    this.g.sfx('pour_feed');
    this.changed();
  }

  /** fill the trough up to the requirement: greens and hay first (fibre), pellets for the rest */
  private autoFeed(r: FarmRabbit): void {
    const inv = this.g.state.inventory;
    let gave = 0;
    const fibreGoal = this.need(r) * 0.25;
    for (const id of ['hay', 'kale', 'carrot', 'dandelion', 'pellets'] as FeedId[]) {
      const fib = FEED_ORDER.reduce((s, k) => s + (FEEDS[k].fiber ? r.fed[k] * FEEDS[k].equiv : 0), 0);
      const missing = this.need(r) - this.fedValue(r);
      if (missing <= 0.01) break;
      const want = id === 'pellets' ? missing : Math.min(missing, Math.max(0, fibreGoal - fib));
      const k = Math.min(inv.count(id), Math.ceil(want / FEEDS[id].equiv - 1e-6));
      if (k <= 0) continue;
      inv.remove(id, k);
      r.fed[id] += k;
      gave += k;
    }
    // still short (no pellets): top up with whatever greens are left
    for (const id of ['hay', 'kale', 'carrot', 'dandelion'] as FeedId[]) {
      const missing = this.need(r) - this.fedValue(r);
      if (missing <= 0.01) break;
      const k = Math.min(inv.count(id), Math.ceil(missing / FEEDS[id].equiv - 1e-6));
      if (k <= 0) continue;
      inv.remove(id, k);
      r.fed[id] += k;
      gave += k;
    }
    if (gave) this.g.sfx('pour_feed');
    else events.emit('toast', { text: L('Nemáš krmivo – granule a seno jsou ve stodole.', 'No feed – pellets and hay are in the barn.'), kind: 'bad' });
    this.changed();
  }

  private water(r: FarmRabbit): void {
    if (!this.g.state.inventory.remove('water', 1)) {
      events.emit('toast', { text: L('Nemáš vodu – natoč ji u kohoutku na boku domu.', 'No water – fill the bucket at the tap by the house.'), kind: 'bad' });
      return;
    }
    r.watered = true;
    this.g.sfx('pour_feed', { pitch: 1.4 });
    this.changed();
  }

  private clean(r: FarmRabbit): void {
    if (!this.g.state.inventory.remove('straw', 1)) {
      events.emit('toast', { text: L('Potřebuješ slámu ze stodoly.', 'You need straw from the barn.'), kind: 'bad' });
      return;
    }
    r.dirty = 0;
    this.g.gear.giveOrDrop('muck', 1);
    events.emit('toast', { text: L('+1× hnůj s podestýlkou – vysyp ho na kompost', '+1× dirty bedding – dump it on the compost'), kind: 'info' });
    this.changed();
  }

  private mate(doe: FarmRabbit, buck: FarmRabbit): void {
    if (!this.canMate(doe)) return;
    if (this.rand() < 0.85) {
      doe.preg = 0;
      doe.sire = buck.breed;
    } else doe.missed = true;
    this.g.sfx('rabbit_squeak', { pitch: 1.2 });
    events.emit('toast', {
      text: L(`${doe.name} a ${buck.name} – připuštěno. Zda zabřezla, poznáš za ${PERIOD} dní.`, `${doe.name} and ${buck.name} – mated. You will know if she conceived in ${PERIOD} days.`),
      kind: 'good',
    });
    // mated does stay marked until the morning (no second try the same day)
    doe.missed = doe.missed ?? false;
    this.changed();
  }

  private wean(doe: FarmRabbit): void {
    const i = this.freeBox();
    if (!doe.litter || i < 0) return;
    const l = doe.litter;
    const n = this.boxes.filter((r) => r && r.sex === 'mix').length + 1;
    const grp = this.make(doe.breed, 'mix', l.age, `${L('Mladí', 'Young')} ${n}`);
    grp.count = l.count;
    grp.weight = l.weight;
    grp.sire = doe.sire ?? null;
    this.boxes[i] = grp;
    doe.litter = null;
    doe.sire = null;
    this.g.sfx('rabbit_squeak');
    events.emit('toast', { text: L(`Odstaveno ${l.count} mláďat do boxu ${i + 1}.`, `Weaned ${l.count} kits into box ${i + 1}.`), kind: 'good' });
    this.sel = i;
    this.changed();
  }

  /** take one rabbit out of a young group into a free box as a breeding doe / buck */
  private keep(grp: FarmRabbit, sex: 'f' | 'm'): void {
    if (grp.count === 1) {
      // the last one of the group stays in its box
      grp.sex = sex;
      grp.name = this.namePool(sex).pop()!;
      events.emit('toast', { text: L(`${grp.name} zůstává na chov.`, `${grp.name} stays for breeding.`), kind: 'good' });
      this.changed();
      return;
    }
    const i = this.freeBox();
    if (i < 0) return;
    const r = this.make(grp.breed, sex, grp.age, this.namePool(sex).pop()!);
    r.weight = grp.weight;
    r.fed = emptyFed();
    grp.count -= 1;
    this.boxes[i] = r;
    events.emit('toast', { text: L(`${r.name} (${sex === 'f' ? 'samice' : 'samec'}) jde do boxu ${i + 1} na chov.`, `${r.name} (${sex === 'f' ? 'doe' : 'buck'}) moves to box ${i + 1} for breeding.`), kind: 'good' });
    this.sel = i;
    this.changed();
  }

  private remove(i: number, n: number): void {
    const r = this.boxes[i]!;
    r.count -= n;
    if (r.count <= 0) this.boxes[i] = null;
  }

  private sell(i: number, n: number): void {
    const r = this.boxes[i];
    if (!r || r.litter) return;
    const p = this.price(r) * n;
    this.remove(i, n);
    this.money += p;
    this.earned += p;
    this.stats.sold += n;
    this.g.sfx('coin');
    events.emit('toast', { text: L(`Prodáno ${n}× ${r.name} za ${czk(p)}.`, `Sold ${n}× ${r.name} for ${czk(p)}.`), kind: 'good' });
    this.checkAch();
    this.changed();
  }

  private buy(id: BreedId, sex: 'f' | 'm'): void {
    const f = FARM[id];
    const i = this.freeBox();
    if (i < 0 || this.money < f.price) return;
    this.money -= f.price;
    const r = this.make(id, sex, f.mature + 20, this.namePool(sex).pop()!);
    this.boxes[i] = r;
    this.g.sfx('coin', { pitch: 0.8 });
    events.emit('toast', {
      text: L(`Chovatel přivezl: ${r.name} (${breedName(BREEDS[id])}, ${sex === 'f' ? 'samice' : 'samec'}) – box ${i + 1}.`, `The breeder brought ${r.name} (${breedName(BREEDS[id])}, ${sex === 'f' ? 'doe' : 'buck'}) – box ${i + 1}.`),
      kind: 'good',
    });
    if (this.g.achievements.note('farmbreeds', id) >= BREED_ORDER.length) this.g.achievements.unlock('farmbreeds');
    this.sel = i;
    this.checkAch();
    this.changed();
  }

  private sellProduct(id: string, n: number): void {
    const p = PRODUCTS.find((x) => x.id === id)!;
    if (!this.g.state.inventory.remove(id, n)) return;
    this.money += p.price * n;
    this.earned += p.price * n;
    this.g.sfx('coin');
    this.checkAch();
    this.changed();
  }

  private buyAmmo(a: (typeof AMMO_SHOP)[number]): void {
    const inv = this.g.state.inventory;
    const n = Math.min(a.n, inv.room(a.id));
    if (n <= 0 || this.money < a.price) {
      if (n <= 0) events.emit('toast', { text: L('Víc už neuneseš (bez sumky jen málo nábojů).', 'You cannot carry more (only a little ammo without a pouch).'), kind: 'bad' });
      return;
    }
    this.money -= a.price;
    inv.add(a.id, n);
    this.g.sfx('coin', { pitch: 0.8 });
    events.emit('toast', { text: `+${n}× ${this.itemName(a.id)}`, kind: 'good' });
    this.changed();
  }

  private itemName(id: string): string {
    return ITEMS[id] ? t(ITEMS[id].name) : id;
  }

  private checkAch(): void {
    const a = this.g.achievements;
    if (this.earned >= 10000) a.unlock('farmmoney');
    if (this.heads() >= 30) a.unlock('farmherd');
  }

  private changed(): void {
    this.syncVisuals();
    this.g.hud.refresh();
    this.g.refreshObjective();
  }

  // ------------------------------------------------------------------ night
  /** one period passes; returns lines for the morning report */
  advance(): Line[] {
    const lines: string[] = [];
    const auto = !!this.g.gear.flags.autowater;
    for (const r of this.boxes) {
      if (!r) continue;
      const b = BREEDS[r.breed];
      if (auto) r.watered = true;
      const ratio = this.fedValue(r) / this.need(r);
      let f: number;
      if (ratio <= 0.05) f = -0.35;
      else if (ratio < 0.95) f = Math.pow(ratio, 1.3);
      else f = 1 + 0.08 * (1 - Math.exp(-(ratio - 1) * 2));
      if (!r.watered) f *= f > 0 ? 0.7 : 1.3;
      if (r.dirty >= 2) f *= f > 0 ? 0.9 : 1;
      if (this.fedValue(r) > 0 && this.fiberShare(r) < 0.1) f *= f > 0 ? 0.92 : 1;
      const noise = 1 + (this.rand() + this.rand() - 1) * 0.06;
      const ref = weightAt(b, r.age + PERIOD) - weightAt(b, r.age);
      let gain = ref * r.indiv * f * noise;
      // adults barely grow – hunger shows as weight loss
      if (ratio < 0.95) gain -= r.weight * 0.06 * (1 - Math.max(0, ratio));
      const wasYoung = r.age < endAge(b);
      const wasImmature = r.age < FARM[r.breed].mature;
      r.weight = Math.max(r.weight * 0.82, r.weight + gain);
      r.age += PERIOD;
      if (ratio < 0.5) lines.push(L(`⚠ ${r.name} hladoví a hubne (dostal${r.count > 1 ? 'i' : ''} jen ${Math.round(ratio * 100)} % krmiva).`, `⚠ ${r.name} went hungry and lost weight (only ${Math.round(ratio * 100)} % of the feed).`));
      else if (!r.watered) lines.push(L(`⚠ ${r.name} neměl${r.count > 1 ? 'i' : ''} vodu – rostl${r.count > 1 ? 'i' : ''} pomaleji.`, `⚠ ${r.name} had no water – grew slower.`));
      if (wasYoung && r.age >= endAge(b) && r.sex === 'mix')
        lines.push(L(`${r.name} (${r.count}×) dosáhli porážkové hmotnosti ${kg(r.weight)} – prodej, zpracování, nebo si nech pár na chov.`, `${r.name} (${r.count}×) reached slaughter weight ${kg(r.weight)} – sell, process or keep a few for breeding.`));
      if (wasImmature && r.age >= FARM[r.breed].mature && r.sex !== 'mix' && r.count === 1)
        lines.push(L(`${r.name} dospěl${r.sex === 'f' ? 'a' : ''} – už může do chovu.`, `${r.name} is mature now – ready for breeding.`));
      // litter with the doe
      if (r.litter) {
        const l = r.litter;
        const wasSuckling = l.age < WEAN;
        l.age += PERIOD;
        l.weight = weightAt(b, l.age) * (0.85 + 0.15 * Math.min(1, ratio));
        if (wasSuckling && l.age >= WEAN) lines.push(L(`Mláďata samice ${r.name} (${l.count}×) jsou odrostlá – odstav je do volného boxu.`, `${r.name}'s kits (${l.count}×) are old enough – wean them into a free box.`));
      }
      // pregnancy
      if (r.missed) {
        lines.push(L(`${r.name} nezabřezla. Zkus ji připustit znovu.`, `${r.name} did not conceive. Try mating her again.`));
        r.missed = false;
      }
      if (r.preg !== null) {
        const first = r.preg === 0;
        r.preg += PERIOD;
        if (r.preg >= GESTATION) {
          let n = Math.round(FARM[r.breed].litter * (0.8 + this.rand() * 0.4) * (ratio >= 0.9 ? 1 : 0.85));
          n = Math.max(2, n);
          const age = r.preg - GESTATION;
          r.litter = { count: n, age, weight: weightAt(b, age) };
          r.preg = null;
          this.stats.born += n;
          this.stats.litters++;
          this.g.achievements.unlock('farmlitter');
          const cross = r.sire && r.sire !== r.breed ? L(` (kříženci s plemenem ${BREEDS[r.sire].nameCs})`, ` (crossbred with ${BREEDS[r.sire].nameEn})`) : '';
          lines.push(L(`🐣 ${r.name} porodila ${n} mláďat${cross}!`, `🐣 ${r.name} gave birth to ${n} kits${cross}!`));
        } else if (first) lines.push(L(`${r.name} je březí – mláďata čekej za ${GESTATION - r.preg} dní.`, `${r.name} is pregnant – kits due in ${GESTATION - r.preg} days.`));
      }
      r.fed = emptyFed();
      r.watered = auto;
      r.dirty += 1;
    }
    this.day += 1;
    this.checkAch();
    const out: Line[] = [
      {
        who: 'narrator',
        name: L(`Den ${this.day} na farmě`, `Farm day ${this.day}`),
        text: L(`Uplynulo ${PERIOD} dní. Na farmě je ${this.heads()} králíků, v kase ${czk(this.money)}.`, `${PERIOD} days went by. ${this.heads()} rabbits on the farm, ${czk(this.money)} in the till.`),
      },
    ];
    // a few lines per screen
    for (let i = 0; i < lines.length; i += 3) out.push({ who: 'narrator', name: L('Králíkárna', 'The hutch'), text: lines.slice(i, i + 3).join('\n') });
    return out;
  }

  private openSleep(): void {
    if (this.raids.pending) {
      this.g.hud.openCustom('', (el) => {
        h('h2', '', L('Dnes v noci přijde mutant', 'A mutant comes tonight'), el);
        h('p', 'warn', L(`Na plotě jsou stopy drápů. Jakmile si lehneš (nebo zapadne slunce), začne noc – hlídej králíkárnu do svítání. Plot: ${Math.round(this.raids.fenceHp)} %, králíkárna: ${Math.round(this.raids.hutchHp)} %.`, `There are claw marks on the fence. As soon as you lie down (or the sun sets) the night begins – guard the hutch until dawn. Fence: ${Math.round(this.raids.fenceHp)} %, hutch: ${Math.round(this.raids.hutchHp)} %.`), el);
        const acts = h('div', 'acts', undefined, el);
        h('button', 'primary', L('Začít noc', 'Start the night'), acts).onclick = () => {
          this.g.hud.closeWindow();
          void this.raids.startNight();
        };
        h('button', '', L('Zpět', 'Back'), acts).onclick = () => this.g.hud.closeWindow();
      });
      return;
    }
    const warnings: string[] = [];
    for (const r of this.boxes) {
      if (!r) continue;
      if (this.fedValue(r) < this.need(r) * 0.95) warnings.push(L(`${r.name}: málo krmiva (${num(this.fedValue(r), 1)} / ${num(this.need(r), 1)} dávek).`, `${r.name}: not enough feed (${num(this.fedValue(r), 1)} / ${num(this.need(r), 1)} rations).`));
      if (!r.watered && !this.g.gear.flags.autowater) warnings.push(L(`${r.name} nemá vodu.`, `${r.name} has no water.`));
      if (r.dirty >= 2) warnings.push(L(`${r.name} má špinavý box.`, `${r.name}'s box is dirty.`));
    }
    this.g.hud.openCustom('', (el) => {
      h('h2', '', L('Ukončit den?', 'End the day?'), el);
      if (warnings.length) {
        h('p', 'warn', L('Pozor, ještě není vše hotovo:', 'Careful, not everything is done:'), el);
        const ul = h('ul', '', undefined, el);
        for (const w of warnings) h('li', '', w, ul);
      } else h('p', 'ok', L('Králíci jsou nakrmení a napojení. Dobrou noc!', 'The rabbits are fed and watered. Good night!'), el);
      const acts = h('div', 'acts', undefined, el);
      h('button', 'primary', L('Jít spát', 'Go to sleep'), acts).onclick = () => {
        this.g.hud.closeWindow();
        void this.sleep();
      };
      h('button', '', L('Zpět', 'Back'), acts).onclick = () => this.g.hud.closeWindow();
    });
  }

  /** the night passes: `extra` lines go first in the morning report, `during` runs behind the fade (after a raid / knock-out) */
  async sleep(extra: string[] = [], during?: () => void): Promise<void> {
    const g = this.g;
    this.busy = true;
    let lines: Line[] = [];
    await g.fade(() => {
      during?.();
      lines = this.advance();
      const raid = this.raids.morning(this.day);
      const pre = [...extra, ...(raid ? [raid] : [])];
      if (pre.length) lines.splice(1, 0, { who: 'narrator', name: L('Ráno', 'Morning'), text: pre.join('\n') });
      g.gear.refillLine();
      g.nature.newDay();
      g.research.spawnSessionFood();
      this.syncVisuals();
      g.player.pos.set(FEED_SPOTS.bed.x, 0, FEED_SPOTS.bed.z + 0.6);
      g.nextMorning(this.day);
    }, 1400);
    await g.say(lines);
    this.busy = false;
    g.refreshObjective();
    g.save();
  }

  // ------------------------------------------------------------------ slaughter table
  private openTable(): void {
    this.g.hud.openCustom('farm', (el) => {
      h('h2', '', L('Porážkový stůl', 'Slaughter table'), el);
      h('p', 'small', L('Vyber králíka ke zpracování. Dostaneš maso, kůži, tlapky a kosti; jatečná výtěžnost se zapíše do knihy chovu [J].', 'Pick a rabbit to process. You get meat, skin, paws and bones; the dressing percentage goes into the farm book [J].'), el);
      // the step-by-step mini-game, or quick processing (no mini-game) for routine farm work
      const qb = h('button', quickProcessing() ? 'primary' : '', quickProcessing() ? L('⚡ Rychlé zpracování: ZAP (bez minihry)', '⚡ Quick processing: ON (no mini-game)') : L('🔪 Zpracování krok za krokem (minihra) – přepnout na rychlé', '🔪 Step-by-step processing (mini-game) – switch to quick'), el);
      qb.style.cssText = 'display:block;margin:0 0 8px;font-size:12px';
      qb.onclick = () => {
        setQuickProcessing(!quickProcessing());
        this.g.hud.refresh();
      };
      const acts = h('div', 'acts', undefined, el);
      let any = false;
      this.boxes.forEach((r, i) => {
        if (!r) return;
        const b = h('button', r.sex === 'mix' && r.age >= endAge(BREEDS[r.breed]) ? 'primary' : '', `${L('Box', 'Box')} ${i + 1}: ${r.name}${r.count > 1 ? ` (1 z ${r.count})` : ''} · ${kg(r.weight)}`, acts);
        b.disabled = !!r.litter || r.weight < 900;
        if (r.litter) b.title = L('Kojí mláďata', 'Nursing kits');
        b.onclick = () => void this.process(i);
        any = true;
      });
      if (!any) h('p', 'warn', L('Králíkárna je prázdná.', 'The hutch is empty.'), el);
      h('button', '', L('Zpět', 'Back'), el).onclick = () => this.g.hud.closeWindow();
    });
  }

  private async process(i: number): Promise<void> {
    const g = this.g;
    const r = this.boxes[i];
    if (!r || r.litter) return;
    g.hud.closeWindow();
    this.busy = true;
    const b = BREEDS[r.breed];
    const live = Math.round(r.weight * 0.97);
    // older animals dress a little better, underweight ones worse
    const ageAdj = r.age > endAge(b) + 30 ? 1.5 : 0;
    const condAdj = r.weight < weightAt(b, r.age) * 0.85 ? -2 : 0;
    const dp = Math.round((b.dp + ageAdj + condAdj + (this.rand() - 0.5) * 2.4) * 100) / 100;
    const carcass = Math.round((live * dp) / 100);
    const meat0 = Math.max(1, Math.round(carcass / 700));
    // processing mini-game (rating / pelt / bonus trimmings only – the numbers above stay); quick when switched off
    const pg = quickProcessing() ? quickOutcome() : await processGame(g, { name: r.name, breed: r.breed, live, carcass });
    const meat = meat0 + pg.bonusMeat;
    await g.fade(() => {
      this.remove(i, 1);
      this.syncVisuals();
    }, 900);
    g.sfx('bone_crack', { volume: 0.4 });
    const dropped = g.gear.giveOrDrop('skin', 1) + g.gear.giveOrDrop('meat', meat) + g.gear.giveOrDrop('paw', 4) + g.gear.giveOrDrop('bones', 1);
    if (dropped > 0) events.emit('toast', { text: L('Inventář je plný – zbytek leží na zemi u stolu.', 'Inventory full – the rest is lying on the ground by the table.'), kind: 'info' });
    this.stats.processed++;
    this.records.unshift({ breed: r.breed, name: r.name, live, carcass, dp, day: this.day });
    this.records.length = Math.min(this.records.length, 40);
    this.busy = false;
    g.hud.openCustom(
      'farm',
      (el) => {
        h('h2', '', `${L('Jatečný rozbor', 'Carcass analysis')}: ${r.name}`, el);
        const st = h('div', 'stat', undefined, el);
        const S = (k: string, v: string, hl = false) => {
          h('span', '', k, st);
          const e = h('b', '', v, st);
          if (hl) e.style.cssText = 'color:var(--accent);font-size:20px';
        };
        S(L('Plemeno', 'Breed'), breedName(b));
        S(L('Věk', 'Age'), `${r.age} ${L('dní', 'days')}`);
        S(L('Porážková hmotnost', 'Slaughter weight'), `${num(live)} g`);
        S(L('Jatečný trup', 'Carcass'), `${num(carcass)} g`);
        S(L('Jatečná výtěžnost', 'Dressing percentage'), `${num(dp, 2)} %`, true);
        S(L('Referenční hodnota (studie)', 'Reference value (study)'), `${num(b.dp, 1)} %`);
        S(L('Zpracování', 'Processing'), outcomeText(pg));
        h('p', 'small', L(`Získáno: maso ${meat}×, kůže 1×, tlapky 4×, kosti 1×. Maso uvaříš v kuchyni nebo ho prodáš.`, `Gained: meat ${meat}×, skin 1×, paws 4×, bones 1×. Cook the meat in the kitchen or sell it.`), el);
        h('button', 'primary', L('Pokračovat', 'Continue'), el).onclick = () => {
          g.hud.closeWindow();
          g.refreshObjective();
          g.save();
        };
      },
      false,
    );
  }

  // ------------------------------------------------------------------ the farm window
  openPanel(tab: Tab = this.tab): void {
    if (!this.started) return;
    this.tab = tab;
    this.g.sfx('ui_open');
    this.g.hud.openCustom('farm', (el) => this.render(el));
  }

  private render(el: HTMLDivElement): void {
    const h2 = h('h2', '', undefined, el);
    h('span', '', `🌻 ${L('Farma', 'Farm')} · ${L('den', 'day')} ${this.day}`, h2);
    h('span', 'money', `💰 ${czk(this.money)}`, h2);
    const tabs = h('div', 'tabs', undefined, el);
    const T: [Tab, string][] = [
      ['boxes', `🐇 ${L('Boxy', 'Boxes')}`],
      ['shop', `🛒 ${L('Nákup a prodej', 'Buy & sell')}`],
      ['book', `📖 ${L('Kniha chovu', 'Farm book')} [J]`],
    ];
    for (const [id, txt] of T) {
      const b = h('button', this.tab === id ? 'sel' : '', txt, tabs);
      b.onclick = () => {
        this.tab = id;
        this.g.hud.refresh();
      };
    }
    if (this.tab === 'boxes') this.renderBoxes(el);
    else if (this.tab === 'shop') this.renderShop(el);
    else this.renderBook(el);
  }

  private boxLabel(r: FarmRabbit): string {
    if (r.sex === 'mix') return `${r.name} · ${r.count}×`;
    return `${r.sex === 'f' ? '♀' : '♂'} ${r.name}`;
  }

  private renderBoxes(el: HTMLDivElement): void {
    const cols = h('div', 'cols', undefined, el);
    const grid = h('div', 'hutchgrid', undefined, cols);
    const card = (i: number) => {
      const r = this.boxes[i];
      const b = h('button', `fbox ${this.sel === i ? 'sel' : ''} ${r ? '' : 'empty'}`, undefined, grid);
      h('small', '', `${L('Box', 'Box')} ${i + 1}`, b);
      if (!r) h('b', '', L('prázdný', 'empty'), b);
      else {
        h('b', '', this.boxLabel(r), b);
        h('small', '', `${breedName(BREEDS[r.breed]).replace(/\s*\(.*\)\s*/, '')} · ${kg(r.weight)}`, b);
        const fed = this.fedValue(r) >= this.need(r) * 0.95;
        h('span', 'st', `${fed ? '🍽️' : '⭕'}${r.watered ? '💧' : '⭕'}${r.dirty >= 2 ? '💩' : ''}${r.preg !== null ? '🤰' : ''}${r.litter ? `🐣${r.litter.count}` : ''}`, b);
      }
      b.onclick = () => {
        this.sel = i;
        this.g.hud.refresh();
      };
    };
    h('div', 'tier', L('Horní patro', 'Upper tier'), grid);
    for (let i = 3; i < 6; i++) card(i);
    h('div', 'tier', L('Spodní patro', 'Lower tier'), grid);
    for (let i = 0; i < 3; i++) card(i);
    const leg = h('div', 'small', L('🍽️ nakrmeno · 💧 voda · 💩 špinavé · 🤰 březí · 🐣 mláďata', '🍽️ fed · 💧 water · 💩 dirty · 🤰 pregnant · 🐣 kits'), cols);
    leg.style.gridColumn = '1';
    const det = h('div', 'det', undefined, cols);
    det.style.gridRow = '1 / span 2';
    det.style.gridColumn = '2';
    this.renderDetail(det, this.sel);
  }

  private renderDetail(el: HTMLElement, i: number): void {
    const r = this.boxes[i];
    const inv = this.g.state.inventory;
    if (!r) {
      h('h3', '', `${L('Box', 'Box')} ${i + 1}: ${L('prázdný', 'empty')}`, el);
      h('p', 'small', L('Sem můžeš odstavit vrh, přesunout mladé na chov nebo dát nově koupeného králíka (záložka Nákup a prodej).', 'Wean a litter here, move a young rabbit here for breeding, or put a newly bought one here (Buy & sell tab).'), el);
      const b = h('button', 'primary', `🛒 ${L('Koupit králíka', 'Buy a rabbit')}`, el);
      b.onclick = () => {
        this.tab = 'shop';
        this.g.hud.refresh();
      };
      return;
    }
    const B = BREEDS[r.breed];
    h('h3', '', `${L('Box', 'Box')} ${i + 1}: ${this.boxLabel(r)}`, el);
    const st = h('div', 'stat', undefined, el);
    const S = (k: string, v: string, cls = '') => {
      h('span', '', k, st);
      h('b', cls, v, st);
    };
    S(L('Plemeno', 'Breed'), breedName(B) + (r.sire && r.sire !== r.breed && r.sex === 'mix' ? ` × ${breedName(BREEDS[r.sire]).replace(/\s*\(.*\)\s*/, '')}` : ''));
    S(L('Pohlaví', 'Sex'), r.sex === 'f' ? L('samice', 'doe') : r.sex === 'm' ? L('samec', 'buck') : L(`skupina mladých (${r.count})`, `group of young (${r.count})`));
    S(L('Věk', 'Age'), `${r.age} ${L('dní', 'days')}`);
    S(r.count > 1 ? L('Hmotnost (průměr)', 'Weight (average)') : L('Hmotnost', 'Weight'), `${kg(r.weight)} (${L('norma', 'reference')} ${kg(weightAt(B, r.age))})`);
    if (r.sex === 'mix') {
      const left = endAge(B) - r.age;
      S(L('Výkrm', 'Fattening'), left > 0 ? L(`porážka za ~${left} dní (${endAge(B)}. den)`, `slaughter in ~${left} days (day ${endAge(B)})`) : L('✓ porážková hmotnost', '✓ slaughter weight'), left > 0 ? '' : 'ok');
    } else if (r.age < FARM[r.breed].mature) S(L('Chov', 'Breeding'), L(`dospěje v ${FARM[r.breed].mature}. dni`, `mature at day ${FARM[r.breed].mature}`));
    if (r.preg !== null) S(L('Březost', 'Pregnancy'), r.preg === 0 ? L('připuštěna dnes', 'mated today') : L(`${r.preg}. den, porod za ~${GESTATION - r.preg} dní`, `day ${r.preg}, kits in ~${GESTATION - r.preg} days`), 'ok');
    if (r.missed) S(L('Březost', 'Pregnancy'), L('připuštěna dnes', 'mated today'));
    if (r.litter) S(L('Mláďata', 'Kits'), `${r.litter.count}× · ${r.litter.age} ${L('dní', 'days')} · ${kg(r.litter.weight)}`, r.litter.age >= WEAN ? 'ok' : '');
    S(L('Cena (živá váha)', 'Price (live)'), `${czk(this.price(r))}${r.count > 1 ? L(' / kus', ' each') : ''}`);
    // feed
    const need = this.need(r);
    const val = this.fedValue(r);
    h('div', 'small', `${L('Krmivo na', 'Feed for')} ${PERIOD} ${L('dní', 'days')}: ${num(val, 1)} / ${num(need, 1)} ${L('dávek (1 dávka = 1 kus granulí, seno a zelenina méně)', 'rations (1 ration = 1 unit of pellets, hay and greens count less)')}${val > 0 && this.fiberShare(r) < 0.1 ? L(' · ⚠ málo vlákniny (seno, zelenina)', ' · ⚠ too little fibre (hay, greens)') : ''}`, el);
    const bar = h('div', 'bar', undefined, el);
    const fill = h('i', '', undefined, bar);
    fill.style.width = `${Math.min(100, (val / need) * 100)}%`;
    if (val / need > 1.3) fill.style.background = '#ffb86b';
    const fr = h('div', 'feedrow', undefined, el);
    const fa = h('button', val >= need * 0.95 ? '' : 'primary', `🍽️ ${L('Nakrmit do potřeby', 'Feed up to the need')}`, fr);
    fa.disabled = val >= need * 0.95;
    fa.onclick = () => this.autoFeed(r);
    for (const id of FEED_ORDER) {
      const n = inv.count(id);
      if (!n) continue;
      const b = h('button', 'feedbtn', undefined, fr);
      iconEl(id, b, 'span');
      b.append(`${feedName(id)} +1 (${n}×)`);
      b.onclick = () => this.feed(r, id, 1);
    }
    const acts = h('div', 'acts', undefined, el);
    const auto = !!this.g.gear.flags.autowater;
    const bw = h('button', r.watered ? '' : 'primary', r.watered ? `✓ ${auto ? L('Napáječka', 'Drinker') : L('Napojeno', 'Watered')}` : `💧 ${L('Napojit', 'Water')} (${inv.count('water')}×)`, acts);
    bw.disabled = r.watered;
    bw.onclick = () => this.water(r);
    const bc = h('button', '', r.dirty === 0 ? `✓ ${L('Čisto', 'Clean')}` : `🧹 ${L('Vyčistit', 'Clean')} (${inv.count('straw')}× ${L('sláma', 'straw')})`, acts);
    bc.disabled = r.dirty === 0;
    bc.onclick = () => this.clean(r);
    // breeding
    const acts2 = h('div', 'acts', undefined, el);
    if (r.sex === 'f' && r.count === 1 && r.preg === null && !r.litter && !r.missed) {
      const bucks = this.bucks();
      if (r.age < FARM[r.breed].mature) h('span', 'small', L('Na připuštění je ještě mladá.', 'Too young to be mated yet.'), acts2);
      else if (!bucks.length) h('span', 'small', L('Na připuštění potřebuješ dospělého samce (kup ho nebo vyber z mladých).', 'You need an adult buck to mate her (buy one or keep one from the young).'), acts2);
      else
        for (const bk of bucks.slice(0, 3)) {
          const b = h('button', 'primary', `❤️ ${L('Připustit', 'Mate with')}: ♂ ${bk.name}${bk.breed !== r.breed ? ` (${breedName(BREEDS[bk.breed]).replace(/\s*\(.*\)\s*/, '')})` : ''}`, acts2);
          b.onclick = () => this.mate(r, bk);
        }
    }
    if (r.litter) {
      const free = this.freeBox();
      const b = h('button', r.litter.age >= WEAN ? 'primary' : '', `🍼 ${L('Odstavit mláďata', 'Wean the kits')}${free < 0 ? L(' (není volný box)', ' (no free box)') : ''}`, acts2);
      b.disabled = r.litter.age < WEAN || free < 0;
      if (r.litter.age < WEAN) b.title = L(`Odstav od ${WEAN}. dne věku`, `Wean from ${WEAN} days of age`);
      b.onclick = () => this.wean(r);
    }
    if (r.sex === 'mix') {
      const free = r.count > 1 ? this.freeBox() : 0;
      for (const sex of ['f', 'm'] as const) {
        const b = h('button', '', `${sex === 'f' ? '♀' : '♂'} ${sex === 'f' ? L('Nechat samici na chov', 'Keep a doe for breeding') : L('Nechat samce na chov', 'Keep a buck for breeding')}`, acts2);
        b.disabled = free < 0;
        b.onclick = () => this.keep(r, sex);
      }
    }
    // selling
    const acts3 = h('div', 'acts', undefined, el);
    const p = this.price(r);
    const s1 = h('button', '', `💰 ${L('Prodat', 'Sell')} 1 (${czk(p)})`, acts3);
    s1.disabled = !!r.litter;
    s1.onclick = () => this.sell(i, 1);
    if (r.count > 1) {
      const sa = h('button', '', `💰 ${L('Prodat vše', 'Sell all')} ${r.count}× (${czk(p * r.count)})`, acts3);
      sa.onclick = () => this.sell(i, r.count);
    }
    if (r.litter) h('span', 'small', L('Kojící samici neprodáš – nejdřív odstav mláďata.', "You can't sell a nursing doe – wean the kits first."), acts3);
    h('div', 'small', L('Zpracování: porážkový stůl u králíkárny.', 'Processing: the slaughter table by the hutch.'), el).style.marginTop = '8px';
  }

  private renderShop(el: HTMLDivElement): void {
    const free = this.freeBox();
    h('h4', 'sec', L('Chovní králíci (dospělí, přivezou je hned)', 'Breeding rabbits (adults, delivered at once)'), el);
    if (free < 0) h('p', 'warn', L('Všechny boxy jsou plné – nejdřív něco prodej nebo zpracuj.', 'All boxes are full – sell or process something first.'), el);
    this.breedGrid(el, null, null, true);
    h('h4', 'sec', L('Výkup (prodej z inventáře)', 'Buyer (sell from your inventory)'), el);
    const pr = h('div', 'shoprow', undefined, el);
    const inv = this.g.state.inventory;
    for (const p of PRODUCTS) {
      const n = inv.count(p.id);
      const b = h('button', '', undefined, pr);
      iconEl(p.id, b, 'span');
      b.append(`${this.itemName(p.id)} ${czk(p.price)} (${n}×)`);
      b.disabled = n === 0;
      b.onclick = () => this.sellProduct(p.id, 1);
      if (n > 1) {
        const ba = h('button', '', `${L('vše', 'all')} (${czk(p.price * n)})`, pr);
        ba.onclick = () => this.sellProduct(p.id, n);
      }
    }
    h('h4', 'sec', L('Střelivo na lov', 'Ammunition for hunting'), el);
    const am = h('div', 'shoprow', undefined, el);
    for (const a of AMMO_SHOP) {
      const b = h('button', '', undefined, am);
      iconEl(a.id, b, 'span');
      b.append(`${a.n}× ${this.itemName(a.id)} · ${czk(a.price)}`);
      b.disabled = this.money < a.price || inv.room(a.id) <= 0;
      b.onclick = () => this.buyAmmo(a);
    }
  }

  private renderBook(el: HTMLDivElement): void {
    const st = h('div', 'stat', undefined, el);
    const S = (k: string, v: string) => {
      h('span', '', k, st);
      h('b', '', v, st);
    };
    S(L('Den farmy', 'Farm day'), `${this.day} (${(this.day - 1) * PERIOD} ${L('dní chovu', 'days of breeding')})`);
    S(L('Králíků na farmě (vč. mláďat)', 'Rabbits on the farm (incl. kits)'), `${this.heads()}`);
    S(L('Narozeno / vrhů', 'Born / litters'), `${this.stats.born} / ${this.stats.litters}`);
    S(L('Prodáno živých', 'Sold alive'), `${this.stats.sold}`);
    S(L('Zpracováno', 'Processed'), `${this.stats.processed}`);
    S(L('Celkový příjem', 'Total income'), czk(this.earned));
    // average dressing percentage per breed vs. the study
    const by = new Map<BreedId, number[]>();
    for (const r of this.records) (by.get(r.breed) ?? by.set(r.breed, []).get(r.breed)!).push(r.dp);
    if (by.size) {
      h('h4', 'sec', L('Jatečná výtěžnost podle plemene', 'Dressing percentage by breed'), el);
      const t = h('table', 'rec', undefined, el);
      const hr = h('tr', '', undefined, t);
      for (const c of [L('Plemeno', 'Breed'), L('Kusů', 'Count'), L('Tvůj průměr', 'Your mean'), L('Studie', 'Study')]) h('th', '', c, hr);
      for (const [id, arr] of by) {
        const tr = h('tr', '', undefined, t);
        h('td', '', breedName(BREEDS[id]), tr);
        h('td', '', `${arr.length}`, tr);
        h('td', '', `${num(arr.reduce((a, b) => a + b, 0) / arr.length, 2)} %`, tr);
        h('td', '', `${num(BREEDS[id].dp, 1)} %`, tr);
      }
    }
    if (this.records.length) {
      h('h4', 'sec', L('Poslední rozbory', 'Recent analyses'), el);
      const box = h('div', 'scroll', undefined, el);
      box.style.maxHeight = '24vh';
      const t = h('table', 'rec', undefined, box);
      const hr = h('tr', '', undefined, t);
      for (const c of [L('Den', 'Day'), L('Králík', 'Rabbit'), L('Živá', 'Live'), L('Trup', 'Carcass'), L('Výtěžnost', 'Dressing')]) h('th', '', c, hr);
      for (const r of this.records) {
        const tr = h('tr', '', undefined, t);
        h('td', '', `${r.day}`, tr);
        h('td', '', `${r.name} (${breedName(BREEDS[r.breed]).replace(/\s*\(.*\)\s*/, '')})`, tr);
        h('td', '', `${num(r.live)} g`, tr);
        h('td', '', `${num(r.carcass)} g`, tr);
        h('td', '', `${num(r.dp, 2)} %`, tr);
      }
    } else h('p', 'small', L('Zatím žádný jatečný rozbor – zpracuj králíka na porážkovém stole.', 'No carcass analysis yet – process a rabbit at the slaughter table.'), el);
  }

  // ------------------------------------------------------------------ visuals
  syncVisuals(): void {
    const hutch = this.g.research.hutch;
    const auto = !!this.g.gear.flags.autowater;
    this.boxes.forEach((r, i) => {
      if (r && auto) r.watered = true;
      const v = this.vis[i];
      const shown = r ? Math.min(r.count, 3) : 0;
      const kits = r?.litter ? Math.min(r.litter.count, 4) : 0;
      const key = r ? `${r.id}:${shown}:${kits}` : '';
      if (key !== v.key) {
        for (const s of v.list) this.g.scene.remove(s.vis.root);
        v.list = [];
        v.key = key;
        if (r) {
          for (let k = 0; k < shown + kits; k++) {
            const kit = k >= shown;
            const vis = makeRabbit(r.breed, r.id * 7 + k);
            const pos = hutch.boxPoint(i, (k - (shown + kits - 1) / 2) * 0.22, kit ? 0.15 : 0);
            vis.root.position.copy(pos);
            this.g.scene.add(vis.root);
            v.list.push({ vis, pos, target: pos.clone(), wait: this.rand() * 2, yaw: this.rand() * 6, kit });
          }
        }
      }
      if (r) {
        const adult = FARM[r.breed].adult;
        const gAdult = Math.max(0.42, Math.min(1.2, 0.35 + (0.85 * r.weight) / adult));
        const gKit = r.litter ? Math.max(0.22, Math.min(0.6, 0.3 + (0.85 * r.litter.weight) / adult)) : 0.3;
        for (const s of v.list) s.vis.setGrowth(s.kit ? gKit : gAdult);
        hutch.setBoxState(i, { food: this.fedValue(r) > 0, water: r.watered, dirty: r.dirty >= 2 });
      } else hutch.setBoxState(i, { food: false, water: false, dirty: false });
    });
  }

  update(dt: number, blocked = false): void {
    if (this.started) this.raids.update(dt, blocked);
    const hutch = this.g.research.hutch;
    this.vis.forEach((v, i) => {
      const r = this.boxes[i];
      if (!r) return;
      for (const s of v.list) {
        s.wait -= dt;
        if (s.wait <= 0) {
          s.wait = 1.5 + this.rand() * 3.5;
          const eat = this.fedValue(r) > 0 && !s.kit && this.rand() < 0.35;
          if (eat) hutch.boxPoint(i, 0.38, 0.2, s.target);
          else hutch.boxPoint(i, (this.rand() - 0.5) * 0.7, (this.rand() - 0.5) * 0.4, s.target);
        }
        const dx = s.target.x - s.pos.x;
        const dz = s.target.z - s.pos.z;
        const d = Math.hypot(dx, dz);
        let speed = 0;
        if (d > 0.05) {
          const step = Math.min(d, dt * (s.kit ? 1.1 : 0.8));
          s.pos.x += (dx / d) * step;
          s.pos.z += (dz / d) * step;
          speed = 0.6;
          s.yaw = Math.atan2(dx, dz);
        }
        s.vis.root.position.copy(s.pos);
        s.vis.root.rotation.y = s.yaw;
        s.vis.update(dt, { speed, eating: d <= 0.05 && this.fedValue(r) > 0 && !s.kit });
      }
    });
  }

  // ------------------------------------------------------------------ hud
  private todo(): { feed: number; water: number; dirty: number; wean: number; ready: number; n: number } {
    const rs = this.boxes.filter((r): r is FarmRabbit => !!r);
    return {
      n: rs.length,
      feed: rs.filter((r) => this.fedValue(r) >= this.need(r) * 0.95).length,
      water: rs.filter((r) => r.watered).length,
      dirty: rs.filter((r) => r.dirty >= 2).length,
      wean: rs.filter((r) => r.litter && r.litter.age >= WEAN).length,
      ready: rs.filter((r) => r.sex === 'mix' && r.age >= endAge(BREEDS[r.breed])).length,
    };
  }

  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    if (!this.started) return { title: L('Farma', 'Farm'), text: L('Vyber plemeno', 'Choose a breed'), list: [] };
    const ro = this.raids.objective();
    if (ro?.title) return { title: ro.title, text: ro.text ?? '', list: ro.list };
    if (this.g.state.phase !== 'raise') return null;
    const t = this.todo();
    const list: { text: string; done: boolean }[] = [];
    if (t.n) {
      list.push({ text: `${L('Nakrmit', 'Feed')} ${t.feed}/${t.n}`, done: t.feed === t.n });
      if (!this.g.gear.flags.autowater) list.push({ text: `${L('Napojit', 'Water')} ${t.water}/${t.n}`, done: t.water === t.n });
      if (t.dirty) list.push({ text: `${L('Vyčistit boxy', 'Clean boxes')} (${t.dirty})`, done: false });
      if (t.wean) list.push({ text: `${L('Odstavit mláďata', 'Wean the kits')} (${t.wean})`, done: false });
      if (t.ready) list.push({ text: `${L('Na prodej / zpracování', 'Ready to sell / process')} (${t.ready})`, done: false });
    } else list.push({ text: L('Králíkárna je prázdná – kup králíky [E]', 'The hutch is empty – buy rabbits [E]'), done: false });
    if (ro) list.push(...ro.list);
    if (!this.g.combat.safeOpen) list.push({ text: `${L('Trezor v ložnici – kód', 'Bedroom safe – code')} ${this.g.combat.safeCode}`, done: false });
    list.push({ text: this.raids.pending ? L('Noc s mutantem (postel / západ slunce)', 'The night with the mutant (bed / sunset)') : L('Jít spát (postel)', 'Sleep (bed)'), done: false });
    return {
      title: `🌻 ${L('Farma', 'Farm')} · ${L('den', 'day')} ${this.day}`,
      text: `💰 ${czk(this.money)} · 🐇 ${this.heads()}`,
      list,
    };
  }

  markers(): MapMarker[] {
    if (!this.started || this.g.state.phase !== 'raise') return [];
    const m: MapMarker[] = [];
    const t = this.todo();
    const inv = this.g.state.inventory;
    const work = t.feed < t.n || (t.water < t.n && !this.g.gear.flags.autowater) || t.wean > 0;
    if (work) m.push({ x: HUTCH.x, z: HUTCH.z, k: 'goal', big: true });
    if (t.feed < t.n && inv.count('pellets') + inv.count('hay') < 5) m.push({ x: FEED_SPOTS.sack.x, z: FEED_SPOTS.sack.z, k: 'pellets' });
    if (t.water < t.n && !this.g.gear.flags.autowater && inv.count('water') === 0) m.push({ x: FEED_SPOTS.tap.x, z: FEED_SPOTS.tap.z, k: 'water' });
    if (t.ready) m.push({ x: TABLE.x, z: TABLE.z, k: 'goal' });
    if (!work) m.push({ x: FEED_SPOTS.bed.x, z: FEED_SPOTS.bed.z, k: 'sleep', big: true });
    m.push(...this.raids.markers());
    return m;
  }

  // ------------------------------------------------------------------ save
  serialize(): object {
    return { boxes: this.boxes, money: this.money, earned: this.earned, day: this.day, stats: this.stats, records: this.records, started: this.started, nextId: this.nextId, raids: this.raids.serialize() };
  }

  restore(d: { boxes?: (FarmRabbit | null)[]; money?: number; earned?: number; day?: number; stats?: Farm['stats']; records?: FarmRecord[]; started?: boolean; nextId?: number; raids?: Parameters<Raids['restore']>[0] }): void {
    this.raids.restore(d.raids);
    this.g.combat.onPlayerDeath = () => void this.knockOut();
    this.boxes = new Array(BOXES).fill(null);
    (d.boxes ?? []).slice(0, BOXES).forEach((r, i) => {
      if (r && r.breed in BREEDS) this.boxes[i] = { ...r, fed: { ...emptyFed(), ...r.fed }, litter: r.litter ?? null, preg: r.preg ?? null };
    });
    this.money = d.money ?? START_MONEY;
    this.earned = d.earned ?? 0;
    this.day = d.day ?? 1;
    this.stats = { ...this.stats, ...d.stats };
    this.records = d.records ?? [];
    this.started = d.started ?? true;
    this.nextId = d.nextId ?? 100;
    this.g.hideStoryPickups(true);
    if (!this.g.research.hutch.built) this.g.research.restore({ built: true, raising: null, turboLeft: 0, turbo: false, elders: [] });
    this.g.finale.placeTable();
    this.g.research.spawnSessionFood();
    this.syncVisuals();
  }
}
