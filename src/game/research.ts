// Research phase controller: hutch construction, breed choice, the fattening loop and feed sources.
import * as THREE from 'three';
import { events } from '../core/events';
import { L, num } from '../core/L';
import { getLang } from '../core/i18n';
import { BREEDS, endAge, refWeight, startAge, type BreedId } from '../data/breeds';
import { HUTCH_RECIPE } from '../data/items';
import { makeRabbit, SWATCH, type RabbitVisual } from '../entities/rabbits';
import type { Line } from '../ui/dialog';
import type { MapMarker } from '../ui/map';
import {
  breedName,
  feedName,
  renderBoxPanel,
  renderBreedSelect,
  randomNames,
  renderLogbook,
  renderScale,
  renderSleep,
} from '../ui/raisingPanels';
import { GARDEN_HALF, HOUSE_SPOTS, LAYOUT } from '../world/garden';
import { HUTCH, HutchModel, hutchPoint } from '../world/hutch';
import { nailGame } from '../ui/nailgame';
import { outcomeText, processGame } from '../ui/processGame';
import { h } from '../ui/dom';
import { ball, box, cone, cyl, group, rng } from '../world/lowpoly';
import type { Game, Interactable } from './game';
import { CYCLES, FEEDS, Raising, type FeedId, type RabbitSim } from './raising';

interface RabbitSlot {
  vis: RabbitVisual;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  wait: number;
  yaw: number;
  onScale: boolean;
  released?: boolean;
}

export interface Elder {
  name: string;
  breed: BreedId;
  weight: number;
  alive: boolean;
}

interface Spot {
  x: number;
  z: number;
  obj: THREE.Object3D;
  avail: boolean;
}

/** the bed in the bedroom (you sleep there, not on the sofa) */
const SOFA = HOUSE_SPOTS.sleep;
const SACK = { x: LAYOUT.barn.x - 3.1, z: LAYOUT.barn.z - 3.0 };
const HAYRACK = { x: LAYOUT.barn.x - 0.4, z: LAYOUT.barn.z - 3.2 };
const STRAW = { x: LAYOUT.barn.x + 2.4, z: LAYOUT.barn.z - 1.5 };
const TAP = { x: LAYOUT.house.x + 7.45, z: LAYOUT.house.z + 2.5 };
const TURBO = { x: 3.0, z: GARDEN_HALF - 3.5 };
/** feed sources + bed (the free-play farm shows them on the map too) */
export const FEED_SPOTS = { sack: SACK, hayrack: HAYRACK, straw: STRAW, tap: TAP, bed: SOFA };

export class Research {
  readonly hutch = new HutchModel();
  raising: Raising | null = null;
  private slots: RabbitSlot[] = [];
  private building = -1;
  private carrots: Spot[] = [];
  private kales: Spot[] = [];
  private dandelions: Spot[] = [];
  private turboLeft = 0;
  private turboObj: THREE.Object3D | null = null;
  /** three older rabbits from last year's group (upper tier); processed at the start of period 2 */
  elders: Elder[] = [];
  private elderSlots: RabbitSlot[] = [];
  private logTab = { i: 0 };
  private breedState: { sel: BreedId | null; names: string[] } = { sel: null, names: [] };
  private rand = rng(99);
  private tmpV = new THREE.Vector3();
  /** true while a scripted sequence runs (no new interactions) */
  busy = false;
  onFinished: (() => void) | null = null;

  constructor(private g: Game) {
    g.scene.add(this.hutch.root);
    this.hutch.setBuildProgress(0);
    this.buildSources();
    this.registerInteractables();
    // phone apps: the electronic lab logbook
    g.hud.phoneApps.push({
      id: 'log',
      icon: '📖',
      color: '#8a5a2b',
      cls: 'log',
      name: () => L('Deník', 'Logbook'),
      visible: () => !!this.raising,
      render: (el) => renderLogbook(el, this.raising!, this.logTab, () => this.g.hud.refresh()),
    });
  }

  // ------------------------------------------------------------------ world props
  private buildSources(): void {
    const s = this.g.scene;
    // pellet sack + scoop
    const sack = group(
      cyl(0.32, 0.36, 0.8, '#b79463', 8, { y: 0.4 }),
      cyl(0.2, 0.32, 0.18, '#a98757', 8, { y: 0.88 }),
      box(0.4, 0.25, 0.02, '#2f6b4f', { y: 0.45, z: 0.34 }),
    );
    sack.position.set(SACK.x, 0, SACK.z);
    s.add(sack);
    // hay rack
    const hay = group(box(1.4, 0.08, 0.7, '#7a5634', { y: 0.6 }), box(1.3, 0.5, 0.6, '#b9b05a', { y: 0.9 }));
    for (const dx of [-0.65, 0.65]) hay.add(box(0.08, 1.2, 0.08, '#7a5634', { x: dx, y: 0.6 }));
    hay.position.set(HAYRACK.x, 0, HAYRACK.z);
    s.add(hay);
    this.g.garden.colliders.addBox(HAYRACK.x, HAYRACK.z, 1.4, 0.7);
    this.g.garden.colliders.addCircle(SACK.x, SACK.z, 0.36);
    // water tap on the house wall + bucket
    const tap = group(
      cyl(0.03, 0.03, 0.9, '#7b8288', 6, { y: 0.45 }),
      box(0.18, 0.05, 0.05, '#7b8288', { y: 0.9, x: 0.07 }),
      box(0.12, 0.04, 0.04, '#d14b3a', { y: 0.98, x: 0.02 }),
      cyl(0.16, 0.13, 0.28, '#4a7fb5', 8, { y: 0.14, x: 0.35 }),
    );
    tap.position.set(TAP.x, 0, TAP.z);
    s.add(tap);
    // carrots: two bed rows
    const beds = LAYOUT.beds;
    for (const row of [0, 2])
      for (let k = 0; k < 6; k++) {
        const x = beds.x - beds.w / 2 + 2 + k * ((beds.w - 4) / 5);
        const z = beds.z - beds.d / 2 + 1 + row * 2.1 + 0.35; // inside the bed (1.3 deep), beside the centre plant row
        const o = group(
          cone(0.06, 0.2, '#f07c1f', 5, { y: 0.27, rx: Math.PI }),
          cone(0.05, 0.3, '#3f9a35', 4, { y: 0.45, x: 0.03 }),
          cone(0.05, 0.3, '#4fae3f', 4, { y: 0.45, x: -0.03, rz: 0.3 }),
        );
        o.position.set(x, 0, z);
        o.visible = false;
        s.add(o);
        this.carrots.push({ x, z, obj: o, avail: false });
      }
    // kale in the greenhouse (north planter row)
    const gh = LAYOUT.greenhouse;
    for (let k = 0; k < 4; k++) {
      const x = gh.x - gh.w / 2 + 0.8 + k * 1.8;
      const z = gh.z - 1.4;
      const o = new THREE.Group();
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2;
        o.add(cone(0.11, 0.42, j % 2 ? '#2f7a3a' : '#3d8f45', 4, { x: Math.cos(a) * 0.16, y: 0.52, z: Math.sin(a) * 0.16, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 }));
      }
      o.add(ball(0.13, '#2a6b33', 0, { y: 0.45 }));
      o.position.set(x, 0, z);
      o.visible = false;
      s.add(o);
      this.kales.push({ x, z, obj: o, avail: false });
    }
    // dandelion spots (respawn each session at random lawn positions)
    for (let i = 0; i < 8; i++) {
      const o = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        o.add(cone(0.06, 0.25, '#3f8a3a', 3, { x: Math.cos(a) * 0.12, y: 0.05, z: Math.sin(a) * 0.12, rx: Math.PI / 2.4, ry: -a }));
        o.add(ball(0.06, '#f2d23b', 0, { x: Math.cos(a) * 0.18, y: 0.18 + (k % 2) * 0.06, z: Math.sin(a) * 0.18 }));
      }
      o.visible = false;
      s.add(o);
      this.dandelions.push({ x: 0, z: 0, obj: o, avail: false });
    }
  }

  /** compost spread on the beds: the picked carrots sprout again (not on the final weighing day) */
  regrowCarrots(): number {
    if (this.raising ? this.raising.finished : !this.g.farm && !this.g.survival) return 0;
    let n = 0;
    for (const c of this.carrots)
      if (!c.avail) {
        c.avail = true;
        c.obj.visible = true;
        n++;
      }
    return n;
  }

  /** a new day's carrots, kale, dandelions and junk (also used by the free-play farm) */
  spawnSessionFood(): void {
    this.g.gear.spawnScrap();
    if (this.raising?.finished) {
      // final weighing day: no more feeding – nothing grows back
      for (const c of [...this.carrots, ...this.kales, ...this.dandelions]) {
        c.avail = false;
        c.obj.visible = false;
      }
      return;
    }
    for (const c of [...this.carrots, ...this.kales]) {
      c.avail = true;
      c.obj.visible = true;
    }
    const occupied = (x: number, z: number) =>
      this.g.garden.colliders.list.some((c) =>
        c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r + 1.2 : Math.abs(x - c.x) < c.hw + 1.2 && Math.abs(z - c.z) < c.hd + 1.2,
      );
    for (const d of this.dandelions) {
      for (let tries = 0; tries < 300; tries++) {
        const x = (this.rand() * 2 - 1) * (GARDEN_HALF - 4);
        const z = (this.rand() * 2 - 1) * (GARDEN_HALF - 4);
        // only on open lawn: never inside buildings (barn, shed, greenhouse…), beds or next to props
        if (occupied(x, z) || Math.abs(x) < 2.5 || !this.g.garden.isFree(x, z)) continue;
        d.x = x;
        d.z = z;
        break;
      }
      d.obj.position.set(d.x, 0, d.z);
      d.obj.visible = true;
      d.avail = true;
    }
  }

  private spawnTurbo(): void {
    if (this.turboObj) return;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#8de04a';
    x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#1b1b1b';
    x.font = 'bold 22px Arial Black, sans-serif';
    x.textAlign = 'center';
    x.fillText('BUNNY', 64, 34);
    x.fillText('BOOST™', 64, 58);
    x.font = 'bold 44px sans-serif';
    x.fillText('☢', 64, 108);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const bag = group(cyl(0.3, 0.34, 0.75, '#7bcf3a', 8, { y: 0.38 }), cyl(0.18, 0.3, 0.16, '#6bb82f', 8, { y: 0.83 }));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    label.position.set(0, 0.4, 0.33);
    bag.add(label);
    const glow = new THREE.PointLight('#9dff5a', 1.5, 3);
    glow.position.y = 0.9;
    bag.add(glow);
    bag.position.set(TURBO.x, 0, TURBO.z);
    bag.rotation.y = -0.5;
    this.g.scene.add(bag);
    this.turboObj = bag;
    this.turboLeft = 40;
  }

  // ------------------------------------------------------------------ interactions
  private registerInteractables(): void {
    const I = (it: Interactable) => this.g.interactables.push(it);
    const raisingOn = () => this.g.state.phase === 'raise' && !this.busy;
    /** feeding is over on the final weighing day */
    const feedOn = () => raisingOn() && !this.raising?.finished;
    const site = hutchPoint(0, HUTCH.depth / 2 + 1.2);
    I({
      x: site.x,
      z: site.z,
      radius: 3.0,
      label: () => L('Postavit králíkárnu', 'Build the rabbit hutch'),
      enabled: () => this.g.state.phase === 'collect' && this.g.tutorialDone() && this.building < 0,
      act: () => this.tryBuild(),
    });
    for (let i = 0; i < 3; i++) {
      const bp = hutchPoint((i - 1) * HUTCH.boxW, HUTCH.depth / 2 + 0.6);
      I({
        x: bp.x,
        z: bp.z,
        radius: 0.95,
        label: () => {
          const r = this.raising?.rabbits[i];
          return `${L('Box', 'Box')} ${i + 1}: ${r?.name ?? ''}`;
        },
        enabled: () => raisingOn() && !!this.raising,
        act: () => this.openBox(i),
      });
    }
    I({
      x: SACK.x,
      z: SACK.z + 0.6,
      radius: 1.6,
      label: () => L('Nabrat granule (KKS)', 'Scoop pellets'),
      enabled: feedOn,
      act: () => this.take('pellets', 30, L('Plná odměrka granulí', 'Scoops of pellets')),
    });
    I({
      x: HAYRACK.x,
      z: HAYRACK.z + 0.7,
      radius: 1.6,
      label: () => L('Vzít seno', 'Take hay'),
      enabled: feedOn,
      act: () => this.take('hay', 12, L('Seno', 'Hay')),
    });
    I({
      x: STRAW.x,
      z: STRAW.z,
      radius: 1.5,
      label: () => L('Vzít slámu na podestýlku', 'Take straw for bedding'),
      enabled: feedOn,
      act: () => this.take('straw', 3, L('Sláma', 'Straw')),
    });
    I({
      x: TAP.x + 0.4,
      z: TAP.z,
      radius: 1.6,
      label: () => L('Natočit vodu do kbelíku', 'Fill the water bucket'),
      enabled: feedOn,
      act: () => this.take('water', 3, L('Voda', 'Water')),
    });
    this.carrots.forEach((c) =>
      I({
        x: c.x,
        z: c.z,
        radius: 1.0,
        label: () => L('Vytrhnout mrkev', 'Pull carrots'),
        enabled: () => feedOn() && c.avail,
        act: () => {
          if (this.take('carrot', this.g.nature.fertilized ? 3 : 2, this.g.nature.fertilized ? L('Mrkev (pohnojený záhon)', 'Carrot (fertilised bed)') : L('Mrkev', 'Carrot')) > 0) {
            c.avail = false;
            c.obj.visible = false;
          }
        },
      }),
    );
    this.kales.forEach((c) =>
      I({
        x: c.x,
        z: c.z,
        radius: 1.0,
        label: () => L('Natrhat kapustu', 'Pick kale'),
        enabled: () => feedOn() && c.avail,
        act: () => {
          if (this.take('kale', 2, L('Kapusta', 'Kale')) > 0) {
            c.avail = false;
            c.obj.visible = false;
          }
        },
      }),
    );
    this.dandelions.forEach((d) =>
      I({
        get x() {
          return d.x;
        },
        get z() {
          return d.z;
        },
        radius: 1.2,
        label: () => L('Natrhat pampelišky', 'Pick dandelions'),
        enabled: () => feedOn() && d.avail,
        act: () => {
          if (this.take('dandelion', 3, L('Pampelišky', 'Dandelions')) > 0) {
            d.avail = false;
            d.obj.visible = false;
          }
        },
      }),
    );
    I({
      x: TURBO.x,
      z: TURBO.z,
      radius: 1.6,
      label: () => `${L('Vzít', 'Take')} BunnyBoost™ (${this.turboLeft})`,
      enabled: () => feedOn() && !!this.turboObj && this.turboLeft > 0,
      act: () => {
        const n = this.take('turbo', Math.min(10, this.turboLeft), 'BunnyBoost™');
        this.turboLeft -= n;
        if (this.turboLeft <= 0 && this.turboObj) this.turboObj.visible = false;
      },
    });
    I({
      x: SOFA.x,
      z: SOFA.z,
      radius: 1.8,
      label: () => L('Jít spát do postele (ukončit den)', 'Go to bed (end the day)'),
      enabled: () => raisingOn() && !!this.raising && !this.raising.finished,
      act: () => this.openSleep(),
    });
  }

  /** Add up to `max` (limited by stack room); returns added count. */
  private take(id: string, max: number, label: string): number {
    const inv = this.g.state.inventory;
    const room = inv.room(id);
    const n = Math.min(max, room);
    if (n <= 0) {
      events.emit('toast', { text: L('Už neuneseš víc.', "You can't carry more."), kind: 'bad' });
      return 0;
    }
    inv.add(id, n);
    events.emit('toast', { text: `+${n}× ${label}`, kind: 'good' });
    this.g.sfx('pickup');
    return n;
  }

  // ------------------------------------------------------------------ build
  private tryBuild(): void {
    const inv = this.g.state.inventory;
    if (!inv.has(HUTCH_RECIPE)) {
      events.emit('toast', { text: L('Ještě ti chybí materiál.', 'You are still missing materials.'), kind: 'bad' });
      return;
    }
    for (const [id, n] of Object.entries(HUTCH_RECIPE)) if (id !== 'hammer') inv.remove(id, n);
    this.building = 0;
    this.busy = true;
    this.g.player.frozen = true;
    this.g.state.phase = 'build';
    this.g.garden.hutchSite.visible = false;
    this.hutch.addColliders(this.g.garden.colliders);
    // stand in front of the hutch facing it
    const stand = hutchPoint(0.5, HUTCH.depth / 2 + 1.3);
    this.g.player.pos.set(stand.x, 0, stand.z);
    this.g.player.yaw = HUTCH.faceYaw;
    this.g.refreshObjective();
    this.hutch.setBuildProgress(0.05);
    nailGame(this.g.hud, {
      title: L('Stavba králíkárny', 'Building the hutch'),
      nails: 10,
      onHit: (d, n) => {
        this.hutch.setBuildProgress(Math.max(0.05, d / n));
        this.g.sfx('hammer');
        this.g.player.swing = 0.5;
        setTimeout(() => (this.g.player.swing = -1), 150);
      },
      onMiss: () => {
        this.g.sfx('player_hurt', { volume: 0.4, pitch: 1.4 });
        this.g.shake(0.15);
      },
      onDone: () => {
        this.hutch.setBuildProgress(1);
        this.building = 1;
        this.busy = false;
        this.afterBuild();
      },
    });
  }

  // ------------------------------------------------------------------ breed choice
  private async afterBuild(): Promise<void> {
    this.g.player.frozen = false;
    this.g.player.swing = -1;
    this.g.sfx('build_done');
    this.g.achievements.unlock('hutch');
    events.emit('toast', { text: L('Králíkárna postavena!', 'Hutch built!'), kind: 'good' });
    await this.g.say([
      this.sup(L('Výborně, {name}! Králíkárna vypadá jako z učebnice.', 'Excellent, {name}! The hutch looks textbook-perfect.')),
      this.sup(
        L(
          'Teď to hlavní: vyberte si plemeno. U každého máte data z odborných studií – přírůstky, spotřebu krmiva i jatečnou výtěžnost. Vaše výsledky s nimi pak porovnáme.',
          'Now the main thing: pick a breed. Each has data from scientific studies – gains, feed intake and dressing percentage. We will compare your results with them.',
        ),
      ),
    ]);
    this.g.state.phase = 'choose';
    this.breedState.names = getLang() === 'en' ? ['Bobby', 'Fluffy', 'Hoppy'] : ['Bobek', 'Chlupáč', 'Hopsalka'];
    const render = (el: HTMLDivElement) =>
      renderBreedSelect(el, this.breedState, SWATCH, () => this.chooseBreed(), () => this.g.hud.refresh());
    this.g.hud.openPhone('breeds', { id: 'breeds', icon: '🐇', color: '#b0476a', name: () => L('Výběr plemene', 'Choose a breed'), render }, false);
  }

  private async chooseBreed(): Promise<void> {
    const id = this.breedState.sel!;
    this.g.hud.closeWindow();
    this.raising = new Raising(id, this.breedState.names);
    this.raising.openFirstFeedRow();
    const eb: BreedId = id === 'nzw' ? 'cal' : 'nzw';
    // last year's rabbits: random names every game (not the same three each test run)
    const en = randomNames(3, this.breedState.names);
    this.elders = en.map((name) => ({ name, breed: eb, weight: Math.round(3600 + this.rand() * 700), alive: true }));
    this.busy = true;
    await this.g.fade(() => {
      this.spawnRabbits(id);
      this.spawnElders();
      this.spawnSessionFood();
      const stand = hutchPoint(0, HUTCH.depth / 2 + 1.9);
      this.g.player.pos.set(stand.x, 0, stand.z);
      this.g.player.yaw = HUTCH.faceYaw;
    });
    const b = BREEDS[id];
    await this.g.say([
      {
        who: 'narrator',
        name: L('Druhý den ráno', 'Next morning'),
        text: L(
          `Chovatel přivezl tři odstavená králíčata plemene ${b.nameCs} (je jim ${startAge(b)} dní) do spodních boxů. Do horních nastěhoval tři starší králíky z loňského pokusu vedoucího.`,
          `The breeder delivered three weaned ${b.nameEn} kits (${startAge(b)} days old) into the lower boxes. Into the upper ones he moved three older rabbits from the supervisor's last-year trial.`,
        ),
      },
      this.sup(
        L(
          'Ti tři nahoře jsou staří známí z loňska – o ně se starám já, krmení mají automaticky. Za dva dny je společně zpracujeme, ať si jatečný rozbor nacvičíte dřív, než půjde o vaše data.',
          'The three upstairs are old friends from last year – I take care of them, they are fed automatically. In two days we will process them together, so you practise the carcass analysis before your own data are at stake.',
        ),
      ),
      this.sup(
        L(
          'Postup je jednoduchý: každé ráno všechny tři zvažte (box → Zvážit) a hmotnost hned zapište do deníku [J].',
          'The routine is simple: every morning weigh all three (box → Weigh) and write the weight into the logbook [J] right away.',
        ),
      ),
      this.sup(
        L(
          `Pak je nakrmte na celé období – ${num(this.raising.interval, 1)} dne. Granule a seno jsou ve stodole, mrkev na záhonech, kapusta ve skleníku, pampelišky na trávníku. Do deníku zapište CELKOVÉ podané krmivo v gramech.`,
          `Then feed them for the whole period – ${num(this.raising.interval, 1)} days. Pellets and hay are in the barn, carrots in the beds, kale in the greenhouse, dandelions on the lawn. Write the TOTAL feed given in grams into the logbook.`,
        ),
      ),
      this.sup(
        L(
          'Nezapomeňte na vodu (kohoutek na boku domu) a čistou podestýlku. Večer jděte spát – postel máte v ložnici. A pište přesně – chyby v deníku vás budou stát body u obhajoby!',
          "Don't forget water (tap on the side of the house) and clean bedding. In the evening go to bed – it is in the bedroom. And be precise – logbook errors will cost you at the defence!",
        ),
      ),
    ]);
    this.g.state.phase = 'raise';
    this.busy = false;
    this.g.refreshObjective();
    this.g.save();
  }

  private sup(text: string): Line {
    return { who: 'supervisor', name: L('doc. Ušák (telefon)', 'Prof. Ušák (phone)'), text: text.split('{name}').join(this.g.state.playerName) };
  }

  private spawnRabbits(id: BreedId): void {
    for (let i = 0; i < 3; i++) {
      const vis = makeRabbit(id, i + 1);
      const a = this.hutch.boxAnchors[i];
      vis.root.position.copy(a);
      this.g.scene.add(vis.root);
      this.slots.push({ vis, pos: a.clone(), target: a.clone(), wait: 1 + i, yaw: 0, onScale: false });
    }
    this.syncVisuals();
  }

  private spawnElders(): void {
    for (const s of this.elderSlots) this.g.scene.remove(s.vis.root);
    this.elderSlots = [];
    this.elders.forEach((e, i) => {
      const vis = makeRabbit(e.breed, 20 + i);
      vis.setGrowth(1.12);
      const a = this.hutch.boxAnchors[3 + i];
      vis.root.position.copy(a);
      vis.root.visible = e.alive;
      this.g.scene.add(vis.root);
      this.elderSlots.push({ vis, pos: a.clone(), target: a.clone(), wait: 2 + i, yaw: 0, onScale: false, released: !e.alive });
      this.hutch.setBoxState(3 + i, { food: e.alive, water: e.alive, dirty: false });
    });
  }

  /** The supervisor wants the older rabbits processed (from period 2 on). */
  eldersDue(): boolean {
    return !!this.raising && this.raising.session >= 1 && this.elders.some((e) => e.alive);
  }

  /** Slaughter table during the research: process the older rabbits (practice, not part of the study). */
  openElderTable(): void {
    const render = (el: HTMLDivElement) => {
      h('h2', '', L('Cvičný jatečný rozbor', 'Practice carcass analysis'), el);
      h('p', 'small', L('Starší králíci z loňského pokusu – nejsou součástí tvé studie. Ideální na nácvik zpracování krok za krokem.', "Older rabbits from last year's trial – not part of your study. Ideal for practising the processing step by step."), el);
      const acts = h('div', 'acts', undefined, el);
      this.elders.forEach((e) => {
        if (!e.alive) return;
        const b = h('button', 'primary', `${e.name} (${num(e.weight)} g)`, acts);
        b.onclick = () => this.slaughterElder(e);
      });
    };
    this.g.hud.openCustom('', render);
  }

  private async slaughterElder(e: Elder): Promise<void> {
    this.g.hud.closeWindow();
    const i = this.elders.indexOf(e);
    const live = Math.round(e.weight * 0.97);
    const dp = Math.round((BREEDS[e.breed].dp - 1.5 + (this.rand() - 0.5) * 2) * 100) / 100;
    const carcass = Math.round((live * dp) / 100);
    // processing mini-game (practice: only a rating / pelt grade, the numbers above stay)
    const pg = await processGame(this.g, { name: e.name, breed: e.breed, live, carcass });
    await this.g.fade(() => {
      e.alive = false;
      const s = this.elderSlots[i];
      if (s) {
        s.vis.root.visible = false;
        s.released = true;
      }
      this.hutch.setBoxState(3 + i, { food: false, water: false, dirty: true });
    }, 900);
    this.g.sfx('bone_crack', { volume: 0.4 });
    const gear = this.g.gear;
    const dropped = gear.giveOrDrop('skin', 1) + gear.giveOrDrop('meat', 2 + pg.bonusMeat) + gear.giveOrDrop('paw', 4) + gear.giveOrDrop('bones', 1) + gear.giveOrDrop('cloth', 1);
    if (dropped > 0)
      events.emit('toast', { text: L('Inventář je plný – zbytek leží na zemi u stolu.', 'Inventory full – the rest is lying on the ground by the table.'), kind: 'info' });
    const left = this.elders.filter((x) => x.alive).length;
    this.g.hud.openCustom(
      '',
      (el) => {
        h('h2', '', `${L('Cvičný rozbor', 'Practice analysis')}: ${e.name}`, el);
        const tb = h('table', '', undefined, el);
        tb.style.cssText = 'width:100%;font-size:15px;border-collapse:collapse;margin:6px 0 10px';
        const row = (k: string, v: string, hl = false) => {
          const tr = h('tr', '', undefined, tb);
          h('td', '', k, tr).style.padding = '4px 0';
          const td = h('td', '', v, tr);
          td.style.cssText = `text-align:right;font-weight:800;${hl ? 'color:var(--accent);font-size:20px' : ''}`;
        };
        row(L('Porážková hmotnost', 'Slaughter weight'), `${num(live)} g`);
        row(L('Jatečný trup', 'Carcass'), `${num(carcass)} g`);
        row(L('Jatečná výtěžnost', 'Dressing percentage'), `${num(dp, 2)} %`, true);
        row(L('Zpracování', 'Processing'), outcomeText(pg));
        h('p', 'small', L(`Získáno: kůže 1×, maso ${2 + pg.bonusMeat}×, tlapky 4×, kosti 1×, hadr 1×. V dílně v kůlně si z toho můžeš něco vyrobit.`, `Gained: skin 1×, meat ${2 + pg.bonusMeat}×, paws 4×, bones 1×, rag 1×. You can craft something from it at the shed workbench.`), el);
        const b2 = h('button', 'primary', L('Pokračovat', 'Continue'), el);
        b2.onclick = () => {
          this.g.hud.closeWindow();
          this.g.refreshObjective();
          if (left === 0)
            void this.g.say([
              this.sup(
                L(
                  'Hotovo? Výborně, ruka vám nezaváhala. Kůže, kosti a tlapky si nechte – v dílně v kůlně z nich něco užitečného vyrobíte. A teď zpátky k vašim třem.',
                  'Done? Excellent, your hand did not shake. Keep the skins, bones and paws – you can make something useful at the shed workbench. And now back to your three.',
                ),
              ),
            ]);
          this.g.save();
        };
      },
      false,
    );
  }

  /** the automatic drinker (workbench) keeps every rabbit watered and shows its bottles */
  syncAutoWater(): void {
    const on = !!this.g.gear.flags.autowater;
    this.hutch.setAutoWater(on);
    if (on && this.raising) for (const r of this.raising.rabbits) r.watered = true;
  }

  syncVisuals(): void {
    const R = this.raising;
    this.syncAutoWater();
    this.g.farm?.syncVisuals();
    if (!R) return;
    const b = R.breed;
    const w0 = refWeight(b, startAge(b));
    const w1 = refWeight(b, endAge(b));
    R.rabbits.forEach((r, i) => {
      const s = this.slots[i];
      if (!s) return;
      s.vis.setGrowth(Math.max(0.5, Math.min(1.15, 0.55 + (0.45 * (r.weight - w0)) / (w1 - w0))));
      this.hutch.setBoxState(i, { food: R.fedGrams(r) > 0, water: r.watered, dirty: r.dirty >= 2 });
    });
  }

  // ------------------------------------------------------------------ box & scale
  private openBox(i: number): void {
    const R = this.raising!;
    const r = R.rabbits[i];
    const inv = this.g.state.inventory;
    this.g.sfx('ui_open');
    const render = (el: HTMLDivElement) =>
      renderBoxPanel(el, i, R, r, inv, {
        feed: (id: FeedId, n: number) => {
          if (!inv.remove(id, n)) return;
          R.feed(r, id, n);
          this.g.sfx('pour_feed');
          if (id === 'turbo') this.g.sfx('rabbit_squeak', { pitch: 0.7 });
          this.syncVisuals();
          this.g.hud.refresh();
          this.g.refreshObjective();
        },
        water: () => {
          if (!inv.remove('water', 1)) {
            events.emit('toast', { text: L('Nemáš vodu – natoč ji u kohoutku na boku domu.', 'No water – fill the bucket at the tap by the house.'), kind: 'bad' });
            return;
          }
          r.watered = true;
          this.syncVisuals();
          this.g.hud.refresh();
          this.g.refreshObjective();
        },
        clean: () => {
          if (!inv.remove('straw', 1)) {
            events.emit('toast', { text: L('Potřebuješ slámu ze stodoly.', 'You need straw from the barn.'), kind: 'bad' });
            return;
          }
          r.dirty = 0;
          r.cleanedNow = true;
          // the old bedding goes on the compost
          this.g.gear.giveOrDrop('muck', 1);
          events.emit('toast', { text: L('+1× hnůj s podestýlkou – vysyp ho na kompost', '+1× dirty bedding – dump it on the compost'), kind: 'info' });
          this.syncVisuals();
          this.g.hud.refresh();
          this.g.refreshObjective();
        },
        weigh: () => this.weigh(i),
        log: () => {
          this.g.hud.closeWindow();
          this.openLogbook();
        },
        close: () => this.g.hud.closeWindow(),
      });
    this.g.hud.openCustom('', render);
  }

  private weigh(i: number): void {
    const R = this.raising!;
    const r = R.rabbits[i];
    const value = R.weigh(r);
    const slot = this.slots[i];
    slot.onScale = true;
    slot.vis.root.position.copy(this.hutch.scalePlate);
    let settled = false;
    let shown = '— g';
    const done = () => {
      slot.onScale = false;
      slot.vis.root.position.copy(slot.pos);
      this.g.hud.closeWindow();
      this.g.refreshObjective();
    };
    const render = (el: HTMLDivElement) =>
      renderScale(el, `${r.name} · ${breedName(R.breed)}`, shown, settled, done, () => {
        const { weightRow } = R.currentRows(r);
        weightRow.weightEntered = weightRow.weightTrue ?? value;
        events.emit('toast', { text: L(`📖 Zapsáno do deníku: ${r.name} ${num(weightRow.weightEntered)} g`, `📖 Logged: ${r.name} ${num(weightRow.weightEntered)} g`), kind: 'good' });
        this.g.sfx('ui_click');
        done();
      });
    this.g.hud.openCustom('', render, false);
    let t = 0;
    const tick = () => {
      t += 0.12;
      if (t < 1.6) {
        const jitter = Math.round((Math.random() - 0.5) * 400 * (1.6 - t));
        shown = `${num(value + jitter)} g`;
        this.hutch.setScaleDisplay(`${value + jitter} g`);
        this.g.hud.refresh();
        setTimeout(tick, 120);
      } else {
        settled = true;
        shown = `${num(value)} g`;
        this.hutch.setScaleDisplay(`${value} g`);
        this.g.sfx('scale_beep');
        this.g.hud.refresh();
      }
    };
    tick();
  }

  openLogbook(): void {
    if (!this.raising) {
      events.emit('toast', { text: L('Deník zatím nemáš – nejdřív postav králíkárnu.', 'No logbook yet – build the hutch first.'), kind: 'info' });
      return;
    }
    // the logbook is an app on the phone
    if (this.g.hud.window === 'phone') this.g.hud.phoneGo('log');
    else this.g.hud.openPhone('log');
  }

  // ------------------------------------------------------------------ sleep
  private openSleep(): void {
    const R = this.raising!;
    const warnings: string[] = [];
    let blocking: string | null = null;
    const unweighed = R.rabbits.filter((r) => !r.weighedThisSession).map((r) => r.name);
    if (unweighed.length) blocking = L(`Nejdřív zvaž: ${unweighed.join(', ')}.`, `Weigh first: ${unweighed.join(', ')}.`);
    else if (this.eldersDue()) blocking = L('Nejdřív zpracuj starší králíky na porážkovém stole (vedoucí čeká).', 'First process the older rabbits at the slaughter table (the supervisor is waiting).');
    for (const r of R.rabbits) {
      if (R.fedGrams(r) === 0) warnings.push(L(`${r.name} nemá žádné krmivo!`, `${r.name} has no feed!`));
      if (!r.watered && !this.g.gear.flags.autowater) warnings.push(L(`${r.name} nemá vodu.`, `${r.name} has no water.`));
      if (r.dirty >= 2) warnings.push(L(`${r.name} má špinavý box.`, `${r.name}'s box is dirty.`));
      const { weightRow, feedRow } = R.currentRows(r);
      if (weightRow.weightEntered === null) warnings.push(L(`Chybí zápis hmotnosti: ${r.name}.`, `Weight not logged: ${r.name}.`));
      if (feedRow && feedRow.feedEntered === null) warnings.push(L(`Chybí zápis krmiva: ${r.name}.`, `Feed not logged: ${r.name}.`));
    }
    this.g.hud.openCustom('', (el) =>
      renderSleep(
        el,
        warnings,
        blocking,
        () => {
          this.g.hud.closeWindow();
          this.sleep();
        },
        () => this.g.hud.closeWindow(),
      ),
    );
  }

  private async sleep(): Promise<void> {
    const R = this.raising!;
    this.busy = true;
    const before = R.accuracy();
    let reports: ReturnType<Raising['sleep']> = [];
    if (this.g.gear.flags.autowater) for (const r of R.rabbits) r.watered = true;
    await this.g.fade(() => {
      reports = R.sleep();
      this.g.gear.refillLine();
      this.g.nature.newDay();
      this.spawnSessionFood();
      if (R.session === 1) this.spawnTurbo();
      this.syncVisuals();
      this.g.player.pos.set(SOFA.x, 0, SOFA.z + 0.6);
      this.g.nextMorning(R.session);
    }, 1400);
    const after = R.accuracy();
    const newErr = after.total - before.total - (after.correct - before.correct);
    const lines: Line[] = [];
    lines.push({
      who: 'narrator',
      name: L(`Den ${R.day}`, `Day ${R.day}`),
      text: R.finished
        ? L(`Králíkům je ${Math.round(R.age)} dní. Výkrm je u konce – čeká tě poslední vážení.`, `The rabbits are ${Math.round(R.age)} days old. Fattening is over – one last weighing.`)
        : L(`Králíkům je ${Math.round(R.age)} dní. Období ${R.session + 1}/${CYCLES}.`, `The rabbits are ${Math.round(R.age)} days old. Period ${R.session + 1}/${CYCLES}.`),
    });
    const sick = reports.filter((r) => r.reasons.includes('starved') || r.reasons.includes('nowater'));
    if (sick.length)
      lines.push({
        who: 'narrator',
        name: '⚠',
        text: L(`${sick.map((s) => s.rabbit).join(', ')} vypadá zesláble. Hlad a žízeň brzdí růst!`, `${sick.map((s) => s.rabbit).join(', ')} looks weak. Hunger and thirst slow growth!`),
      });
    if (newErr > 0)
      lines.push(
        this.sup(
          L(
            `{name}, kontroloval jsem váš deník – ${newErr} ${newErr === 1 ? 'záznam nesedí nebo chybí' : 'záznamy nesedí nebo chybí'}. Takhle u obhajoby neprojdeme!`,
            `{name}, I checked your logbook – ${newErr} ${newErr === 1 ? 'entry is wrong or missing' : 'entries are wrong or missing'}. That won't pass at the defence!`,
          ),
        ),
      );
    if (R.session === 1 && this.elders.some((e) => e.alive))
      lines.push(
        this.sup(
          L(
            'Dobré ráno, {name}! Dnes je den D pro ty tři starší nahoře. Porážkový stůl jsem rozložil po zahradě – desku a čtyři nohy vám ukáže mapa. Sestavte ho u králíkárny a starší králíky zpracujte. Vaše tři samozřejmě normálně zvažte a nakrmte.',
            'Good morning, {name}! Today is D-day for the three older ones upstairs. I left the slaughter table in pieces around the garden – the map shows the top and four legs. Assemble it by the hutch and process the older rabbits. Weigh and feed your three as usual, of course.',
          ),
        ),
      );
    if (R.session === 1)
      lines.push({
        who: 'narrator',
        name: L('U branky', 'By the gate'),
        text: L(
          'U branky leží zelený pytel: „BunnyBoost™ – revoluční krmivo, +25 % přírůstku! Vzorek zdarma od firmy GeneHop s.r.o.“ Pytel slabě světélkuje… Hmm.',
          'A green sack lies by the gate: "BunnyBoost™ – revolutionary feed, +25% gain! Free sample from GeneHop Ltd." The sack glows faintly… Hmm.',
        ),
      });
    await this.g.say(lines);
    this.busy = false;
    this.g.refreshObjective();
    this.g.save();
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number): void {
    const R = this.raising;
    if (!R) return;
    this.elderSlots.forEach((s, i) => {
      if (s.released) return;
      s.wait -= dt;
      if (s.wait <= 0) {
        s.wait = 2 + this.rand() * 4;
        this.hutch.boxPoint(3 + i, (this.rand() - 0.5) * 0.6, (this.rand() - 0.5) * 0.4, s.target);
      }
      const dx = s.target.x - s.pos.x;
      const dz = s.target.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      let speed = 0;
      if (d > 0.05) {
        const step = Math.min(d, dt * 0.6);
        s.pos.x += (dx / d) * step;
        s.pos.z += (dz / d) * step;
        speed = 0.4;
        s.yaw = Math.atan2(dx, dz);
      }
      s.vis.root.position.copy(s.pos);
      s.vis.root.rotation.y = s.yaw;
      s.vis.update(dt, { speed });
    });
    R.rabbits.forEach((r, i) => {
      const s = this.slots[i];
      if (s?.released) return;
      if (!s || s.onScale) {
        s?.vis.update(dt, { speed: 0 });
        return;
      }
      s.wait -= dt;
      if (s.wait <= 0) {
        s.wait = 1.5 + this.rand() * 3;
        const eat = R.fedGrams(r) > 0 && this.rand() < 0.4;
        if (eat) this.hutch.boxPoint(i, 0.38, 0.2, s.target);
        else this.hutch.boxPoint(i, (this.rand() - 0.5) * 0.6, (this.rand() - 0.5) * 0.4, s.target);
      }
      const dx = s.target.x - s.pos.x;
      const dz = s.target.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      let speed = 0;
      if (d > 0.05) {
        const step = Math.min(d, dt * 0.9);
        s.pos.x += (dx / d) * step;
        s.pos.z += (dz / d) * step;
        speed = 0.6;
        s.yaw = Math.atan2(dx, dz);
      }
      s.vis.root.position.copy(s.pos);
      s.vis.root.rotation.y = s.yaw;
      const eating = d <= 0.05 && this.hutch.boxPoint(i, 0.38, 0.2, this.tmpV).distanceTo(s.pos) < 0.1 && R.fedGrams(r) > 0;
      s.vis.update(dt, { speed, eating });
    });
  }

  serialize(): object {
    return {
      built: this.hutch.built,
      raising: this.raising?.serialize() ?? null,
      turboLeft: this.turboLeft,
      turbo: !!this.turboObj,
      elders: this.elders,
    };
  }

  restore(d: { built: boolean; raising: Parameters<typeof Raising.restore>[0] | null; turboLeft: number; turbo: boolean; elders?: Elder[] }): void {
    this.elders = d.elders ?? [];
    if (d.built) {
      this.building = 1;
      this.hutch.setBuildProgress(1);
      this.hutch.addColliders(this.g.garden.colliders);
      this.g.garden.hutchSite.visible = false;
    }
    if (d.raising) {
      this.raising = Raising.restore(d.raising);
      this.spawnRabbits(this.raising.breed.id);
      this.spawnElders();
      this.spawnSessionFood();
      this.raising.rabbits.forEach((r, i) => {
        if (r.weighedThisSession && this.slots[i]) this.slots[i].onScale = false;
      });
    }
    if (d.turbo) {
      this.spawnTurbo();
      this.turboLeft = d.turboLeft;
      if (this.turboLeft <= 0 && this.turboObj) this.turboObj.visible = false;
    }
    this.syncVisuals();
  }

  slotOf(r: RabbitSim): RabbitVisual | null {
    const i = this.raising?.rabbits.indexOf(r) ?? -1;
    return i >= 0 ? this.slots[i]?.vis ?? null : null;
  }

  /** Stop animating this rabbit in the hutch (it is taken over by the boss controller). */
  releaseSlot(r: RabbitSim): void {
    const i = this.raising?.rabbits.indexOf(r) ?? -1;
    if (i >= 0 && this.slots[i]) this.slots[i].released = true;
  }

  /** final day done: every rabbit weighed AND its weight written into the logbook */
  allWeighedFinal(): boolean {
    const R = this.raising;
    return !!R && R.finished && R.allWeighed() && R.rabbits.every((r) => R.currentRows(r).weightRow.weightEntered !== null) && !this.eldersDue();
  }

  markers(): MapMarker[] {
    const m: MapMarker[] = [];
    const R = this.raising;
    if (this.g.state.phase === 'collect' && this.g.state.inventory.has(HUTCH_RECIPE)) m.push({ x: HUTCH.x, z: HUTCH.z, k: 'goal', big: true });
    if (!R || this.g.state.phase !== 'raise') return m;
    const inv = this.g.state.inventory;
    const needWork = R.rabbits.some((r) => !r.weighedThisSession || (!R.finished && (R.fedGrams(r) === 0 || !r.watered)));
    if (needWork) m.push({ x: HUTCH.x, z: HUTCH.z, k: 'goal', big: true });
    if (!R.finished) {
      if (inv.count('pellets') + inv.count('hay') < 3) m.push({ x: SACK.x, z: SACK.z, k: 'pellets' });
      if (inv.count('water') === 0 && R.rabbits.some((r) => !r.watered)) m.push({ x: TAP.x, z: TAP.z, k: 'water' });
      for (const d of this.dandelions) if (d.avail) m.push({ x: d.x, z: d.z, k: 'dandelion' });
      for (const c of this.carrots) if (c.avail) m.push({ x: c.x, z: c.z, k: 'carrot' });
      for (const c of this.kales) if (c.avail) m.push({ x: c.x, z: c.z, k: 'kale' });
      if (!needWork) m.push({ x: SOFA.x, z: SOFA.z, k: 'sleep', big: true });
    }
    if (this.turboObj && this.turboLeft > 0) m.push({ x: TURBO.x, z: TURBO.z, k: 'turbo' });
    return m;
  }

  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    const R = this.raising;
    const ph = this.g.state.phase;
    if (ph === 'build') return { title: L('Úkol', 'Objective'), text: L('Stavíš králíkárnu…', 'Building the hutch…'), list: [] };
    if (ph === 'choose') return { title: L('Úkol', 'Objective'), text: L('Vyber plemeno', 'Choose a breed'), list: [] };
    if (!R || ph !== 'raise') return null;
    const n = R.rabbits.length;
    const cnt = (f: (r: RabbitSim) => boolean) => R.rabbits.filter(f).length;
    const logged = R.rabbits.reduce((s, r) => {
      const { weightRow, feedRow } = R.currentRows(r);
      return s + (weightRow.weightEntered !== null ? 1 : 0) + (feedRow ? (feedRow.feedEntered !== null ? 1 : 0) : 0);
    }, 0);
    const logTotal = n * (R.finished ? 1 : 2);
    const list = [{ text: `${L('Zvážit', 'Weigh')} ${cnt((r) => r.weighedThisSession)}/${n}`, done: R.allWeighed() }];
    if (!R.finished) {
      list.push({ text: `${L('Nakrmit', 'Feed')} ${cnt((r) => R.fedGrams(r) > 0)}/${n}`, done: cnt((r) => R.fedGrams(r) > 0) === n });
      if (!this.g.gear.flags.autowater) list.push({ text: `${L('Napojit', 'Water')} ${cnt((r) => r.watered)}/${n}`, done: cnt((r) => r.watered) === n });
      const dirty = cnt((r) => r.dirty >= 2);
      if (dirty) list.push({ text: `${L('Vyčistit boxy', 'Clean boxes')} (${dirty})`, done: false });
    }
    list.push({ text: `${L('Zapsat do deníku [J]', 'Log it [J]')} ${logged}/${logTotal}`, done: logged === logTotal });
    if (this.eldersDue()) list.push(...this.g.finale.elderTasks());
    if (!R.finished) list.push({ text: L('Jít spát (postel v ložnici)', 'Sleep (bed in the bedroom)'), done: false });
    const text = R.finished
      ? L(`Poslední vážení – ${Math.round(R.age)}. den věku`, `Final weighing – age ${Math.round(R.age)} days`)
      : L(`Období ${R.session + 1}/${CYCLES} · věk ${Math.round(R.age)} dní`, `Period ${R.session + 1}/${CYCLES} · age ${Math.round(R.age)} days`);
    return { title: `${L('Výzkum', 'Research')} – ${breedName(R.breed)}`, text, list };
  }

  /** Feed names for external use (e.g. inventory tooltips). */
  static feedLabel(id: FeedId): string {
    return `${feedName(id)} (${FEEDS[id].grams} g)`;
  }
}
