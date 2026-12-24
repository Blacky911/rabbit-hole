// Player combat: weapons (pickup, hotbar, attacks), HP, dash, healing, hit effects and the safe/drawer.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { h } from '../ui/dom';
import { HOUSE_SPOTS } from '../world/garden';
import { itemModel } from '../world/itemModels';
import { FOOD, HEALS, ITEMS } from '../data/items';
import { t } from '../core/i18n';
import { ARROWS } from './gear';
import { box, cyl, drawerModel, group } from '../world/lowpoly';
import type { Boss } from './boss';
import type { Game } from './game';
import { Gore } from './gore';
import { AMMO_SPOTS, CRATE, LOADED, holdWeapon, swingStyle, WEAPON_ORDER, WEAPON_SPOTS, WEAPONS, weaponModel, weaponName, type WeaponId } from './weapons';

/** how far the nightstand drawer slides out */
const DRAWER_PULL = 0.3;

const css = `
.cbar { position:absolute; left:50%; bottom:88px; transform:translateX(-50%); width:min(440px, 70vw); padding:7px 12px 6px; }
.cbar .row { display:flex; align-items:center; gap:10px; }
.cbar .heart { font-size:22px; line-height:1; filter:drop-shadow(0 2px 0 #000); }
.cbar .track { position:relative; flex:1; height:22px; border-radius:11px; background:rgba(0,0,0,0.45); border:2px solid rgba(255,255,255,0.25); overflow:hidden; }
.cbar .fill { height:100%; transition:width .15s, background-color .3s; }
.cbar .num { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font:900 13px var(--display, sans-serif); color:#fff; text-shadow:0 1px 2px #000, 0 0 4px #000; letter-spacing:.5px; }
.cbar .perks { font-size:11px; color:var(--ink-dim); margin-top:4px; text-align:center; }
.cbar.low .track { animation: hpPulse .8s ease-in-out infinite; }
@keyframes hpPulse { 50% { border-color:#ff3b30; box-shadow:0 0 12px #ff3b30; } }
.bossbar { position:absolute; top:16px; left:50%; transform:translateX(-50%); width:min(620px, 60vw); padding:8px 14px; text-align:center; }
.bossbar .nm { font:900 16px var(--display); letter-spacing:1px; color:#ff6b5e; text-shadow:0 2px 0 #000; }
.bossbar .tr { font-size:11px; color:var(--ink-dim); }
.bossbar .track { position:relative; height:18px; border-radius:9px; background:rgba(255,255,255,0.1); overflow:hidden; margin-top:5px; }
.bossbar .num { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font:900 12px var(--display, sans-serif); color:#fff; text-shadow:0 1px 2px #000, 0 0 4px #000; }
.bossbar .fill { height:100%; background:linear-gradient(90deg,#7a0a10,#c4161c,#ff3b30); transition:width .1s; }
.drawbar { position:absolute; left:50%; top:calc(50% + 26px); width:90px; height:7px; transform:translateX(-50%); border-radius:4px; background:rgba(0,0,0,.45); border:1px solid rgba(255,255,255,.35); overflow:hidden; }
.drawbar .fill { height:100%; width:0; }
.wbar { position:absolute; bottom:16px; left:50%; transform:translateX(-50%); display:flex; gap:5px; padding:6px; }
.wslot { width:58px; height:58px; border-radius:8px; border:1px solid var(--line); background:rgba(255,255,255,0.05); position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center; font-size:10.5px; text-align:center; line-height:1.1; }
.wslot.on { border-color:var(--accent); background:rgba(255,207,74,0.15); }
.wslot .k { position:absolute; top:2px; left:4px; font-size:10px; color:var(--ink-dim); }
.wslot .a { font-weight:800; font-size:11px; color:var(--accent); margin-top:2px; }
.wslot .a.magnum { color:#ff7a3a; text-shadow:0 0 6px rgba(255,90,30,.7); }
.vign { position:absolute; inset:0; pointer-events:none; box-shadow: inset 0 0 160px 40px rgba(200,0,0,0.0); transition: box-shadow .25s; }
.splats { position:absolute; inset:0; pointer-events:none; }
.splat { position:absolute; border-radius:50%; background:radial-gradient(circle at 40% 40%, rgba(170,8,16,0.95), rgba(120,0,8,0.85) 60%, rgba(120,0,8,0) 72%); transition: opacity 2.5s; }
.keypad { text-align:center; }
.keypad .disp { font:700 40px monospace; background:#111; color:#7fff7a; border-radius:8px; padding:10px; margin:8px 0; letter-spacing:10px; }
.keypad .grid { display:grid; grid-template-columns:repeat(3,64px); gap:6px; justify-content:center; }
.keypad .grid button { font-size:20px; height:54px; }
.keypad .note { font-size:12px; color:var(--ink-dim); max-width:260px; margin:8px auto 0; }
`;

interface WorldPickup {
  obj: THREE.Object3D;
  x: number;
  z: number;
  taken: boolean;
  visible: () => boolean;
}

/** seconds for a full bow draw */
const DRAW_FULL = 1.1;
/** arrow kinds: damage multiplier against mutants / game animals */
const ARROW_VS: Record<string, { enemy: number; game: number }> = {
  arrow: { enemy: 0.85, game: 0.85 },
  arrowhunt: { enemy: 0.5, game: 1.4 },
  arrowwar: { enemy: 1.6, game: 1.2 },
};
const ARROW_TAG: Record<string, string> = { arrow: '·', arrowhunt: '🌿', arrowwar: '⚔' };
/** shotgun shell kinds (R cycles): ordinary buckshot and grandpa's Magnum (1.7×) */
const SHELLS = ['shells', 'magnum'] as const;
const SHELL_TAG: Record<string, string> = { shells: '·', magnum: '💥M' };

export class Combat {
  readonly gore: Gore;
  owned: WeaponId[] = [];
  current: WeaponId | null = null;
  mag: Record<string, number> = { pistol: 0, shotgun: 0, vz58: 0, bow: 0 };
  /** how many of the shells in the shotgun are Magnum ones */
  magnumIn = 0;
  hp = 100;
  /** got hurt during this fight (achievement 'untouchable') */
  tookHit = false;
  /** damage taken in this fight (arena stats) */
  dmgTaken = 0;
  maxHp = 100;
  armor = 1;
  crit = 0.05;
  enemies: Boss[] = [];
  /** damage multiplier for melee (work gloves) */
  meleeMul = 1;
  /** total HP of the whole mutant brood, for the boss bar */
  broodMax = 1;
  active = false;
  safeCode = '0000';
  safeOpen = false;
  drawerOpen = false;
  crateOpen = false;
  private held: THREE.Object3D | null = null;
  private cd = 0;
  private swingT = -1;
  private swingDur = 0.35;
  private struck = false;
  private reloadT = 0;
  private dashT = 0;
  private dashCd = 0;
  private iframes = 0;
  private pickups: WorldPickup[] = [];
  private effects: { obj: THREE.Object3D; t: number; life: number; kind: 'flash' | 'tracer' | 'ring' | 'tele' | 'arrow' | 'fx'; tick?: (k: number, dt: number) => void }[] = [];
  /** frozen by the Vienna Blue's breath: she moves slower */
  slowT = 0;
  private ui: { root: HTMLDivElement; hp: HTMLDivElement; hpTxt: HTMLSpanElement; perks: HTMLDivElement; boss: HTMLDivElement; bossFill: HTMLDivElement; bossNm: HTMLDivElement; bossTr: HTMLDivElement; wbar: HTMLDivElement; vign: HTMLDivElement; splats: HTMLDivElement };
  private ray = new THREE.Raycaster();
  onPlayerDeath: (() => void) | null = null;
  bossLabel = '';
  private bossNum!: HTMLSpanElement;

  constructor(private g: Game, uiRoot: HTMLElement) {
    this.gore = new Gore(g.scene);
    h('style', '', css, document.head);
    const root = h('div', '', undefined, uiRoot);
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    const vign = h('div', 'vign', undefined, root);
    const splats = h('div', 'splats', undefined, root);
    const cbar = h('div', 'panel cbar', undefined, root);
    const row = h('div', 'row', undefined, cbar);
    h('span', 'heart', '❤', row);
    const tr = h('div', 'track', undefined, row);
    const hp = h('div', 'fill', undefined, tr);
    const hpTxt = h('span', 'num', '100', tr);
    const perks = h('div', 'perks', '', cbar);
    const boss = h('div', 'panel bossbar', undefined, root);
    const bossNm = h('div', 'nm', '', boss);
    const bossTr = h('div', 'tr', '', boss);
    const bt = h('div', 'track', undefined, boss);
    const bossFill = h('div', 'fill', undefined, bt);
    this.bossNum = h('span', 'num', '', bt);
    boss.style.display = 'none';
    const wbar = h('div', 'panel wbar', undefined, root);
    wbar.style.display = 'none';
    // bow draw meter under the crosshair
    this.drawBar = h('div', 'drawbar', undefined, root);
    this.drawFill = h('div', 'fill', undefined, this.drawBar);
    this.drawBar.style.display = 'none';
    this.ui = { root, hp, hpTxt, perks, boss, bossFill, bossNm, bossTr, wbar, vign, splats };
    // ammo taken from storage / crafted arrows etc. must show in the weapon bar right away
    events.on('inventoryChanged', () => this.refreshHud());
    this.buildPickups();
    this.registerHouseInteractables();
    this.buildCrate();
    this.refreshHud();
  }

  serialize(): object {
    return {
      owned: this.owned,
      mag: this.mag,
      arrows: [this.arrowType, this.nocked],
      shell: this.shellType,
      magnumIn: this.magnumIn,
      taken: this.pickups.map((p) => p.taken),
      safeOpen: this.safeOpen,
      drawerOpen: this.drawerOpen,
      crateOpen: this.crateOpen,
      v: 3,
      code: this.safeCode,
      armor: this.armor,
      crit: this.crit,
    };
  }

  restore(d: { owned: WeaponId[]; mag: Record<string, number>; arrows?: string[]; shell?: string; magnumIn?: number; taken: boolean[]; safeOpen: boolean; drawerOpen: boolean; crateOpen?: boolean; v?: number; code: string; armor: number; crit: number }): void {
    if (d.arrows) [this.arrowType, this.nocked] = d.arrows;
    if (d.shell === 'shells' || d.shell === 'magnum') this.shellType = d.shell;
    if (typeof d.magnumIn === 'number') this.magnumIn = Math.min(d.magnumIn, d.mag.shotgun ?? 0);
    this.owned = d.owned;
    this.mag = { ...this.mag, ...d.mag };
    // saves before v0.10 had a (removed) chainsaw spot at index 13
    let taken = !d.v && d.taken.length === WEAPON_SPOTS.length + 1 + 9 ? d.taken.filter((_, i) => i !== 13) : d.taken;
    // saves before v0.11 had 9 ammo spots (now 4 – limited ammo): keep the ones that still exist
    if ((d.v ?? 0) < 3) {
      const W = WEAPON_SPOTS.length;
      taken = [...taken.slice(0, W), ...[0, 4, 6, 7].map((k) => !!taken[W + k])];
    }
    this.owned = this.owned.filter((id) => id in WEAPONS);
    taken.forEach((t, i) => {
      if (t && this.pickups[i]) {
        this.pickups[i].taken = true;
        this.pickups[i].obj.visible = false;
      }
    });
    this.safeCode = d.code;
    this.armor = d.armor;
    this.crit = d.crit;
    if (d.safeOpen) {
      this.safeOpen = true;
      this.safeDoor.rotation.y = -1.9;
    }
    if (d.crateOpen) this.openCrate(true);
    if (d.drawerOpen) {
      this.drawerOpen = true;
      this.drawerObj.position.z += DRAWER_PULL;
    }
    if (this.owned.length) this.equip(this.owned[0]);
    this.refreshHud();
  }

  // ------------------------------------------------------------------ world pickups
  private buildPickups(): void {
    for (const s of WEAPON_SPOTS) {
      const m = weaponModel(s.id);
      const nock = m.getObjectByName('nock');
      if (nock) nock.visible = false; // the bow on the wall has no arrow on the string
      const minY = new THREE.Box3().setFromObject(m).min.y;
      const holder = new THREE.Group();
      holder.add(m);
      holder.position.set(s.x, s.y ?? this.g.garden.surfaceY(s.x, s.z), s.z);
      holder.rotation.y = s.rot;
      const kind = WEAPONS[s.id].kind;
      const place = s.place ?? 'ground';
      if (place === 'lean') {
        // tool standing on its end, top resting against the wall (+Z local)
        const tilt = s.id === 'scythe' ? 0.16 : 0.22;
        m.rotation.set(tilt, s.id === 'scythe' || s.id === 'bow' ? Math.PI / 2 : 0, 0);
        m.position.y = -minY * Math.cos(tilt) + 0.02;
      } else if (place === 'stuck') {
        // axe chopped into the block: edge down in the wood, handle rising towards the grip
        m.rotation.set(-1.25, 0, 0);
        m.position.set(0, 0.97, -0.55);
      } else if (s.hidden === 'safe') {
        // standing upright in the gun safe, barrel up
        m.rotation.set(-Math.PI / 2, 0, 0);
        m.position.y = 0.32;
      } else if (kind === 'gun') {
        // lying on its side
        m.rotation.set(0, 0, Math.PI / 2);
        m.position.y = 0.05;
      } else {
        // lay it on the ground (tool axis horizontal)
        m.rotation.set(Math.PI / 2, 0, 0);
        m.position.y = 0.06;
      }
      holder.traverse((o) => (o.castShadow = true));
      // lying on the ground / floor / a surface: never sunk into it (round 18 #14)
      if (place === 'ground' && !s.hidden) this.g.garden.placeOn(holder, s.x, s.z, s.y);
      this.g.scene.add(holder);
      const p: WorldPickup = {
        obj: holder,
        x: s.x,
        z: s.z,
        taken: false,
        visible: () =>
          s.hidden === 'safe'
            ? this.safeOpen
            : s.hidden === 'drawer'
              ? this.drawerOpen
              : s.hidden === 'crate'
                ? this.crateOpen
                : true,
      };
      this.pickups.push(p);
      this.g.interactables.push({
        x: s.x,
        z: s.z,
        radius: 1.5,
        label: () => `${L('Sebrat', 'Take')}: ${weaponName(s.id)}`,
        enabled: () => !p.taken && p.visible(),
        act: () => {
          p.taken = true;
          p.obj.visible = false;
          this.give(s.id);
        },
      });
    }
    for (const a of AMMO_SPOTS) {
      let o: THREE.Object3D;
      if (a.item === 'arrow') {
        // the quiver with arrows, lying along the workbench (round 19 #10)
        const q = itemModel('quiver');
        q.rotation.x = Math.PI / 2;
        q.position.set(0, 0.075, -0.25);
        o = new THREE.Group().add(q);
      } else {
        o = itemModel(a.item);
        o.rotation.y = (a.x * 7.3 + a.z) % Math.PI;
      }
      o.traverse((c) => (c.castShadow = true));
      this.g.garden.placeOn(o, a.x, a.z, a.y);
      this.g.scene.add(o);
      const p: WorldPickup = { obj: o, x: a.x, z: a.z, taken: false, visible: () => true };
      this.pickups.push(p);
      let left = a.count;
      this.g.interactables.push({
        x: a.x,
        z: a.z,
        radius: 1.3,
        label: () => `${L('Sebrat', 'Take')}: ${a.item === 'shells' ? L('Broky', 'Shells') : a.item === 'ammo762' ? L('Zásobník 7,62 mm', '7.62 mm magazine') : a.item === 'arrow' ? L('Toulec se šípy', 'Quiver of arrows') : L('Zásobník do pistole', 'Pistol magazine')} ×${left}`,
        enabled: () => !p.taken,
        act: () => {
          // the quiver of arrows: the quiver itself first (worn straight away when there is a place for it)
          if (a.item === 'arrow' && !this.g.gear.found.quiver0) {
            if (this.g.state.inventory.add('quiver', 1) <= 0) return void events.emit('toast', { text: L('Na toulec nemáš místo v batohu.', 'No room in the backpack for the quiver.'), kind: 'bad' });
            this.g.gear.found.quiver0 = true;
            const worn = this.g.gear.wear('quiver');
            events.emit('toast', { text: worn ? L('🏹 Toulec máš na sobě – unese 20 základních šípů navíc.', '🏹 You are wearing the quiver – it holds 20 more basic arrows.') : L('🏹 Toulec je v batohu – nasaď si ho (opasek, batoh nebo záda).', '🏹 The quiver is in your backpack – put it on (belt, pack or back).'), kind: 'good' });
          }
          const n = this.g.state.inventory.add(a.item, left);
          if (n <= 0) {
            events.emit('toast', { text: this.g.gear.ammoFullMsg(a.item), kind: 'bad' });
            return;
          }
          left -= n;
          this.g.sfx('pickup');
          events.emit('toast', { text: `+${n}× ${a.item === 'shells' ? L('broky', 'shells') : a.item === 'arrow' ? L('šípy', 'arrows') : L('náboje', 'rounds')}${left > 0 ? ` · ${this.g.gear.ammoFullMsg(a.item)}` : ''}`, kind: left > 0 ? 'info' : 'good' });
          if (left <= 0) {
            p.taken = true;
            p.obj.visible = false;
          }
          this.refreshHud();
        },
      });
    }
  }

  private safeObj!: THREE.Group;
  private safeDoor!: THREE.Object3D;
  private drawerObj!: THREE.Object3D;

  private registerHouseInteractables(): void {
    const hr = this.g.garden.houseRegion;
    // gun safe in the vestibule, with a shotgun logo
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#3a4045';
    x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#d9b44a';
    x.lineWidth = 6;
    x.strokeRect(8, 8, 112, 112);
    x.fillStyle = '#d9b44a';
    // shotgun silhouette
    x.fillRect(18, 58, 70, 9);
    x.fillRect(18, 69, 70, 5);
    x.beginPath();
    x.moveTo(84, 56);
    x.lineTo(112, 62);
    x.lineTo(114, 82);
    x.lineTo(92, 76);
    x.closePath();
    x.fill();
    x.fillRect(70, 74, 6, 10);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    void hr;
    const { x: sx, z: sz } = HOUSE_SPOTS.safe;
    this.safeObj = group(box(0.8, 1.5, 0.7, '#3a4045', { y: 0.75 }));
    this.safeDoor = new THREE.Group();
    const door = box(0.74, 1.4, 0.05, '#454c52', { x: 0.37, y: 0.75 });
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.4 }));
    logo.position.set(0.37, 1.0, 0.03);
    const pad = box(0.16, 0.2, 0.03, '#111', { x: 0.6, y: 0.6, z: 0.03 });
    this.safeDoor.add(door, logo, pad);
    this.safeDoor.position.set(-0.37, 0, 0.36);
    this.safeObj.add(this.safeDoor);
    this.safeObj.position.set(sx, 0, sz);
    this.safeObj.rotation.y = Math.PI; // against the bedroom's south wall, door facing the room (north)
    this.g.scene.add(this.safeObj);
    this.g.garden.colliders.addBox(sx, sz, 0.8, 0.7);
    this.g.interactables.push({
      x: sx,
      z: sz - 0.9,
      radius: 1.3,
      label: () => L('Trezor – zadat kód', 'Safe – enter code'),
      enabled: () => !this.safeOpen,
      act: () => this.openKeypad(),
    });
    // nightstand drawer (bedroom) with the pistol
    const ns = HOUSE_SPOTS.nightstand;
    this.drawerObj = drawerModel(0.45, 0.16, 0.38, '#8a5a35');
    this.drawerObj.position.set(ns.x, 0.42, ns.z + 0.2);
    this.g.scene.add(this.drawerObj);
    this.g.interactables.push({
      x: ns.x,
      z: ns.z + 0.9,
      radius: 1.2,
      label: () => (this.drawerOpen ? L('Zasunout šuplík', 'Close the drawer') : L('Otevřít šuplík nočního stolku', 'Open the nightstand drawer')),
      enabled: () => true,
      act: () => {
        this.drawerOpen = !this.drawerOpen;
        this.drawerObj.position.z += this.drawerOpen ? DRAWER_PULL : -DRAWER_PULL;
        this.g.sfx('drawer');
      },
    });
  }

  private crateLid!: THREE.Object3D;
  /** military crate in the barn hiding the SA vz. 58 */
  private buildCrate(): void {
    const { x, z, w, d, h: ch } = CRATE;
    const olive = '#4f5a37';
    const c = group(
      box(w - 0.06, 0.05, d - 0.06, '#c9a46b', { y: 0.03 }), // light pine floor so the rifle stands out
      box(0.04, ch, d, olive, { x: -w / 2 + 0.02, y: ch / 2 }),
      box(0.04, ch, d, olive, { x: w / 2 - 0.02, y: ch / 2 }),
      box(w, ch, 0.04, olive, { y: ch / 2, z: -d / 2 + 0.02 }),
      box(w, ch, 0.04, olive, { y: ch / 2, z: d / 2 - 0.02 }),
      // rope handles + stencilled stripe
      box(0.02, 0.06, 0.22, '#c9a46b', { x: -w / 2 - 0.01, y: ch * 0.6 }),
      box(0.005, 0.07, 0.5, '#e8e0cf', { x: -w / 2 - 0.005, y: ch * 0.35 }),
    );
    c.position.set(x, 0, z);
    // lid hinged on the wall side (+X)
    this.crateLid = new THREE.Group();
    this.crateLid.position.set(w / 2, ch, 0);
    this.crateLid.add(box(w + 0.04, 0.05, d + 0.04, '#58653d', { x: -w / 2, y: 0.025 }), box(0.3, 0.052, 0.06, '#e8e0cf', { x: -w / 2, y: 0.03 }));
    c.add(this.crateLid);
    c.traverse((o) => (o.castShadow = true));
    this.g.scene.add(c);
    this.g.garden.colliders.addBox(x, z, w, d);
    this.g.interactables.push({
      x: x - w / 2 - 0.4,
      z,
      radius: 1.3,
      label: () => L('Otevřít bednu', 'Open the crate'),
      enabled: () => !this.crateOpen,
      act: () => this.openCrate(),
    });
  }

  private openCrate(silent = false): void {
    this.crateOpen = true;
    this.crateLid.rotation.z = -1.95;
    if (!silent) this.g.sfx('drawer');
  }

  private keyBuf = '';
  private openKeypad(): void {
    this.keyBuf = '';
    const render = (el: HTMLDivElement) => {
      el.classList.add('keypad');
      h('h2', '', L('Trezor', 'Safe'), el).style.justifyContent = 'center';
      h('div', 'disp', this.keyBuf.padEnd(4, '_'), el);
      const grid = h('div', 'grid', undefined, el);
      for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']) {
        const b = h('button', k === 'OK' ? 'primary' : '', k, grid);
        b.onclick = () => this.keypadPress(k);
      }
      h('div', 'note', L('Na dvířkách je vyryto: „Kód = to nejdůležitější z tvé práce.“', 'Engraved on the door: "Code = the most important number of your work."'), el);
    };
    this.g.hud.openCustom('', render);
    const onKey = (e: KeyboardEvent) => {
      if (this.g.hud.window !== 'custom') {
        window.removeEventListener('keydown', onKey);
        return;
      }
      if (/^[0-9]$/.test(e.key)) this.keypadPress(e.key);
      else if (e.key === 'Enter') this.keypadPress('OK');
      else if (e.key === 'Backspace') this.keypadPress('C');
    };
    window.addEventListener('keydown', onKey);
  }

  private keypadPress(k: string): void {
    if (k === 'C') this.keyBuf = '';
    else if (k === 'OK') {
      if (this.keyBuf === this.safeCode) {
        this.safeOpen = true;
        this.safeDoor.rotation.y = -1.9;
        this.g.sfx('safe_open');
        this.g.hud.closeWindow();
        events.emit('toast', { text: L('Trezor otevřen! Uvnitř je brokovnice.', 'Safe open! There is a shotgun inside.'), kind: 'good' });
        return;
      }
      this.g.sfx('keypad_wrong');
      this.keyBuf = '';
    } else if (this.keyBuf.length < 4) {
      this.keyBuf += k;
      this.g.sfx('keypad');
    }
    this.g.hud.refresh();
  }

  // ------------------------------------------------------------------ weapons
  give(id: WeaponId): void {
    if (!this.owned.includes(id)) this.owned.push(id);
    this.owned.sort((a, b) => WEAPON_ORDER.indexOf(a) - WEAPON_ORDER.indexOf(b));
    // the rounds in a found gun count against the carry limit: with a full pocket only the gun is taken (round 19 #2)
    let note = '';
    const ammo = WEAPONS[id].ammoItem;
    if (LOADED[id] !== undefined && ammo) {
      const inv = this.g.state.inventory;
      const room = Math.max(0, this.g.gear.ammoCap(ammo) - inv.count(ammo) - this.loadedAmmo(ammo));
      const n = Math.min(LOADED[id]!, room);
      this.mag[id] = (this.mag[id] ?? 0) + n;
      if (n < LOADED[id]!) note = ` · ${n > 0 ? L(`v ní ${n} nábojů, víc neuneseš`, `${n} rounds in it, you cannot carry more`) : L('náboje neuneseš (máš jich dost)', 'no room for its rounds (you carry enough)')}`;
    }
    this.g.sfx('pickup');
    events.emit('toast', { text: `${L('Zbraň', 'Weapon')}: ${weaponName(id)}${note}`, kind: 'good' });
    this.equip(id);
  }

  equip(id: WeaponId | null): void {
    this.current = id;
    if (this.held) this.held.parent?.remove(this.held);
    this.held = null;
    this.reloadT = 0;
    const p = this.g.player;
    if (id) {
      const m = weaponModel(id);
      const def = WEAPONS[id];
      holdWeapon(m, id);
      p.swingStyle = swingStyle(id);
      m.traverse((o) => (o.castShadow = true));
      p.rightHand.add(m);
      this.held = m;
      p.pose = def.kind === 'melee' ? 'melee' : 'gun';
    } else {
      p.pose = 'none';
    }
    this.refreshHud();
  }

  /** arrow kind picked for the bow (R cycles) and the kind on the string */
  arrowType = 'arrow';
  nocked = 'arrow';
  /** seconds the bow has been drawn (0 = not drawing) */
  private drawT = 0;
  /** the draw was eased off: wait until the attack button is released */
  private drawCancelled = false;
  private bowPower = 1;
  private drawBar!: HTMLDivElement;
  private drawFill!: HTMLDivElement;

  /** ammo item a gun takes (the bow: the picked arrow kind; out of it → any other kind she has) */
  private ammoItemOf(id: WeaponId): string | undefined {
    const def = WEAPONS[id];
    if (id === 'shotgun') {
      // out of the picked kind with an empty gun → switch to the other kind she has
      const inv = this.g.state.inventory;
      if (inv.count(this.shellType) <= 0 && this.mag.shotgun <= 0) {
        const other = SHELLS.find((a) => inv.count(a) > 0);
        if (other) this.shellType = other;
      }
      return this.shellType;
    }
    if (id !== 'bow') return def.ammoItem;
    const inv = this.g.state.inventory;
    if (inv.count(this.arrowType) <= 0) {
      const other = ARROWS.find((a) => inv.count(a) > 0);
      if (other) this.arrowType = other;
    }
    return this.arrowType;
  }

  private ammoOf(id: WeaponId): number {
    const a = this.ammoItemOf(id);
    return a ? this.g.state.inventory.count(a) : 0;
  }

  /** R with the bow: switch to the next arrow kind she carries (the nocked arrow goes back to the quiver) */
  private cycleArrows(): void {
    const inv = this.g.state.inventory;
    const have = ARROWS.filter((a) => inv.count(a) > 0 || (this.mag.bow > 0 && this.nocked === a));
    if (have.length < 2) {
      events.emit('toast', { text: L('Jiný druh šípů nemáš – lovecké a útočné vyrobíš v dílně.', 'No other kind of arrows – craft hunting and war arrows at the workbench.'), kind: 'info' });
      return;
    }
    const next = have[(have.indexOf(this.mag.bow > 0 ? this.nocked : this.arrowType) + 1) % have.length];
    if (this.mag.bow > 0) {
      // back into the quiver (or onto the ground when the quiver is full)
      this.g.gear.giveOrDrop(this.nocked, 1);
      this.mag.bow = 0;
    }
    this.arrowType = next;
    this.drawT = 0;
    this.reloadT = 0; // a reload in progress would still put the old kind on the string
    events.emit('toast', { text: `🏹 ${t(ITEMS[next].name)} (${inv.count(next)})`, kind: 'info' });
    this.reload();
  }

  /** shell kind picked for the shotgun (R cycles when she has both) */
  shellType: 'shells' | 'magnum' = 'shells';

  /** kind of the shells in the shotgun's tube right now (Magnum ones fire first) */
  loadedShell(): 'shells' | 'magnum' {
    return this.magnumIn > 0 ? 'magnum' : this.mag.shotgun > 0 ? 'shells' : this.shellType;
  }

  /** rounds of an ammo item loaded in the owned guns (they count against the carry limit; arrows do not) */
  loadedAmmo(item: string): number {
    if (item === 'ammo9') return this.owned.includes('pistol') ? this.mag.pistol ?? 0 : 0;
    if (item === 'ammo762') return this.owned.includes('vz58') ? this.mag.vz58 ?? 0 : 0;
    if (item === 'shells') return this.owned.includes('shotgun') ? Math.max(0, (this.mag.shotgun ?? 0) - this.magnumIn) : 0;
    return 0;
  }

  /** R with the shotgun and both kinds at hand: unload the tube and load the other kind */
  private cycleShells(): boolean {
    const inv = this.g.state.inventory;
    const have = SHELLS.filter((a) => inv.count(a) > 0 || (a === 'magnum' ? this.magnumIn > 0 : this.mag.shotgun - this.magnumIn > 0));
    if (have.length < 2) return false;
    const next = this.shellType === 'magnum' ? 'shells' : 'magnum';
    if (this.mag.shotgun > 0) {
      // empty the tube first: loaded shells count against the carry limit
      const mg = this.magnumIn;
      const sh = this.mag.shotgun - this.magnumIn;
      this.mag.shotgun = 0;
      this.magnumIn = 0;
      if (mg) this.g.gear.giveOrDrop('magnum', mg);
      if (sh) this.g.gear.giveOrDrop('shells', sh);
    }
    this.shellType = next;
    this.reloadT = 0;
    events.emit('toast', { text: `${next === 'magnum' ? '💥' : '🔴'} ${t(ITEMS[next].name)} (${inv.count(next)})${next === 'magnum' ? L(' – 1,7× zranění', ' – 1.7× damage') : ''}`, kind: 'info' });
    this.reload();
    this.refreshHud();
    return true;
  }

  private reload(): void {
    const id = this.current;
    if (!id) return;
    const def = WEAPONS[id];
    if (def.kind !== 'gun' || this.reloadT > 0) return;
    const need = def.magazine! - this.mag[id];
    if (need <= 0 || this.ammoOf(id) <= 0) return;
    this.reloadT = id === 'shotgun' ? def.reload! * Math.min(need, this.ammoOf(id)) + 0.3 : def.reload!;
    if (id === 'bow') this.nocked = this.ammoItemOf(id)!;
    this.g.sfx(id === 'bow' ? 'bow_draw' : 'reload');
  }

  // ------------------------------------------------------------------ attacks
  private chest(): THREE.Vector3 {
    return this.g.player.pos.clone().setY(1.15);
  }
  private forward(): THREE.Vector3 {
    const y = this.g.player.yaw;
    return new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
  }

  private attack(): void {
    const id = this.current;
    if (!id) {
      // unarmed shove
      return;
    }
    const def = WEAPONS[id];
    if (def.kind === 'gun') {
      if (this.reloadT > 0) return;
      if (this.mag[id] <= 0) {
        this.g.sfx('empty_click');
        this.cd = 0.3;
        this.reload();
        return;
      }
      this.mag[id]--;
      this.cd = def.cooldown;
      this.fireGun(id);
      if (this.mag[id] <= 0) setTimeout(() => this.reload(), 250);
    } else {
      this.cd = def.cooldown;
      this.swingT = 0;
      this.swingDur = Math.min(0.42, def.cooldown * 0.85);
      this.struck = false;
      this.g.sfx('swing', { pitch: 1.4 - def.range * 0.15 });
      for (const e of this.alive) e.maybeDodge(this.g.player.pos);
    }
    this.refreshHud();
  }

  /** All living enemies (the mutant and what it splits into). */
  get alive(): Boss[] {
    return this.enemies.filter((e) => e.alive);
  }

  enemyMeshes(): THREE.Object3D[] {
    return this.alive.flatMap((e) => e.vis.hitMeshes);
  }

  private enemyOf(o: THREE.Object3D): Boss | null {
    for (const e of this.alive) if (e.vis.hitMeshes.includes(o as THREE.Mesh)) return e;
    return null;
  }

  private fireGun(id: WeaponId): void {
    const def = WEAPONS[id];
    const p = this.g.player;
    const bow = id === 'bow';
    p.recoil = id === 'shotgun' ? 1 : id === 'vz58' ? 0.35 : bow ? 0.25 : 0.5;
    // bow: draw strength (a quick tap 0.45×, a full draw 1.2×) and the arrow kind
    const arrow = bow ? this.nocked : '';
    // Magnum shells (a hidden find) hit 1.7× harder; they are loaded first and fired first
    const magnum = id === 'shotgun' && this.magnumIn > 0;
    if (magnum) this.magnumIn--;
    const drawMul = bow ? 0.45 + 0.75 * this.bowPower : magnum ? 1.7 : 1;
    const vsEnemy = bow ? (ARROW_VS[arrow]?.enemy ?? 1) : 1;
    const vsGame = bow ? (ARROW_VS[arrow]?.game ?? 1) : 1;
    this.g.sfx(id === 'vz58' ? 'rifle' : id === 'bow' ? 'bow' : id);
    if (!bow) this.g.shake(id === 'shotgun' ? 0.35 : id === 'vz58' ? 0.08 : 0.12);
    if (id === 'shotgun') setTimeout(() => this.g.sfx('shell_drop'), 350);
    const fwd = this.forward();
    const muzzle = this.chest().addScaledVector(fwd, id === 'shotgun' ? 0.9 : 0.6).setY(1.32);
    // aim at what is under the crosshair; controller gets a light aim assist
    const target = this.g.aimTarget();
    let aimDir = target.clone().sub(muzzle).normalize();
    if (this.g.padActive()) {
      let best: Boss | null = null;
      let ba = 0.22;
      for (const e of this.alive) {
        const c = e.pos.clone().setY(Math.max(0.4, e.radius * 0.8));
        const a = c.clone().sub(muzzle).normalize().angleTo(aimDir);
        if (a < ba) {
          ba = a;
          best = e;
        }
      }
      if (best) aimDir = best.pos.clone().setY(Math.max(0.4, best.radius * 0.8)).sub(muzzle).normalize();
    }
    // muzzle flash (not for the bow)
    const flash = new THREE.PointLight('#ffcf7a', 6, 6);
    flash.position.copy(muzzle);
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(id === 'shotgun' ? 0.22 : 0.12), new THREE.MeshBasicMaterial({ color: '#fff1a8' }));
    spark.position.copy(muzzle);
    const fg = group(spark);
    fg.add(flash);
    if (!bow) {
      this.g.scene.add(fg);
      this.effects.push({ obj: fg, t: 0, life: 0.06, kind: 'flash' });
    }
    for (const e of this.alive) e.vis.root.updateMatrixWorld(true);
    const hitMeshes = [...this.enemyMeshes(), ...this.g.wildlife.meshes()];
    let anyHit = false;
    if (!bow) this.g.wildlife.noise(this.g.player.pos, 32);
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(aimDir, up).normalize();
    // aim mode (right click / LT) tightens the spread, shooting from the hip scatters more
    const spread = def.spread! * this.g.aim.spreadMul(id);
    for (let i = 0; i < def.pellets!; i++) {
      const dir = aimDir
        .clone()
        .applyAxisAngle(up, (Math.random() - 0.5) * 2 * spread)
        .applyAxisAngle(side, (Math.random() - 0.5) * spread * 0.8)
        .normalize();
      this.ray.set(muzzle, dir);
      this.ray.far = def.range;
      let end = muzzle.clone().addScaledVector(dir, def.range);
      const hits = this.ray.intersectObjects([...hitMeshes, ...this.g.rig.occluders], true);
      const hit = hits.find((h) => h.object.visible);
      let stuckIn: THREE.Object3D | null = null;
      if (hit) {
        end = hit.point.clone();
        const enemy = this.enemyOf(hit.object);
        if (enemy) {
          const falloff = id === 'shotgun' ? Math.max(0.35, 1 - hit.distance / def.range) : 1;
          const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
          this.damageEnemy(enemy, def.damage * falloff * drawMul * vsEnemy, hit.object, hit.point, n, dir, id, i < 3 || id !== 'shotgun');
          stuckIn = hit.object;
          anyHit = true;
          if (id === 'shotgun' && hit.distance < 3 && i === 0) this.screenSplat(6);
        } else if (this.g.wildlife.ownerOf(hit.object)) {
          const falloff = id === 'shotgun' ? Math.max(0.35, 1 - hit.distance / def.range) : 1;
          this.g.wildlife.hit(this.g.wildlife.ownerOf(hit.object)!, def.damage * falloff * drawMul * vsGame, hit.point, dir, id, arrow);
          stuckIn = hit.object;
          anyHit = true;
        } else this.gore.spray(hit.point, dir.clone().negate(), 0, 0); // wall hit: no blood
      }
      if (bow) {
        this.shootArrow(muzzle, end, stuckIn);
        continue;
      }
      const geo = new THREE.BufferGeometry().setFromPoints([muzzle, end]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.8 }));
      this.g.scene.add(line);
      this.effects.push({ obj: line, t: 0, life: 0.07, kind: 'tracer' });
    }
    if (anyHit) this.g.sfx('splat', { volume: 0.7 });
  }

  /** A visible arrow flies from the bow to where the (instant) shot landed, then stays stuck there for a while. */
  private shootArrow(from: THREE.Vector3, to: THREE.Vector3, stuckIn: THREE.Object3D | null): void {
    const a = group(
      cyl(0.008, 0.008, 0.7, '#c9a46b', 4, { z: -0.35, rx: Math.PI / 2 }),
      box(0.003, 0.04, 0.08, '#d23b2a', { z: -0.65 }),
      box(0.04, 0.003, 0.08, '#d23b2a', { z: -0.65 }),
    );
    a.position.copy(from);
    a.lookAt(to);
    this.g.scene.add(a);
    const dist = from.distanceTo(to);
    a.userData = { from: from.clone(), to: to.clone(), fly: Math.max(0.04, dist / 48), stuckIn };
    this.effects.push({ obj: a, t: 0, life: Math.max(0.04, dist / 48) + 6, kind: 'arrow' });
  }

  /** Melee hit check at the strike moment . The scythe hits everything in the arc. */
  private meleeStrike(id: WeaponId): void {
    const def = WEAPONS[id];
    const p = this.g.player.pos;
    const sweep = id === 'scythe';
    const inArc = this.alive
      .map((b) => {
        const to = b.pos.clone().sub(p).setY(0);
        const dist = to.length() - b.radius * 0.85;
        const ang = Math.atan2(to.x, to.z) - this.g.player.yaw;
        return { b, to, dist, ang: Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) };
      })
      .filter((x) => x.dist <= def.range && x.ang <= def.arc + 0.25)
      .sort((a, c) => a.dist - c.dist);
    if (!inArc.length && this.g.wildlife.melee(def.range, def.arc, def.damage * this.meleeMul, id)) {
      this.g.sfx(def.wound === 'bruise' || def.wound.startsWith('dent') ? 'hit_blunt' : 'hit_cut');
      return;
    }
    for (const { b, to } of sweep ? inArc : inArc.slice(0, 1)) {
      b.vis.root.updateMatrixWorld(true);
      const from = this.chest();
      const target = b.pos.clone().setY(Math.max(0.35, b.radius * 0.9));
      const dir = target.clone().sub(from).normalize();
      this.ray.set(from, dir);
      this.ray.far = 20;
      const hits = this.ray.intersectObjects(b.vis.hitMeshes, false);
      let obj: THREE.Object3D = b.vis.parts.body;
      let point = b.pos.clone().addScaledVector(to.normalize(), -b.radius * 0.8).setY(target.y);
      let n = dir.clone().negate();
      if (hits.length) {
        obj = hits[0].object;
        point = hits[0].point;
        if (hits[0].face) n = hits[0].face.normal.clone().transformDirection(obj.matrixWorld);
      }
      const along = id === 'scythe' || id === 'rake' ? new THREE.Vector3(-dir.z, 0, dir.x) : new THREE.Vector3(0, 1, 0);
      this.damageEnemy(b, def.damage * this.meleeMul, obj, point, n, along, id, true);
    }
  }

  private damageEnemy(b: Boss, base: number, obj: THREE.Object3D, point: THREE.Vector3, n: THREE.Vector3, along: THREE.Vector3, id: WeaponId, decal: boolean): void {
    const def = WEAPONS[id];
    const crit = Math.random() < this.crit;
    const dmg = b.takeHit(base * (crit ? 2 : 1), this.g.player.pos, def.knockback);
    if (dmg <= 0) return;
    if (id === 'shovel') {
      b.squash();
      this.g.sfx('squash');
      this.g.achievements.unlock('squash');
    }
    const s = b.radius / 0.9;
    if (decal && b.alive) {
      this.gore.wound(obj, point, n, def.wound, along, s * (id === 'shotgun' ? 0.8 : 1));
      if (def.wound === 'dent' || def.wound === 'dentSmall')
        this.gore.dent(b.vis.hitMeshes, point, n.clone().negate(), (def.wound === 'dent' ? 0.45 : 0.22) * s, (def.wound === 'dent' ? 0.14 : 0.06) * s);
    }
    const blood = { bruise: 4, dentSmall: 6, dent: 10, scratch4: 14, holes3: 16, cut: 18, snip: 18, gash: 36, longCut: 30, holeSmall: 14, holeMid: 12, holeBig: 22, saw: 10 }[def.wound];
    this.gore.spray(point, n.clone().add(new THREE.Vector3(0, 0.6, 0)), blood * (crit ? 2 : 1), 4.5, Math.max(1, s * 0.6));
    if (def.kind === 'melee') {
      this.g.sfx(def.wound === 'bruise' || def.wound.startsWith('dent') ? 'hit_blunt' : def.wound === 'holes3' ? 'hit_stab' : 'hit_cut');
      this.g.shake(0.12 + def.damage * 0.004);
      if (Math.random() < 0.5) this.g.sfx('splat', { volume: 0.6 });
    }
    if (def.knockback > 1) this.g.sfx('bone_crack', { volume: 0.5 });
    if (crit) events.emit('toast', { text: L('Kritický zásah! 🐾', 'Critical hit! 🐾'), kind: 'good' });
    if (def.sever && b.alive && Math.random() < def.sever) {
      const ear = !b.vis.parts.earL.userData.severed ? b.vis.parts.earL : !b.vis.parts.earR.userData.severed ? b.vis.parts.earR : null;
      if (ear) {
        this.gore.sever(ear, this.forward().multiplyScalar(3));
        this.g.sfx('mutant_roar', { pitch: 1.4, volume: 0.8 });
        events.emit('toast', { text: L('Useknuté ucho!', 'Ear chopped off!'), kind: 'good' });
      }
    }
  }

  // ------------------------------------------------------------------ damage to player
  hurt(amount: number, from: THREE.Vector3, knock: number): void {
    if (!this.active || this.iframes > 0 || this.dashT > 0 || this.g.player.dead) return;
    const dmg = Math.round(amount * this.armor);
    // clothes and armour soak up the rest – and wear out doing it (round 19 #5)
    this.g.gear.wearDown(amount);
    const before = this.hp;
    this.hp = Math.max(0, this.hp - dmg);
    if (dmg > 0) this.tookHit = true;
    this.dmgTaken += before - this.hp;
    this.iframes = 0.6;
    const dir = this.g.player.pos.clone().sub(from).setY(0).normalize();
    this.g.player.forcedVel = dir.multiplyScalar(6 * knock);
    setTimeout(() => (this.g.player.forcedVel = null), 160);
    this.g.sfx('player_hurt');
    this.g.shake(0.3 + knock * 0.15);
    this.gore.spray(this.chest(), dir, 12, 3, 0.8);
    this.ui.vign.style.boxShadow = 'inset 0 0 160px 60px rgba(200,0,0,0.55)';
    setTimeout(() => (this.ui.vign.style.boxShadow = 'inset 0 0 160px 40px rgba(200,0,0,0)'), 250);
    if (dmg >= 15) this.screenSplat(3);
    if (this.hp <= 0) {
      this.g.player.dead = true;
      this.g.sfx('player_death');
      this.onPlayerDeath?.();
    }
    this.refreshHud();
  }

  /** Use a healing item: `id` given = that one; otherwise the smallest that fills the gap (else the biggest). */
  heal(id?: string): void {
    const inv = this.g.state.inventory;
    if (this.hp >= this.maxHp && !(id && FOOD[id] && this.g.vitals.food < 96)) {
      events.emit('toast', { text: L('Jsi v plné síle – schovej si to na horší časy.', 'You are at full health – save it for harder times.'), kind: 'info' });
      return;
    }
    let use = id;
    if (!use) {
      const have = Object.entries(HEALS)
        .filter(([k]) => inv.count(k) > 0)
        .sort((a, b) => a[1] - b[1]);
      if (!have.length) {
        events.emit('toast', { text: L('Nemáš nic na léčení (guláš, koláč, mast, obvaz…).', 'Nothing to heal with (goulash, pie, salve, bandage…).'), kind: 'bad' });
        return;
      }
      const missing = this.maxHp - this.hp;
      use = (have.find(([, v]) => v >= missing) ?? have[have.length - 1])[0];
    }
    if (!HEALS[use] || !inv.remove(use, 1)) return;
    this.hp = Math.min(this.maxHp, this.hp + HEALS[use]);
    if (FOOD[use]) this.g.vitals.food = Math.min(100, this.g.vitals.food + FOOD[use]);
    this.g.sfx('heal');
    this.refreshHud();
  }

  private screenSplat(n: number): void {
    for (let i = 0; i < n; i++) {
      const s = h('div', 'splat', undefined, this.ui.splats);
      const size = 60 + Math.random() * 160;
      s.style.cssText = `width:${size}px;height:${size}px;left:${Math.random() * 90}%;top:${Math.random() * 80}%;opacity:1`;
      setTimeout(() => (s.style.opacity = '0'), 1200);
      setTimeout(() => s.remove(), 4000);
    }
  }

  // ------------------------------------------------------------------ visuals helpers for the boss
  shockwave(x: number, z: number, r: number): void {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: '#ffdca8', transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.08, z);
    ring.userData.r = r;
    this.g.scene.add(ring);
    this.effects.push({ obj: ring, t: 0, life: 0.45, kind: 'ring' });
  }

  telegraph(from: THREE.Vector3, to: THREE.Vector3, t: number): void {
    const len = from.distanceTo(to);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, len), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.35, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(to.x - from.x, to.z - from.z) + Math.PI;
    m.position.set((from.x + to.x) / 2, 0.06, (from.z + to.z) / 2);
    this.g.scene.add(m);
    this.effects.push({ obj: m, t: 0, life: t, kind: 'tele' });
  }

  /** generic short-lived effect: added to the scene, `tick(k 0..1)` every frame, removed after `life` s */
  fx(obj: THREE.Object3D, life: number, tick?: (k: number, dt: number) => void): void {
    this.g.scene.add(obj);
    this.effects.push({ obj, t: 0, life, kind: 'fx', tick });
  }

  /** red pulsing warning disc on the ground */
  marker(x: number, z: number, r: number, t: number): void {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.3, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.07, z);
    this.fx(m, t, (k) => ((m.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.25 * Math.abs(Math.sin(k * 20))));
  }

  beam(from: THREE.Vector3, to: THREE.Vector3): void {
    const len = from.distanceTo(to);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, len, 8), new THREE.MeshBasicMaterial({ color: '#ff3030', transparent: true, opacity: 0.9 }));
    b.position.copy(from).add(to).multiplyScalar(0.5);
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    const glow = new THREE.PointLight('#ff2020', 8, 8);
    glow.position.copy(from);
    const g = group(b, glow);
    g.children[1].position.set(0, 0, 0);
    this.fx(g, 0.3, (k) => {
      (b.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
      b.scale.set(1 + k * 2, 1, 1 + k * 2);
    });
  }

  lob(from: THREE.Vector3, to: THREE.Vector3, t: number, dmg: number, r: number): void {
    this.marker(to.x, to.z, r, t);
    const clod = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: '#5a4026', roughness: 1, flatShading: true }));
    clod.castShadow = true;
    let done = false;
    this.fx(clod, t, (k) => {
      clod.position.lerpVectors(from, to, k);
      clod.position.y += Math.sin(k * Math.PI) * 4;
      clod.rotation.x += 0.2;
      if (k >= 1 && !done) {
        done = true;
        this.g.sfx('hit_blunt', { pitch: 0.6 });
        this.gore.spray(to.clone().setY(0.1), new THREE.Vector3(0, 1, 0), 0, 0);
        this.shockwave(to.x, to.z, r);
        if (Math.hypot(this.g.player.pos.x - to.x, this.g.player.pos.z - to.z) < r) this.hurt(dmg, to, 1);
      }
    });
  }

  breath(from: THREE.Vector3, dir: THREE.Vector3): void {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshBasicMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.6, depthWrite: false }));
    p.position.copy(from);
    const v = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.7).multiplyScalar(7 + Math.random() * 3);
    v.y = (Math.random() - 0.3) * 1.5;
    this.fx(p, 0.8, (k, dt) => {
      p.position.addScaledVector(v, dt);
      p.scale.setScalar(1 + k * 4);
      (p.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    });
  }

  /** frozen: slower for a while, colder */
  chill(sec: number): void {
    this.slowT = Math.max(this.slowT, sec);
    this.g.vitals.warm = Math.max(0, this.g.vitals.warm - 0.6);
  }

  /** hide the weapon in her hand while she uses a tool (fishing rod, splitting axe…) */
  hideHeld(hide: boolean): void {
    if (this.held) this.held.visible = !hide;
  }

  /** the world model of a weapon still lying where it was placed (null once picked up) */
  worldWeapon(id: WeaponId): THREE.Object3D | null {
    const i = WEAPON_SPOTS.findIndex((s) => s.id === id);
    const p = this.pickups[i];
    return p && !p.taken ? p.obj : null;
  }

  // ------------------------------------------------------------------ HUD
  refreshHud(): void {
    const u = this.ui;
    const nock = this.current === 'bow' ? this.held?.getObjectByName('nock') : null;
    if (nock) nock.visible = this.mag.bow > 0;
    const showCombat = this.active || this.owned.length > 0;
    // shown in the fight and whenever she is hurt; green → orange → red with the remaining HP
    const bar = u.hp.closest('.cbar') as HTMLElement;
    bar.style.display = this.active || this.hp < this.maxHp ? 'block' : 'none';
    const k = this.hp / this.maxHp;
    u.hp.style.width = `${k * 100}%`;
    u.hp.style.backgroundColor = k > 0.6 ? '#3fbf4a' : k > 0.3 ? '#f0a020' : '#e0302a';
    bar.classList.toggle('low', k <= 0.3 && this.hp > 0);
    u.hpTxt.textContent = `${Math.ceil(this.hp)} / ${this.maxHp} HP`;
    const perks: string[] = [];
    if (this.armor < 1) perks.push(`🛡 −${Math.round((1 - this.armor) * 100)} % ${L('zranění', 'damage')}`);
    if (this.crit > 0.05) perks.push(`🍀 ${Math.round(this.crit * 100)} % ${L('krit.', 'crit')}`);
    const heals = Object.keys(HEALS).reduce((n, k) => n + this.g.state.inventory.count(k), 0);
    if (heals) perks.push(`♥ ${L('léčení', 'heals')} ×${heals} [H]`);
    u.perks.textContent = perks.join(' · ');
    u.wbar.style.display = showCombat && this.owned.length ? 'flex' : 'none';
    u.wbar.innerHTML = '';
    this.owned.forEach((id, i) => {
      const s = h('div', `wslot ${id === this.current ? 'on' : ''}`, undefined, u.wbar);
      if (i < 10) h('span', 'k', String((i + 1) % 10), s);
      h('span', '', weaponName(id), s);
      const def = WEAPONS[id];
      if (def.kind === 'gun') {
        const tag = id === 'bow' ? ` ${ARROW_TAG[this.mag.bow > 0 ? this.nocked : this.arrowType] ?? ''}` : id === 'shotgun' ? ` ${SHELL_TAG[this.loadedShell()]}` : '';
        const a = h('span', `a${id === 'shotgun' && this.loadedShell() === 'magnum' ? ' magnum' : ''}`, `${this.mag[id]}/${this.ammoOf(id)}${tag}`, s);
        if (id === 'shotgun') a.title = `${t(ITEMS[this.loadedShell()].name)}${this.loadedShell() === 'magnum' ? L(' – 1,7× zranění', ' – 1.7× damage') : ''} · R`;
      }
    });
  }

  /** remaining HP including enemies that have not spawned yet */
  broodHp(): number {
    return this.alive.reduce((a, e) => a + e.hp, 0) + this.pendingHp;
  }
  pendingHp = 0;

  showBoss(show: boolean, name = '', trait = ''): void {
    this.ui.boss.style.display = show ? 'block' : 'none';
    this.ui.bossNm.textContent = name;
    this.ui.bossTr.textContent = trait;
    this.bossTrait = trait;
  }
  private bossTrait = '';

  setVisible(v: boolean): void {
    this.ui.root.style.display = v ? 'block' : 'none';
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, blocked: boolean): void {
    const inp = this.g.input;
    this.cd -= dt;
    this.iframes -= dt;
    this.slowT = Math.max(0, this.slowT - dt);
    this.dashCd -= dt;
    const p = this.g.player;
    // weapon switching (nothing while looking through the binoculars)
    if (!blocked && !p.dead && !this.g.aim.binos) {
      for (let i = 0; i < 10; i++)
        if (inp.wasPressed(`Digit${(i + 1) % 10}`) && this.owned[i]) {
          this.equip(this.owned[i]);
          this.g.sfx('ui_click');
        }
      if (inp.wheel && this.owned.length) {
        const i = this.current ? this.owned.indexOf(this.current) : -1;
        const n = (i + (inp.wheel > 0 ? 1 : -1) + this.owned.length) % this.owned.length;
        this.equip(this.owned[n]);
      }
      if (inp.wasPressed('KeyR')) {
        if (this.current === 'bow') this.cycleArrows();
        else if (!(this.current === 'shotgun' && this.cycleShells())) this.reload();
      }
      if (inp.wasPressed('KeyH')) this.heal();
      // dash
      if (this.active && inp.wasPressed('Space') && this.dashCd <= 0) {
        let dir = p.vel.clone().setY(0);
        if (dir.lengthSq() < 0.5) dir = this.forward();
        p.forcedVel = dir.normalize().multiplyScalar(15);
        this.dashT = 0.2;
        this.dashCd = 0.75;
        this.g.sfx('swing', { pitch: 0.7, volume: 0.6 });
      }
      // attack
      const id = this.current;
      const auto = id === 'pistol' || id === 'vz58';
      // ease off the drawn bow without shooting (the prey ran out of range): Q, Space / pad B (right click = aim mode)
      if (id === 'bow' && this.drawT > 0 && (inp.wasPressed('KeyQ') || inp.wasPressed('Space'))) {
        this.drawT = 0;
        this.drawCancelled = true;
        p.recoil = 0;
        this.g.sfx('ui_close', { volume: 0.5 });
        events.emit('toast', { text: L('Tětiva povolena – šíp zůstává nasazený.', 'Bow eased off – the arrow stays nocked.'), kind: 'info' });
      }
      if (this.drawCancelled && !inp.mouseDown) this.drawCancelled = false;
      if (id === 'bow' && this.mag.bow > 0 && this.drawCancelled) {
        // keep the button released before a new draw
      } else if (id === 'bow' && this.mag.bow > 0) {
        // hold to draw the bow, release to shoot: the longer the draw, the harder the hit
        if (inp.mouseDown && this.cd <= 0 && this.reloadT <= 0) {
          if (this.drawT === 0) this.g.sfx('bow_draw', { volume: 0.7 });
          this.drawT = Math.min(DRAW_FULL, this.drawT + dt);
        } else if (this.drawT > 0 && !inp.mouseDown) {
          this.bowPower = Math.min(1, this.drawT / DRAW_FULL);
          this.drawT = 0;
          this.attack();
        } else if (inp.mouseClicked && this.cd <= 0 && this.reloadT <= 0) {
          // a tap shorter than one frame: a weak shot
          this.bowPower = 0;
          this.attack();
        }
      } else if ((inp.mouseClicked || (auto && inp.mouseDown)) && this.cd <= 0 && this.reloadT <= 0) this.attack();
    } else this.drawT = 0;
    // draw meter + the arm pulled back a bit
    const drawing = this.drawT > 0 && this.current === 'bow';
    p.drawingBow = drawing;
    this.drawBar.style.display = drawing ? 'block' : 'none';
    if (drawing) {
      const k = this.drawT / DRAW_FULL;
      this.drawFill.style.width = `${Math.round(k * 100)}%`;
      this.drawFill.style.background = k >= 1 ? '#3fbf4a' : '#ffcf4a';
      p.recoil = -0.15 * k;
    }
    if (this.dashT > 0) {
      this.dashT -= dt;
      if (this.dashT <= 0) p.forcedVel = null;
    }
    // swing progression
    if (this.swingT >= 0) {
      this.swingT += dt / this.swingDur;
      p.swing = Math.min(1, this.swingT);
      if (!this.struck && this.swingT >= 0.45 && this.current) {
        this.struck = true;
        this.meleeStrike(this.current);
      }
      if (this.swingT >= 1) {
        this.swingT = -1;
        p.swing = -1;
      }
    }
    // reload
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0 && this.current) {
        const def = WEAPONS[this.current];
        const need = def.magazine! - this.mag[this.current];
        const n = Math.min(need, this.ammoOf(this.current));
        if (this.current === 'shotgun') {
          // (remove() refreshes the HUD, which may switch the picked kind once the pocket is empty – keep it)
          const kind = this.shellType;
          if (kind === 'magnum') this.magnumIn += n;
          this.mag.shotgun += n;
          this.g.state.inventory.remove(kind, n);
          this.mag.shotgun -= n;
        } else this.g.state.inventory.remove(this.current === 'bow' ? this.nocked : def.ammoItem!, n);
        this.mag[this.current] += n;
        this.refreshHud();
      }
    }
    // boss bar
    if (this.enemies.length) {
      const left = Math.max(0, Math.ceil(this.broodHp()));
      this.ui.bossFill.style.width = `${Math.max(0, (this.broodHp() / this.broodMax) * 100)}%`;
      const num = `${left} / ${Math.round(this.broodMax)} HP`;
      if (this.bossNum.textContent !== num) this.bossNum.textContent = num;
      const n = this.alive.length;
      const txt = `${this.bossTrait}${n > 1 ? ` · ${L('mutantů', 'mutants')}: ${n}` : ''}`;
      if (this.ui.bossTr.textContent !== txt) this.ui.bossTr.textContent = txt;
    }
    // effects
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      const k = e.t / e.life;
      if (e.kind === 'ring') {
        const r = (e.obj.userData.r as number) * Math.min(1, k * 1.2);
        e.obj.scale.setScalar(r);
        ((e.obj as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
      } else if (e.kind === 'arrow') {
        const u = e.obj.userData as { from: THREE.Vector3; to: THREE.Vector3; fly: number; stuckIn: THREE.Object3D | null; done?: boolean };
        if (!u.done) {
          e.obj.position.lerpVectors(u.from, u.to, Math.min(1, e.t / u.fly));
          if (e.t >= u.fly) {
            u.done = true;
            // sink the tip in and stick to the mutant (moves with it)
            e.obj.position.copy(u.to).addScaledVector(u.to.clone().sub(u.from).normalize(), 0.12);
            if (u.stuckIn && u.stuckIn.parent) u.stuckIn.attach(e.obj);
          }
        }
      } else if (e.kind === 'fx') {
        e.tick?.(Math.min(1, k), dt);
      } else if (e.kind === 'tele') {
        ((e.obj as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.3 * Math.abs(Math.sin(e.t * 18));
      }
      if (k >= 1) {
        e.obj.removeFromParent();
        this.effects.splice(i, 1);
      }
    }
    for (const pk of this.pickups) if (!pk.taken) pk.obj.visible = pk.visible() && !pk.obj.userData.inUse;
    this.gore.update(dt);
  }

  /** Arena: the chosen weapons, fully loaded; nothing lying around the garden. */
  armArena(weapons: WeaponId[]): void {
    for (const p of this.pickups) {
      p.taken = true;
      p.obj.visible = false;
    }
    this.owned = [...weapons].sort((a, b) => WEAPON_ORDER.indexOf(a) - WEAPON_ORDER.indexOf(b));
    for (const id of this.owned) if (WEAPONS[id].magazine) this.mag[id] = WEAPONS[id].magazine!;
    this.reloadT = 0;
    this.cd = 0;
    this.swingT = -1;
    this.g.player.swing = -1;
    this.slowT = 0;
    this.dmgTaken = 0;
    this.tookHit = false;
    this.equip(this.owned[0] ?? null);
    this.resetForRetry();
    this.iframes = 0;
  }

  resetForRetry(): void {
    this.hp = this.maxHp;
    this.g.player.dead = false;
    this.iframes = 2;
    this.refreshHud();
  }
}
