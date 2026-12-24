import type { StringKey } from './strings';
import { ARMOR, ARMOR_COLOR, CARRY_NEW, REFINED } from './armor';

export type ItemCategory = 'material' | 'weapon' | 'feed' | 'tool' | 'consumable' | 'upgrade';

export interface ItemDef {
  id: string;
  name: StringKey;
  desc: StringKey;
  category: ItemCategory;
  maxStack: number;
  /** Emoji-free icon: background colour + short glyph drawn in the slot. */
  color: string;
  glyph: string;
}

const def = (
  id: string,
  category: ItemCategory,
  maxStack: number,
  color: string,
  glyph: string,
): ItemDef => ({
  id,
  name: `item.${id}` as StringKey,
  desc: `item.${id}.desc` as StringKey,
  category,
  maxStack,
  color,
  glyph,
});

export const ITEMS: Record<string, ItemDef> = {
  plank: def('plank', 'material', 20, '#b07a45', '▬'),
  mesh: def('mesh', 'material', 10, '#8a9399', '#'),
  nails: def('nails', 'material', 10, '#6d6f73', '⊥'),
  hammer: def('hammer', 'tool', 1, '#7b5a3a', 'T'),
  sheet: def('sheet', 'material', 10, '#a9b4bd', '≈'),
  straw: def('straw', 'material', 20, '#e3c766', '≡'),
  hinge: def('hinge', 'material', 10, '#55595e', '∞'),
  pellets: def('pellets', 'feed', 40, '#9c7b4a', '∴'),
  hay: def('hay', 'feed', 30, '#cdb35a', '≋'),
  carrot: def('carrot', 'feed', 30, '#f07c1f', 'V'),
  dandelion: def('dandelion', 'feed', 30, '#f2d23b', '✿'),
  kale: def('kale', 'feed', 30, '#2f7a3a', '❦'),
  turbo: def('turbo', 'feed', 40, '#8de04a', '☢'),
  water: def('water', 'consumable', 3, '#4aa3df', '≈'),
  ammo9: def('ammo9', 'consumable', 48, '#c9a227', '•'),
  shells: def('shells', 'consumable', 24, '#c23b2f', '▮'),
  magnum: def('magnum', 'consumable', 12, '#2b2b30', '▮'),
  ammo762: def('ammo762', 'consumable', 90, '#4a4f3a', '⁞'),
  arrow: def('arrow', 'consumable', 30, '#c9a46b', '➶'),
  skin: def('skin', 'material', 10, '#d9cfc0', '◍'),
  meat: def('meat', 'material', 10, '#d9545c', '◆'),
  paw: def('paw', 'material', 20, '#efe6d6', '✋'),
  bones: def('bones', 'material', 10, '#e8e0cf', '¥'),
  goulash: def('goulash', 'consumable', 5, '#8a3b1f', '♨'),
  tabletop: def('tabletop', 'material', 1, '#9b7653', '▭'),
  tableleg: def('tableleg', 'material', 4, '#6e4628', '|'),
  bandage: def('bandage', 'consumable', 5, '#f2f2f2', '+'),
  scrap: def('scrap', 'material', 20, '#7d6a5a', '⚙'),
  cloth: def('cloth', 'material', 20, '#b9a27a', '≋'),
  rope: def('rope', 'material', 20, '#c9a46b', '§'),
  pot: def('pot', 'upgrade', 1, '#9aa3a9', '⌓'),
  gloves: def('gloves', 'upgrade', 1, '#c58a3a', '✊'),
  sack: def('sack', 'upgrade', 1, '#a68b5b', '◘'),
  bag: def('bag', 'upgrade', 1, '#8a5a35', '◙'),
  vest: def('vest', 'upgrade', 1, '#7a4a2a', '▣'),
  luckypaw: def('luckypaw', 'upgrade', 1, '#efe6d6', '☘'),
  herbs: def('herbs', 'material', 20, '#e8e4f0', '✿'),
  berries: def('berries', 'material', 20, '#c8302a', '⁘'),
  honey: def('honey', 'material', 10, '#e0a526', '◉'),
  worm: def('worm', 'material', 20, '#c97a6a', '~'),
  fish: def('fish', 'material', 5, '#8a9a7a', '≺'),
  muck: def('muck', 'material', 10, '#6d5a2a', '▤'),
  friedfish: def('friedfish', 'consumable', 5, '#c98a3a', '≺'),
  pie: def('pie', 'consumable', 5, '#b0623a', '◔'),
  salve: def('salve', 'consumable', 5, '#f2c84a', '◎'),
  wreath: def('wreath', 'upgrade', 1, '#f2d23b', '❀'),
  cap: def('cap', 'upgrade', 1, '#8a5a35', '⌒'),
  apple: def('apple', 'material', 20, '#c8302a', '●'),
  strudel: def('strudel', 'consumable', 5, '#d9a55a', '▭'),
  tomato: def('tomato', 'material', 20, '#d23b2a', '●'),
  soup: def('soup', 'consumable', 5, '#c8402a', '♨'),
  eel: def('eel', 'material', 5, '#5a5a3a', '≀'),
  catfish: def('catfish', 'material', 5, '#4a4f55', '≺'),
  amur: def('amur', 'material', 5, '#7a8a5a', '≺'),
  pike: def('pike', 'material', 5, '#6a7a4a', '≺'),
  tench: def('tench', 'material', 5, '#8a8a3a', '≺'),
  compost: def('compost', 'material', 10, '#4b3a26', '▦'),
  firewood: def('firewood', 'material', 20, '#9a6d41', '▥'),
  carpveg: def('carpveg', 'consumable', 5, '#c98a3a', '♨'),
  eeltomato: def('eeltomato', 'consumable', 5, '#c8402a', '♨'),
  smokedeel: def('smokedeel', 'consumable', 5, '#8a5a2a', '♨'),
  catgoulash: def('catgoulash', 'consumable', 5, '#a0401f', '♨'),
  amurkale: def('amurkale', 'consumable', 5, '#5a8a3a', '♨'),
  pikeherb: def('pikeherb', 'consumable', 5, '#b0a050', '♨'),
  tenchbaked: def('tenchbaked', 'consumable', 5, '#c9963a', '♨'),
  fishsoup: def('fishsoup', 'consumable', 5, '#d9a55a', '♨'),
  vegsoup: def('vegsoup', 'consumable', 5, '#e07a2a', '♨'),
  rabbitcarrot: def('rabbitcarrot', 'consumable', 5, '#b0623a', '♨'),
  // game from the garden (hunting) and what is made of it
  haremeat: def('haremeat', 'material', 10, '#a8443c', '◆'),
  harefur: def('harefur', 'material', 10, '#a08a6a', '◍'),
  foxfur: def('foxfur', 'material', 10, '#d9752a', '◍'),
  pheasantmeat: def('pheasantmeat', 'material', 10, '#c86a5a', '◆'),
  feather: def('feather', 'material', 30, '#b8743a', '⸙'),
  venison: def('venison', 'material', 10, '#8a2f2a', '◆'),
  deerhide: def('deerhide', 'material', 10, '#a5774a', '▰'),
  furhat: def('furhat', 'upgrade', 1, '#d9752a', '⌒'),
  hidecoat: def('hidecoat', 'upgrade', 1, '#8a5a35', '▣'),
  furgloves: def('furgloves', 'upgrade', 1, '#a08a6a', '✊'),
  foxscarf: def('foxscarf', 'upgrade', 1, '#d9752a', '∾'),
  pouch: def('pouch', 'upgrade', 1, '#7a5a3a', '▤'),
  bandolier: def('bandolier', 'upgrade', 1, '#5a3d27', '⫽'),
  // modular carrying: carriers (backpacks, belts, leg bags) with mounts for pouches
  framepack: def('framepack', 'upgrade', 1, '#6e4628', '◙'),
  ropebelt: def('ropebelt', 'upgrade', 1, '#c9a46b', '━'),
  leatherbelt: def('leatherbelt', 'upgrade', 1, '#6e4628', '━'),
  legbag: def('legbag', 'upgrade', 1, '#7a5a3a', '▥'),
  deerlegbag: def('deerlegbag', 'upgrade', 1, '#8a6a46', '▥'),
  clothpocket: def('clothpocket', 'upgrade', 1, '#b9a27a', '▫'),
  pocket: def('pocket', 'upgrade', 1, '#a08a6a', '▪'),
  bigpouch: def('bigpouch', 'upgrade', 1, '#8a6a46', '■'),
  quiver: def('quiver', 'upgrade', 1, '#7a4a2a', '➹'),
  arrowhunt: def('arrowhunt', 'consumable', 30, '#4f8a3a', '➶'),
  arrowwar: def('arrowwar', 'consumable', 30, '#b0302a', '➶'),
  smoker: def('smoker', 'tool', 1, '#9aa3a9', '♨'),
  rod: def('rod', 'tool', 1, '#6e4b2c', '⌐'),
  harestew: def('harestew', 'consumable', 5, '#9a4a2a', '♨'),
  roastpheasant: def('roastpheasant', 'consumable', 5, '#c98a3a', '♨'),
  pheasantsoup: def('pheasantsoup', 'consumable', 5, '#e0b860', '♨'),
  venisonsteak: def('venisonsteak', 'consumable', 5, '#7a2a24', '♨'),
  venisongoulash: def('venisongoulash', 'consumable', 5, '#8a3a1f', '♨'),
  // fish processed like game: fillets for the kitchen, scales / skin / bones for the workbench
  fillet: def('fillet', 'material', 10, '#f0b8a0', '◆'),
  fishscale: def('fishscale', 'material', 40, '#b8c8c0', '⁂'),
  fishskin: def('fishskin', 'material', 10, '#4a4f3a', '▰'),
  fishbone: def('fishbone', 'material', 20, '#e8e4d8', '¥'),
  scalevest: def('scalevest', 'upgrade', 1, '#8a9a8a', '▣'),
  eelbelt: def('eelbelt', 'upgrade', 1, '#3f4a2e', '━'),
  fishpocket: def('fishpocket', 'upgrade', 1, '#4a4f3a', '▪'),
  fishcakes: def('fishcakes', 'consumable', 5, '#c9963a', '♨'),
  // round 17: more materials from more animals, the hunter's charm, a quiver per arrow kind, traps
  claw: def('claw', 'material', 30, '#3a3430', '❯'),
  fang: def('fang', 'material', 20, '#f2ecdc', '⌵'),
  sinew: def('sinew', 'material', 20, '#d8c49a', '∫'),
  huntcharm: def('huntcharm', 'upgrade', 1, '#c9a227', '✦'),
  quiverhunt: def('quiverhunt', 'upgrade', 1, '#4f6a2a', '➹'),
  quiverwar: def('quiverwar', 'upgrade', 1, '#6a2a24', '➹'),
  trap: def('trap', 'tool', 3, '#6a6f73', '⊓'),
  // round 18: wild boar, mallard, badger, red stag
  boarmeat: def('boarmeat', 'material', 10, '#7a2a2a', '◆'),
  boarhide: def('boarhide', 'material', 10, '#3d3229', '▰'),
  tusk: def('tusk', 'material', 20, '#f2ecdc', '⌒'),
  lard: def('lard', 'material', 20, '#f2ead0', '▢'),
  duckmeat: def('duckmeat', 'material', 10, '#b85a4a', '◆'),
  down: def('down', 'material', 40, '#e8e4dc', '☁'),
  badgerfur: def('badgerfur', 'material', 10, '#8a8680', '◍'),
  staghide: def('staghide', 'material', 10, '#7a4a2e', '▰'),
  antler: def('antler', 'material', 10, '#d9c9a8', 'Y'),
  boarroast: def('boarroast', 'consumable', 5, '#6a2a1f', '♨'),
  trapbroken_a: def('trapbroken_a', 'tool', 1, '#6a5a4a', '⊓'),
  trapbroken_b: def('trapbroken_b', 'tool', 1, '#6a5a4a', '⊓'),
  trapbroken_c: def('trapbroken_c', 'tool', 1, '#6a5a4a', '⊓'),
  trapbroken_d: def('trapbroken_d', 'tool', 1, '#6a5a4a', '⊓'),
  trapbroken_e: def('trapbroken_e', 'tool', 1, '#6a5a4a', '⊓'),
  smokedfish: def('smokedfish', 'consumable', 5, '#a0682a', '♨'),
  smokedmeat: def('smokedmeat', 'consumable', 5, '#7a3a24', '♨'),
  smokedham: def('smokedham', 'consumable', 5, '#6a2a1a', '♨'),
  duckroast: def('duckroast', 'consumable', 5, '#c97a3a', '♨'),
};

// round 18: refined materials, new packs / modules, the armour matrix (older pieces keep their own entries)
for (const it of [...REFINED, ...CARRY_NEW]) ITEMS[it.id] = def(it.id, it.cat, it.stack, it.color, it.glyph);
const SLOT_GLYPH: Record<string, string> = { head: '⌒', body: '▣', hands: '✊', legs: '∏' };
for (const a of ARMOR) if (!a.legacy) ITEMS[a.id] = def(a.id, 'upgrade', 1, ARMOR_COLOR[a.kind][0], SLOT_GLYPH[a.slot]);

/** Weight of one piece in kg (round 18: everything carried slows her down like worn gear). Worn-type items use
 *  their GEAR weight when carried; anything not listed falls back on its category. Weapons are not counted. */
export const ITEM_WEIGHT: Record<string, number> = {
  // building and junk
  plank: 1.2, mesh: 0.8, nails: 0.1, hammer: 0.8, sheet: 1.5, straw: 0.3, hinge: 0.2, tabletop: 4, tableleg: 0.8,
  scrap: 0.4, cloth: 0.1, rope: 0.2, firewood: 0.6, compost: 1, muck: 1, ironstrip: 0.3, cord: 0.1, padding: 0.2,
  // feed and water
  pellets: 0.1, hay: 0.2, carrot: 0.1, dandelion: 0.02, kale: 0.2, turbo: 0.1, water: 1,
  // ammo (per round / arrow)
  ammo9: 0.012, ammo762: 0.016, shells: 0.04, magnum: 0.045, arrow: 0.03, arrowhunt: 0.03, arrowwar: 0.04,
  // garden
  herbs: 0.02, berries: 0.02, honey: 0.4, worm: 0.01, apple: 0.15, tomato: 0.12,
  // animals: meat, skins and parts
  skin: 0.3, meat: 0.5, paw: 0.03, bones: 0.3, haremeat: 0.6, harefur: 0.3, foxfur: 0.5, pheasantmeat: 0.5, feather: 0.01,
  venison: 1, deerhide: 1.2, claw: 0.02, fang: 0.02, sinew: 0.05, boarmeat: 1.5, boarhide: 2, tusk: 0.1, lard: 0.4,
  duckmeat: 0.6, down: 0.01, badgerfur: 0.8, staghide: 2.2, antler: 0.8, tanned: 0.6, boneplate: 0.2,
  // fish
  fish: 1.2, eel: 0.8, catfish: 2.5, amur: 1.5, pike: 1.4, tench: 0.7, fillet: 0.3, fishscale: 0.005, fishskin: 0.2, fishbone: 0.05,
  // tools
  smoker: 0.6, rod: 0.5, trap: 1.2, pot: 1.2,
};
const CAT_WEIGHT: Record<ItemCategory, number> = { material: 0.3, feed: 0.2, consumable: 0.4, tool: 1, upgrade: 0.5, weapon: 0 };
/** weight of one piece (broken traps weigh like traps, dishes 0.4 kg) */
export function itemWeight(id: string, gearKg?: number): number {
  if (ITEM_WEIGHT[id] !== undefined) return ITEM_WEIGHT[id];
  if (id.startsWith('trapbroken')) return 1;
  if (gearKg !== undefined) return gearKg;
  return CAT_WEIGHT[ITEMS[id]?.category ?? 'material'];
}

/** A trap breaks 1 time in 3 when it springs: which parts are missing (random) – mended at the workbench. */
export const TRAP_BROKEN: Record<string, { need: Record<string, number>; cs: string; en: string }> = {
  trapbroken_a: { need: { scrap: 1 }, cs: 'ulomená pružina', en: 'a snapped spring' },
  trapbroken_b: { need: { rope: 1 }, cs: 'přetržené lanko', en: 'a torn tether' },
  trapbroken_c: { need: { scrap: 1, rope: 1 }, cs: 'pružina i lanko', en: 'spring and tether' },
  trapbroken_d: { need: { plank: 1 }, cs: 'prasklá deska', en: 'a cracked base board' },
  trapbroken_e: { need: { scrap: 2 }, cs: 'ohnuté čelisti', en: 'bent jaws' },
};

/** What a fish gives when it is gutted with a blade (like game). */
export const FISH_PARTS: Record<string, Record<string, number>> = {
  fish: { fillet: 1, fishscale: 3, fishbone: 1 },
  tench: { fillet: 1, fishscale: 2, fishbone: 1 },
  amur: { fillet: 2, fishscale: 3, fishbone: 1 },
  pike: { fillet: 2, fishbone: 2, fishscale: 1 },
  eel: { fillet: 1, fishskin: 1 },
  catfish: { fillet: 3, fishskin: 1, fishbone: 2 },
};

/** Consumables that restore HP (key H uses the best fit). */
export const HEALS: Record<string, number> = { smokedham: 95, smokedmeat: 60, smokedfish: 45, boarroast: 90, duckroast: 70, fishcakes: 55, harestew: 60, roastpheasant: 65, pheasantsoup: 40, venisonsteak: 85, venisongoulash: 75, carpveg: 55, eeltomato: 60, smokedeel: 50, catgoulash: 80, amurkale: 60, pikeherb: 55, tenchbaked: 40, fishsoup: 65, vegsoup: 35, rabbitcarrot: 70, salve: 60, goulash: 50, strudel: 45, pie: 40, friedfish: 35, soup: 30, bandage: 25 };

/** Satiety (hunger bar) each food gives. Dishes also heal (HEALS). */
export const FOOD: Record<string, number> = {
  apple: 8, berries: 5, honey: 10, carrot: 6, tomato: 5, kale: 4,
  goulash: 45, rabbitcarrot: 55, friedfish: 35, pie: 35, strudel: 40, soup: 30, carpveg: 45, eeltomato: 45, smokedeel: 40,
  catgoulash: 60, amurkale: 45, pikeherb: 45, tenchbaked: 35, fishsoup: 50, vegsoup: 35,
  fishcakes: 50, harestew: 55, roastpheasant: 55, pheasantsoup: 40, venisonsteak: 60, venisongoulash: 65,
  boarroast: 70, duckroast: 55, smokedham: 70, smokedmeat: 50, smokedfish: 40,
};

/** Materials required for the 3-box hutch. */
export const HUTCH_RECIPE: Record<string, number> = {
  plank: 8,
  mesh: 3,
  nails: 2,
  hammer: 1,
  sheet: 2,
  straw: 3,
  hinge: 3,
};
