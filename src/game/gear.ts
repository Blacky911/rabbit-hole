// Equipment slots, crafting at the workbench, scrap scavenging, dropping items.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS } from '../data/items';
import { h } from '../ui/dom';
import { GARDEN_HALF, LAYOUT } from '../world/garden';
import { box, cyl, group, rng } from '../world/lowpoly';
import type { Game } from './game';
import { FEEDS } from './raising';

export type EquipSlot = 'head' | 'body' | 'hands' | 'back' | 'charm';
export const SLOTS: EquipSlot[] = ['head', 'body', 'hands', 'back', 'charm'];

interface GearDef {
  slot: EquipSlot;
  armor?: number; // damage multiplier (0.7 = −30 %)
  melee?: number; // melee damage multiplier
  crit?: number; // crit chance
  slots?: number; // extra inventory slots
}

/** Wearable items and what they do. */
export const GEAR: Record<string, GearDef> = {
  pot: { slot: 'head', armor: 0.88 },
  vest: { slot: 'body', armor: 0.72 },
  gloves: { slot: 'hands', melee: 1.25 },
  sack: { slot: 'back', slots: 4 },
  bag: { slot: 'back', slots: 8 },
  luckypaw: { slot: 'charm', crit: 0.2 },
};

const SLOT_NAME: Record<EquipSlot, [string, string]> = {
  head: ['Hlava', 'Head'],
  body: ['Tělo', 'Body'],
  hands: ['Ruce', 'Hands'],
  back: ['Záda', 'Back'],
  charm: ['Talisman', 'Charm'],
};

export interface Recipe {
  id: string;
  cs: string;
  en: string;
  descCs: string;
  descEn: string;
  need: Record<string, number>;
  /** phases from which the recipe is available */
  from: 'raise' | 'slaughter';
  /** item produced, or a one-time effect */
  gives?: string;
  effect?: (g: Game) => void;
  once?: boolean;
}

export const RECIPES: Recipe[] = [
  { id: 'autowater', cs: 'Automatická napáječka', en: 'Automatic water feeder', descCs: 'Králíci mají vodu automaticky – odpadá nošení kbelíků.', descEn: 'Rabbits get water automatically – no more buckets.', need: { plank: 1, scrap: 2 }, from: 'raise', once: true, effect: (g) => (g.gear.flags.autowater = true) },
  { id: 'hayrack', cs: 'Žlab na seno', en: 'Hay rack', descCs: 'Méně rozházeného sena: seno má o 30 % vyšší krmnou hodnotu.', descEn: 'Less wasted hay: hay feed value +30%.', need: { plank: 1, rope: 1 }, from: 'raise', once: true, effect: (g) => (g.gear.flags.hayrack = true) },
  { id: 'sack', cs: 'Pytlový batoh', en: 'Burlap backpack', descCs: 'Na záda: +4 místa v inventáři.', descEn: 'Back slot: +4 inventory slots.', need: { cloth: 2, rope: 1 }, from: 'raise', gives: 'sack', once: true },
  { id: 'bandage', cs: 'Obvaz', en: 'Bandage', descCs: 'Doplní 25 životů (klávesa H / Y).', descEn: 'Restores 25 HP (key H / Y).', need: { cloth: 1 }, from: 'raise', gives: 'bandage' },
  { id: 'nailbat', cs: 'Klacek s hřebíky', en: 'Nail bat', descCs: 'Zbraň: 16 poškození, tři krvavé díry.', descEn: 'Weapon: 16 damage, three bloody holes.', need: { scrap: 2, plank: 1 }, from: 'raise', once: true, effect: (g) => g.combat.give('nailbat') },
  { id: 'bag', cs: 'Kožený vak', en: 'Leather bag', descCs: 'Na záda: +8 míst v inventáři.', descEn: 'Back slot: +8 inventory slots.', need: { skin: 1 }, from: 'slaughter', gives: 'bag', once: true },
  { id: 'vest', cs: 'Kožená vesta', en: 'Leather vest', descCs: 'Na tělo: o 28 % menší zranění.', descEn: 'Body: 28% less damage.', need: { skin: 1, bones: 1 }, from: 'slaughter', gives: 'vest', once: true },
  { id: 'luckypaw', cs: 'Tlapka pro štěstí', en: 'Lucky paw', descCs: 'Talisman: 20 % šance na kritický zásah (×2).', descEn: 'Charm: 20% critical hit chance (×2).', need: { paw: 2 }, from: 'slaughter', gives: 'luckypaw', once: true },
];

const PHASE_ORDER = ['collect', 'build', 'choose', 'raise', 'slaughter', 'evening', 'boss', 'results'];

const BENCH = { x: LAYOUT.shed.x - 0.5, z: LAYOUT.shed.z };

interface Drop {
  obj: THREE.Object3D;
  id: string;
  count: number;
  x: number;
  z: number;
}

export class Gear {
  equip: Record<EquipSlot, string | null> = { head: null, body: null, hands: null, back: null, charm: null };
  flags: Record<string, boolean> = {};
  crafted: Record<string, boolean> = {};
  private drops: Drop[] = [];
  private sel = -1;
  private rand = rng(4242);

  constructor(private g: Game) {
    g.interactables.push({
      x: BENCH.x,
      z: BENCH.z,
      radius: 1.7,
      label: () => L('Dílna – vyrábět', 'Workbench – craft'),
      enabled: () => PHASE_ORDER.indexOf(g.state.phase) >= PHASE_ORDER.indexOf('raise'),
      act: () => this.openCraft(),
    });
    g.hud.inventoryRenderer = (el) => this.renderInventory(el);
    // wearable finds: a pot in the kitchen, work gloves in the shed
    this.placeFind('pot', LAYOUT.house.x - 4.8, LAYOUT.house.z - 4.5, 0.99);
    this.placeFind('gloves', LAYOUT.shed.x + 1.5, LAYOUT.shed.z + 1.6, 0);
  }

  private placeFind(id: string, x: number, z: number, y: number): void {
    const obj = id === 'pot' ? group(cyl(0.16, 0.14, 0.16, '#9aa3a9', 10, { y: 0.08 }), box(0.3, 0.02, 0.03, '#2a2a2a', { y: 0.15 })) : group(box(0.18, 0.04, 0.12, '#c58a3a', { y: 0.02 }), box(0.18, 0.04, 0.12, '#c58a3a', { y: 0.06, x: 0.05, ry: 0.4 }));
    obj.position.set(x, y, z);
    this.g.scene.add(obj);
    const st = { taken: false };
    this.g.interactables.push({
      x,
      z,
      radius: 1.3,
      label: () => `${L('Sebrat', 'Take')}: ${t(ITEMS[id].name)}`,
      enabled: () => !st.taken,
      act: () => {
        if (this.g.state.inventory.add(id, 1) > 0) {
          st.taken = true;
          obj.visible = false;
          events.emit('toast', { text: `${t(ITEMS[id].name)} – ${L('nasaď v inventáři [I]', 'equip it in the inventory [I]')}`, kind: 'good' });
        }
      },
    });
  }

  // ------------------------------------------------------------------ stats
  apply(): void {
    const c = this.g.combat;
    c.armor = 1;
    c.crit = 0.05;
    c.meleeMul = 1;
    let extra = 0;
    for (const s of SLOTS) {
      const id = this.equip[s];
      if (!id) continue;
      const d = GEAR[id];
      if (d.armor) c.armor *= d.armor;
      if (d.melee) c.meleeMul *= d.melee;
      if (d.crit) c.crit = Math.max(c.crit, d.crit);
      if (d.slots) extra += d.slots;
    }
    FEEDS.hay.equiv = this.flags.hayrack ? 0.72 : 0.55;
    const inv = this.g.state.inventory;
    const want = 12 + extra;
    if (inv.size < want) inv.grow(want - inv.size);
    c.refreshHud();
  }

  private equipFromSlot(i: number): void {
    const inv = this.g.state.inventory;
    const s = inv.slots[i];
    if (!s || !GEAR[s.id]) return;
    const slot = GEAR[s.id].slot;
    const prev = this.equip[slot];
    inv.remove(s.id, 1);
    if (prev) inv.add(prev, 1);
    this.equip[slot] = s.id;
    this.apply();
    this.g.sfx('ui_click');
  }

  private unequip(slot: EquipSlot): void {
    const id = this.equip[slot];
    if (!id) return;
    const inv = this.g.state.inventory;
    const d = GEAR[id];
    if (d.slots) {
      // the backpack can only come off if its extra slots are empty
      const tail = inv.slots.slice(inv.size - d.slots);
      if (tail.some((x) => x)) {
        events.emit('toast', { text: L('Nejdřív vyndej věci z batohu.', 'Empty the backpack first.'), kind: 'bad' });
        return;
      }
      inv.slots.splice(inv.size - d.slots, d.slots);
    }
    this.equip[slot] = null;
    if (inv.add(id, 1) === 0) this.dropItem(id, 1);
    this.apply();
    events.emit('inventoryChanged');
  }

  // ------------------------------------------------------------------ inventory window
  private renderInventory(el: HTMLDivElement): void {
    const inv = this.g.state.inventory;
    el.innerHTML = '';
    const h2 = h('h2', '', undefined, el);
    h('span', '', t('hud.inventory'), h2);
    h('small', '', `[I] ${t('hud.close')}`, h2);
    const wrap = h('div', '', undefined, el);
    wrap.style.cssText = 'display:flex;gap:16px;align-items:flex-start';
    // equipment column
    const eq = h('div', '', undefined, wrap);
    eq.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    for (const s of SLOTS) {
      const id = this.equip[s];
      const slot = h('div', 'slot interactive', undefined, eq);
      slot.style.cssText = 'width:150px;height:50px;justify-content:flex-start;gap:8px;padding:0 8px';
      const ic = h('div', 'ic', id ? ITEMS[id].glyph : '·', slot);
      ic.style.cssText = `width:34px;height:34px;font-size:16px;background:${id ? ITEMS[id].color : 'rgba(255,255,255,.06)'}`;
      const tx = h('div', '', undefined, slot);
      h('div', 'small', L(...SLOT_NAME[s]), tx).style.cssText = 'font-size:10px;color:var(--ink-dim);text-transform:uppercase';
      h('div', '', id ? t(ITEMS[id].name) : '—', tx).style.fontSize = '13px';
      if (id) slot.onclick = () => this.unequip(s);
      slot.title = id ? L('Kliknutím sundat', 'Click to unequip') : '';
    }
    // grid
    const right = h('div', '', undefined, wrap);
    const grid = h('div', 'inv-grid', undefined, right);
    const desc = h('div', 'inv-desc', '', right);
    const acts = h('div', 'acts', undefined, right);
    acts.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
    inv.slots.forEach((s, i) => {
      const slot = h('div', `slot interactive ${i === this.sel ? 'sel' : ''}`, undefined, grid);
      if (!s) return;
      const d = ITEMS[s.id];
      const ic = h('div', 'ic', d.glyph, slot);
      ic.style.background = d.color;
      if (s.count > 1) h('div', 'n', String(s.count), slot);
      slot.addEventListener('mouseenter', () => {
        desc.innerHTML = '';
        h('b', '', t(d.name), desc);
        desc.append(' — ' + t(d.desc));
      });
      slot.onclick = () => {
        this.sel = i;
        this.g.hud.refresh();
      };
    });
    const s = this.sel >= 0 ? inv.slots[this.sel] : null;
    if (s) {
      const d = ITEMS[s.id];
      desc.innerHTML = '';
      h('b', '', t(d.name), desc);
      desc.append(' — ' + t(d.desc));
      if (GEAR[s.id]) h('button', 'primary', L('Obléct / nasadit', 'Equip'), acts).onclick = () => this.equipFromSlot(this.sel);
      if (s.id === 'goulash' || s.id === 'bandage') h('button', 'primary', L('Použít', 'Use'), acts).onclick = () => this.g.combat.heal();
      if (s.id !== 'hammer' || this.g.state.phase !== 'collect') {
        h('button', '', L('Zahodit 1', 'Drop 1'), acts).onclick = () => this.drop(this.sel, 1);
        if (s.count > 1) h('button', '', L('Zahodit vše', 'Drop all'), acts).onclick = () => this.drop(this.sel, s.count);
      }
    } else h('div', 'small', L('Klikni na předmět pro akce (obléct, použít, zahodit).', 'Click an item for actions (equip, use, drop).'), acts);
  }

  private drop(i: number, n: number): void {
    const inv = this.g.state.inventory;
    const s = inv.slots[i];
    if (!s) return;
    const id = s.id;
    const k = Math.min(n, s.count);
    s.count -= k;
    if (s.count <= 0) {
      inv.slots[i] = null;
      this.sel = -1;
    }
    events.emit('inventoryChanged');
    this.dropItem(id, k);
    this.g.sfx('ui_close');
  }

  /** Put items on the ground in front of the player as a pickup. */
  dropItem(id: string, count: number): void {
    const p = this.g.player;
    const x = p.pos.x + Math.sin(p.yaw) * 0.9;
    const z = p.pos.z + Math.cos(p.yaw) * 0.9;
    const obj = group(box(0.3, 0.2, 0.3, ITEMS[id].color, { y: 0.1 }), box(0.32, 0.03, 0.32, '#ffffff', { y: 0.2 }));
    obj.position.set(x, 0, z);
    this.g.scene.add(obj);
    const d: Drop = { obj, id, count, x, z };
    this.drops.push(d);
    this.g.interactables.push({
      x,
      z,
      radius: 1.2,
      label: () => `${L('Sebrat', 'Take')}: ${t(ITEMS[id].name)} ×${d.count}`,
      enabled: () => d.count > 0,
      act: () => {
        const added = this.g.state.inventory.add(id, d.count);
        d.count -= added;
        if (d.count <= 0) this.g.scene.remove(obj);
      },
    });
  }

  // ------------------------------------------------------------------ scrap scavenging (each research day)
  private scrap: { obj: THREE.Object3D; x: number; z: number; id: string; avail: boolean }[] = [];
  spawnScrap(): void {
    if (!this.scrap.length)
      for (let i = 0; i < 5; i++) {
        const o = new THREE.Group();
        this.g.scene.add(o);
        const sp = { obj: o, x: 0, z: 0, id: 'scrap', avail: false };
        this.scrap.push(sp);
        this.g.interactables.push({
          get x() {
            return sp.x;
          },
          get z() {
            return sp.z;
          },
          radius: 1.3,
          label: () => `${L('Prohledat haraburdí', 'Search the junk')}`,
          enabled: () => sp.avail,
          act: () => {
            const n = sp.id === 'plank' ? 1 : 1 + (this.rand() < 0.4 ? 1 : 0);
            if (this.g.state.inventory.add(sp.id, n) > 0) {
              sp.avail = false;
              sp.obj.visible = false;
              this.g.sfx('pickup');
              events.emit('toast', { text: `+${n}× ${t(ITEMS[sp.id].name)}`, kind: 'good' });
            }
          },
        });
      }
    const kinds = ['scrap', 'scrap', 'cloth', 'rope', 'plank'];
    this.scrap.forEach((sp, i) => {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 60; k++) {
        x = (this.rand() * 2 - 1) * (GARDEN_HALF - 3);
        z = (this.rand() * 2 - 1) * (GARDEN_HALF - 3);
        const blocked = this.g.garden.colliders.list.some((c) =>
          c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r + 1 : Math.abs(x - c.x) < c.hw + 1 && Math.abs(z - c.z) < c.hd + 1,
        );
        if (!blocked && !this.g.garden.isInsideHouse(x, z)) break;
      }
      sp.x = x;
      sp.z = z;
      sp.id = kinds[(i + Math.floor(this.rand() * 5)) % kinds.length];
      sp.obj.clear();
      sp.obj.add(
        group(
          box(0.5, 0.12, 0.35, '#6e5a44', { y: 0.06, ry: this.rand() * 3 }),
          box(0.3, 0.1, 0.3, ITEMS[sp.id].color, { y: 0.16, x: 0.08, ry: this.rand() * 3 }),
          cyl(0.04, 0.04, 0.5, '#8a8f93', 5, { y: 0.15, rz: 1.4, z: 0.1 }),
        ),
      );
      sp.obj.position.set(x, 0, z);
      sp.obj.visible = true;
      sp.avail = true;
    });
  }

  scrapMarkers(): { x: number; z: number }[] {
    return this.scrap.filter((s) => s.avail).map((s) => ({ x: s.x, z: s.z }));
  }

  // ------------------------------------------------------------------ crafting
  openCraft(): void {
    const inv = this.g.state.inventory;
    const phaseIdx = PHASE_ORDER.indexOf(this.g.state.phase);
    const render = (el: HTMLDivElement) => {
      h('h2', '', L('Dílna', 'Workbench'), el);
      for (const r of RECIPES) {
        if (phaseIdx < PHASE_ORDER.indexOf(r.from)) continue;
        const done = !!(r.once && this.crafted[r.id]);
        const row = h('div', '', undefined, el);
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:16px;padding:8px 0;border-bottom:1px solid var(--line);min-width:520px';
        const tx = h('div', '', undefined, row);
        h('b', '', L(r.cs, r.en), tx);
        h('div', 'small', L(r.descCs, r.descEn), tx).style.cssText = 'font-size:12px;color:var(--ink-dim)';
        const needTxt = Object.entries(r.need)
          .map(([k, n]) => `${inv.count(k)}/${n}× ${t(ITEMS[k].name)}`)
          .join(', ');
        h('div', 'small', needTxt, tx).style.cssText = 'font-size:12px;color:var(--accent)';
        const ok = Object.entries(r.need).every(([k, n]) => inv.count(k) >= n);
        const b = h('button', ok && !done ? 'primary' : '', done ? '✓' : L('Vyrobit', 'Craft'), row);
        b.disabled = !ok || done;
        b.onclick = () => {
          for (const [k, n] of Object.entries(r.need)) inv.remove(k, n);
          if (r.gives) inv.add(r.gives, 1) || this.dropItem(r.gives, 1);
          r.effect?.(this.g);
          if (r.once) this.crafted[r.id] = true;
          this.g.sfx('hammer');
          events.emit('toast', { text: `${L('Vyrobeno', 'Crafted')}: ${L(r.cs, r.en)}${GEAR[r.gives ?? ''] ? L(' – nasaď v inventáři', ' – equip it in the inventory') : ''}`, kind: 'good' });
          this.g.save();
          this.g.hud.refresh();
        };
      }
      h('p', 'small', L('Haraburdí (šrot, hadry, provazy, prkna) najdeš každý den jinde na zahradě.', 'Junk (scrap, rags, rope, planks) appears around the garden every day.'), el).style.cssText = 'font-size:12px;color:var(--ink-dim);margin-top:10px';
    };
    this.g.hud.openCustom('', render);
  }

  serialize(): object {
    return { equip: this.equip, flags: this.flags, crafted: this.crafted };
  }

  restore(d: { equip: Gear['equip']; flags: Record<string, boolean>; crafted: Record<string, boolean> } | undefined): void {
    if (!d) return;
    this.equip = d.equip;
    this.flags = d.flags;
    this.crafted = d.crafted;
    this.apply();
  }
}
