// Round 18: refined materials (17), the armour matrix – 4 kinds × 3 qualities × 4 slots (19) – and more packs,
// modules, a belt and a thigh bag (18). Plain data (no game imports): items.ts, strings.ts and gear.ts build on it.

export type ArmorKind = 'leather' | 'fur' | 'bone' | 'boar';
export type ArmorSlot = 'head' | 'body' | 'hands' | 'legs';
export const ARMOR_KINDS: ArmorKind[] = ['leather', 'fur', 'bone', 'boar'];
export const ARMOR_SLOTS: ArmorSlot[] = ['head', 'body', 'hands', 'legs'];

export interface ArmorDef {
  id: string;
  kind: ArmorKind;
  slot: ArmorSlot;
  /** 1 crude, 2 fine, 3 master */
  tier: 1 | 2 | 3;
  cs: string;
  en: string;
  need: Record<string, number>;
  armor: number;
  warm?: number;
  melee?: number;
  weight: number;
  /** an older item that takes this place in the matrix (keeps its id, name, look and recipe) */
  legacy?: boolean;
}

/** colours of each kind (base, trim) – used for the item icons and on the character */
export const ARMOR_COLOR: Record<ArmorKind, [string, string]> = {
  leather: ['#7a4a2a', '#5a3418'],
  fur: ['#b8743a', '#e8d8b8'],
  bone: ['#d8ceb4', '#8a8270'],
  boar: ['#3d3229', '#8a9096'],
};

/** whole-set targets (damage multiplier with all four pieces of one quality): I 0.55, II 0.42, III 0.30 */
const SET = { 1: 0.55, 2: 0.42, 3: 0.3 };
/** share of the protection per slot */
const SHARE: Record<ArmorSlot, number> = { body: 0.45, head: 0.25, legs: 0.18, hands: 0.12 };
/** kinds: leather is lighter and weaker, boar plate the strongest */
const KIND_MUL: Record<ArmorKind, number> = { leather: 0.85, fur: 0.9, bone: 1.1, boar: 1.2 };
const armorOf = (kind: ArmorKind, slot: ArmorSlot, tier: 1 | 2 | 3) => +Math.exp(Math.log(SET[tier]) * SHARE[slot] * KIND_MUL[kind]).toFixed(3);

const BASE_KG: Record<ArmorKind, Record<ArmorSlot, number>> = {
  leather: { head: 0.3, body: 1.5, hands: 0.2, legs: 0.8 },
  fur: { head: 0.4, body: 2.2, hands: 0.3, legs: 1.0 },
  bone: { head: 1.0, body: 2.8, hands: 0.6, legs: 1.6 },
  boar: { head: 1.4, body: 4.0, hands: 0.8, legs: 2.4 },
};
const TIER_KG = { 1: 1, 2: 1.1, 3: 1.2 };
const WARM: Partial<Record<ArmorKind, Record<ArmorSlot, [number, number, number]>>> = {
  fur: { head: [2, 3, 4], body: [3, 4, 5], hands: [1, 2, 3], legs: [2, 3, 4] },
  leather: { head: [1, 1, 1], body: [1, 1, 2], hands: [1, 1, 1], legs: [0, 1, 1] },
  boar: { head: [0, 0, 1], body: [1, 1, 1], hands: [0, 0, 0], legs: [0, 1, 1] },
};
const MELEE: Record<ArmorKind, [number, number, number]> = { leather: [1.25, 1.15, 1.2], fur: [1.1, 1.2, 1.25], bone: [1.15, 1.2, 1.3], boar: [1.2, 1.3, 1.4] };

/** what each piece needs: higher quality = refined materials and parts of more animals */
const NEED: Record<ArmorKind, Record<ArmorSlot, [Record<string, number>, Record<string, number>, Record<string, number>]>> = {
  leather: {
    head: [{ leather: 1, cloth: 1 }, { tanned: 1, sinew: 1 }, { tanned: 1, foxfur: 1, ironstrip: 1 }],
    body: [{ leather: 2, bones: 1 }, { tanned: 2, sinew: 1, cord: 1 }, { tanned: 3, foxfur: 1, ironstrip: 1, cord: 1 }],
    hands: [{ leather: 1, rope: 1 }, { tanned: 1, cord: 1 }, { tanned: 1, claw: 2, ironstrip: 1 }],
    legs: [{ leather: 2, cloth: 1 }, { tanned: 2, cord: 1 }, { tanned: 2, foxfur: 1, ironstrip: 1 }],
  },
  fur: {
    head: [{ harefur: 1, foxfur: 1 }, { foxfur: 1, harefur: 1, sinew: 1 }, { badgerfur: 1, foxfur: 1, padding: 1 }],
    body: [{ harefur: 2, foxfur: 1, cloth: 1 }, { deerhide: 2, foxfur: 1, sinew: 2 }, { staghide: 1, badgerfur: 1, padding: 2, cord: 1 }],
    hands: [{ harefur: 2 }, { harefur: 2, sinew: 1 }, { badgerfur: 1, down: 2, cord: 1 }],
    legs: [{ harefur: 2, cloth: 1 }, { badgerfur: 1, padding: 1, cord: 1 }, { staghide: 1, padding: 1, cord: 1 }],
  },
  bone: {
    head: [{ fishbone: 2, fishscale: 4, cloth: 1 }, { boneplate: 2, cord: 1 }, { boneplate: 2, antler: 1, tanned: 1 }],
    body: [{ fishscale: 10, fishbone: 2, cloth: 2 }, { fishscale: 12, cloth: 2, sinew: 1 }, { boneplate: 4, tusk: 1, tanned: 1, cord: 2 }],
    hands: [{ fishscale: 4, cloth: 1 }, { boneplate: 1, leather: 1, cord: 1 }, { boneplate: 1, tusk: 1, cord: 1 }],
    legs: [{ fishscale: 6, fishbone: 2, cloth: 1 }, { boneplate: 2, leather: 1, cord: 1 }, { boneplate: 3, antler: 1, tanned: 1 }],
  },
  boar: {
    head: [{ boarhide: 1, scrap: 2 }, { boarhide: 1, ironstrip: 1, deerhide: 1 }, { boarhide: 1, ironstrip: 2, tusk: 2 }],
    body: [{ boarhide: 1, scrap: 3, rope: 1 }, { boarhide: 2, ironstrip: 2, deerhide: 1, cord: 1 }, { boarhide: 2, staghide: 1, ironstrip: 3, tusk: 2 }],
    hands: [{ boarhide: 1, scrap: 1 }, { boarhide: 1, ironstrip: 1 }, { boarhide: 1, ironstrip: 1, tusk: 1 }],
    legs: [{ boarhide: 1, scrap: 2 }, { boarhide: 1, ironstrip: 2, cord: 1 }, { boarhide: 2, staghide: 1, ironstrip: 2 }],
  },
};

/** older items that already fill a place in the matrix */
const LEGACY: Record<string, string> = {
  leather_head_1: 'cap',
  leather_body_1: 'vest',
  leather_hands_1: 'gloves',
  fur_head_2: 'furhat',
  fur_body_2: 'hidecoat',
  fur_hands_2: 'furgloves',
  bone_body_2: 'scalevest',
};

// names: quality + kind + piece (Czech adjectives agree with the noun: f = feminine, p = plural)
const NOUN: Record<ArmorKind, Record<ArmorSlot, [string, 'f' | 'p', string]>> = {
  leather: { head: ['čepice', 'f', 'cap'], body: ['vesta', 'f', 'vest'], hands: ['rukavice', 'p', 'gloves'], legs: ['nohavice', 'p', 'trousers'] },
  fur: { head: ['ušanka', 'f', 'hat'], body: ['bunda', 'f', 'jacket'], hands: ['rukavice', 'p', 'mittens'], legs: ['nohavice', 'p', 'trousers'] },
  bone: { head: ['helma', 'f', 'helmet'], body: ['zbroj', 'f', 'armour'], hands: ['rukavice', 'p', 'gauntlets'], legs: ['holenice', 'p', 'greaves'] },
  boar: { head: ['helma', 'f', 'helmet'], body: ['zbroj', 'f', 'armour'], hands: ['rukavice', 'p', 'gauntlets'], legs: ['holenice', 'p', 'greaves'] },
};
const Q_CS: Record<1 | 2 | 3, [string, string]> = { 1: ['Hrubá', 'Hrubé'], 2: ['Dobrá', 'Dobré'], 3: ['Mistrovská', 'Mistrovské'] };
const Q_EN = { 1: 'Crude', 2: 'Fine', 3: 'Master' };
const K_CS: Record<ArmorKind, [string, string]> = { leather: ['kožená', 'kožené'], fur: ['kožešinová', 'kožešinové'], bone: ['kostěná', 'kostěné'], boar: ['kančí', 'kančí'] };
const K_EN: Record<ArmorKind, string> = { leather: 'leather', fur: 'fur', bone: 'bone', boar: 'boar-plate' };
export const KIND_NAME: Record<ArmorKind, [string, string]> = { leather: ['Kožená', 'Leather'], fur: ['Kožešinová', 'Fur'], bone: ['Kostěná', 'Bone'], boar: ['Kančí plátová', 'Boar plate'] };
export const TIER_NAME: Record<1 | 2 | 3, [string, string]> = { 1: ['I · hrubá', 'I · crude'], 2: ['II · dobrá', 'II · fine'], 3: ['III · mistrovská', 'III · master'] };

export const ARMOR: ArmorDef[] = [];
for (const kind of ARMOR_KINDS)
  for (const slot of ARMOR_SLOTS)
    for (const tier of [1, 2, 3] as const) {
      const key = `${kind}_${slot}_${tier}`;
      const legacy = LEGACY[key];
      const [noun, g, nounEn] = NOUN[kind][slot];
      const gi = g === 'f' ? 0 : 1;
      ARMOR.push({
        id: legacy ?? `ar_${key}`,
        kind,
        slot,
        tier,
        cs: `${Q_CS[tier][gi]} ${K_CS[kind][gi]} ${noun}`,
        en: `${Q_EN[tier]} ${K_EN[kind]} ${nounEn}`,
        need: NEED[kind][slot][tier - 1],
        armor: armorOf(kind, slot, tier),
        warm: WARM[kind]?.[slot][tier - 1] || undefined,
        melee: slot === 'hands' ? MELEE[kind][tier - 1] : undefined,
        weight: +(BASE_KG[kind][slot] * TIER_KG[tier]).toFixed(2),
        legacy: !!legacy,
      });
    }
export const ARMOR_BY_ID: Record<string, ArmorDef> = Object.fromEntries(ARMOR.map((a) => [a.id, a]));

// ---------------------------------------------------------------- refined materials, packs, modules
export interface NewItem {
  id: string;
  cat: 'material' | 'upgrade';
  stack: number;
  color: string;
  glyph: string;
  cs: string;
  en: string;
  descCs: string;
  descEn: string;
}

export const REFINED: NewItem[] = [
  { id: 'ironstrip', cat: 'material', stack: 20, color: '#8a9096', glyph: '▭', cs: 'Kovový pásek', en: 'Iron strip', descCs: 'Vykovaný ze šrotu. Přezky, výztuhy a pláty lepší výbavy.', descEn: 'Beaten out of scrap. Buckles, stiffeners and plates for better gear.' },
  { id: 'tanned', cat: 'material', stack: 10, color: '#9a6a3a', glyph: '▰', cs: 'Vydělaná kůže', en: 'Tanned leather', descCs: 'Kůže napuštěná sádlem – pevná a nepromokavá. Na výbavu střední a vyšší úrovně.', descEn: 'Leather worked with lard – tough and waterproof. For mid and high level gear.' },
  { id: 'cord', cat: 'material', stack: 20, color: '#c9a46b', glyph: '§', cs: 'Pevná šňůra', en: 'Strong cord', descCs: 'Provaz zpevněný šlachami. Na šití lepší výbavy.', descEn: 'Rope twisted with sinew. For sewing better gear.' },
  { id: 'boneplate', cat: 'material', stack: 20, color: '#e0d6bc', glyph: '▤', cs: 'Kostěná destička', en: 'Bone plate', descCs: 'Vybroušená z kostí zvěře nebo ryb. Na kostěnou zbroj.', descEn: 'Ground from game or fish bones. For bone armour.' },
  { id: 'padding', cat: 'material', stack: 10, color: '#e8e4dc', glyph: '▦', cs: 'Prošívaná vycpávka', en: 'Quilted padding', descCs: 'Hadry vycpané kachním peřím. Na nejteplejší oblečení.', descEn: 'Rags stuffed with duck down. For the warmest clothes.' },
];

export const CARRY_NEW: NewItem[] = [
  { id: 'huntpack', cat: 'upgrade', stack: 1, color: '#9a5a2a', glyph: '◙', cs: 'Lovecký batoh', en: 'Hunting pack', descCs: 'Na záda: +8 míst, 2 úchyty.', descEn: 'Back: +8 slots, 2 mounts.' },
  { id: 'badgerpack', cat: 'upgrade', stack: 1, color: '#6a6660', glyph: '◙', cs: 'Jezevčí expediční batoh', en: 'Badger expedition pack', descCs: 'Na záda: +12 míst, 3 úchyty.', descEn: 'Back: +12 slots, 3 mounts.' },
  { id: 'stagpack', cat: 'upgrade', stack: 1, color: '#7a4a2e', glyph: '◙', cs: 'Jelení krosna', en: 'Stag frame pack', descCs: 'Na záda: +14 míst, 4 úchyty. Kostra z paroží.', descEn: 'Back: +14 slots, 4 mounts. Antler frame.' },
  { id: 'duckpouch', cat: 'upgrade', stack: 1, color: '#8a8478', glyph: '▪', cs: 'Kachní brašnička', en: 'Duck pouch', descCs: 'Modul: +2 místa, skoro nic neváží.', descEn: 'Module: +2 slots, weighs next to nothing.' },
  { id: 'badgerpouch', cat: 'upgrade', stack: 1, color: '#8a8680', glyph: '■', cs: 'Jezevčí brašna', en: 'Badger pouch', descCs: 'Modul: +3 místa.', descEn: 'Module: +3 slots.' },
  { id: 'boarpack', cat: 'upgrade', stack: 1, color: '#3d3229', glyph: '■', cs: 'Kančí torna', en: 'Boar-hide pannier', descCs: 'Modul: +5 míst.', descEn: 'Module: +5 slots.' },
  { id: 'bigammo', cat: 'upgrade', stack: 1, color: '#5a3d27', glyph: '▤', cs: 'Velká sumka na pistoli', en: 'Big pistol pouch', descCs: 'Modul: +2 zásobníky do pistole (9 mm).', descEn: 'Module: +2 pistol magazines (9 mm).' },
  { id: 'bigammo762', cat: 'upgrade', stack: 1, color: '#4a5530', glyph: '▤', cs: 'Velká sumka na samopal', en: 'Big rifle pouch', descCs: 'Modul: +2 zásobníky do samopalu (7,62).', descEn: 'Module: +2 rifle magazines (7.62).' },
  { id: 'bigammoshell', cat: 'upgrade', stack: 1, color: '#6a2e26', glyph: '▤', cs: 'Velká sumka na broky', en: 'Big shell pouch', descCs: 'Modul: +8 broků.', descEn: 'Module: +8 shells.' },
  { id: 'pouch762', cat: 'upgrade', stack: 1, color: '#5a6a3a', glyph: '▤', cs: 'Sumka na samopal', en: 'Rifle pouch', descCs: 'Modul na batoh nebo opasek: +1 zásobník do samopalu (30 nábojů 7,62).', descEn: 'Module for a pack or belt: +1 rifle magazine (30 rounds of 7.62).' },
  { id: 'pouchshell', cat: 'upgrade', stack: 1, color: '#7a3a2e', glyph: '▤', cs: 'Sumka na broky', en: 'Shell pouch', descCs: 'Modul na batoh nebo opasek: +4 broky.', descEn: 'Module for a pack or belt: +4 shells.' },
  { id: 'stagbelt', cat: 'upgrade', stack: 1, color: '#7a4a2e', glyph: '━', cs: 'Jelení opasek', en: 'Stag-hide belt', descCs: 'Opasek s 5 úchyty, přezka z paroží.', descEn: 'Belt with 5 mounts, an antler buckle.' },
  { id: 'badgerlegbag', cat: 'upgrade', stack: 1, color: '#6a6660', glyph: '▥', cs: 'Jezevčí stehenní brašna', en: 'Badger thigh bag', descCs: 'Na nohu: +4 místa.', descEn: 'On the leg: +4 slots.' },
];

/** names and descriptions of everything generated here (merged into the string tables) */
export function genStrings(lang: 'cs' | 'en'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const it of [...REFINED, ...CARRY_NEW]) {
    out[`item.${it.id}`] = lang === 'cs' ? it.cs : it.en;
    out[`item.${it.id}.desc`] = lang === 'cs' ? it.descCs : it.descEn;
  }
  for (const a of ARMOR) {
    if (a.legacy) continue;
    out[`item.${a.id}`] = lang === 'cs' ? a.cs : a.en;
    out[`item.${a.id}.desc`] = armorDesc(a, lang);
  }
  return out;
}

const SLOT_CS: Record<ArmorSlot, [string, string]> = { head: ['Na hlavu', 'Head'], body: ['Na tělo', 'Body'], hands: ['Na ruce', 'Hands'], legs: ['Na nohy', 'Legs'] };
/** "Body: 24 % less damage, warmth +3 · Fur II · 2.4 kg" */
export function armorDesc(a: ArmorDef, lang: 'cs' | 'en'): string {
  const cs = lang === 'cs';
  const parts = [`${SLOT_CS[a.slot][cs ? 0 : 1]}: ${Math.round((1 - a.armor) * 100)} % ${cs ? 'menší zranění' : 'less damage'}`];
  if (a.warm) parts.push(`${cs ? 'teplo' : 'warmth'} +${a.warm}`);
  if (a.melee && a.melee > 1) parts.push(`${cs ? 'údery zblízka' : 'melee'} +${Math.round((a.melee - 1) * 100)} %`);
  const kg = cs ? String(a.weight).replace('.', ',') : String(a.weight);
  return `${parts.join(', ')}. ${KIND_NAME[a.kind][cs ? 0 : 1]} ${TIER_NAME[a.tier][cs ? 0 : 1]} · ${kg} kg.`;
}
