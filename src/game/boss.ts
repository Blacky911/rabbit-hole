// The mutant rabbit boss: state machine AI with breed-specific traits.
import * as THREE from 'three';
import type { BreedData } from '../data/breeds';
import type { RabbitVisual } from '../entities/rabbits';
import type { Colliders } from '../world/colliders';
import type { Region } from '../world/garden';

export type BossState = 'intro' | 'chase' | 'windup' | 'bite' | 'dash' | 'rear' | 'slam' | 'recover' | 'dodge' | 'stunned' | 'dead';

export interface BossHooks {
  damagePlayer(amount: number, from: THREE.Vector3, knock: number): void;
  shake(a: number): void;
  sfx(name: string, opts?: { volume?: number; pitch?: number }): void;
  shockwave(x: number, z: number, r: number): void;
  telegraph(from: THREE.Vector3, to: THREE.Vector3, t: number): void;
}

/** 0 = giant, 1 = medium (after the first split), 2 = small */
export type Tier = 0 | 1 | 2;

/** Realistic-ish hit points per tier (before breed modifier). */
export const TIER_HP: Record<Tier, number> = { 0: 400, 1: 120, 2: 40 };
/** Damage multipliers per tier (bite 18 / 12 / 7 etc.). */
const TIER_DMG: Record<Tier, number> = { 0: 1, 1: 0.65, 2: 0.4 };
/** Visual root scale per tier (on top of the 2.6× mutation scale). */
export const TIER_SCALE: Record<Tier, number> = { 0: 1.7, 1: 0.95, 2: 0.55 };

export class Boss {
  pos = new THREE.Vector3();
  yaw = 0;
  hp: number;
  readonly maxHp: number;
  state: BossState = 'intro';
  private t = 0;
  private biteCd = 0;
  private dashCd = 3;
  private stompCd = 5;
  private dashDir = new THREE.Vector3();
  private hitDone = false;
  private speed: number;
  private dmgMul: number;
  /** received-damage multiplier (armour) */
  readonly armor: number;
  private cdMul: number;
  private dodgeChance: number;
  private stompR: number;
  enraged = false;
  private knock = new THREE.Vector3();
  private stuckT = 0;

  constructor(
    readonly vis: RabbitVisual,
    readonly breed: BreedData,
    /** 0..1 how much BunnyBoost was eaten (scales strength) */
    boost: number,
    private col: Colliders,
    private noGo: Region,
    private hooks: BossHooks,
    readonly tier: Tier = 0,
  ) {
    const b = breed.boss;
    this.maxHp = Boss.hpFor(breed, boost, tier);
    this.hp = this.maxHp;
    this.speed = (tier === 0 ? 4.2 : tier === 1 ? 5.0 : 6.2) * b.speed;
    this.dmgMul = b.damage * (1 + boost * 0.2) * TIER_DMG[tier];
    if (tier > 0) {
      this.dashCd = 2 + Math.random() * 2;
      this.stompCd = tier === 1 ? 6 : 999;
    }
    this.armor = breed.id === 'bo' ? 0.8 : 1;
    this.cdMul = breed.id === 'hyla' ? 0.72 : 1;
    this.dodgeChance = breed.id === 'cs' ? 0.35 : 0.08;
    this.stompR = breed.id === 'mb' ? 5.2 : 3.6;
  }

  /** max HP of one enemy of the given tier (also used to precompute the whole brood's HP bar) */
  static hpFor(breed: BreedData, boost: number, tier: Tier): number {
    const hpMul = Math.min(1.35, Math.max(0.9, breed.boss.hp));
    return Math.round(TIER_HP[tier] * hpMul * (1 + boost * 0.25));
  }

  get radius(): number {
    return Math.max(0.6, this.vis.radius() * this.vis.root.scale.x);
  }

  /** called once when hp reaches 0 */
  onDeath: ((b: Boss) => void) | null = null;

  get alive(): boolean {
    return this.state !== 'dead';
  }

  /** Push the enemy (e.g. when it is spawned out of a burst). */
  takeKnock(dir: THREE.Vector3, force: number): void {
    this.knock.addScaledVector(dir.clone().setY(0).normalize(), force);
  }

  /** Full heal and back on its feet (retry). */
  revive(): void {
    this.hp = this.maxHp;
    this.state = 'chase';
    this.t = 0;
    this.vis.play('roar');
  }

  /** Called by combat when the player starts an attack nearby – agile breeds may hop aside. */
  maybeDodge(player: THREE.Vector3): boolean {
    if (!['chase', 'recover'].includes(this.state) || Math.random() > this.dodgeChance) return false;
    const away = this.pos.clone().sub(player).setY(0).normalize();
    const side = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
    this.dashDir.copy(side.add(away.multiplyScalar(0.4)).normalize());
    this.state = 'dodge';
    this.t = 0;
    this.vis.play('lunge');
    return true;
  }

  takeHit(amount: number, from: THREE.Vector3, knock: number): number {
    if (!this.alive || this.state === 'intro') return 0;
    const dmg = amount * this.armor;
    this.hp = Math.max(0, this.hp - dmg);
    const dir = this.pos.clone().sub(from).setY(0).normalize();
    this.knock.addScaledVector(dir, knock * 2.2);
    if (this.hp <= 0) {
      this.state = 'dead';
      this.vis.play('die');
      this.hooks.sfx('mutant_roar', { pitch: 0.6 + this.tier * 0.35, volume: 1 });
      this.onDeath?.(this);
      return dmg;
    }
    if (knock > (this.tier === 0 ? 1.5 : 0.7) && this.state !== 'slam') {
      this.state = 'stunned';
      this.t = 0;
    }
    if (Math.random() < 0.3 || knock > 1) this.vis.play('hit');
    if (!this.enraged && this.tier === 0 && this.hp < this.maxHp * 0.4) {
      this.enraged = true;
      this.speed *= 1.25;
      this.cdMul *= 0.8;
      this.vis.play('roar');
      this.hooks.sfx('mutant_roar', { volume: 1 });
      this.hooks.shake(0.5);
    }
    return dmg;
  }

  private moveTowards(dir: THREE.Vector3, speed: number, dt: number): void {
    const nx = this.pos.x + dir.x * speed * dt;
    const nz = this.pos.z + dir.z * speed * dt;
    const before = this.pos.clone();
    const r = this.col.resolve(nx, nz, this.radius * 0.8, true);
    // keep out of the house (too big for the door)
    const h = this.noGo;
    const m = this.radius * 0.8;
    if (r.x > h.x1 - m && r.x < h.x2 + m && r.z > h.z1 - m && r.z < h.z2 + m) {
      const dx1 = r.x - (h.x1 - m);
      const dx2 = h.x2 + m - r.x;
      const dz1 = r.z - (h.z1 - m);
      const dz2 = h.z2 + m - r.z;
      const mn = Math.min(dx1, dx2, dz1, dz2);
      if (mn === dx1) r.x = h.x1 - m;
      else if (mn === dx2) r.x = h.x2 + m;
      else if (mn === dz1) r.z = h.z1 - m;
      else r.z = h.z2 + m;
    }
    this.pos.x = r.x;
    this.pos.z = r.z;
    const moved = before.distanceTo(this.pos);
    this.stuckT = moved < speed * dt * 0.2 && speed > 0.5 ? this.stuckT + dt : 0;
  }

  private face(target: THREE.Vector3, dt: number, rate = 6): void {
    const want = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * rate);
  }

  update(dt: number, player: THREE.Vector3, playerAlive: boolean): void {
    this.t += dt;
    this.biteCd -= dt;
    this.dashCd -= dt;
    this.stompCd -= dt;
    // knockback decay
    if (this.knock.lengthSq() > 0.001) {
      this.moveTowards(this.knock.clone().normalize(), this.knock.length(), dt);
      this.knock.multiplyScalar(Math.max(0, 1 - dt * 6));
    }
    const toP = player.clone().sub(this.pos).setY(0);
    const dist = toP.length();
    const dir = dist > 0.001 ? toP.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);
    const reach = this.radius + (this.tier === 2 ? 0.7 : 1.0);
    let speedAnim = 0;

    switch (this.state) {
      case 'intro':
        if (this.t > (this.tier === 0 ? 3.2 : 0.6)) this.state = 'chase';
        this.face(player, dt, 2);
        break;
      case 'chase': {
        if (!playerAlive) {
          speedAnim = 0;
          break;
        }
        this.face(player, dt);
        if (dist > reach * 0.9) {
          let d = dir;
          if (this.stuckT > 0.6) d = new THREE.Vector3(-dir.z, 0, dir.x); // sidestep obstacles
          this.moveTowards(d, this.speed, dt);
          speedAnim = Math.min(1, this.speed / 5);
        }
        if (dist < reach && this.biteCd <= 0) {
          this.state = 'windup';
          this.t = 0;
          this.hooks.sfx('mutant_growl', { pitch: 1.2 });
        } else if (this.tier === 0 && dist < this.stompR * 0.9 && this.stompCd <= 0) {
          this.state = 'rear';
          this.t = 0;
          this.vis.play('stomp');
        } else if (this.tier < 2 && dist > 5 && dist < 16 && this.dashCd <= 0) {
          this.state = 'windup';
          this.t = -0.5; // longer telegraph for the dash
          this.dashDir.copy(dir);
          this.hooks.telegraph(this.pos.clone(), this.pos.clone().addScaledVector(dir, Math.min(dist + 3, 16)), 0.85);
          this.hooks.sfx('mutant_growl', { pitch: 0.8, volume: 1 });
        }
        break;
      }
      case 'windup':
        if (this.t < 0) {
          // dash telegraph: lock direction, crouch
          this.face(this.pos.clone().add(this.dashDir), dt, 10);
          if (this.t >= -0.02) {
            this.state = 'dash';
            this.t = 0;
            this.hitDone = false;
            this.vis.play('lunge');
            this.hooks.sfx('mutant_roar', { pitch: 1.3, volume: 0.7 });
          }
        } else {
          this.face(player, dt, 10);
          if (this.t > 0.32 * this.cdMul + 0.08) {
            this.state = 'bite';
            this.t = 0;
            this.hitDone = false;
            this.vis.play('lunge');
            this.hooks.sfx('mutant_bite');
          }
        }
        break;
      case 'bite':
        this.moveTowards(dir, 3, dt);
        if (!this.hitDone && this.t > 0.12) {
          this.hitDone = true;
          const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(dir.x, dir.z) - this.yaw), Math.cos(Math.atan2(dir.x, dir.z) - this.yaw)));
          if (dist < reach + 0.4 && ang < 1.0) this.hooks.damagePlayer(18 * this.dmgMul, this.pos, this.tier === 2 ? 0.4 : 1);
        }
        if (this.t > 0.45) {
          this.state = 'recover';
          this.t = 0;
          this.biteCd = 1.1 * this.cdMul;
        }
        break;
      case 'dash':
        this.moveTowards(this.dashDir, this.speed * 3.4, dt);
        speedAnim = 1;
        if (!this.hitDone && dist < this.radius + 0.7) {
          this.hitDone = true;
          this.hooks.damagePlayer(20 * this.dmgMul, this.pos, 2.2 - this.tier * 0.8);
        }
        if (this.t > 0.55 || this.stuckT > 0.15) {
          if (this.stuckT > 0.15) {
            this.hooks.shake(0.4);
            this.hooks.sfx('mutant_stomp', { pitch: 1.3 });
            this.state = 'stunned';
          } else this.state = 'recover';
          this.t = 0;
          this.dashCd = 5 * this.cdMul;
        }
        break;
      case 'rear':
        if (this.t > 0.55) {
          this.state = 'slam';
          this.t = 0;
          this.hooks.sfx('mutant_stomp', { volume: 1 });
          this.hooks.shake(0.7);
          this.hooks.shockwave(this.pos.x, this.pos.z, this.stompR);
          if (dist < this.stompR) this.hooks.damagePlayer(22 * this.dmgMul * (1 - (dist / this.stompR) * 0.5), this.pos, 1.8);
        }
        break;
      case 'slam':
        if (this.t > 0.5) {
          this.state = 'recover';
          this.t = 0;
          this.stompCd = (this.breed.id === 'mb' ? 4.5 : 7) * this.cdMul;
        }
        break;
      case 'dodge':
        this.moveTowards(this.dashDir, 9, dt);
        speedAnim = 1;
        if (this.t > 0.28) {
          this.state = 'chase';
          this.t = 0;
        }
        break;
      case 'stunned':
        if (this.t > 1.1) {
          this.state = 'chase';
          this.t = 0;
        }
        break;
      case 'recover':
        this.face(player, dt, 4);
        if (this.t > 0.45 * this.cdMul) {
          this.state = 'chase';
          this.t = 0;
          if (Math.random() < 0.15) {
            this.vis.play('roar');
            this.hooks.sfx('mutant_growl');
          }
        }
        break;
      case 'dead':
        break;
    }
    this.vis.root.position.set(this.pos.x, 0, this.pos.z);
    this.vis.root.rotation.y = this.yaw;
    this.vis.update(dt, { speed: speedAnim });
  }
}
