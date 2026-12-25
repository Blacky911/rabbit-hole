// Garden size and building positions (no imports – safe to use from data modules).
export const GARDEN_HALF = 45;

export const LAYOUT = {
  // compact farmyard (round 4: buildings ~60 % closer); the garden itself keeps its size
  house: { x: 0, z: -20, w: 14, d: 10 },
  shed: { x: -16, z: -14, w: 6, d: 5 },
  barn: { x: 18, z: -15, w: 10, d: 8 },
  greenhouse: { x: -16, z: 5, w: 8, d: 5 },
  compost: { x: 20, z: 16 },
  // vegetable field east of the main path (the path to the house no longer runs through it)
  beds: { x: 11, z: 24, w: 16, d: 8 },
  woodpile: { x: 14, z: 3 },
  // compact two-tier hutch, its doors face the main path (west)
  hutch: { x: 5, z: -7, len: 3.9, depth: 1.1, rot: -Math.PI / 2 },
  pond: { x: -21, z: 22, r: 5 },
  orchard: { x: 30, z: 30, w: 18, d: 16 },
  gate: { x: 0, z: GARDEN_HALF },
};

const HX = LAYOUT.house.x;
const HZ = LAYOUT.house.z;
/** Furniture inside the house (world coords). West room = kitchen + living room, east room = bedroom. */
export const HOUSE_SPOTS = {
  /** x of the wall between the living room and the bedroom (local x 2.6) */
  bedroomWallX: HX + 2.6,
  /** cooktop on the kitchen counter */
  stove: { x: HX - 3.2, z: HZ - 4.5 },
  sink: { x: HX - 5.4, z: HZ - 4.5 },
  /** rag drawer under the counter (front face) */
  kitchenDrawer: { x: HX - 4.3, z: HZ - 4.13 },
  counterY: 1.0,
  sofa: { x: HX - 0.3, z: HZ - 2.5 },
  tv: { x: HX + 2.4, z: HZ - 2.5 },
  bed: { x: HX + 4.8, z: HZ - 3.76 },
  /** where you stand to go to sleep */
  sleep: { x: HX + 4.8, z: HZ - 2.05 },
  /** nightstand west of the bed; its drawer (pistol) slides out towards +z */
  nightstand: { x: HX + 3.4, z: HZ - 4.62 },
  /** gun safe in the bedroom's south-west corner (door facing north) – well away from the bed */
  safe: { x: HX + 3.62, z: HZ + 1.32 },
  dresser: { x: HX + 5.3, z: HZ + 1.45 },
};

/** Props placed by game modules; the garden keeps vegetation, rocks, dandelions and junk away from them. */
export const PROP_ZONES = {
  doghouse: { x: HX - 4.6, z: HZ + 8.0, w: 1.4, d: 1.6 },
  clothesline: { x: HX - 9, z: HZ + LAYOUT.house.d / 2 + 5, w: 5.4, d: 1.4 },
  table: { x: LAYOUT.hutch.x + 3.5, z: LAYOUT.hutch.z + 4.5, w: 2.2, d: 1.4 },
  /** the junk hole in the north-west corner (east of the dwarf spruces): dig for scrap with the shovel */
  hole: { x: -26, z: -36.5, w: 2.4, d: 2.4 },
};
