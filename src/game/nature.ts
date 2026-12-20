// Things to do around the garden: pick herbs from the flowers, berries from the bushes, honey from the
// hives, worms from the compost (+ dump dirty bedding there to fertilise the beds) and fish in the pond.
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS } from '../data/items';
import { FLOWER_KINDS, LAYOUT } from '../world/garden';
import type { Game } from './game';

const COMPOST = LAYOUT.compost;
const POND = LAYOUT.pond;
/** east shore of the pond, next to the bench */
export const FISH_SPOT = { x: POND.x + POND.r + 0.85, z: POND.z + 1.6 };

export class Nature {
  private pickedFlowers = new Set<number>();
  private pickedBushes = new Set<number>();
  private hivesTaken = new Set<number>();
  private wormsTaken = false;
  /** dirty bedding dumped on the compost (2 = enough to fertilise the beds once) */
  compostLoad = 0;
  /** today the beds are fertilised: every carrot spot gives one more */
  fertilized = false;
  private fishing = false;
  private pickedTomatoes = new Set<number>();
  /** apples picked per tree today */
  private applesPicked: number[] = [];
  private appleCd = 0;

  constructor(private g: Game) {
    const G = g.garden;
    const I = g.interactables;
    G.flowers.forEach((f, i) =>
      I.push({
        x: f.x,
        z: f.z,
        radius: 1.1,
        label: () => `${L('Natrhat', 'Pick')} ${L(FLOWER_KINDS[f.kind].cs, FLOWER_KINDS[f.kind].en)}`,
        enabled: () => !this.pickedFlowers.has(i),
        act: () => {
          if (this.give('herbs', 1) === 0) return;
          this.pickedFlowers.add(i);
          f.obj.visible = false;
        },
      }),
    );
    G.berryBushes.forEach((b, i) =>
      I.push({
        x: b.x,
        z: b.z,
        radius: 1.3,
        label: () => L('Natrhat bobule', 'Pick berries'),
        enabled: () => !this.pickedBushes.has(i),
        act: () => {
          if (this.give('berries', 2) === 0) return;
          this.pickedBushes.add(i);
          b.berries.visible = false;
        },
      }),
    );
    G.hives.forEach((hv, i) =>
      I.push({
        x: hv.x,
        z: hv.z + 0.9,
        radius: 1.1,
        label: () => (g.gear.flags.smoker ? L('Úl – vybrat med (dýmák)', 'Beehive – take honey (smoker)') : L('Úl – vybrat med', 'Beehive – take honey')),
        enabled: () => !this.hivesTaken.has(i),
        act: () => this.takeHoney(i),
      }),
    );
    I.push({
      x: COMPOST.x + 1.8,
      z: COMPOST.z + 1.5,
      radius: 1.4,
      label: () => L('Prohrabat kompost (žížaly)', 'Dig in the compost (worms)'),
      enabled: () => !this.wormsTaken,
      act: () => {
        if (this.give('worm', 3) === 0) return;
        this.wormsTaken = true;
        g.sfx('pickup', { pitch: 0.8 });
      },
    });
    I.push({
      x: COMPOST.x - 1.8,
      z: COMPOST.z + 1.5,
      radius: 1.4,
      label: () => `${L('Vysypat hnůj na kompost', 'Dump the bedding on the compost')} (${g.state.inventory.count('muck')})`,
      enabled: () => g.state.inventory.count('muck') > 0,
      act: () => {
        const n = g.state.inventory.count('muck');
        g.state.inventory.remove('muck', n);
        this.compostLoad += n;
        g.sfx('pour_feed', { pitch: 0.7 });
        events.emit('toast', {
          text:
            this.compostLoad >= 2
              ? L('Kompost je nasycený – zítra budou záhony pohnojené (víc mrkve).', 'The compost is rich – tomorrow the beds will be fertilised (more carrots).')
              : L('Na kompostu přibyl hnůj. Ještě kousek a záhony budou pohnojené.', 'More muck on the compost. A bit more and the beds get fertilised.'),
          kind: 'good',
        });
      },
    });
    G.tomatoes.forEach((tm, i) =>
      I.push({
        x: tm.x,
        z: tm.z,
        radius: 0.9,
        label: () => L('Natrhat rajčata', 'Pick tomatoes'),
        enabled: () => !this.pickedTomatoes.has(i),
        act: () => {
          if (this.give('tomato', 2) === 0) return;
          this.pickedTomatoes.add(i);
          tm.fruit.visible = false;
          if (this.pickedTomatoes.size === 1)
            events.emit('toast', { text: L('Králíkům ne (listy i zelené plody mají solanin) – ale v kuchyni z nich uvaříš polévku.', 'Not for the rabbits (solanine) – but you can cook a soup in the kitchen.'), kind: 'info' });
        },
      }),
    );
    this.applesPicked = G.appleTrees.map(() => 0);
    G.appleTrees.forEach((tr, i) =>
      I.push({
        x: tr.x,
        z: tr.z,
        radius: 1.7,
        label: () => L('Jablka visí vysoko – vyskoč [mezerník]', 'The apples hang high – jump [Space]'),
        enabled: () => this.applesPicked[i] < tr.apples.length && g.state.phase !== 'boss',
        act: () => events.emit('toast', { text: L('Vyskoč pod stromem (mezerník / B) – jablko utrhneš ve skoku.', 'Jump under the tree (Space / B) – you grab an apple mid-air.'), kind: 'info' }),
      }),
    );
    I.push({
      x: FISH_SPOT.x,
      z: FISH_SPOT.z,
      radius: 1.5,
      label: () => (g.gear.flags.rod ? `${L('Rybařit', 'Go fishing')} (${L('žížaly', 'worms')}: ${g.state.inventory.count('worm')})` : L('Jezírko – rybařit', 'Pond – fishing')),
      enabled: () => !this.fishing && g.state.phase !== 'boss',
      act: () => this.fish(),
    });
  }

  private give(id: string, n: number): number {
    const inv = this.g.state.inventory;
    const k = Math.min(n, inv.room(id));
    if (k <= 0) {
      events.emit('toast', { text: L('Už neuneseš víc.', "You can't carry more."), kind: 'bad' });
      return 0;
    }
    inv.add(id, k);
    this.g.sfx('pickup');
    events.emit('toast', { text: `+${k}× ${t(ITEMS[id].name)}`, kind: 'good' });
    return k;
  }

  private takeHoney(i: number): void {
    const smoker = !!this.g.gear.flags.smoker;
    if (this.give('honey', smoker ? 2 : 1) === 0) return;
    this.hivesTaken.add(i);
    if (!smoker) {
      this.g.sfx('player_hurt', { volume: 0.5, pitch: 1.3 });
      this.g.shake(0.25);
      events.emit('toast', { text: L('Au! Včely tě poštípaly. Dýmák z dílny by je uklidnil (a dal by víc medu).', 'Ouch! The bees stung you. A smoker from the workbench would calm them (and get more honey).'), kind: 'bad' });
    }
  }

  private fish(): void {
    const g = this.g;
    const inv = g.state.inventory;
    if (!g.gear.flags.rod) {
      events.emit('toast', { text: L('Na ryby potřebuješ prut (vyrobíš v dílně) a žížaly (kompost).', 'To fish you need a rod (workbench) and worms (compost).'), kind: 'info' });
      return;
    }
    if (!inv.remove('worm', 1)) {
      events.emit('toast', { text: L('Nemáš návnadu – žížaly najdeš v kompostu.', 'No bait – dig worms in the compost.'), kind: 'bad' });
      return;
    }
    this.fishing = true;
    g.player.frozen = true;
    g.player.yaw = Math.atan2(POND.x - g.player.pos.x, POND.z - g.player.pos.z);
    events.emit('toast', { text: L('Nahazuješ… čekáš, až zabere.', 'You cast… waiting for a bite.'), kind: 'info' });
    setTimeout(() => {
      g.player.frozen = false;
      this.fishing = false;
      if (Math.random() < 0.7) {
        const k = g.gear.giveOrDrop('fish', 1);
        g.sfx('pickup', { pitch: 1.2 });
        events.emit('toast', { text: L(`Zabral kapr! +1× kapr${k ? ' (leží na zemi)' : ''}`, `A carp bit! +1× carp${k ? ' (on the ground)' : ''}`), kind: 'good' });
      } else events.emit('toast', { text: L('Nic nezabralo… a žížala je pryč.', 'Nothing bit… and the worm is gone.'), kind: 'bad' });
    }, 1800);
  }

  /** jumping under an apple tree grabs an apple */
  update(dt: number): void {
    this.appleCd -= dt;
    const p = this.g.player;
    if (p.pos.y < 0.45 || this.appleCd > 0) return;
    const trees = this.g.garden.appleTrees;
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      if (this.applesPicked[i] >= tr.apples.length || Math.hypot(p.pos.x - tr.x, p.pos.z - tr.z) > 1.9) continue;
      if (this.give('apple', 1) === 0) {
        this.appleCd = 1;
        return;
      }
      tr.apples[this.applesPicked[i]].visible = false;
      this.applesPicked[i]++;
      this.appleCd = 0.6;
      return;
    }
  }

  /** every research morning: flowers bloom again, berries ripen, the bees refill, fresh worms */
  newDay(): void {
    this.pickedTomatoes.clear();
    this.applesPicked = this.applesPicked.map(() => 0);
    this.pickedFlowers.clear();
    this.pickedBushes.clear();
    this.hivesTaken.clear();
    this.wormsTaken = false;
    this.fertilized = this.compostLoad >= 2;
    if (this.fertilized) this.compostLoad -= 2;
    this.sync();
  }

  private sync(): void {
    const G = this.g.garden;
    G.flowers.forEach((f, i) => (f.obj.visible = !this.pickedFlowers.has(i)));
    G.berryBushes.forEach((b, i) => (b.berries.visible = !this.pickedBushes.has(i)));
    G.tomatoes.forEach((tm, i) => (tm.fruit.visible = !this.pickedTomatoes.has(i)));
    G.appleTrees.forEach((tr, i) => tr.apples.forEach((a, k) => (a.visible = k >= (this.applesPicked[i] ?? 0))));
  }

  serialize(): object {
    return {
      flowers: [...this.pickedFlowers],
      bushes: [...this.pickedBushes],
      hives: [...this.hivesTaken],
      worms: this.wormsTaken,
      compost: this.compostLoad,
      fert: this.fertilized,
      tomatoes: [...this.pickedTomatoes],
      apples: this.applesPicked,
    };
  }

  restore(d: { flowers: number[]; bushes: number[]; hives: number[]; worms: boolean; compost: number; fert: boolean; tomatoes?: number[]; apples?: number[] } | undefined): void {
    if (!d) return;
    this.pickedTomatoes = new Set(d.tomatoes ?? []);
    if (d.apples && d.apples.length === this.applesPicked.length) this.applesPicked = d.apples;
    this.pickedFlowers = new Set(d.flowers);
    this.pickedBushes = new Set(d.bushes);
    this.hivesTaken = new Set(d.hives);
    this.wormsTaken = d.worms;
    this.compostLoad = d.compost;
    this.fertilized = d.fert;
    this.sync();
  }
}
