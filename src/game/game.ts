// Top-level game orchestration: scene, loop, phases and UI wiring.
import * as THREE from 'three';
import { CameraRig } from '../core/camera';
import { events } from '../core/events';
import { L } from '../core/L';
import { getLang, t } from '../core/i18n';
import { Input } from '../core/input';
import { newGameState, type GameState } from '../core/state';
import { HUTCH_RECIPE, ITEMS } from '../data/items';
import { PICKUPS } from '../data/pickups';
import { Pickup } from '../entities/pickup';
import { Player } from '../entities/player';
import { Dialog, type Line } from '../ui/dialog';
import { Hud } from '../ui/hud';
import type { MapMarker } from '../ui/map';
import { Garden } from '../world/garden';
import { blob, rng } from '../world/lowpoly';
import { audio, type MusicTrack, type SfxName } from '../core/audio';
import { Combat } from './combat';
import { Finale } from './finale';
import { Research } from './research';
import { setCycles } from './raising';
import { Max } from './max';
import { Gear } from './gear';
import { Roof } from './roof';
import { Nature } from './nature';
import { pad, BTN } from '../core/gamepad';
import { PadNav } from '../ui/padnav';
import { showResults } from './results';
import { Tutorial } from './tutorial';
import { Environment } from './environment';
import { Vitals } from './vitals';
import { Achievements } from './achievements';
import { RabbitInfo } from './rabbitInfo';
import { Traps } from './traps';
import { Wildlife } from './wildlife';
import { saveKey, type GameMode } from './modes';
import { Arena } from './arena';
import { Farm } from './farm';
import { Survival } from './survival';
import { growBlock } from './pathing';
import { Aiming } from './aim';
import { qtyCancel, qtyOpen } from '../ui/qtyDialog';

export interface Interactable {
  x: number;
  z: number;
  radius: number;
  label: () => string;
  enabled: () => boolean;
  act: () => void;
  /** height of the spot (e.g. 3 = on the roof); only reachable when the player stands at about that height */
  y?: number;
  /** < 1 = wins over other spots in reach (a kill by the pond beats the fishing spot) */
  prio?: number;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  readonly input: Input;
  readonly garden: Garden;
  readonly player = new Player();
  readonly hud: Hud;
  readonly dialog: Dialog;
  state: GameState;
  sun!: THREE.DirectionalLight;
  private pickups: Pickup[] = [];
  interactables: Interactable[] = [];
  research!: Research;
  combat!: Combat;
  finale!: Finale;
  max!: Max;
  gear!: Gear;
  nature!: Nature;
  roof!: Roof;
  env!: Environment;
  vitals!: Vitals;
  achievements!: Achievements;
  traps!: Traps;
  wildlife!: Wildlife;
  /** aim mode (right click / LT) and the binoculars (B / d-pad ←) */
  aim!: Aiming;
  skyU!: { top: { value: THREE.Color }; horizon: { value: THREE.Color } };
  private stepAcc = 0;
  /** When set, the camera looks here instead of at the player (cutscenes). */
  camFocus: THREE.Vector3 | null = null;
  padNav: PadNav;
  private fadeEl: HTMLDivElement;
  hemi!: THREE.HemisphereLight;
  private timer = new THREE.Timer();
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  clouds: THREE.Object3D[] = [];
  private tutorial: Tutorial | null = null;
  private stats = { moved: 0, mapOpened: false, picked: false, invOpened: false, crouched: false };
  private lastPos = new THREE.Vector3();
  paused = false;
  /** tester build: a single feeding period (story) / every mutant unlocked (arena) */
  tester = false;
  /** mutant arena controller (arena mode only) */
  arena: Arena | null = null;
  /** free-play farm controller (free mode only) */
  farm: Farm | null = null;
  /** survival controller (survival mode only) */
  survival: Survival | null = null;

  setTester(on: boolean): void {
    this.tester = on;
    setCycles(on ? 1 : 5);
  }

  constructor(container: HTMLElement, uiRoot: HTMLElement, playerName: string, readonly mode: GameMode = 'story') {
    this.state = newGameState(playerName, 'cs');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(window.innerWidth / window.innerHeight);
    this.input = new Input(this.renderer.domElement);
    this.setupLights();
    this.setupSky();

    this.garden = new Garden();
    this.scene.add(this.garden.root);
    this.rig.occluders = this.garden.occluders;
    // mutants and game animals walk round the house including the ladder leaning on it
    const ld = this.garden.ladder;
    growBlock(0, ld.footX - 0.6, ld.footX + 0.1, ld.z - 0.35, ld.z + 0.35);
    this.scene.add(this.player.root);
    this.lastPos.copy(this.player.pos);

    for (const def of PICKUPS) {
      const p = new Pickup(def);
      this.garden.placeOn(p.root, def.x, def.z, def.y);
      this.pickups.push(p);
      this.scene.add(p.root);
      this.interactables.push({
        x: def.x,
        z: def.z,
        radius: 1.6,
        label: () => t('hud.pickup', { item: `${t(ITEMS[def.item].name)}${p.count > 1 ? ` ×${p.count}` : ''}` }),
        enabled: () => p.count > 0,
        act: () => this.collect(p),
      });
    }
    this.hud = new Hud(uiRoot, () => this.state.inventory, this.garden.features);
    this.padNav = new PadNav(uiRoot);
    this.hud.onResume = () => (this.paused = false);
    this.hud.onSave = () => !this.dialog.open && !this.combat.active && this.save();
    this.dialog = new Dialog(uiRoot);
    // calls come in on the phone: they take over the screen and land in the Messages app
    this.dialog.onLine = (l) => {
      this.hud.messages.push({ who: l.who, name: l.name, text: l.text });
      if (this.hud.messages.length > 120) this.hud.messages.shift();
      if (l.who === 'supervisor' && this.hud.window === 'phone' && this.hud.customClosable && !this.paused) this.hud.closeWindow();
    };
    this.dialog.onCallEnd = () => events.emit('toast', { text: L('📵 Hovor ukončen', '📵 Call ended'), kind: 'info' });
    this.fadeEl = document.createElement('div');
    this.fadeEl.className = 'fade';
    uiRoot.appendChild(this.fadeEl);
    this.research = new Research(this);
    this.combat = new Combat(this, uiRoot);
    this.finale = new Finale(this);
    this.max = new Max(this);
    this.gear = new Gear(this);
    this.nature = new Nature(this);
    new RabbitInfo(this);
    this.traps = new Traps(this);
    this.roof = new Roof(this);
    this.env = new Environment(this, this.hud.root);
    this.vitals = new Vitals(this, uiRoot);
    this.achievements = new Achievements(this);
    this.wildlife = new Wildlife(this);
    this.aim = new Aiming(this, uiRoot);
    this.player.floorAt = (x, z, y) => this.garden.floorAt(x, z, y);
    this.hud.onMenu = () => this.toMainMenu();
    if (mode === 'arena') this.arena = new Arena(this);
    if (mode === 'free') this.farm = new Farm(this);
    if (mode === 'survival') this.survival = new Survival(this);
    events.on('inventoryChanged', () => {
      this.refreshObjective();
      if (this.state.phase === 'collect' && this.tutorial?.finished) this.save();
    });
    events.on('langChanged', () => this.refreshObjective());

    // no capture while a call offers a clickable "skip" button
    this.input.shouldLock = () => (this.hud.window === 'none' || this.hud.keepLock) && !this.paused && !this.dialog.hasSkip;
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('pointerlockchange', () => {
      if (!this.input.locked && this.input.wantLock && this.hud.window === 'none' && !this.dialog.open) {
        this.hud.openWindow('pause');
        this.paused = true;
      }
    });
    this.refreshObjective();
  }

  // ------------------------------------------------------------ save / load
  /** the arena has nothing to resume (every fight starts fresh) */
  static hasSave(mode: GameMode = 'story'): boolean {
    return mode !== 'arena' && !!localStorage.getItem(saveKey(mode));
  }

  static clearSave(mode: GameMode = 'story'): void {
    localStorage.removeItem(saveKey(mode));
  }

  /** back to the start screen (the story autosaves first) */
  toMainMenu(): void {
    if (this.mode !== 'arena') this.save();
    location.reload();
  }

  save(): boolean {
    if (this.mode === 'arena') return false;
    const ph = this.state.phase;
    if (ph === 'boss' || ph === 'results' || ph === 'build' || ph === 'choose') return false;
    const d = {
      v: 1,
      mode: this.mode,
      name: this.state.playerName,
      lang: getLang(),
      phase: ph,
      slots: this.state.inventory.slots,
      taken: [...this.state.taken],
      fattenDone: this.fattenDoneShown,
      // up on the roof → saved at the foot of the ladder
      pos: this.player.pos.y > 1 ? [this.garden.ladder.footX + 0.6, this.garden.ladder.z] : [this.player.pos.x, this.player.pos.z],
      research: this.research.serialize(),
      finale: this.finale.serialize(),
      combat: this.combat.serialize(),
      gear: this.gear.serialize(),
      tester: this.tester,
      nature: this.nature.serialize(),
      max: this.max.serialize(),
      env: this.env.serialize(),
      vitals: this.vitals.serialize(),
      wild: this.wildlife.serialize(),
      traps: this.traps.serialize(),
      farm: this.farm?.serialize(),
      survival: this.survival?.serialize(),
    };
    try {
      localStorage.setItem(saveKey(this.mode), JSON.stringify(d));
      return true;
    } catch {
      /* storage full or disabled */
      return false;
    }
  }

  private loaded = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load(): boolean {
    const raw = localStorage.getItem(saveKey(this.mode));
    if (!raw) return false;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = JSON.parse(raw) as any;
      this.state.phase = d.phase;
      this.state.playerName = d.name;
      this.achievements.setOwner(d.name);
      const inv = this.state.inventory;
      inv.slots = d.slots;
      this.state.taken = new Set(d.taken);
      for (const p of this.pickups)
        if (this.state.taken.has(p.def.key)) {
          p.count = 0;
          this.scene.remove(p.root);
        }
      this.fattenDoneShown = d.fattenDone;
      this.setTester(!!d.tester);
      this.research.restore(d.research);
      this.finale.restore(d.finale);
      this.combat.restore(d.combat);
      this.gear.restore(d.gear);
      this.nature.restore(d.nature);
      this.max.restore(d.max);
      this.env.restore(d.env);
      this.vitals.restore(d.vitals);
      this.wildlife.restore(d.wild);
      this.traps.restore(d.traps);
      if (this.farm && d.farm) this.farm.restore(d.farm);
      if (this.survival && d.survival) this.survival.restore(d.survival);
      this.roof.syncFinds();
      this.player.pos.set(d.pos[0], 0, d.pos[1]);
      this.lastPos.copy(this.player.pos);
      this.loaded = true;
      events.emit('inventoryChanged');
      return true;
    } catch (e) {
      console.warn('save load failed', e);
      return false;
    }
  }

  start(): void {
    this.tutorial = new Tutorial(
      this.dialog,
      this.hud,
      {
        playerName: this.state.playerName,
        movedDistance: () => this.stats.moved,
        mapOpened: () => this.stats.mapOpened,
        picked: () => this.stats.picked,
        invOpened: () => this.stats.invOpened,
        jumped: () => this.player.jumps > 0,
        crouched: () => (this.stats.crouched ||= this.player.crouched),
      },
      () => this.refreshObjective(),
    );
    if (this.arena) {
      this.tutorial.finished = true;
      this.arena.begin();
    } else if (this.farm && !this.loaded) {
      this.tutorial.finished = true;
      this.farm.begin();
    } else if (this.survival && !this.loaded) {
      this.tutorial.finished = true;
      this.survival.begin();
    } else if (this.loaded) {
      this.tutorial.finished = true;
      if (this.state.phase !== 'evening') this.music('garden');
      events.emit('toast', { text: getLang() === 'en' ? 'Game loaded' : 'Hra načtena', kind: 'good' });
    } else {
      this.tutorial.start();
      this.music('garden');
    }
    this.refreshObjective();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------ helpers used by phase controllers
  tutorialDone(): boolean {
    return !!this.tutorial?.finished;
  }

  say(lines: Line[]): Promise<void> {
    return this.dialog.say(lines);
  }

  /** Fade to black, run `mid`, fade back. */
  fade(mid: () => void, holdMs = 500): Promise<void> {
    return new Promise((res) => {
      this.fadeEl.classList.add('on');
      setTimeout(() => {
        mid();
        setTimeout(() => {
          this.fadeEl.classList.remove('on');
          setTimeout(res, 600);
        }, holdMs);
      }, 650);
    });
  }

  sfx(name: string, opts?: { volume?: number; pitch?: number }): void {
    audio.play(name as SfxName, opts);
  }

  loop(name: 'chainsaw' | 'rain' | 'heartbeat' | 'wind'): { stop(): void; setVolume(v: number): void } {
    return audio.loop(name);
  }

  music(track: MusicTrack | null): void {
    audio.music(track, 2);
  }

  shake(a: number): void {
    this.rig.addShake(a);
  }

  /** True when the gamepad was used more recently than mouse/keyboard. */
  padActive(): boolean {
    return pad.active(this.input.lastKbm);
  }

  showResults(): void {
    showResults(this);
  }

  setTimeOfDay(t: 'day' | 'evening' | 'night' | 'dawn'): void {
    this.env.setOverride(t);
  }

  /** A new research day: 6:00 and that day's weather. */
  nextMorning(session: number): void {
    this.env.newDay(session);
    this.vitals.newDay();
    this.wildlife.newDay();
  }

  // ------------------------------------------------------------ setup
  private setupLights(): void {
    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#56703f', 0.85);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffe9c4', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -32;
    sc.right = 32;
    sc.top = 32;
    sc.bottom = -32;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
  }

  private setupSky(): void {
    const top = new THREE.Color('#5fa8e8');
    const horizon = new THREE.Color('#e6f0e8');
    const geo = new THREE.SphereGeometry(300, 24, 12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: top }, horizon: { value: horizon } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*1.6, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(h,0.7)), 1.0); }',
    });
    this.skyU = mat.uniforms as unknown as typeof this.skyU;
    const sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -1;
    this.scene.add(sky);
    this.scene.fog = new THREE.Fog(horizon, 70, 190);
    const r = rng(3);
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) c.add(blob(3 + r() * 3, '#ffffff', r, 0.3, { x: k * 4 - 6, y: r() * 1.5, z: r() * 3, shadow: false, receive: false }));
      c.position.set((r() - 0.5) * 300, 45 + r() * 20, (r() - 0.5) * 300);
      c.scale.y = 0.55;
      this.clouds.push(c);
      this.scene.add(c);
    }
  }

  private onResize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.rig.camera.aspect = window.innerWidth / window.innerHeight;
    this.rig.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ gameplay
  private collect(p: Pickup): void {
    const added = this.state.inventory.add(p.def.item, p.count);
    if (added === 0) {
      events.emit('toast', { text: t('hud.inventoryFull'), kind: 'bad' });
      return;
    }
    events.emit('toast', { text: t('hud.picked', { count: added, item: t(ITEMS[p.def.item].name) }), kind: 'good' });
    p.count -= added;
    this.stats.picked = true;
    if (p.count <= 0) {
      this.state.taken.add(p.def.key);
      this.scene.remove(p.root);
    }
  }

  private objTimer = 0;
  refreshObjective(): void {
    if (!this.hud) return;
    const ro = this.arena?.objective() ?? this.farm?.objective() ?? this.survival?.objective() ?? this.finale?.objective() ?? this.research?.objective();
    if (ro) {
      this.hud.setObjective(ro.title, ro.text, ro.list);
      return;
    }
    if (this.state.phase === 'collect') {
      const inv = this.state.inventory;
      const entries = Object.entries(HUTCH_RECIPE);
      const have = entries.reduce((n, [id, k]) => n + Math.min(inv.count(id), k), 0);
      const need = entries.reduce((n, [, k]) => n + k, 0);
      const done = have >= need;
      this.hud.setObjective(
        t('hud.objective'),
        done ? t('obj.collectDone') : t('obj.collect', { have, need }),
        entries.map(([id, k]) => ({ text: `${t(ITEMS[id].name)} ${Math.min(inv.count(id), k)}/${k}`, done: inv.count(id) >= k })),
      );
    }
  }

  private markers(): MapMarker[] {
    const m: MapMarker[] = [];
    m.push(...this.research.markers(), ...this.finale.markers(), ...(this.farm?.markers() ?? []), ...(this.survival?.markers() ?? []));
    m.push({ x: this.max.pos.x, z: this.max.pos.z, k: 'max' });
    m.push(...this.wildlife.markers());
    if (this.state.phase !== 'boss') {
      const P = this.garden.pier;
      if (this.gear.has('rod')) m.push({ x: P.x2 + 0.45, z: P.z, k: 'fish' }, { x: this.garden.bench.x, z: this.garden.bench.z, k: 'fish' });
      m.push({ x: this.garden.ladder.footX, z: this.garden.ladder.z, k: 'ladder' });
    }
    if (this.state.phase === 'raise') for (const p of this.gear.scrapMarkers()) m.push({ x: p.x, z: p.z, k: 'junk' });
    if (this.state.phase === 'collect') {
      const inv = this.state.inventory;
      if (!inv.has(HUTCH_RECIPE))
        for (const p of this.pickups)
          if (p.count > 0 && inv.count(p.def.item) < HUTCH_RECIPE[p.def.item]) m.push({ x: p.x, z: p.z, k: 'part' });
    }
    return m;
  }

  /** hide the story's hutch materials (arena, farm – the farm keeps the hammer on the workbench) */
  hideStoryPickups(keepHammer = false): void {
    for (const p of this.pickups) {
      if (keepHammer && p.def.item === 'hammer') continue;
      p.count = 0;
      this.scene.remove(p.root);
    }
  }

  /** World point under the crosshair (screen centre): enemies, buildings, ground or far away. */
  aimTarget(): THREE.Vector3 {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.rig.camera);
    const ray = this.raycaster.ray;
    // start the ray at the player's depth so nothing between camera and player is hit
    const skip = this.rig.camera.position.distanceTo(this.player.pos) * 0.9;
    this.raycaster.near = skip;
    this.raycaster.far = 80;
    const targets = [...this.combat.enemyMeshes(), ...this.wildlife.meshes(), ...this.rig.occluders];
    const hit = this.raycaster.intersectObjects(targets, true).find((h) => h.object.visible);
    this.raycaster.near = 0;
    if (hit) return hit.point;
    const p = new THREE.Vector3();
    if (ray.intersectPlane(this.ground, p) && p.distanceTo(this.player.pos) < 60) return p;
    return ray.origin.clone().addScaledVector(ray.direction, 60);
  }

  /** Point the character should face: along the camera when armed, otherwise follow movement. */
  private aimPoint(): THREE.Vector3 | null {
    // shooter-style: she always faces where the camera looks (strafe with A/D, back-pedal with S)
    if (this.camFocus || this.player.dead || this.player.frozen) return null;
    return this.player.pos.clone().addScaledVector(this.rig.forward(), 10);
  }

  /** The interactable in reach; when several overlap, the one the player looks at wins
   *  (score = distance, shrunk for things in front of the camera, grown for things behind). */
  private nearestInteractable(): Interactable | null {
    let best: Interactable | null = null;
    let bs = Infinity;
    const p = this.player.pos;
    const fw = this.rig.forward();
    for (const it of this.interactables) {
      if (Math.abs((it.y ?? 0) - this.floorY) > 1.2) continue;
      const dx = it.x - p.x;
      const dz = it.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= it.radius || !it.enabled()) continue;
      const cos = d > 0.05 ? (dx * fw.x + dz * fw.z) / d : 1;
      const score = d * (1.15 - 0.45 * cos) * (it.prio ?? 1);
      if (score < bs) {
        bs = score;
        best = it;
      }
    }
    return best;
  }
  /** height of the surface the player stands on (0 = ground, roof, pier…) */
  floorY = 0;

  private handleKeys(): void {
    const inp = this.input;
    if (this.dialog.open) return;
    if (inp.wasPressed('Escape', true) && qtyOpen()) {
      // pad B / Esc closes the "how many?" dialog first, not the window under it
      qtyCancel();
    } else if (inp.wasPressed('Escape', true)) {
      if ((this.hud.window === 'custom' || this.hud.window === 'phone') && !this.hud.customClosable) {
        // modal that must be completed
      } else if (this.hud.window === 'phone') {
        // Android back: app → home screen → closed (closing the pause phone resumes the game)
        this.hud.phoneBack();
      } else if (this.hud.window !== 'none') {
        this.hud.closeWindow();
        this.paused = false;
      } else {
        this.hud.openWindow('pause');
        this.paused = true;
      }
    }
    if (this.paused) return;
    if ((inp.wasPressed('KeyI', true) || inp.wasPressed('Tab', true)) && !((this.hud.window === 'custom' || this.hud.window === 'phone') && !this.hud.customClosable)) {
      this.hud.toggleWindow('inventory');
      if (this.hud.window === 'inventory') this.stats.invOpened = true;
    }
    if (!this.arena && inp.wasPressed('KeyJ', true) && (this.hud.window === 'none' || this.hud.window === 'custom' || this.hud.window === 'phone')) {
      if (this.hud.window === 'custom' || this.hud.window === 'phone') {
        if (this.hud.customClosable) this.hud.closeWindow();
      } else if (this.farm) this.farm.openPanel('book');
      else if (this.survival) {
        if (this.survival.state === 'day' && !this.survival.busy) this.survival.openPanel();
      }
      else this.research.openLogbook();
    }
    const modal = (this.hud.window === 'custom' || this.hud.window === 'phone') && !this.hud.customClosable;
    if (inp.wasPressed('KeyM', true) && !modal) {
      this.hud.toggleWindow('map');
      if (this.hud.window === 'phone') this.stats.mapOpened = true;
    }
    // P = the phone's home screen (apps: map, cookbook, workshop manual…)
    if (inp.wasPressed('KeyP', true) && !modal && (this.hud.window === 'none' || this.hud.window === 'phone')) {
      if (this.hud.window === 'phone') this.hud.closeWindow();
      else this.hud.openPhone('home');
    }
  }

  private fattenDoneShown = false;
  private checkPhaseEnd(): void {
    if (this.fattenDoneShown || !this.research.allWeighedFinal() || this.dialog.open || this.hud.window !== 'none') return;
    this.fattenDoneShown = true;
    this.finale.begin();
  }

  /** the world stands still: paused, or the phone is out (any app, the map, the logbook, settings…) */
  timeStopped(): boolean {
    // the pause menu, the phone, the inventory and every storage / loot window (round 18); not the workbench,
    // the stove or the smokehouse
    return this.paused || this.hud.window === 'phone' || this.hud.window === 'inventory' || this.hud.stopsTime;
  }

  private frame(): void {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    pad.update(dt);
    if (pad.connected && pad.pressed(BTN.A)) audio.unlock();
    const padUi = this.hud.window !== 'none';
    if (padUi && pad.connected) this.padNav.update(pad);
    if (this.dialog.open && pad.connected) {
      if (pad.pressed(BTN.A)) this.dialog.advance();
      else if (pad.pressed(BTN.Y)) this.dialog.skip();
    }
    this.input.applyPad(pad, padUi || this.dialog.open);
    this.hud.keyLabel = pad.active(this.input.lastKbm) ? 'A' : 'E';
    if (this.dialog.open && this.input.mouseClicked) this.dialog.advance();
    this.handleKeys();
    const uiBlocking = this.dialog.open || this.hud.window !== 'none' || this.paused;
    this.input.enabled = !uiBlocking;
    // pointer lock while playing (also during cutscenes and keyboard-only windows like hammering)
    const wantLock = this.input.shouldLock();
    this.input.wantLock = wantLock;
    this.input.padActive = pad.active(this.input.lastKbm);
    if (!wantLock && this.input.locked) document.exitPointerLock();
    else if (wantLock && !this.input.locked) this.input.tryRelock(pad.active(this.input.lastKbm));
    this.hud.setCrosshair(!uiBlocking && !this.camFocus, !this.input.locked && !pad.active(this.input.lastKbm));
    this.rig.look(dt, this.input, pad, !uiBlocking || this.dialog.open);

    // the pause menu – and any app on the phone (round 18 #2) – stops the game world: time of day, hunger and cold,
    // animals, the mutant, timers; it also puts the sights / binoculars away
    const frozen = this.timeStopped();
    if (frozen) this.aim.update(0, true);
    if (!frozen) {
      const aim = uiBlocking ? null : this.aimPoint();
      // Space / pad B: jump outside the fight (in the fight it is the dodge dash)
      this.player.canJump = !uiBlocking && !this.combat.active && !this.dialog.open;
      this.player.update(dt, this.input, this.rig.yaw, aim, this.roof.onRoof ? this.roof.col : this.garden.colliders);
      this.floorY = this.player.floorY;
      this.stats.moved += this.player.pos.distanceTo(this.lastPos);
      this.lastPos.copy(this.player.pos);

      // busy with a scripted action (climbing, chopping, fishing…) → no prompts; sitting on the bench keeps its menu
      const near = uiBlocking || (this.player.frozen && !this.player.seated) ? null : this.nearestInteractable();
      this.hud.setPrompt(near ? near.label() : null);
      if (near && this.input.wasPressed('KeyE')) near.act();

      for (const p of this.pickups) if (p.count > 0) p.update(dt);
      this.garden.update(dt, this.player.pos.x, this.player.pos.z, this.rig.camera.position.x, this.rig.camera.position.z, this.player.pos.y);
      this.roof.update(dt);
      for (const c of this.clouds) {
        c.position.x += dt * 1.2;
        if (c.position.x > 160) c.position.x = -160;
      }
      this.tutorial?.update();
      this.research.update(dt);
      this.finale.update(dt);
      this.max.update(dt);
      this.nature.update(dt);
      this.aim.update(dt, uiBlocking);
      this.combat.update(dt, uiBlocking);
      this.env.update(dt, !this.dialog.open);
      this.vitals.update(dt);
      this.achievements.update(dt);
      this.wildlife.update(dt);
      this.gear.smokehouse.update(dt);
      this.arena?.update(dt, uiBlocking);
      this.farm?.update(dt);
      this.survival?.update(dt, uiBlocking);
      if (!this.arena && !this.farm && !this.survival) this.checkPhaseEnd();
      // footsteps
      const sp = this.player.vel.length();
      if (sp > 1 && !this.player.dead) {
        this.stepAcc += sp * dt;
        if (this.stepAcc > 1.6) {
          this.stepAcc = 0;
          this.sfx(this.garden.isInsideHouse(this.player.pos.x, this.player.pos.z) || this.player.pos.y > 0.1 ? 'step_wood' : 'step_grass', { volume: 0.35 });
        }
      }
    }
    this.dialog.update(dt);
    // keep the objective counters live (logbook entries, weighing… don't all emit events)
    this.objTimer += dt;
    if (this.objTimer > 0.3) {
      this.objTimer = 0;
      this.refreshObjective();
    }

    const indoors = this.garden.isInsideHouse(this.player.pos.x, this.player.pos.z, this.player.pos.y);
    this.rig.update(dt, this.player.pos, this.camFocus, indoors);
    // keep the shadow frustum centred on the player
    this.sun.position.copy(this.player.pos).add(this.env.sunOffset);
    this.sun.target.position.copy(this.player.pos);

    this.hud.update(dt, { x: this.player.pos.x, z: this.player.pos.z, yaw: this.player.yaw }, this.markers());
    this.renderer.render(this.scene, this.rig.camera);
    this.input.endFrame();
  }
}
