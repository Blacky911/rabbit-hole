// Garden size and building positions (no imports – safe to use from data modules).
export const GARDEN_HALF = 45;

export const LAYOUT = {
  // compact farmyard (round 4: buildings ~60 % closer); the garden itself keeps its size
  house: { x: 0, z: -20, w: 14, d: 10 },
  shed: { x: -16, z: -14, w: 6, d: 5 },
  barn: { x: 18, z: -15, w: 10, d: 8 },
  greenhouse: { x: -16, z: 5, w: 8, d: 5 },
  compost: { x: 20, z: 16 },
  beds: { x: 0, z: 13, w: 24, d: 8 },
  woodpile: { x: 14, z: 3 },
  hutch: { x: 6, z: -7 },
  pond: { x: -21, z: 22, r: 5 },
  orchard: { x: 30, z: 30, w: 18, d: 16 },
  gate: { x: 0, z: GARDEN_HALF },
};
