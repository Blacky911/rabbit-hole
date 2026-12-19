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

export const PICKUPS: PickupDef[] = [
  // planks (need 8) – woodpile, barn, behind shed, by the pond
  { key: 'plank1', item: 'plank', count: 2, x: 19.5, z: 8.5 },
  { key: 'plank2', item: 'plank', count: 2, x: 25.5, z: 8.2 },
  { key: 'plank3', item: 'plank', count: 2, x: 27, z: -27.5 },
  { key: 'plank4', item: 'plank', count: 1, x: -32, z: -24.5 },
  { key: 'plank5', item: 'plank', count: 2, x: -36, z: 26 },
  // wire mesh (need 3)
  { key: 'mesh1', item: 'mesh', count: 1, x: -26.5, z: -18.5 },
  { key: 'mesh2', item: 'mesh', count: 1, x: 40, z: 38 },
  { key: 'mesh3', item: 'mesh', count: 1, x: -40, z: -2 },
  // nails (need 2)
  { key: 'nails1', item: 'nails', count: 1, x: -29.8, z: -21.2 },
  { key: 'nails2', item: 'nails', count: 1, x: 6, z: -24 },
  // hammer
  { key: 'hammer', item: 'hammer', count: 1, x: -30.4, z: -21.0, y: 0.9, rot: 0 }, // on the shed workbench
  // corrugated sheets (need 2)
  { key: 'sheet1', item: 'sheet', count: 1, x: 30, z: -20.5 },
  { key: 'sheet2', item: 'sheet', count: 1, x: 36, z: 22 },
  // straw (need 3)
  { key: 'straw1', item: 'straw', count: 2, x: 27.5, z: -21.5 },
  { key: 'straw2', item: 'straw', count: 1, x: 12, z: 30 },
  // hinges (need 3)
  { key: 'hinge1', item: 'hinge', count: 2, x: -22.5, z: 10 },
  { key: 'hinge2', item: 'hinge', count: 1, x: -15, z: -38 },
];
