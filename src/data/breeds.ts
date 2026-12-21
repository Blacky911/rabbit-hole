// Breed reference data for the fattening simulation. Values from docs/data-plemena.md.
// `estimate: true` marks values that were derived (not measured in the cited study).

export type BreedId = 'nzw' | 'cal' | 'bo' | 'mb' | 'cs' | 'hyla' | 'bf' | 'vb' | 'ca';

export interface BreedData {
  id: BreedId;
  nameCs: string;
  nameEn: string;
  /** reference growth curve: [age in days, live weight g] */
  curve: [number, number][];
  /** average daily feed intake (g/day, complete pelleted feed) */
  intake: number;
  intakeEstimate: boolean;
  /** feed conversion ratio kg feed / kg gain */
  fcr: number;
  fcrEstimate: boolean;
  /** dressing-out percentage (hot carcass incl. head, unified) */
  dp: number;
  dpNote?: { cs: string; en: string };
  source: string;
  descCs: string;
  descEn: string;
  /** spread reported across studies, shown on the breed card */
  rangeCs?: string;
  rangeEn?: string;
  /** boss tuning */
  boss: {
    hp: number;
    speed: number;
    damage: number;
    traitCs: string;
    traitEn: string;
    /** brood: the giant bursts into `mid` medium ones; the first `splitting` of them burst into `small` each */
    mid: number;
    splitting: number;
    small: number;
  };
}

const lin = (a0: number, w0: number, a1: number, w1: number, step = 7): [number, number][] => {
  const out: [number, number][] = [];
  for (let a = a0; a < a1; a += step) out.push([a, Math.round(w0 + ((w1 - w0) * (a - a0)) / (a1 - a0))]);
  out.push([a1, w1]);
  return out;
};

export const BREEDS: Record<BreedId, BreedData> = {
  hyla: {
    id: 'hyla',
    nameCs: 'Hyla (brojlerový hybrid)',
    nameEn: 'Hyla (broiler hybrid)',
    curve: lin(42, 1340, 73, 2662),
    intake: 150,
    intakeEstimate: false,
    fcr: 3.43,
    fcrEstimate: false,
    dp: 58.7,
    source: 'Vostrý et al. (2011), EAAP, ČZU Praha',
    descCs: 'Komerční masný hybrid. Nejrychlejší růst a nejkratší výkrm – porážka už v 73 dnech.',
    descEn: 'Commercial meat hybrid. Fastest growth and shortest fattening – slaughter at 73 days.',
    rangeCs: 'Birolo et al. 2022: přírůstek 50,7 g/d, konverze 3,23, výtěžnost 61 %',
    rangeEn: 'Birolo et al. 2022: gain 50.7 g/d, FCR 3.23, dressing 61%',
    boss: { hp: 1.0, speed: 1.15, damage: 1.0, traitCs: 'Svalovec – zuřivá série kousnutí', traitEn: 'Muscle-bound – a frenzy of bites', mid: 3, splitting: 1, small: 2 },
  },
  nzw: {
    id: 'nzw',
    nameCs: 'Novozélandský bílý',
    nameEn: 'New Zealand White',
    curve: lin(35, 1055, 63, 2465),
    intake: 178,
    intakeEstimate: false,
    fcr: 3.43,
    fcrEstimate: false,
    dp: 52.9,
    source: 'Ouyed, Rivest & Brun (2011), World Rabbit Science 19:31–41',
    descCs: 'Klasické masné plemeno, albín s červenýma očima. Vysoký přírůstek ve výkrmu.',
    descEn: 'Classic meat breed, albino with red eyes. High gain during fattening.',
    rangeCs: 'Studie se liší: přírůstek 25–51 g/d, výtěžnost 48–66 % (Pałka 2023, Skřivanová 2000)',
    rangeEn: 'Studies differ: gain 25–51 g/d, dressing 48–66% (Pałka 2023, Skřivanová 2000)',
    boss: { hp: 0.95, speed: 1.0, damage: 1.1, traitCs: 'Rudý pohled – paprsek z očí', traitEn: 'Red glare – an eye beam', mid: 2, splitting: 2, small: 2 },
  },
  cal: {
    id: 'cal',
    nameCs: 'Kalifornský',
    nameEn: 'Californian',
    curve: lin(35, 930, 63, 2199),
    intake: 223,
    intakeEstimate: false,
    fcr: 4.96,
    fcrEstimate: false,
    dp: 54.7,
    source: 'Ouyed, Rivest & Brun (2011), World Rabbit Science 19:31–41',
    descCs: 'Bílý s tmavými odznaky na uších, nose a tlapkách. Masné plemeno.',
    descEn: 'White with dark points on ears, nose and feet. Meat breed.',
    rangeCs: 'Skřivanová & Laštovková 2000 naopak udávají nejlepší konverzi (2,98)',
    rangeEn: 'Skřivanová & Laštovková 2000 report the best FCR instead (2.98)',
    boss: { hp: 1.05, speed: 1.0, damage: 1.0, traitCs: 'Ostnatec – točí se s bodlinami', traitEn: 'Spiked – spinning spike attack', mid: 3, splitting: 2, small: 2 },
  },
  bo: {
    id: 'bo',
    nameCs: 'Belgický obr',
    nameEn: 'Flemish Giant',
    curve: [
      [35, 750],
      [42, 986],
      [49, 1215],
      [56, 1425],
      [63, 1764],
      [70, 2093],
      [77, 2511],
      [84, 2821],
    ],
    intake: 182,
    intakeEstimate: true,
    fcr: 4.3,
    fcrEstimate: true,
    dp: 52.6,
    dpNote: {
      cs: 'Přepočteno na trup s hlavou (původně 46,7 % bez hlavy, hlava ≈ 5,9 % živé hmotnosti).',
      en: 'Converted to carcass with head (originally 46.7% without head, head ≈ 5.9% of live weight).',
    },
    source: 'Pałka, Siudak & Maj (2023), Animal Science and Genetics 19(2)',
    descCs: 'Obří plemeno, zaječí šedá barva. Roste dlouho, ale vyroste do obřích rozměrů.',
    descEn: 'Giant breed, agouti grey. Grows for a long time, but to giant size.',
    boss: { hp: 1.55, speed: 0.75, damage: 1.35, traitCs: 'Kostěný pancíř – úder ušima', traitEn: 'Bone armour – ear slam', mid: 2, splitting: 0, small: 0 },
  },
  mb: {
    id: 'mb',
    nameCs: 'Moravský modrý',
    nameEn: 'Moravian Blue',
    curve: [
      [42, 1016],
      [49, 1215],
      [56, 1423],
      [63, 1732],
      [70, 2106],
      [77, 2444],
      [84, 2759],
      [91, 2948],
    ],
    intake: 166,
    intakeEstimate: false,
    fcr: 3.68,
    fcrEstimate: false,
    dp: 54.55,
    source: 'Tůmová, Martinec & Chodová (2011), Sci. Agric. Bohemica 42(3); Tůmová et al. (2013), World Rabbit Sci. 21; Chodová et al. (2014), Czech J. Anim. Sci. 59(4)',
    descCs: 'České národní plemeno, velké, modrošedé. Nejvyšší hmotnost v 91 dnech ze 7 českých plemen.',
    descEn: 'Czech national breed, large, blue-grey. Highest 91-day weight of 7 Czech breeds.',
    boss: { hp: 1.3, speed: 0.9, damage: 1.15, traitCs: 'Kamenný – zemětřesení', traitEn: 'Stone-skinned – earthquake', mid: 3, splitting: 1, small: 3 },
  },
  cs: {
    id: 'cs',
    nameCs: 'Český strakáč',
    nameEn: 'Czech Spotted',
    curve: [
      [42, 750],
      [49, 969],
      [56, 1141],
      [63, 1389],
      [70, 1630],
      [77, 1878],
      [84, 2099],
      [91, 2240],
    ],
    intake: 123,
    intakeEstimate: false,
    fcr: 4.01,
    fcrEstimate: false,
    dp: 54.42,
    source: 'Tůmová, Martinec & Chodová (2011), Sci. Agric. Bohemica 42(3); Tůmová et al. (2013), World Rabbit Sci. 21; Chodová et al. (2014), Czech J. Anim. Sci. 59(4)',
    descCs: 'České národní plemeno, bílé s černou kresbou – motýlek, brýle, úhoří pruh a boční skvrny.',
    descEn: 'Czech national breed, white with black markings – butterfly, eye rings, eel stripe and side spots.',
    boss: { hp: 0.85, speed: 1.3, damage: 0.9, traitCs: 'Stooký – uskakuje a skáče na tebe', traitEn: 'Hundred-eyed – dodges and pounces', mid: 4, splitting: 2, small: 2 },
  },
  bf: {
    id: 'bf',
    nameCs: 'Burgundský',
    nameEn: 'Burgundy Fawn',
    curve: [
      [35, 730],
      [42, 920],
      [49, 1213],
      [56, 1489],
      [63, 1716],
      [70, 1961],
      [77, 2242],
      [84, 2446],
    ],
    intake: 135,
    intakeEstimate: true,
    fcr: 3.7,
    fcrEstimate: true,
    dp: 58.0,
    dpNote: {
      cs: 'Přepočteno na trup s hlavou (původně 51,56 % bez hlavy; hlava 164 g při 2571 g).',
      en: 'Converted to carcass with head (originally 51.56% without head; head 164 g at 2571 g).',
    },
    source: 'Derewicka, Maj, Pałka & Bieniek (2021), Indian J. Anim. Res. 55(5); Bieniek et al. (2012)',
    descCs: 'Francouzské masné plemeno z Burgundska, rezavě žluté („fauve“) se světlým břichem. V polském pokusu nejvyšší jatečná výtěžnost.',
    descEn: 'French meat breed from Burgundy, rusty fawn with a pale belly. Best dressing percentage in a Polish trial.',
    rangeCs: 'Krmivo a konverze jsou odhad (studie je neměřily); Dalle Zotte 2026: kříženci z ekofarmy 28,9 g/d, konverze 5,0',
    rangeEn: 'Feed intake and FCR are estimates (not measured); Dalle Zotte 2026: organic-farm crossbreds 28.9 g/d, FCR 5.0',
    boss: { hp: 1.15, speed: 1.05, damage: 1.05, traitCs: 'Rezavý bodlinatec – hází hroudy hlíny', traitEn: 'Rusty quills – hurls clods of earth', mid: 3, splitting: 1, small: 2 },
  },
  vb: {
    id: 'vb',
    nameCs: 'Vídeňský modrý',
    nameEn: 'Vienna Blue',
    curve: [
      [42, 816],
      [49, 1050],
      [56, 1300],
      [63, 1560],
      [70, 1820],
      [77, 2070],
      [84, 2310],
      [91, 2540],
    ],
    intake: 130,
    intakeEstimate: true,
    fcr: 3.7,
    fcrEstimate: true,
    dp: 54.0,
    dpNote: {
      cs: 'Odhad přepočtem: zdroje udávají ~59 % včetně jater a ledvin (Poustka 2015, Dalle Zotte 2026).',
      en: 'Estimated by conversion: sources give ~59% incl. liver and kidneys (Poustka 2015, Dalle Zotte 2026).',
    },
    source: 'Dalle Zotte et al. (2026), Animals 16(6):937; Poustka (2015), JU České Budějovice',
    descCs: 'Rakouské plemeno (Vídeň, 1895), sytě modrošedé s modrošedýma očima. Otužilé, vhodné pro začátečníky. Růstová křivka je odhad.',
    descEn: 'Austrian breed (Vienna, 1895), deep blue-grey with blue-grey eyes. Hardy, good for beginners. Growth curve is an estimate.',
    rangeCs: 'Dalle Zotte 2026 (kříženci): 36,2 g/d, 152 g/d, konverze 4,28 do 109 dnů',
    rangeEn: 'Dalle Zotte 2026 (crossbreds): 36.2 g/d, 152 g/d, FCR 4.28 up to 109 days',
    boss: { hp: 1.35, speed: 0.85, damage: 1.15, traitCs: 'Ledový – mrazivý dech zpomaluje', traitEn: 'Frozen – freezing breath slows you', mid: 2, splitting: 1, small: 2 },
  },
  ca: {
    id: 'ca',
    nameCs: 'Český albín',
    nameEn: 'Czech Albin',
    curve: [
      [42, 889],
      [49, 1129],
      [56, 1363],
      [63, 1629],
      [70, 1946],
      [77, 2265],
      [84, 2562],
      [91, 2747],
    ],
    intake: 132,
    intakeEstimate: false,
    fcr: 3.34,
    fcrEstimate: false,
    dp: 55.39,
    source: 'Tůmová et al. (2011), Sci. Agric. Bohemica 42(3); Tůmová et al. (2013), World Rabbit Sci. 21; Chodová et al. (2014), Czech J. Anim. Sci. 59(4)',
    descCs: 'České národní plemeno (Josef Žofka, Kladno, 1931). Bílý se stříbrným leskem, červené oči. Nejvíc mláďat ve vrhu ze všech českých plemen.',
    descEn: 'Czech national breed (Josef Žofka, Kladno, 1931). White with a silver sheen, red eyes. The largest litters of all Czech breeds.',
    rangeCs: 'Volek et al. 2014: 39,5–39,9 g/d, konverze 3,08–3,19; podestýlka: výtěžnost 52,3 %',
    rangeEn: 'Volek et al. 2014: 39.5–39.9 g/d, FCR 3.08–3.19; litter housing: dressing 52.3%',
    boss: { hp: 0.9, speed: 1.05, damage: 0.95, traitCs: 'Plodný – vyvolává mláďata', traitEn: 'Prolific – summons kits', mid: 3, splitting: 3, small: 3 },
  },
};

export const BREED_ORDER: BreedId[] = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs', 'bf', 'vb', 'ca'];

/** Reference live weight (g) at a given age by linear interpolation of the curve. */
export function refWeight(b: BreedData, age: number): number {
  const c = b.curve;
  if (age <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (age <= c[i][0]) {
      const [a0, w0] = c[i - 1];
      const [a1, w1] = c[i];
      return w0 + ((w1 - w0) * (age - a0)) / (a1 - a0);
    }
  }
  return c[c.length - 1][1];
}

export function startAge(b: BreedData): number {
  return b.curve[0][0];
}
export function endAge(b: BreedData): number {
  return b.curve[b.curve.length - 1][0];
}
