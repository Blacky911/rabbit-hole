// Game traps: crafted at the workbench, set from the inventory. Passing game notices an armed trap, comes over
// out of curiosity and gets caught 3 times out of 4 – otherwise the trap snaps shut empty and the animal bolts
// out of the garden. A sprung trap is set again (or picked up) with E. One time in 3 it breaks when it snaps
// (round 18): some random parts are missing, it is picked up as a broken trap and mended at the workbench.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS, TRAP_BROKEN } from '../data/items';
import { box, cyl, group } from '../world/lowpoly';
import type { Game, Interactable } from './game';

/** chance that an animal walking into the trap is caught */
export const TRAP_CATCH = 0.75;
/** chance that it breaks when it snaps shut */
export const TRAP_BREAK = 1 / 3;
/** how far game notices an armed trap (m) */
const LURE_R = 9;

export interface Trap {
  x: number;
  z: number;
  armed: boolean;
  /** an animal is already on its way to it */
  lured: boolean;
  obj: THREE.Group;
  jaws: THREE.Object3D[];
  it: Interactable;
  /** broken: the item id of the broken trap (which parts are missing) */
  broken?: string;
}

export class Traps {
  list: Trap[] = [];

  constructor(private g: Game) {}

  /** set the trap from inventory slot `i` in front of the player */
  place(i: number): void {
    const g = this.g;
    const inv = g.state.inventory;
    const s = inv.slots[i];
    if (!s || s.id !== 'trap') return;
    const p = g.player;
    if (g.garden.isInsideHouse(p.pos.x, p.pos.z, p.pos.y) || p.floorY > 0.3) {
      events.emit('toast', { text: L('Past polož venku na zem.', 'Set the trap outside, on the ground.'), kind: 'bad' });
      return;
    }
    s.count -= 1;
    if (s.count <= 0) inv.slots[i] = null;
    this.add(p.pos.x + Math.sin(p.yaw) * 1.1, p.pos.z + Math.cos(p.yaw) * 1.1, true);
    g.hud.closeWindow();
    g.sfx('reload');
    events.emit('inventoryChanged');
    events.emit('toast', { text: L('Past nastražena. Odejdi kousek dál – zvěř se k ní zvědavě přiblíží.', 'Trap set. Walk away a bit – game will come over out of curiosity.'), kind: 'good' });
  }

  private add(x: number, z: number, armed: boolean, broken?: string): Trap {
    const jaws = [-1, 1].map((sd) => {
      const j = group(box(0.34, 0.012, 0.05, '#7d8287', { z: sd * 0.12 }), ...[-0.12, -0.04, 0.04, 0.12].map((tx) => box(0.012, 0.04, 0.012, '#9aa0a5', { x: tx, y: 0.02, z: sd * 0.1 })));
      return j;
    });
    const obj = group(
      cyl(0.2, 0.2, 0.02, '#5a5f63', 10, { y: 0.01 }),
      box(0.06, 0.03, 0.06, '#b8322a', { y: 0.025 }), // the bait plate
      box(0.02, 0.01, 0.5, '#3a3d40', { y: 0.01, x: 0.25, ry: 0.4 }), // chain
      ...jaws,
    );
    this.g.garden.placeOn(obj, x, z);
    this.g.scene.add(obj);
    const tr: Trap = { x, z, armed, lured: false, obj, jaws, it: null as unknown as Interactable, broken };
    tr.it = {
      x,
      z,
      radius: 1.2,
      label: () =>
        tr.broken
          ? `${L('Poškozená past – sebrat', 'Broken trap – pick it up')} (${L(TRAP_BROKEN[tr.broken].cs, TRAP_BROKEN[tr.broken].en)})`
          : tr.armed ? L('Past (nastražená) – sebrat', 'Trap (set) – pick it up') : L('Past sklapla – nastražit znovu', 'Trap sprung – set it again'),
      enabled: () => true,
      act: () => {
        if (tr.broken) {
          if (this.g.state.inventory.add(tr.broken, 1) <= 0) return void events.emit('toast', { text: L('Nemáš místo v batohu.', 'No room in the backpack.'), kind: 'bad' });
          events.emit('toast', { text: `+1× ${t(ITEMS[tr.broken].name)} – ${L('oprav ji na ponku v dílně', 'mend it at the workbench')}`, kind: 'info' });
          this.remove(tr);
          this.g.sfx('pickup');
          events.emit('inventoryChanged');
        } else if (tr.armed) {
          if (this.g.state.inventory.add('trap', 1) <= 0) return void events.emit('toast', { text: L('Nemáš místo v batohu.', 'No room in the backpack.'), kind: 'bad' });
          this.remove(tr);
          this.g.sfx('pickup');
          events.emit('inventoryChanged');
        } else {
          tr.armed = true;
          tr.lured = false;
          this.pose(tr);
          this.g.sfx('reload');
        }
      },
    };
    this.g.interactables.push(tr.it);
    this.list.push(tr);
    this.pose(tr);
    return tr;
  }

  private remove(tr: Trap): void {
    tr.obj.removeFromParent();
    this.g.interactables = this.g.interactables.filter((i) => i !== tr.it);
    this.list = this.list.filter((x) => x !== tr);
  }

  /** open jaws when armed, shut when sprung */
  private pose(tr: Trap): void {
    tr.jaws.forEach((j, k) => {
      const sd = k ? 1 : -1;
      j.rotation.x = tr.armed ? 0 : -sd * 1.35;
      j.position.y = tr.armed ? 0 : 0.03;
      // broken: one jaw bent out of line
      j.rotation.y = tr.broken && k ? 0.5 : 0;
      if (tr.broken && k) j.rotation.x = -0.5;
    });
  }

  /** an armed trap close enough for the animal at `pos` to notice (nobody else heading for it) */
  lure(pos: THREE.Vector3): Trap | null {
    let best: Trap | null = null;
    let bd = LURE_R;
    for (const tr of this.list) {
      if (!tr.armed || tr.lured || tr.broken) continue;
      const d = Math.hypot(tr.x - pos.x, tr.z - pos.z);
      if (d < bd) {
        bd = d;
        best = tr;
      }
    }
    return best;
  }

  /** the trap snaps shut – with the animal (`caught`) or empty */
  spring(tr: Trap, caught: boolean, name: string, rnd = Math.random): void {
    tr.armed = false;
    tr.lured = false;
    // one time in three the trap gets damaged: random parts are missing
    if (rnd() < TRAP_BREAK) {
      const ids = Object.keys(TRAP_BROKEN);
      tr.broken = ids[Math.floor(rnd() * ids.length) % ids.length];
    }
    this.pose(tr);
    this.g.sfx('hit_cut', { volume: 0.7 });
    const br = tr.broken ? ` ${L('Past se poškodila', 'The trap broke')} (${L(TRAP_BROKEN[tr.broken].cs, TRAP_BROKEN[tr.broken].en)}).` : '';
    events.emit('toast', {
      text: (caught ? `⊓ ${L('V pasti se chytil', 'Caught in the trap')}: ${name}!` : `⊓ ${L('Past sklapla naprázdno', 'The trap snapped shut on nothing')} – ${name} ${L('utíká pryč', 'bolts away')}.`) + br,
      kind: caught ? 'good' : 'info',
    });
  }

  serialize(): { x: number; z: number; a: boolean; b?: string }[] {
    return this.list.map((t) => ({ x: t.x, z: t.z, a: t.armed, b: t.broken }));
  }

  restore(d?: { x: number; z: number; a: boolean; b?: string }[]): void {
    for (const t of [...this.list]) this.remove(t);
    for (const t of d ?? []) this.add(t.x, t.z, t.a, t.b && TRAP_BROKEN[t.b] ? t.b : undefined);
  }
}
