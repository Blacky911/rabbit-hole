// Hunger (satiety) and body warmth. Satiety drops over the day (faster when sprinting or freezing); food from the
// fridge, apples, berries and cooked dishes refills it. Warmth follows the outside temperature, rain (wet clothes)
// and warm clothing; indoors she warms up. Starving / freezing slow her down and wear the HP down (never below a
// floor in the research story), fed and warm she slowly regains HP.
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { FOOD, HEALS, ITEMS } from '../data/items';
import { h } from '../ui/dom';
import { LAYOUT } from '../world/garden';
import { GEAR, SLOTS } from './gear';
import type { Game } from './game';

const H = LAYOUT.house;
/** fridge front (kitchen, north wall) */
export const FRIDGE = { x: H.x - 1.75, z: H.z - H.d / 2 + 1.35 };

export class Vitals {
  food = 85;
  warm = 100;
  /** 0..1 how soaked her clothes are */
  wet = 0;
  fridgeLeft = 2;
  /** HP never drops below this from hunger / cold (story mode) */
  floor = 20;
  private ui: { food: HTMLDivElement; warm: HTMLDivElement; fRow: HTMLDivElement; wRow: HTMLDivElement; frost: HTMLDivElement };
  private warned = { food: false, warm: false };
  private sndT = 0;
  private regenAcc = 0;

  /** the research story has no hunger at all (round 18 #1): satiety stays full, food only heals */
  get noHunger(): boolean {
    return this.g.mode === 'story';
  }

  /** …and no cold either (round 18): warmth stays full, rain does not soak her, no frost edge or warnings */
  get noCold(): boolean {
    return this.g.mode === 'story';
  }

  constructor(private g: Game, uiRoot: HTMLElement) {
    const row = (ic: string, tip: string) => {
      const r = h('div', 'vit', undefined, g.env.panel);
      r.title = tip;
      h('span', 'ic', ic, r);
      const tr = h('div', 'tr', undefined, r);
      return [r, h('div', 'fl', undefined, tr)] as const;
    };
    const [fRow, food] = row('🍞', L('Sytost', 'Satiety'));
    const [wRow, warm] = row('🌡️', L('Tělesné teplo', 'Body warmth'));
    const frost = h('div', 'frost', undefined, uiRoot);
    this.ui = { food, warm, fRow, wRow, frost };

    g.interactables.push({
      x: FRIDGE.x,
      z: FRIDGE.z,
      radius: 1.1,
      label: () => (this.noHunger ? L('Lednice – uložit / vzít jídlo', 'Fridge – store / take food') : L('Lednice – uložit / vzít jídlo, svačina', 'Fridge – store / take food, a snack')),
      enabled: () => g.state.phase !== 'boss',
      act: () => g.gear.openStorage('fridge', (acts) => {
        if (this.noHunger) return;
        const b = h('button', 'primary', this.fridgeLeft > 0 ? L(`🥪 Dát si svačinu (+40 sytosti, ${this.fridgeLeft}× dnes)`, `🥪 Have a snack (+40 satiety, ${this.fridgeLeft}× today)`) : L('🥪 Svačina dnes už došla', '🥪 No more snacks today'), acts);
        b.disabled = this.fridgeLeft <= 0;
        b.onclick = () => {
          this.snack();
          g.hud.refresh();
        };
      }),
    });
  }

  private snack(): void {
    const g = this.g;
    if (this.fridgeLeft <= 0) return;
    if (this.food > 92) {
      events.emit('toast', { text: L('Nemáš hlad.', 'You are not hungry.'), kind: 'info' });
      return;
    }
    this.fridgeLeft--;
    this.food = Math.min(100, this.food + 40);
    g.sfx('eat_crunch');
    events.emit('toast', { text: L('Chleba se sýrem a hrnek čaje. Hned je líp.', 'Bread with cheese and a cup of tea. Much better.'), kind: 'good' });
    g.achievements?.unlock('snack');
  }

  /** sum of the warmth of the worn clothes */
  insulation(): number {
    let n = 0;
    for (const s of SLOTS) {
      const id = this.g.gear.equip[s];
      if (id) n += (GEAR[id].warm ?? 0) * this.g.gear.durQ(s);
    }
    return n;
  }

  /** eat a food item (raw fruit…) – returns false when not edible */
  eat(id: string): boolean {
    const v = FOOD[id];
    if (!v) return false;
    if (this.noHunger) {
      // story: raw food (apples, berries…) heals a little instead of filling a hunger bar
      const c = this.g.combat;
      if (HEALS[id]) return false;
      if (c.hp >= c.maxHp) {
        events.emit('toast', { text: L('Jsi v plné síle – schovej si to na horší časy.', 'You are at full health – save it for harder times.'), kind: 'info' });
        return false;
      }
      if (!this.g.state.inventory.remove(id, 1)) return false;
      c.hp = Math.min(c.maxHp, c.hp + v);
      c.refreshHud();
      this.g.sfx('eat_crunch');
      events.emit('toast', { text: `${L('Snědla jsi', 'You ate')}: ${t(ITEMS[id].name)} (+${v} ❤)`, kind: 'good' });
      return true;
    }
    if (this.food > 96 && !HEALS[id]) {
      events.emit('toast', { text: L('Už se do tebe nic nevejde.', 'You are full.'), kind: 'info' });
      return false;
    }
    if (!HEALS[id] && !this.g.state.inventory.remove(id, 1)) return false;
    this.food = Math.min(100, this.food + v);
    if (!HEALS[id]) {
      this.g.sfx('eat_crunch');
      events.emit('toast', { text: `${L('Snědla jsi', 'You ate')}: ${t(ITEMS[id].name)} (+${v} ${L('sytosti', 'satiety')})`, kind: 'good' });
    }
    return true;
  }

  /** a new morning: breakfast, the fridge is restocked, warm from the night in bed */
  newDay(): void {
    this.fridgeLeft = 2;
    if (this.noHunger) this.food = 100;
    this.food = Math.min(100, Math.max(this.food, 40) + 35);
    this.warm = 100;
    this.wet = 0;
  }

  serialize(): { food: number; warm: number; wet: number; fridge: number } {
    return { food: this.food, warm: this.warm, wet: this.wet, fridge: this.fridgeLeft };
  }

  restore(d?: { food: number; warm: number; wet: number; fridge: number }): void {
    if (!d) return;
    this.food = d.food;
    this.warm = d.warm;
    this.wet = d.wet;
    this.fridgeLeft = d.fridge;
    if (this.noHunger) this.food = 100;
    if (this.noCold) {
      this.warm = 100;
      this.wet = 0;
    }
  }

  /** temperature she feels (°C) */
  feels(): number {
    const p = this.g.player.pos;
    if (this.g.garden.isInsideHouse(p.x, p.z, p.y)) return 22;
    return this.g.env.temp + this.insulation() * 3 - this.wet * 6;
  }

  update(dt: number): void {
    const g = this.g;
    const ph = g.state.phase;
    const fighting = g.combat.active || ph === 'boss' || ph === 'results' || ph === 'choose';
    const p = g.player.pos;
    const inside = g.garden.isInsideHouse(p.x, p.z, p.y);
    // wet clothes
    const rain = g.env.rain + g.env.snow * 0.4;
    const coat = g.gear.equip.body === 'hidecoat' ? 0.4 : 1;
    if (this.noCold) this.wet = 0;
    else if (!inside && rain > 0.05) this.wet = Math.min(1, this.wet + dt * 0.05 * rain * coat);
    else this.wet = Math.max(0, this.wet - dt * (inside ? 0.05 : 0.01));
    if (!fighting && g.tutorialDone()) {
      // satiety
      const sprint = g.player.vel.length() > 5.5 ? 1.5 : 1;
      const cold = this.warm < 25 ? 1.3 : 1;
      // the day lasts 14 min: about the same food per day as before (0.185 / s with a 7-min day)
      if (this.noHunger) this.food = 100;
      else this.food = Math.max(0, this.food - dt * 0.1 * sprint * cold);
      // warmth
      const f = this.feels();
      if (this.noCold) this.warm = 100;
      else if (f >= 12) this.warm = Math.min(100, this.warm + (f - 8) * 0.15 * dt * (inside ? 2 : 1));
      else this.warm = Math.max(0, this.warm - (12 - f) * 0.035 * dt);
    }
    if (this.noCold) {
      this.warm = 100;
      this.wet = 0;
    }
    // effects
    let mul = g.gear.speedMul();
    if (this.food < 20) mul *= 0.88;
    if (this.warm < 25) mul *= 0.9;
    if (g.combat.slowT > 0) mul *= 0.55;
    g.player.speedMul = mul;
    this.ui.frost.style.opacity = String(Math.max(g.combat.slowT > 0 ? 0.75 : 0, this.warm < 30 ? (1 - this.warm / 30) * 0.9 : 0));
    if (!fighting) {
      this.warnings();
      const c = g.combat;
      if ((this.food <= 0 || this.warm <= 0) && c.hp > this.floor) {
        c.hp = Math.max(this.floor, c.hp - dt * 0.6);
        this.regenAcc += dt;
        if (this.regenAcc > 1) {
          this.regenAcc = 0;
          c.refreshHud();
        }
      } else if (this.food >= 60 && this.warm >= 50 && c.hp < c.maxHp) {
        c.hp = Math.min(c.maxHp, c.hp + dt * 0.25);
        this.regenAcc += dt;
        if (this.regenAcc > 1) {
          this.regenAcc = 0;
          c.refreshHud();
        }
      }
    }
    this.hud();
  }

  private warnings(): void {
    const g = this.g;
    if (this.noHunger) this.food = 100;
    if (this.food < 20 && !this.warned.food) {
      this.warned.food = true;
      events.emit('toast', { text: L('Kručí ti v břiše – dej si něco k jídlu (lednice, jablko, vařené jídlo).', 'Your stomach growls – eat something (fridge, an apple, a cooked meal).'), kind: 'bad' });
    } else if (this.food > 30) this.warned.food = false;
    if (this.warm < 25 && !this.warned.warm) {
      this.warned.warm = true;
      events.emit('toast', { text: L('Je ti zima! Zahřej se v domě nebo si vyrob teplé oblečení z kožešin.', 'You are freezing! Warm up in the house or craft warm clothes from furs.'), kind: 'bad' });
    } else if (this.warm > 35) this.warned.warm = false;
    this.sndT -= 1 / 60;
    if (this.sndT <= 0) {
      this.sndT = 9 + Math.random() * 8;
      if (this.warm < 25) g.sfx('shiver');
      else if (this.food < 20) g.sfx('stomach');
    }
  }

  private hud(): void {
    const set = (el: HTMLDivElement, row: HTMLDivElement, v: number, warmBar: boolean) => {
      el.style.width = `${v}%`;
      el.style.backgroundColor = v > 50 ? (warmBar ? '#f08a3a' : '#7fc24a') : v > 25 ? '#f0c020' : warmBar ? '#6ab8ff' : '#e0302a';
      row.classList.toggle('low', v < 25);
    };
    set(this.ui.food, this.ui.fRow, this.food, false);
    set(this.ui.warm, this.ui.wRow, this.warm, true);
    this.ui.wRow.title = `${L('Tělesné teplo', 'Body warmth')} ${Math.round(this.warm)} % · ${L('pocitově', 'feels like')} ${Math.round(this.feels())} °C · ${L('oblečení', 'clothes')} +${this.insulation() * 3} °C${this.wet > 0.2 ? L(' · mokrá', ' · wet') : ''}`;
    this.ui.fRow.title = `${L('Sytost', 'Satiety')} ${Math.round(this.food)} %`;
  }

  /** hunger / warmth bars (hidden in the arena) */
  setVisible(v: boolean): void {
    this.ui.fRow.style.display = this.ui.wRow.style.display = v ? '' : 'none';
  }
}
