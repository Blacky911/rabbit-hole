// Free play (round 20 – the former Survival mode merged in): now and then a mutant comes out of the forest at night.
// The morning before, fresh claw marks show on one side of the fence (map marker): nail planks / firewood over the
// weak spot with the hammer. At sunset (or when she goes to bed) the night begins: the mutant gnaws through the
// fence, then goes for the hutch whenever she is not close to it – every broken box costs a rabbit. It has half the
// HP of the story's mutant and does not burst into a brood. At dawn it withdraws; killed it leaves a bounty.
// If she goes down (HP 0) she wakes up in bed the next morning, 20 % of her money poorer (Farm.knockOut).
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { BREEDS, type BreedId } from '../data/breeds';
import type { MapMarker } from '../ui/map';
import { breedName } from '../ui/raisingPanels';
import { GARDEN_HALF, LAYOUT } from '../world/layout';
import { HUTCH, hutchPoint } from '../world/hutch';
import { box, rng } from '../world/lowpoly';
import type { Boss } from './boss';
import type { Game } from './game';
import { route } from './pathing';
import type { WeaponId } from './weapons';

/** chance of a raid announced on a morning (from day 3, never two days in a row) */
const RAID_CHANCE = 0.25;
const RAID_FROM_DAY = 3;
/** HP repaired per plank / per piece of firewood */
const PLANK_FIX = 25;
const WOOD_FIX = 12;
/** the weak spot in the fence on a raid morning */
const FENCE_START = 50;
/** the next box's wall: what the hutch has again after a box is broken open */
const HUTCH_AFTER = 50;
/** gnawing damage per second (× breed strength): a giant needs ~17 s for a sound hutch */
const GNAW = 6;
/** the raiding mutant has this share of the story mutant's HP */
const RAID_HP = 0.5;
/** bounty for a killed raider (CZK) */
const BOUNTY = 400;
const H = GARDEN_HALF;
const BREED_LIST: BreedId[] = ['hyla', 'nzw', 'cal', 'mb', 'cs', 'bf', 'vb', 'bo', 'ca'];

/** fence sections the mutant tries (the claw marks show the next one in the morning) */
const SIDES: { cs: string; en: string; x: number; z: number; ox: number; oz: number }[] = [
  { cs: 'severní', en: 'north', x: 6, z: -H, ox: 0, oz: -1 },
  { cs: 'východní', en: 'east', x: H, z: 4, ox: 1, oz: 0 },
  { cs: 'západní', en: 'west', x: -H, z: -4, ox: -1, oz: 0 },
  { cs: 'jižní', en: 'south', x: -14, z: H, ox: 0, oz: 1 },
];

/** the hutch body (turned a quarter: its length runs north–south) – gnawed from whichever side they reach */
const HUTCH_RECT = { x1: LAYOUT.hutch.x - 0.6, x2: LAYOUT.hutch.x + 0.6, z1: LAYOUT.hutch.z - 2.05, z2: LAYOUT.hutch.z + 2.05 };

type RaidKind = 'fence' | 'hutch';

/** what the farm gives the raids: its boxes and the morning */
export interface RaidHost {
  /** a rabbit is eaten from box i (or the box column's neighbours); returns its name, or null when the box is empty */
  eatFrom(i: number): string | null;
  heads(): number;
  /** the night is over: sleep through the rest of it (period passes, morning report with these lines) */
  afterNight(lines: string[], during: () => void): Promise<void>;
  addMoney(n: number): void;
}

export class Raids {
  /** claw marks seen this morning: the mutant comes tonight */
  pending = false;
  state: 'day' | 'night' | 'dawn' = 'day';
  side = 0;
  fenceHp = 100;
  hutchHp = 100;
  /** mornings left without a raid (never two nights in a row) */
  skip = 0;
  raids = 0;
  kills = 0;
  breed: BreedId = 'hyla';
  busy = false;
  nightT = 0;
  nightLen = 120;
  lostTonight: string[] = [];
  private rand = rng(Date.now() % 100000);
  private boards: THREE.Group;
  private fenceSpot: { x: number; z: number };
  private track = new Map<Boss, { hp: number; hitT: number; kind: RaidKind; col: number; goal: boolean }>();
  private warned = { dusk: false, late: false };

  constructor(
    private g: Game,
    private host: RaidHost,
  ) {
    // planks nailed over the weak spot of the fence (one per 25 %)
    this.boards = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = box(2.6, 0.16, 0.05, i % 2 ? '#9a6a3c' : '#b07a45', { y: 0.25 + i * 0.24, rz: (i % 2 ? 1 : -1) * 0.06 });
      b.castShadow = true;
      this.boards.add(b);
    }
    this.boards.visible = false;
    g.scene.add(this.boards);
    const day = () => this.state === 'day' && g.state.phase === 'raise' && !this.busy;
    g.interactables.push({
      x: 0,
      z: 0,
      radius: 1.8,
      label: () => `${L('Zpevnit plot', 'Reinforce the fence')} (${Math.round(this.fenceHp)} %) – ${this.fixCost()}`,
      enabled: () => day() && this.pending && this.fenceHp < 100,
      act: () => this.repair('fence'),
    });
    this.fenceSpot = g.interactables[g.interactables.length - 1];
    // the hutch is mended from its back side (the doors belong to the farm's boxes)
    const hb = hutchPoint(0, -(HUTCH.depth / 2 + 0.8));
    g.interactables.push({
      x: hb.x,
      z: hb.z,
      radius: 1.4,
      label: () => `${L('Opravit králíkárnu', 'Mend the hutch')} (${Math.round(this.hutchHp)} %) – ${this.fixCost()}`,
      enabled: () => day() && this.hutchHp < 100,
      act: () => this.repair('hutch'),
    });
  }

  // ------------------------------------------------------------------ geometry
  private get S() {
    return SIDES[this.side % SIDES.length];
  }

  /** inside / outside of the fence gap and a spawn point in the forest */
  private pt(k: 'in' | 'out' | 'spawn', side = this.S): THREE.Vector3 {
    const d = k === 'in' ? -2.2 : k === 'out' ? 2.6 : 7;
    return new THREE.Vector3(side.x + side.ox * d, 0, side.z + side.oz * d);
  }

  private outside(p: THREE.Vector3): boolean {
    return Math.abs(p.x) > H - 0.3 || Math.abs(p.z) > H - 0.3;
  }

  private placeBoards(): void {
    const s = this.S;
    this.boards.position.set(s.x - s.ox * 0.25, 0, s.z - s.oz * 0.25);
    this.boards.rotation.y = s.ox !== 0 ? Math.PI / 2 : 0;
    const n = Math.ceil(this.fenceHp / 25);
    this.boards.children.forEach((b, i) => (b.visible = i < n));
    this.boards.visible = this.pending || this.state !== 'day';
    const ip = this.pt('in');
    this.fenceSpot.x = ip.x;
    this.fenceSpot.z = ip.z;
  }

  // ------------------------------------------------------------------ day
  /** a new morning on the farm: maybe claw marks on the fence (returns a line for the report) */
  morning(day: number): string | null {
    this.warned = { dusk: false, late: false };
    if (this.pending) return null;
    if (this.skip > 0) {
      this.skip--;
      this.boards.visible = false;
      return null;
    }
    // testers get one every other morning from day 2
    const chance = this.g.tester ? 1 : RAID_CHANCE;
    if (day < (this.g.tester ? 2 : RAID_FROM_DAY) || this.rand() >= chance) {
      this.boards.visible = false;
      return null;
    }
    this.pending = true;
    this.side = Math.floor(this.rand() * SIDES.length);
    this.fenceHp = FENCE_START;
    this.breed = BREED_LIST[Math.floor(this.rand() * BREED_LIST.length)];
    this.placeBoards();
    return L(
      `🐾 Na ${this.S.cs}m plotě jsou čerstvé stopy obřích drápů a prkna jsou nahlodaná. Dnes v noci něco přijde z lesa! Zpevni plot (prkno nebo polínko + kladivo), oprav králíkárnu a připrav zbraně.`,
      `🐾 Fresh marks of giant claws on the ${this.S.en} fence, the boards gnawed. Something will come out of the forest tonight! Reinforce the fence (a plank or firewood + the hammer), mend the hutch and get your weapons ready.`,
    );
  }

  private hasHammer(): boolean {
    return this.g.state.inventory.count('hammer') > 0 || this.g.combat.owned.includes('hammer' as WeaponId);
  }

  private fixCost(): string {
    return L(`prkno +${PLANK_FIX} %, polínko +${WOOD_FIX} %`, `plank +${PLANK_FIX}%, firewood +${WOOD_FIX}%`);
  }

  /** nail planks (or firewood) onto the fence gap / the hutch */
  repair(what: 'fence' | 'hutch'): void {
    const inv = this.g.state.inventory;
    if (!this.hasHammer()) {
      events.emit('toast', { text: L('Potřebuješ kladivo – leží na ponku v kůlně.', 'You need the hammer – it is on the shed workbench.'), kind: 'bad' });
      return;
    }
    const cur = what === 'fence' ? this.fenceHp : this.hutchHp;
    if (cur >= 100) return;
    let add = 0;
    if (inv.remove('plank', 1)) add = PLANK_FIX;
    else if (inv.remove('firewood', 1)) add = WOOD_FIX;
    else {
      events.emit('toast', { text: L('Nemáš prkna ani polínka – polínka naštípeš u špalku, prkna z nich nařežeš na ponku.', 'No planks or firewood – split firewood at the chopping block, saw planks from it at the workbench.'), kind: 'bad' });
      return;
    }
    const v = Math.min(100, cur + add);
    if (what === 'fence') {
      this.fenceHp = v;
      this.placeBoards();
    } else this.hutchHp = v;
    this.g.sfx('hammer');
    this.g.shake(0.05);
    events.emit('toast', { text: `${what === 'fence' ? L('Plot', 'Fence') : L('Králíkárna', 'Hutch')}: ${Math.round(v)} %`, kind: 'good' });
    this.g.refreshObjective();
  }

  // ------------------------------------------------------------------ night
  async startNight(): Promise<void> {
    const g = this.g;
    if (this.state !== 'day' || !this.pending) return;
    this.state = 'night';
    this.busy = true;
    g.hud.closeWindow();
    this.lostTonight = [];
    this.track.clear();
    this.nightT = 0;
    this.nightLen = g.tester ? 45 : 120;
    const breed = BREEDS[this.breed];
    await g.fade(() => {
      g.state.phase = 'boss';
      g.setTimeOfDay('night');
      g.finale.ensureFlashlight();
      g.finale.noBrood = true;
      const at = this.pt('spawn');
      const boss = g.finale.spawnArenaMutant(breed, 0, at);
      // half the story mutant's HP, no brood
      boss.maxHp = Math.round(boss.maxHp * RAID_HP);
      boss.hp = boss.maxHp;
      g.combat.broodMax = boss.maxHp;
      g.combat.pendingHp = 0;
      boss.yaw = Math.atan2(-this.S.ox, -this.S.oz);
      boss.vis.root.rotation.y = boss.yaw;
      boss.roam = true;
      this.placeBoards();
      const name = breedName(breed).replace(/\s*\(.*\)\s*/, '').toUpperCase();
      g.combat.showBoss(true, `${L('MUTANT', 'MUTANT')} · ${name}`, L(breed.boss.traitCs, breed.boss.traitEn));
      g.music('tension');
    }, 600);
    g.sfx('mutant_roar', { volume: 0.8, pitch: 0.8 });
    g.shake(0.3);
    events.emit('toast', { text: L(`🌙 U ${this.S.cs}ho plotu něco řve! Ubraň králíky do svítání.`, `🌙 Something roars at the ${this.S.en} fence! Guard the rabbits until dawn.`), kind: 'bad' });
    g.finale.startFight();
    g.combat.dmgTaken = 0;
    this.busy = false;
    g.refreshObjective();
  }

  /** the AI target of every enemy: the fence from outside, the hutch when she is away, her when close */
  private steer(dt: number): void {
    const g = this.g;
    const p = g.player.pos;
    g.combat.enemies.forEach((e, idx) => {
      if (!e.alive) {
        e.raid = null;
        return;
      }
      let m = this.track.get(e);
      if (!m) {
        m = { hp: e.hp, hitT: 0, kind: 'fence', col: idx % 3, goal: true };
        this.track.set(e, m);
        e.onRaid = (b, d, there) => this.onRaid(b, d, there);
        e.roam = true;
      }
      // her hits make it turn on her (Max biting it far from her does not)
      if (e.hp < m.hp - 0.01 && e.pos.distanceTo(p) < 25) m.hitT = 4;
      m.hp = e.hp;
      m.hitT -= dt;
      if (this.outside(e.pos)) {
        m.kind = 'fence';
        e.raid = this.pt('out');
        e.raidReach = 0.9;
        m.goal = true;
        return;
      }
      const dp = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (this.host.heads() > 0 && m.hitT <= 0 && dp > 7 && !g.player.dead) {
        m.kind = 'hutch';
        const R = HUTCH_RECT;
        const dx = Math.max(R.x1 - e.pos.x, 0, e.pos.x - R.x2);
        const dz = Math.max(R.z1 - e.pos.z, 0, e.pos.z - R.z2);
        if (Math.hypot(dx, dz) < e.radius * 0.8 + 0.6) {
          // at the hutch: gnaw the box column nearest to it
          m.col = Math.max(0, Math.min(2, Math.round((e.pos.z - LAYOUT.hutch.z) / HUTCH.boxW) + 1));
          e.raid = new THREE.Vector3(Math.max(R.x1, Math.min(R.x2, e.pos.x)), 0, Math.max(R.z1, Math.min(R.z2, e.pos.z)));
          m.goal = true;
          e.raidReach = e.radius * 0.8 + 0.9;
          return;
        }
        const hp = hutchPoint((m.col - 1) * HUTCH.boxW, HUTCH.depth / 2 + e.radius * 0.8 + 0.4);
        const goal = new THREE.Vector3(hp.x, 0, hp.z);
        const next = route(e.pos, goal, e.radius * 0.8 + 0.4);
        e.raid = next;
        m.goal = false;
        e.raidReach = next === goal ? 0.3 : 0.5;
      } else e.raid = null;
    });
  }

  private onRaid(e: Boss, dt: number, there: boolean): void {
    const m = this.track.get(e);
    if (!m || !there || !m.goal || this.state !== 'night') return;
    const rate = GNAW * e.breed.boss.damage;
    if (m.kind === 'fence') {
      if (this.fenceHp > 0) {
        this.fenceHp = Math.max(0, this.fenceHp - rate * dt);
        if (Math.random() < dt * 2) this.g.sfx('wood_split', { volume: 0.5, pitch: 0.7 + Math.random() * 0.3 });
        const n = Math.ceil(this.fenceHp / 25);
        this.boards.children.forEach((b, i) => (b.visible = i < n));
        if (this.fenceHp <= 0) {
          this.g.sfx('bone_crack', { volume: 1, pitch: 0.6 });
          this.g.sfx('mutant_roar', { volume: 1 });
          this.g.shake(0.5);
          events.emit('toast', { text: L(`Mutant prorazil ${this.S.cs} plot!`, `The mutant broke through the ${this.S.en} fence!`), kind: 'bad' });
        }
      } else {
        // through the gap
        const ip = this.pt('in');
        e.teleport(ip.x + (Math.random() - 0.5) * 1.5, ip.z + (Math.random() - 0.5) * 1.5);
        e.takeKnock(new THREE.Vector3(-this.S.ox, 0, -this.S.oz), 3);
      }
    } else if (m.kind === 'hutch') {
      this.hutchHp = Math.max(0, this.hutchHp - rate * dt);
      if (Math.random() < dt * 1.5) this.g.sfx('rabbit_squeak', { pitch: 1.5, volume: 0.5 });
      if (this.hutchHp <= 0) this.eat(m.col);
    }
  }

  /** a box breaks: a rabbit in it is eaten */
  private eat(col: number): void {
    const order = [col, col + 3, 0, 1, 2, 3, 4, 5];
    let name: string | null = null;
    let i = -1;
    for (const k of order) {
      name = this.host.eatFrom(k);
      if (name) {
        i = k;
        break;
      }
    }
    this.hutchHp = HUTCH_AFTER;
    if (!name) return;
    this.lostTonight.push(name);
    const at = this.g.research.hutch.boxAnchors[i]?.clone() ?? new THREE.Vector3(HUTCH.x, 0.8, HUTCH.z);
    this.g.combat.gore.spray(at.setY(at.y + 0.4), new THREE.Vector3(0, 1, 0), 60, 4, 1);
    this.g.sfx('rabbit_squeak', { pitch: 1.8, volume: 1 });
    this.g.sfx('splat', { volume: 1 });
    this.g.shake(0.25);
    events.emit('toast', { text: L(`💀 Mutant sežral králíka ${name}! Zbývá ${this.host.heads()}.`, `💀 The mutant ate ${name}! ${this.host.heads()} left.`), kind: 'bad' });
  }

  update(dt: number, blocked: boolean): void {
    const g = this.g;
    if (this.state === 'day' && !this.busy && this.pending && g.state.phase === 'raise') {
      const hr = g.env.hour;
      if (hr >= 18 && !this.warned.dusk) {
        this.warned.dusk = true;
        events.emit('toast', { text: L('🌇 Slunce se sklání k západu – v noci přijde mutant. Dokonči přípravy!', '🌇 The sun is getting low – the mutant comes tonight. Finish your preparations!'), kind: 'info' });
      }
      if (hr >= 19.5 && !this.warned.late) {
        this.warned.late = true;
        events.emit('toast', { text: L('🌒 Stmívá se. Z lesa je slyšet vrčení…', '🌒 Dusk is falling. Growling from the forest…'), kind: 'bad' });
        g.sfx('mutant_growl', { volume: 0.4, pitch: 0.7 });
      }
      if (g.env.late && !g.dialog.open) void this.startNight();
    }
    if (this.state === 'night' && !this.busy) {
      this.steer(dt);
      if (!blocked && g.combat.active && !g.player.dead) {
        this.nightT += dt;
        if (this.nightT >= this.nightLen) void this.endNight('dawn');
      }
    }
  }

  /** stop the fight right away (she was knocked out): the mutant is gone, nothing is reported */
  abort(): string[] {
    if (this.state !== 'night') return [];
    const g = this.g;
    this.state = 'day';
    this.pending = false;
    this.skip = 1;
    g.combat.active = false;
    g.combat.showBoss(false);
    g.finale.clearFight();
    g.finale.noBrood = false;
    g.rig.lockRotate = false;
    g.rig.lockZoom = false;
    g.setTimeOfDay('day');
    g.state.phase = 'raise';
    this.boards.visible = false;
    this.raids++;
    return this.lostTonight.length ? [L(`Mutant ti v noci sežral: ${this.lostTonight.join(', ')}.`, `The mutant ate in the night: ${this.lostTonight.join(', ')}.`)] : [];
  }

  /** the night ends: dawn, or it was killed */
  async endNight(kind: 'dawn' | 'killed'): Promise<void> {
    const g = this.g;
    if (this.state !== 'night') return;
    this.state = 'dawn';
    this.busy = true;
    const c = g.combat;
    c.active = false;
    c.showBoss(false);
    for (const e of c.enemies) e.raid = null;
    if (kind === 'killed') {
      g.music(null);
      g.sfx('victory_sting');
      this.kills++;
      g.achievements.unlock('raidkill');
      this.host.addMoney(BOUNTY);
      await new Promise((r) => setTimeout(r, 1800));
    }
    const lost = this.lostTonight.length;
    const head =
      kind === 'killed'
        ? L(`Mutant je mrtvý! Myslivecký spolek ti za něj vyplatí odměnu ${BOUNTY} Kč.`, `The mutant is dead! The hunting club pays you a ${BOUNTY} CZK bounty.`)
        : L('Rozednívá se. Mutant se stáhl zpátky do lesa.', 'Dawn breaks. The mutant has withdrawn into the forest.');
    await g.say([{ who: 'narrator', name: L('Noční nájezd', 'Night raid'), text: head }]);
    this.raids++;
    this.skip = 1;
    this.pending = false;
    const lines = [lost ? L(`💀 Mutant ti v noci sežral: ${this.lostTonight.join(', ')}.`, `💀 The mutant ate in the night: ${this.lostTonight.join(', ')}.`) : L('🛡️ Všichni králíci noc přežili.', '🛡️ All the rabbits made it through the night.')];
    if (!lost) g.achievements.unlock('raidsafe');
    await this.host.afterNight(lines, () => {
      g.finale.clearFight();
      g.finale.noBrood = false;
      g.rig.lockRotate = false;
      g.rig.lockZoom = false;
      g.setTimeOfDay('day');
      g.state.phase = 'raise';
      this.state = 'day';
      this.boards.visible = false;
    });
    this.busy = false;
  }

  // ------------------------------------------------------------------ hud
  /** extra objective rows (day: preparations, night: the fight) */
  objective(): { title?: string; text?: string; list: { text: string; done: boolean }[] } | null {
    const g = this.g;
    if (this.state === 'night' || this.state === 'dawn') {
      const left = Math.max(0, this.nightLen - this.nightT);
      const fmt = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      return {
        title: `🌙 ${L('Noční nájezd', 'Night raid')}`,
        text: `🌅 ${L('Do svítání', 'Until dawn')} ${fmt}`,
        list: [
          { text: `🐇 ${L('Králíci', 'Rabbits')}: ${this.host.heads()}`, done: this.lostTonight.length === 0 },
          { text: this.fenceHp > 0 ? `${L('Plot', 'Fence')}: ${Math.round(this.fenceHp)} %` : L('Plot je prolomený!', 'The fence is broken!'), done: this.fenceHp > 0 },
          { text: `${L('Králíkárna', 'Hutch')}: ${Math.round(this.hutchHp)} %`, done: this.hutchHp > 30 },
          { text: `${L('Mutantů naživu', 'Mutants alive')}: ${g.combat.alive.length}`, done: false },
        ],
      };
    }
    const list: { text: string; done: boolean }[] = [];
    if (this.pending) {
      list.push({ text: `🐾 ${L('Zpevnit plot', 'Reinforce the fence')} (${L(this.S.cs, this.S.en)}) ${Math.round(this.fenceHp)} %`, done: this.fenceHp >= 100 });
      list.push({ text: `🌙 ${L('V noci přijde mutant', 'A mutant comes tonight')}: ${breedName(BREEDS[this.breed]).replace(/\s*\(.*\)\s*/, '')}`, done: false });
    }
    if (this.hutchHp < 100) list.push({ text: `${L('Opravit králíkárnu', 'Mend the hutch')} ${Math.round(this.hutchHp)} %`, done: false });
    return { list };
  }

  markers(): MapMarker[] {
    if (this.state !== 'day' || this.g.state.phase !== 'raise') return [];
    const m: MapMarker[] = [];
    if (this.pending && this.fenceHp < 100) {
      const ip = this.pt('in');
      m.push({ x: ip.x, z: ip.z, k: 'goal', big: true });
    }
    return m;
  }

  // ------------------------------------------------------------------ save
  serialize(): object {
    return { pending: this.pending, side: this.side, fenceHp: this.fenceHp, hutchHp: this.hutchHp, skip: this.skip, raids: this.raids, kills: this.kills, breed: this.breed };
  }

  restore(d: Partial<{ pending: boolean; side: number; fenceHp: number; hutchHp: number; skip: number; raids: number; kills: number; breed: BreedId }> | undefined): void {
    if (!d) return;
    this.pending = !!d.pending;
    this.side = d.side ?? 0;
    this.fenceHp = d.fenceHp ?? 100;
    this.hutchHp = d.hutchHp ?? 100;
    this.skip = d.skip ?? 0;
    this.raids = d.raids ?? 0;
    this.kills = d.kills ?? 0;
    this.breed = d.breed && d.breed in BREEDS ? d.breed : 'hyla';
    if (this.pending) this.placeBoards();
    else this.boards.visible = false;
  }
}
