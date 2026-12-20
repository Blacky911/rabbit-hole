// Weapon definitions + low-poly models. The model's grip is at the origin and the tool extends along -Y
// (continuing the forearm); the player rotates it forward.
import * as THREE from 'three';
import { L } from '../core/L';
import { box, cone, cyl, group } from '../world/lowpoly';
import type { SwingStyle } from '../entities/player';
import { HOUSE_SPOTS, LAYOUT } from '../world/garden';

export type WoundType =
  | 'bruise'
  | 'scratch4'
  | 'dent'
  | 'dentSmall'
  | 'holes3'
  | 'cut'
  | 'snip'
  | 'gash'
  | 'longCut'
  | 'holeSmall'
  | 'holeMid'
  | 'holeBig'
  | 'saw';

export type WeaponId = 'stick' | 'nailbat' | 'rake' | 'hammer' | 'shovel' | 'pitchfork' | 'knife' | 'shears' | 'axe' | 'scythe' | 'bow' | 'pistol' | 'vz58' | 'shotgun' | 'chainsaw';

export interface WeaponDef {
  id: WeaponId;
  cs: string;
  en: string;
  kind: 'melee' | 'gun' | 'saw';
  damage: number;
  range: number;
  /** half-angle of the melee arc in radians */
  arc: number;
  cooldown: number;
  wound: WoundType;
  knockback: number;
  /** chance to sever an ear on hit (shears/axe) */
  sever?: number;
  /** guns */
  magazine?: number;
  ammoItem?: 'ammo9' | 'shells' | 'ammo762' | 'arrow';
  pellets?: number;
  spread?: number;
  reload?: number;
  color: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  stick: { id: 'stick', cs: 'Klacek', en: 'Stick', kind: 'melee', damage: 8, range: 1.7, arc: 0.9, cooldown: 0.42, wound: 'bruise', knockback: 0.3, color: '#7a5634' },
  nailbat: { id: 'nailbat', cs: 'Klacek s hřebíky', en: 'Nail bat', kind: 'melee', damage: 16, range: 1.7, arc: 0.9, cooldown: 0.5, wound: 'holes3', knockback: 0.5, color: '#7a5634' },
  rake: { id: 'rake', cs: 'Hrábě', en: 'Rake', kind: 'melee', damage: 10, range: 2.1, arc: 0.8, cooldown: 0.6, wound: 'scratch4', knockback: 0.2, color: '#a87c4f' },
  hammer: { id: 'hammer', cs: 'Kladivo', en: 'Hammer', kind: 'melee', damage: 18, range: 1.4, arc: 0.8, cooldown: 0.48, wound: 'dentSmall', knockback: 0.4, color: '#7b5a3a' },
  shovel: { id: 'shovel', cs: 'Lopata', en: 'Shovel', kind: 'melee', damage: 22, range: 1.9, arc: 0.9, cooldown: 0.8, wound: 'dent', knockback: 1.2, color: '#6b6f73' },
  pitchfork: { id: 'pitchfork', cs: 'Vidle', en: 'Pitchfork', kind: 'melee', damage: 25, range: 2.4, arc: 0.45, cooldown: 0.7, wound: 'holes3', knockback: 0.8, color: '#8a9399' },
  knife: { id: 'knife', cs: 'Kuchyňský nůž', en: 'Kitchen knife', kind: 'melee', damage: 15, range: 1.25, arc: 0.8, cooldown: 0.28, wound: 'cut', knockback: 0.1, color: '#c9d1d6' },
  shears: { id: 'shears', cs: 'Zahradní nůžky', en: 'Garden shears', kind: 'melee', damage: 14, range: 1.35, arc: 0.6, cooldown: 0.55, wound: 'snip', knockback: 0.2, sever: 0.35, color: '#d14b3a' },
  axe: { id: 'axe', cs: 'Sekera', en: 'Axe', kind: 'melee', damage: 40, range: 1.75, arc: 0.7, cooldown: 0.9, wound: 'gash', knockback: 0.7, sever: 0.2, color: '#8f979c' },
  scythe: { id: 'scythe', cs: 'Kosa', en: 'Scythe', kind: 'melee', damage: 30, range: 2.7, arc: 1.25, cooldown: 1.0, wound: 'longCut', knockback: 0.4, color: '#b9c0c5' },
  bow: { id: 'bow', cs: 'Luk', en: 'Bow', kind: 'gun', damage: 42, range: 32, arc: 0, cooldown: 0.35, wound: 'holeMid', knockback: 0.5, magazine: 1, ammoItem: 'arrow', pellets: 1, spread: 0.012, reload: 0.65, color: '#8a5a35' },
  pistol: { id: 'pistol', cs: 'Pistole', en: 'Pistol', kind: 'gun', damage: 25, range: 30, arc: 0, cooldown: 0.3, wound: 'holeSmall', knockback: 0.2, magazine: 8, ammoItem: 'ammo9', pellets: 1, spread: 0.03, reload: 1.2, color: '#2e3236' },
  vz58: { id: 'vz58', cs: 'SA vz. 58', en: 'SA vz. 58', kind: 'gun', damage: 35, range: 35, arc: 0, cooldown: 0.105, wound: 'holeMid', knockback: 0.25, magazine: 30, ammoItem: 'ammo762', pellets: 1, spread: 0.045, reload: 2.0, color: '#4a4f3a' },
  shotgun: { id: 'shotgun', cs: 'Brokovnice', en: 'Shotgun', kind: 'gun', damage: 10, range: 16, arc: 0, cooldown: 0.9, wound: 'holeBig', knockback: 2.2, magazine: 2, ammoItem: 'shells', pellets: 9, spread: 0.16, reload: 1.6, color: '#5a3d27' },
  chainsaw: { id: 'chainsaw', cs: 'Motorová pila', en: 'Chainsaw', kind: 'saw', damage: 10, range: 1.6, arc: 0.6, cooldown: 0.09, wound: 'saw', knockback: 0.05, color: '#f07c1f' },
};

export const WEAPON_ORDER: WeaponId[] = ['stick', 'nailbat', 'rake', 'hammer', 'shovel', 'pitchfork', 'knife', 'shears', 'axe', 'scythe', 'bow', 'pistol', 'vz58', 'shotgun', 'chainsaw'];

/** How each melee weapon is swung (player animation). */
export function swingStyle(id: WeaponId): SwingStyle {
  switch (id) {
    case 'scythe':
    case 'stick':
    case 'nailbat':
      return 'sweep';
    case 'pitchfork':
    case 'knife':
    case 'shears':
      return 'stab';
    default:
      return 'chop';
  }
}

/** Attach a weapon model to the right hand with the right grip orientation. */
export function holdWeapon(m: THREE.Object3D, id: WeaponId): void {
  const kind = WEAPONS[id].kind;
  if (kind === 'gun' || kind === 'saw') m.rotation.set(Math.PI / 2, 0, 0);
  // scythe: blade turned to lead the right-to-left sweep
  else if (id === 'scythe') m.rotation.set(-1.15, Math.PI / 2, 0);
  else m.rotation.set(-1.1, 0, 0);
}

export function weaponName(id: WeaponId): string {
  return L(WEAPONS[id].cs, WEAPONS[id].en);
}

/** Model with the grip at the origin, extending along -Y. */
export function weaponModel(id: WeaponId): THREE.Group {
  const wood = '#8a6038';
  const steel = '#9aa3a9';
  switch (id) {
    case 'stick':
      return group(cyl(0.025, 0.035, 1.0, '#6e4b2c', 5, { y: -0.4, rz: 0.05 }), cyl(0.012, 0.015, 0.25, '#6e4b2c', 4, { y: -0.55, x: 0.06, rz: 0.6 }));
    case 'nailbat':
      return group(
        cyl(0.025, 0.045, 0.95, '#6e4b2c', 6, { y: -0.42 }),
        ...Array.from({ length: 7 }, (_, i) =>
          box(0.12, 0.008, 0.008, '#b9c0c5', { y: -0.62 - (i % 4) * 0.07, ry: i * 0.9, x: 0 }),
        ),
      );
    case 'rake':
      return group(
        cyl(0.02, 0.02, 1.5, wood, 5, { y: -0.6 }),
        box(0.4, 0.04, 0.04, steel, { y: -1.35 }),
        ...Array.from({ length: 6 }, (_, i) => box(0.015, 0.12, 0.015, steel, { x: -0.18 + i * 0.072, y: -1.4, z: 0.04 })),
      );
    case 'hammer':
      return group(cyl(0.022, 0.022, 0.38, wood, 5, { y: -0.14 }), box(0.06, 0.06, 0.18, '#5d6166', { y: -0.33, z: 0.03 }));
    case 'shovel':
      return group(cyl(0.02, 0.02, 1.2, wood, 5, { y: -0.5 }), box(0.24, 0.32, 0.03, '#a3abb1', { y: -1.25 }), box(0.12, 0.04, 0.04, wood, { y: 0.1 }));
    case 'pitchfork':
      return group(
        cyl(0.02, 0.02, 1.4, wood, 5, { y: -0.55 }),
        box(0.22, 0.04, 0.03, steel, { y: -1.25 }),
        ...[-0.09, 0, 0.09].map((x) => cone(0.015, 0.3, steel, 4, { x, y: -1.42, rx: Math.PI })),
      );
    case 'knife':
      return group(box(0.03, 0.1, 0.025, '#2a2a2a', { y: -0.03 }), box(0.035, 0.2, 0.008, '#dfe5e8', { y: -0.18 }));
    case 'shears':
      return group(
        box(0.03, 0.25, 0.03, '#d14b3a', { x: -0.03, y: -0.1, rz: 0.1 }),
        box(0.03, 0.25, 0.03, '#d14b3a', { x: 0.03, y: -0.1, rz: -0.1 }),
        box(0.025, 0.22, 0.01, steel, { x: -0.015, y: -0.33, rz: -0.06 }),
        box(0.025, 0.22, 0.01, steel, { x: 0.015, y: -0.33, rz: 0.06 }),
      );
    case 'axe':
      // the head (and its edge) faces -Z: the leading side in the player's overhead chop
      return group(cyl(0.022, 0.026, 0.75, wood, 5, { y: -0.3 }), box(0.04, 0.16, 0.22, '#8f979c', { y: -0.62, z: -0.1 }), box(0.045, 0.18, 0.02, '#cfd6da', { y: -0.62, z: -0.21 }));
    case 'scythe':
      return group(cyl(0.02, 0.02, 1.6, wood, 5, { y: -0.7 }), box(0.03, 0.06, 0.75, '#b9c0c5', { y: -1.48, z: 0.35, rx: 0.15 }), box(0.12, 0.03, 0.03, wood, { y: -0.6, z: 0.05 }));
    case 'bow': {
      // recurve-ish bow held upright: limbs along ±Y, belly towards the archer (-Z), string at the tips
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.62, -0.13), new THREE.Vector3(0, 0, 0.2), new THREE.Vector3(0, -0.62, -0.13));
      const limb = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.016, 5), new THREE.MeshStandardMaterial({ color: '#8a5a35', roughness: 0.6 }));
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1.24, 3), new THREE.MeshBasicMaterial({ color: '#e8e2d0' }));
      str.position.z = -0.13;
      const nock = group(
        cyl(0.007, 0.007, 0.72, '#c9a46b', 4, { z: 0.2, rx: Math.PI / 2 }),
        cone(0.017, 0.07, '#7d858b', 4, { z: 0.59, rx: Math.PI / 2 }),
        box(0.002, 0.035, 0.07, '#d23b2a', { z: -0.11 }),
        box(0.035, 0.002, 0.07, '#d23b2a', { z: -0.11 }),
      );
      nock.name = 'nock';
      return group(limb, str, box(0.035, 0.12, 0.04, '#3a2316', { z: 0.06 }), nock);
    }
    case 'pistol':
      return group(box(0.04, 0.11, 0.05, '#2e3236', { y: -0.04 }), box(0.04, 0.05, 0.2, '#3a3f44', { y: 0.02, z: 0.07 }));
    case 'vz58': {
      // Czech assault rifle: wooden (dřevotříska-look) stock & handguard, steel receiver, curved magazine
      const mag = box(0.035, 0.16, 0.06, '#2b2d2f', { y: -0.09, z: 0.12, rx: 0.35 });
      return group(
        box(0.045, 0.09, 0.26, '#8a5a35', { y: -0.01, z: -0.2 }),
        box(0.05, 0.07, 0.3, '#3a3d40', { y: 0.02, z: 0.06 }),
        box(0.048, 0.05, 0.2, '#8a5a35', { y: 0.02, z: 0.3 }),
        cyl(0.012, 0.012, 0.32, '#2b2d2f', 6, { y: 0.03, z: 0.55, rx: Math.PI / 2 }),
        box(0.03, 0.04, 0.03, '#2b2d2f', { y: 0.07, z: 0.62 }),
        box(0.035, 0.09, 0.035, '#5a3d27', { y: -0.06, z: -0.02, rx: 0.3 }),
        mag,
      );
    }
    case 'shotgun':
      return group(
        box(0.05, 0.08, 0.3, '#5a3d27', { y: 0, z: -0.1 }),
        cyl(0.022, 0.022, 0.65, '#2e3236', 6, { y: 0.03, z: 0.35, rx: Math.PI / 2 }),
        cyl(0.022, 0.022, 0.65, '#2e3236', 6, { y: 0.03, x: 0.04, z: 0.35, rx: Math.PI / 2 }),
        box(0.06, 0.05, 0.25, '#6e4b2c', { y: -0.02, z: 0.2 }),
      );
    case 'chainsaw':
      return group(
        box(0.14, 0.18, 0.3, '#f07c1f', { y: 0, z: -0.05 }),
        box(0.03, 0.08, 0.65, '#9aa3a9', { y: 0, z: 0.42 }),
        box(0.05, 0.03, 0.15, '#222', { y: 0.12, z: -0.08 }),
      );
  }
}

/** How a weapon is displayed in the world:
 *  ground – lying flat; lean – standing against a wall (top tilted towards local +Z, i.e. `rot` faces the wall);
 *  surface – lying on a bench/dresser at `y`; stuck – axe chopped into the block; crate – inside the ammo crate. */
export type WeaponPlacement = 'ground' | 'lean' | 'surface' | 'stuck' | 'crate';

const SHED = LAYOUT.shed;
const BARN = LAYOUT.barn;
const HOUSE = LAYOUT.house;
/** workbench in the shed (west wall): top at y 0.9 */
export const BENCH = { x: SHED.x - SHED.w / 2 + 0.6, z: SHED.z, y: 0.9 };
/** rifle crate in the barn, against the east wall */
export const CRATE = { x: BARN.x + BARN.w / 2 - 0.65, z: BARN.z + 0.4, w: 0.55, d: 1.2, h: 0.45 };

/** Where each weapon lies in the garden. */
export const WEAPON_SPOTS: { id: WeaponId; x: number; z: number; rot: number; y?: number; place?: WeaponPlacement; hidden?: 'drawer' | 'safe' | 'secret' | 'crate' }[] = [
  { id: 'stick', x: 3.5, z: -1.5, rot: 0.4 },
  { id: 'rake', x: LAYOUT.beds.x - LAYOUT.beds.w / 2 - 1.2, z: LAYOUT.beds.z + 1.5, rot: 1.2 },
  // leaning on the outside of the shed's sunny south wall (seen from the garden)
  { id: 'shovel', x: SHED.x - 0.8, z: SHED.z + SHED.d / 2 + 0.13, rot: Math.PI, place: 'lean' },
  { id: 'pitchfork', x: LAYOUT.compost.x - 2.5, z: LAYOUT.compost.z + 1.8, rot: 2.6 },
  { id: 'knife', x: HOUSE.x - 5.0, z: HOUSE.z - 1.5, rot: 0.8, y: 0.82 }, // on the dining table
  { id: 'shears', x: LAYOUT.greenhouse.x - LAYOUT.greenhouse.w / 2 + 1.0, z: LAYOUT.greenhouse.z + 0.1, rot: 1.9 }, // inside the greenhouse, in the aisle
  { id: 'axe', x: LAYOUT.woodpile.x + 2.4, z: LAYOUT.woodpile.z + 1.2, rot: 0.3, place: 'stuck' },
  // leaning on the outside of the barn's south wall
  { id: 'scythe', x: BARN.x - 1.5, z: BARN.z + BARN.d / 2 + 0.2, rot: Math.PI, place: 'lean' },
  // hunting bow leaning on the inside of the shed's south wall, a quiver of arrows next to it
  { id: 'bow', x: SHED.x - 1.0, z: SHED.z + SHED.d / 2 - 0.2, rot: 0, place: 'lean' },
  { id: 'pistol', x: HOUSE_SPOTS.nightstand.x, z: HOUSE_SPOTS.nightstand.z + 0.34, rot: 1.3, y: 0.36, hidden: 'drawer' }, // in the pulled-out nightstand drawer
  { id: 'shotgun', x: HOUSE_SPOTS.safe.x, z: HOUSE_SPOTS.safe.z, rot: -Math.PI / 2, hidden: 'safe' },
  { id: 'chainsaw', x: BENCH.x, z: BENCH.z - 0.1, rot: 0, y: BENCH.y, place: 'surface', hidden: 'secret' },
  { id: 'vz58', x: CRATE.x, z: CRATE.z - 0.15, rot: 0, y: 0.1, place: 'crate', hidden: 'crate' },
];

export const AMMO_SPOTS: { item: 'ammo9' | 'shells' | 'ammo762' | 'arrow'; count: number; x: number; z: number; y?: number }[] = [
  { item: 'shells', count: 4, x: HOUSE.x - 2.9, z: HOUSE.z + 3.6, y: 0.52 },
  { item: 'shells', count: 4, x: HOUSE.x - 6.3, z: HOUSE.z - 4.4, y: 1.0 },
  { item: 'shells', count: 4, x: HOUSE.x + 4.8, z: HOUSE.z + 3.6 },
  { item: 'shells', count: 6, x: BARN.x + 3.2, z: BARN.z - 0.3 },
  { item: 'ammo9', count: 16, x: HOUSE_SPOTS.dresser.x + 0.3, z: HOUSE_SPOTS.dresser.z, y: 0.86 }, // on top of the bedroom dresser
  { item: 'ammo9', count: 8, x: BENCH.x, z: BENCH.z + 1.1, y: BENCH.y }, // on the workbench
  { item: 'arrow', count: 10, x: SHED.x - 0.3, z: SHED.z + SHED.d / 2 - 0.3 },
  { item: 'ammo762', count: 30, x: BARN.x - 3.8, z: BARN.z + 2.8 },
  { item: 'ammo762', count: 30, x: SHED.x + 1.7, z: SHED.z - 1.9 },
];
