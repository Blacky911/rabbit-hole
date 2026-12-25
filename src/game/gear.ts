// Equipment slots, crafting at the workbench, scrap scavenging, dropping items.
import { dollView } from '../ui/dollView';
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { FISH_PARTS, FOOD, HEALS, ITEMS, itemWeight, TRAP_BROKEN } from '../data/items';
import { ARMOR, ARMOR_BY_ID, ARMOR_SLOTS, armorDesc, type ArmorKind } from '../data/armor';
import { STRINGS } from '../data/strings';
import { Inventory } from '../core/state';
import { h } from '../ui/dom';
import { iconEl } from '../ui/icons';
import { askQty } from '../ui/qtyDialog';
import { HOUSE_SPOTS, LAYOUT } from '../world/garden';
import { box, cyl, drawerModel, group, rng } from '../world/lowpoly';
import { itemModel } from '../world/itemModels';
import type { Game, Interactable } from './game';
import { FEEDS } from './raising';
import { BLADES } from './wildlife';
import { Smokehouse } from './smokehouse';

export type EquipSlot = 'head' | 'body' | 'hands' | 'legs' | 'back' | 'charm' | 'belt' | 'leg';
/** legs = trousers / greaves (round 18); leg = the thigh bag */
export const SLOTS: EquipSlot[] = ['head', 'body', 'hands', 'legs', 'back', 'charm', 'belt', 'leg'];
/** carriers with mounts for modules (pouches) */
export type Carrier = 'back' | 'belt';
export const CARRIERS: Carrier[] = ['back', 'belt'];
/** every kind of arrow (they share one carry limit) */
export const ARROWS = ['arrow', 'arrowhunt', 'arrowwar'];

interface GearDef {
  /** 'mod' = a module hung on a mount of a backpack or a belt */
  slot: EquipSlot | 'mod';
  /** kg – everything worn slows her down */
  weight: number;
  /** mounts for modules (backpacks, belts) */
  mounts?: number;
  /** extra arrows carried (quiver, bandolier) */
  arrows?: number;
  armor?: number; // damage multiplier (0.7 = −30 %)
  melee?: number; // melee damage multiplier
  crit?: number; // crit chance
  slots?: number; // extra inventory slots
  warm?: number; // warmth (each point = +3 °C felt)
  ammo?: number; // extra magazines / shell loads carried
  /** the ammo a pouch is made for (round 20: separate pistol / rifle / shotgun pouches); none = any (bandolier) */
  ammoKind?: 'ammo9' | 'ammo762' | 'shells';
  /** a quiver: the kind of arrow it holds (+20 of that kind); it can also be worn straight on the back */
  quiver?: string;
  /** charm: +1 of every material from game and fish */
  loot?: number;
}

/** the quiver for each kind of arrow */
export const QUIVER_OF: Record<string, string> = { arrow: 'quiver', arrowhunt: 'quiverhunt', arrowwar: 'quiverwar' };
/** arrows she carries without a quiver (of each kind) */
const ARROWS_FREE = 5;
/** at most this many quivers on a belt */
const BELT_QUIVERS = 2;

/** Wearable items and what they do. */
export const GEAR: Record<string, GearDef> = {
  pot: { slot: 'head', armor: 0.88, weight: 1.2 },
  cap: { slot: 'head', armor: 0.82, warm: 1, weight: 0.3 },
  furhat: { slot: 'head', armor: 0.85, warm: 3, weight: 0.4 },
  wreath: { slot: 'head', crit: 0.1, weight: 0.05 },
  vest: { slot: 'body', armor: 0.72, warm: 1, weight: 1.5 },
  hidecoat: { slot: 'body', armor: 0.62, warm: 4, weight: 2.5 },
  gloves: { slot: 'hands', melee: 1.25, warm: 1, weight: 0.2 },
  furgloves: { slot: 'hands', melee: 1.2, warm: 2, weight: 0.3 },
  // backpacks: slots + mounts for modules
  sack: { slot: 'back', slots: 4, mounts: 1, weight: 0.4 },
  bag: { slot: 'back', slots: 6, mounts: 2, weight: 0.8 },
  huntpack: { slot: 'back', slots: 8, mounts: 2, weight: 1.0 },
  framepack: { slot: 'back', slots: 10, mounts: 3, weight: 2 },
  badgerpack: { slot: 'back', slots: 12, mounts: 3, weight: 1.8 },
  stagpack: { slot: 'back', slots: 14, mounts: 4, weight: 2.6 },
  luckypaw: { slot: 'charm', crit: 0.15, weight: 0.05 },
  foxscarf: { slot: 'charm', crit: 0.05, warm: 2, weight: 0.2 },
  // belts: only mounts (the bandolier also carries some ammo itself)
  ropebelt: { slot: 'belt', mounts: 2, weight: 0.1 },
  leatherbelt: { slot: 'belt', mounts: 3, weight: 0.3 },
  bandolier: { slot: 'belt', mounts: 4, ammo: 1, weight: 0.6 },
  stagbelt: { slot: 'belt', mounts: 5, weight: 0.4 },
  // thigh bags
  legbag: { slot: 'leg', slots: 2, weight: 0.4 },
  deerlegbag: { slot: 'leg', slots: 3, weight: 0.6 },
  badgerlegbag: { slot: 'leg', slots: 4, weight: 0.7 },
  // modules for the mounts
  clothpocket: { slot: 'mod', slots: 1, weight: 0.1 },
  pocket: { slot: 'mod', slots: 2, weight: 0.2 },
  bigpouch: { slot: 'mod', slots: 4, weight: 0.5 },
  duckpouch: { slot: 'mod', slots: 2, weight: 0.05 },
  badgerpouch: { slot: 'mod', slots: 3, weight: 0.3 },
  boarpack: { slot: 'mod', slots: 5, weight: 0.8 },
  bigammo: { slot: 'mod', ammo: 2, ammoKind: 'ammo9', weight: 0.5 },
  bigammo762: { slot: 'mod', ammo: 2, ammoKind: 'ammo762', weight: 0.5 },
  bigammoshell: { slot: 'mod', ammo: 2, ammoKind: 'shells', weight: 0.5 },
  pouch: { slot: 'mod', ammo: 1, ammoKind: 'ammo9', weight: 0.3 },
  pouch762: { slot: 'mod', ammo: 1, ammoKind: 'ammo762', weight: 0.3 },
  pouchshell: { slot: 'mod', ammo: 1, ammoKind: 'shells', weight: 0.3 },
  quiver: { slot: 'mod', arrows: 20, quiver: 'arrow', weight: 0.4 },
  quiverhunt: { slot: 'mod', arrows: 20, quiver: 'arrowhunt', weight: 0.4 },
  quiverwar: { slot: 'mod', arrows: 20, quiver: 'arrowwar', weight: 0.45 },
  huntcharm: { slot: 'charm', loot: 1, weight: 0.05 },
  // from fish (processed like game)
  scalevest: { slot: 'body', armor: 0.68, weight: 1.6 },
  eelbelt: { slot: 'belt', mounts: 3, weight: 0.15 },
  fishpocket: { slot: 'mod', slots: 2, weight: 0.15 },
};
// round 18: the armour matrix (older pieces in it keep their own stats)
for (const a of ARMOR) if (!a.legacy) GEAR[a.id] = { slot: a.slot, armor: a.armor, warm: a.warm, melee: a.melee, weight: a.weight };

/** clothes and armour wear out (round 19 #5): pieces for head / body / hands / legs that protect or warm */
export function durable(id: string): boolean {
  const d = GEAR[id];
  return !!d && (d.slot === 'head' || d.slot === 'body' || d.slot === 'hands' || d.slot === 'legs') && (d.armor !== undefined || d.warm !== undefined);
}
/** bonus multiplier of a piece in a given condition: new 1.0 → worn out 0.5 */
export const durMul = (dur = 1) => 0.5 + 0.5 * Math.max(0, Math.min(1, dur));
/** damage a piece absorbs over its life per quality tier (it is worn out after about this much taken) */
const DUR_HP = 250;

/** how many times a day old clothes in the bedroom wardrobe give a rag (round 20) */
const WARDROBE_RAGS = 5;
/** a piece can be mended at the workbench once it is below this condition */
const REPAIR_BELOW = 0.9;
const POUCH_CS: Record<string, string> = { ammo9: 'sumku na pistoli', ammo762: 'sumku na samopal', shells: 'sumku na broky' };
const POUCH_EN: Record<string, string> = { ammo9: 'pistol pouch', ammo762: 'rifle pouch', shells: 'shell pouch' };

/** speed lost per kg of worn gear (capped) */
const SLOW_PER_KG = 0.015;
const MAX_SLOW = 0.35;

const SLOT_NAME: Record<EquipSlot, [string, string]> = {
  head: ['Hlava', 'Head'],
  body: ['Tělo', 'Body'],
  hands: ['Ruce', 'Hands'],
  legs: ['Nohy', 'Legs'],
  back: ['Záda', 'Back'],
  charm: ['Talisman', 'Charm'],
  belt: ['Opasek', 'Belt'],
  leg: ['Stehno', 'Thigh'],
};

const SLOT_GLYPH: Record<EquipSlot, string> = { head: '⛑️', body: '👕', hands: '🧤', legs: '👖', back: '🎒', charm: '🍀', belt: '🎯', leg: '🦵' };

/** slot box positions inside the 330×380 doll panel (next to the matching body part) */
const DOLL_POS: Record<EquipSlot, { x: number; y: number }> = {
  head: { x: 8, y: 10 },
  charm: { x: 250, y: 10 },
  body: { x: 8, y: 96 },
  back: { x: 250, y: 96 },
  hands: { x: 8, y: 182 },
  belt: { x: 250, y: 182 },
  legs: { x: 8, y: 268 },
  leg: { x: 8, y: 354 },
};

/** simple drawn silhouette (Pajonado: long hair, T-shirt, jeans, boots) + leader lines to the slots */
const DOLL_SVG = `<svg viewBox="0 0 330 380" width="330" height="380" aria-hidden="true">
  <g stroke="rgba(255,207,74,.45)" stroke-width="1.5" stroke-dasharray="4 3" fill="none">
    <path d="M78 46 H140"/><path d="M252 46 H190 L172 92"/><path d="M78 162 H140"/><path d="M252 162 H196"/><path d="M78 282 H104 L112 236"/><path d="M252 282 H214 L196 200"/>
  </g>
  <g fill="#3c4556" stroke="#5c6880" stroke-width="2" stroke-linejoin="round">
    <path d="M140 60 C132 30 150 16 165 16 C180 16 198 30 190 60 C196 92 200 126 196 150 L134 150 C130 126 134 92 140 60 Z" fill="#2a1d16" stroke="#4a3426"/>
    <ellipse cx="165" cy="50" rx="21" ry="26" fill="#c99a78" stroke="#a87c5c"/>
    <path d="M157 74 h16 v16 h-16 Z" fill="#c99a78" stroke="#a87c5c"/>
    <path d="M128 92 Q165 82 202 92 L210 130 L198 134 L200 196 L130 196 L132 134 L120 130 Z" fill="#1d1f24" stroke="#4a4f5a"/>
    <path d="M120 98 L104 170 L112 236 L122 234 L118 172 L132 118 Z" fill="#c99a78" stroke="#a87c5c"/>
    <path d="M210 98 L226 170 L218 236 L208 234 L212 172 L198 118 Z" fill="#c99a78" stroke="#a87c5c"/>
    <path d="M130 196 L200 196 L198 300 L184 300 L168 214 L162 214 L146 300 L132 300 Z" fill="#2b4a7a" stroke="#3d5f93"/>
    <path d="M130 300 L148 300 L148 352 L124 352 Z" fill="#111" stroke="#333"/>
    <path d="M182 300 L200 300 L206 352 L182 352 Z" fill="#111" stroke="#333"/>
  </g>
  <g fill="#3fb6d8" opacity=".9"><path d="M152 118 h26 l-4 5 h-18 Z M155 126 h20 l-4 5 h-12 Z M159 134 h12 l-3 5 h-6 Z M162 142 h6 l-3 6 Z"/></g>
</svg>`;

type DragFrom = { inv: number } | { eq: EquipSlot } | { mnt: [Carrier, number] };

export type Station = 'bench' | 'kitchen' | 'smoke';
type RecipeGroup = 'farm' | 'gear' | 'carry' | 'heal' | 'tools' | 'food' | 'mat' | 'build' | 'smoke' | 'repair' | `ar_${ArmorKind}`;

export interface Recipe {
  id: string;
  cs: string;
  en: string;
  descCs: string;
  descEn: string;
  need: Record<string, number>;
  station: Station;
  group: RecipeGroup;
  /** item produced (×count), or a one-time effect */
  gives?: string;
  count?: number;
  effect?: (g: Game) => void;
  once?: boolean;
  /** picture in the list for recipes that do not give an item (tools, upgrades); 'w:<id>' = a weapon */
  icon?: string;
  /** listed only while she carries this item (repairs) */
  onlyWith?: string;
}

const GROUP_NAME: Record<RecipeGroup, [string, string]> = {
  ar_leather: ['🛡️ Kožená zbroj', '🛡️ Leather armour'],
  ar_fur: ['🧥 Kožešinová', '🧥 Fur'],
  ar_bone: ['🦴 Kostěná', '🦴 Bone'],
  ar_boar: ['🐗 Kančí plátová', '🐗 Boar plate'],
  gear: ['✨ Doplňky', '✨ Accessories'],
  carry: ['🎒 Rozšíření inventáře', '🎒 Carrying'],
  tools: ['🏹 Lov a zbraně', '🏹 Hunting & weapons'],
  heal: ['🩹 Léčení', '🩹 Healing'],
  farm: ['🐇 Pro králíky', '🐇 For the rabbits'],
  mat: ['🪵 Materiál', '🪵 Materials'],
  food: ['🍲 Jídlo', '🍲 Food'],
  build: ['🏗️ Stavby', '🏗️ Buildings'],
  smoke: ['🔥 Udírna', '🔥 Smokehouse'],
  repair: ['🪡 Opravy', '🪡 Repairs'],
};

/** "any of these" ingredients: one recipe instead of a copy per material */
export const NEED_ANY: Record<string, { ids: string[]; cs: string; en: string }> = {
  leather: { ids: ['skin', 'harefur', 'fishskin'], cs: 'kůže (králičí, zaječí nebo rybí)', en: 'leather (rabbit, hare or fish skin)' },
  shaft: { ids: ['firewood', 'plank'], cs: 'polínko nebo prkno', en: 'firewood or a plank' },
  tip: { ids: ['scrap', 'fishbone', 'bones'], cs: 'hroty (šrot nebo kosti)', en: 'arrowheads (scrap or bones)' },
  anyfish: { ids: ['fillet', 'fish', 'tench', 'amur', 'pike', 'eel', 'catfish'], cs: 'ryba nebo filé', en: 'fish or a fillet' },
  game: { ids: ['haremeat', 'pheasantmeat', 'duckmeat', 'venison', 'boarmeat', 'meat'], cs: 'maso (zvěřina nebo králík)', en: 'meat (game or rabbit)' },
  anybone: { ids: ['bones', 'fishbone'], cs: 'kosti (zvěř nebo ryby)', en: 'bones (game or fish)' },
};

/** Everything is available as soon as the research starts – only the materials decide. Better things need
 *  more materials, from more kinds of animals. */
export const RECIPES: Recipe[] = [
  // ---- materials
  { id: 'plank', station: 'bench', group: 'mat', gives: 'plank', cs: 'Prkno', en: 'Plank', descCs: 'Uřízneš a ohobluješ ze tří polínek od špalku.', descEn: 'Sawn and planed from three pieces of firewood.', need: { firewood: 3 } },
  // round 18: refining – raw materials into the parts better gear is made of
  { id: 'hayrope', station: 'bench', group: 'mat', gives: 'rope', cs: 'Provaz ze sena', en: 'Hay rope', descCs: 'Stočíš a zakroutíš ze tří hrstí sena (balíky na louce).', descEn: 'Twisted from three handfuls of hay (bales on the meadow).', need: { hay: 3 } },
  { id: 'ironstrip', station: 'bench', group: 'mat', gives: 'ironstrip', cs: 'Kovový pásek', en: 'Iron strip', descCs: 'Vyklepeš ze šrotu nad ohněm. Přezky, výztuhy, pláty.', descEn: 'Beaten out of scrap over a fire. Buckles, stiffeners, plates.', need: { scrap: 3, firewood: 1 } },
  { id: 'tanned', station: 'bench', group: 'mat', gives: 'tanned', cs: 'Vydělaná kůže', en: 'Tanned leather', descCs: 'Dvě kůže napuštěné sádlem (z divočáka nebo jezevce).', descEn: 'Two skins worked with lard (from a boar or a badger).', need: { leather: 2, lard: 1 } },
  { id: 'cord', station: 'bench', group: 'mat', gives: 'cord', count: 2, cs: 'Pevná šňůra (2×)', en: 'Strong cord (2×)', descCs: 'Provaz zkroucený se šlachami.', descEn: 'Rope twisted with sinew.', need: { sinew: 1, rope: 1 } },
  { id: 'boneplate', station: 'bench', group: 'mat', gives: 'boneplate', cs: 'Kostěná destička', en: 'Bone plate', descCs: 'Vybrousíš ze tří kostí (zvěř nebo ryby).', descEn: 'Ground from three bones (game or fish).', need: { anybone: 3 } },
  { id: 'padding', station: 'bench', group: 'mat', gives: 'padding', cs: 'Prošívaná vycpávka', en: 'Quilted padding', descCs: 'Dva hadry vycpané kachním peřím.', descEn: 'Two rags stuffed with duck down.', need: { cloth: 2, down: 2 } },
  // ---- buildings
  { id: 'smokehouse', station: 'bench', group: 'build', once: true, icon: 'smokehouse', cs: 'Udírna', en: 'Smokehouse', descCs: 'Postavíš ji u hromady dřeva. Polínka od špalku v ní udí ryby a maso – uzené jídlo dobře léčí.', descEn: 'Built by the woodpile. Firewood from the chopping block smokes fish and meat – smoked food heals well.', need: { plank: 4, scrap: 2, firewood: 2 }, effect: (g) => { g.gear.flags.smokehouse = true; g.gear.smokehouse.build(); } },
  // ---- for the rabbits
  { id: 'autowater', station: 'bench', group: 'farm', cs: 'Automatická napáječka', en: 'Automatic drinker', descCs: 'Láhve s napáječkou do všech boxů – králíci mají vodu pořád, kbelíky odpadají.', descEn: 'Drinking bottles in every box – the rabbits always have water, no more buckets.', need: { plank: 1, scrap: 2 }, once: true, icon: 'autowater', effect: (g) => { g.gear.flags.autowater = true; g.research.syncVisuals(); } },
  { id: 'hayrack', station: 'bench', group: 'farm', cs: 'Žlab na seno', en: 'Hay rack', descCs: 'Méně rozházeného sena: seno má o 30 % vyšší krmnou hodnotu.', descEn: 'Less wasted hay: hay feed value +30%.', need: { plank: 1, rope: 1 }, once: true, icon: 'hayrack', effect: (g) => (g.gear.flags.hayrack = true) },
  // ---- clothes & armour
  { id: 'cap', station: 'bench', group: 'gear', gives: 'cap', once: true, cs: 'Kožená čepice', en: 'Leather cap', descCs: 'Na hlavu: o 18 % menší zranění, teplo +1.', descEn: 'Head: 18% less damage, warmth +1.', need: { leather: 1, cloth: 1 } },
  { id: 'vest', station: 'bench', group: 'gear', gives: 'vest', once: true, cs: 'Kožená vesta', en: 'Leather vest', descCs: 'Na tělo: o 28 % menší zranění. 1,5 kg.', descEn: 'Body: 28% less damage. 1.5 kg.', need: { leather: 2, bones: 1 } },
  { id: 'furgloves', station: 'bench', group: 'gear', gives: 'furgloves', once: true, cs: 'Kožešinové rukavice', en: 'Fur gloves', descCs: 'Na ruce: teplo +2, údery zblízka +20 %. Zajíc + šlachy ze srny.', descEn: 'Hands: warmth +2, melee +20%. Hare + deer sinew.', need: { harefur: 2, sinew: 1 } },
  { id: 'furhat', station: 'bench', group: 'gear', gives: 'furhat', once: true, cs: 'Liščí ušanka', en: 'Fox fur hat', descCs: 'Na hlavu: teplo +3, o 15 % menší zranění. Liška, zajíc a srna.', descEn: 'Head: warmth +3, 15% less damage. Fox, hare and deer.', need: { foxfur: 1, harefur: 1, sinew: 1 } },
  { id: 'scalevest', station: 'bench', group: 'gear', gives: 'scalevest', once: true, cs: 'Šupinová vesta', en: 'Scale vest', descCs: 'Na tělo: šupiny našité šlachami na hadr jako kroužková zbroj – o 32 % menší zranění. 1,6 kg.', descEn: 'Body: scales sewn with sinew onto a rag like mail – 32% less damage. 1.6 kg.', need: { fishscale: 12, cloth: 2, sinew: 1 } },
  { id: 'hidecoat', station: 'bench', group: 'gear', gives: 'hidecoat', once: true, cs: 'Srnčí kabát s liščím límcem', en: 'Deerskin coat with a fox collar', descCs: 'Na tělo: teplo +4, o 38 % menší zranění, déšť tolik nepromočí. Dvě srnky a liška.', descEn: 'Body: warmth +4, 38% less damage, rain soaks you less. Two deer and a fox.', need: { deerhide: 2, foxfur: 1, sinew: 2 } },
  { id: 'foxscarf', station: 'bench', group: 'gear', gives: 'foxscarf', once: true, cs: 'Liščí šála', en: 'Fox scarf', descCs: 'Talisman: teplo +2, +5 % kritický zásah.', descEn: 'Charm: warmth +2, +5% critical hits.', need: { foxfur: 1, cloth: 1 } },
  { id: 'luckypaw', station: 'bench', group: 'gear', gives: 'luckypaw', once: true, cs: 'Tlapka pro štěstí', en: 'Lucky paw', descCs: 'Talisman: +15 % šance na kritický zásah (×2).', descEn: 'Charm: +15% critical hit chance (×2).', need: { paw: 2 } },
  { id: 'huntcharm', station: 'bench', group: 'gear', gives: 'huntcharm', once: true, cs: 'Lovecký talisman', en: "Hunter's charm", descCs: 'Talisman: ze zvěře i z ryb dostaneš od každé suroviny o kus víc. Liška, bažant a srna.', descEn: 'Charm: game and fish give one more of every material. Fox, pheasant and deer.', need: { fang: 1, claw: 2, feather: 2, sinew: 1 } },
  { id: 'wreath', station: 'bench', group: 'gear', gives: 'wreath', once: true, cs: 'Květinový věneček', en: 'Flower wreath', descCs: 'Na hlavu: +10 % šance na kritický zásah. Uvitý z květin ze zahrady.', descEn: 'Head: +10% critical hit chance. Woven from the garden flowers.', need: { herbs: 4 } },
  // ---- carrying (packs, belts, modules)
  { id: 'sack', station: 'bench', group: 'carry', gives: 'sack', once: true, cs: 'Pytlový batoh', en: 'Burlap backpack', descCs: 'Na záda: +4 místa, 1 úchyt pro modul. 0,4 kg.', descEn: 'Back: +4 slots, 1 mount for a module. 0.4 kg.', need: { cloth: 2, rope: 1 } },
  { id: 'bag', station: 'bench', group: 'carry', gives: 'bag', once: true, cs: 'Kožený vak', en: 'Leather bag', descCs: 'Na záda: +6 míst, 2 úchyty pro moduly. 0,8 kg.', descEn: 'Back: +6 slots, 2 mounts for modules. 0.8 kg.', need: { leather: 2, cloth: 1 } },
  { id: 'huntpack', station: 'bench', group: 'carry', gives: 'huntpack', once: true, cs: 'Lovecký batoh', en: 'Hunting pack', descCs: 'Na záda: +8 míst, 2 úchyty. Liška, zajíc a vydělaná kůže. 1 kg.', descEn: 'Back: +8 slots, 2 mounts. Fox, hare and tanned leather. 1 kg.', need: { foxfur: 1, harefur: 1, tanned: 1, rope: 1 } },
  { id: 'framepack', station: 'bench', group: 'carry', gives: 'framepack', once: true, cs: 'Srnčí krosna', en: 'Deerskin frame pack', descCs: 'Na záda: +10 míst, 3 úchyty. Dřevěná kostra, srnčí kůže, zaječí polstrování – těžká (2 kg).', descEn: 'Back: +10 slots, 3 mounts. Wooden frame, deerskin, hare-fur padding – heavy (2 kg).', need: { deerhide: 1, harefur: 1, plank: 2, sinew: 2 } },
  { id: 'badgerpack', station: 'bench', group: 'carry', gives: 'badgerpack', once: true, cs: 'Jezevčí expediční batoh', en: 'Badger expedition pack', descCs: 'Na záda: +12 míst, 3 úchyty. Jezevec, srna, liška a kovový pásek. 1,8 kg.', descEn: 'Back: +12 slots, 3 mounts. Badger, deer, fox and an iron strip. 1.8 kg.', need: { badgerfur: 1, deerhide: 1, foxfur: 1, ironstrip: 1, cord: 1 } },
  { id: 'stagpack', station: 'bench', group: 'carry', gives: 'stagpack', once: true, cs: 'Jelení krosna', en: 'Stag frame pack', descCs: 'Na záda: +14 míst, 4 úchyty. Jelen, divočák, srna, paroží a kovové pásky. 2,6 kg.', descEn: 'Back: +14 slots, 4 mounts. Stag, boar, deer, antler and iron strips. 2.6 kg.', need: { staghide: 1, boarhide: 1, deerhide: 1, antler: 1, ironstrip: 2 } },
  { id: 'ropebelt', station: 'bench', group: 'carry', gives: 'ropebelt', once: true, cs: 'Provazový opasek', en: 'Rope belt', descCs: 'Opasek se 2 úchyty pro moduly (kapsy, sumky, toulce). 0,1 kg.', descEn: 'Belt with 2 mounts for modules (pockets, pouches, quivers). 0.1 kg.', need: { rope: 2 } },
  { id: 'leatherbelt', station: 'bench', group: 'carry', gives: 'leatherbelt', once: true, cs: 'Kožený opasek', en: 'Leather belt', descCs: 'Opasek se 3 úchyty, přezka ze šrotu. 0,3 kg.', descEn: 'Belt with 3 mounts, a scrap buckle. 0.3 kg.', need: { leather: 1, scrap: 1 } },
  { id: 'bandolier', station: 'bench', group: 'carry', gives: 'bandolier', once: true, cs: 'Lovecký pás s nábojovnicí', en: 'Hunting bandolier', descCs: 'Opasek se 4 úchyty a nábojovnicí přes hruď: sám nese +1 zásobník do každé zbraně / +4 broky. Srnka a liška. 0,6 kg.', descEn: 'Belt with 4 mounts and a cartridge loop: carries +1 magazine / 4 shells itself. Deer and fox. 0.6 kg.', need: { deerhide: 1, claw: 2, sinew: 1, scrap: 1 } },
  { id: 'legbag', station: 'bench', group: 'carry', gives: 'legbag', once: true, cs: 'Stehenní brašna', en: 'Thigh bag', descCs: 'Na nohu jako motorkáři: +2 místa. 0,4 kg.', descEn: 'On the leg, biker style: +2 slots. 0.4 kg.', need: { leather: 1, rope: 1 } },
  { id: 'deerlegbag', station: 'bench', group: 'carry', gives: 'deerlegbag', once: true, cs: 'Srnčí stehenní brašna', en: 'Deerskin thigh bag', descCs: 'Na nohu: +3 místa. Srnka a zajíc. 0,6 kg.', descEn: 'On the leg: +3 slots. Deer and hare. 0.6 kg.', need: { deerhide: 1, harefur: 1, sinew: 1 } },
  { id: 'clothpocket', station: 'bench', group: 'carry', gives: 'clothpocket', cs: 'Hadrová kapsička', en: 'Rag pocket', descCs: 'Modul: +1 místo. 0,1 kg.', descEn: 'Module: +1 slot. 0.1 kg.', need: { cloth: 2 } },
  { id: 'pocket', station: 'bench', group: 'carry', gives: 'pocket', cs: 'Kožená kapsa', en: 'Leather pocket', descCs: 'Modul: +2 místa. 0,2 kg.', descEn: 'Module: +2 slots. 0.2 kg.', need: { leather: 1, rope: 1 } },
  { id: 'bigpouch', station: 'bench', group: 'carry', gives: 'bigpouch', cs: 'Velká srnčí brašna', en: 'Big deerskin pouch', descCs: 'Modul: +4 místa. Srnka, liška a zajíc. 0,5 kg.', descEn: 'Module: +4 slots. Deer, fox and hare. 0.5 kg.', need: { deerhide: 1, foxfur: 1, harefur: 1, sinew: 1 } },
  { id: 'duckpouch', station: 'bench', group: 'carry', gives: 'duckpouch', cs: 'Kachní brašnička', en: 'Duck pouch', descCs: 'Modul: +2 místa, skoro nic neváží (0,05 kg).', descEn: 'Module: +2 slots, weighs next to nothing (0.05 kg).', need: { down: 1, leather: 1, rope: 1 } },
  { id: 'badgerpouch', station: 'bench', group: 'carry', gives: 'badgerpouch', cs: 'Jezevčí brašna', en: 'Badger pouch', descCs: 'Modul: +3 místa. Jezevec a pevná šňůra. 0,3 kg.', descEn: 'Module: +3 slots. Badger and strong cord. 0.3 kg.', need: { badgerfur: 1, cord: 1 } },
  { id: 'boarpack', station: 'bench', group: 'carry', gives: 'boarpack', cs: 'Kančí torna', en: 'Boar-hide pannier', descCs: 'Modul: +5 míst. Divočák, srna a kovový pásek. 0,8 kg.', descEn: 'Module: +5 slots. Boar, deer and an iron strip. 0.8 kg.', need: { boarhide: 1, deerhide: 1, ironstrip: 1, cord: 1 } },
  { id: 'bigammo', station: 'bench', group: 'carry', gives: 'bigammo', cs: 'Velká sumka na pistoli', en: 'Big pistol pouch', descCs: 'Modul: +2 zásobníky do pistole (34 nábojů 9 mm). 0,5 kg.', descEn: 'Module: +2 pistol magazines (34 rounds of 9 mm). 0.5 kg.', need: { tanned: 1, ironstrip: 1, cord: 1 } },
  { id: 'bigammo762', station: 'bench', group: 'carry', gives: 'bigammo762', cs: 'Velká sumka na samopal', en: 'Big rifle pouch', descCs: 'Modul: +2 zásobníky do samopalu (60 nábojů 7,62). 0,5 kg.', descEn: 'Module: +2 rifle magazines (60 rounds of 7.62). 0.5 kg.', need: { tanned: 1, ironstrip: 1, cord: 1 } },
  { id: 'bigammoshell', station: 'bench', group: 'carry', gives: 'bigammoshell', cs: 'Velká sumka na broky', en: 'Big shell pouch', descCs: 'Modul: +8 broků. 0,5 kg.', descEn: 'Module: +8 shells. 0.5 kg.', need: { tanned: 1, ironstrip: 1, cord: 1 } },
  { id: 'stagbelt', station: 'bench', group: 'carry', gives: 'stagbelt', once: true, cs: 'Jelení opasek', en: 'Stag-hide belt', descCs: 'Opasek s 5 úchyty, přezka z paroží. 0,4 kg.', descEn: 'Belt with 5 mounts, an antler buckle. 0.4 kg.', need: { staghide: 1, antler: 1, ironstrip: 1 } },
  { id: 'badgerlegbag', station: 'bench', group: 'carry', gives: 'badgerlegbag', once: true, cs: 'Jezevčí stehenní brašna', en: 'Badger thigh bag', descCs: 'Na stehno: +4 místa. 0,7 kg.', descEn: 'On the thigh: +4 slots. 0.7 kg.', need: { badgerfur: 1, tanned: 1, cord: 1 } },
  { id: 'pouch', station: 'bench', group: 'carry', gives: 'pouch', cs: 'Sumka na pistoli', en: 'Pistol pouch', descCs: 'Modul: +1 zásobník do pistole (17 nábojů 9 mm). Bez sumky uneseš jen to, co je ve zbrani + 1 zásobník celkem. 0,3 kg.', descEn: 'Module: +1 pistol magazine (17 rounds of 9 mm). Without a pouch you carry one magazine in total, loaded included. 0.3 kg.', need: { leather: 1, rope: 1 } },
  { id: 'pouch762', station: 'bench', group: 'carry', gives: 'pouch762', cs: 'Sumka na samopal', en: 'Rifle pouch', descCs: 'Modul: +1 zásobník do samopalu (30 nábojů 7,62). 0,3 kg.', descEn: 'Module: +1 rifle magazine (30 rounds of 7.62). 0.3 kg.', need: { leather: 1, rope: 1 } },
  { id: 'pouchshell', station: 'bench', group: 'carry', gives: 'pouchshell', cs: 'Sumka na broky', en: 'Shell pouch', descCs: 'Modul: +4 broky do brokovnice. Bez sumky uneseš jen 2. 0,3 kg.', descEn: 'Module: +4 shotgun shells. Without a pouch you carry only 2. 0.3 kg.', need: { leather: 1, rope: 1 } },
  // ---- hunting & weapons (each kind of arrow has its own quiver)
  { id: 'arrows', station: 'bench', group: 'tools', gives: 'arrow', count: 6, cs: 'Základní šípy (6×)', en: 'Basic arrows (6×)', descCs: 'Průměrné na zvěř i mutanty. Bez toulce jich uneseš 5. Luk je opřený v kůlně u jižní stěny.', descEn: 'So-so on game and mutants. Without a quiver you carry 5. The bow leans on the shed’s south wall.', need: { shaft: 1, tip: 1 } },
  { id: 'arrows3', station: 'bench', group: 'tools', gives: 'arrowhunt', count: 8, cs: 'Lovecké šípy (8×)', en: 'Hunting arrows (8×)', descCs: 'Bažantí letky, úzké hroty: na zvěř o 40 % silnější a kořist nepoškodí. Na mutanty poloviční.', descEn: 'Pheasant fletching, narrow heads: 40% stronger on game and the loot stays whole. Half damage on mutants.', need: { feather: 2, firewood: 1, scrap: 1 } },
  { id: 'arrowwar', station: 'bench', group: 'tools', gives: 'arrowwar', count: 5, cs: 'Útočné šípy (5×)', en: 'War arrows (5×)', descCs: 'Ostnaté hroty z liščích drápů a šrotu: na mutanty o 60 % silnější, zvěř ale rozervou (poloviční kořist).', descEn: 'Barbed heads of fox claws and scrap: 60% stronger on mutants, but they tear game apart (half the loot).', need: { scrap: 1, firewood: 1, claw: 2 } },
  { id: 'quiver', station: 'bench', group: 'tools', gives: 'quiver', cs: 'Toulec', en: 'Quiver', descCs: 'Na základní šípy: +20. První najdeš v kůlně i se šípy. Opasek unese 2 toulce, dají se i na batoh nebo rovnou na záda.', descEn: 'For basic arrows: +20. The first one is in the shed, arrows included. A belt takes 2 quivers; they also go on a pack or straight on your back.', need: { leather: 1, rope: 1 } },
  { id: 'quiverhunt', station: 'bench', group: 'tools', gives: 'quiverhunt', cs: 'Lovecký toulec', en: 'Hunting quiver', descCs: 'Na lovecké šípy: +20. Liška a bažant.', descEn: 'For hunting arrows: +20. Fox and pheasant.', need: { foxfur: 1, feather: 2, rope: 1 } },
  { id: 'quiverwar', station: 'bench', group: 'tools', gives: 'quiverwar', cs: 'Útočný toulec', en: 'War quiver', descCs: 'Na útočné šípy: +20. Srnčí kůže, liščí tesák.', descEn: 'For war arrows: +20. Deerskin, a fox fang.', need: { deerhide: 1, fang: 1, sinew: 1 } },
  { id: 'trap', station: 'bench', group: 'tools', gives: 'trap', cs: 'Past na zvěř', en: 'Game trap', descCs: 'Polož ji z inventáře. Zvěř se k ní zvědavě přiblíží a ve 3 ze 4 případů se chytí; jinak se lekne a uteče.', descEn: 'Set it from the inventory. Game comes over out of curiosity and gets caught 3 times out of 4; otherwise it bolts.', need: { plank: 1, scrap: 2, rope: 1 } },
  // mending a broken trap: whatever parts broke off (random when it broke)
  ...Object.entries(TRAP_BROKEN).map(([id, b]): Recipe => ({ id: `fix_${id}`, station: 'bench', group: 'tools', gives: 'trap', onlyWith: id, cs: `Opravit past (${b.cs})`, en: `Mend the trap (${b.en})`, descCs: 'Doplníš chybějící díly a past zase funguje.', descEn: 'Replace the missing parts and the trap works again.', need: { [id]: 1, ...b.need } })),
  { id: 'nailbat', station: 'bench', group: 'tools', once: true, cs: 'Klacek s hřebíky', en: 'Nail bat', descCs: 'Zbraň: 16 poškození, tři krvavé díry.', descEn: 'Weapon: 16 damage, three bloody holes.', need: { scrap: 2, plank: 1 }, icon: 'w:nailbat', effect: (g) => g.combat.give('nailbat') },
  { id: 'rod', station: 'bench', group: 'tools', gives: 'rod', cs: 'Rybářský prut', en: 'Fishing rod', descCs: 'Předmět do batohu: ryby v jezírku (návnada: žížaly z kompostu). Z mola, z lavičky i ze břehu.', descEn: 'Carried item: the pond fish (bait: worms from the compost). From the pier, the bench or the shore.', need: { rope: 1, scrap: 1 } },
  { id: 'smoker', station: 'bench', group: 'tools', gives: 'smoker', cs: 'Dýmák na včely', en: 'Bee smoker', descCs: 'Předmět do batohu: včely tě při vybírání medu nepoštípou a dají 2× víc medu.', descEn: 'Carried item: the bees will not sting you and give twice the honey.', need: { scrap: 1, cloth: 1 } },
  // ---- healing
  { id: 'bandage', station: 'bench', group: 'heal', gives: 'bandage', cs: 'Obvaz', en: 'Bandage', descCs: 'Doplní 25 životů (klávesa H / Y).', descEn: 'Restores 25 HP (key H / Y).', need: { cloth: 1 } },
  { id: 'salve', station: 'bench', group: 'heal', gives: 'salve', cs: 'Měsíčková mast', en: 'Marigold salve', descCs: 'Doplní 60 životů.', descEn: 'Restores 60 HP.', need: { herbs: 2, honey: 1 } },
  // ---- kitchen
  { id: 'goulash', station: 'kitchen', group: 'food', gives: 'goulash', cs: 'Guláš', en: 'Goulash', descCs: 'Doplní 50 životů. Z jakéhokoli masa.', descEn: 'Restores 50 HP. From any meat.', need: { game: 1 } },
  { id: 'rabbitcarrot', station: 'kitchen', group: 'food', gives: 'rabbitcarrot', cs: 'Králík na mrkvi', en: 'Rabbit with carrots', descCs: 'Doplní 70 životů. Mrkev ze záhonu.', descEn: 'Restores 70 HP. Carrots from the beds.', need: { meat: 1, carrot: 2 } },
  { id: 'harestew', station: 'kitchen', group: 'food', gives: 'harestew', cs: 'Zaječí ragú s mrkví', en: 'Hare stew with carrots', descCs: 'Doplní 60 životů.', descEn: 'Restores 60 HP.', need: { haremeat: 1, carrot: 1 } },
  { id: 'roastpheasant', station: 'kitchen', group: 'food', gives: 'roastpheasant', cs: 'Pečený bažant s jablky', en: 'Roast pheasant with apples', descCs: 'Doplní 65 životů.', descEn: 'Restores 65 HP.', need: { pheasantmeat: 1, apple: 2 } },
  { id: 'venisonsteak', station: 'kitchen', group: 'food', gives: 'venisonsteak', cs: 'Srnčí steak s rybízovou omáčkou', en: 'Venison steak with currant sauce', descCs: 'Doplní 85 životů.', descEn: 'Restores 85 HP.', need: { venison: 1, berries: 2 } },
  { id: 'boarroast', station: 'kitchen', group: 'food', gives: 'boarroast', cs: 'Kančí pečeně se zelím', en: 'Roast boar with cabbage', descCs: 'Doplní 90 životů – nejsilnější jídlo.', descEn: 'Restores 90 HP – the strongest dish.', need: { boarmeat: 1, kale: 1 } },
  { id: 'duckroast', station: 'kitchen', group: 'food', gives: 'duckroast', cs: 'Pečená kachna s jablky', en: 'Roast duck with apples', descCs: 'Doplní 70 životů.', descEn: 'Restores 70 HP.', need: { duckmeat: 1, apple: 2 } },
  // ---- smokehouse (firewood)
  { id: 'smokedeel', station: 'smoke', group: 'smoke', gives: 'smokedeel', cs: 'Uzený úhoř', en: 'Smoked eel', descCs: 'Doplní 50 životů.', descEn: 'Restores 50 HP.', need: { eel: 1, firewood: 1 } },
  { id: 'smokedfish', station: 'smoke', group: 'smoke', gives: 'smokedfish', cs: 'Uzená ryba', en: 'Smoked fish', descCs: 'Doplní 45 životů. Jakákoli ryba nebo filé.', descEn: 'Restores 45 HP. Any fish or fillet.', need: { anyfish: 1, firewood: 1 } },
  { id: 'smokedmeat', station: 'smoke', group: 'smoke', gives: 'smokedmeat', cs: 'Uzené maso', en: 'Smoked meat', descCs: 'Doplní 60 životů. Jakékoli maso.', descEn: 'Restores 60 HP. Any meat.', need: { game: 1, firewood: 2 } },
  { id: 'smokedham', station: 'smoke', group: 'smoke', gives: 'smokedham', cs: 'Uzená kančí kýta', en: 'Smoked boar ham', descCs: 'Doplní 95 životů – nejsilnější jídlo.', descEn: 'Restores 95 HP – the strongest food.', need: { boarmeat: 2, firewood: 3 } },
  { id: 'friedfish', station: 'kitchen', group: 'food', gives: 'friedfish', cs: 'Smažená ryba', en: 'Fried fish', descCs: 'Doplní 35 životů. Jakákoli ryba nebo filé.', descEn: 'Restores 35 HP. Any fish or fillet.', need: { anyfish: 1 } },
  { id: 'fishsoup', station: 'kitchen', group: 'food', gives: 'fishsoup', cs: 'Rybí polévka', en: 'Fish soup', descCs: 'Doplní 65 životů. Dvě ryby a mrkev.', descEn: 'Restores 65 HP. Two fish and a carrot.', need: { anyfish: 2, carrot: 1 } },
  { id: 'catgoulash', station: 'kitchen', group: 'food', gives: 'catgoulash', cs: 'Sumcový guláš', en: 'Catfish goulash', descCs: 'Doplní 80 životů – nejsilnější rybí jídlo.', descEn: 'Restores 80 HP – the strongest fish dish.', need: { catfish: 1, tomato: 1, carrot: 1 } },
  { id: 'vegsoup', station: 'kitchen', group: 'food', gives: 'vegsoup', cs: 'Zeleninová polévka', en: 'Vegetable soup', descCs: 'Doplní 35 životů. Mrkev, kapusta a rajče.', descEn: 'Restores 35 HP. Carrots, kale and a tomato.', need: { carrot: 2, kale: 1, tomato: 1 } },
  { id: 'strudel', station: 'kitchen', group: 'food', gives: 'strudel', cs: 'Jablečný štrúdl', en: 'Apple strudel', descCs: 'Doplní 45 životů. Jablka ze stromů.', descEn: 'Restores 45 HP. Apples from the trees.', need: { apple: 4 } },
  { id: 'pie', station: 'kitchen', group: 'food', gives: 'pie', cs: 'Rybízový koláč s medem', en: 'Currant & honey pie', descCs: 'Doplní 40 životů.', descEn: 'Restores 40 HP.', need: { berries: 3, honey: 1 } },
];

// round 18: the armour matrix – one card per kind, crude → fine → master (older pieces keep names and descriptions)
{
  const old = new Map(RECIPES.filter((r) => ARMOR_BY_ID[r.id]).map((r) => [r.id, r]));
  for (let i = RECIPES.length - 1; i >= 0; i--) if (ARMOR_BY_ID[RECIPES[i].id]) RECIPES.splice(i, 1);
  const order = [...ARMOR].sort((a, b) => a.tier - b.tier || ARMOR_SLOTS.indexOf(a.slot) - ARMOR_SLOTS.indexOf(b.slot));
  for (const a of order) {
    const o = old.get(a.id);
    const nm = (l: 'cs' | 'en') => (a.legacy ? (STRINGS[l] as Record<string, string>)[`item.${a.id}`] : l === 'cs' ? a.cs : a.en);
    RECIPES.push({ id: a.id, station: 'bench', group: `ar_${a.kind}`, gives: a.id, once: true, cs: o?.cs ?? nm('cs'), en: o?.en ?? nm('en'), descCs: o?.descCs ?? armorDesc(a, 'cs'), descEn: o?.descEn ?? armorDesc(a, 'en'), need: o?.need ?? a.need });
  }
}

const PHASE_ORDER = ['collect', 'build', 'choose', 'raise', 'slaughter', 'evening', 'boss', 'results'];

const BENCH = { x: LAYOUT.shed.x - 0.5, z: LAYOUT.shed.z };
/** the shelf against the shed's north wall */
export const SHELF = { x: LAYOUT.shed.x + 0.5, z: LAYOUT.shed.z - LAYOUT.shed.d / 2 + 0.3 };

interface Drop {
  obj: THREE.Object3D;
  id: string;
  count: number;
  dur?: number;
  x: number;
  z: number;
}

export class Gear {
  equip: Record<EquipSlot, string | null> = { head: null, body: null, hands: null, legs: null, back: null, charm: null, belt: null, leg: null };
  /** modules hung on the mounts of the worn backpack / belt */
  mods: Record<Carrier, (string | null)[]> = { back: [], belt: [] };
  flags: Record<string, boolean> = {};
  crafted: Record<string, boolean> = {};
  private drops: Drop[] = [];
  /** the bedroom dresser: a place to keep collected things */
  readonly storage = new Inventory(24);
  /** the shelf in the shed workshop: same kind of storage as the dresser */
  readonly shelf = new Inventory(24);
  /** the kitchen fridge: food storage (+ a snack twice a day, see Vitals) */
  readonly fridge = new Inventory(24);
  private sel = -1;
  /** pick-and-put in the inventory: move the whole stack or one piece (round 18) */
  private selQty = Infinity;
  private rand = rng(4242);

  /** the smokehouse by the woodpile (built at the workbench) */
  readonly smokehouse: Smokehouse;

  constructor(private g: Game) {
    this.smokehouse = new Smokehouse(g);
    // rounds in the guns count too: she carries at most one magazine's worth without a pouch (gun + pocket)
    g.state.inventory.cap = (id) => this.ammoCap(id) - (g.combat?.loadedAmmo(id) ?? 0);
    g.state.inventory.group = null; // every kind of arrow has its own limit (own quiver)
    g.interactables.push({
      x: BENCH.x,
      z: BENCH.z,
      radius: 1.7,
      label: () => L('Dílna – vyrábět', 'Workbench – craft'),
      enabled: () => PHASE_ORDER.indexOf(g.state.phase) >= PHASE_ORDER.indexOf('raise'),
      act: () => this.openCraft('bench'),
    });
    g.interactables.push({
      x: HOUSE_SPOTS.stove.x,
      z: HOUSE_SPOTS.stove.z + 1.1,
      radius: 1.3,
      label: () => L('Kuchyň – vařit', 'Kitchen – cook'),
      enabled: () => PHASE_ORDER.indexOf(g.state.phase) >= PHASE_ORDER.indexOf('raise'),
      act: () => this.openCraft('kitchen'),
    });
    g.interactables.push({
      x: HOUSE_SPOTS.dresser.x,
      z: HOUSE_SPOTS.dresser.z - 0.8,
      radius: 1.1,
      label: () => L('Komoda – uložit / vzít věci', 'Dresser – store / take things'),
      enabled: () => g.state.phase !== 'boss',
      act: () => this.openStorage('dresser'),
    });
    g.interactables.push({
      x: SHELF.x,
      z: SHELF.z + 0.9,
      radius: 1.0,
      label: () => L('Regál v dílně – uložit / vzít věci', 'Workshop shelf – store / take things'),
      enabled: () => g.state.phase !== 'boss',
      act: () => this.openStorage('shelf'),
    });
    // a coil of old rope on the shelf (enough for the rod, the hay rack and a backpack)
    this.g.interactables.push({
      x: SHELF.x - 0.6,
      z: SHELF.z + 0.9,
      radius: 0.9,
      label: () => `${L('Sebrat', 'Take')}: ${L('svazek provazů', 'a coil of rope')} ×3`,
      enabled: () => !this.found.ropeCoil,
      act: () => {
        if (this.g.state.inventory.add('rope', 3) > 0) {
          this.found.ropeCoil = true;
          this.syncFinds();
          this.g.sfx('pickup');
          events.emit('toast', { text: `+3× ${t(ITEMS.rope.name)}`, kind: 'good' });
        }
      },
    });
    const coil = itemModel('rope');
    coil.scale.setScalar(1.6);
    coil.position.set(SHELF.x - 0.6, 0.86, SHELF.z);
    g.scene.add(coil);
    this.findObjs.ropeCoil = coil;
    g.hud.inventoryRenderer = (el) => this.renderInventory(el);
    // phone apps: the cookbook and the workshop manual (read-only recipe lists)
    const crafting = () => true;
    g.hud.phoneApps.push(
      { id: 'cook', icon: '🍳', color: '#d0642f', name: () => L('Kuchařka', 'Cookbook'), visible: crafting, render: (el) => this.renderRecipes(el, 'kitchen', true) },
      { id: 'craft', icon: '🔨', color: '#8a6a3a', name: () => L('Dílna', 'Workshop'), visible: crafting, render: (el) => this.renderRecipes(el, 'bench', true) },
    );
    // wearable finds: a pot in the kitchen, work gloves in the shed
    this.placeFind('pot', LAYOUT.house.x - 4.3, LAYOUT.house.z - 1.4, 0.82); // on the dining table (reachable)
    this.placeFind('gloves', LAYOUT.shed.x - LAYOUT.shed.w / 2 + 0.6, LAYOUT.shed.z + 0.5, 0.9); // on the workbench
    this.buildRagSources();
  }

  /** rags left in the bedroom wardrobe today */
  wardrobeLeft = WARDROBE_RAGS;

  // ------------------------------------------------------------------ rags: kitchen drawer + clothesline
  /** one-off finds that must survive a reload */
  found: Record<string, boolean> = {};
  private lineRags: THREE.Object3D[] = [];
  /** rags hanging on the line right now (refilled every research morning) */
  private ragsOnLine = 3;
  private kitchenDrawer!: THREE.Object3D;
  private kitchenOpen = false;

  private buildRagSources(): void {
    const H = LAYOUT.house;
    // bedroom wardrobe: old clothes to cut into rags, 5× a day (round 20)
    this.g.interactables.push({
      x: H.x + H.w / 2 - 1.1,
      z: H.z + 0.75 - 0.65,
      radius: 0.85,
      label: () => (this.wardrobeLeft > 0 ? `${L('Skříň – probrat staré oblečení (hadr)', 'Wardrobe – sort old clothes (rag)')} ${this.wardrobeLeft}×` : L('Skříň: dnes už žádné staré oblečení', 'Wardrobe: no more old clothes today')),
      enabled: () => this.g.state.phase !== 'boss',
      act: () => {
        if (this.wardrobeLeft <= 0) return void events.emit('toast', { text: L('Ze skříně už dnes nic nevydoluješ – zítra zase.', 'Nothing more from the wardrobe today – again tomorrow.'), kind: 'info' });
        if (this.g.state.inventory.add('cloth', 1) <= 0) return void events.emit('toast', { text: L('Už nic neuneseš.', 'You cannot carry any more.'), kind: 'bad' });
        this.wardrobeLeft--;
        this.g.sfx('drawer');
        events.emit('toast', { text: `👕 +1× ${t(ITEMS.cloth.name)} (${L('zbývá', 'left')} ${this.wardrobeLeft}×)`, kind: 'good' });
        events.emit('inventoryChanged');
      },
    });
    // kitchen drawer under the worktop (between the sink and the cooktop)
    const { x: dx, z: dz } = HOUSE_SPOTS.kitchenDrawer;
    this.kitchenDrawer = drawerModel(0.7, 0.2, 0.5, '#d4ccbd');
    this.kitchenDrawer.position.set(dx, 0.8, dz - 0.03);
    this.g.scene.add(this.kitchenDrawer);
    this.g.interactables.push({
      x: dx,
      z: dz + 0.7,
      radius: 1.1,
      label: () => (this.kitchenOpen ? L('Zasunout šuplík', 'Close the drawer') : this.found.kitchenRags ? L('Otevřít šuplík', 'Open the drawer') : L('Prohledat šuplík', 'Search the drawer')),
      enabled: () => true,
      act: () => {
        this.kitchenOpen = !this.kitchenOpen;
        this.kitchenDrawer.position.z = dz - 0.03 + (this.kitchenOpen ? 0.4 : 0);
        this.g.sfx('drawer');
        if (this.kitchenOpen && !this.found.kitchenRags) {
          this.found.kitchenRags = true;
          const n = 3;
          const dropped = this.giveOrDrop('cloth', n);
          events.emit('toast', { text: `+${n - dropped}× ${t(ITEMS.cloth.name)} ${L('(staré utěrky)', '(old tea towels)')}`, kind: 'good' });
        }
      },
    });
    // clothesline between two posts west of the porch
    const lx1 = H.x - 11.5;
    const lx2 = H.x - 6.5;
    const lz = H.z + H.d / 2 + 5;
    const post = (x: number) => group(cyl(0.05, 0.06, 1.9, '#6e4628', 6, { y: 0.95 }), box(0.6, 0.05, 0.05, '#6e4628', { y: 1.85 }));
    for (const x of [lx1, lx2]) {
      const p = post(x);
      p.position.set(x, 0, lz);
      this.g.scene.add(p);
      this.g.garden.colliders.addCircle(x, lz, 0.12);
    }
    for (const dz of [-0.25, 0.25]) {
      const wire = box(lx2 - lx1, 0.012, 0.012, '#e8e0cf', { x: (lx1 + lx2) / 2, y: 1.84, z: lz + dz });
      wire.castShadow = false;
      this.g.scene.add(wire);
    }
    const colors = ['#b9a27a', '#d9cfc0', '#9fb0c4'];
    for (let i = 0; i < 3; i++) {
      const rag = group(box(0.55, 0.5, 0.02, colors[i], { y: 1.58, rz: (i - 1) * 0.05 }), box(0.06, 0.06, 0.03, '#c9a46b', { y: 1.83, x: -0.2 }));
      rag.position.set(lx1 + 1.2 + i * 1.3, 0, lz + 0.25);
      this.g.scene.add(rag);
      this.lineRags.push(rag);
    }
    this.g.interactables.push({
      x: (lx1 + lx2) / 2,
      z: lz + 0.9,
      radius: 2.2,
      label: () => `${L('Sundat hadry ze šňůry', 'Take rags off the line')} (${this.ragsOnLine})`,
      enabled: () => this.ragsOnLine > 0,
      act: () => {
        const n = this.ragsOnLine;
        const dropped = this.giveOrDrop('cloth', n);
        this.ragsOnLine = 0;
        this.syncLine();
        this.g.sfx('pickup');
        events.emit('toast', { text: `+${n - dropped}× ${t(ITEMS.cloth.name)}`, kind: 'good' });
      },
    });
    this.g.garden.features.push({ kind: 'rect', x: (lx1 + lx2) / 2, z: lz, w: lx2 - lx1, d: 0.3, color: '#e8e0cf' });
  }

  private syncLine(): void {
    this.lineRags.forEach((r, i) => (r.visible = i < this.ragsOnLine));
  }

  /** every research morning a neighbour hangs out a couple of old rags again */
  /** a new day (after the night): rags on the line again, and what was left on the ground is gone */
  refillLine(): void {
    this.ragsOnLine = Math.min(3, this.ragsOnLine + 2);
    this.syncLine();
    this.clearGround();
    this.wardrobeLeft = WARDROBE_RAGS;
  }

  private findObjs: Record<string, THREE.Object3D> = {};
  private syncFinds(): void {
    for (const [k, o] of Object.entries(this.findObjs)) o.visible = !this.found[k];
  }

  private placeFind(id: string, x: number, z: number, y: number): void {
    const obj = id === 'pot' ? group(cyl(0.16, 0.14, 0.16, '#9aa3a9', 10, { y: 0.08 }), box(0.3, 0.02, 0.03, '#2a2a2a', { y: 0.15 })) : group(box(0.18, 0.04, 0.12, '#c58a3a', { y: 0.02 }), box(0.18, 0.04, 0.12, '#c58a3a', { y: 0.06, x: 0.05, ry: 0.4 }));
    this.g.garden.placeOn(obj, x, z, y);
    this.g.scene.add(obj);
    // remembered in `found` (saved) – otherwise every loaded game would put it back on the bench
    const key = `find_${id}`;
    this.findObjs[key] = obj;
    this.g.interactables.push({
      x,
      z,
      radius: 1.3,
      label: () => `${L('Sebrat', 'Take')}: ${t(ITEMS[id].name)}`,
      enabled: () => !this.found[key],
      act: () => {
        if (this.g.state.inventory.add(id, 1) > 0) {
          this.found[key] = true;
          obj.visible = false;
          events.emit('toast', { text: `${t(ITEMS[id].name)} – ${L('nasaď v inventáři [I]', 'equip it in the inventory [I]')}`, kind: 'good' });
        }
      },
    });
  }

  // ------------------------------------------------------------------ ammo carrying
  /** how many rounds of an ammo item she can carry in total, loaded ones included (one magazine / 2 shells, +1× per pouch) */
  ammoCap(id: string): number {
    // each kind of arrow needs its own quiver: 5 loose + 20 per quiver of that kind
    if (ARROWS.includes(id)) return ARROWS_FREE + this.worn().reduce((n, w) => n + (GEAR[w].quiver === id ? GEAR[w].arrows ?? 0 : 0), 0);
    const base: Record<string, number> = { ammo9: 17, ammo762: 30, shells: 2 };
    if (!(id in base)) return Infinity;
    // one magazine per pouch load (shells: 4); each pouch only for its own kind, the bandolier for all
    const per: Record<string, number> = { ammo9: 17, ammo762: 30, shells: 4 };
    return base[id] + per[id] * this.worn().reduce((n, w) => n + (!GEAR[w].ammoKind || GEAR[w].ammoKind === id ? GEAR[w].ammo ?? 0 : 0), 0);
  }

  ammoFullMsg(id: string): string {
    const arrows = ARROWS.includes(id);
    const what = id === 'shells' ? L('broků', 'shells') : arrows ? `${L('šípů', 'arrows')} (${t(ITEMS[id].name)})` : L('nábojů', 'rounds');
    return arrows
      ? L(`Víc ${what} neuneseš (max ${this.ammoCap(id)}) – každý ${t(ITEMS[QUIVER_OF[id]].name).toLowerCase()} přidá 20 (na opasek, batoh nebo záda).`, `You cannot carry more ${what} (max ${this.ammoCap(id)}) – each ${t(ITEMS[QUIVER_OF[id]].name).toLowerCase()} adds 20 (on a belt, a pack or your back).`)
      : L(`Víc ${what} neuneseš (max ${this.ammoCap(id)} i s nabitými ve zbrani) – pověs na opasek či batoh ${POUCH_CS[id] ?? 'sumku'}.`, `You cannot carry more ${what} (max ${this.ammoCap(id)} including the loaded ones) – hang a ${POUCH_EN[id] ?? 'pouch'} on a belt or pack.`);
  }

  /** everything worn: equipped items + modules on the mounts */
  worn(): string[] {
    const out: string[] = [];
    for (const sl of SLOTS) if (this.equip[sl]) out.push(this.equip[sl]!);
    for (const c of CARRIERS) for (const m of this.mods[c]) if (m) out.push(m);
    return out;
  }

  /** +N of every material from game and fish (the hunter's charm) */
  lootBonus(): number {
    return this.worn().reduce((n, w) => n + (GEAR[w]?.loot ?? 0), 0);
  }

  /** carried tool (rod, smoker) */
  has(id: string): boolean {
    return this.g.state.inventory.count(id) > 0;
  }

  /** total weight of worn gear (kg) */
  weight(): number {
    return this.worn().reduce((n, w) => n + (GEAR[w]?.weight ?? 0), 0);
  }

  /** kg of everything in the backpack (round 18: every item weighs something; weapons are not counted) */
  load(): number {
    return this.g.state.inventory.slots.reduce((n, s) => (s ? n + s.count * itemWeight(s.id, GEAR[s.id]?.weight) : n), 0);
  }

  /** walking speed multiplier from the worn gear and the load */
  speedMul(): number {
    return 1 - Math.min(MAX_SLOW, (this.weight() + this.load()) * SLOW_PER_KG);
  }

  // ------------------------------------------------------------------ stats
  /** condition of the worn pieces by slot (missing = new) */
  dur: Partial<Record<EquipSlot, number>> = {};

  /** bonus multiplier of the piece worn in a slot (1.0 new … 0.5 worn out) */
  durQ(sl: EquipSlot): number {
    const id = this.equip[sl];
    return id && durable(id) ? durMul(this.dur[sl]) : 1;
  }

  /** combat bonuses of the worn gear (scaled by the condition of each piece) */
  private applyStats(): void {
    const c = this.g.combat;
    c.armor = 1;
    c.crit = 0.05;
    c.meleeMul = 1;
    const add = (id: string, q: number) => {
      const d = GEAR[id];
      if (d.armor) c.armor *= 1 - (1 - d.armor) * q;
      if (d.melee) c.meleeMul *= 1 + (d.melee - 1) * q;
      if (d.crit) c.crit += d.crit * q;
    };
    for (const sl of SLOTS) if (this.equip[sl]) add(this.equip[sl]!, this.durQ(sl));
    for (const cr of CARRIERS) for (const m of this.mods[cr]) if (m) add(m, 1);
  }

  /** the worn clothes and armour take a part of a hit: they wear out (round 19 #5) */
  wearDown(dmg: number): void {
    if (dmg <= 0) return;
    let any = false;
    for (const sl of SLOTS) {
      const id = this.equip[sl];
      if (!id || !durable(id)) continue;
      const before = this.dur[sl] ?? 1;
      if (before <= 0) continue;
      const after = Math.max(0, before - dmg / (DUR_HP * (ARMOR_BY_ID[id]?.tier ?? 1)));
      this.dur[sl] = after;
      any = true;
      if (before > 0.25 && after <= 0.25) events.emit('toast', { text: L(`${t(ITEMS[id].name)} je hodně poškozené – chrání už jen napůl.`, `${t(ITEMS[id].name)} is badly worn – it barely protects any more.`), kind: 'bad' });
    }
    if (any) {
      this.applyStats();
      this.g.combat.refreshHud();
    }
  }

  apply(): void {
    const c = this.g.combat;
    for (const c0 of CARRIERS) {
      const n = this.equip[c0] ? GEAR[this.equip[c0]!].mounts ?? 0 : 0;
      this.mods[c0] = Array.from({ length: n }, (_, k) => this.mods[c0][k] ?? null);
    }
    this.applyStats();
    FEEDS.hay.equiv = this.flags.hayrack ? 0.72 : 0.55;
    this.g.player.setGear({ ...this.equip, mb: this.mods.back.join(','), mt: this.mods.belt.join(',') });
    const inv = this.g.state.inventory;
    const want = this.sizeFor(this.equip, this.mods);
    if (inv.size < want) inv.grow(want - inv.size);
    c.refreshHud();
  }

  /** inventory size for a given set of worn items and modules */
  private sizeFor(equip: Record<EquipSlot, string | null>, mods: Record<Carrier, (string | null)[]>): number {
    let n = 12;
    for (const sl of SLOTS) if (equip[sl]) n += GEAR[equip[sl]!].slots ?? 0;
    for (const c of CARRIERS) for (const m of mods[c]) if (m) n += GEAR[m].slots ?? 0;
    return n;
  }

  /** Change the worn gear in one go: `take` = inventory slot one piece comes from, `give` = items going back to
   *  the inventory. Everything has to fit, otherwise nothing changes. */
  private change(equip: Record<EquipSlot, string | null>, mods: Record<Carrier, (string | null)[]>, take: number, give: string[], failMsg: string): boolean {
    const inv = this.g.state.inventory;
    const snapshot = inv.slots.map((x) => (x ? { ...x } : null));
    // the condition travels with the piece: inventory slot ↔ worn slot
    const takenId = take >= 0 ? inv.slots[take]?.id : undefined;
    const takenDur = take >= 0 ? inv.slots[take]?.dur : undefined;
    const freed = SLOTS.filter((sl) => this.equip[sl] && this.equip[sl] !== equip[sl]);
    if (take >= 0) {
      const s = inv.slots[take]!;
      s.count -= 1;
      if (s.count <= 0) inv.slots[take] = null;
    }
    const fail = () => {
      inv.slots = snapshot;
      events.emit('toast', { text: failMsg, kind: 'bad' });
      return false;
    };
    if (!this.fitInventory(this.sizeFor(equip, mods))) return fail();
    for (const id of give) {
      const k = take >= 0 && !inv.slots[take] ? take : inv.slots.indexOf(null);
      if (k < 0) return fail();
      const fi = freed.findIndex((sl) => this.equip[sl] === id);
      const dur = fi >= 0 ? this.dur[freed.splice(fi, 1)[0]] : undefined;
      inv.slots[k] = dur !== undefined && dur < 1 ? { id, count: 1, dur } : { id, count: 1 };
    }
    const nd: Partial<Record<EquipSlot, number>> = {};
    for (const sl of SLOTS) {
      const id = equip[sl];
      if (!id) continue;
      if (id === this.equip[sl]) {
        if (this.dur[sl] !== undefined) nd[sl] = this.dur[sl];
      } else if (id === takenId && takenDur !== undefined) nd[sl] = takenDur;
    }
    this.dur = nd;
    this.equip = equip;
    this.mods = mods;
    this.sel = -1;
    this.apply();
    this.g.sfx('ui_click');
    events.emit('inventoryChanged');
    return true;
  }

  private copyMods(): Record<Carrier, (string | null)[]> {
    return { back: [...this.mods.back], belt: [...this.mods.belt] };
  }

  /** hang a module from inventory slot `i` on a mount (a given one, or the first free; ammo pouches and quivers
   *  prefer the belt, pockets the pack) */
  attachMod(i: number, carrier?: Carrier, k?: number): boolean {
    const inv = this.g.state.inventory;
    const s = inv.slots[i];
    if (!s || GEAR[s.id]?.slot !== 'mod') return false;
    const mods = this.copyMods();
    let at: [Carrier, number] | null = carrier !== undefined && k !== undefined && k < mods[carrier].length ? [carrier, k] : null;
    const isQ = !!GEAR[s.id].quiver;
    const beltFull = (c: Carrier) => isQ && c === 'belt' && mods.belt.filter((m) => m && GEAR[m].quiver).length >= BELT_QUIVERS;
    if (at && beltFull(at[0]) && !(mods.belt[at[1]] && GEAR[mods.belt[at[1]]!].quiver)) {
      events.emit('toast', { text: L('Na opasek se vejdou nejvýš 2 toulce.', 'A belt holds at most 2 quivers.'), kind: 'bad' });
      return false;
    }
    if (!at) {
      const pref: Carrier[] = GEAR[s.id].ammo || isQ ? ['belt', 'back'] : ['back', 'belt'];
      for (const c of pref) {
        const f = mods[c].indexOf(null);
        if (f >= 0 && !beltFull(c)) {
          at = [c, f];
          break;
        }
      }
    }
    // a quiver with nowhere to hang goes straight on the back
    if (!at && isQ && !this.equip.back) return this.wearOnBack(i);
    if (!at) {
      events.emit('toast', { text: L('Nemáš volný úchyt – nasaď batoh nebo opasek (větší má víc úchytů), nebo nějaký modul sundej.', 'No free mount – wear a pack or a belt (bigger ones have more mounts) or take a module off.'), kind: 'bad' });
      return false;
    }
    const prev = mods[at[0]][at[1]];
    mods[at[0]][at[1]] = s.id;
    return this.change({ ...this.equip }, mods, i, prev ? [prev] : [], L('Věci by se nevešly – nejdřív něco vyndej.', 'Your things would not fit – take something out first.'));
  }

  /** put on an item from the inventory (by id); true = it is worn now */
  wear(id: string): boolean {
    const i = this.g.state.inventory.slots.findIndex((x) => x?.id === id);
    if (i < 0) return false;
    this.equipFromSlot(i);
    return this.worn().includes(id);
  }

  /** a quiver worn straight on the back (instead of a backpack) */
  wearOnBack(i: number): boolean {
    const s = this.g.state.inventory.slots[i];
    if (!s || !GEAR[s.id]?.quiver) return false;
    const mods = this.copyMods();
    const give = this.equip.back ? [this.equip.back, ...mods.back.filter((m): m is string => !!m)] : [];
    mods.back = [];
    return this.change({ ...this.equip, back: s.id }, mods, i, give, L('Věci by se nevešly – nejdřív něco vyndej.', 'Your things would not fit – take something out first.'));
  }

  /** take a module off a mount (back into the inventory) */
  detachMod(c: Carrier, k: number): boolean {
    const id = this.mods[c][k];
    if (!id) return false;
    const mods = this.copyMods();
    mods[c][k] = null;
    return this.change({ ...this.equip }, mods, -1, [id], L('Věci by se bez té kapsy nevešly – nejdřív něco vyndej.', 'Your things would not fit without that pocket – take something out first.'));
  }

  /** Resize the inventory to `size`, keeping items in place where possible and moving the ones from
   *  removed slots into free ones. Returns false (and changes nothing) if they would not fit. */
  private fitInventory(size: number): boolean {
    const inv = this.g.state.inventory;
    const items = inv.slots.filter((x) => x);
    if (items.length > size) return false;
    const next: typeof inv.slots = new Array(size).fill(null);
    const overflow: NonNullable<(typeof inv.slots)[number]>[] = [];
    inv.slots.forEach((x, i) => {
      if (!x) return;
      if (i < size) next[i] = x;
      else overflow.push(x);
    });
    for (const x of overflow) next[next.indexOf(null)] = x;
    inv.slots = next;
    return true;
  }

  private equipFromSlot(i: number): void {
    const inv = this.g.state.inventory;
    const s0 = inv.slots[i];
    if (!s0 || !GEAR[s0.id]) return;
    const id = s0.id;
    const d = GEAR[id];
    if (d.slot === 'mod') {
      this.attachMod(i);
      return;
    }
    const slot = d.slot;
    const prev = this.equip[slot];
    const equip = { ...this.equip, [slot]: id };
    const mods = this.copyMods();
    const give = prev ? [prev] : [];
    if (slot === 'back' || slot === 'belt') {
      // the modules move over to the new pack / belt; what does not fit goes into the inventory
      const cur = mods[slot].filter((m): m is string => !!m);
      const n = d.mounts ?? 0;
      mods[slot] = Array.from({ length: n }, (_, k) => cur[k] ?? null);
      give.push(...cur.slice(n));
    }
    this.change(equip, mods, i, give, L('Věci by se nevešly – nejdřív něco vyndej.', 'Your things would not fit – take something out first.'));
  }

  /** Take off a worn item (its modules come off too). Returns false if not possible. */
  private unequip(slot: EquipSlot): boolean {
    const id = this.equip[slot];
    if (!id) return false;
    const mods = this.copyMods();
    const give = [id];
    if (slot === 'back' || slot === 'belt') {
      give.push(...mods[slot].filter((m): m is string => !!m));
      mods[slot] = [];
    }
    return this.change({ ...this.equip, [slot]: null }, mods, -1, give, L('Věci by se bez toho nevešly – nejdřív něco vyndej.', 'Your things would not fit without it – take something out first.'));
  }

  /** Move / merge / swap two inventory slots. */
  private moveSlot(a: number, b: number, n = Infinity): void {
    const inv = this.g.state.inventory;
    if (a === b) return;
    const A = inv.slots[a];
    const B = inv.slots[b];
    if (!A) return;
    if (n < A.count) {
      // only part of the stack: onto an empty slot or the same kind of thing
      if (!this.splitInto(inv, a, inv, b, n, false)) return;
    } else if (B && B.id === A.id) {
      const k = Math.min(ITEMS[A.id].maxStack - B.count, A.count);
      B.count += k;
      A.count -= k;
      if (A.count <= 0) inv.slots[a] = null;
    } else {
      inv.slots[a] = B;
      inv.slots[b] = A;
    }
    this.sel = -1;
    this.g.sfx('ui_click');
    events.emit('inventoryChanged');
  }

  private canDrop(id: string): boolean {
    return id !== 'hammer' || this.g.state.phase !== 'collect';
  }

  /** move `n` pieces of stack `i` onto slot `j` (empty or the same kind) – returns false when nothing moved.
   *  `room` = also respect what she can carry (ammo / arrows going into the backpack) */
  private splitInto(fa: Inventory, i: number, ta: Inventory, j: number, n: number, room: boolean): boolean {
    const A = fa.slots[i];
    if (!A) return false;
    const B = ta.slots[j];
    if (B && B.id !== A.id) {
      events.emit('toast', { text: L('Část balíku jde jen na volné políčko nebo ke stejné věci.', 'Part of a stack only goes onto a free slot or onto the same thing.'), kind: 'bad' });
      return false;
    }
    let k = Math.min(n, A.count, ITEMS[A.id].maxStack - (B?.count ?? 0));
    if (room) k = Math.min(k, this.g.state.inventory.room(A.id));
    if (k <= 0) {
      events.emit('toast', { text: room && this.g.state.inventory.room(A.id) <= 0 ? this.ammoFullMsg(A.id) : L('Už se tam nic nevejde.', 'No more room there.'), kind: 'bad' });
      return false;
    }
    if (B) B.count += k;
    else ta.slots[j] = { id: A.id, count: k };
    A.count -= k;
    if (A.count <= 0) fa.slots[i] = null;
    return true;
  }

  /** how many of this fit on one slot (in the backpack ammo / arrows are also limited by what she can carry) */
  stackMax(id: string, backpack: boolean): number {
    const max = ITEMS[id]?.maxStack ?? 1;
    const cap = backpack ? this.ammoCap(id) : Infinity;
    return Number.isFinite(cap) ? Math.max(1, Math.min(max, cap)) : max;
  }

  /** count "n/max" and a thin fill bar in a slot: how many fit on one slot (round 18) */
  stackBadge(sl: HTMLElement, id: string, count: number, backpack: boolean, dur?: number): void {
    this.durBar(sl, id, dur);
    const max = this.stackMax(id, backpack);
    if (max <= 1 && count <= 1) return;
    const n = h('div', 'n mx', undefined, sl);
    n.innerHTML = `${count}<i>/${max}</i>`;
  }

  /** condition bar of a piece of clothing / armour (round 19 #5): green → yellow → red */
  durBar(sl: HTMLElement, id: string, dur?: number): void {
    if (!durable(id)) return;
    const v = Math.max(0, Math.min(1, dur ?? 1));
    const bar = h('div', 'stk', undefined, sl);
    const b = h('b', '', undefined, bar);
    b.style.width = `${Math.max(3, v * 100)}%`;
    b.style.background = `hsl(${Math.round(v * 110)}, 70%, 50%)`;
  }

  /** "Condition 73 % · bonuses ×0.87" for clothes and armour */
  durTip(id: string, dur?: number): string {
    if (!durable(id)) return '';
    const v = Math.max(0, Math.min(1, dur ?? 1));
    return `${L('Stav', 'Condition')} ${Math.round(v * 100)} % · ${L('bonusy', 'bonuses')} ×${durMul(v).toFixed(2).replace('.', L(',', '.'))}`;
  }

  /** "per slot: max N" (+ the carry limit for ammo) for tooltips and descriptions */
  stackTip(id: string): string {
    const max = ITEMS[id]?.maxStack ?? 1;
    const cap = this.ammoCap(id);
    return `${L('Na políčko: max', 'Per slot: max')} ${max} ${L('ks', 'pcs')}${Number.isFinite(cap) ? ` · ${L('uneseš celkem', 'you can carry')} ${cap}` : ''}`;
  }

  // ------------------------------------------------------------------ drag & drop
  private drag: { from: DragFrom; id: string; x0: number; y0: number; ghost: HTMLElement | null } | null = null;
  private swallowClick = false;

  private startDrag(e: PointerEvent, from: DragFrom, id: string): void {
    if (e.button !== 0) return;
    this.drag = { from, id, x0: e.clientX, y0: e.clientY, ghost: null };
    const move = (ev: PointerEvent) => {
      const d = this.drag;
      if (!d) return;
      if (!d.ghost && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 6) {
        d.ghost = document.createElement('div');
        d.ghost.className = 'slot drag-ghost';
        iconEl(d.id, d.ghost);
        document.body.appendChild(d.ghost);
        document.body.classList.add('dragging');
      }
      if (d.ghost) {
        d.ghost.style.left = `${ev.clientX - 32}px`;
        d.ghost.style.top = `${ev.clientY - 32}px`;
        document.querySelectorAll('.drop-ok').forEach((x) => x.classList.remove('drop-ok'));
        this.dropTarget(ev.clientX, ev.clientY)?.el.classList.add('drop-ok');
      }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const d = this.drag;
      this.drag = null;
      if (!d || !d.ghost) return; // a plain click – handled by onclick
      d.ghost.remove();
      document.body.classList.remove('dragging');
      this.swallowClick = true;
      setTimeout(() => (this.swallowClick = false), 0);
      this.finishDrag(d.from, d.id, ev.clientX, ev.clientY);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  private dropTarget(x: number, y: number): { el: HTMLElement; inv?: number; eq?: EquipSlot; mnt?: [Carrier, number]; out?: boolean; bin?: boolean; figure?: boolean } | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (el?.closest('[data-bin]')) return { el: el.closest<HTMLElement>('[data-bin]')!, bin: true };
    if (el?.classList.contains('doll3d')) return { el, figure: true };
    const t = el?.closest<HTMLElement>('[data-inv],[data-eq],[data-mnt]');
    if (t) {
      const m = t.dataset.mnt?.split(':');
      return { el: t, inv: t.dataset.inv !== undefined ? +t.dataset.inv : undefined, eq: t.dataset.eq as EquipSlot | undefined, mnt: m ? [m[0] as Carrier, +m[1]] : undefined };
    }
    if (!el?.closest('.window')) return { el: document.body, out: true };
    return null;
  }

  private finishDrag(from: DragFrom, id: string, x: number, y: number): void {
    const tg = this.dropTarget(x, y);
    document.querySelectorAll('.drop-ok').forEach((e) => e.classList.remove('drop-ok'));
    if (!tg) return;
    const inv = this.g.state.inventory;
    const nope = () => events.emit('toast', { text: L('Tohle sem nepatří.', 'That does not go there.'), kind: 'bad' });
    if (tg.bin) {
      if ('inv' in from) this.binSlot(from.inv);
      else if ('mnt' in from) {
        const [c, k] = from.mnt;
        this.binWorn(id, () => this.detachMod(c, k));
      } else {
        const eq = from.eq;
        this.binWorn(id, () => this.unequip(eq));
      }
      return;
    }
    if (tg.figure) {
      // dropped onto the 3D figure: put it on (a module goes on the first free mount)
      if ('inv' in from && GEAR[id]) this.equipFromSlot(from.inv);
      else if ('inv' in from) nope();
      return;
    }
    if ('inv' in from) {
      const A = inv.slots[from.inv];
      // inside the backpack the whole stack moves (round 19 #9); out of the window: ask how many
      const ask = !!A && A.count > 1 && !!tg.out;
      if (tg.inv !== undefined) this.moveSlot(from.inv, tg.inv);
      else if (tg.mnt) {
        if (GEAR[id]?.slot === 'mod') this.attachMod(from.inv, tg.mnt[0], tg.mnt[1]);
        else nope();
      } else if (tg.eq) {
        if (GEAR[id]?.quiver && tg.eq === 'back' && (!this.equip.back || GEAR[this.equip.back].quiver || !this.mods.back.includes(null))) this.wearOnBack(from.inv);
        else if (GEAR[id]?.slot === tg.eq || (GEAR[id]?.slot === 'mod' && (tg.eq === 'back' || tg.eq === 'belt'))) {
          if (GEAR[id].slot === 'mod') this.attachMod(from.inv, tg.eq as Carrier);
          else this.equipFromSlot(from.inv);
        } else nope();
      } else if (tg.out) {
        if (this.canDrop(id) && ask) askQty(t(ITEMS[id].name), A!.count, (n) => this.drop(from.inv, n));
        else if (this.canDrop(id)) this.drop(from.inv, inv.slots[from.inv]?.count ?? 1);
        else events.emit('toast', { text: L('Kladivo budeš ještě potřebovat.', 'You will still need the hammer.'), kind: 'bad' });
      }
    } else if ('mnt' in from) {
      const [c, k] = from.mnt;
      if (tg.mnt && (tg.mnt[0] !== c || tg.mnt[1] !== k)) {
        // move a module to another mount (swap with whatever hangs there)
        const mods = this.copyMods();
        const other = mods[tg.mnt[0]][tg.mnt[1]] ?? null;
        mods[tg.mnt[0]][tg.mnt[1]] = id;
        mods[c][k] = other;
        this.change({ ...this.equip }, mods, -1, [], '');
      } else if (tg.inv !== undefined) this.detachMod(c, k);
      else if (tg.out && this.detachMod(c, k) && inv.remove(id, 1)) {
        this.dropItem(id, 1);
        events.emit('inventoryChanged');
      }
    } else {
      if (tg.inv !== undefined) this.unequip(from.eq);
      else if (tg.out && this.unequip(from.eq) && inv.remove(id, 1)) {
        this.dropItem(id, 1);
        events.emit('inventoryChanged');
      }
    }
  }

  // ------------------------------------------------------------------ inventory window
  private renderInventory(el: HTMLDivElement): void {
    const inv = this.g.state.inventory;
    el.innerHTML = '';
    el.classList.add('invwin');
    const h2 = h('h2', '', undefined, el);
    h('span', '', t('hud.inventory'), h2);
    const kg = this.weight();
    const load = this.load();
    const slow = Math.round((1 - this.speedMul()) * 100);
    const f = (n: number) => n.toFixed(1).replace('.', L(',', '.'));
    const wt = h('small', 'weight', `⚖ ${L('výbava', 'gear')} ${f(kg)} kg + ${L('náklad', 'load')} ${f(load)} kg${slow ? ` · ${L('rychlost', 'speed')} −${slow} %` : ''} · [I] ${t('hud.close')}`, h2);
    wt.title = L('Každá věc něco váží – oblečená výbava i všechno v batohu. Zpomaluje chůzi i běh (1,5 % za kg, nejvýš 35 %). Zbraně se nepočítají.', 'Everything weighs something – worn gear and all you carry. It slows walking and running (1.5% per kg, at most 35%). Weapons do not count.');
    const wrap = h('div', 'inv-wrap', undefined, el);
    // ---- paper doll: silhouette with equipment slots beside the body parts
    const dollCol = h('div', 'doll-col', undefined, wrap);
    const doll = h('div', 'doll', undefined, dollCol);
    // 3D figure wearing her gear (drag = turn the camera); the drawn silhouette only without WebGL
    if (!dollView.mount(doll, { ...this.equip, mb: this.mods.back.join(','), mt: this.mods.belt.join(',') })) doll.innerHTML = DOLL_SVG;
    else h('div', 'doll-hint', L('⟲ táhni = otočit', '⟲ drag = turn'), doll);
    // the bin: drop an item here to destroy it for good (right column, under the backpack grid – round 19 #3)
    const bin = h('div', 'slot interactive bin', '🗑️');
    bin.dataset.bin = '1';
    bin.title = L('Koš – přetáhni sem věc a bude navždy pryč (ovladač: vyber věc A, pak A na koš)', 'Bin – drag an item here to destroy it for good (gamepad: pick an item with A, then A on the bin)');
    bin.onclick = () => {
      if (this.swallowClick) return;
      if (this.sel >= 0) this.binSlot(this.sel);
      else events.emit('toast', { text: L('Do koše věc přetáhni (ovladač: vyber ji A, pak A na koš).', 'Drag an item into the bin (gamepad: pick it with A, then A on the bin).'), kind: 'info' });
    };
    for (const s of SLOTS) {
      const id = this.equip[s];
      const pos = DOLL_POS[s];
      const box = h('div', 'doll-slot', undefined, doll);
      box.style.left = `${pos.x}px`;
      box.style.top = `${pos.y}px`;
      const slot = h('div', `slot interactive${id ? '' : ' empty'}`, undefined, box);
      slot.dataset.eq = s;
      if (id) {
        iconEl(id, slot);
        this.durBar(slot, id, this.dur[s]);
      } else h('div', 'ph', SLOT_GLYPH[s], slot);
      h('div', 'lbl', L(...SLOT_NAME[s]), box);
      slot.title = id ? `${t(ITEMS[id].name)} – ${L('klik = sundat, nebo přetáhni', 'click = take off, or drag')}${durable(id) ? `\n${this.durTip(id, this.dur[s])}` : ''}` : L(...SLOT_NAME[s]);
      if (id) slot.addEventListener('pointerdown', (e) => this.startDrag(e, { eq: s }, id));
      // a click only takes the piece off – equipping is the button or drag & drop
      slot.onclick = () => {
        if (this.swallowClick) return;
        if (id) this.unequip(s);
      };
      slot.addEventListener('mouseenter', () => {
        if (!id) return;
        desc.innerHTML = '';
        h('b', '', t(ITEMS[id].name), desc);
        desc.append(' — ' + t(ITEMS[id].desc));
        if (durable(id)) h('div', 'small stk-tip', this.durTip(id, this.dur[s]), desc).style.cssText = 'font-size:11px;color:var(--ink-dim);margin-top:2px';
      });
    }
    // ---- mounts of the worn pack and belt: modules (pockets, pouches, quiver)
    const mounts = h('div', 'mounts', undefined, dollCol);
    let anyMount = false;
    for (const c of CARRIERS) {
      const carrier = this.equip[c];
      if (!carrier || !this.mods[c].length) continue;
      anyMount = true;
      const row = h('div', 'mrow', undefined, mounts);
      h('span', 'mlbl', `${t(ITEMS[carrier].name)}`, row);
      this.mods[c].forEach((m, k) => {
        const ms = h('div', `slot interactive mslot${m ? '' : ' empty'}`, undefined, row);
        ms.dataset.mnt = `${c}:${k}`;
        if (m) {
          iconEl(m, ms);
          ms.title = `${t(ITEMS[m].name)} – ${L('klik = sundat, nebo přetáhni', 'click = take off, or drag')}`;
          ms.addEventListener('pointerdown', (e) => this.startDrag(e, { mnt: [c, k] }, m));
          ms.addEventListener('mouseenter', () => {
            desc.innerHTML = '';
            h('b', '', t(ITEMS[m].name), desc);
            desc.append(' — ' + t(ITEMS[m].desc));
          });
        } else {
          h('div', 'ph', '＋', ms);
          ms.title = L('Volný úchyt – sem pověs modul (kapsu, sumku, toulec)', 'Free mount – hang a module here (pocket, pouch, quiver)');
        }
        ms.onclick = () => {
          if (this.swallowClick) return;
          if (m) this.detachMod(c, k);
        };
      });
    }
    if (!anyMount) h('div', 'mhint', L('Batoh a opasek mají úchyty na moduly – kapsy, sumky na náboje, toulec.', 'Packs and belts have mounts for modules – pockets, ammo pouches, a quiver.'), mounts);
    // ---- grid
    const right = h('div', 'inv-right', undefined, wrap);
    const grid = h('div', 'inv-grid', undefined, right);
    const binRow = h('div', 'bin-row', undefined, right);
    binRow.append(bin);
    h('span', 'small', L('Koš – přetáhni sem věc a bude navždy pryč.', 'Bin – drag a thing here to destroy it for good.'), binRow);
    const desc = h('div', 'inv-desc', '', right);
    const acts = h('div', 'acts', undefined, right);
    acts.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
    inv.slots.forEach((s, i) => {
      const slot = h('div', `slot interactive ${i === this.sel ? 'sel' : ''}`, undefined, grid);
      slot.dataset.inv = String(i);
      slot.onclick = (e) => {
        if (this.swallowClick) return;
        // gamepad / keyboard "click" (detail 0) with an item picked up: put it here
        if (e.detail === 0 && this.sel >= 0 && this.sel !== i) return this.moveSlot(this.sel, i, this.selQty);
        this.sel = this.sel === i || !s ? -1 : i;
        this.selQty = Infinity;
        this.g.hud.refresh();
      };
      if (!s) return;
      const d = ITEMS[s.id];
      iconEl(s.id, slot);
      this.stackBadge(slot, s.id, s.count, true, s.dur);
      slot.title = `${t(d.name)}\n${this.durTip(s.id, s.dur) || this.stackTip(s.id)}`;
      slot.addEventListener('pointerdown', (e) => this.startDrag(e, { inv: i }, s.id));
      slot.addEventListener('mouseenter', () => {
        desc.innerHTML = '';
        h('b', '', t(d.name), desc);
        desc.append(' — ' + t(d.desc));
        h('div', 'small stk-tip', this.durTip(s.id, s.dur) || this.stackTip(s.id), desc).style.cssText = 'font-size:11px;color:var(--ink-dim);margin-top:2px';
      });
    });
    const s = this.sel >= 0 ? inv.slots[this.sel] : null;
    if (s) {
      const d = ITEMS[s.id];
      desc.innerHTML = '';
      h('b', '', t(d.name), desc);
      desc.append(' — ' + t(d.desc));
      h('div', 'small stk-tip', this.durTip(s.id, s.dur) || this.stackTip(s.id), desc).style.cssText = 'font-size:11px;color:var(--ink-dim);margin-top:2px';
      // pick-and-put (gamepad A, then A on another slot): the whole stack or one piece
      if (s.count > 1)
        for (const [q, txt] of [[1, L('Přesunout 1', 'Move 1')], [Infinity, L('Přesunout vše', 'Move all')]] as const) {
          const b = h('button', this.selQty === q ? 'fsel' : '', `${txt}${this.selQty === q ? ' ✓' : ''}`, acts);
          b.title = L('Pak vyber políčko (ovladač A), kam věc přesunout.', 'Then pick the slot (gamepad A) to move it to.');
          b.onclick = () => {
            this.selQty = q;
            this.g.hud.refresh();
          };
        }
      if (GEAR[s.id]) h('button', 'primary', GEAR[s.id].slot === 'mod' ? L('Pověsit na batoh / opasek', 'Hang on pack / belt') : L('Obléct / nasadit', 'Equip'), acts).onclick = () => this.equipFromSlot(this.sel);
      if (GEAR[s.id]) h('span', 'small', `${GEAR[s.id].weight.toFixed(2).replace(/0$/, '').replace('.', L(',', '.'))} kg`, acts).style.cssText = 'align-self:center;color:var(--ink-dim)';
      if (HEALS[s.id])
        h('button', 'primary', FOOD[s.id] ? L('Sníst', 'Eat') : L('Použít', 'Use'), acts).onclick = () => {
          this.g.combat.heal(s.id);
          events.emit('inventoryChanged');
        };
      else if (FOOD[s.id])
        h('button', 'primary', `${L('Sníst', 'Eat')} (+${FOOD[s.id]} ${this.g.vitals.noHunger ? '❤' : L('sytosti', 'satiety')})`, acts).onclick = () => {
          this.g.vitals.eat(s.id);
          events.emit('inventoryChanged');
        };
      if (FISH_PARTS[s.id]) {
        const parts = Object.entries(FISH_PARTS[s.id]).map(([k, n]) => `${n}× ${t(ITEMS[k].name)}`).join(', ');
        const bf = h('button', 'primary', `🔪 ${L('Vykuchat', 'Gut it')}`, acts);
        bf.title = parts;
        bf.onclick = () => this.gutFish(this.sel, 1);
        if (s.count > 1) h('button', '', `🔪 ${L('Vykuchat vše', 'Gut all')} (${s.count}×)`, acts).onclick = () => this.gutFish(this.sel, s.count);
      }
      const salv = this.salvageOf(s.id);
      if (salv) {
        const bs = h('button', '', `🔧 ${L('Rozebrat', 'Take apart')} → ${Object.entries(salv).map(([k, n]) => `${n}× ${t(ITEMS[k].name)}`).join(', ')}`, acts);
        bs.onclick = () => this.salvage(this.sel);
      }
      if (s.id === 'trap') h('button', 'primary', `⊓ ${L('Položit past', 'Set the trap')}`, acts).onclick = () => this.g.traps.place(this.sel);
      if (this.canDrop(s.id)) {
        h('button', '', L('Zahodit 1', 'Drop 1'), acts).onclick = () => this.drop(this.sel, 1);
        if (s.count > 1) h('button', '', L('Zahodit vše', 'Drop all'), acts).onclick = () => this.drop(this.sel, s.count);
      }
      h('div', 'small hint', L('Obléká se tlačítkem nebo přetažením na slot u postavy. Ovladač: vyber jiné políčko (A) = přesunout sem, koš 🗑️ (A) = zničit.', 'Equip with the button or by dragging onto a slot by the figure. Gamepad: pick another slot (A) = move here, the bin 🗑️ (A) = destroy.'), acts);
    } else
      h(
        'div',
        'small hint',
        L(
          'Přetáhni myší: na slot u postavy = obléct, mezi políčky = přesunout, mimo okno = zahodit, do koše 🗑️ = zničit. Kliknutím vybereš předmět pro další akce.',
          'Drag with the mouse: onto a slot by the figure = equip, between slots = move, outside the window = drop, into the bin 🗑️ = destroy. Click an item for more actions.',
        ),
        acts,
      );
  }

  /** the bin in the inventory window: whatever is dropped on it is destroyed for good (no questions – dragging
   *  it there is the deliberate act; gamepad: pick the item with A, then A on the bin) */
  private binSlot(i: number): void {
    const inv = this.g.state.inventory;
    const it = inv.slots[i];
    if (!it) return;
    if (!this.canDrop(it.id)) {
      events.emit('toast', { text: L('Kladivo budeš ještě potřebovat.', 'You will still need the hammer.'), kind: 'bad' });
      return;
    }
    inv.slots[i] = null;
    this.sel = -1;
    this.g.sfx('ui_close');
    events.emit('toast', { text: `🗑️ ${t(ITEMS[it.id].name)} ×${it.count} – ${L('zničeno', 'destroyed')}`, kind: 'info' });
    events.emit('inventoryChanged');
  }

  /** a worn piece (or a module) straight into the bin: take it off, then destroy it */
  private binWorn(id: string, off: () => boolean): void {
    const inv = this.g.state.inventory;
    if (!off()) return;
    const i = inv.slots.findIndex((x) => x?.id === id);
    if (i >= 0) {
      const s = inv.slots[i]!;
      if (s.count > 1) {
        s.count--;
        this.sel = -1;
        this.g.sfx('ui_close');
        events.emit('toast', { text: `🗑️ ${t(ITEMS[id].name)} – ${L('zničeno', 'destroyed')}`, kind: 'info' });
        events.emit('inventoryChanged');
      } else this.binSlot(i);
    }
  }

  // ------------------------------------------------------------------ gutting fish, taking gear apart
  /** gut `n` fish from inventory slot `i` with a blade: fillets + scales / skin / bones (like game) */
  private gutFish(i: number, n: number): void {
    const g = this.g;
    const inv = g.state.inventory;
    const s = inv.slots[i];
    if (!s || !FISH_PARTS[s.id]) return;
    if (!BLADES.some((b) => g.combat.owned.includes(b))) {
      events.emit('toast', { text: L('Rybu vykucháš jen nožem – leží na jídelním stole v domě.', 'Fish can only be gutted with the knife – it is on the dining table in the house.'), kind: 'bad' });
      g.sfx('error');
      return;
    }
    const id = s.id;
    const k = Math.min(n, s.count);
    s.count -= k;
    if (s.count <= 0) {
      inv.slots[i] = null;
      this.sel = -1;
    }
    // the gutted fish lies at her feet with its parts: drag what you want into the backpack
    const loot = new Inventory(8);
    const bonus = this.lootBonus();
    for (const [part, m] of Object.entries(FISH_PARTS[id])) loot.add(part, m * k + bonus);
    g.sfx('hit_cut', { volume: 0.6 });
    events.emit('inventoryChanged');
    const p = g.player;
    this.addPile(id, k, p.pos.x + Math.sin(p.yaw) * 0.8, p.pos.z + Math.cos(p.yaw) * 0.8, loot);
    this.openPile(this.piles[this.piles.length - 1]);
  }

  // ------------------------------------------------------------------ gutted fish lying on the ground
  piles: { id: string; n: number; x: number; z: number; loot: Inventory; obj: THREE.Object3D; it: Interactable }[] = [];
  private addPile(id: string, n: number, x: number, z: number, loot: Inventory): void {
    const obj = itemModel(id);
    obj.rotation.y = this.rand() * Math.PI * 2;
    this.g.garden.placeOn(obj, x, z);
    this.g.scene.add(obj);
    const pile = { id, n, x, z, loot, obj, it: null as unknown as Interactable };
    pile.it = {
      x,
      z,
      radius: 1.2,
      label: () => `🔪 ${L('Vykuchaná ryba', 'Gutted fish')}: ${t(ITEMS[id].name)}${n > 1 ? ` ×${n}` : ''} – ${L('vzít suroviny', 'take the parts')}`,
      enabled: () => true,
      act: () => this.openPile(pile),
    };
    this.g.interactables.push(pile.it);
    this.piles.push(pile);
  }
  private openPile(pile: Gear['piles'][number]): void {
    this.openStore(pile.loot, {
      title: `🔪 ${L('Vykuchaná ryba', 'Gutted fish')}: ${t(ITEMS[pile.id].name)}${pile.n > 1 ? ` ×${pile.n}` : ''}`,
      name: t(ITEMS[pile.id].name),
      takeOnly: true,
      acts: (acts, move) => {
        h('button', 'primary', L('Vzít vše', 'Take all'), acts).onclick = () => pile.loot.slots.forEach((x, i) => x && move(pile.loot, this.g.state.inventory, i));
      },
      onEmpty: () => this.removePile(pile),
    });
  }
  private removePile(pile: Gear['piles'][number]): void {
    pile.obj.removeFromParent();
    this.g.interactables = this.g.interactables.filter((i) => i !== pile.it);
    this.piles = this.piles.filter((x) => x !== pile);
  }

  /** after a night: what she left on the ground is gone (dropped things, gutted fish) */
  clearGround(): void {
    for (const d of this.drops) {
      d.count = 0;
      d.obj.removeFromParent();
    }
    this.drops = [];
    for (const p of [...this.piles]) this.removePile(p);
    this.g.wildlife.clearCarcasses();
    this.g.combat.gore.clearPuddles();
  }

  /** materials back from taking a piece of gear (or a tool) apart: half of its recipe, rounded up */
  salvageOf(id: string): Record<string, number> | null {
    if (!GEAR[id] && id !== 'rod' && id !== 'smoker') return null;
    const r = RECIPES.find((x) => x.gives === id && x.station === 'bench');
    if (!r) return null;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(r.need)) out[NEED_ANY[k]?.ids[0] ?? k] = Math.ceil(n / 2);
    return out;
  }

  private salvage(i: number): void {
    const inv = this.g.state.inventory;
    const s = inv.slots[i];
    const out = s && this.salvageOf(s.id);
    if (!s || !out) return;
    const id = s.id;
    s.count -= 1;
    if (s.count <= 0) {
      inv.slots[i] = null;
      this.sel = -1;
    }
    for (const [k, n] of Object.entries(out)) this.giveOrDrop(k, n);
    // a one-off recipe can be made again
    for (const r of RECIPES) if (r.gives === id) delete this.crafted[r.id];
    this.g.sfx('wood_split', { volume: 0.6 });
    events.emit('toast', { text: `🔧 ${t(ITEMS[id].name)} → ${Object.entries(out).map(([k, n]) => `${n}× ${t(ITEMS[k].name)}`).join(', ')}`, kind: 'good' });
    events.emit('inventoryChanged');
    this.g.save();
  }

  private drop(i: number, n: number): void {
    const inv = this.g.state.inventory;
    const s = inv.slots[i];
    if (!s) return;
    const id = s.id;
    const dur = s.dur;
    const k = Math.min(n, s.count);
    s.count -= k;
    if (s.count <= 0) {
      inv.slots[i] = null;
      this.sel = -1;
    }
    events.emit('inventoryChanged');
    this.dropItem(id, k, false, dur);
    this.g.sfx('ui_close');
  }

  /** Add to the inventory; whatever does not fit is dropped on the ground next to the player.
   *  Returns how many ended up on the ground. */
  giveOrDrop(id: string, count: number): number {
    const left = count - this.g.state.inventory.add(id, count);
    if (left > 0) this.dropItem(id, left, true);
    return left;
  }

  /** Put items on the ground in front of the player as a pickup (`scatter` = random spot around her). */
  dropItem(id: string, count: number, scatter = false, dur?: number): void {
    const p = this.g.player;
    const a = scatter ? p.yaw + (this.rand() - 0.5) * 2.4 : p.yaw;
    const r = scatter ? 0.8 + this.rand() * 0.6 : 0.9;
    this.dropAt(id, count, p.pos.x + Math.sin(a) * r, p.pos.z + Math.cos(a) * r, undefined, dur);
  }

  /** A pickup lying at a given spot (on the ground, or on a surface at height `y`). */
  dropAt(id: string, count: number, x: number, z: number, y?: number, dur?: number): void {
    const obj = itemModel(id);
    obj.rotation.y = this.rand() * Math.PI * 2;
    // on the ground / building floor under it (or the given surface), never sunk into it
    this.g.garden.placeOn(obj, x, z, y);
    this.g.scene.add(obj);
    const d: Drop = { obj, id, count, x, z, dur: dur !== undefined && dur < 1 ? dur : undefined };
    this.drops.push(d);
    this.g.interactables.push({
      x,
      z,
      radius: 1.2,
      label: () => `${L('Sebrat', 'Take')}: ${t(ITEMS[id].name)} ×${d.count}`,
      enabled: () => d.count > 0,
      act: () => {
        const inv = this.g.state.inventory;
        let added = 0;
        // a worn piece of clothing keeps its condition
        if (d.dur !== undefined) {
          const j = inv.slots.indexOf(null);
          if (j >= 0) {
            inv.slots[j] = { id, count: 1, dur: d.dur };
            added = 1;
          }
        } else added = inv.add(id, d.count);
        d.count -= added;
        if (d.count <= 0) this.g.scene.remove(obj);
        if (added) {
          this.g.sfx('pickup');
          events.emit('inventoryChanged');
        }
      },
    });
  }

  // ------------------------------------------------------------------ dresser storage
  openStorage(which: 'dresser' | 'shelf' | 'fridge' = 'dresser', extra?: (acts: HTMLDivElement) => void): void {
    const inv = this.g.state.inventory;
    const st = which === 'shelf' ? this.shelf : which === 'fridge' ? this.fridge : this.storage;
    const isFood = (id: string) => !!FOOD[id] || !!HEALS[id] || ['meat', 'fish', 'eel', 'catfish', 'amur', 'pike', 'tench', 'venison', 'haremeat', 'pheasantmeat', 'boarmeat', 'duckmeat'].includes(id);
    this.openStore(st, {
      title: which === 'shelf' ? L('Regál v dílně', 'Workshop shelf') : which === 'fridge' ? L('Lednice v kuchyni', 'Kitchen fridge') : L('Komoda v ložnici', 'Bedroom dresser'),
      name: which === 'shelf' ? L('Regál', 'Shelf') : which === 'fridge' ? L('Lednice', 'Fridge') : L('Komoda', 'Dresser'),
      sfx: which === 'shelf' ? 'pickup' : which === 'fridge' ? 'door' : 'drawer',
      acts: (acts, move) => {
        if (which === 'fridge')
          h('button', '', L('Uložit všechno jídlo', 'Store all food'), acts).onclick = () => {
            inv.slots.forEach((s, i) => s && isFood(s.id) && move(inv, st, i));
          };
        else
          h('button', '', L('Uložit všechny materiály', 'Store all materials'), acts).onclick = () => {
            inv.slots.forEach((s, i) => s && ITEMS[s.id].category === 'material' && this.canDrop(s.id) && move(inv, st, i));
          };
        extra?.(acts);
      },
    });
  }

  /** A two-sided window: the backpack and another container (storage furniture, the loot of a kill or a gutted
   *  fish). Click moves a stack across, drag & drop or the rearrange mode put it on any slot. `onEmpty` = the
   *  container was emptied (a carcass then disappears). */
  openStore(
    st: Inventory,
    o: { title: string; name: string; sfx?: string; acts?: (acts: HTMLDivElement, move: (from: Inventory, to: Inventory, i: number) => void) => void; onEmpty?: () => void; takeOnly?: boolean },
  ): void {
    const inv = this.g.state.inventory;
    /** move a whole stack (as much as fits) from one inventory to the other */
    const noPut = () => events.emit('toast', { text: L('Sem se věci nevracejí.', 'Things do not go back in here.'), kind: 'bad' });
    const move = (from: Inventory, to: Inventory, i: number, n = Infinity) => {
      const s = from.slots[i];
      if (!s) return;
      if (o.takeOnly && to === st) return noPut();
      if (from === inv && !this.canDrop(s.id)) {
        events.emit('toast', { text: L('Kladivo budeš ještě potřebovat.', 'You will still need the hammer.'), kind: 'bad' });
        return;
      }
      let k = 0;
      if (s.dur !== undefined) {
        // a worn piece moves as it is (keeps its condition)
        const j = to.slots.indexOf(null);
        if (j >= 0) {
          to.slots[j] = { ...s };
          k = s.count;
        }
      } else k = to.add(s.id, Math.min(n, s.count));
      if (k <= 0) events.emit('toast', { text: L('Už se tam nic nevejde.', 'No more room there.'), kind: 'bad' });
      s.count -= k;
      if (s.count <= 0) from.slots[i] = null;
      this.g.sfx('ui_click');
      events.emit('inventoryChanged');
      this.g.hud.refresh();
    };
    /** move / merge / swap one slot onto another – inside one side or across (drag & drop, rearrange mode) */
    const place = (fa: Inventory, i: number, ta: Inventory, j: number, n = Infinity) => {
      const A = fa.slots[i];
      if (!A || (fa === ta && i === j)) return;
      if (o.takeOnly && ta === st && fa !== st) return noPut();
      if (fa === inv && ta !== inv && !this.canDrop(A.id)) {
        events.emit('toast', { text: L('Kladivo budeš ještě potřebovat.', 'You will still need the hammer.'), kind: 'bad' });
        return;
      }
      if (n < A.count) {
        // part of the stack (chosen in the "how many?" dialog)
        if (this.splitInto(fa, i, ta, j, n, ta === inv && fa !== inv)) {
          this.g.sfx('ui_click');
          events.emit('inventoryChanged');
        }
        this.g.hud.refresh();
        return;
      }
      const B = ta.slots[j];
      const capped = (id: string) => fa !== ta && Number.isFinite(inv.cap?.(id) ?? Infinity);
      if (B && B.id === A.id) {
        const k = Math.min(ITEMS[A.id].maxStack - B.count, A.count, ta === inv && fa !== inv ? inv.room(A.id) : Infinity);
        B.count += k;
        A.count -= k;
        if (A.count <= 0) fa.slots[i] = null;
      } else if (!B) {
        if (ta === inv && capped(A.id)) {
          // ammo into the backpack: only as much as she can carry
          const k = inv.room(A.id) > 0 ? Math.min(A.count, inv.room(A.id), ITEMS[A.id].maxStack) : 0;
          if (k <= 0) return void events.emit('toast', { text: this.ammoFullMsg(A.id), kind: 'bad' });
          ta.slots[j] = { id: A.id, count: k };
          A.count -= k;
          if (A.count <= 0) fa.slots[i] = null;
        } else {
          ta.slots[j] = A;
          fa.slots[i] = null;
        }
      } else {
        if (capped(A.id) || capped(B.id)) return void events.emit('toast', { text: L('Náboje a šípy takhle prohodit nejdou – přesuň je na volné místo.', 'Ammo and arrows cannot be swapped like this – move them to a free slot.'), kind: 'bad' });
        if (fa !== ta && ((fa === inv && !this.canDrop(A.id)) || (ta === inv && !this.canDrop(B.id)))) return;
        fa.slots[i] = B;
        ta.slots[j] = A;
      }
      this.g.sfx('ui_click');
      events.emit('inventoryChanged');
      this.g.hud.refresh();
    };
    const sides = { inv, st } as const;
    let picked: { side: 'inv' | 'st'; i: number } | null = null;
    let emptied = false;
    const render = (el: HTMLDivElement) => {
      el.classList.add('stwin');
      if (o.onEmpty && !emptied && st.slots.every((x) => !x)) {
        emptied = true;
        // after the current refresh: close the window and let the owner clean up (carcass gone)
        setTimeout(() => {
          this.g.hud.closeWindow();
          o.onEmpty?.();
        }, 0);
      }
      h('h2', '', o.title, el);
      h('div', 'small', L('Klik na věc = Přesunout 1 / Přesunout vše na druhou stranu. Myší jde věc přetáhnout na jakékoli políčko.', 'Click a thing = Move 1 / Move all to the other side. With the mouse you can drag a thing onto any slot.'), el).style.cssText = 'font-size:11px;color:var(--ink-dim);margin:-4px 0 8px'
      const row = h('div', '', undefined, el);
      row.style.cssText = 'display:flex;gap:22px;align-items:flex-start';
      const col = (title: string, side: 'inv' | 'st') => {
        const src = sides[side];
        const c = h('div', '', undefined, row);
        h('div', '', title, c).style.cssText = 'font-weight:800;margin-bottom:6px;color:var(--accent)';
        const grid = h('div', 'inv-grid', undefined, c);
        grid.style.gridTemplateColumns = 'repeat(6, 56px)';
        src.slots.forEach((s, i) => {
          const sl = h('div', `slot interactive${picked && picked.side === side && picked.i === i ? ' picked' : ''}`, undefined, grid);
          sl.style.cssText = 'width:56px;height:56px';
          sl.dataset.st = `${side}:${i}`;
          sl.onclick = (e) => {
            if (this.storeDragged) return;
            // a click picks the stack → buttons Move 1 / Move all (round 19 #9); the gamepad (no drag) can
            // still put a picked stack on another slot with A
            if (picked && e.detail === 0 && !(picked.side === side && picked.i === i) && (!s || s.id !== sides[picked.side].slots[picked.i]?.id || picked.side !== side)) {
              const p0 = picked;
              picked = null;
              return place(sides[p0.side], p0.i, src, i);
            }
            picked = s && !(picked && picked.side === side && picked.i === i) ? { side, i } : null;
            this.g.hud.refresh();
          };
          if (!s) return;
          iconEl(s.id, sl);
          this.stackBadge(sl, s.id, s.count, side === 'inv', s.dur);
          sl.title = `${t(ITEMS[s.id].name)}\n${this.durTip(s.id, s.dur) || this.stackTip(s.id)}`;
          sl.addEventListener('pointerdown', (e) => this.storeDrag(e, s.id, (x, y) => {
            const tg = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-st]');
            if (!tg) return;
            const [ts, tj] = tg.dataset.st!.split(':');
            const ta = sides[ts as 'inv' | 'st'];
            const B = ta.slots[+tj];
            // a stack to the other side (free slot / the same thing): how many? Inside one side it all moves.
            if (s.count > 1 && ta !== src && (!B || B.id === s.id) && !(o.takeOnly && ta === st && src !== st))
              askQty(t(ITEMS[s.id].name), s.count, (n) => place(src, i, ta, +tj, n));
            else place(src, i, ta, +tj);
          }));
        });
        return c;
      };
      col(L('Batoh', 'Backpack'), 'inv');
      col(o.name, 'st');
      // the picked stack (pick-and-put mode / gamepad): send all of it or one piece to the other side
      const ps = picked ? sides[picked.side].slots[picked.i] : null;
      if (picked && ps) {
        const p0 = picked;
        const bar = h('div', 'acts pickbar', undefined, el);
        bar.style.cssText = 'margin-top:8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap';
        h('span', 'small', `${L('Vybráno', 'Picked')}: ${t(ITEMS[ps.id].name)} ×${ps.count} · ${this.stackTip(ps.id)}`, bar).style.cssText = 'font-size:12px;color:var(--ink-dim)';
        const to = p0.side === 'inv' ? st : inv;
        const arrow = p0.side === 'inv' ? '→' : '←';
        h('button', '', `${L('Přesunout 1', 'Move 1')} ${arrow}`, bar).onclick = () => {
          move(sides[p0.side], to, p0.i, 1);
          if (!sides[p0.side].slots[p0.i]) picked = null;
          this.g.hud.refresh();
        };
        h('button', 'primary', `${L('Přesunout vše', 'Move all')} ${arrow}`, bar).onclick = () => {
          picked = null;
          move(sides[p0.side], to, p0.i);
        };
      }
      const acts = h('div', 'acts', undefined, el);
      acts.style.marginTop = '10px';
      o.acts?.(acts, move);
    };
    if (o.sfx) this.g.sfx(o.sfx);
    this.g.hud.openCustom('', render);
    // storage and loot windows stop game time (round 18)
    this.g.hud.stopsTime = true;
  }

  /** a drag just ended – swallow the click that follows */
  private storeDragged = false;
  private storeDrag(e: PointerEvent, id: string, done: (x: number, y: number) => void): void {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let ghost: HTMLElement | null = null;
    const move = (ev: PointerEvent) => {
      if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) {
        ghost = document.createElement('div');
        ghost.className = 'slot drag-ghost';
        iconEl(id, ghost);
        document.body.appendChild(ghost);
        document.body.classList.add('dragging');
      }
      if (ghost) {
        ghost.style.left = `${ev.clientX - 32}px`;
        ghost.style.top = `${ev.clientY - 32}px`;
        document.querySelectorAll('.drop-ok').forEach((x) => x.classList.remove('drop-ok'));
        (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest('[data-st]')?.classList.add('drop-ok');
      }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!ghost) return;
      (ghost as HTMLElement).remove();
      document.body.classList.remove('dragging');
      document.querySelectorAll('.drop-ok').forEach((x) => x.classList.remove('drop-ok'));
      this.storeDragged = true;
      setTimeout(() => (this.storeDragged = false), 0);
      done(ev.clientX, ev.clientY);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // ------------------------------------------------------------------ crafting
  /** how many she carries of a recipe ingredient ("any of" groups add up) */
  needHave(k: string): number {
    const inv = this.g.state.inventory;
    return NEED_ANY[k] ? NEED_ANY[k].ids.reduce((n, id) => n + inv.count(id), 0) : inv.count(k);
  }
  private needName(k: string): string {
    return NEED_ANY[k] ? L(NEED_ANY[k].cs, NEED_ANY[k].en) : t(ITEMS[k].name);
  }
  /** take an ingredient (from an "any of" group: in the listed order) */
  private needTake(k: string, n: number): void {
    const inv = this.g.state.inventory;
    let left = n;
    for (const id of NEED_ANY[k]?.ids ?? [k]) {
      const m = Math.min(left, inv.count(id));
      if (m > 0) inv.remove(id, m);
      left -= m;
      if (left <= 0) break;
    }
  }
  /** recipe tab per station (workbench / phone manual) */
  private recTab: RecipeGroup = 'gear';

  openCraft(station: Station = 'bench'): void {
    this.g.hud.openCustom('', (el) => {
      h('h2', '', station === 'bench' ? L('Dílna', 'Workbench') : station === 'smoke' ? L('Udírna', 'Smokehouse') : L('Kuchyň – sporák', 'Kitchen – stove'), el);
      const wrap = h('div', 'craft-list', undefined, el);
      wrap.style.cssText = 'max-height:62vh;overflow-y:auto;padding-right:6px;width:min(640px, 90vw)';
      this.renderRecipes(wrap, station, false);
    });
  }

  /** what mending a worn piece costs: half of its workbench recipe (rounded up) */
  repairCost(id: string): Record<string, number> {
    const r = RECIPES.find((x) => x.gives === id && x.station === 'bench');
    if (!r) return { cloth: 2 };
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(r.need)) out[k] = Math.ceil(n / 2);
    return out;
  }

  /** worn pieces (on her and in the pack) below 90 % – they can be mended */
  private repairables(): { id: string; dur: number; slot?: EquipSlot; inv?: number }[] {
    const out: { id: string; dur: number; slot?: EquipSlot; inv?: number }[] = [];
    for (const [sl, id] of Object.entries(this.equip) as [EquipSlot, string | null][])
      if (id && durable(id) && (this.dur[sl] ?? 1) < REPAIR_BELOW) out.push({ id, dur: this.dur[sl] ?? 1, slot: sl });
    this.g.state.inventory.slots.forEach((s, i) => {
      if (s && durable(s.id) && (s.dur ?? 1) < REPAIR_BELOW) out.push({ id: s.id, dur: s.dur ?? 1, inv: i });
    });
    return out;
  }

  private renderRepairs(el: HTMLElement, view: boolean): void {
    h('div', 'small', L('Opotřebené oblečení a zbroj (pod 90 %) spravíš za polovinu materiálu z receptu – zpět na 100 %.', 'Worn clothes and armour (below 90 %) are mended for half the recipe’s materials – back to 100 %.'), el).style.cssText = 'font-size:12px;color:var(--ink-dim);margin-bottom:6px';
    const list = this.repairables();
    if (!list.length) h('p', 'small', L('Nic opotřebeného u sebe nemáš.', 'You carry nothing worn.'), el);
    for (const it of list) {
      const row = h('div', 'row', undefined, el);
      const sl = h('div', 'slot', undefined, row);
      iconEl(it.id, sl);
      this.durBar(sl, it.id, it.dur);
      const tx = h('div', '', undefined, row);
      tx.style.flex = '1';
      h('b', '', `${t(ITEMS[it.id].name)} · ${Math.round(it.dur * 100)} %${it.slot ? L(' (na sobě)', ' (worn)') : ''}`, tx);
      const cost = this.repairCost(it.id);
      const ok = Object.entries(cost).every(([k, n]) => this.needHave(k) >= n);
      h('div', 'small', Object.entries(cost).map(([k, n]) => `${this.needHave(k)}/${n}× ${this.needName(k)}`).join(', '), tx).style.cssText = `font-size:12px;color:${ok ? 'var(--accent)' : '#d98a7a'}`;
      if (view) continue;
      const b = h('button', ok ? 'primary' : '', L('Opravit', 'Repair'), row);
      b.disabled = !ok;
      b.onclick = () => {
        for (const [k, n] of Object.entries(cost)) this.needTake(k, n);
        if (it.slot) {
          delete this.dur[it.slot];
          this.applyStats();
        } else {
          // the pack may have shifted when materials were taken: find the same worn piece again
          const inv = this.g.state.inventory;
          const s = inv.slots[it.inv!]?.id === it.id ? inv.slots[it.inv!] : inv.slots.find((x) => x && x.id === it.id && (x.dur ?? 1) < REPAIR_BELOW);
          if (s) delete s.dur;
        }
        this.g.sfx('hammer');
        events.emit('toast', { text: `🪡 ${L('Opraveno', 'Repaired')}: ${t(ITEMS[it.id].name)} – 100 %`, kind: 'good' });
        events.emit('inventoryChanged');
        this.g.save();
        this.g.hud.refresh();
      };
    }
  }

  /** recipe-app filter on the phone: everything / only what she can make now */
  private recFilter: 'all' | 'can' = 'all';

  /** The recipe list – at the workbench / stove (`view` false: with Craft buttons) or as a phone app (read-only). */
  renderRecipes(el: HTMLElement, station: Station, view: boolean): void {
    el.classList.add('ph-rec');
    const order = Object.keys(GROUP_NAME);
    const canMake = (r: Recipe) => Object.entries(r.need).every(([k, n]) => this.needHave(k) >= n) && !(r.once && this.crafted[r.id]);
    // the phone cookbook also lists what the smokehouse makes
    let list = RECIPES.filter((r) => (r.station === station || (view && station === 'kitchen' && r.station === 'smoke')) && (!r.onlyWith || this.needHave(r.onlyWith) > 0)).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
    // separate cards (tabs) per kind of thing at the workbench
    const groups = [...new Set(list.map((r) => r.group))];
    // round 20: worn clothes and armour are mended at the workbench for half the recipe
    if (station === 'bench') groups.push('repair');
    if (groups.length > 1) {
      if (!groups.includes(this.recTab)) this.recTab = groups[0];
      const tabs = h('div', 'rtabs', undefined, el);
      for (const gr of groups) {
        const n = list.filter((r) => r.group === gr && canMake(r)).length;
        const b = h('button', this.recTab === gr ? 'fsel' : '', `${L(...GROUP_NAME[gr])}${n ? ` · ${n}` : ''}`, tabs);
        b.onclick = () => {
          this.recTab = gr;
          this.g.hud.refresh();
        };
      }
      list = list.filter((r) => r.group === this.recTab);
    }
    if (this.recTab === 'repair' && station === 'bench') return this.renderRepairs(el, view);
    if (view) {
      h('div', 'small', station === 'bench'
        ? L('Návody k výrobě – vyrábí se u ponku v kůlně. Zeleně = materiál máš u sebe.', 'Crafting manual – things are made at the workbench in the shed. Green = you carry the materials.')
        : L('Kuchařka – vaří se na sporáku v kuchyni. Zeleně = suroviny máš u sebe.', 'Cookbook – cook on the kitchen stove. Green = you carry the ingredients.'), el).style.cssText = 'font-size:12px;color:var(--ink-dim);margin-bottom:6px';
      const f = h('div', 'filters', undefined, el);
      for (const [id, txt] of [['all', L('Vše', 'All')], ['can', L('Můžu vyrobit teď', 'Can make now')]] as const) {
        const b = h('button', this.recFilter === id ? 'fsel' : '', txt, f);
        b.onclick = () => {
          this.recFilter = id;
          this.g.hud.refresh();
        };
      }
      if (this.recFilter === 'can') list = list.filter(canMake);
      if (!list.length) h('p', 'small', L('Teď nemáš materiál na nic z toho.', 'You do not have the materials for any of it right now.'), el);
    }
    for (const r of list) {
      const done = !!(r.once && this.crafted[r.id]);
      const row = h('div', 'row', undefined, el);
      const icon = r.gives ?? r.icon;
      if (icon) iconEl(icon, h('div', 'slot', undefined, row));
      const tx = h('div', '', undefined, row);
      tx.style.flex = '1';
      h('b', '', L(r.cs, r.en), tx);
      h('div', 'small', L(r.descCs, r.descEn), tx).style.cssText = 'font-size:12px;color:var(--ink-dim)';
      const needTxt = Object.entries(r.need)
        .map(([k, n]) => `${this.needHave(k)}/${n}× ${this.needName(k)}`)
        .join(', ');
      const ok = Object.entries(r.need).every(([k, n]) => this.needHave(k) >= n);
      h('div', 'small', needTxt, tx).style.cssText = `font-size:12px;color:${ok ? 'var(--accent)' : '#d98a7a'}`;
      if (view) {
        if (done) h('span', 'small', `✓ ${L('vyrobeno', 'made')}`, row).style.cssText = 'font-size:12px;color:var(--good)';
        continue;
      }
      const b = h('button', ok && !done ? 'primary' : '', done ? '✓' : station === 'kitchen' ? L('Uvařit', 'Cook') : station === 'smoke' ? L('Udit', 'Smoke') : L('Vyrobit', 'Craft'), row);
      b.disabled = !ok || done;
      b.onclick = () => {
        for (const [k, n] of Object.entries(r.need)) this.needTake(k, n);
        if (r.gives) this.giveOrDrop(r.gives, r.count ?? 1);
        r.effect?.(this.g);
        if (r.once) this.crafted[r.id] = true;
        if (station !== 'bench') this.g.achievements.cooked(r.id);
        if (station === 'smoke') this.smokehouse.smokeT = 20;
        this.g.sfx(station === 'bench' ? 'hammer' : station === 'smoke' ? 'wood_split' : 'pour_feed');
        events.emit('toast', {
          text: `${station === 'kitchen' ? L('Uvařeno', 'Cooked') : station === 'smoke' ? L('Vyuzeno', 'Smoked') : L('Vyrobeno', 'Crafted')}: ${L(r.cs, r.en)}${GEAR[r.gives ?? ''] ? L(' – nasaď v inventáři', ' – equip it in the inventory') : ''}`,
          kind: 'good',
        });
        this.g.save();
        this.g.refreshObjective();
        this.g.hud.refresh();
      };
    }
    h(
      'p',
      'small',
      station === 'bench'
        ? L(
            'Šrot vykopeš lopatou v díře v severozápadním rohu zahrady, hadry jsou ve skříni v ložnici (5× denně) a na šňůře s prádlem, provaz stočíš ze sena (karta Materiál), prkna nařežeš z polínek. Kůže, kosti, drápy, tesáky, šlachy, sádlo, kly a paroží dává zvěř (zpracuj ji nožem), šupiny a rybí kůži ryby. Na kartě Materiál z nich uděláš kovové pásky, vydělanou kůži, pevnou šňůru, kostěné destičky a vycpávku – na lepší výbavu. Nepotřebné vybavení jde v inventáři rozebrat.',
            'Dig scrap with the shovel in the hole in the north-west corner of the garden, rags are in the bedroom wardrobe (5× a day) and on the clothesline, twist rope from hay (Materials card), saw planks from firewood. Game gives skins, bones, claws, fangs, sinew, lard, tusks and antlers (process it with a knife), fish give scales and fish skin. The Materials card turns them into iron strips, tanned leather, strong cord, bone plates and padding – for better gear. Gear you no longer need can be taken apart in the inventory.',
          )
        : station === 'smoke'
          ? L('Udí se na polínkách od špalku (naštípat jde kdykoli). Ryby z jezírka, maso ze zvěře a z porážky.', 'Smoked over firewood from the chopping block (split as much as you like). Fish from the pond, meat from game and the slaughter.')
          : L(
            'Maso z porážky a ze zvěře, ryby z jezírka (prut + žížaly; vcelku, nebo zpracované na filé), mrkev ze záhonů, kapusta a rajčata ze skleníku, bobule, med, jablka a polínka od špalku. Co sníš ty, nesní králík – vyber si.',
            'Meat from the slaughter and from game, fish from the pond (rod + worms; whole, or processed into fillets), carrots from the beds, kale and tomatoes from the greenhouse, berries, honey, apples and firewood from the chopping block. What you eat the rabbits do not – your choice.',
          ),
      el,
    ).style.cssText = 'font-size:12px;color:var(--ink-dim);margin-top:10px';
  }

  serialize(): object {
    return { equip: this.equip, dur: this.dur, mods: this.mods, flags: this.flags, crafted: this.crafted, found: this.found, ragsOnLine: this.ragsOnLine, storage: this.storage.slots, shelf: this.shelf.slots, fridge: this.fridge.slots, piles: this.piles.map((p) => ({ id: p.id, n: p.n, x: p.x, z: p.z, loot: p.loot.slots })), wardrobe: this.wardrobeLeft };
  }

  restore(d: { equip: Gear['equip']; dur?: Gear['dur']; mods?: Gear['mods']; flags: Record<string, boolean>; crafted: Record<string, boolean>; found?: Record<string, boolean>; ragsOnLine?: number; storage?: Gear['storage']['slots']; shelf?: Gear['storage']['slots']; fridge?: Gear['storage']['slots']; piles?: { id: string; n: number; x: number; z: number; loot: Gear['storage']['slots'] }[]; wardrobe?: number } | undefined): void {
    if (!d) return;
    if (d.storage) this.storage.slots = d.storage;
    if (d.shelf) this.shelf.slots = d.shelf;
    if (d.fridge) this.fridge.slots = d.fridge;
    this.found = d.found ?? {};
    if (d.wardrobe !== undefined) this.wardrobeLeft = d.wardrobe;
    for (const p of d.piles ?? []) {
      const loot = new Inventory(p.loot.length);
      loot.slots = p.loot;
      this.addPile(p.id, p.n, p.x, p.z, loot);
    }
    // older saves: the gloves / pot are already worn or carried → do not spawn them again
    for (const id of ['gloves', 'pot'])
      if (Object.values(d.equip ?? {}).includes(id) || this.g.state.inventory.count(id) > 0 || this.storage.count(id) > 0) this.found[`find_${id}`] = true;
    this.syncFinds();
    if (d.ragsOnLine !== undefined) this.ragsOnLine = d.ragsOnLine;
    this.syncLine();
    // older saves have no legs slot (round 18)
    const none: Record<EquipSlot, string | null> = { head: null, body: null, hands: null, legs: null, back: null, charm: null, belt: null, leg: null };
    this.equip = { ...none, ...d.equip };
    this.dur = { ...(d.dur ?? {}) };
    this.mods = { back: [...(d.mods?.back ?? [])], belt: [...(d.mods?.belt ?? [])] };
    this.flags = d.flags;
    if (this.flags.smokehouse) this.smokehouse.build();
    this.crafted = d.crafted;
    // older saves (before modular carrying): the ammo pouch was a belt, the leather bag had 8 slots,
    // the rod and the smoker were invisible upgrades
    if (!d.mods) {
      if (this.equip.belt === 'pouch') {
        this.equip.belt = 'ropebelt';
        this.mods.belt = ['pouch', null];
      }
      if (this.equip.back === 'bag') this.mods.back = ['pocket', null];
    }
    for (const id of ['rod', 'smoker'])
      if (this.flags[id]) {
        delete this.flags[id];
        if (this.g.state.inventory.add(id, 1) < 1) this.storage.add(id, 1);
      }
    this.apply();
    this.g.research.syncVisuals();
  }
}
