// End-game flow: slaughter & carcass analysis, crafting, evening, the night mutation and the boss fight.
import * as THREE from 'three';
import { events } from '../core/events';
import { L, num } from '../core/L';
import { refWeight, endAge } from '../data/breeds';
import { h } from '../ui/dom';
import type { Line } from '../ui/dialog';
import type { MapMarker } from '../ui/map';
import { breedName } from '../ui/raisingPanels';
import { LAYOUT } from '../world/garden';
import { HUTCH } from '../world/hutch';
import { box, cyl, group } from '../world/lowpoly';
import { Boss } from './boss';
import type { Game } from './game';
import type { RabbitSim } from './raising';

export interface SlaughterResult {
  name: string;
  liveWeight: number;
  carcass: number;
  dp: number;
  skin: number;
}

const TABLE = { x: HUTCH.x + 6.5, z: HUTCH.z + 5.5 };
const BENCH = { x: LAYOUT.shed.x - 1.6, z: LAYOUT.shed.z };
const KITCHEN = { x: LAYOUT.house.x - 3.5, z: LAYOUT.house.z - 3.6 };

export class Finale {
  results: SlaughterResult[] = [];
  mutantIdx = -1;
  boss: Boss | null = null;
  private tableObj: THREE.Group;
  private mutT = -1;
  private crafted = { bag: false, vest: false, paw: false };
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
    const phase = () => this.g.state.phase;
    g.interactables.push({
      x: TABLE.x,
      z: TABLE.z + 0.9,
      radius: 1.6,
      label: () => L('Porážkový stůl – jatečný rozbor', 'Slaughter table – carcass analysis'),
      enabled: () => phase() === 'slaughter' && this.results.length < 2,
      act: () => this.openTable(),
    });
    g.interactables.push({
      x: BENCH.x + 1.1,
      z: BENCH.z,
      radius: 1.5,
      label: () => L('Dílna – vyrobit vybavení', 'Workbench – craft gear'),
      enabled: () => phase() === 'slaughter' || phase() === 'evening' || phase() === 'boss',
      act: () => this.openCraft(),
    });
    g.interactables.push({
      x: KITCHEN.x,
      z: KITCHEN.z + 1.2,
      radius: 1.5,
      label: () => L('Kuchyň – uvařit guláš', 'Kitchen – cook goulash'),
      enabled: () => (phase() === 'slaughter' || phase() === 'evening' || phase() === 'boss') && g.state.inventory.count('meat') > 0,
      act: () => this.cook(),
    });
    g.interactables.push({
      x: LAYOUT.house.x + 3.6,
      z: LAYOUT.house.z - 3.0,
      radius: 1.8,
      label: () => L('Jít spát', 'Go to sleep'),
      enabled: () => phase() === 'evening',
      act: () => this.night(),
    });
  }

  serialize(): object {
    return { results: this.results, mutantIdx: this.mutantIdx, crafted: this.crafted, deaths: this.deaths };
  }

  restore(d: { results: SlaughterResult[]; mutantIdx: number; crafted: Finale['crafted']; deaths: number }): void {
    this.results = d.results;
    this.mutantIdx = d.mutantIdx;
    this.crafted = d.crafted;
    this.deaths = d.deaths;
    const ph = this.g.state.phase;
    this.tableObj.visible = ph === 'slaughter' || ph === 'evening';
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
    this.g.combat.chainsawUnlocked = acc.total > 0 && acc.correct / acc.total >= 0.85;
    this.tableObj.visible = true;
    const lines: Line[] = [
      this.sup(L('Výkrm je u konce, {name}! Máte kompletní růstovou křivku. Teď to nejdůležitější – jatečný rozbor.', 'Fattening is complete, {name}! You have a full growth curve. Now the most important part – the carcass analysis.')),
      this.sup(
        L(
          `U králíkárny jsem vám nechal porážkový stůl. Zpracujte dva králíky a zapište si jatečnou výtěžnost. ${m.name} nechte na zítřek – ${m.mutagen > 0 ? 'jedl nejvíc toho BunnyBoostu a chci ho vidět osobně' : 'je nejtěžší a chci ho vidět osobně'}.`,
          `I left a slaughter table by the hutch. Process two rabbits and note the dressing percentage. Leave ${m.name} for tomorrow – ${m.mutagen > 0 ? 'it ate the most BunnyBoost and I want to see it myself' : 'it is the heaviest and I want to see it myself'}.`,
        ),
      ),
    ];
    if (this.g.combat.chainsawUnlocked)
      lines.push(this.sup(L('Mimochodem – váš deník je vzorný. Za odměnu jsem vám v kůlně nechal dárek. Brm brm.', 'By the way – your logbook is exemplary. As a reward I left you a present in the shed. Vroom vroom.')));
    await this.g.say(lines);
    this.g.state.phase = 'slaughter';
    this.g.refreshObjective();
    this.g.save();
  }

  // ------------------------------------------------------------------ slaughter table
  private openTable(): void {
    const R = this.g.research.raising!;
    const render = (el: HTMLDivElement) => {
      h('h2', '', L('Jatečný rozbor', 'Carcass analysis'), el);
      h('p', 'small', L('Vyber králíka. (Proběhne mimo obraz – je to věda, ne horor. Zatím.)', 'Pick a rabbit. (Happens off-screen – this is science, not horror. Yet.)'), el);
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
    const res: SlaughterResult = { name: r.name, liveWeight: live, carcass, dp, skin };
    this.results.push(res);
    if (this.results.length === 1) this.g.combat.safeCode = String(Math.round(dp * 100)).padStart(4, '0').slice(0, 4);
    const slot = this.g.research.slotOf(r);
    await this.g.fade(() => {
      if (slot) slot.root.visible = false;
    }, 900);
    this.g.sfx('bone_crack', { volume: 0.4 });
    const inv = this.g.state.inventory;
    inv.add('skin', 1);
    inv.add('meat', 2);
    inv.add('paw', 4);
    inv.add('bones', 1);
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
      h('p', 'small', L('Získáno: kůže 1×, maso 2×, tlapky 4×, kosti 1×. Výsledek je zapsán v deníku.', 'Gained: skin 1×, meat 2×, paws 4×, bones 1×. The result is stored in the logbook.'), el);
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
          'Z kůží si můžete v dílně v kůlně něco ušít a z masa uvařit v kuchyni guláš. Pak se vyspěte – zítra ráno přijedu na posledního králíka.',
          'You can make something from the skins at the workbench in the shed, and cook goulash from the meat in the kitchen. Then get some sleep – tomorrow morning I will come for the last rabbit.',
        ),
      ),
    ]);
    this.g.state.phase = 'evening';
    this.g.refreshObjective();
    this.g.save();
  }

  // ------------------------------------------------------------------ crafting
  private openCraft(): void {
    const inv = this.g.state.inventory;
    const c = this.g.combat;
    const recipes: { id: keyof Finale['crafted']; name: string; desc: string; need: Record<string, number>; apply: () => void }[] = [
      { id: 'bag', name: L('Kožený vak', 'Leather bag'), desc: L('+6 míst v inventáři', '+6 inventory slots'), need: { skin: 1 }, apply: () => inv.grow(6) },
      { id: 'vest', name: L('Kožená vesta', 'Leather vest'), desc: L('o 30 % menší zranění', '30% less damage taken'), need: { skin: 1, bones: 1 }, apply: () => (c.armor = 0.7) },
      { id: 'paw', name: L('Tlapka pro štěstí', 'Lucky paw'), desc: L('20 % šance na kritický zásah (×2)', '20% critical hit chance (×2)'), need: { paw: 2 }, apply: () => (c.crit = 0.2) },
    ];
    const render = (el: HTMLDivElement) => {
      h('h2', '', L('Dílna', 'Workbench'), el);
      for (const r of recipes) {
        const row = h('div', '', undefined, el);
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:16px;padding:8px 0;border-bottom:1px solid var(--line)';
        const t = h('div', '', undefined, row);
        h('b', '', r.name, t);
        h('div', 'small', `${r.desc} · ${Object.entries(r.need).map(([k, n]) => `${n}× ${k === 'skin' ? L('kůže', 'skin') : k === 'bones' ? L('kosti', 'bones') : L('tlapka', 'paw')}`).join(', ')}`, t);
        const ok = Object.entries(r.need).every(([k, n]) => inv.count(k) >= n);
        const b = h('button', ok && !this.crafted[r.id] ? 'primary' : '', this.crafted[r.id] ? '✓' : L('Vyrobit', 'Craft'), row);
        b.disabled = !ok || this.crafted[r.id];
        b.onclick = () => {
          for (const [k, n] of Object.entries(r.need)) inv.remove(k, n);
          r.apply();
          this.crafted[r.id] = true;
          this.g.sfx('hammer');
          this.g.save();
          events.emit('toast', { text: `${L('Vyrobeno', 'Crafted')}: ${r.name}`, kind: 'good' });
          c.refreshHud();
          this.g.hud.refresh();
        };
      }
    };
    this.g.hud.openCustom('', render);
  }

  private cook(): void {
    const inv = this.g.state.inventory;
    if (!inv.remove('meat', 1)) return;
    inv.add('goulash', 1);
    this.g.sfx('pour_feed', { pitch: 0.6 });
    events.emit('toast', { text: L('Uvařen králičí guláš (+50 HP, klávesa H)', 'Cooked rabbit goulash (+50 HP, key H)'), kind: 'good' });
    this.g.combat.refreshHud();
  }

  // ------------------------------------------------------------------ night & boss
  private async night(): Promise<void> {
    const R = this.g.research.raising!;
    const m = R.rabbits[this.mutantIdx];
    await this.g.fade(() => {
      this.g.setTimeOfDay('night');
      this.g.player.pos.set(LAYOUT.house.x + 3.6, 0, LAYOUT.house.z - 2.0);
      this.g.music('tension');
      if (!this.flashlight) {
        this.flashlight = new THREE.SpotLight('#fff4d6', 30, 22, 0.55, 0.5, 1.4);
        this.g.scene.add(this.flashlight, this.flashlight.target);
      }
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
    const start = new THREE.Vector3(HUTCH.x + (this.mutantIdx - 1) * HUTCH.boxW, 0, HUTCH.z + 2.4);
    vis.root.position.copy(start);
    // a real beast: taller than the player
    vis.root.scale.setScalar(breed.id === 'bo' ? 1.45 : breed.id === 'mb' ? 1.55 : 1.7);
    this.g.camFocus = start.clone();
    const house = this.g.garden.houseRegion;
    this.boss = new Boss(vis, breed, boost, this.g.garden.colliders, house, {
      damagePlayer: (a, from, k) => this.g.combat.hurt(a, from, k),
      shake: (a) => this.g.shake(a),
      sfx: (n, o) => this.g.sfx(n, o),
      shockwave: (x, z, r) => this.g.combat.shockwave(x, z, r),
      telegraph: (f, t, d) => this.g.combat.telegraph(f, t, d),
    });
    this.boss.pos.copy(start);
    this.mutT = 0;
    this.g.state.phase = 'boss';
    this.g.combat.boss = this.boss;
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
          'Poslouchejte: v domě u vchodu je trezor s brokovnicí. Odpoledne jsem kód přenastavil na vaši první jatečnou výtěžnost – čtyři číslice bez čárky. Ať si ji pamatujete do obhajoby! A seberte cokoliv, co najdete – vidle, sekeru, cokoli!',
          'Listen: there is a safe with a shotgun by the house entrance. This afternoon I reset the code to your first dressing percentage – four digits, no decimal point. So you remember it for the defence! And grab anything you find – pitchfork, axe, anything!',
        ),
      ),
      { who: 'narrator', name: L('Ovládání boje', 'Combat controls'), text: L('Levé tlačítko – útok · 1–0 / kolečko – zbraně · Mezerník – úskok · R – přebít · H – guláš. 🎮 RT – útok · LB/RB – zbraně · B/LT – úskok · X – přebít · Y – guláš', 'Left click – attack · 1–0 / wheel – weapons · Space – dodge · R – reload · H – goulash. 🎮 RT – attack · LB/RB – weapons · B/LT – dodge · X – reload · Y – goulash') },
    ]);
    this.startFight();
  }

  private startFight(): void {
    this.g.camFocus = null;
    this.g.combat.active = true;
    this.g.combat.refreshHud();
    this.g.rig.lockRotate = true;
    this.g.rig.lockZoom = true;
    this.g.music('boss');
    this.bossStartAt = performance.now();
    this.g.refreshObjective();
    this.g.combat.onPlayerDeath = () => this.onDeath();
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
            this.g.player.pos.set(LAYOUT.house.x + 3.6, 0, LAYOUT.house.z - 2.0);
            if (this.boss) {
              this.boss.hp = this.boss.maxHp;
              this.boss.pos.set(HUTCH.x, 0, HUTCH.z + 3);
            }
            this.g.music('boss');
          });
        };
      }, false);
    }, 1500);
  }

  async victory(): Promise<void> {
    this.bossKilledAt = performance.now();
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
    this.g.state.phase = 'results';
    this.g.showResults();
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number): void {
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
        this.boss.vis.setGrowth(1.0);
        if (Math.random() < dt * 3) this.g.shake(0.15);
      }
      const frozen = this.g.dialog.open || this.g.hud.window !== 'none';
      if (!frozen) this.boss.update(dt, this.g.player.pos, !this.g.player.dead);
      else this.boss.vis.update(dt, { speed: 0 });
    }
  }

  markers(): MapMarker[] {
    const ph = this.g.state.phase;
    const m: MapMarker[] = [];
    if (ph === 'slaughter' && this.results.length < 2) m.push({ x: TABLE.x, z: TABLE.z, color: '#ffcf4a', big: true });
    if (ph === 'evening') {
      m.push({ x: BENCH.x, z: BENCH.z, color: '#ffcf4a' });
      if (this.g.state.inventory.count('meat')) m.push({ x: KITCHEN.x, z: KITCHEN.z, color: '#d9545c' });
      m.push({ x: LAYOUT.house.x + 3.6, z: LAYOUT.house.z - 3.0, color: '#ffffff', big: true });
    }
    if (ph === 'boss' && this.boss?.alive) {
      m.push({ x: this.boss.pos.x, z: this.boss.pos.z, color: '#ff3b30', big: true });
      if (!this.g.combat.safeOpen) m.push({ x: 2.6, z: this.g.garden.houseRegion.z2 - 1.05, color: '#ffcf4a' });
    }
    return m;
  }

  objective(): { title: string; text: string; list: { text: string; done: boolean }[] } | null {
    const ph = this.g.state.phase;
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
          { text: L('Dílna v kůlně (kůže, kosti, tlapky)', 'Workbench in the shed (skin, bones, paws)'), done: this.crafted.bag || this.crafted.vest || this.crafted.paw },
          { text: L('Guláš v kuchyni', 'Goulash in the kitchen'), done: this.g.state.inventory.count('goulash') > 0 },
          { text: L('Jít spát (gauč)', 'Sleep (sofa)'), done: false },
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
