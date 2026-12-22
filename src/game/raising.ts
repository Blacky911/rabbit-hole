// Fattening simulation: three rabbits of one breed, fed and weighed over ≥10 cycles.
// Pure logic, no rendering.
import { BREEDS, endAge, refWeight, startAge, type BreedData, type BreedId } from '../data/breeds';
import { rng } from '../world/lowpoly';

export type FeedId = 'pellets' | 'hay' | 'carrot' | 'dandelion' | 'kale' | 'turbo';

export interface FeedDef {
  /** grams per inventory unit */
  grams: number;
  /** energy equivalent relative to complete pelleted feed */
  equiv: number;
  fiber: boolean;
  mutagen: number;
}

export const FEEDS: Record<FeedId, FeedDef> = {
  pellets: { grams: 100, equiv: 1.0, fiber: false, mutagen: 0 },
  hay: { grams: 50, equiv: 0.55, fiber: true, mutagen: 0 },
  carrot: { grams: 80, equiv: 0.25, fiber: true, mutagen: 0 },
  dandelion: { grams: 30, equiv: 0.3, fiber: true, mutagen: 0 },
  // kale (fresh, ~15 % DM): estimate, similar energy density to carrot, more protein/fibre
  kale: { grams: 60, equiv: 0.22, fiber: true, mutagen: 0 },
  turbo: { grams: 100, equiv: 1.25, fiber: false, mutagen: 1 },
};

/** number of feeding periods (testers: 1) – a live binding, see setCycles */
export let CYCLES = 5;
export function setCycles(n: number): void {
  CYCLES = n;
}

export interface LogRow {
  /** 0 = arrival weighing; k = end of interval k */
  cycle: number;
  day: number;
  age: number;
  /** grams actually given during this interval (row 0 has none) */
  feedTrue: number | null;
  weightTrue: number | null;
  feedEntered: number | null;
  weightEntered: number | null;
}

export interface RabbitSim {
  name: string;
  weight: number;
  /** individual growth potential (genetic variation) */
  indiv: number;
  fed: Record<FeedId, number>; // grams this interval
  totalFed: number;
  mutagen: number;
  watered: boolean;
  dirty: number; // cycles since last cleaning
  /** bedding already changed this period (a clean box can be mucked out once per period, even on day one) */
  cleanedNow?: boolean;
  weighedThisSession: boolean;
  rows: LogRow[];
  notes: string[];
}

export interface CycleReport {
  rabbit: string;
  gain: number;
  ratio: number;
  reasons: ('underfed' | 'starved' | 'nowater' | 'dirty' | 'nofiber' | 'turbo' | 'overfed')[];
}

export class Raising {
  readonly breed: BreedData;
  readonly rabbits: RabbitSim[];
  /** current interval index: session k means weigh row k and feed for interval k+1 */
  session = 0;
  readonly interval: number;
  age: number;
  day = 1;
  private rand: () => number;

  constructor(breedId: BreedId, names: string[], seed = Date.now()) {
    this.breed = BREEDS[breedId];
    this.rand = rng(seed);
    const a0 = startAge(this.breed);
    this.interval = (endAge(this.breed) - a0) / CYCLES;
    this.age = a0;
    const w0 = refWeight(this.breed, a0);
    this.rabbits = names.map((name) => {
      const indiv = 0.93 + this.rand() * 0.14;
      return {
        name,
        weight: w0 * (0.92 + this.rand() * 0.16),
        indiv,
        fed: emptyFed(),
        totalFed: 0,
        mutagen: 0,
        watered: false,
        dirty: 0,
        weighedThisSession: false,
        rows: [{ cycle: 0, day: 1, age: a0, feedTrue: null, weightTrue: null, feedEntered: null, weightEntered: null }],
        notes: [],
      };
    });
  }

  serialize(): object {
    return { breed: this.breed.id, rabbits: this.rabbits, session: this.session, age: this.age, day: this.day };
  }

  static restore(d: { breed: BreedId; rabbits: RabbitSim[]; session: number; age: number; day: number }): Raising {
    const R = new Raising(d.breed, d.rabbits.map((r) => r.name));
    R.rabbits.splice(0, R.rabbits.length, ...d.rabbits.map((r) => ({ ...r, fed: { ...emptyFed(), ...r.fed } })));
    R.session = d.session;
    R.age = d.age;
    R.day = d.day;
    return R;
  }

  get finished(): boolean {
    return this.session >= CYCLES;
  }

  /** Grams of complete feed the rabbit needs for the coming interval (reference intake). */
  recommended(r: RabbitSim): number {
    const scale = Math.pow(r.weight / refWeight(this.breed, this.age), 0.75);
    return Math.round(this.breed.intake * this.interval * scale);
  }

  fedGrams(r: RabbitSim): number {
    return Object.values(r.fed).reduce((a, b) => a + b, 0);
  }

  feed(r: RabbitSim, id: FeedId, units: number): void {
    const g = FEEDS[id].grams * units;
    r.fed[id] += g;
    r.mutagen += FEEDS[id].mutagen * units;
  }

  /** Scale reading in grams (integer). Marks the rabbit as weighed and stores the true value. */
  weigh(r: RabbitSim): number {
    const w = Math.round(r.weight);
    r.weighedThisSession = true;
    r.rows[this.session].weightTrue = w;
    return w;
  }

  /** The row the player edits for weight (current session) and for feed (next interval). */
  currentRows(r: RabbitSim): { weightRow: LogRow; feedRow: LogRow | null } {
    const weightRow = r.rows[this.session];
    const feedRow = this.finished ? null : r.rows[this.session + 1] ?? null;
    return { weightRow, feedRow };
  }

  allWeighed(): boolean {
    return this.rabbits.every((r) => r.weighedThisSession);
  }

  /** Advance time by one interval: apply growth, open next log rows. */
  sleep(): CycleReport[] {
    const reports: CycleReport[] = [];
    const a0 = this.age;
    const a1 = a0 + this.interval;
    for (const r of this.rabbits) {
      const reasons: CycleReport['reasons'] = [];
      const given = this.fedGrams(r);
      const eq = (Object.keys(r.fed) as FeedId[]).reduce((s, k) => s + r.fed[k] * FEEDS[k].equiv, 0);
      const fiber = (Object.keys(r.fed) as FeedId[]).reduce((s, k) => s + (FEEDS[k].fiber ? r.fed[k] : 0), 0);
      const req = this.recommended(r);
      const ratio = req > 0 ? eq / req : 1;
      const refGain = (refWeight(this.breed, a1) - refWeight(this.breed, a0)) * (r.weight / refWeight(this.breed, a0));
      let f: number;
      if (ratio <= 0.05) {
        f = -0.35;
        reasons.push('starved');
      } else if (ratio < 0.95) {
        f = Math.pow(ratio, 1.3);
        reasons.push('underfed');
      } else {
        f = 1 + 0.1 * (1 - Math.exp(-(ratio - 1) * 2));
        if (ratio > 1.4) reasons.push('overfed');
      }
      if (!r.watered) {
        f *= f > 0 ? 0.7 : 1.3;
        reasons.push('nowater');
      }
      if (r.dirty >= 2) {
        f *= f > 0 ? 0.9 : 1;
        reasons.push('dirty');
      }
      if (given > 0 && fiber / given < 0.08) {
        f *= f > 0 ? 0.92 : 1;
        reasons.push('nofiber');
      }
      if (r.fed.turbo > 0) {
        f *= 1 + 0.25 * Math.min(1, r.fed.turbo / Math.max(1, given));
        reasons.push('turbo');
      }
      const noise = 1 + (this.rand() + this.rand() - 1) * 0.06;
      const gain = refGain * r.indiv * f * noise;
      r.weight = Math.max(r.weight * 0.85, r.weight + gain);
      // close the interval's feed record
      const row = r.rows[this.session + 1];
      if (row) row.feedTrue = given;
      r.totalFed += given;
      r.fed = emptyFed();
      r.watered = false;
      r.dirty += 1;
      r.cleanedNow = false;
      r.weighedThisSession = false;
      reports.push({ rabbit: r.name, gain, ratio, reasons });
    }
    this.session += 1;
    this.age = a1;
    this.day += Math.round(this.interval);
    for (const r of this.rabbits) {
      if (!this.finished)
        r.rows.push({
          cycle: this.session + 1,
          day: this.day + Math.round(this.interval),
          age: Math.round(this.age + this.interval),
          feedTrue: null,
          weightTrue: null,
          feedEntered: null,
          weightEntered: null,
        });
      // the row for this session's weighing gets its real day/age
      const wr = r.rows[this.session];
      wr.day = this.day;
      wr.age = Math.round(this.age);
    }
    return reports;
  }

  /** Called once on arrival: opens the feed row for interval 1. */
  openFirstFeedRow(): void {
    for (const r of this.rabbits)
      if (r.rows.length === 1)
        r.rows.push({
          cycle: 1,
          day: this.day + Math.round(this.interval),
          age: Math.round(this.age + this.interval),
          feedTrue: null,
          weightTrue: null,
          feedEntered: null,
          weightEntered: null,
        });
  }

  /** Logbook accuracy over closed entries (rows of past sessions; `final` also closes the current one). */
  accuracy(final = false): { correct: number; total: number; missing: number } {
    let correct = 0;
    let total = 0;
    let missing = 0;
    for (const r of this.rabbits)
      for (const row of r.rows) {
        if (row.weightTrue !== null && (final || row.cycle < this.session)) {
          total++;
          if (row.weightEntered === null) missing++;
          else if (Math.abs(row.weightEntered - row.weightTrue) <= 1) correct++;
        }
        if (row.feedTrue !== null) {
          total++;
          if (row.feedEntered === null) missing++;
          else if (Math.abs(row.feedEntered - row.feedTrue) <= 1) correct++;
        }
      }
    return { correct, total, missing };
  }

  /** The rabbit that mutates: most suspicious feed, ties broken by weight. */
  mutantIndex(): number {
    let best = 0;
    this.rabbits.forEach((r, i) => {
      const b = this.rabbits[best];
      if (r.mutagen > b.mutagen || (r.mutagen === b.mutagen && r.weight > b.weight)) best = i;
    });
    return best;
  }

  fcr(r: RabbitSim): number {
    const w0 = r.rows[0].weightTrue ?? r.weight;
    const gain = r.weight - w0;
    return gain > 0 ? r.totalFed / gain : Infinity;
  }
}

function emptyFed(): Record<FeedId, number> {
  return { pellets: 0, hay: 0, carrot: 0, dandelion: 0, kale: 0, turbo: 0 };
}
