// Game modes: the story (research) stays the default; every mode keeps its own save slot.
// round 20: the Mutant arena was dropped and Survival merged into Free play
export type GameMode = 'story' | 'free';

export const MODES: { id: GameMode; icon: string; cs: string; en: string; descCs: string; descEn: string; ready: boolean }[] = [
  { id: 'story', icon: '🔬', cs: 'Výzkum', en: 'Research', descCs: 'Příběh: výkrm, rozbor, noc s mutantem.', descEn: 'The story: fattening, analysis, a night with the mutant.', ready: true },
  { id: 'free', icon: '🌻', cs: 'Volné hraní', en: 'Free play', descCs: 'Vlastní farma bez termínu: chov, vrhy, prodej, lov – a občas noční nájezd mutanta.', descEn: 'Your own farm, no deadline: breeding, litters, sales, hunting – and now and then a mutant raid at night.', ready: true },
];

/** localStorage key of a mode's save (the story keeps its original key so old saves still load) */
export function saveKey(mode: GameMode): string {
  return mode === 'story' ? 'rh.save.v1' : `rh.save.${mode}.v1`;
}

/** last mode picked in the main menu */
export const MODE_KEY = 'rh.mode';
