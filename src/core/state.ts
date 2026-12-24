import { ITEMS } from '../data/items';
import { events } from './events';
import type { Lang } from './i18n';

export interface Slot {
  id: string;
  count: number;
  /** condition of a piece of clothing / armour (1 = new, 0 = worn out; missing = new) */
  dur?: number;
}

export class Inventory {
  slots: (Slot | null)[];
  /** carry limit per item (ammo without a pouch…); null = only the stack sizes limit it */
  cap: ((id: string) => number) | null = null;
  /** items sharing one carry limit (all kinds of arrows) */
  group: ((id: string) => string[] | null) | null = null;
  constructor(size: number) {
    this.slots = new Array(size).fill(null);
  }

  private capLeft(id: string): number {
    if (!this.cap) return Infinity;
    const ids = this.group?.(id) ?? [id];
    return Math.max(0, this.cap(id) - ids.reduce((n, x) => n + this.count(x), 0));
  }

  get size(): number {
    return this.slots.length;
  }

  grow(extra: number): void {
    for (let i = 0; i < extra; i++) this.slots.push(null);
    events.emit('inventoryChanged');
  }

  count(id: string): number {
    return this.slots.reduce((n, s) => (s && s.id === id ? n + s.count : n), 0);
  }

  /** How many of `id` would fit right now. */
  room(id: string): number {
    const max = ITEMS[id].maxStack;
    let r = 0;
    for (const s of this.slots) {
      if (!s) r += max;
      else if (s.id === id) r += max - s.count;
    }
    return Math.min(r, this.capLeft(id));
  }

  /** Adds as many as fit; returns the number actually added. */
  add(id: string, count = 1): number {
    const max = ITEMS[id].maxStack;
    count = Math.min(count, this.capLeft(id));
    if (count <= 0) return 0;
    let left = count;
    for (const s of this.slots) {
      if (left <= 0) break;
      if (s && s.id === id && s.count < max) {
        const k = Math.min(max - s.count, left);
        s.count += k;
        left -= k;
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (!this.slots[i]) {
        const k = Math.min(max, left);
        this.slots[i] = { id, count: k };
        left -= k;
      }
    }
    const added = count - left;
    if (added > 0) events.emit('inventoryChanged');
    return added;
  }

  remove(id: string, count = 1): boolean {
    if (this.count(id) < count) return false;
    let left = count;
    for (let i = this.slots.length - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const k = Math.min(s.count, left);
        s.count -= k;
        left -= k;
        if (s.count === 0) this.slots[i] = null;
      }
    }
    events.emit('inventoryChanged');
    return true;
  }

  has(recipe: Record<string, number>): boolean {
    return Object.entries(recipe).every(([id, n]) => this.count(id) >= n);
  }
}

export type Phase = 'collect' | 'build' | 'choose' | 'raise' | 'slaughter' | 'evening' | 'boss' | 'results';

export interface GameState {
  playerName: string;
  lang: Lang;
  phase: Phase;
  day: number;
  inventory: Inventory;
  /** Ids of world pickups already collected (so they don't respawn on load). */
  taken: Set<string>;
  flags: Record<string, boolean>;
  tutorialStep: number;
}

export function newGameState(playerName: string, lang: Lang): GameState {
  return {
    playerName,
    lang,
    phase: 'collect',
    day: 1,
    inventory: new Inventory(12),
    taken: new Set(),
    flags: {},
    tutorialStep: 0,
  };
}
