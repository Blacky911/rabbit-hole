// Max the rottweiler: lives in a doghouse by the porch, guards the house entrance against rabbits,
// lets the player in, and fights off the mutant if it comes near the door. During the day he can be
// scratched (ears / rump / belly – short scripted scenes), fed raw rabbit bones and plays fetch.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { createDog, type DogAct, type DogRig } from '../entities/dog';
import type { PlayerAct } from '../entities/player';
import { h } from '../ui/dom';
import { itemModel } from '../world/itemModels';
import { LAYOUT, PROP_ZONES } from '../world/garden';
import { ball, box, cyl, group } from '../world/lowpoly';
import type { Game } from './game';

const HOUSE_DOOR = { x: LAYOUT.house.x, z: LAYOUT.house.z + 5.8 };
const DOGHOUSE = PROP_ZONES.doghouse;
const GUARD = { x: LAYOUT.house.x - 1.6, z: LAYOUT.house.z + 7.0 };
const POND = LAYOUT.pond;

type Toy = 'ball' | 'stick';
type SceneKind = 'ears' | 'butt' | 'belly' | 'bone';
const SCENE: Record<SceneKind, { dur: number; dog: DogAct; player: PlayerAct; sit: boolean }> = {
  ears: { dur: 3.4, dog: 'tilt', player: 'kneel', sit: true },
  butt: { dur: 3.6, dog: 'kick', player: 'bend', sit: false },
  belly: { dur: 4.2, dog: 'belly', player: 'kneelLow', sit: false },
  bone: { dur: 8, dog: 'lie', player: 'give', sit: false },
};

export class Max {
  readonly dog: DogRig;
  pos = new THREE.Vector3(GUARD.x, 0, GUARD.z);
  yaw = 0;
  private target = new THREE.Vector3(GUARD.x, 0, GUARD.z);
  private think = 0;
  private barkCd = 0;
  private biteCd = 0;
  sit = true;
  /** raw rabbit bones Max has eaten: each makes his night-time bite stronger */
  bonesEaten = 0;
  private scene: { kind: SceneKind; t: number; from: THREE.Vector3; to: THREE.Vector3; pYaw: number; bone?: THREE.Object3D } | null = null;
  private toys: Record<Toy, THREE.Object3D>;
  private fetch: { toy: Toy; vel: THREE.Vector3; state: 'hand' | 'fly' | 'carry'; t: number; spin: number } | null = null;
  private chewCd = 0;

  constructor(private g: Game) {
    this.dog = createDog();
    g.scene.add(this.dog.root);
    this.buildDoghouse();
    g.garden.colliders.addBox(DOGHOUSE.x, DOGHOUSE.z, 1.3, 1.5);
    g.interactables.push({
      get x() {
        return g.max.pos.x;
      },
      get z() {
        return g.max.pos.z;
      },
      radius: 1.6,
      label: () => L('Max – podrbat, nakrmit, hrát si', 'Max – scratch, feed, play'),
      enabled: () => this.calm() && !this.scene && !this.fetch,
      act: () => this.openMenu(),
    });
    // Max's toys lie by the doghouse
    const bl = group(ball(0.07, '#d8322a', 1), cyl(0.071, 0.071, 0.025, '#f2d23b', 10));
    const st = group(cyl(0.022, 0.03, 0.55, '#6e4b2c', 5, { rz: Math.PI / 2 }), cyl(0.012, 0.015, 0.14, '#6e4b2c', 4, { x: 0.1, y: 0.04, rz: 0.9 }));
    this.toys = { ball: bl, stick: st };
    for (const o of [bl, st]) {
      o.traverse((c) => (c.castShadow = true));
      g.scene.add(o);
    }
    this.restToys();
  }

  /** not in the fight (scratching etc. is only for calm daytime) */
  private calm(): boolean {
    return this.g.state.phase !== 'boss' && !this.g.combat.active;
  }

  private restToys(): void {
    this.toys.ball.position.set(DOGHOUSE.x + 0.9, 0.07, DOGHOUSE.z + 1.1);
    this.toys.stick.position.set(DOGHOUSE.x - 0.8, 0.03, DOGHOUSE.z + 1.2);
    this.toys.stick.rotation.set(0, 0.5, 0);
    for (const o of Object.values(this.toys)) this.g.scene.attach(o);
  }

  private openMenu(): void {
    const g = this.g;
    const bones = g.state.inventory.count('bones');
    g.hud.openCustom('', (el) => {
      el.innerHTML = '';
      h('h2', '', '🐕 Max', el);
      h('p', 'small', L('Rotvajler, strážce domu. Co s ním podnikneš?', 'A rottweiler, guardian of the house. What will you do?'), el);
      const list = h('div', '', undefined, el);
      list.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;min-width:440px;margin-top:10px';
      const btn = (txt: string, fn: () => void, on = true) => {
        const b = h('button', '', txt, list) as HTMLButtonElement;
        b.disabled = !on;
        b.onclick = () => {
          g.hud.closeWindow();
          fn();
        };
      };
      btn(`✋ ${L('Podrbat za ušima', 'Scratch behind the ears')}`, () => this.startScene('ears'));
      btn(`🍑 ${L('Podrbat na zadku', 'Scratch his rump')}`, () => this.startScene('butt'));
      btn(`🐾 ${L('Podrbat na bříšku', 'Belly rub')}`, () => this.startScene('belly'));
      btn(`🦴 ${L('Dát kost', 'Give a bone')} (${bones}×)`, () => this.startScene('bone'), bones > 0);
      btn(`⚽ ${L('Hodit míček', 'Throw the ball')}`, () => this.throwToy('ball'));
      btn(`🪵 ${L('Hodit klacek', 'Throw the stick')}`, () => this.throwToy('stick'));
      if (!bones) h('p', 'small', L('Kosti získáš při zpracování králíků (syrové – žádné vařené, ty se třepí).', 'You get bones when processing rabbits (raw only – cooked ones splinter).'), el).style.cssText = 'font-size:12px;color:var(--ink-dim);margin-top:8px';
    });
  }

  // ------------------------------------------------------------------ scratching / bone scenes
  private startScene(kind: SceneKind): void {
    const g = this.g;
    const p = g.player;
    if (kind === 'bone' && !g.state.inventory.remove('bones', 1)) return;
    // Max turns to the player; the player steps to the right spot next to him
    const toP = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    let local: [number, number];
    if (kind === 'ears' || kind === 'bone') {
      this.yaw = toP;
      local = [0, kind === 'bone' ? 1.05 : 0.98];
    } else if (kind === 'butt') {
      // side-on: the player stands by his left hip
      this.yaw = toP - Math.PI / 2;
      local = [0.62, -0.28];
    } else {
      // he rolls over towards his left side; the player kneels by the belly
      this.yaw = toP - Math.PI / 2;
      local = [0.95, -0.05];
    }
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const tx = this.pos.x + local[0] * cy + local[1] * sy;
    const tz = this.pos.z - local[0] * sy + local[1] * cy;
    const r = g.garden.colliders.resolve(tx, tz, 0.3);
    const to = new THREE.Vector3(r.x, 0, r.z);
    const aimZ = kind === 'butt' ? -0.28 : kind === 'belly' ? -0.05 : 0.3;
    const ax = this.pos.x + aimZ * sy;
    const az = this.pos.z + aimZ * cy;
    this.scene = { kind, t: 0, from: p.pos.clone(), to, pYaw: Math.atan2(ax - to.x, az - to.z) };
    p.frozen = true;
    p.vel.set(0, 0, 0);
    p.startAct(SCENE[kind].player);
    this.target.copy(this.pos);
    if (kind === 'bone') {
      const b = itemModel('bones');
      b.scale.setScalar(0.45);
      b.position.set(0, -0.02, 0.02);
      b.rotation.set(0, Math.PI / 2, 0);
      p.rightHand.add(b);
      this.scene.bone = b;
      events.emit('toast', { text: `🦴 ${L('Max opatrně bere syrovou králičí kost… a jde si lehnout. V noci bude kousat silněji!', 'Max gently takes the raw rabbit bone… and lies down with it. He will bite harder tonight!')}`, kind: 'good' });
    } else {
      const lines: Record<SceneKind, [string, string]> = {
        ears: ['Max zavírá oči a opírá se hlavou o tvou dlaň.', 'Max closes his eyes and leans his head into your hand.'],
        butt: ['Drbání nad ocasem! Max zběsile kope zadní nohou.', 'A scratch above the tail! Max kicks his hind leg like crazy.'],
        belly: ['Max se svalí na záda a nastaví bříško. Povinné drbání!', 'Max flops onto his back and offers his belly. Mandatory rubs!'],
        bone: ['', ''],
      };
      events.emit('toast', { text: `🐕 ${L(...lines[kind])}`, kind: 'good' });
    }
  }

  private updateScene(dt: number): void {
    const sc = this.scene!;
    const g = this.g;
    const p = g.player;
    sc.t += dt;
    const def = SCENE[sc.kind];
    // the player is busy only for the scratching (the bone: just the hand-over)
    const busy = sc.kind === 'bone' ? 1.3 : def.dur;
    if (sc.t <= busy) {
      const k = Math.min(1, sc.t / 0.35);
      p.pos.lerpVectors(sc.from, sc.to, k);
      p.yaw = sc.pYaw;
    }
    if (sc.kind === 'bone' && sc.bone && sc.t > 0.9 && sc.bone.parent === p.rightHand) {
      // hand-over: the bone goes into Max's mouth
      this.dog.mouth.add(sc.bone);
      sc.bone.position.set(0, 0, 0.02);
      sc.bone.rotation.set(0, 0, 0);
      this.dog.wag();
    }
    if (sc.kind === 'bone' && sc.t > 1.3 && sc.t < def.dur - 0.3) {
      this.chewCd -= dt;
      if (this.chewCd <= 0) {
        this.chewCd = 0.9 + Math.random() * 0.6;
        g.sfx('chew', { volume: 0.6 });
      }
    }
    if (sc.t > busy && p.frozen && p.act !== 'none') {
      p.frozen = false;
      p.act = 'none';
      if (sc.kind !== 'bone') {
        this.hearts(7);
        this.dog.happy();
        g.sfx('dog_whine', { volume: 0.6 });
      }
    }
    if (sc.kind !== 'bone' && sc.t > 0.4 && sc.t < def.dur && Math.random() < dt * 1.5) this.hearts(1);
    if (sc.t >= def.dur) {
      if (sc.bone) {
        sc.bone.removeFromParent();
        this.bonesEaten++;
        this.hearts(5);
      }
      this.scene = null;
    }
  }

  /** stop whatever is going on (the night has come / combat) */
  private cancelPlay(): void {
    if (this.scene) {
      this.scene.bone?.removeFromParent();
      if (this.scene.bone) this.bonesEaten++;
      this.g.player.frozen = false;
      this.g.player.act = 'none';
      this.scene = null;
    }
    if (this.fetch) {
      const o = this.toys[this.fetch.toy];
      this.g.scene.attach(o);
      o.position.y = this.fetch.toy === 'ball' ? 0.07 : 0.03;
      this.fetch = null;
      if (this.g.player.act === 'throw') this.g.player.act = 'none';
    }
  }

  // ------------------------------------------------------------------ fetch
  private throwToy(toy: Toy): void {
    const g = this.g;
    const p = g.player;
    // she turns where the camera looks and winds up
    const fw = g.rig.forward();
    p.yaw = Math.atan2(fw.x, fw.z);
    const o = this.toys[toy];
    p.rightHand.add(o);
    o.position.set(0, -0.06, 0.03);
    o.rotation.set(0, 0, toy === 'stick' ? Math.PI / 2 : 0);
    p.frozen = true;
    p.startAct('throw');
    this.fetch = { toy, vel: new THREE.Vector3(), state: 'hand', t: 0, spin: 0 };
    this.dog.bark();
    g.sfx('dog_bark', { volume: 0.6, pitch: 1.25 });
    this.sit = false;
  }

  private updateFetch(dt: number): void {
    const f = this.fetch!;
    const g = this.g;
    const p = g.player;
    const o = this.toys[f.toy];
    f.t += dt;
    const r = f.toy === 'ball' ? 0.07 : 0.03;
    if (f.state === 'hand') {
      if (f.t >= 0.42) {
        // release: forward along her facing, slightly up
        g.scene.attach(o);
        const fx = Math.sin(p.yaw);
        const fz = Math.cos(p.yaw);
        f.vel.set(fx * 8.5, 4.6, fz * 8.5);
        f.spin = f.toy === 'stick' ? 14 : 6;
        f.state = 'fly';
        f.t = 0;
        g.sfx('swing', { pitch: 1.3, volume: 0.6 });
      }
      return;
    }
    if (f.t > 0.35 && p.act === 'throw') {
      p.act = 'none';
      p.frozen = false;
    }
    if (f.state === 'fly') {
      // simple ballistic flight with bounces and rolling friction
      f.vel.y -= 9.8 * dt;
      const nx = o.position.x + f.vel.x * dt;
      const nz = o.position.z + f.vel.z * dt;
      const res = g.garden.colliders.resolve(nx, nz, r);
      if (Math.abs(res.x - nx) > 1e-4 || Math.abs(res.z - nz) > 1e-4) {
        f.vel.x *= -0.35;
        f.vel.z *= -0.35;
      }
      o.position.set(res.x, o.position.y + f.vel.y * dt, res.z);
      if (o.position.y <= r) {
        o.position.y = r;
        if (Math.abs(f.vel.y) > 1.2) {
          f.vel.y = -f.vel.y * 0.4;
          f.vel.x *= 0.65;
          f.vel.z *= 0.65;
        } else f.vel.y = 0;
        const roll = f.toy === 'ball' ? 2.2 : 7;
        f.vel.x *= Math.max(0, 1 - dt * roll);
        f.vel.z *= Math.max(0, 1 - dt * roll);
        f.spin *= Math.max(0, 1 - dt * 4);
        if (f.toy === 'stick') o.rotation.x = 0;
      }
      if (f.toy === 'ball') o.rotation.x += f.spin * dt;
      else o.rotation.z += f.spin * dt;
      const resting = o.position.y <= r + 0.001 && Math.hypot(f.vel.x, f.vel.z) < 0.25;
      if (resting) {
        o.rotation.z = 0;
        const lost = g.garden.isInsideHouse(o.position.x, o.position.z) || Math.hypot(o.position.x - POND.x, o.position.z - POND.z) < POND.r;
        if (lost) {
          events.emit('toast', { text: `🐕 ${L('Tam Max nemůže. Hračku vrátíš zpátky k boudě.', 'Max cannot go there. The toy goes back to the doghouse.')}`, kind: 'info' });
          this.fetch = null;
          this.restToys();
          return;
        }
      }
      // Max sprints after it and snatches it once it is (almost) still
      this.target.set(o.position.x, 0, o.position.z);
      const d = Math.hypot(this.pos.x - o.position.x, this.pos.z - o.position.z);
      if ((resting || o.position.y < 0.25) && d < 0.55) {
        this.dog.mouth.add(o);
        o.position.set(0, -0.01, f.toy === 'ball' ? 0.04 : 0.0);
        o.rotation.set(0, 0, 0);
        f.state = 'carry';
        f.t = 0;
        this.dog.wag();
        g.achievements.unlock('max');
      } else if (f.t > 14) {
        this.fetch = null;
        this.restToys();
      }
      return;
    }
    // carry it back and drop it at her feet
    this.target.set(p.pos.x, 0, p.pos.z);
    const d = Math.hypot(this.pos.x - p.pos.x, this.pos.z - p.pos.z);
    if (d < 1.25 || f.t > 15) {
      g.scene.attach(o);
      o.position.y = r;
      o.rotation.set(0, this.yaw, 0);
      this.fetch = null;
      this.target.copy(this.pos);
      this.sit = true;
      this.think = 3;
      this.hearts(4);
      this.dog.wag();
      g.sfx('dog_bark', { volume: 0.5, pitch: 1.3 });
      events.emit('toast', { text: `🐕 ${L('Max ti přinesl hračku k nohám. Ještě jednou?', 'Max drops the toy at your feet. Again?')}`, kind: 'good' });
    }
  }

  private buildDoghouse(): void {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const x = c.getContext('2d')!;
    x.fillStyle = '#e8d9b5';
    x.fillRect(0, 0, 128, 48);
    x.fillStyle = '#3a2316';
    x.font = 'bold 34px Arial Black, sans-serif';
    x.textAlign = 'center';
    x.fillText('MAX', 64, 37);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const wood = '#8a5a35';
    const h = group(
      box(1.2, 0.9, 1.4, wood, { y: 0.45 }),
      box(0.5, 0.6, 0.05, '#2a1a10', { y: 0.32, z: 0.69 }),
      box(0.8, 0.07, 1.6, '#a2432f', { y: 1.08, x: -0.28, rz: 0.6 }),
      box(0.8, 0.07, 1.6, '#a2432f', { y: 1.08, x: 0.28, rz: -0.6 }),
      box(0.35, 0.1, 0.25, '#7b8288', { y: 0.05, z: 1.0, x: 0.4 }), // bowl
    );
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshStandardMaterial({ map: tex }));
    sign.position.set(0, 0.78, 0.71);
    h.add(sign);
    h.position.set(DOGHOUSE.x, 0, DOGHOUSE.z);
    this.g.scene.add(h);
  }

  private heartObjs: { m: THREE.Mesh; t: number; v: THREE.Vector3 }[] = [];
  private hearts(n: number): void {
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.06);
    sh.bezierCurveTo(-0.1, 0.02, -0.06, 0.09, 0, 0.04);
    sh.bezierCurveTo(0.06, 0.09, 0.1, 0.02, 0, -0.06);
    const geo = new THREE.ShapeGeometry(sh);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ff4f7a', transparent: true, side: THREE.DoubleSide }));
      m.position.copy(this.pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5));
      m.scale.setScalar(1.2 + Math.random());
      this.g.scene.add(m);
      this.heartObjs.push({ m, t: -i * 0.12, v: new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3) });
    }
  }

  update(dt: number): void {
    for (let i = this.heartObjs.length - 1; i >= 0; i--) {
      const hh = this.heartObjs[i];
      hh.t += dt;
      if (hh.t < 0) continue;
      hh.m.position.addScaledVector(hh.v, dt);
      hh.m.lookAt(this.g.rig.camera.position);
      (hh.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - hh.t / 1.4);
      if (hh.t > 1.4) {
        this.g.scene.remove(hh.m);
        this.heartObjs.splice(i, 1);
      }
    }
    this.think -= dt;
    this.barkCd -= dt;
    this.biteCd -= dt;
    const p = this.g.player.pos;
    const door = new THREE.Vector3(HOUSE_DOOR.x, 0, HOUSE_DOOR.z);
    const boss = this.g.combat.alive.sort((a, b) => a.pos.distanceTo(door) - b.pos.distanceTo(door))[0];
    let speed = 0;
    const night = this.g.state.phase === 'boss' && !!boss;
    if ((this.scene || this.fetch) && !this.calm()) this.cancelPlay();
    let act: DogAct = 'none';
    let fast = false;
    if (this.scene) {
      this.updateScene(dt);
      if (this.scene) {
        act = SCENE[this.scene.kind].dog;
        this.sit = SCENE[this.scene.kind].sit;
        this.target.copy(this.pos);
      }
    } else if (this.fetch) {
      this.updateFetch(dt);
      fast = !!this.fetch;
      this.sit = false;
    }
    if (this.scene || fast) {
      // handled above
    } else if (night && boss) {
      // guard the door; charge the mutant if it comes close to the entrance
      const bd = Math.hypot(boss.pos.x - HOUSE_DOOR.x, boss.pos.z - HOUSE_DOOR.z);
      this.sit = false;
      if (bd < 7.5) {
        this.target.set(boss.pos.x, 0, boss.pos.z);
        if (this.barkCd <= 0) {
          this.barkCd = 0.7 + Math.random() * 0.4;
          this.dog.bark();
          this.g.sfx('dog_bark', { volume: 0.9 });
        }
        const d = this.pos.distanceTo(boss.pos);
        if (d < boss.radius + 1.0 && this.biteCd <= 0) {
          this.biteCd = 2.2;
          this.dog.lunge();
          // push the mutant away from the house
          const away = boss.pos.clone().sub(new THREE.Vector3(HOUSE_DOOR.x, 0, HOUSE_DOOR.z)).setY(0).normalize();
          boss.takeHit(15 + 5 * Math.min(4, this.bonesEaten), boss.pos.clone().sub(away), 2.0);
          this.g.combat.gore.spray(boss.pos.clone().setY(0.8), away, 10, 3);
          this.g.sfx('mutant_growl', { pitch: 1.3, volume: 0.7 });
        }
      } else this.target.set(GUARD.x, 0, GUARD.z);
    } else {
      // daytime: lie by the door, come greet the player when near
      const pd = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (this.think <= 0) {
        this.think = 2 + Math.random() * 2;
        const near = Math.hypot(p.x - GUARD.x, p.z - GUARD.z) < 9;
        if (near && pd > 2.2) this.target.set(p.x + (Math.random() - 0.5), 0, p.z + 1.4);
        else if (!near) this.target.set(GUARD.x + (Math.random() - 0.5) * 1.5, 0, GUARD.z + Math.random() * 1.5);
      }
      if (this.g.garden.isInsideHouse(this.target.x, this.target.z)) this.target.set(GUARD.x, 0, GUARD.z);
      this.sit = this.pos.distanceTo(this.target) < 0.4;
    }
    const to = this.target.clone().sub(this.pos).setY(0);
    const d = to.length();
    if (d > 0.35 && !this.scene) {
      const run = night || fast;
      speed = run ? 1 : Math.min(1, d / 3);
      const step = Math.min(d, dt * (run ? 7 : 3.2 + speed * 2));
      const nx = this.pos.x + (to.x / d) * step;
      const nz = this.pos.z + (to.z / d) * step;
      const r = this.g.garden.colliders.resolve(nx, nz, 0.35);
      this.pos.x = r.x;
      this.pos.z = r.z;
      this.yaw = Math.atan2(to.x, to.z);
    } else if (!night && !this.scene) {
      // face the player
      const want = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
      let dy = want - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * 3);
    }
    this.dog.root.position.copy(this.pos);
    this.dog.root.rotation.y = this.yaw;
    this.dog.update(dt, { speed: speed * (night || fast ? 1 : 0.6), sit: this.sit && !night && !fast, act });
  }

  serialize(): object {
    return { bones: this.bonesEaten };
  }
  restore(d: { bones?: number } | undefined): void {
    this.bonesEaten = d?.bones ?? 0;
  }

  /** Where Max stands on the minimap. */
  get markerPos(): { x: number; z: number } {
    return { x: this.pos.x, z: this.pos.z };
  }
}
