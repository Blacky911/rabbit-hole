// Small game crossing the garden now and then: hare, fox, pheasant and a roe deer (doe). They come over the
// fence, wander / graze (the fox sneaks to the hutch), bolt when she gets close (walking slowly gets her nearer)
// or when a gun goes off, and leave again. Round 18 adds a wild boar (tough, needs a good shot),
// mallards on the pond (a flock lands, swims, takes off together; a shot duck drifts to the shore), a badger
// (lives in a sett by the fence, hides in it and comes out again) and a rare red stag. No animal ever
// hurts her – in the story HP is only at stake once the rabbit has mutated. They can be hunted with any weapon; a kill is processed with a blade
// (knife, axe, shears, scythe) into meat, fur / hide and feathers for cooking and crafting warm clothes.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { Inventory } from '../core/state';
import type { MapMarker } from '../ui/map';
import { GARDEN_HALF, LAYOUT } from '../world/garden';
import { ball, box, cone, cyl, group } from '../world/lowpoly';
import { h } from '../ui/dom';
import type { Game, Interactable } from './game';
import type { WeaponId } from './weapons';
import { route } from './pathing';
import { TRAP_CATCH, type Trap } from './traps';

export type GameKind = 'hare' | 'fox' | 'pheasant' | 'deer' | 'boar' | 'duck' | 'badger' | 'stag';

interface KindDef {
  cs: string;
  en: string;
  hp: number;
  walk: number;
  run: number;
  /** distance at which she scares it (walking slowly: ×0.55) */
  flee: number;
  r: number;
  drops: Record<string, number>;
  /** materials it gives only sometimes: chance of one more */
  extra?: Record<string, number>;
  cry: string;
  weight: number;
  /** the hours it comes out (default: all day) */
  hours?: (hr: number) => boolean;
  /** false = not curious about traps (too big / on the water) */
  trap?: boolean;
}

/** dawn and dusk */
const dusk = (from: number, to: number) => (hr: number) => hr < from || hr > to;

const KINDS: Record<GameKind, KindDef> = {
  hare: { cs: 'Zajíc', en: 'Hare', hp: 18, walk: 1.6, run: 8.5, flee: 9, r: 0.3, drops: { haremeat: 1, harefur: 1, bones: 1 }, extra: { sinew: 0.4 }, cry: 'hare_squeal', weight: 40 },
  fox: { cs: 'Liška', en: 'Fox', hp: 30, walk: 2.2, run: 7.5, flee: 10, r: 0.35, drops: { foxfur: 1, claw: 2, fang: 1 }, extra: { fang: 0.5, claw: 0.5 }, cry: 'fox_yelp', weight: 10 },
  pheasant: { cs: 'Bažant', en: 'Pheasant', hp: 10, walk: 1.0, run: 9, flee: 7, r: 0.3, drops: { pheasantmeat: 1, feather: 3 }, extra: { feather: 0.5 }, cry: 'pheasant', weight: 32 },
  deer: { cs: 'Srna', en: 'Roe deer', hp: 55, walk: 1.4, run: 9.5, flee: 15, r: 0.55, drops: { venison: 2, deerhide: 1, sinew: 2, bones: 1 }, extra: { bones: 0.5 }, cry: 'deer_bark', weight: 18, hours: dusk(10, 16.5) },
  boar: { cs: 'Divočák', en: 'Wild boar', hp: 130, walk: 1.3, run: 7.5, flee: 11, r: 0.6, drops: { boarmeat: 3, boarhide: 1, tusk: 2, lard: 1, bones: 1 }, extra: { lard: 0.5 }, cry: 'boar_grunt', weight: 10, hours: dusk(9.5, 16.5), trap: false },
  duck: { cs: 'Kachna divoká', en: 'Mallard', hp: 9, walk: 0.6, run: 9, flee: 12, r: 0.25, drops: { duckmeat: 1, down: 2, feather: 1 }, extra: { down: 0.5 }, cry: 'duck_quack', weight: 16, trap: false },
  badger: { cs: 'Jezevec', en: 'Badger', hp: 45, walk: 1.0, run: 4.5, flee: 9, r: 0.35, drops: { badgerfur: 1, lard: 1, claw: 2 }, extra: { claw: 0.5, lard: 0.4 }, cry: 'badger_hiss', weight: 10, hours: dusk(9.5, 16.5) },
  stag: { cs: 'Jelen', en: 'Red stag', hp: 110, walk: 1.3, run: 11, flee: 22, r: 0.7, drops: { venison: 3, staghide: 1, antler: 1, sinew: 2, bones: 2 }, extra: { antler: 0.5 }, cry: 'stag_roar', weight: 7, hours: dusk(9, 17), trap: false },
};

/** kinds that come in a flock (mallards) */
const FLOCK: Partial<Record<GameKind, [number, number]>> = { duck: [2, 3] };

/** game and fish are processed with the kitchen knife only (an axe or the scythe would ruin the hide) */
export const BLADES: WeaponId[] = ['knife'];

/** land = a duck gliding down onto the pond; swim = on the water; home = a badger running back to its sett;
 *  den = hidden inside (comes out again later); emerge = climbing out */
type State = 'enter' | 'wander' | 'idle' | 'prowl' | 'leave' | 'flee' | 'fly' | 'dead' | 'land' | 'swim' | 'home' | 'den' | 'emerge' | 'charge';

/** free play only (round 20): these fight back. `near` = attacks when she comes this close standing up (0 = only when hit) */
const AGGRO: Partial<Record<GameKind, { dmg: [number, number]; knock: number; reach: number; near: number; speed: number }>> = {
  boar: { dmg: [15, 20], knock: 1.3, reach: 0.9, near: 6, speed: 0.8 },
  stag: { dmg: [18, 22], knock: 1.9, reach: 1.15, near: 0, speed: 0.75 },
  badger: { dmg: [6, 8], knock: 0.4, reach: 0.6, near: 3, speed: 1 },
};
/** a charge gives up after this long (s); below this share of HP it runs for it instead */
const CHARGE_MAX = 14;
const CHARGE_QUIT_HP = 0.35;

interface Animal {
  kind: GameKind;
  root: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D;
  legs: THREE.Object3D[];
  wings: THREE.Object3D[];
  meshes: THREE.Mesh[];
  pos: THREE.Vector3;
  yaw: number;
  state: State;
  t: number;
  life: number;
  target: THREE.Vector3;
  hp: number;
  vy: number;
  anim: number;
  squash: number;
  fleeDir: THREE.Vector3;
  barked?: boolean;
  item?: Interactable;
  /** seconds it has been watching a crouching player (it bolts after a while) */
  alert?: number;
  /** seconds without real progress (stuck on a corner) */
  stuckT?: number;
  /** hit by a war arrow: half the loot */
  spoiled?: boolean;
  /** arrows stuck in it (each one has a 50 % chance to be pulled out whole when it is processed) */
  arrows?: string[];
  /** what it gives, laid out once it is cut open (the player drags it into her backpack) */
  loot?: Inventory;
  /** an armed trap it is curious about and walks to */
  lure?: Trap;
  /** badger: times it went back into the sett */
  hides?: number;
  /** charging (free play): time to the next blow */
  biteCd?: number;
}

/** lying on the side: height of the torso centre when standing, half its width (its height when lying) */
const LIE: Record<GameKind, [number, number]> = { hare: [0.2, 0.15], fox: [0.34, 0.16], pheasant: [0.26, 0.12], deer: [0.78, 0.22], boar: [0.55, 0.3], duck: [0.1, 0.09], badger: [0.22, 0.17], stag: [1.0, 0.3] };

/** the stag is the roe deer's body, bigger */
const STAG_SCALE = 1.28;

/** how long an animal watches a crouched player before it bolts */
const ALERT_T = 1.6;

const leg = (len: number, r: number, color: string, x: number, y: number, z: number): THREE.Group => {
  const g = group(cyl(r, r * 0.8, len, color, 5, { y: -len / 2 }));
  g.position.set(x, y, z);
  return g;
};

function build(kind: GameKind): Pick<Animal, 'root' | 'body' | 'head' | 'legs' | 'wings'> {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  let head: THREE.Group;
  const legs: THREE.Group[] = [];
  const wings: THREE.Object3D[] = [];
  if (kind === 'hare') {
    const b = ball(0.16, '#8a6e4a', 1, { y: 0.2 });
    b.scale.set(1, 0.95, 1.6);
    body.add(b, ball(0.05, '#f2ead8', 0, { y: 0.24, z: -0.25 }), box(0.14, 0.12, 0.2, '#e8dcc0', { y: 0.12, z: 0.06 }));
    head = group(ball(0.085, '#8a6e4a', 1, { z: 0.04 }), ball(0.014, '#111', 0, { x: 0.05, y: 0.03, z: 0.08 }), ball(0.014, '#111', 0, { x: -0.05, y: 0.03, z: 0.08 }));
    for (const sd of [-1, 1]) {
      const ear = group(box(0.035, 0.2, 0.05, '#8a6e4a', { y: 0.1 }), box(0.036, 0.04, 0.051, '#1d1a16', { y: 0.19 }));
      ear.position.set(sd * 0.03, 0.05, -0.01);
      ear.rotation.set(-0.35, 0, sd * 0.15);
      head.add(ear);
    }
    head.position.set(0, 0.34, 0.24);
    legs.push(leg(0.12, 0.022, '#7a5e3a', -0.06, 0.12, 0.17), leg(0.12, 0.022, '#7a5e3a', 0.06, 0.12, 0.17));
    const hl = (x: number) => {
      const g = group(box(0.06, 0.1, 0.22, '#8a6e4a', { y: -0.06, z: 0.03 }));
      g.position.set(x, 0.14, -0.14);
      return g;
    };
    legs.push(hl(-0.1), hl(0.1));
  } else if (kind === 'fox') {
    const b = ball(0.17, '#d9752a', 1, { y: 0.34 });
    b.scale.set(0.95, 0.9, 1.9);
    body.add(b, box(0.14, 0.16, 0.2, '#f2ead8', { y: 0.3, z: 0.2 }));
    // bushy tail with a white tip
    const tail = group(cone(0.09, 0.45, '#d9752a', 6, { y: 0.22, rx: 0 }), ball(0.06, '#f2ead8', 0, { y: 0.47 }));
    tail.position.set(0, 0.34, -0.3);
    tail.rotation.x = -2.0;
    body.add(tail);
    head = group(
      ball(0.1, '#d9752a', 1, {}),
      cone(0.05, 0.16, '#d9752a', 5, { z: 0.12, rx: Math.PI / 2 }),
      ball(0.02, '#111', 0, { z: 0.2 }),
      box(0.12, 0.05, 0.08, '#f2ead8', { y: -0.04, z: 0.06 }),
      cone(0.04, 0.1, '#3a2418', 4, { x: 0.05, y: 0.11 }),
      cone(0.04, 0.1, '#3a2418', 4, { x: -0.05, y: 0.11 }),
      ball(0.013, '#111', 0, { x: 0.045, y: 0.03, z: 0.08 }),
      ball(0.013, '#111', 0, { x: -0.045, y: 0.03, z: 0.08 }),
    );
    head.position.set(0, 0.46, 0.36);
    for (const [x, z] of [[-0.08, 0.2], [0.08, 0.2], [-0.08, -0.2], [0.08, -0.2]]) legs.push(leg(0.26, 0.025, '#2a1d16', x, 0.27, z));
  } else if (kind === 'pheasant') {
    const b = ball(0.13, '#b8642a', 1, { y: 0.26 });
    b.scale.set(0.9, 0.9, 1.35);
    body.add(b, box(0.03, 0.02, 0.5, '#8a5a2a', { y: 0.32, z: -0.38, rx: -0.25 }), box(0.06, 0.012, 0.4, '#c9843a', { y: 0.31, z: -0.33, rx: -0.25 }));
    head = group(
      cyl(0.035, 0.045, 0.14, '#1f4a3a', 6, { y: -0.06 }),
      cyl(0.048, 0.048, 0.02, '#f2f2f2', 8, { y: -0.12 }),
      ball(0.05, '#1f3a5a', 0, {}),
      ball(0.03, '#d0302a', 0, { x: 0.03, z: 0.02 }),
      ball(0.03, '#d0302a', 0, { x: -0.03, z: 0.02 }),
      cone(0.015, 0.05, '#d9c28a', 4, { z: 0.06, rx: Math.PI / 2 }),
    );
    head.position.set(0, 0.48, 0.14);
    for (const x of [-0.04, 0.04]) legs.push(leg(0.16, 0.01, '#8a8070', x, 0.17, 0.02));
    for (const sd of [-1, 1]) {
      const w = group(box(0.26, 0.02, 0.16, '#a0582a', { x: sd * 0.13 }));
      w.position.set(sd * 0.08, 0.3, 0);
      w.visible = false;
      body.add(w);
      wings.push(w);
    }
  } else if (kind === 'boar') {
    // wild boar: heavy dark wedge-shaped body, bristly ridge, long snout with a pink-grey disc, curved tusks
    const fur = '#3d3229';
    const b = ball(0.36, fur, 1, { y: 0.55 });
    b.scale.set(0.85, 0.95, 1.65);
    body.add(b);
    const shoulders = ball(0.3, '#4a3d31', 1, { y: 0.62, z: 0.25 });
    shoulders.scale.set(0.95, 1.05, 1);
    body.add(shoulders);
    // the bristly ridge along the back
    for (let k = 0; k < 7; k++) body.add(box(0.05, 0.1, 0.09, '#241c16', { y: 0.92 - Math.abs(k - 2) * 0.03, z: 0.4 - k * 0.12, rx: -0.3 }));
    body.add(cyl(0.015, 0.01, 0.2, fur, 4, { y: 0.6, z: -0.6, rx: -2.4 }));
    const skull = ball(0.22, fur, 1, { z: -0.02 });
    skull.scale.set(0.95, 1, 1.1);
    head = group(
      skull,
      cone(0.2, 0.46, fur, 6, { z: 0.26, y: -0.03, rx: Math.PI / 2 }),
      cyl(0.08, 0.08, 0.04, '#8a7468', 8, { z: 0.5, y: -0.03, rx: Math.PI / 2 }),
      ball(0.022, '#111', 0, { x: 0.12, y: 0.09, z: 0.1 }),
      ball(0.022, '#111', 0, { x: -0.12, y: 0.09, z: 0.1 }),
      cone(0.06, 0.15, '#241c16', 4, { x: 0.13, y: 0.22, z: -0.06 }),
      cone(0.06, 0.15, '#241c16', 4, { x: -0.13, y: 0.22, z: -0.06 }),
      cone(0.022, 0.13, '#f2ecdc', 5, { x: 0.09, y: 0.02, z: 0.36, rx: -0.5 }),
      cone(0.022, 0.13, '#f2ecdc', 5, { x: -0.09, y: 0.02, z: 0.36, rx: -0.5 }),
    );
    head.position.set(0, 0.56, 0.62);
    for (const [x, z] of [[-0.15, 0.35], [0.15, 0.35], [-0.15, -0.35], [0.15, -0.35]]) legs.push(leg(0.34, 0.045, '#241c16', x, 0.36, z));
  } else if (kind === 'duck') {
    // mallard drake: grey-brown body, brown chest, white collar, glossy green head, yellow bill, curled tail
    const b = ball(0.12, '#8a8478', 1, { y: 0.1 });
    b.scale.set(0.9, 0.72, 1.55);
    body.add(b, ball(0.08, '#6a3e2a', 1, { y: 0.12, z: 0.1 }), box(0.05, 0.03, 0.08, '#2a2a2a', { y: 0.15, z: -0.2, rx: -0.5 }), ball(0.03, '#1f3a5a', 0, { x: 0.1, y: 0.13, z: -0.05 }), ball(0.03, '#1f3a5a', 0, { x: -0.1, y: 0.13, z: -0.05 }));
    head = group(
      cyl(0.035, 0.04, 0.1, '#1f5a3a', 6, { y: -0.05 }),
      cyl(0.042, 0.042, 0.015, '#f2f2f2', 8, { y: -0.09 }),
      ball(0.05, '#1f5a3a', 1, {}),
      box(0.04, 0.018, 0.08, '#e0b020', { z: 0.07, y: -0.01 }),
      ball(0.01, '#111', 0, { x: 0.04, y: 0.015, z: 0.02 }),
      ball(0.01, '#111', 0, { x: -0.04, y: 0.015, z: 0.02 }),
    );
    head.position.set(0, 0.25, 0.14);
    for (const sd of [-1, 1]) {
      const w = group(box(0.24, 0.015, 0.13, '#8a8478', { x: sd * 0.12 }), box(0.08, 0.016, 0.05, '#2f4fa0', { x: sd * 0.12, z: -0.02 }));
      w.position.set(sd * 0.07, 0.15, 0);
      w.visible = false;
      body.add(w);
      wings.push(w);
    }
  } else if (kind === 'badger') {
    // badger: low, wide, grey body, black legs, white head with two black stripes over the eyes
    const b = ball(0.2, '#8a8680', 1, { y: 0.22 });
    b.scale.set(1.15, 0.8, 1.6);
    body.add(b, box(0.26, 0.06, 0.4, '#5a5650', { y: 0.36 }), cone(0.05, 0.1, '#8a8680', 5, { y: 0.24, z: -0.33, rx: -1.9 }));
    head = group(
      cone(0.1, 0.26, '#f2f0ea', 6, { z: 0.08, rx: Math.PI / 2 }),
      box(0.035, 0.07, 0.24, '#1a1a1a', { x: 0.05, y: 0.035, z: 0.06 }),
      box(0.035, 0.07, 0.24, '#1a1a1a', { x: -0.05, y: 0.035, z: 0.06 }),
      ball(0.022, '#111', 0, { z: 0.21 }),
      ball(0.025, '#f2f0ea', 0, { x: 0.08, y: 0.06, z: -0.03 }),
      ball(0.025, '#f2f0ea', 0, { x: -0.08, y: 0.06, z: -0.03 }),
    );
    head.position.set(0, 0.24, 0.36);
    for (const [x, z] of [[-0.12, 0.2], [0.12, 0.2], [-0.12, -0.2], [0.12, -0.2]]) legs.push(leg(0.14, 0.04, '#1a1a1a', x, 0.14, z));
  } else {
    // roe deer (doe): slender, long legs, white rump patch, no antlers; the red stag is the same body bigger,
    // darker, with a shaggy neck and antlers
    const stag = kind === 'stag';
    const coat = stag ? '#7a4a2e' : '#a5774a';
    const dark = stag ? '#5a3520' : '#8a5f38';
    const b = ball(0.25, coat, 1, { y: 0.78 });
    b.scale.set(0.85, 0.95, 1.9);
    body.add(b, ball(0.12, stag ? '#d8c4a0' : '#f2ead8', 0, { y: 0.8, z: -0.42 }));
    const neck = cyl(stag ? 0.1 : 0.07, stag ? 0.13 : 0.09, 0.4, stag ? '#4a2e1e' : coat, 6, { y: 1.02, z: 0.38, rx: 0.55 });
    body.add(neck);
    head = group(
      ball(0.11, coat, 1, {}),
      cone(0.065, 0.18, coat, 5, { z: 0.13, y: -0.02, rx: Math.PI / 2 }),
      ball(0.03, '#1a1410', 0, { z: 0.23, y: -0.02 }),
      ball(0.017, '#111', 0, { x: 0.07, y: 0.03, z: 0.07 }),
      ball(0.017, '#111', 0, { x: -0.07, y: 0.03, z: 0.07 }),
    );
    for (const sd of [-1, 1]) {
      const ear = box(0.04, 0.14, 0.08, dark, { x: sd * 0.09, y: 0.12, z: -0.03, rz: sd * -0.45 });
      head.add(ear);
    }
    if (stag) {
      // antlers: a beam curving up and back with tines forward
      const bone = '#d9c9a8';
      for (const sd of [-1, 1]) {
        const beam = group(cyl(0.016, 0.022, 0.5, bone, 5, { y: 0.25 }));
        for (const [y, l] of [[0.1, 0.16], [0.24, 0.14], [0.38, 0.12], [0.5, 0.1]] as [number, number][]) beam.add(cyl(0.008, 0.013, l, bone, 4, { y, z: l / 2, rx: Math.PI / 2 - 0.5 }));
        beam.position.set(sd * 0.06, 0.1, -0.02);
        beam.rotation.set(-0.35, 0, sd * -0.45);
        head.add(beam);
      }
    }
    head.position.set(0, 1.22, 0.55);
    for (const [x, z] of [[-0.11, 0.3], [0.11, 0.3], [-0.11, -0.32], [0.11, -0.32]]) legs.push(leg(0.62, 0.032, dark, x, 0.66, z));
    if (stag) body.scale.setScalar(STAG_SCALE);
  }
  body.add(head);
  for (const l of legs) body.add(l);
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { root, body, head, legs, wings };
}

export class Wildlife {
  animals: Animal[] = [];
  private spawnT = 35;
  /** tests / screenshots: animals stand still */
  frozen = false;

  /** the badger's sett by the fence */
  readonly sett: { x: number; z: number };

  constructor(private g: Game) {
    this.sett = this.buildSett();
  }

  /** a mound of dug-out earth with a dark hole, in a free corner by the fence, facing into the garden */
  private buildSett(): { x: number; z: number } {
    const gd = this.g.garden;
    const cands: [number, number][] = [[-38, -37], [38, -37], [-39, -6], [39, 6], [-8, -40], [26, -40], [-38, 36]];
    const [x, z] = cands.find(([cx, cz]) => [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([dx, dz]) => gd.isFree(cx + dx, cz + dz))) ?? cands[0];
    const mound = ball(1.0, '#5e4a30', 1, { y: -0.55 });
    mound.scale.set(1.5, 1, 1.2);
    const yaw = Math.atan2(-x, -z);
    const hole = cyl(0.32, 0.32, 0.05, '#120d08', 10, { y: 0.16, z: 0.85, rx: Math.PI / 2 - 0.5 });
    const sett = group(mound, hole, ...[[-0.9, 1.1], [0.8, 1.2], [0.2, 1.5]].map(([sx, sz]) => ball(0.18, '#6e5838', 0, { x: sx, y: 0.02, z: sz })));
    sett.position.set(x, 0, z);
    sett.rotation.y = yaw;
    sett.traverse((o) => ((o as THREE.Mesh).isMesh && (o.receiveShadow = true)));
    this.g.scene.add(sett);
    gd.colliders.addCircle(x, z, 1.1);
    gd.exclude(x, z, 2.4, 2.4, 1);
    // where it pops out (in front of the hole)
    return { x: x + Math.sin(yaw) * 1.1, z: z + Math.cos(yaw) * 1.1 };
  }

  /** a random spot on the pond, clear of its rim and of the pier */
  private pondPoint(): THREE.Vector3 {
    const P = LAYOUT.pond;
    const pr = this.g.garden.pier;
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * (P.r - 1.3);
      const x = P.x + Math.cos(a) * d;
      const z = P.z + Math.sin(a) * d;
      if (!(Math.abs(z - pr.z) < pr.hw + 0.9 && x > Math.min(pr.x1, pr.x2) - 0.6 && x < Math.max(pr.x1, pr.x2) + 0.6)) return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3(P.x, 0, P.z - 1.5);
  }

  /** hidden in the sett: not there to see, hit or mark */
  private hidden(a: Animal): boolean {
    return a.state === 'den';
  }

  /** a new research morning: yesterday's kills are gone */
  newDay(): void {
    for (const a of [...this.animals]) this.remove(a);
    this.spawnT = 20 + Math.random() * 20;
  }

  private allowed(): boolean {
    const g = this.g;
    const ph = g.state.phase;
    return g.tutorialDone() && !g.combat.active && ['collect', 'raise', 'slaughter', 'evening'].includes(ph);
  }

  /** the last few kinds that came (newest last): keeps the mix varied instead of streaks of one kind */
  private recent: GameKind[] = [];

  private pickKind(): GameKind {
    const hr = this.g.env.hour;
    // deer, boar, badger and the stag come out in the morning and in the evening; one flock of ducks and one
    // badger at a time
    const here = (k: GameKind) => this.animals.some((a) => a.kind === k && a.state !== 'dead');
    let ok = (Object.keys(KINDS) as GameKind[]).filter((k) => (!KINDS[k].hours || KINDS[k].hours!(hr)) && !((k === 'duck' || k === 'badger') && here(k)));
    // never the same kind three times in a row
    const r = this.recent;
    if (r.length >= 2 && r[r.length - 1] === r[r.length - 2]) {
      const rest = ok.filter((k) => k !== r[r.length - 1]);
      if (rest.length) ok = rest;
    }
    // kinds seen lately are less likely (a soft shuffle bag); this evens the mix out, so the fox (weight 10)
    // ends up at ~15 % of all visitors over the day (12.5 % with the deer around, 17.5 % at midday)
    const w = (k: GameKind) => KINDS[k].weight * Math.pow(0.7, r.filter((x) => x === k).length);
    const sum = ok.reduce((n, k) => n + w(k), 0);
    let x = Math.random() * sum;
    let pick: GameKind = ok[0];
    for (const k of ok) {
      if ((x -= w(k)) < 0) {
        pick = k;
        break;
      }
    }
    r.push(pick);
    if (r.length > 3) r.shift();
    return pick;
  }

  /** random free lawn point inside the garden */
  private lawnPoint(near?: THREE.Vector3, r = 8): THREE.Vector3 {
    const H = GARDEN_HALF - 4;
    for (let i = 0; i < 30; i++) {
      const x = near ? near.x + (Math.random() - 0.5) * 2 * r : (Math.random() - 0.5) * 2 * H;
      const z = near ? near.z + (Math.random() - 0.5) * 2 * r : (Math.random() - 0.5) * 2 * H;
      if (Math.abs(x) < H && Math.abs(z) < H && this.g.garden.isFree(x, z) && !this.g.garden.isInsideHouse(x, z)) return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3((Math.random() - 0.5) * 20, 0, 10 + Math.random() * 10);
  }

  private edgePoint(): THREE.Vector3 {
    const E = GARDEN_HALF + 5;
    const s = (Math.random() - 0.5) * 2 * (GARDEN_HALF - 8);
    switch (Math.floor(Math.random() * 4)) {
      case 0:
        return new THREE.Vector3(E, 0, s);
      case 1:
        return new THREE.Vector3(-E, 0, s);
      case 2:
        return new THREE.Vector3(s, 0, E);
      default:
        return new THREE.Vector3(s, 0, -E);
    }
  }

  spawn(kind: GameKind = this.pickKind(), at?: THREE.Vector3): Animal {
    const m = build(kind);
    const pos = at?.clone() ?? (kind === 'badger' ? new THREE.Vector3(this.sett.x, -0.45, this.sett.z) : this.edgePoint());
    // ducks glide in high over the fence and land on the pond
    if (kind === 'duck' && !at) pos.y = 6 + Math.random() * 2;
    const orchard = new THREE.Vector3(LAYOUT.orchard.x, 0, LAYOUT.orchard.z);
    const a: Animal = {
      kind,
      ...m,
      meshes: [],
      pos,
      yaw: 0,
      state: kind === 'duck' ? (at ? 'swim' : 'land') : kind === 'badger' && !at ? 'emerge' : 'enter',
      t: 0,
      life: kind === 'deer' || kind === 'stag' ? 45 + Math.random() * 30 : kind === 'duck' || kind === 'boar' ? 50 + Math.random() * 30 : 30 + Math.random() * 30,
      target:
        kind === 'fox' ? new THREE.Vector3(LAYOUT.hutch.x + 2.2, 0, LAYOUT.hutch.z + (Math.random() - 0.5) * 3)
        : kind === 'duck' ? this.pondPoint()
        : kind === 'boar' ? this.lawnPoint(orchard, 9) // rooting for windfall apples
        : kind === 'badger' ? this.lawnPoint(new THREE.Vector3(this.sett.x, 0, this.sett.z), 7)
        : this.lawnPoint(),
      hp: KINDS[kind].hp,
      vy: 0,
      anim: Math.random() * 10,
      squash: 0,
      fleeDir: new THREE.Vector3(),
    };
    a.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) a.meshes.push(o as THREE.Mesh);
    });
    if (a.state === 'land') for (const w of a.wings) w.visible = true;
    a.root.position.copy(pos);
    this.g.scene.add(a.root);
    this.animals.push(a);
    return a;
  }

  /** a new visit: one animal, or a whole flock of ducks */
  spawnVisit(kind: GameKind = this.pickKind()): Animal[] {
    const fl = FLOCK[kind];
    const n = fl ? fl[0] + Math.floor(Math.random() * (fl[1] - fl[0] + 1)) : 1;
    const first = this.spawn(kind);
    const out = [first];
    for (let i = 1; i < n; i++) {
      const b = this.spawn(kind, first.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random(), (Math.random() - 0.5) * 3)));
      b.state = first.state;
      for (const w of b.wings) w.visible = b.state === 'land';
      b.target = kind === 'duck' ? this.pondPoint() : first.target.clone();
      out.push(b);
    }
    return out;
  }

  private remove(a: Animal): void {
    a.root.removeFromParent();
    this.animals = this.animals.filter((x) => x !== a);
    if (a.item) this.g.interactables = this.g.interactables.filter((i) => i !== a.item);
  }

  // ------------------------------------------------------------------ combat hooks
  meshes(): THREE.Object3D[] {
    return this.animals.filter((a) => a.state !== 'dead' && !this.hidden(a)).flatMap((a) => a.meshes);
  }

  ownerOf(o: THREE.Object3D): Animal | null {
    return this.animals.find((a) => a.state !== 'dead' && !this.hidden(a) && a.meshes.includes(o as THREE.Mesh)) ?? null;
  }

  /** a shot / swing hit an animal */
  hit(a: Animal, dmg: number, point: THREE.Vector3, dir: THREE.Vector3, weapon: WeaponId, arrow = ''): void {
    if (a.state === 'dead') return;
    // barbed war arrows tear the pelt and the meat
    if (arrow === 'arrowwar') a.spoiled = true;
    if (arrow) (a.arrows ??= []).push(arrow);
    // sneaking up crouched on an animal that has not bolted yet: a clean, double hit
    if (this.g.player.crouched && a.state !== 'flee' && a.state !== 'fly') {
      dmg *= 2;
      events.emit('toast', { text: L('🤫 Tichý zásah – dvojnásobné poškození!', '🤫 Silent hit – double damage!'), kind: 'good' });
    }
    a.hp -= dmg;
    this.g.combat.gore.spray(point, dir.clone().negate().add(new THREE.Vector3(0, 0.6, 0)), a.hp <= 0 ? 14 : 6, 3.5, 0.6);
    if (weapon === 'shovel') {
      a.squash = 1;
      this.g.sfx('squash');
    }
    if (a.hp <= 0) {
      this.kill(a);
      return;
    }
    this.g.sfx(KINDS[a.kind].cry, { volume: 0.8 });
    // free play: a wounded boar / stag / badger turns on her (until it is badly hurt)
    if (this.aggro(a) && a.hp > KINDS[a.kind].hp * CHARGE_QUIT_HP && a.pos.y < 0.5 && !this.hidden(a)) return this.charge(a);
    if (a.state === 'charge') a.state = 'wander';
    this.scare(a, this.g.player.pos);
  }

  /** free play only: the kinds that fight back */
  private aggro(a: Animal): (typeof AGGRO)[GameKind] | null {
    return this.g.mode === 'free' ? AGGRO[a.kind] ?? null : null;
  }

  /** it lowers its head, snorts – and goes for her */
  private charge(a: Animal): void {
    if (a.state === 'charge' || a.state === 'dead') return;
    a.state = 'charge';
    a.t = 0;
    a.biteCd = 0;
    a.alert = 0;
    if (a.lure) {
      a.lure.lured = false;
      a.lure = undefined;
    }
    this.g.sfx(KINDS[a.kind].cry, { volume: 1, pitch: 0.75 });
    const what = a.kind === 'boar' ? L('🐗 Divočák frká a řítí se na tebe!', '🐗 The boar snorts and charges at you!') : a.kind === 'stag' ? L('🦌 Zraněný jelen sklopil paroží a útočí!', '🦌 The wounded stag lowers its antlers and attacks!') : L('🦡 Jezevec syčí a jde po tobě!', '🦡 The badger hisses and goes for you!');
    events.emit('toast', { text: what, kind: 'bad' });
  }

  /** melee swing: hit the closest animal in the arc */
  melee(range: number, arc: number, dmg: number, weapon: WeaponId): boolean {
    const p = this.g.player;
    let best: Animal | null = null;
    let bd = Infinity;
    for (const a of this.animals) {
      if (a.state === 'dead' || this.hidden(a) || a.pos.y > 1.5) continue;
      const dx = a.pos.x - p.pos.x;
      const dz = a.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz) - KINDS[a.kind].r;
      let ang = Math.atan2(dx, dz) - p.yaw;
      ang = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      if (d <= range && ang <= arc + 0.3 && d < bd) {
        bd = d;
        best = a;
      }
    }
    if (!best) return false;
    const dir = best.pos.clone().sub(p.pos).setY(0).normalize();
    this.hit(best, dmg, best.pos.clone().setY(0.3), dir, weapon);
    return true;
  }

  /** a gunshot: everything within earshot bolts */
  noise(at: THREE.Vector3, r: number): void {
    for (const a of this.animals) if (a.state !== 'dead' && a.pos.distanceTo(at) < r) this.scare(a, at);
  }

  private scare(a: Animal, from: THREE.Vector3): void {
    if (a.state === 'charge' || a.state === 'flee' || a.state === 'fly' || a.state === 'dead' || a.state === 'home' || a.state === 'den') return;
    a.t = 0;
    this.g.sfx(KINDS[a.kind].cry, { volume: 0.6 });
    // the badger runs back into its sett
    if (a.kind === 'badger') {
      a.state = 'home';
      return;
    }
    a.fleeDir.copy(a.pos).sub(from).setY(0).normalize();
    if (a.fleeDir.lengthSq() < 0.5) a.fleeDir.set(1, 0, 0);
    const flies = a.kind === 'pheasant' || a.kind === 'duck';
    a.state = flies ? 'fly' : 'flee';
    if (flies) {
      a.vy = 5;
      for (const w of a.wings) w.visible = true;
    }
    // a flock takes off together
    if (a.kind === 'duck') for (const o of this.animals) if (o !== a && o.kind === 'duck') this.scare(o, from);
  }

  private kill(a: Animal, quiet = false): void {
    a.state = 'dead';
    a.t = 0;
    a.pos.y = Math.max(0, a.pos.y); // shot while climbing out of the sett
    a.root.visible = true;
    this.g.sfx(KINDS[a.kind].cry, { volume: 1, pitch: 0.8 });
    for (const w of a.wings) w.visible = false;
    const K = KINDS[a.kind];
    a.item = {
      x: a.pos.x,
      z: a.pos.z,
      radius: a.kind === 'duck' ? 1.9 : a.kind === 'boar' || a.kind === 'stag' ? 1.7 : 1.4,
      label: () => `${L('Zpracovat úlovek', 'Process the kill')}: ${L(K.cs, K.en)}`,
      enabled: () => a.state === 'dead' && a.t > 0.6,
      act: () => this.process(a),
      prio: 0.5,
    };
    this.g.interactables.push(a.item);
    if (!quiet) events.emit('toast', { text: `🎯 ${L('Ulovila jsi', 'You hunted')}: ${L(K.cs, K.en)}! ${L('Zpracuj úlovek nožem (E).', 'Process it with the knife (E).')}`, kind: 'good' });
  }

  /** the loot of a kill: fixed drops, the lucky extras, +1 of each with the hunter's charm, arrows that survived */
  private makeLoot(a: Animal): Inventory {
    const K = KINDS[a.kind];
    const loot = new Inventory(12);
    const charm = this.g.gear.lootBonus();
    const add = (id: string, n: number) => n > 0 && loot.add(id, n);
    const all = new Map<string, number>();
    for (const [id, n0] of Object.entries(K.drops)) all.set(id, (a.spoiled ? Math.floor(n0 / 2) : n0));
    for (const [id, p] of Object.entries(K.extra ?? {})) if (!a.spoiled && Math.random() < p) all.set(id, (all.get(id) ?? 0) + 1);
    for (const [id, n] of all) add(id, n > 0 ? n + charm : 0);
    // arrows stuck in the kill: each comes out whole with a 50 % chance
    const broke = (a.arrows ?? []).filter((ar) => Math.random() >= 0.5 || !add(ar, 1)).length;
    if (broke) events.emit('toast', { text: L(`${broke}× šíp se zlomil`, `${broke}× arrow broke`), kind: 'info' });
    if (a.spoiled) events.emit('toast', { text: L('Roztrhané útočným šípem – méně kořisti.', 'Torn by a war arrow – less loot.'), kind: 'info' });
    return loot;
  }

  /** E on a kill: cut it open with the knife and take what you want (drag & drop / click); empty = gone */
  private process(a: Animal): void {
    const g = this.g;
    if (!BLADES.some((b) => g.combat.owned.includes(b))) {
      events.emit('toast', { text: L('Zvěř zpracuješ jen nožem – leží na jídelním stole v domě.', 'Game can only be processed with the knife – it is on the dining table in the house.'), kind: 'bad' });
      g.sfx('error');
      return;
    }
    const K = KINDS[a.kind];
    if (!a.loot) {
      a.loot = this.makeLoot(a);
      g.sfx('hit_cut');
      g.combat.gore.spray(a.pos.clone().setY(0.2), new THREE.Vector3(0, 1, 0), 8, 2, 0.6);
      g.achievements.hunted(a.kind);
    }
    const loot = a.loot;
    g.gear.openStore(loot, {
      title: `🔪 ${L('Úlovek', 'Kill')}: ${L(K.cs, K.en)}`,
      name: L(K.cs, K.en),
      takeOnly: true,
      acts: (acts, move) => {
        h('button', 'primary', L('Vzít vše', 'Take all'), acts).onclick = () => loot.slots.forEach((x, i) => x && move(loot, g.state.inventory, i));
        h('span', 'small', L('Co si nevezmeš, zůstane ležet u zvířete. Až vybereš všechno, zbytky zmizí.', 'What you do not take stays with the carcass. Once you take everything, the remains are gone.'), acts).style.cssText = 'font-size:11px;color:var(--ink-dim);align-self:center';
      },
      onEmpty: () => {
        events.emit('toast', { text: `${L(K.cs, K.en)}: ${L('vše sebráno', 'all taken')}`, kind: 'good' });
        this.remove(a);
      },
    });
  }

  /** an unprocessed kill within r of p (it takes precedence over the spots around it) */
  carcassNear(p: THREE.Vector3, r: number): boolean {
    return this.animals.some((a) => a.state === 'dead' && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < r);
  }

  /** at night (sleep) the leftovers are gone – foxes and crows */
  clearCarcasses(): void {
    for (const a of this.animals.filter((x) => x.state === 'dead')) this.remove(a);
  }

  /** binoculars: name and a point above each animal (dead ones too) */
  sightings(): { name: string; pos: THREE.Vector3; dead: boolean }[] {
    return this.animals.filter((a) => !this.hidden(a)).map((a) => ({ name: L(KINDS[a.kind].cs, KINDS[a.kind].en), pos: a.pos.clone().setY(a.pos.y + (a.state === 'dead' ? LIE[a.kind][1] * 2 + 0.1 : LIE[a.kind][0] * 1.6 + 0.08)), dead: a.state === 'dead' }));
  }

  markers(): MapMarker[] {
    return this.animals.filter((a) => !this.hidden(a)).map((a) => ({ x: a.pos.x, z: a.pos.z, k: a.state === 'dead' ? 'carcass' : 'game' }) as MapMarker);
  }

  serialize(): { k: GameKind; x: number; z: number; loot?: Inventory['slots'] }[] {
    return this.animals.filter((a) => a.state === 'dead').map((a) => ({ k: a.kind, x: a.pos.x, z: a.pos.z, loot: a.loot?.slots }));
  }

  restore(d?: { k: GameKind; x: number; z: number; loot?: Inventory['slots'] }[]): void {
    for (const c of d ?? []) {
      const a = this.spawn(c.k, new THREE.Vector3(c.x, 0, c.z));
      this.kill(a, true);
      a.t = 5;
      if (c.loot) {
        a.loot = new Inventory(c.loot.length);
        a.loot.slots = c.loot;
      }
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number): void {
    if (this.allowed()) {
      this.spawnT -= dt;
      // a flock of ducks counts as one visit
      const living = new Set(this.animals.filter((a) => a.state !== 'dead').map((a) => (a.kind === 'duck' ? 'duck' : a))).size;
      if (this.spawnT <= 0) {
        this.spawnT = 40 + Math.random() * 35;
        if (living < 2) this.spawnVisit();
      }
    } else if (this.g.state.phase === 'boss') for (const a of [...this.animals]) if (a.state !== 'dead') this.remove(a);
    const pl = this.g.player;
    const slow = pl.vel.length() < 2.6;
    if (this.frozen) {
      for (const a of this.animals) {
        a.root.position.copy(a.pos);
        a.root.rotation.y = a.yaw;
      }
      return;
    }
    for (const a of [...this.animals]) this.step(a, dt, pl.pos, slow);
  }

  private moveTo(a: Animal, dir: THREE.Vector3, speed: number, dt: number, free = false): void {
    if (a.squash > 0 && a.state !== 'fly') return; // flattened by the shovel – lies still until it springs back
    const x0 = a.pos.x;
    const z0 = a.pos.z;
    let nx = a.pos.x + dir.x * speed * dt;
    let nz = a.pos.z + dir.z * speed * dt;
    const inside = Math.abs(nx) < GARDEN_HALF - 1 && Math.abs(nz) < GARDEN_HALF - 1;
    if (inside && !free) {
      const r = this.g.garden.colliders.resolve(nx, nz, KINDS[a.kind].r);
      nx = r.x;
      nz = r.z;
      const h = this.g.garden.houseRegion;
      const inHouse = (x: number, z: number) => x > h.x1 - 0.5 && x < h.x2 + 0.5 && z > h.z1 - 0.5 && z < h.z2 + 0.5;
      if (inHouse(nx, nz)) {
        // slide along the wall instead of stopping dead
        if (!inHouse(nx, z0)) nz = z0;
        else if (!inHouse(x0, nz)) nx = x0;
        else {
          nx = x0;
          nz = z0;
        }
      }
    }
    a.pos.x = nx;
    a.pos.z = nz;
    // stuck detector: hardly any progress while trying to move
    if (a.state !== 'fly' && speed > 0.3) {
      const moved = Math.hypot(nx - x0, nz - z0);
      a.stuckT = moved < speed * dt * 0.3 ? (a.stuckT ?? 0) + dt : Math.max(0, (a.stuckT ?? 0) - dt * 0.5);
    }
    const want = Math.atan2(dir.x, dir.z);
    let d = want - a.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.yaw += d * Math.min(1, dt * 8);
  }

  private step(a: Animal, dt: number, player: THREE.Vector3, slow: boolean): void {
    const K = KINDS[a.kind];
    a.t += dt;
    let speed = 0;
    const toT = a.target.clone().sub(a.pos).setY(0);
    const dist = toT.length();
    const dP = Math.hypot(player.x - a.pos.x, player.z - a.pos.z);
    const crouch = this.g.player.crouched;
    // crouched she is hard to make out: a much shorter range, and it first stops to look before it bolts
    const range = K.flee * (crouch ? 0.3 : slow ? 0.55 : 1);
    const calm = !['dead', 'flee', 'fly', 'land', 'home', 'den', 'charge'].includes(a.state);
    const ag = this.aggro(a);
    // free play: standing up too close to a boar or a badger = it attacks (crouched she can still sneak by)
    if (calm && ag && ag.near && !crouch && dP < ag.near && a.pos.y < 0.5 && !this.g.player.dead) this.charge(a);
    else if (calm && ag && a.kind === 'boar' && !crouch && dP < range) {
      // a boar does not bolt from her – it stands its ground and watches until she comes too close
      a.alert = Math.min(1, (a.alert ?? 0) + dt);
    } else if (calm && dP < range) {
      if (crouch) {
        a.alert = (a.alert ?? 0) + dt;
        if (a.alert > ALERT_T) this.scare(a, player);
      } else this.scare(a, player);
    } else if (a.alert) a.alert = Math.max(0, a.alert - dt * 0.5);
    const wary = calm && (a.alert ?? 0) > 0;
    // an armed trap nearby: curiosity wins – it walks over, and 3 times out of 4 it is caught
    if (calm && !wary && K.trap !== false && a.state !== 'enter' && a.state !== 'leave' && a.state !== 'emerge' && a.pos.y < 0.5) {
      const tr = a.lure ?? this.g.traps.lure(a.pos);
      if (tr && !tr.armed) a.lure = undefined;
      else if (tr) {
        a.lure = tr;
        tr.lured = true;
        if (a.state !== 'wander') {
          a.state = 'wander';
          a.t = 0;
        }
        a.target.set(tr.x, 0, tr.z);
        a.life = Math.max(a.life, 6);
        if (Math.hypot(a.pos.x - tr.x, a.pos.z - tr.z) < 0.5) {
          a.lure = undefined;
          const name = L(K.cs, K.en);
          if (Math.random() < TRAP_CATCH) {
            this.g.traps.spring(tr, true, name);
            a.pos.set(tr.x, 0, tr.z);
            a.root.position.copy(a.pos);
            this.kill(a, true);
          } else {
            this.g.traps.spring(tr, false, name);
            this.scare(a, new THREE.Vector3(tr.x, 0, tr.z));
          }
          return;
        }
      }
    } else if (a.lure && !calm) {
      a.lure.lured = false;
      a.lure = undefined;
    }
    switch (a.state) {
      case 'enter':
      case 'wander':
      case 'leave':
        speed = wary ? 0 : K.walk * (a.state === 'enter' ? 1.6 : 1);
        if (wary) break;
        if (dist > 0.4) {
          const way = route(a.pos, a.target, K.r + 0.4);
          this.moveTo(a, way.clone().sub(a.pos).setY(0).normalize(), speed, dt);
          if ((a.stuckT ?? 0) > 0.8) this.unstick(a);
        } else if (a.state === 'leave') {
          this.remove(a);
          return;
        } else {
          a.state = a.kind === 'fox' && a.t < 30 ? 'prowl' : 'idle';
          a.t = 0;
        }
        if (a.state === 'wander' && a.life <= 0) this.leave(a);
        break;
      case 'charge': {
        const A = AGGRO[a.kind]!;
        const p = this.g.player;
        const inHouse = this.g.garden.isInsideHouse(player.x, player.z, p.pos.y);
        if (a.t > CHARGE_MAX || p.dead || inHouse || this.g.state.phase === 'boss' || this.g.mode !== 'free') {
          // gives up: back to the forest (the badger into its sett)
          a.state = 'wander';
          this.leave(a);
          break;
        }
        const to = player.clone().sub(a.pos).setY(0);
        if (a.t < 0.7) {
          // wind-up: head down, facing her
          a.yaw += Math.atan2(Math.sin(Math.atan2(to.x, to.z) - a.yaw), Math.cos(Math.atan2(to.x, to.z) - a.yaw)) * Math.min(1, dt * 8);
          break;
        }
        a.biteCd = (a.biteCd ?? 0) - dt;
        if ((a.biteCd ?? 0) > 0.7) {
          // after a blow it backs off a little before going again
          speed = K.walk * 1.4;
          this.moveTo(a, to.clone().normalize().negate(), speed, dt);
        } else if (dP > K.r + A.reach) {
          speed = K.run * A.speed;
          const way = route(a.pos, player, K.r + 0.4);
          this.moveTo(a, way.clone().sub(a.pos).setY(0).normalize(), speed, dt);
          if ((a.stuckT ?? 0) > 0.8) this.unstick(a);
        } else if ((a.biteCd ?? 0) <= 0) {
          const dmg = A.dmg[0] + Math.round(Math.random() * (A.dmg[1] - A.dmg[0]));
          this.g.combat.hurt(dmg, a.pos.clone(), A.knock, true);
          this.g.sfx(a.kind === 'badger' ? 'hit_cut' : 'hit_blunt', { volume: 0.9 });
          a.biteCd = a.kind === 'badger' ? 1.2 : 1.8;
        }
        break;
      }
      case 'idle':
        // graze / peck, then wander on (or leave)
        if (a.t > 2.5 + Math.random() * 3) {
          if (a.life <= 0) this.leave(a);
          else {
            // the badger stays near its sett, the boar near the orchard
            const near = a.kind === 'badger' ? new THREE.Vector3(this.sett.x, 0, this.sett.z) : a.pos;
            a.target = this.lawnPoint(near, a.kind === 'deer' || a.kind === 'stag' ? 10 : a.kind === 'badger' ? 7 : 6);
            a.state = 'wander';
            a.t = 0;
          }
        }
        break;
      case 'prowl': {
        // the fox circles the hutch – the rabbits panic, Max barks
        const c = new THREE.Vector3(LAYOUT.hutch.x, 0, LAYOUT.hutch.z);
        const ang = a.t * 0.5;
        const tgt = c.clone().add(new THREE.Vector3(Math.cos(ang) * 3.2, 0, Math.sin(ang) * 3.2));
        speed = wary ? 0 : K.walk;
        if (!wary) this.moveTo(a, tgt.sub(a.pos).setY(0).normalize(), speed, dt);
        if (!a.barked && a.t > 1.5) {
          a.barked = true;
          this.g.sfx('dog_bark', { volume: 0.7 });
          this.g.sfx('rabbit_thump', { volume: 0.6 });
          events.emit('toast', { text: L('🦊 Liška obchází králíkárnu! Max štěká.', '🦊 A fox is prowling around the hutch! Max is barking.'), kind: 'info' });
        }
        if (Math.random() < dt * 0.4) this.g.sfx('rabbit_squeak', { volume: 0.4 });
        if (a.t > 14) this.leave(a);
        break;
      }
      case 'flee': {
        speed = K.run;
        // away from her, bending towards the nearest fence; hares zig-zag
        // round the buildings towards a point far away in the flight direction
        const far = a.pos.clone().addScaledVector(a.fleeDir, 40);
        const d = route(a.pos, far, K.r + 0.4).sub(a.pos).setY(0).normalize();
        if (a.kind === 'hare') d.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(a.t * 7) * 0.6);
        this.moveTo(a, d, speed, dt, Math.abs(a.pos.x) > GARDEN_HALF - 3 || Math.abs(a.pos.z) > GARDEN_HALF - 3);
        // blocked by something: turn away from it (not back towards her)
        if ((a.stuckT ?? 0) > 0.5) this.unstick(a, player);
        if (Math.abs(a.pos.x) > GARDEN_HALF + 6 || Math.abs(a.pos.z) > GARDEN_HALF + 6) {
          this.remove(a);
          return;
        }
        break;
      }
      case 'fly': {
        speed = 9;
        a.vy = Math.max(-0.5, a.vy - dt * 4);
        a.pos.y = Math.min(6, Math.max(0, a.pos.y + a.vy * dt));
        this.moveTo(a, a.fleeDir, speed, dt, true);
        if (a.pos.distanceTo(player) > 70 || Math.abs(a.pos.x) > GARDEN_HALF + 25 || Math.abs(a.pos.z) > GARDEN_HALF + 25) {
          this.remove(a);
          return;
        }
        break;
      }
      case 'land': {
        // glide down onto the pond, lower the closer it gets
        if (dist > 0.3) {
          speed = Math.min(8, dist * 2 + 1);
          a.pos.y = Math.max(0, Math.min(a.pos.y, dist * 0.3));
          this.moveTo(a, toT.normalize(), speed, dt, true);
        } else {
          a.state = 'swim';
          a.t = 0;
          a.pos.y = 0;
          for (const w of a.wings) w.visible = false;
          a.target = this.pondPoint();
        }
        break;
      }
      case 'swim':
        // paddle slowly about the pond; when its time is up the flock takes off
        if (dist > 0.3) {
          speed = K.walk;
          this.moveTo(a, toT.normalize(), speed, dt, true);
        } else if (Math.random() < dt * 0.4) a.target = this.pondPoint();
        a.pos.y = Math.sin(a.t * 2 + a.anim) * 0.008;
        if (a.life <= 0) this.scare(a, a.pos.clone().add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5)));
        break;
      case 'emerge':
        // the badger climbs out of its sett
        a.pos.y = Math.min(0, -0.45 + a.t * 0.35);
        if (a.pos.y >= 0) {
          a.state = 'wander';
          a.t = 0;
          a.target = this.lawnPoint(new THREE.Vector3(this.sett.x, 0, this.sett.z), 7);
        }
        break;
      case 'home': {
        // back to the sett as fast as its short legs go, then down the hole
        const home = new THREE.Vector3(this.sett.x, 0, this.sett.z);
        speed = K.run;
        if (a.pos.distanceTo(home) > 0.4) {
          const way = route(a.pos, home, K.r + 0.4);
          this.moveTo(a, way.clone().sub(a.pos).setY(0).normalize(), speed, dt);
          if ((a.stuckT ?? 0) > 1.2) {
            a.stuckT = 0;
            a.pos.lerp(home, 0.15);
          }
        } else {
          a.state = 'den';
          a.t = 0;
          a.hides = (a.hides ?? 0) + 1;
          a.root.visible = false;
          if (a.lure) a.lure.lured = false;
          a.lure = undefined;
        }
        break;
      }
      case 'den':
        // after a while, when she has gone away, it peeks out again (only a few times a visit)
        if (a.life <= 0 || (a.hides ?? 0) >= 3) {
          if (a.t > 1) {
            this.remove(a);
            return;
          }
        } else if (a.t > 22 && dP > 14) {
          a.state = 'emerge';
          a.t = 0;
          a.pos.set(this.sett.x, -0.45, this.sett.z);
          a.root.visible = true;
          a.life = Math.max(a.life, 20);
        }
        break;
      case 'dead':
        // a duck shot on the pond drifts to the shore, where she can reach it
        if (a.kind === 'duck' && a.pos.y <= 0.01) {
          const P = LAYOUT.pond;
          const dx = a.pos.x - P.x;
          const dz = a.pos.z - P.z;
          const d = Math.hypot(dx, dz);
          const edge = P.r - 0.25;
          if (d < edge) {
            const nd = Math.min(edge, d + dt * 0.8);
            const ux = d > 0.01 ? dx / d : 1;
            const uz = d > 0.01 ? dz / d : 0;
            a.pos.x = P.x + ux * nd;
            a.pos.z = P.z + uz * nd;
            if (a.item) {
              a.item.x = a.pos.x;
              a.item.z = a.pos.z;
            }
          }
        }
        // fall down (a shot pheasant drops from the sky) and lie on the side
        if (a.pos.y > 0) {
          a.vy -= dt * 12;
          a.pos.y = Math.max(0, a.pos.y + a.vy * dt);
          if (a.item) {
            a.item.x = a.pos.x;
            a.item.z = a.pos.z;
          }
        }
        {
          // roll onto the side about the body's centre, so the torso ends up lying ON the ground (not in it)
          const th = Math.min(Math.PI / 2, a.t * 5);
          const [c, w] = LIE[a.kind];
          a.body.rotation.z = th;
          a.body.position.set(c * Math.sin(th), w * Math.sin(th), 0);
        }
        break;
    }
    if (a.state !== 'dead') a.life -= dt;
    if (a.squash > 0 && a.state !== 'fly') speed = 0; // flat: legs still too
    // animation: legs, hop, head down while grazing, wing flaps
    const run = speed / Math.max(1, K.run);
    a.anim += dt * (4 + speed * 2.2);
    const s = Math.sin(a.anim);
    a.legs.forEach((l, i) => (l.rotation.x = a.state === 'dead' ? 0.4 : s * (i % 2 ? 1 : -1) * Math.min(0.9, speed * 0.25)));
    if (a.kind === 'hare') a.body.position.y = a.state !== 'dead' && speed > 0 ? Math.abs(s) * 0.12 * Math.min(1, speed / 3) : a.body.position.y;
    a.head.rotation.x = a.state === 'charge' ? 0.5 : wary ? -0.25 : a.state === 'idle' ? (a.kind === 'pheasant' ? 0.9 + Math.sin(a.t * 9) * 0.35 : 0.7) : 0;
    for (const w of a.wings) w.rotation.z = Math.sin(a.t * 24) * 0.9 * (w.position.x > 0 ? 1 : -1);
    void run;
    // cartoon squash (shovel)
    if (a.squash > 0) a.squash = Math.max(0, a.squash - dt * 0.45);
    const q = a.squash > 0 ? Math.min(1, a.squash * 3) : 0;
    a.root.scale.set(1 + q * 0.55, 1 - q * 0.7, 1 + q * 0.55);
    a.root.position.copy(a.pos);
    a.root.rotation.y = a.yaw;
  }

  /** stuck on a corner: a new goal (wandering), another fence side (leaving) or a sharp turn (fleeing) */
  private unstick(a: Animal, player?: THREE.Vector3): void {
    a.stuckT = 0;
    if (a.state === 'flee' && player) {
      const away = a.pos.clone().sub(player).setY(0).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const l = a.fleeDir.clone().applyAxisAngle(up, 1.6 + Math.random() * 0.6);
      const r = a.fleeDir.clone().applyAxisAngle(up, -1.6 - Math.random() * 0.6);
      a.fleeDir.copy(l.dot(away) >= r.dot(away) ? l : r);
    } else if (a.state === 'leave') {
      const p = a.pos;
      const E = GARDEN_HALF + 5;
      const opts = [new THREE.Vector3(E, 0, p.z), new THREE.Vector3(-E, 0, p.z), new THREE.Vector3(p.x, 0, E), new THREE.Vector3(p.x, 0, -E)];
      a.target = opts[Math.floor(Math.random() * 4)];
    } else {
      a.target = this.lawnPoint(a.pos, 8);
      if (a.state === 'enter') a.state = 'wander';
    }
  }

  private leave(a: Animal): void {
    a.t = 0;
    if (a.kind === 'badger') {
      a.state = 'home';
      a.hides = 3;
      return;
    }
    if (a.kind === 'duck') {
      this.scare(a, a.pos.clone().add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5)));
      return;
    }
    a.state = 'leave';
    // the nearest fence side
    const p = a.pos;
    const E = GARDEN_HALF + 5;
    const opts = [new THREE.Vector3(E, 0, p.z), new THREE.Vector3(-E, 0, p.z), new THREE.Vector3(p.x, 0, E), new THREE.Vector3(p.x, 0, -E)];
    opts.sort((x, y) => x.distanceTo(p) - y.distanceTo(p));
    a.target = opts[0];
  }
}
