import { LAYOUT } from '../world/layout';

// World item placements for the collection phase. Totals match HUTCH_RECIPE with a little slack.

export interface PickupDef {
  key: string; // unique save key
  item: string;
  count: number;
  x: number;
  z: number;
  /** height of the surface it lies on (workbench…) */
  y?: number;
  /** fixed yaw (otherwise pseudo-random) */
  rot?: number;
}

const { house: H, shed: S, barn: B, woodpile: W, pond: P, compost: C, beds: BD, greenhouse: G } = LAYOUT;

export const PICKUPS: PickupDef[] = [
  // planks (need 8) – woodpile, behind the barn, behind the shed, by the pond
  { key: 'plank1', item: 'plank', count: 2, x: W.x - 2.5, z: W.z + 2.5 },
  { key: 'plank2', item: 'plank', count: 2, x: W.x + 3.5, z: W.z + 2.2 },
  { key: 'plank3', item: 'plank', count: 2, x: B.x - 3, z: B.z - 5.5 },
  { key: 'plank4', item: 'plank', count: 1, x: S.x - 4, z: S.z - 4.5 },
  { key: 'plank5', item: 'plank', count: 2, x: P.x - 6, z: P.z - 6 },
  // wire mesh (need 3)
  { key: 'mesh1', item: 'mesh', count: 1, x: S.x + 1.5, z: S.z + 1.5 },
  { key: 'mesh2', item: 'mesh', count: 1, x: 41, z: 41 },
  { key: 'mesh3', item: 'mesh', count: 1, x: -40, z: -2 },
  // nails (need 2)
  { key: 'nails1', item: 'nails', count: 1, x: S.x - 1.8, z: S.z - 1.2 },
  { key: 'nails2', item: 'nails', count: 1, x: H.x + 6, z: H.z + 6 },
  // hammer – on the shed workbench
  { key: 'hammer', item: 'hammer', count: 1, x: S.x - S.w / 2 + 0.6, z: S.z - 1.0, y: 0.9, rot: 0 },
  // corrugated sheets (need 2)
  { key: 'sheet1', item: 'sheet', count: 1, x: B.x, z: B.z + 1.5 },
  { key: 'sheet2', item: 'sheet', count: 1, x: C.x + 4, z: C.z - 3 },
  // straw (need 3)
  { key: 'straw1', item: 'straw', count: 2, x: B.x - 2.5, z: B.z + 0.5 },
  { key: 'straw2', item: 'straw', count: 1, x: BD.x - 4, z: BD.z + BD.d / 2 + 2.5 },
  // hinges (need 3)
  { key: 'hinge1', item: 'hinge', count: 2, x: G.x + 2.5, z: G.z },
  { key: 'hinge2', item: 'hinge', count: 1, x: H.x - 15, z: H.z - 8 },
];
