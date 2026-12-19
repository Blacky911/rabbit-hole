// Max the rottweiler: lives in a doghouse by the porch, guards the house entrance against rabbits,
// lets the player in, can be petted, and fights off the mutant if it comes near the door.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { createDog, type DogRig } from '../entities/dog';
import { LAYOUT } from '../world/garden';
import { box, group } from '../world/lowpoly';
import type { Game } from './game';

const HOUSE_DOOR = { x: LAYOUT.house.x, z: LAYOUT.house.z + 5.8 };
const DOGHOUSE = { x: LAYOUT.house.x - 4.6, z: LAYOUT.house.z + 8.0 };
const GUARD = { x: LAYOUT.house.x - 1.6, z: LAYOUT.house.z + 7.0 };

export class Max {
  readonly dog: DogRig;
  pos = new THREE.Vector3(GUARD.x, 0, GUARD.z);
  yaw = 0;
  private target = new THREE.Vector3(GUARD.x, 0, GUARD.z);
  private think = 0;
  private barkCd = 0;
  private biteCd = 0;
  private petCd = 0;
  sit = true;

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
      label: () => L('Pohladit Maxe', 'Pet Max'),
      enabled: () => g.state.phase !== 'boss',
      act: () => this.pet(),
    });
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

  private pet(): void {
    if (this.petCd > 0) return;
    this.petCd = 1.5;
    this.dog.happy();
    this.g.sfx('dog_bark', { volume: 0.6, pitch: 1.2 });
    setTimeout(() => this.g.sfx('dog_whine', { volume: 0.6 }), 500);
    // the player crouches a bit and pets him
    const p = this.g.player;
    p.yaw = Math.atan2(this.pos.x - p.pos.x, this.pos.z - p.pos.z);
    p.swing = 0.25;
    setTimeout(() => (p.swing = -1), 400);
    this.hearts(6);
    const lines = [
      L('Max spokojeně vrtí pahýlem ocasu. Hodný pes!', 'Max happily wags his stubby tail. Good boy!'),
      L('Max ti olízl ruku. Hlídá dům – králíci dovnitř nesmí.', 'Max licks your hand. He guards the house – no rabbits allowed inside.'),
      L('Max se převalil na záda. Drbání na břiše je povinné.', 'Max rolls onto his back. Belly rubs are mandatory.'),
    ];
    events.emit('toast', { text: `🐕 ${lines[Math.floor(Math.random() * lines.length)]}`, kind: 'good' });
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
    this.petCd -= dt;
    const p = this.g.player.pos;
    const door = new THREE.Vector3(HOUSE_DOOR.x, 0, HOUSE_DOOR.z);
    const boss = this.g.combat.alive.sort((a, b) => a.pos.distanceTo(door) - b.pos.distanceTo(door))[0];
    let speed = 0;
    const night = this.g.state.phase === 'boss' && !!boss;
    if (night && boss) {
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
          boss.takeHit(15, boss.pos.clone().sub(away), 2.0);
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
    if (d > 0.35) {
      speed = night ? 1 : Math.min(1, d / 3);
      const step = Math.min(d, dt * (night ? 7.5 : 3.2 + speed * 2));
      const nx = this.pos.x + (to.x / d) * step;
      const nz = this.pos.z + (to.z / d) * step;
      const r = this.g.garden.colliders.resolve(nx, nz, 0.35);
      this.pos.x = r.x;
      this.pos.z = r.z;
      this.yaw = Math.atan2(to.x, to.z);
    } else if (!night) {
      // face the player
      const want = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
      let dy = want - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * 3);
    }
    this.dog.root.position.copy(this.pos);
    this.dog.root.rotation.y = this.yaw;
    this.dog.update(dt, { speed: speed * (night ? 1 : 0.6), sit: this.sit && !night });
  }

  /** Where Max stands on the minimap. */
  get markerPos(): { x: number; z: number } {
    return { x: this.pos.x, z: this.pos.z };
  }
}
