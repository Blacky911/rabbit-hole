// End-game flow: slaughter & carcass analysis, crafting, evening, the night mutation and the boss fight.
import * as THREE from 'three';
import { events } from '../core/events';
import { L, num } from '../core/L';
import { BREEDS, refWeight, endAge, type BreedData, type BreedId } from '../data/breeds';
import { h } from '../ui/dom';
import type { Line } from '../ui/dialog';
import type { MapMarker } from '../ui/map';
import { breedName } from '../ui/raisingPanels';
import { HOUSE_SPOTS, LAYOUT, PROP_ZONES } from '../world/garden';
import { HUTCH, hutchPoint } from '../world/hutch';
import { box, cyl, group } from '../world/lowpoly';
import { nailGame } from '../ui/nailgame';
import { outcomeText, processGame } from '../ui/processGame';
import { Boss, TIER_SCALE, type BossHooks, type Tier } from './boss';
import { makeRabbit } from '../entities/rabbits';
import { Pickup } from '../entities/pickup';
import type { Game } from './game';

import { saveKey } from './modes';
import type { RabbitSim } from './raising';

export interface SlaughterResult {
  name: string;
  liveWeight: number;
  carcass: number;
  dp: number;
  skin: number;
}

/** slaughter table: south-east of the hutch, on the lawn */
const TABLE = PROP_ZONES.table;
const TABLE_PARTS = [
  { id: 'tabletop', x: LAYOUT.house.x + 5, z: LAYOUT.house.z + 8.5 },
  { id: 'tableleg', x: LAYOUT.woodpile.x - 0.5, z: LAYOUT.woodpile.z + 3.2 },
  { id: 'tableleg', x: LAYOUT.barn.x - 2, z: LAYOUT.barn.z + 5.5 },
  { id: 'tableleg', x: LAYOUT.shed.x + 4, z: LAYOUT.shed.z + 1 },
  { id: 'tableleg', x: LAYOUT.greenhouse.x + 6, z: LAYOUT.greenhouse.z + 7 },
];
const BENCH = { x: LAYOUT.shed.x - 1.6, z: LAYOUT.shed.z };
const KITCHEN = { x: HOUSE_SPOTS.stove.x, z: HOUSE_SPOTS.stove.z - 0.1 };
const BED = HOUSE_SPOTS.sleep;

export class Finale {
  results: SlaughterResult[] = [];
  mutantIdx = -1;
  boss: Boss | null = null;
  private tableObj: THREE.Group;
  private tableSite: THREE.Group;
  tableBuilt = false;
  /** hammering the table together right now */
  private building = false;
  private parts: { obj: THREE.Object3D; pick: Pickup; taken: boolean; pt: (typeof TABLE_PARTS)[number] }[] = [];
  private mutT = -1;
  bossKilledAt = 0;
  bossStartAt = 0;
  deaths = 0;
  private flashlight: THREE.SpotLight | null = null;

  constructor(private g: Game) {
    this.tableObj = group(
      box(1.6, 0.08, 0.8, '#9b7653', { y: 0.86 }),
      box(0.6, 0.04, 0.4, '#d9c7a5', { y: 0.92, x: -0.3 }),
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.07, 0.86, 0.07, '#6e4628', { x: a * 0.7, y: 0.43, z: b * 0.32 }))),
      box(0.03, 0.02, 0.22, '#dfe5e8', { y: 0.93, x: 0.35 }),
      cyl(0.18, 0.15, 0.3, '#6e7479', 8, { y: 0.15, x: 0.9 }),
    );
    this.tableObj.position.set(TABLE.x, 0, TABLE.z);
    this.tableObj.visible = false;
    g.scene.add(this.tableObj);
    // building site: stakes, string and a translucent outline of the table (like the hutch site)
    const ghostMat = new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.28, depthWrite: false });
    const ghost = (w: number, hh: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), ghostMat);
      m.position.set(x, y, z);
      return m;
    };
    this.tableSite = group(
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.06, 0.5, 0.06, '#c9a46b', { x: a * 1.05, y: 0.25, z: b * 0.6 }))),
      box(2.1, 0.012, 0.012, '#ffffff', { y: 0.42, z: -0.6 }),
      box(2.1, 0.012, 0.012, '#ffffff', { y: 0.42, z: 0.6 }),
      box(0.012, 0.012, 1.2, '#ffffff', { y: 0.42, x: -1.05 }),
      box(0.012, 0.012, 1.2, '#ffffff', { y: 0.42, x: 1.05 }),
      ghost(1.6, 0.08, 0.8, 0, 0.86, 0),
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => ghost(0.07, 0.86, 0.07, a * 0.7, 0.43, b * 0.32))),
    );
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.4, 32), new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.tableSite.add(ring);
    this.tableSite.position.set(TABLE.x, 0, TABLE.z);
    this.tableSite.visible = false;
    g.scene.add(this.tableSite);
    // assembly: parts lying around the garden
    g.interactables.push({
      x: TABLE.x,
      z: TABLE.z + 0.9,
      radius: 1.8,
      label: () => L('Postavit porážkový stůl', 'Build the slaughter table'),
      enabled: () => this.tableWanted() && !this.building,
      act: () => this.assembleTable(),
    });
    TABLE_PARTS.forEach((pt, i) => {
      // highlighted exactly like the hutch materials (glowing ring + sparkle)
      const pick = new Pickup({ key: `tablepart${i}`, item: pt.id, count: 1, x: pt.x, z: pt.z, rot: pt.x * 0.7 });
      const obj = pick.root;
      g.garden.placeOn(obj, pt.x, pt.z);
      obj.visible = false;
      g.scene.add(obj);
      const st = { obj, pick, taken: false, pt };
      this.parts.push(st);
      g.interactables.push({
        x: pt.x,
        z: pt.z,
        radius: 1.4,
        label: () => `${L('Sebrat', 'Take')}: ${pt.id === 'tabletop' ? L('deska stolu', 'table top') : L('noha stolu', 'table leg')}`,
        enabled: () => this.tableWanted() && !st.taken,
        act: () => {
          if (g.state.inventory.add(pt.id, 1) > 0) {
            st.taken = true;
            obj.visible = false;
            g.sfx('pickup');
            events.emit('toast', { text: `+1× ${pt.id === 'tabletop' ? L('deska stolu', 'table top') : L('noha stolu', 'table leg')}`, kind: 'good' });
            g.refreshObjective();
          } else events.emit('toast', { text: L('Inventář je plný.', 'Inventory full.'), kind: 'bad' });
        },
      });
    });
    const phase = () => this.g.state.phase;
    g.interactables.push({
      x: TABLE.x,
      z: TABLE.z + 0.9,
      radius: 1.6,
      label: () => L('Porážkový stůl – jatečný rozbor', 'Slaughter table – carcass analysis'),
      enabled: () => phase() === 'slaughter' && this.tableBuilt && this.results.length < 2,
      act: () => this.openTable(),
    });
    g.interactables.push({
      x: TABLE.x,
      z: TABLE.z + 0.9,
      radius: 1.6,
      label: () => L('Porážkový stůl – starší králíci', 'Slaughter table – older rabbits'),
      enabled: () => phase() === 'raise' && this.tableBuilt && this.g.research.eldersDue() && !this.g.research.busy,
      act: () => this.g.research.openElderTable(),
    });
    g.interactables.push({
      x: BED.x,
      z: BED.z,
      radius: 1.8,
      label: () => L('Jít spát', 'Go to sleep'),
      enabled: () => phase() === 'evening',
      act: () => this.confirmSleep(),
    });
  }

  /** The table is needed (and not built yet): for the older rabbits in period 2, or for the final analysis. */
  tableWanted(): boolean {
    if (this.tableBuilt) return false;
    const ph = this.g.state.phase;
    return ph === 'slaughter' || (ph === 'raise' && this.g.research.eldersDue());
  }

  /** Collect-and-build lines for the table, same style as the hutch materials list. */
  private tableTasks(): { text: string; done: boolean }[] {
    const top = this.parts[0].taken ? 1 : 0;
    const legs = this.parts.slice(1).filter((p) => p.taken).length;
    return [
      { text: `${L('Deska stolu', 'Table top')} ${top}/1`, done: top === 1 },
      { text: `${L('Nohy stolu', 'Table legs')} ${legs}/4`, done: legs === 4 },
      { text: this.building ? L('Stavíš stůl…', 'Building the table…') : L('Postavit stůl (vyznačené místo u králíkárny)', 'Build the table (marked spot by the hutch)'), done: false },
    ];
  }

  /** Objective lines for the older-rabbit slaughter during the research. */
  elderTasks(): { text: string; done: boolean }[] {
    const left = this.g.research.elders.filter((e) => e.alive).length;
    const list: { text: string; done: boolean }[] = [];
    if (!this.tableBuilt) list.push(...this.tableTasks());
    list.push({ text: `${L('Zpracovat starší králíky', 'Process the older rabbits')} ${3 - left}/3`, done: left === 0 });
    return list;
  }

  serialize(): object {
    return { results: this.results, mutantIdx: this.mutantIdx, deaths: this.deaths, table: this.tableBuilt, parts: this.parts.map((p) => p.taken) };
  }

  restore(d: { results: SlaughterResult[]; mutantIdx: number; deaths: number; table?: boolean; parts?: boolean[] }): void {
    this.tableBuilt = !!d.table;
    d.parts?.forEach((t, i) => this.parts[i] && (this.parts[i].taken = t));
    if (this.tableBuilt) this.g.garden.colliders.addBox(TABLE.x, TABLE.z, 1.8, 0.95);
    this.results = d.results;
    this.mutantIdx = d.mutantIdx;
    this.deaths = d.deaths;
    const ph = this.g.state.phase;
    this.tableObj.visible = this.tableBuilt;
    const R = this.g.research.raising;
    if (R)
      for (const res of this.results) {
        const r = R.rabbits.find((x) => x.name === res.name);
        const v = r ? this.g.research.slotOf(r) : null;
        if (v) v.root.visible = false;
      }
    if (ph === 'evening') {
      this.g.setTimeOfDay('evening');
      this.g.music('evening');
    }
  }

  private sup(text: string): Line {
    return { who: 'supervisor', name: L('doc. Ušák (telefon)', 'Prof. Ušák (phone)'), text: text.split('{name}').join(this.g.state.playerName) };
  }

  // ------------------------------------------------------------------ start of the slaughter phase
  async begin(): Promise<void> {
    const R = this.g.research.raising!;
    this.mutantIdx = R.mutantIndex();
    const m = R.rabbits[this.mutantIdx];
    const acc = R.accuracy(true);
    const exemplary = acc.total > 0 && acc.correct / acc.total >= 0.85;
    const lines: Line[] = [
      this.sup(L('Výkrm je u konce, {name}! Máte kompletní růstovou křivku. Teď to nejdůležitější – jatečný rozbor.', 'Fattening is complete, {name}! You have a full growth curve. Now the most important part – the carcass analysis.')),
      this.sup(
        this.tableBuilt
          ? L(
              `Porážkový stůl už máte z minula. Zpracujte dva králíky a zapište si jatečnou výtěžnost. ${m.name} nechte na zítřek – ${m.mutagen > 0 ? 'jedl nejvíc toho BunnyBoostu a chci ho vidět osobně' : 'je nejtěžší a chci ho vidět osobně'}.`,
              `You already have the slaughter table from last time. Process two rabbits and note the dressing percentage. Leave ${m.name} for tomorrow – ${m.mutagen > 0 ? 'it ate the most BunnyBoost and I want to see it myself' : 'it is the heaviest and I want to see it myself'}.`,
            )
          : L(
          `Porážkový stůl si musíte sestavit – díly jsem rozházel… totiž nechal po zahradě (deska a čtyři nohy, mapa je ukáže). Pak zpracujte dva králíky a zapište si jatečnou výtěžnost. ${m.name} nechte na zítřek – ${m.mutagen > 0 ? 'jedl nejvíc toho BunnyBoostu a chci ho vidět osobně' : 'je nejtěžší a chci ho vidět osobně'}.`,
          `You have to assemble the slaughter table – I left the parts around the garden (a top and four legs, the map shows them). Then process two rabbits and note the dressing percentage. Leave ${m.name} for tomorrow – ${m.mutagen > 0 ? 'it ate the most BunnyBoost and I want to see it myself' : 'it is the heaviest and I want to see it myself'}.`,
        ),
      ),
    ];
    if (exemplary && !this.g.gear.found.logReward) {
      this.g.gear.found.logReward = true;
      this.g.gear.dropAt('salve', 2, LAYOUT.shed.x - LAYOUT.shed.w / 2 + 0.6, LAYOUT.shed.z + 0.9, 0.9);
      this.g.gear.dropAt('pouch', 1, LAYOUT.shed.x - LAYOUT.shed.w / 2 + 0.6, LAYOUT.shed.z - 0.5, 0.9);
      lines.push(this.sup(L('Mimochodem – váš deník je vzorný. Za odměnu jsem vám na ponk v kůlně nechal dvě měsíčkové masti a starou koženou sumku na náboje. Na krysy, samozřejmě.', 'By the way – your logbook is exemplary. As a reward I left two marigold salves and an old leather ammo pouch on the shed workbench. For the rats, of course.')));
    }
    await this.g.say(lines);
    this.g.state.phase = 'slaughter';
    this.g.refreshObjective();
    this.g.save();
  }

  private assembleTable(): void {
    const inv = this.g.state.inventory;
    if (inv.count('tabletop') < 1 || inv.count('tableleg') < 4) {
      events.emit('toast', { text: L(`Chybí díly: deska ${inv.count('tabletop')}/1, nohy ${inv.count('tableleg')}/4`, `Missing parts: top ${inv.count('tabletop')}/1, legs ${inv.count('tableleg')}/4`), kind: 'bad' });
      return;
    }
    inv.remove('tabletop', 1);
    inv.remove('tableleg', 4);
    // same routine as the hutch: stand at the site, hammer it together piece by piece
    const pieces = this.tableObj.children;
    this.tableObj.visible = true;
    pieces.forEach((c) => (c.visible = false));
    const p = this.g.player;
    p.frozen = true;
    p.pos.set(TABLE.x, 0, TABLE.z + 1.3);
    p.yaw = Math.PI;
    this.building = true;
    this.g.refreshObjective();
    const reveal = (k: number) =>
      pieces.forEach((c, i) => {
        c.visible = i < Math.ceil(k * pieces.length);
        const last = i === Math.ceil(k * pieces.length) - 1 && k < 1;
        c.scale.setScalar(last ? 0.6 + 0.4 * ((k * pieces.length) % 1 || 1) : 1);
      });
    reveal(0.05);
    nailGame(this.g.hud, {
      title: L('Stavba porážkového stolu', 'Building the slaughter table'),
      nails: 8,
      onHit: (d, n) => {
        reveal(Math.max(0.05, d / n));
        this.g.sfx('hammer');
        p.swing = 0.5;
        setTimeout(() => (p.swing = -1), 150);
      },
      onMiss: () => {
        this.g.sfx('player_hurt', { volume: 0.4, pitch: 1.4 });
        this.g.shake(0.15);
      },
      onDone: () => {
        reveal(1);
        p.frozen = false;
        p.swing = -1;
        this.building = false;
        this.tableBuilt = true;
        this.g.achievements.unlock('table');
        this.g.garden.colliders.addBox(TABLE.x, TABLE.z, 1.8, 0.95);
        this.g.sfx('build_done');
        events.emit('toast', { text: L('Porážkový stůl postaven!', 'Slaughter table built!'), kind: 'good' });
        this.g.refreshObjective();
        this.g.save();
      },
    });
  }

  /** the table already stands (free-play farm) */
  placeTable(): void {
    if (this.tableBuilt) return;
    this.tableBuilt = true;
    this.tableObj.visible = true;
    this.g.garden.colliders.addBox(TABLE.x, TABLE.z, 1.8, 0.95);
  }

  // ------------------------------------------------------------------ slaughter table
  private openTable(): void {
    const R = this.g.research.raising!;
    const render = (el: HTMLDivElement) => {
      h('h2', '', L('Jatečný rozbor', 'Carcass analysis'), el);
      h('p', 'small', L('Vyber králíka – zpracuješ ho krok za krokem. (Je to věda, ne horor. Zatím.)', 'Pick a rabbit – you process it step by step. (This is science, not horror. Yet.)'), el);
      const acts = h('div', 'acts', undefined, el);
      R.rabbits.forEach((r, i) => {
        if (i === this.mutantIdx || this.results.some((x) => x.name === r.name)) return;
        const b = h('button', 'primary', `${r.name} (${num(Math.round(r.weight))} g)`, acts);
        b.onclick = () => this.slaughter(r);
      });
      const m = R.rabbits[this.mutantIdx];
      const nb = h('button', '', `${m.name} – ${L('až zítra', 'tomorrow')}`, acts);
      nb.disabled = true;
    };
    this.g.hud.openCustom('', render);
  }

  private async slaughter(r: RabbitSim): Promise<void> {
    this.g.hud.closeWindow();
    const R = this.g.research.raising!;
    const b = R.breed;
    const live = Math.round(r.weight * 0.97); // after pre-slaughter fasting
    const cond = r.weight / refWeight(b, endAge(b));
    const dp = Math.round((b.dp + (cond - 1) * 2.5 + (Math.random() - 0.5) * 1.6) * 100) / 100;
    const carcass = Math.round((live * dp) / 100);
    const skin = Math.round(live * (0.11 + Math.random() * 0.02));
    // processing mini-game (only rating / pelt / bonus trimmings – the numbers above stay as they are)
    const pg = await processGame(this.g, { name: r.name, breed: b.id, live, carcass });
    const res: SlaughterResult = { name: r.name, liveWeight: live, carcass, dp, skin };
    this.results.push(res);
    if (this.results.length === 1) this.g.combat.safeCode = String(Math.round(dp * 100)).padStart(4, '0').slice(0, 4);
    const slot = this.g.research.slotOf(r);
    await this.g.fade(() => {
      if (slot) slot.root.visible = false;
    }, 900);
    this.g.sfx('bone_crack', { volume: 0.4 });
    const gear = this.g.gear;
    const dropped = gear.giveOrDrop('skin', 1) + gear.giveOrDrop('meat', 2 + pg.bonusMeat) + gear.giveOrDrop('paw', 4) + gear.giveOrDrop('bones', 1) + gear.giveOrDrop('cloth', 1);
    if (dropped > 0)
      events.emit('toast', { text: L('Inventář je plný – zbytek leží na zemi u stolu.', 'Inventory full – the rest is lying on the ground by the table.'), kind: 'info' });
    this.g.hud.openCustom('', (el) => {
      h('h2', '', `${L('Výsledek rozboru', 'Analysis result')}: ${r.name}`, el);
      const tb = h('table', '', undefined, el);
      tb.style.cssText = 'width:100%;font-size:15px;border-collapse:collapse;margin:6px 0 10px';
      const row = (k: string, v: string, hl = false) => {
        const tr = h('tr', '', undefined, tb);
        h('td', '', k, tr).style.padding = '4px 0';
        const td = h('td', '', v, tr);
        td.style.cssText = `text-align:right;font-weight:800;${hl ? 'color:var(--accent);font-size:20px' : ''}`;
      };
      row(L('Porážková hmotnost (po lačnění)', 'Slaughter weight (after fasting)'), `${num(live)} g`);
      row(L('Jatečný trup (teplý, s hlavou)', 'Hot carcass (with head)'), `${num(carcass)} g`);
      row(L('Jatečná výtěžnost', 'Dressing percentage'), `${num(dp, 2)} %`, true);
      row(L('Kůže', 'Skin'), `${num(skin)} g`);
      row(L('Referenční hodnota plemene', 'Breed reference value'), `${num(b.dp, 2)} %`);
      row(L('Zpracování', 'Processing'), outcomeText(pg));
      h('p', 'small', L(`Získáno: kůže 1×, maso ${2 + pg.bonusMeat}×, tlapky 4×, kosti 1×, hadr 1×. Výsledek je zapsán v deníku.`, `Gained: skin 1×, meat ${2 + pg.bonusMeat}×, paws 4×, bones 1×, rag 1×. The result is stored in the logbook.`), el);
      if (this.results.length === 1)
        h('p', 'warn', L('Tohle číslo si pamatuj – jatečná výtěžnost je jádro tvé bakalářky!', 'Remember this number – dressing percentage is the core of your thesis!'), el);
      const b2 = h('button', 'primary', L('Pokračovat', 'Continue'), el);
      b2.onclick = () => {
        this.g.hud.closeWindow();
        if (this.results.length >= 2) this.toEvening();
        else this.g.save();
        this.g.refreshObjective();
      };
    }, false);
  }

  private async toEvening(): Promise<void> {
    this.g.setTimeOfDay('evening');
    this.g.music('evening');
    await this.g.say([
      this.sup(
        L(
          `Krásná data! Průměrná výtěžnost ${num((this.results[0].dp + this.results[1].dp) / 2, 2)} %. To bude kapitola!`,
          `Beautiful data! Average dressing ${num((this.results[0].dp + this.results[1].dp) / 2, 2)}%. That will make a chapter!`,
        ),
      ),
      this.sup(
        L(
          'Z kůží si můžete v dílně v kůlně něco ušít a v kuchyni si uvařit něco dobrého. Pak se vyspěte – zítra ráno přijedu na posledního králíka.',
          'You can make something from the skins at the workbench in the shed, and cook something nice in the kitchen. Then get some sleep – tomorrow morning I will come for the last rabbit.',
        ),
      ),
    ]);
    this.g.state.phase = 'evening';
    this.g.refreshObjective();
    this.g.save();
  }

  /** going to bed starts the night – ask first, so it can not happen by accident */
  private confirmSleep(): void {
    const g = this.g;
    g.hud.openCustom('', (el) => {
      h('h2', '', `🛏 ${L('Jít spát?', 'Go to sleep?')}`, el);
      h('p', 'small', L('Den tím skončí. Máš vyrobené vybavení, uvařené jídlo a sebrané, co potřebuješ?', 'This ends the day. Have you crafted your gear, cooked food and picked up everything you need?'), el).style.cssText = 'max-width:380px;color:var(--ink-dim)';
      const b = h('div', 'btns', undefined, el);
      b.style.cssText = 'display:flex;gap:8px;margin-top:10px';
      const no = h('button', '', L('Ještě ne', 'Not yet'), b);
      no.onclick = () => g.hud.closeWindow();
      const yes = h('button', 'primary', L('Ano, jít spát', 'Yes, go to sleep'), b);
      yes.onclick = () => {
        g.hud.closeWindow();
        void this.night();
      };
    });
  }

  private async night(): Promise<void> {
    const R = this.g.research.raising!;
    const m = R.rabbits[this.mutantIdx];
    await this.g.fade(() => {
      this.g.setTimeOfDay('night');
      // over the night carcasses, things on the ground and blood are gone (as on every other night)
      this.g.gear.clearGround();
      this.g.player.pos.set(BED.x, 0, BED.z + 0.6);
      this.g.music('tension');
      this.ensureFlashlight();
    }, 1500);
    this.g.sfx('mutant_roar', { volume: 0.6, pitch: 0.8 });
    this.g.shake(0.3);
    await this.g.say([
      { who: 'narrator', name: L('Noc', 'Night'), text: L('Uprostřed noci tě probudí strašlivý řev od králíkárny. A pak zvuk trhajícího se pletiva…', 'In the middle of the night you are woken by a terrible roar from the hutch. Then the sound of tearing wire mesh…') },
    ]);
    // mutation cutscene
    const slot = this.g.research.slotOf(m)!;
    const breed = R.breed;
    const boost = Math.min(1, m.mutagen / 20);
    const vis = slot;
    vis.root.visible = true;
    this.g.research.releaseSlot(m);
    const sp = hutchPoint((this.mutantIdx - 1) * HUTCH.boxW, HUTCH.depth / 2 + 1.8);
    const start = new THREE.Vector3(sp.x, 0, sp.z);
    vis.root.position.copy(start);
    // a real beast: taller than the player
    vis.root.scale.setScalar(TIER_SCALE[0] * (breed.id === 'bo' ? 0.85 : breed.id === 'mb' ? 0.92 : 1));
    this.g.camFocus = start.clone();
    this.boost = boost;
    this.boss = this.makeEnemy(vis, 0, start);
    this.boss.look.m = 0;
    this.mutT = 0;
    this.g.state.phase = 'boss';
    this.resetBrood();
    this.g.research.hutch.doors[this.mutantIdx].rotation.y = -1.4;
    this.g.sfx('mutation_sting');
    vis.play('roar');
    const traits = L(breed.boss.traitCs, breed.boss.traitEn);
    this.g.combat.showBoss(true, `${L('MUTANT', 'MUTANT')} ${m.name.toUpperCase()} · ${breedName(breed)}`, traits);
    await this.g.say([
      this.sup(
        L(
          '{name}?! Sousedka volá, že u vás něco řve! … Cože?! Obří králík?! To ten BunnyBoost! GeneHop s.r.o. – té firmě přece zakázali genetické pokusy!',
          '{name}?! The neighbour says something is roaring at your place! … What?! A giant rabbit?! It is the BunnyBoost! GeneHop Ltd. – that company was banned from genetic experiments!',
        ),
      ),
      this.sup(
        L(
          'Poslouchejte: v ložnici v domě je trezor s brokovnicí. Odpoledne jsem kód přenastavil na vaši první jatečnou výtěžnost – čtyři číslice bez čárky. Ať si ji pamatujete do obhajoby! A seberte cokoliv, co najdete – vidle, sekeru, cokoli!',
          'Listen: there is a safe with a shotgun in the bedroom of the house. This afternoon I reset the code to your first dressing percentage – four digits, no decimal point. So you remember it for the defence! And grab anything you find – pitchfork, axe, anything!',
        ),
      ),
      { who: 'narrator', name: L('Ovládání boje', 'Combat controls'), text: L('Myš – míření · Levé tlačítko – útok · Pravé tlačítko – mířidla (přesnější střelba) · Kolečko / 1–0 – zbraně · Mezerník – úskok · R – přebít · H – léčení. 🎮 Pravá páčka – míření · RT – útok · LT (drž) – mířidla · LB/RB – zbraně · B – úskok · X – přebít · Y – léčení', 'Mouse – aim · Left click – attack · Right click – sights (more accurate shots) · Wheel / 1–0 – weapons · Space – dodge · R – reload · H – heal. 🎮 Right stick – aim · RT – attack · LT (hold) – sights · LB/RB – weapons · B – dodge · X – reload · Y – heal') },
    ]);
    this.startFight();
  }

  /** head torch for the night fight */
  ensureFlashlight(): void {
    if (this.flashlight) return;
    this.flashlight = new THREE.SpotLight('#fff4d6', 30, 22, 0.55, 0.5, 1.4);
    this.g.scene.add(this.flashlight, this.flashlight.target);
  }

  /** mutagen strength of the current fight (0–1; the arena difficulty sets it) */
  boost = 0;
  /** breed fought in the arena (the story fights the researched breed) */
  arenaBreed: BreedData | null = null;
  private get fightBreed(): BreedData {
    return this.arenaBreed ?? this.g.research.raising!.breed;
  }

  /** Arena: a fully mutated giant of `breed` at `at`, ready to fight (brood bookkeeping reset). */
  spawnArenaMutant(breed: BreedData, boost: number, at: THREE.Vector3): Boss {
    this.clearFight();
    this.arenaBreed = breed;
    this.boost = boost;
    const vis = makeRabbit(breed.id, 77);
    vis.setGrowth(1);
    vis.setMutation(1);
    vis.root.scale.setScalar(TIER_SCALE[0] * (breed.id === 'bo' ? 0.85 : breed.id === 'mb' ? 0.92 : 1));
    vis.root.position.copy(at);
    this.g.scene.add(vis.root);
    this.boss = this.makeEnemy(vis, 0, at);
    this.boss.look.update(0);
    this.bossKilledAt = 0;
    this.resetBrood();
    return this.boss;
  }

  /** Survival: one more enemy of the current fight's breed (adds to the brood bar) */
  spawnExtra(tier: Tier, at: THREE.Vector3): Boss {
    const breed = this.fightBreed;
    const vis = makeRabbit(breed.id, 300 + Math.floor(Math.random() * 1000));
    vis.setGrowth(1);
    vis.setMutation(1);
    vis.root.scale.setScalar(TIER_SCALE[tier] * (breed.id === 'bo' ? 0.9 : 1));
    vis.root.position.copy(at);
    this.g.scene.add(vis.root);
    const e = this.makeEnemy(vis, tier, at);
    e.look.update(0);
    this.g.combat.enemies.push(e);
    this.g.combat.broodMax += e.maxHp;
    return e;
  }

  /** remove every mutant of the last fight from the world */
  clearFight(): void {
    const c = this.g.combat;
    for (const e of c.enemies) e.vis.root.removeFromParent();
    if (this.boss) this.boss.vis.root.removeFromParent();
    c.enemies = [];
    c.pendingHp = 0;
    this.spawnTimers = [];
    this.boss = null;
  }

  private hooks(): BossHooks {
    return {
      damagePlayer: (a, from, k) => this.g.combat.hurt(a, from, k),
      shake: (a) => this.g.shake(a),
      sfx: (n, o) => this.g.sfx(n, o),
      shockwave: (x, z, r) => this.g.combat.shockwave(x, z, r),
      telegraph: (f, t, d) => this.g.combat.telegraph(f, t, d),
      marker: (x, z, r, t) => this.g.combat.marker(x, z, r, t),
      beam: (f, t) => this.g.combat.beam(f, t),
      lob: (f, t, s, d, r) => this.g.combat.lob(f, t, s, d, r),
      breath: (f, d) => this.g.combat.breath(f, d),
      chill: (s) => this.g.combat.chill(s),
      summon: (from, n) => this.summonKits(from, n),
      playerPos: () => this.g.player.pos,
    };
  }

  private makeEnemy(vis: ReturnType<typeof makeRabbit>, tier: Tier, at: THREE.Vector3, breed = this.fightBreed): Boss {
    const e = new Boss(vis, breed, this.boost, this.g.garden.colliders, this.g.garden.houseRegion, this.hooks(), tier);
    e.pos.copy(at);
    e.onDeath = (b) => this.onEnemyDeath(b);
    return e;
  }

  /** Giant (1) → 3 medium → each 2 small: total HP of the whole brood for the bar. */
  private resetBrood(): void {
    const c = this.g.combat;
    for (const e of c.enemies) if (e !== this.boss) this.g.scene.remove(e.vis.root);
    c.enemies = [this.boss!];
    // exactly the HP the children will have (each is rounded on its own), so the bar ends at 0
    const breed = this.fightBreed;
    const S = breed.boss;
    c.pendingHp = S.mid * Boss.hpFor(breed, this.boost, 1) + S.splitting * S.small * Boss.hpFor(breed, this.boost, 2);
    c.broodMax = this.boss!.maxHp + c.pendingHp;
  }

  private spawnTimers: { at: number; parent: Boss }[] = [];

  private onEnemyDeath(b: Boss): void {
    if (b.tier === 2 || (b.tier === 1 && !b.splits)) {
      this.g.sfx('rabbit_squeak', { pitch: 0.5 });
      this.g.combat.gore.spray(b.pos.clone().setY(0.5), new THREE.Vector3(0, 1, 0), 40, 4);
      return;
    }
    // shudder, swell, then burst into smaller mutants
    this.spawnTimers.push({ at: 0.9, parent: b });
    this.g.sfx('mutant_growl', { pitch: 0.7, volume: 1 });
  }

  private burst(parent: Boss): void {
    const c = this.g.combat;
    const tier = (parent.tier + 1) as Tier;
    const S = this.fightBreed.boss;
    const n = parent.tier === 0 ? S.mid : S.small;
    const at = parent.pos.clone();
    parent.vis.root.visible = false;
    c.gore.spray(at.clone().setY(parent.radius), new THREE.Vector3(0, 1, 0), 220, 7, 1.6);
    for (let i = 0; i < 10; i++) c.gore.puddle(at.x + (Math.random() - 0.5) * 3, at.z + (Math.random() - 0.5) * 3, 0.4 + Math.random() * 0.6);
    this.g.sfx('splat', { volume: 1, pitch: 0.6 });
    this.g.sfx('bone_crack', { volume: 1 });
    this.g.shake(0.8);
    const breed = this.fightBreed;
    for (let i = 0; i < n; i++) {
      const vis = makeRabbit(breed.id, 100 + Math.floor(Math.random() * 1000));
      vis.setGrowth(1);
      vis.setMutation(1);
      vis.root.scale.setScalar(TIER_SCALE[tier] * (breed.id === 'bo' ? 0.9 : 1));
      this.g.scene.add(vis.root);
      const a = (i / n) * Math.PI * 2 + Math.random();
      const e = this.makeEnemy(vis, tier, at.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.8)));
      e.yaw = a;
      e.takeKnock(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 3.5);
      vis.play('roar');
      if (tier === 1) e.splits = i < S.splitting;
      c.enemies.push(e);
      c.pendingHp = Math.max(0, c.pendingHp - e.maxHp);
    }
    events.emit('toast', { text: L(`Mutant se roztrhl na ${n} menší!`, `The mutant burst into ${n} smaller ones!`), kind: 'bad' });
  }

  /** a fully mutated enemy of any breed (screenshots / tests, later the arena); not part of the fight */
  preview(breed: BreedId, x: number, z: number, tier: Tier = 0): Boss {
    const vis = makeRabbit(breed, 77);
    vis.setGrowth(1);
    vis.setMutation(1);
    vis.root.scale.setScalar(TIER_SCALE[tier] * (breed === 'bo' ? 0.85 : breed === 'mb' ? 0.92 : 1));
    this.g.scene.add(vis.root);
    const e = new Boss(vis, BREEDS[breed], 0.5, this.g.garden.colliders, this.g.garden.houseRegion, this.hooks(), tier);
    e.pos.set(x, 0, z);
    vis.root.position.set(x, 0, z);
    e.look.update(0);
    return e;
  }

  /** Czech Albin: kits pour out of the burst brood sacs (they add to the brood's HP) */
  private summonKits(from: Boss, n: number): void {
    const c = this.g.combat;
    const breed = from.breed;
    for (let i = 0; i < n; i++) {
      const vis = makeRabbit(breed.id, 500 + Math.floor(Math.random() * 1000));
      vis.setGrowth(1);
      vis.setMutation(1);
      vis.root.scale.setScalar(TIER_SCALE[2]);
      this.g.scene.add(vis.root);
      const a = from.yaw + Math.PI + (i - 0.5) * 1.2;
      const e = this.makeEnemy(vis, 2, from.pos.clone().add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(from.radius + 0.4)), breed);
      e.yaw = a;
      e.takeKnock(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 3);
      c.enemies.push(e);
      c.broodMax += e.maxHp;
    }
    c.gore.spray(from.pos.clone().setY(from.radius * 1.5), new THREE.Vector3(0, 1, 0), 60, 5, 1.2);
    this.g.sfx('splat', { pitch: 0.8 });
    events.emit('toast', { text: L(`Z vaků na zádech vylezla ${n} mláďata!`, `${n} kits crawled out of the sacs on its back!`), kind: 'bad' });
  }

  startFight(): void {
    this.g.camFocus = null;
    this.g.combat.active = true;
    this.g.combat.tookHit = false;
    this.g.combat.refreshHud();
    this.g.rig.lockRotate = true;
    this.g.rig.lockZoom = true;
    this.g.music('boss');
    this.bossStartAt = performance.now();
    this.g.refreshObjective();
    this.g.combat.onPlayerDeath = () => (this.g.arena ? this.g.arena.onDeath() : this.g.survival ? this.g.survival.onDeath() : this.onDeath());
  }

  private onDeath(): void {
    this.deaths++;
    this.g.music('tension');
    setTimeout(() => {
      this.g.hud.openCustom('', (el) => {
        h('h2', '', L('Sežrána…', 'Eaten…'), el).style.color = 'var(--bad)';
        h('p', '', L('Mutant tě dostal. Věda vyžaduje oběti, ale tohle ne.', 'The mutant got you. Science demands sacrifices, but not this one.'), el);
        const b = h('button', 'primary', L('Zkusit znovu', 'Try again'), el);
        b.onclick = () => {
          this.g.hud.closeWindow();
          this.g.fade(() => {
            this.g.combat.resetForRetry();
            this.g.player.pos.set(BED.x, 0, BED.z + 0.6);
            if (this.boss) {
              this.spawnTimers = [];
              this.boss.revive();
              this.boss.vis.root.visible = true;
              const bp = hutchPoint(0, HUTCH.depth / 2 + 2.4);
              this.boss.pos.set(bp.x, 0, bp.z);
              this.resetBrood();
            }
            this.g.music('boss');
          });
        };
      }, false);
    }, 1500);
  }

  async victory(): Promise<void> {
    if (this.bossKilledAt) return;
    if (this.g.arena) {
      this.bossKilledAt = performance.now();
      this.g.arena.victory();
      return;
    }
    if (this.g.survival) {
      this.bossKilledAt = performance.now();
      void this.g.survival.endNight('killed');
      return;
    }
    this.bossKilledAt = performance.now();
    this.g.achievements.beatBreed(this.g.research.raising!.breed.id, !this.g.combat.tookHit);
    this.g.combat.active = false;
    this.g.combat.showBoss(false);
    this.g.music(null);
    this.g.sfx('victory_sting');
    await new Promise((r) => setTimeout(r, 2200));
    await this.g.say([
      this.sup(L('{name}? Haló?! Jste v pořádku?', '{name}? Hello?! Are you all right?')),
      { who: 'player', name: this.g.state.playerName, text: L('…Je po něm. Pane docente, máte vůbec tušení, co to bylo za krmivo?!', '…It is dead. Professor, do you have any idea what that feed was?!') },
      this.sup(
        L(
          'Úžasné! Totiž… hrozné! Ale hlavně: neztrácejte čas a ZVAŽTE HO. Tohle bude nejcitovanější bakalářka v historii fakulty.',
          'Amazing! I mean… terrible! But most importantly: do not waste time and WEIGH IT. This will be the most cited bachelor thesis in faculty history.',
        ),
      ),
    ]);
    this.g.setTimeOfDay('dawn');
    this.g.music('evening');
    const R = this.g.research.raising!;
    const mKg = (R.rabbits[this.mutantIdx].weight * Math.pow(2.6, 3) * 1.6) / 1000;
    await this.g.say([
      { who: 'narrator', name: L('Svítání', 'Dawn'), text: L(`Zahrada vypadá jako po bitvě. Max hrdě sedí na hromadě chlupů. Zbytky mutanta vážily dohromady ${num(mKg, 1)} kg – zapsáno do deníku. Samozřejmě.`, `The garden looks like a battlefield. Max sits proudly on a pile of fur. The mutant remains weighed ${num(mKg, 1)} kg in total – logged, of course.`) },
    ]);
    await this.g.fade(() => {
      this.g.setTimeOfDay('day');
      this.g.player.pos.set(LAYOUT.house.x, 0, LAYOUT.house.z + 8);
    }, 1200);
    await this.g.say([
      { who: 'narrator', name: L('O tři týdny později', 'Three weeks later'), text: L('Mendelova univerzita v Brně, zasedací místnost. Komise si listuje deníkem s podivnými skvrnami…', 'Mendel University in Brno, a meeting room. The committee leafs through a logbook with strange stains…') },
    ]);
    this.g.state.phase = 'results';
    localStorage.removeItem(saveKey(this.g.mode));
    this.g.showResults();
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number): void {
    const want = this.tableWanted();
    for (const p of this.parts) {
      p.obj.visible = want && !p.taken;
      if (p.obj.visible) p.pick.update(dt);
    }
    this.tableSite.visible = want && !this.tableObj.visible;
    if (this.tableSite.visible) (this.tableSite.children[this.tableSite.children.length - 1] as THREE.Mesh).scale.setScalar(1 + Math.sin(performance.now() / 300) * 0.04);
    if (this.flashlight) {
      const p = this.g.player;
      const f = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      this.flashlight.position.set(p.pos.x - f.x * 0.2, 2.2, p.pos.z - f.z * 0.2);
      this.flashlight.target.position.set(p.pos.x + f.x * 6, 0, p.pos.z + f.z * 6);
      this.flashlight.visible = this.g.state.phase === 'boss';
    }
    if (this.boss) {
      if (this.mutT >= 0 && this.mutT < 1) {
        this.mutT = Math.min(1, this.mutT + dt / 3);
        this.boss.vis.setMutation(this.mutT);
        this.boss.look.m = this.mutT;
        this.boss.vis.setGrowth(1.0);
        if (Math.random() < dt * 3) this.g.shake(0.15);
      }
      const frozen = this.g.dialog.open || this.g.hud.window !== 'none';
      const list = this.g.combat.enemies;
      for (const e of list) {
        if (!frozen) e.update(dt, this.g.player.pos, !this.g.player.dead);
        else {
          e.vis.update(dt, { speed: 0 });
          e.look.update(dt);
        }
      }
      // keep the brood from overlapping
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          if (!a.alive || !b.alive) continue;
          const d = a.pos.clone().sub(b.pos).setY(0);
          const min = (a.radius + b.radius) * 0.75;
          const l = d.length();
          if (l < min && l > 0.001) {
            d.multiplyScalar((min - l) / l / 2);
            a.pos.add(d);
            b.pos.sub(d);
          }
        }
      if (!frozen)
        for (const t of [...this.spawnTimers]) {
          t.at -= dt;
          t.parent.vis.root.scale.multiplyScalar(1 + dt * 0.35); // swelling before the burst
          if (t.at <= 0) {
            this.spawnTimers.splice(this.spawnTimers.indexOf(t), 1);
            this.burst(t.parent);
          }
        }
      // the fight is won once nothing is alive and nothing is about to burst – never wait for the
      // HP-bar bookkeeping (pendingHp), so a rounding leftover can not block the ending
      if (this.g.state.phase === 'boss' && this.g.combat.active && !this.spawnTimers.length && this.g.combat.alive.length === 0) {
        this.g.combat.pendingHp = 0;
        this.victory();
      }
    }
  }

  markers(): MapMarker[] {
    const ph = this.g.state.phase;
    const m: MapMarker[] = [];
    if (this.tableWanted()) {
      for (const p of this.parts) if (!p.taken) m.push({ x: p.pt.x, z: p.pt.z, k: 'part' });
      if (this.parts.every((p) => p.taken)) m.push({ x: TABLE.x, z: TABLE.z, k: 'goal', big: true });
    } else if ((ph === 'slaughter' && this.results.length < 2) || (ph === 'raise' && this.tableBuilt && this.g.research.eldersDue()))
      m.push({ x: TABLE.x, z: TABLE.z, k: 'goal', big: true });
    if (ph === 'evening') {
      m.push({ x: BENCH.x, z: BENCH.z, k: 'goal' });
      if (this.g.state.inventory.count('meat')) m.push({ x: KITCHEN.x, z: KITCHEN.z, k: 'food' });
      m.push({ x: BED.x, z: BED.z, k: 'sleep', big: true });
    }
    if (ph === 'boss') {
      for (const e of this.g.combat.alive) m.push({ x: e.pos.x, z: e.pos.z, k: 'enemy', big: e.tier === 0 });
      if (!this.g.combat.safeOpen && !this.g.arena) m.push({ x: HOUSE_SPOTS.safe.x, z: HOUSE_SPOTS.safe.z, k: 'goal' });
    }
    return m;
  }

  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    const ph = this.g.state.phase;
    if (ph === 'slaughter' && !this.tableBuilt)
      return {
        title: L('Jatečný rozbor', 'Carcass analysis'),
        text: L('Sestav porážkový stůl', 'Assemble the slaughter table'),
        list: this.tableTasks(),
      };
    if (ph === 'slaughter')
      return {
        title: L('Jatečný rozbor', 'Carcass analysis'),
        text: L(`Zpracuj dva králíky na porážkovém stole (${this.results.length}/2)`, `Process two rabbits at the slaughter table (${this.results.length}/2)`),
        list: this.results.map((r) => ({ text: `${r.name}: ${num(r.dp, 2)} %`, done: true })),
      };
    if (ph === 'evening')
      return {
        title: L('Večer', 'Evening'),
        text: L('Vyrob si vybavení a jdi spát', 'Craft some gear and go to sleep'),
        list: [
          { text: L('Dílna v kůlně (kůže, kosti, tlapky)', 'Workbench in the shed (skin, bones, paws)'), done: ['bag', 'vest', 'cap', 'luckypaw', 'wreath'].some((k) => this.g.gear.crafted[k]) },
          { text: L('Jít spát (postel)', 'Sleep (bed)'), done: false },
        ],
      };
    if (ph === 'boss')
      return {
        title: L('PŘEŽIJ!', 'SURVIVE!'),
        text: L('Zabij zmutovaného králíka', 'Kill the mutated rabbit'),
        list: [
          { text: L('Najdi zbraně po zahradě', 'Find weapons around the garden'), done: this.g.combat.owned.length >= 3 },
          { text: L('Otevři trezor (kód = 1. jatečná výtěžnost)', 'Open the safe (code = 1st dressing %)'), done: this.g.combat.safeOpen },
        ],
      };
    return null;
  }
}
