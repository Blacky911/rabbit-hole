// Game modes: the story (research) stays the default; every mode keeps its own save slot.
export type GameMode = 'story' | 'arena' | 'free' | 'survival';

export const MODES: { id: GameMode; icon: string; cs: string; en: string; descCs: string; descEn: string; ready: boolean }[] = [
  { id: 'story', icon: '🔬', cs: 'Výzkum', en: 'Research', descCs: 'Příběh: výkrm, rozbor, noc s mutantem.', descEn: 'The story: fattening, analysis, a night with the mutant.', ready: true },
  { id: 'arena', icon: '⚔️', cs: 'Aréna mutantů', en: 'Mutant arena', descCs: 'Vyber mutanta a výbavu, boj na čas.', descEn: 'Pick a mutant and gear, fight against the clock.', ready: true },
  { id: 'free', icon: '🌻', cs: 'Volné hraní', en: 'Free play', descCs: 'Vlastní farma bez termínu: chov, vrhy, prodej.', descEn: 'Your own farm, no deadline: breeding, litters, sales.', ready: true },
  { id: 'survival', icon: '🌙', cs: 'Přežití', en: 'Survival', descCs: 'Bráň králíky – každou noc silnější mutant.', descEn: 'Guard the rabbits – a stronger mutant every night.', ready: true },
];

/** localStorage key of a mode's save (the story keeps its original key so old saves still load) */
export function saveKey(mode: GameMode): string {
  return mode === 'story' ? 'rh.save.v1' : `rh.save.${mode}.v1`;
}

/** last mode picked in the main menu */
export const MODE_KEY = 'rh.mode';
