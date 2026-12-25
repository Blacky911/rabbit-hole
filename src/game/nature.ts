// Things to do around the garden: pick herbs from the flowers, berries from the bushes, honey from the
// hives, worms from the compost (+ dump dirty bedding there to fertilise the beds) and fish in the pond.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS } from '../data/items';
import { FLOWER_KINDS, LAYOUT, PROP_ZONES } from '../world/garden';
import { blob, box, cyl, group, rng } from '../world/lowpoly';
import { h } from '../ui/dom';
import { Fishing } from './fishing';
import type { Game } from './game';
import { holdWeapon, weaponModel } from './weapons';

const COMPOST = LAYOUT.compost;
const POND = LAYOUT.pond;
const BEDS = LAYOUT.beds;
/** apples 0–2 of every tree hang low (pick with E while looking up), the rest only by jumping */
const LOW_APPLES = 3;
/** looking up = the camera dropped below its default angle (pitch < this) */
const LOOK_UP = 0.15;
/** digging in the junk hole: total time and one swing of the shovel (s) */
const DIG_TIME = 10;
export const DIG_CYCLE = 1.25;

export class Nature {
  private pickedFlowers = new Set<number>();
  private pickedBushes = new Set<number>();
  private hivesTaken = new Set<number>();
  /** digs in the compost today (3 per day) */
  private wormDigs = 0;
  /** dirty bedding dumped on the compost (2 loads ripen into one batch of compost overnight) */
  compostLoad = 0;
  /** batches of ripe compost waiting in the heap */
  compostRipe = 0;
  /** days the beds stay fertilised (each carrot spot gives one more) */
  fertDays = 0;
  get fertilized(): boolean {
    return this.fertDays > 0;
  }
  readonly fishing: Fishing;
  private pickedTomatoes = new Set<number>();
  /** bit mask of the apples picked per tree today */
  private applesPicked: number[] = [];
  private appleCd = 0;
  private pickT = -1;
  private balesTaken = new Set<number>();
  private splits = 0;
  private chop: { t: number; log: THREE.Object3D; axe: THREE.Object3D; worldAxe: THREE.Object3D | null; halves: THREE.Object3D[] | null } | null = null;
  private seated = false;
  /** digging for scrap in the junk hole (round 20): ~10 s, as often as she likes */
  private dig: { t: number; shovel: THREE.Object3D; worldShovel: THREE.Object3D | null; clods: { m: THREE.Object3D; v: THREE.Vector3 }[]; tossed: number } | null = null;
  private digBar: HTMLDivElement | null = null;
  private digFill: HTMLDivElement | null = null;

  constructor(private g: Game) {
    const G = g.garden;
    const I = g.interactables;
    this.fishing = new Fishing(g);
    const calm = () => g.state.phase !== 'boss' && !g.combat.active;
    const free = () => !this.fishing.busy && !this.chop && !this.dig && !this.seated;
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
        label: () => (g.gear.has('smoker') ? L('Úl – vybrat med (dýmák)', 'Beehive – take honey (smoker)') : L('Úl – vybrat med', 'Beehive – take honey')),
        enabled: () => !this.hivesTaken.has(i),
        act: () => this.takeHoney(i),
      }),
    );
    I.push({
      x: COMPOST.x + 1.8,
      z: COMPOST.z + 1.5,
      radius: 1.4,
      label: () => L(`Prohrabat kompost – žížaly (${3 - this.wormDigs}× dnes)`, `Dig in the compost – worms (${3 - this.wormDigs}× today)`),
      enabled: () => this.wormDigs < 3,
      act: () => {
        // a well-fed heap (dirty bedding dumped on it) is full of worms
        const n = 4 + Math.floor(Math.random() * 3) + (this.compostLoad > 0 || this.compostRipe > 0 ? 2 : 0);
        if (this.give('worm', n) === 0) return;
        this.wormDigs++;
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
              ? L('Hnoje je dost – přes noc se z něj stane zralý kompost. Zítra ho tu naber a rozhoď na záhony.', 'Enough muck – overnight it turns into ripe compost. Tomorrow scoop it up here and spread it on the beds.')
              : L('Na kompostu přibyl hnůj. Ještě kousek a bude z něj kompost na záhony.', 'More muck on the compost. A bit more and it makes compost for the beds.'),
          kind: 'good',
        });
      },
    });
    I.push({
      x: COMPOST.x,
      z: COMPOST.z + 1.5,
      radius: 1.3,
      label: () => `${L('Nabrat zralý kompost', 'Scoop up ripe compost')} (${this.compostRipe})`,
      enabled: () => this.compostRipe > 0,
      act: () => {
        if (this.give('compost', 1) === 0) return;
        this.compostRipe--;
        events.emit('toast', { text: L('Zanes kompost na záhony s mrkví a rozhoď ho tam (E u záhonu).', 'Take the compost to the carrot beds and spread it there (E at the bed).'), kind: 'info' });
      },
    });
    // spreading compost on the beds (west end of the vegetable field, by the path)
    I.push({
      x: BEDS.x - BEDS.w / 2 - 0.6,
      z: BEDS.z - BEDS.d / 2 + 1.35,
      radius: 1.6,
      label: () => (this.fertilized ? L('Záhony jsou pohnojené', 'The beds are fertilised') : L('Rozhodit kompost na záhony', 'Spread compost on the beds')),
      enabled: () => g.state.inventory.count('compost') > 0,
      act: () => {
        if (this.fertilized) {
          events.emit('toast', { text: L('Záhony jsou ještě pohnojené z minula – kompost si nech na příště.', 'The beds are still fertilised – keep the compost for later.'), kind: 'info' });
          return;
        }
        g.state.inventory.remove('compost', 1);
        this.fertDays = 2;
        const n = g.research.regrowCarrots();
        g.sfx('pour_feed', { pitch: 0.6 });
        g.player.startAct('bend');
        this.pickT = 0.9;
        events.emit('toast', {
          text: L(
            `Kompost je na záhonech!${n ? ` Mrkev znovu vyrašila (${n}×)` : ''} Dva dny dá každý trs mrkve o kus víc.`,
            `Compost spread on the beds!${n ? ` Carrots sprouted again (${n}×)` : ''} For two days every carrot spot gives one more.`,
          ),
          kind: 'good',
        });
      },
    });
    // round hay bales on the meadow: pull out an armful of hay (once a day each)
    G.hayBales.forEach((b, i) =>
      I.push({
        x: b.x,
        z: b.z,
        radius: 1.8,
        label: () => L('Natrhat seno z balíku', 'Pull hay from the bale'),
        // hay is rabbit feed: only while there is still feeding to do
        enabled: () => !this.balesTaken.has(i) && g.state.phase === 'raise' && (!!g.farm || (!!g.research.raising && !g.research.raising.finished)),
        act: () => {
          if (this.give('hay', 6) === 0) return;
          this.balesTaken.add(i);
          g.player.startAct('bend');
          this.pickT = 0.6;
        },
      }),
    );
    // chopping block: split firewood with the axe (the one stuck in the block, or your own)
    const cb = G.choppingBlock;
    I.push({
      x: cb.x,
      z: cb.z + 0.95,
      radius: 1.3,
      // as often as she likes (round 18)
      label: () => L('Naštípat dříví', 'Split firewood'),
      enabled: () => calm() && free() && (!!g.combat.worldWeapon('axe') || g.combat.owned.includes('axe')),
      act: () => this.startChop(),
    });
    // the junk hole in the north-west corner: dig for scrap with the shovel (round 20 – replaces the heap behind the barn)
    this.buildHole();
    const HO = PROP_ZONES.hole;
    I.push({
      x: HO.x,
      z: HO.z + 1.2,
      radius: 1.6,
      label: () => L('Kopat v díře (šrot)', 'Dig in the hole (scrap)'),
      enabled: () => calm() && free(),
      act: () => {
        if (!g.combat.worldWeapon('shovel') && !g.combat.owned.includes('shovel'))
          return void events.emit('toast', { text: L('Bez lopaty to nepůjde – najdi ji.', 'Not without a shovel – find it.'), kind: 'info' });
        this.startDig();
      },
    });
    // garden bench by the pond: sit down (rest = a few HP back) and fish from it
    const bn = G.bench;
    I.push({
      x: bn.x - 0.5,
      z: bn.z,
      radius: 1.3,
      label: () => L('Posadit se na lavičku', 'Sit on the bench'),
      enabled: () => !this.seated && free() && calm(),
      act: () => this.sitDown(),
    });
    I.push({
      x: bn.x - 0.5,
      z: bn.z + 0.01,
      radius: 1.3,
      label: () => (g.gear.has('rod') ? `${L('Rybařit z lavičky', 'Fish from the bench')} (${L('žížaly', 'worms')}: ${g.state.inventory.count('worm')})` : L('Rybařit z lavičky (chybí prut)', 'Fish from the bench (no rod)')),
      enabled: () => this.seated && !this.fishing.busy,
      act: () => this.fishing.start(true),
    });
    I.push({
      x: bn.x - 0.5,
      z: bn.z - 0.01,
      radius: 1.3,
      label: () => L('Vstát z lavičky [pohyb]', 'Get up [move]'),
      enabled: () => this.seated && !this.fishing.busy && this.sitT > 0.6,
      act: () => this.standUp(),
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
        radius: 1.9,
        label: () =>
          this.lowLeft(i) === 0
            ? L('Zbylá jablka visí vysoko – vyskoč [mezerník]', 'The rest hang high – jump [Space]')
            : g.rig.pitch < LOOK_UP
              ? L('Utrhnout jablko', 'Pick an apple')
              : L('Jablka – podívej se trochu nahoru', 'Apples – look up a little'),
        enabled: () => this.applesLeft(i) > 0 && calm() && free(),
        act: () => {
          if (this.lowLeft(i) === 0) {
            events.emit('toast', { text: L('Ta nejvyšší jablka utrhneš jen ve výskoku (mezerník / B).', 'The highest apples only in a jump (Space / B).'), kind: 'info' });
            return;
          }
          if (g.rig.pitch >= LOOK_UP) {
            events.emit('toast', { text: L('Podívej se nahoru do koruny (myš / pravá páčka) a zmáčkni E.', 'Look up into the crown (mouse / right stick) and press E.'), kind: 'info' });
            return;
          }
          const k = [...Array(LOW_APPLES).keys()].find((j) => j < tr.apples.length && !(this.applesPicked[i] & (1 << j)));
          if (k === undefined || this.give('apple', 1) === 0) return;
          this.pickApple(i, k);
          g.player.startAct('pick');
          this.pickT = 0.55;
        },
      }),
    );
    // fishing: from the end of the pier, from the bench (above) and anywhere along the shore
    const P = G.pier;
    I.push({
      x: P.x2 + 0.45,
      z: P.z,
      y: P.y,
      radius: 1.2,
      label: () => (g.gear.has('rod') ? `${L('Rybařit z mola', 'Fish from the pier')} (${L('žížaly', 'worms')}: ${g.state.inventory.count('worm')})` : L('Molo – na ryby potřebuješ prut', 'Pier – you need a rod to fish')),
      enabled: () => calm() && free(),
      act: () => this.fishing.start(false),
    });
    const shore = () => {
      const p = g.player.pos;
      const dx = p.x - POND.x;
      const dz = p.z - POND.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: POND.x + (dx / d) * (POND.r + 0.55), z: POND.z + (dz / d) * (POND.r + 0.55), d };
    };
    I.push({
      get x() {
        return shore().x;
      },
      get z() {
        return shore().z;
      },
      radius: 1.0,
      label: () => (g.gear.has('rod') ? `${L('Rybařit ze břehu', 'Fish from the shore')} (${L('žížaly', 'worms')}: ${g.state.inventory.count('worm')})` : L('Jezírko – na ryby potřebuješ prut', 'Pond – you need a rod to fish')),
      // a shot duck washed up right here: processing it comes first
      enabled: () => calm() && free() && g.player.pos.y < 0.1 && shore().d < POND.r + 1.4 && !g.wildlife.carcassNear(g.player.pos, 2),
      act: () => this.fishing.start(false),
    });
  }

  private applesLeft(i: number): number {
    const n = this.g.garden.appleTrees[i].apples.length;
    let c = 0;
    for (let j = 0; j < n; j++) if (!(this.applesPicked[i] & (1 << j))) c++;
    return c;
  }
  private lowLeft(i: number): number {
    let c = 0;
    for (let j = 0; j < LOW_APPLES; j++) if (!(this.applesPicked[i] & (1 << j))) c++;
    return c;
  }
  private pickApple(i: number, k: number): void {
    this.applesPicked[i] |= 1 << k;
    this.g.garden.appleTrees[i].apples[k].visible = false;
  }

  // ------------------------------------------------------------------ bench
  private sitT = 0;
  private sitDown(): void {
    const g = this.g;
    const bn = g.garden.bench;
    const p = g.player;
    this.seated = true;
    this.sitT = 0;
    p.pos.set(bn.x - 0.12, 0, bn.z);
    p.yaw = bn.yaw;
    p.vel.set(0, 0, 0);
    p.frozen = true;
    p.scripted = true;
    p.seated = true;
    p.startAct('sit');
    g.combat.hideHeld(true);
    g.rig.yaw = -bn.yaw; // look over her shoulder at the pond
    events.emit('toast', {
      text: g.gear.has('rod')
        ? L('Sedíš u jezírka. Klid ti vrací síly. Můžeš rybařit přímo z lavičky.', 'You sit by the pond. The calm restores your strength. You can fish right from the bench.')
        : L('Sedíš u jezírka. Klid ti vrací síly. (S prutem by se tu dalo rybařit.)', 'You sit by the pond. The calm restores your strength. (With a rod you could fish from here.)'),
      kind: 'good',
    });
  }
  private standUp(): void {
    const p = this.g.player;
    this.seated = false;
    p.seated = false;
    p.act = 'none';
    p.frozen = false;
    p.scripted = false;
    p.pos.x -= 0.45;
    this.g.combat.hideHeld(false);
  }

  // ------------------------------------------------------------------ chopping wood
  private startChop(): void {
    const g = this.g;
    const cb = g.garden.choppingBlock;
    const p = g.player;
    p.pos.set(cb.x, 0, cb.z + 0.85);
    p.yaw = Math.PI; // facing the block (north)
    p.vel.set(0, 0, 0);
    p.frozen = true;
    p.startAct('chop');
    g.combat.hideHeld(true);
    const worldAxe = g.combat.worldWeapon('axe');
    if (worldAxe) worldAxe.userData.inUse = true; // she pulled it out of the block
    const axe = weaponModel('axe');
    holdWeapon(axe, 'axe');
    p.rightHand.add(axe);
    const log = cyl(0.16, 0.16, 0.42, '#9a6d41', 7, { y: 0 });
    log.position.set(cb.x, 0.81, cb.z);
    g.scene.add(log);
    this.chop = { t: 0, log, axe, worldAxe, halves: null };
  }

  private updateChop(dt: number): void {
    const c = this.chop!;
    const g = this.g;
    c.t += dt;
    const cb = g.garden.choppingBlock;
    if (!c.halves && c.t >= 0.58) {
      // the log splits in two halves that tip over to the sides
      c.log.visible = false;
      c.halves = [-1, 1].map((sd) => {
        const hgeo = new THREE.CylinderGeometry(0.16, 0.16, 0.42, 7, 1, false, sd < 0 ? 0 : Math.PI, Math.PI);
        const m = new THREE.Mesh(hgeo, new THREE.MeshStandardMaterial({ color: '#9a6d41', flatShading: true, side: THREE.DoubleSide }));
        m.position.set(cb.x, 0.81, cb.z);
        m.castShadow = true;
        m.userData.sd = sd;
        g.scene.add(m);
        return m;
      });
      g.sfx('wood_split');
      g.shake(0.15);
    }
    if (c.halves)
      for (const hm of c.halves) {
        const sd = hm.userData.sd as number;
        const k = Math.min(1, (c.t - 0.58) / 0.35);
        hm.position.x = cb.x + sd * (0.1 + k * 0.45);
        hm.position.y = 0.81 - k * (k * 0.62);
        hm.rotation.z = -sd * k * 1.4;
      }
    if (c.t > 1.5) {
      for (const hm of c.halves ?? []) hm.removeFromParent();
      c.log.removeFromParent();
      c.axe.removeFromParent();
      if (c.worldAxe) c.worldAxe.userData.inUse = false;
      g.combat.hideHeld(false);
      const p = g.player;
      p.act = 'none';
      p.frozen = false;
      this.chop = null;
      this.splits++;
      const left = g.gear.giveOrDrop('firewood', 2);
      g.sfx('pickup');
      events.emit('toast', {
        text: `+2× ${t(ITEMS.firewood.name)}${left ? L(' (leží na zemi)', ' (on the ground)') : ''} – ${L('na prkna, do udírny a na šípy', 'for planks, the smokehouse and arrows')}`,
        kind: 'good',
      });
    }
  }

  // ------------------------------------------------------------------ the junk hole (digging for scrap)
  private buildHole(): void {
    const g = this.g;
    const { x, z } = PROP_ZONES.hole;
    const r = rng(2020);
    const hole = group(
      // a ring of dug-up earth, the dark pit and bits of junk sticking out of it
      cyl(1.15, 1.25, 0.14, '#6b4a2e', 12, { y: 0.07 }),
      cyl(0.82, 0.7, 0.02, '#2a1c12', 12, { y: 0.145 }),
      blob(0.55, '#7a5636', r, 0.3, { x: -1.35, y: 0.1, z: -0.5 }),
      blob(0.4, '#6e4c30', r, 0.3, { x: -1.0, y: 0.08, z: -1.1 }),
      box(0.5, 0.05, 0.3, '#8a8f93', { x: 0.2, y: 0.2, z: -0.25, ry: 0.7, rz: 0.4 }),
      cyl(0.12, 0.12, 0.35, '#7d4a2a', 8, { x: -0.35, y: 0.2, z: 0.15, rx: 1.0, rz: 0.4 }),
      box(0.04, 0.04, 0.6, '#5d6166', { x: 0.05, y: 0.22, z: 0.35, ry: -0.6, rx: 0.5 }),
      cyl(0.18, 0.18, 0.06, '#2b2b2e', 10, { x: 0.45, y: 0.17, z: 0.2, rx: 0.9 }),
    );
    hole.position.set(x, 0, z);
    hole.traverse((o) => (o.receiveShadow = true));
    g.scene.add(hole);
    g.garden.features.push({ kind: 'circle', x, z, r: 1.2, color: '#6b4a2e' });
  }

  private startDig(): void {
    const g = this.g;
    const { x, z } = PROP_ZONES.hole;
    const p = g.player;
    p.pos.set(x, 0, z + 1.15);
    p.yaw = Math.PI; // facing the hole (north)
    p.vel.set(0, 0, 0);
    p.frozen = true;
    p.startAct('dig');
    g.combat.hideHeld(true);
    const worldShovel = g.combat.worldWeapon('shovel');
    if (worldShovel) worldShovel.userData.inUse = true; // she pulled it out of the dirt
    const shovel = weaponModel('shovel');
    // blade down towards the dirt in front of her (the swing grip points it forward-up)
    shovel.rotation.set(0.55, 0, 0);
    p.rightHand.add(shovel);
    if (!this.digBar) {
      this.digBar = h('div', 'drawbar', undefined, g.fadeEl.parentElement ?? document.body);
      this.digFill = h('div', 'fill', undefined, this.digBar);
      this.digFill.style.background = '#c08a4a';
    }
    this.digBar.style.display = 'block';
    this.dig = { t: 0, shovel, worldShovel, clods: [], tossed: 0 };
  }

  private endDig(done: boolean): void {
    const g = this.g;
    const d = this.dig!;
    d.shovel.removeFromParent();
    for (const c of d.clods) c.m.removeFromParent();
    if (d.worldShovel) d.worldShovel.userData.inUse = false;
    g.combat.hideHeld(false);
    const p = g.player;
    p.act = 'none';
    p.frozen = false;
    this.dig = null;
    if (this.digBar) this.digBar.style.display = 'none';
    if (!done) return void events.emit('toast', { text: L('Kopání přerušeno.', 'Digging interrupted.'), kind: 'info' });
    const n = 1 + Math.floor(Math.random() * 3);
    const left = g.gear.giveOrDrop('scrap', n);
    g.sfx('pickup');
    events.emit('toast', { text: `🔩 ${L('Vykopala jsi', 'You dug up')} ${n}× ${t(ITEMS.scrap.name)}${left ? L(' (leží na zemi)', ' (on the ground)') : ''}`, kind: 'good' });
  }

  private updateDig(dt: number): void {
    const d = this.dig!;
    const g = this.g;
    d.t += dt;
    if (this.digFill) this.digFill.style.width = `${Math.round(Math.min(1, d.t / DIG_TIME) * 100)}%`;
    // a clod of earth flies off the blade at the top of every swing
    const swings = Math.floor((d.t - 0.75) / DIG_CYCLE) + 1;
    if (d.t >= 0.75 && swings > d.tossed) {
      d.tossed = swings;
      const { x, z } = PROP_ZONES.hole;
      const m = blob(0.09, '#6b4a2e', Math.random, 0.3);
      m.position.set(x + 0.1, 0.5, z + 0.5);
      g.scene.add(m);
      d.clods.push({ m, v: new THREE.Vector3(-1.6 - Math.random(), 2.4, -0.6 + Math.random() * 0.4) });
      g.sfx('step_grass', { volume: 0.9, pitch: 0.6 + Math.random() * 0.2 });
    }
    for (const c of d.clods) {
      if (c.m.position.y <= 0.05) continue;
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      if (c.m.position.y < 0.05) c.m.position.y = 0.05;
    }
    // moving away cancels (no reward)
    const inp = g.input;
    const moving = inp.isDown('KeyW') || inp.isDown('KeyS') || inp.isDown('KeyA') || inp.isDown('KeyD') || Math.hypot(inp.moveX, inp.moveY) > 0.6;
    if (d.t > 0.4 && moving) return this.endDig(false);
    if (g.state.phase === 'boss' || g.player.dead) return this.endDig(false);
    if (d.t >= DIG_TIME) this.endDig(true);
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
    const smoker = !!this.g.gear.has('smoker');
    if (this.give('honey', smoker ? 2 : 1) === 0) return;
    this.hivesTaken.add(i);
    if (!smoker) {
      this.g.sfx('player_hurt', { volume: 0.5, pitch: 1.3 });
      this.g.shake(0.25);
      events.emit('toast', { text: L('Au! Včely tě poštípaly. Dýmák z dílny by je uklidnil (a dal by víc medu).', 'Ouch! The bees stung you. A smoker from the workbench would calm them (and get more honey).'), kind: 'bad' });
    }
  }

  /** per frame: fishing, chopping, the bench, short arm actions, and jumping for apples */
  update(dt: number): void {
    const g = this.g;
    this.fishing.update(dt);
    if (this.chop) this.updateChop(dt);
    if (this.dig) this.updateDig(dt);
    if (this.pickT > 0) {
      this.pickT -= dt;
      if (this.pickT <= 0 && ['pick', 'bend'].includes(g.player.act)) g.player.act = 'none';
    }
    if (this.seated) {
      this.sitT += dt;
      // resting restores a little health
      if (g.combat.hp < g.combat.maxHp) {
        g.combat.hp = Math.min(g.combat.maxHp, g.combat.hp + dt * 4);
        g.combat.refreshHud();
      }
      const inp = g.input;
      const moving = inp.isDown('KeyW') || inp.isDown('KeyS') || inp.isDown('KeyA') || inp.isDown('KeyD') || Math.hypot(inp.moveX, inp.moveY) > 0.5;
      if (!this.fishing.busy && this.sitT > 0.6 && (moving || g.state.phase === 'boss')) this.standUp();
    }
    this.appleCd -= dt;
    const p = g.player;
    // grandpa's Magnum shells in the top of a dwarf spruce (the Rabbits app hints where)
    const sec = g.garden.secretShells;
    if (sec && g.gear.found.magnum && sec.obj.visible) sec.obj.visible = false;
    if (sec && !g.gear.found.magnum && p.pos.y - p.floorY > 0.45 && p.floorY < 0.5 && Math.hypot(p.pos.x - sec.x, p.pos.z - sec.z) < 1.5) {
      if (this.give('magnum', 6) > 0) {
        g.gear.found.magnum = true;
        sec.obj.visible = false;
        events.emit('toast', { text: L('Krabička v koruně smrčku! Dědovy broky Magnum – bijí skoro dvakrát víc.', 'A box in the top of the spruce! Grandpa\'s Magnum shells – they hit almost twice as hard.'), kind: 'good' });
      }
    }
    if (p.pos.y - p.floorY < 0.45 || this.appleCd > 0 || p.floorY > 0.5) return;
    const trees = g.garden.appleTrees;
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      if (this.applesLeft(i) === 0 || Math.hypot(p.pos.x - tr.x, p.pos.z - tr.z) > 1.9) continue;
      // in the jump you reach the high ones first
      let k = -1;
      for (let j = tr.apples.length - 1; j >= 0; j--)
        if (!(this.applesPicked[i] & (1 << j))) {
          k = j;
          break;
        }
      if (this.give('apple', 1) === 0) {
        this.appleCd = 1;
        return;
      }
      this.pickApple(i, k);
      if (k >= 3) g.achievements.unlock('apple');
      this.appleCd = 0.6;
      return;
    }
  }

  /** every research morning: flowers bloom again, berries ripen, the bees refill, fresh worms */
  newDay(): void {
    this.pickedTomatoes.clear();
    this.applesPicked = this.applesPicked.map(() => 0);
    this.balesTaken.clear();
    this.splits = 0;
    this.fertDays = Math.max(0, this.fertDays - 1);
    // the muck rots into ripe compost overnight
    while (this.compostLoad >= 2) {
      this.compostLoad -= 2;
      this.compostRipe++;
    }
    this.pickedFlowers.clear();
    this.pickedBushes.clear();
    this.hivesTaken.clear();
    this.wormDigs = 0;
    this.sync();
  }

  private sync(): void {
    const G = this.g.garden;
    G.flowers.forEach((f, i) => (f.obj.visible = !this.pickedFlowers.has(i)));
    G.berryBushes.forEach((b, i) => (b.berries.visible = !this.pickedBushes.has(i)));
    G.tomatoes.forEach((tm, i) => (tm.fruit.visible = !this.pickedTomatoes.has(i)));
    G.appleTrees.forEach((tr, i) => tr.apples.forEach((a, k) => (a.visible = !((this.applesPicked[i] ?? 0) & (1 << k)))));
  }

  serialize(): object {
    return {
      flowers: [...this.pickedFlowers],
      bushes: [...this.pickedBushes],
      hives: [...this.hivesTaken],
      worms: this.wormDigs,
      compost: this.compostLoad,
      ripe: this.compostRipe,
      fertDays: this.fertDays,
      tomatoes: [...this.pickedTomatoes],
      appleMask: this.applesPicked,
      bales: [...this.balesTaken],
      splits: this.splits,
    };
  }

  restore(
    d:
      | { flowers: number[]; bushes: number[]; hives: number[]; worms: boolean | number; compost: number; fert?: boolean; ripe?: number; fertDays?: number; tomatoes?: number[]; appleMask?: number[]; bales?: number[]; splits?: number }
      | undefined,
  ): void {
    if (!d) return;
    this.pickedTomatoes = new Set(d.tomatoes ?? []);
    if (d.appleMask && d.appleMask.length === this.applesPicked.length) this.applesPicked = d.appleMask;
    this.balesTaken = new Set(d.bales ?? []);
    this.splits = d.splits ?? 0;
    this.compostRipe = d.ripe ?? 0;
    this.fertDays = d.fertDays ?? (d.fert ? 1 : 0);
    this.pickedFlowers = new Set(d.flowers);
    this.pickedBushes = new Set(d.bushes);
    this.hivesTaken = new Set(d.hives);
    this.wormDigs = d.worms === true ? 3 : d.worms === false ? 0 : d.worms;
    this.compostLoad = d.compost;
    this.sync();
  }
}
