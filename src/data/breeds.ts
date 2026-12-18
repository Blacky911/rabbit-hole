// Breed reference data for the fattening simulation. Values from docs/data-plemena.md.
// `estimate: true` marks values that were derived (not measured in the cited study).

export type BreedId = 'nzw' | 'cal' | 'bo' | 'mb' | 'cs' | 'hyla';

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
  boss: { hp: number; speed: number; damage: number; traitCs: string; traitEn: string };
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
    boss: { hp: 1.0, speed: 1.15, damage: 1.0, traitCs: 'Rychlý a vytrvalý', traitEn: 'Fast and relentless' },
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
    boss: { hp: 1.0, speed: 1.0, damage: 1.1, traitCs: 'Rudý pohled – nabíjí útok', traitEn: 'Red glare – charged attacks' },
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
    boss: { hp: 1.05, speed: 1.0, damage: 1.0, traitCs: 'Vyvážený bojovník', traitEn: 'Balanced fighter' },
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
    boss: { hp: 1.6, speed: 0.75, damage: 1.35, traitCs: 'Pomalý obrněný tank', traitEn: 'Slow armoured tank' },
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
    intake: 154,
    intakeEstimate: true,
    fcr: 3.9,
    fcrEstimate: true,
    dp: 54.55,
    source: 'Tůmová, Martinec & Chodová (2011), Sci. Agric. Bohemica 42(3); Chodová et al. (2014), Czech J. Anim. Sci. 59(4)',
    descCs: 'České národní plemeno, velké, modrošedé. Nejvyšší hmotnost v 91 dnech ze 7 českých plemen.',
    descEn: 'Czech national breed, large, blue-grey. Highest 91-day weight of 7 Czech breeds.',
    boss: { hp: 1.3, speed: 0.9, damage: 1.15, traitCs: 'Dupe a otřásá zemí', traitEn: 'Stomps and shakes the ground' },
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
    intake: 128,
    intakeEstimate: true,
    fcr: 4.2,
    fcrEstimate: true,
    dp: 54.42,
    source: 'Tůmová, Martinec & Chodová (2011), Sci. Agric. Bohemica 42(3); Chodová et al. (2014), Czech J. Anim. Sci. 59(4)',
    descCs: 'České národní plemeno, bílé s černou kresbou – motýlek, brýle, úhoří pruh a boční skvrny.',
    descEn: 'Czech national breed, white with black markings – butterfly, eye rings, eel stripe and side spots.',
    boss: { hp: 0.9, speed: 1.3, damage: 0.9, traitCs: 'Mrštný, uskakuje', traitEn: 'Agile, dodges' },
  },
};

export const BREED_ORDER: BreedId[] = ['hyla', 'nzw', 'cal', 'bo', 'mb', 'cs'];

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
