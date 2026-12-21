// The ladder on the house's east gable: climb onto the roof, walk along it (sloped floor), sit on the
// ridge and enjoy the view, pull an old antenna cable (rope) off the chimney, climb back down – or jump.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS } from '../data/items';
import { Colliders } from '../world/colliders';
import { LAYOUT } from '../world/garden';
import { box, cyl, group } from '../world/lowpoly';
import type { Game } from './game';

const H = LAYOUT.house;

export class Roof {
  /** colliders used while she walks on the roof (the chimney, the antenna) */
  readonly col = new Colliders();
  private climb: { t: number; up: boolean; from: THREE.Vector3; mid: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private sitT = -1;
  private cable: THREE.Object3D;

  constructor(private g: Game) {
    const G = g.garden;
    const Ld = G.ladder;
    // chimney (local -3.2, -1.5, 0.8 × 0.8) and a TV antenna on its side
    const cx = H.x - 3.2;
    const cz = H.z - 1.5;
    this.col.addBox(cx, cz, 0.8, 0.8);
    const ant = group(
      cyl(0.025, 0.025, 1.4, '#8a8f93', 5, { y: 0.7 }),
      box(0.9, 0.03, 0.03, '#8a8f93', { y: 1.2 }),
      box(0.6, 0.03, 0.03, '#8a8f93', { y: 1.0 }),
      box(0.03, 0.03, 0.5, '#8a8f93', { y: 1.1, x: 0.4 }),
    );
    ant.position.set(cx + 0.45, 5.3, cz);
    g.scene.add(ant);
    // coil of old antenna cable lying on the roof at the chimney (a find: rope)
    this.cable = group(...[0, 1, 2].map((k) => new THREE.Mesh(new THREE.TorusGeometry(0.14 - k * 0.02, 0.018, 5, 12), new THREE.MeshStandardMaterial({ color: '#2a2a2a' }))));
    this.cable.children.forEach((c, k) => {
      c.rotation.x = Math.PI / 2;
      c.position.y = k * 0.03;
    });
    const cableZ = cz + 1.0;
    this.cable.position.set(cx + 0.2, G.roofY(cx, cableZ)! + 0.02, cableZ);
    this.cable.rotation.x = 0.4;
    g.scene.add(this.cable);

    const p = () => g.player;
    g.interactables.push({
      x: Ld.footX + 0.55,
      z: Ld.z,
      radius: 1.2,
      label: () => L('Vylézt po žebříku na střechu', 'Climb the ladder onto the roof'),
      enabled: () => this.allowed() && !this.climb,
      act: () => this.startClimb(true),
    });
    g.interactables.push({
      x: Ld.topX - 0.75,
      z: Ld.z,
      y: G.roofY(Ld.topX - 0.75, Ld.z)!,
      radius: 1.1,
      label: () => L('Slézt po žebříku dolů', 'Climb down the ladder'),
      enabled: () => !this.climb,
      act: () => this.startClimb(false),
    });
    g.interactables.push({
      x: cx + 0.2,
      z: cableZ,
      y: G.roofY(cx, cableZ)!,
      radius: 1.2,
      label: () => `${L('Sebrat', 'Take')}: ${L('starý anténní kabel', 'old antenna cable')}`,
      enabled: () => !g.gear.found.roofCable,
      act: () => {
        const n = g.state.inventory.add('rope', 2);
        if (n <= 0) return;
        g.gear.found.roofCable = true;
        this.cable.visible = false;
        g.sfx('pickup');
        events.emit('toast', { text: `+${n}× ${t(ITEMS.rope.name)} ${L('(anténní kabel – poslouží jako provaz)', '(antenna cable – works as rope)')}`, kind: 'good' });
      },
    });
    // the ridge: sit and look over the garden
    const rx = H.x + 2;
    g.interactables.push({
      x: rx,
      z: H.z,
      y: G.roofY(rx, H.z)!,
      radius: 1.4,
      label: () => L('Posadit se na hřeben a kochat se', 'Sit on the ridge and enjoy the view'),
      enabled: () => this.sitT < 0 && !this.climb,
      act: () => this.sit(rx),
    });
    p().onHardLanding = (v) => {
      if (v < 9) return;
      g.sfx('player_hurt', { volume: 0.6 });
      g.shake(0.35);
      if (v >= 9) g.achievements.unlock('fall');
      events.emit('toast', { text: L('Au! Ze střechy se radši slézá po žebříku.', 'Ouch! Better use the ladder next time.'), kind: 'bad' });
    };
  }

  /** a peaceful daytime thing – not at night with a mutant around */
  private allowed(): boolean {
    return this.g.state.phase !== 'boss' && !this.g.combat.active;
  }

  syncFinds(): void {
    this.cable.visible = !this.g.gear.found.roofCable;
  }

  /** she is up there (walking on the roof) */
  get onRoof(): boolean {
    return this.g.player.pos.y > 2.2 && this.g.garden.roofY(this.g.player.pos.x, this.g.player.pos.z) !== null;
  }

  private startClimb(up: boolean): void {
    const G = this.g.garden;
    const Ld = G.ladder;
    const pl = this.g.player;
    const foot = new THREE.Vector3(Ld.footX + 0.4, 0, Ld.z);
    const top = new THREE.Vector3(Ld.topX + 0.2, Ld.topY - 0.05, Ld.z);
    const roofX = Ld.topX - 0.75;
    const onRoof = new THREE.Vector3(roofX, G.roofY(roofX, Ld.z)!, Ld.z);
    this.climb = up ? { t: 0, up, from: foot, mid: top, to: onRoof } : { t: 0, up, from: onRoof, mid: top, to: foot };
    pl.frozen = true;
    pl.scripted = true;
    pl.vel.set(0, 0, 0);
    pl.yaw = -Math.PI / 2; // facing the wall (west)
    pl.startAct('climb');
    this.g.combat.hideHeld(true);
    this.g.sfx('step_wood', { volume: 0.5 });
  }

  private sit(rx: number): void {
    const pl = this.g.player;
    pl.frozen = true;
    pl.pos.set(rx, this.g.garden.roofY(rx, H.z)! - 0.12, H.z);
    pl.yaw = 0; // looking south over the garden
    pl.scripted = true;
    pl.seated = true;
    pl.startAct('sit');
    this.g.combat.hideHeld(true);
    this.sitT = 0;
    this.g.rig.yaw = Math.PI;
    this.g.achievements.unlock('roof');
    events.emit('toast', { text: L('Odsud je vidět celá zahrada – králíkárna, sad, jezírko… a Max u boudy. Chvilka klidu.', 'You can see the whole garden from here – the hutch, the orchard, the pond… and Max by his doghouse. A moment of peace.'), kind: 'good' });
    this.g.combat.hp = Math.min(this.g.combat.maxHp, this.g.combat.hp + 15);
    this.g.combat.refreshHud();
  }

  update(dt: number): void {
    if (this.sitT >= 0) {
      this.sitT += dt;
      const pl = this.g.player;
      if (this.sitT > 4.5 || !this.allowed()) {
        pl.seated = false;
        pl.act = 'none';
        pl.frozen = false;
        pl.scripted = false;
        pl.pos.y += 0.12;
        this.sitT = -1;
        this.g.combat.hideHeld(false);
      }
    }
    const c = this.climb;
    if (!c) return;
    const pl = this.g.player;
    c.t += dt;
    // ladder part ~1.8 s, the step on / off the roof 0.4 s
    const ladderT = 1.8;
    const stepT = 0.4;
    if (c.up) {
      if (c.t < ladderT) pl.pos.lerpVectors(c.from, c.mid, c.t / ladderT);
      else pl.pos.lerpVectors(c.mid, c.to, Math.min(1, (c.t - ladderT) / stepT));
    } else {
      if (c.t < stepT) pl.pos.lerpVectors(c.from, c.mid, c.t / stepT);
      else pl.pos.lerpVectors(c.mid, c.to, Math.min(1, (c.t - stepT) / ladderT));
    }
    pl.yaw = -Math.PI / 2;
    if (Math.random() < dt * 3) this.g.sfx('step_wood', { volume: 0.3, pitch: 1.2 });
    if (c.t >= ladderT + stepT) {
      pl.pos.copy(c.to);
      pl.act = 'none';
      pl.frozen = false;
      pl.scripted = false;
      this.climb = null;
      this.g.combat.hideHeld(false);
      if (c.up) events.emit('toast', { text: L('Jsi na střeše! Opatrně – z okraje se dá spadnout.', 'You are on the roof! Careful – you can fall off the edge.'), kind: 'info' });
    }
  }
}
