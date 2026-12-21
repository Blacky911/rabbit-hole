import type { StringKey } from './strings';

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
};

/** Consumables that restore HP (key H uses the best fit). */
export const HEALS: Record<string, number> = { carpveg: 55, eeltomato: 60, smokedeel: 50, catgoulash: 80, amurkale: 60, pikeherb: 55, tenchbaked: 40, fishsoup: 65, vegsoup: 35, rabbitcarrot: 70, salve: 60, goulash: 50, strudel: 45, pie: 40, friedfish: 35, soup: 30, bandage: 25 };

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
