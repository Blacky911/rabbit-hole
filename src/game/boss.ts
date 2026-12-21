// The mutant rabbit boss: state machine AI with breed-specific traits.
import * as THREE from 'three';
import type { BreedData } from '../data/breeds';
import type { RabbitVisual } from '../entities/rabbits';
import type { Colliders } from '../world/colliders';
import type { Region } from '../world/garden';
import { decorateMutant, type MutantLook } from './mutations';

export type BossState = 'intro' | 'chase' | 'windup' | 'bite' | 'dash' | 'rear' | 'slam' | 'recover' | 'dodge' | 'stunned' | 'special' | 'dead';

export interface BossHooks {
  damagePlayer(amount: number, from: THREE.Vector3, knock: number): void;
  shake(a: number): void;
  sfx(name: string, opts?: { volume?: number; pitch?: number }): void;
  shockwave(x: number, z: number, r: number): void;
  telegraph(from: THREE.Vector3, to: THREE.Vector3, t: number): void;
  /** red warning disc on the ground (pounce target, earth clod landing) */
  marker(x: number, z: number, r: number, t: number): void;
  /** eye beam visual */
  beam(from: THREE.Vector3, to: THREE.Vector3): void;
  /** a clod of earth flying from → to in `t` s; hurts within `r` on landing */
  lob(from: THREE.Vector3, to: THREE.Vector3, t: number, dmg: number, r: number): void;
  /** frosty breath puff */
  breath(from: THREE.Vector3, dir: THREE.Vector3): void;
  /** frozen: slows her and chills her */
  chill(sec: number): void;
  /** summon small kits next to this enemy */
  summon(from: Boss, n: number): void;
  playerPos(): THREE.Vector3;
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
  /** breed-specific mutant look */
  readonly look: MutantLook;
  /** the medium ones that will burst into small ones */
  splits = false;
  private spCd: number;
  private sp: { target: THREE.Vector3; dir: THREE.Vector3; step: number; start: THREE.Vector3 } = { target: new THREE.Vector3(), dir: new THREE.Vector3(), step: 0, start: new THREE.Vector3() };
  private summoned = 0;
  /** cartoon squash (shovel): 1 = flat, springs back */
  private squashT = 0;
  private baseScale: THREE.Vector3 | null = null;
  private knock = new THREE.Vector3();
  private stuckT = 0;
  /** Survival: walk to this point (a fence gap, the hutch, the forest) instead of hunting the player */
  raid: THREE.Vector3 | null = null;
  /** distance from `raid` that counts as being there */
  raidReach = 1;
  /** called every frame while raiding; `there` = at the raid point (gnawing) */
  onRaid: ((b: Boss, dt: number, there: boolean) => void) | null = null;
  private gnawT = 0;
  /** may move outside the fenced garden (survival: it comes from the forest) */
  roam = false;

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
    this.look = decorateMutant(vis, breed.id);
    this.spCd = tier === 0 ? 5 + Math.random() * 2 : 4 + Math.random() * 4;
  }

  /** flattened by a shovel: squashes like a pancake and springs back after a few seconds */
  squash(): void {
    if (!this.baseScale) this.baseScale = this.vis.root.scale.clone();
    this.squashT = 1;
    if (this.alive) {
      // flat as a pancake: no moving, no attacking (a special attack in progress is cancelled) until it springs back
      if (this.state === 'special') {
        this.hop = 0;
        this.look.charge(false);
      }
      this.state = 'stunned';
      this.t = 0;
    }
  }

  /** max HP of one enemy of the given tier (also used to precompute the whole brood's HP bar) */
  static hpFor(breed: BreedData, boost: number, tier: Tier): number {
    const hpMul = breed.boss.hp;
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
    const r = this.col.resolve(nx, nz, this.radius * 0.8, true, !this.roam);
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
    this.spCd -= dt;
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
        if (this.raid) {
          speedAnim = this.raidStep(dt);
          break;
        }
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
        if (this.tier < 2 && this.spCd <= 0 && this.wantSpecial(dist)) {
          this.startSpecial(player);
        } else if (dist < reach && this.biteCd <= 0) {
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
        if (this.t > 1.1 && this.squashT <= 0) {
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
      case 'special':
        speedAnim = this.special(dt, player, dist, dir);
        break;
      case 'dead':
        break;
    }
    this.vis.root.position.set(this.pos.x, this.hop, this.pos.z);
    this.vis.root.rotation.y = this.yaw;
    this.vis.update(dt, { speed: speedAnim });
    this.look.update(dt);
    // squash & stretch
    if (this.baseScale) {
      if (this.squashT > 0) this.squashT = Math.max(0, this.squashT - dt / 2.6);
      const q = this.squashT;
      // flat for a moment, then wobbles back up
      const k = q > 0.75 ? 1 : (q / 0.75) * (1 + Math.sin((1 - q) * 22) * 0.25 * (1 - q));
      const b = this.baseScale;
      this.vis.root.scale.set(b.x * (1 + 0.55 * k), b.y * Math.max(0.2, 1 - 0.72 * k), b.z * (1 + 0.55 * k));
    }
  }

  /** Survival raid: go to `raid`, then gnaw there (the controller decides what gets damaged) */
  private raidStep(dt: number): number {
    const tgt = this.raid!;
    const to = tgt.clone().sub(this.pos).setY(0);
    const d = to.length();
    const there = d <= this.raidReach;
    let anim = 0;
    if (!there) {
      this.face(tgt, dt);
      let dir = to.divideScalar(Math.max(d, 0.001));
      if (this.stuckT > 0.6) dir = new THREE.Vector3(-dir.z, 0, dir.x);
      this.moveTowards(dir, this.speed, dt);
      anim = Math.min(1, this.speed / 5);
      this.gnawT = 0.3;
    } else {
      this.face(tgt, dt, 3);
      this.gnawT -= dt;
      if (this.gnawT <= 0) {
        this.gnawT = 0.75 + Math.random() * 0.4;
        this.vis.play('lunge');
        this.hooks.sfx('mutant_bite', { volume: 0.55, pitch: 0.8 + this.tier * 0.25 });
      }
    }
    this.onRaid?.(this, dt, there);
    return anim;
  }

  /** move to a point at once (survival: breaking through the fence) */
  teleport(x: number, z: number): void {
    this.pos.set(x, 0, z);
    this.stuckT = 0;
  }

  // ------------------------------------------------------------------ breed-specific special attacks
  /** height of a pounce */
  private hop = 0;

  private wantSpecial(dist: number): boolean {
    switch (this.breed.id) {
      case 'hyla':
      case 'cal':
        return dist < this.radius + 2.2;
      case 'nzw':
        return dist > 4 && dist < 14;
      case 'bo':
        return dist < this.radius + 3.5;
      case 'mb':
        return dist < 7;
      case 'cs':
        return dist > 3.5 && dist < 11;
      case 'bf':
        return dist > 5 && dist < 16;
      case 'vb':
        return dist < 6.5;
      case 'ca':
        return this.tier === 0 && this.summoned < 2 && this.hp < this.maxHp * (this.summoned === 0 ? 0.7 : 0.35);
    }
  }

  private startSpecial(player: THREE.Vector3): void {
    this.state = 'special';
    this.t = 0;
    this.sp.step = 0;
    this.sp.start.copy(this.pos);
    this.sp.target.copy(player);
    this.sp.dir.copy(player).sub(this.pos).setY(0).normalize();
    this.look.charge(true);
    const id = this.breed.id;
    if (id === 'nzw') {
      const to = this.pos.clone().addScaledVector(this.sp.dir, 15);
      this.hooks.telegraph(this.pos.clone(), to, 0.9);
      this.hooks.sfx('mutant_growl', { pitch: 1.5, volume: 1 });
    } else if (id === 'cs') {
      this.hooks.marker(player.x, player.z, 2.2, 0.95);
      this.hooks.sfx('mutant_growl', { pitch: 1.3 });
      this.vis.play('lunge');
    } else if (id === 'bo' || id === 'mb' || id === 'bf') this.vis.play('stomp');
    else if (id === 'vb') this.hooks.sfx('mutant_growl', { pitch: 0.6, volume: 1 });
    else if (id === 'ca') {
      this.vis.play('roar');
      this.hooks.sfx('mutant_roar', { pitch: 1.2, volume: 1 });
    } else this.hooks.sfx('mutant_growl', { pitch: 1.1 });
  }

  private endSpecial(cd: number): void {
    this.state = 'recover';
    this.t = 0;
    this.hop = 0;
    this.spCd = cd * this.cdMul * (this.tier === 1 ? 1.6 : 1);
    this.look.charge(false);
  }

  private facing(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /** returns the run-animation speed */
  private special(dt: number, player: THREE.Vector3, dist: number, dir: THREE.Vector3): number {
    const H = this.hooks;
    const t = this.t;
    const dm = this.dmgMul;
    const reach = this.radius + 1.0;
    switch (this.breed.id) {
      case 'hyla': {
        // frenzy: three quick lunging bites
        this.face(player, dt, 12);
        const at = [0.15, 0.45, 0.75];
        if (this.sp.step < 3 && t >= at[this.sp.step]) {
          this.sp.step++;
          this.vis.play('lunge');
          H.sfx('mutant_bite', { pitch: 1 + this.sp.step * 0.1 });
          if (dist < reach + 0.6) H.damagePlayer(11 * dm, this.pos, 0.6);
        }
        this.moveTowards(dir, 4.5, dt);
        if (t > 1.05) this.endSpecial(6);
        return 1;
      }
      case 'nzw': {
        // red glare: locks the direction, then an eye beam along it
        if (t < 0.9) this.face(this.pos.clone().add(this.sp.dir), dt, 10);
        else if (this.sp.step === 0) {
          this.sp.step = 1;
          const from = this.pos.clone().setY(this.radius * 1.3);
          const to = this.pos.clone().addScaledVector(this.sp.dir, 15).setY(0.9);
          H.beam(from, to);
          H.sfx('mutant_roar', { pitch: 1.6, volume: 0.8 });
          H.shake(0.3);
          // distance of the player to the beam segment
          const a = this.pos.clone().setY(0);
          const ab = this.sp.dir.clone().multiplyScalar(15);
          const ap = player.clone().setY(0).sub(a);
          const u = THREE.MathUtils.clamp(ap.dot(ab) / ab.lengthSq(), 0, 1);
          const d = ap.sub(ab.multiplyScalar(u)).length();
          if (d < 1.0) H.damagePlayer(26 * dm, this.pos, 1.2);
        }
        if (t > 1.3) this.endSpecial(7);
        return 0;
      }
      case 'cal': {
        // crouch, then spin with the spikes out
        if (t > 0.35 && t < 1.0) {
          this.yaw += dt * 20;
          if (this.sp.step === 0 && dist < this.radius + 2.0) {
            this.sp.step = 1;
            H.damagePlayer(20 * dm, this.pos, 2);
          }
          if (Math.random() < dt * 10) H.sfx('swing', { pitch: 0.6 });
        }
        if (t > 1.15) this.endSpecial(6);
        return 0;
      }
      case 'bo': {
        // rears up and slams the armoured ears down in front of it
        this.face(player, dt, t < 0.4 ? 6 : 0);
        if (t >= 0.6 && this.sp.step === 0) {
          this.sp.step = 1;
          const p = this.pos.clone().addScaledVector(this.facing(), this.radius + 1.6);
          H.shockwave(p.x, p.z, 2.8);
          H.sfx('mutant_stomp', { volume: 1, pitch: 0.8 });
          H.shake(0.6);
          if (Math.hypot(player.x - p.x, player.z - p.z) < 2.8) H.damagePlayer(28 * dm, p, 2);
        }
        if (t > 1.15) this.endSpecial(7);
        return 0;
      }
      case 'mb': {
        // earthquake: three stomps, each ring wider
        const at = [0.45, 1.05, 1.65];
        if (this.sp.step < 3 && t >= at[this.sp.step]) {
          const r = 3 + this.sp.step * 1.8;
          this.sp.step++;
          this.vis.play('stomp');
          H.shockwave(this.pos.x, this.pos.z, r);
          H.sfx('mutant_stomp', { volume: 1, pitch: 1 - this.sp.step * 0.1 });
          H.shake(0.5);
          if (dist < r && dist > r - 2.2) H.damagePlayer(13 * dm, this.pos, 1.2);
        }
        if (t > 2.0) this.endSpecial(9);
        return 0;
      }
      case 'cs': {
        // pounce: leaps high and lands where she stood
        const T0 = 0.25;
        const T1 = 0.95;
        if (t < T0) this.face(this.sp.target, dt, 10);
        else if (t < T1) {
          const u = (t - T0) / (T1 - T0);
          this.pos.lerpVectors(this.sp.start, this.sp.target, u);
          this.hop = Math.sin(u * Math.PI) * 3.2;
        } else if (this.sp.step === 0) {
          this.sp.step = 1;
          this.hop = 0;
          H.shockwave(this.pos.x, this.pos.z, 2.2);
          H.sfx('mutant_stomp', { pitch: 1.2 });
          H.shake(0.45);
          if (dist < 2.2) H.damagePlayer(24 * dm, this.pos, 1.6);
        }
        if (t > 1.3) this.endSpecial(6);
        return t > T0 && t < T1 ? 1 : 0;
      }
      case 'bf': {
        // digs in and hurls three clods of earth at her (watch the red discs)
        this.face(player, dt, 8);
        const at = [0.6, 0.85, 1.1];
        if (this.sp.step < 3 && t >= at[this.sp.step]) {
          this.sp.step++;
          const to = player.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 2.2));
          to.y = 0;
          const from = this.pos.clone().addScaledVector(this.facing(), this.radius).setY(this.radius);
          H.lob(from, to, 0.95, 14 * dm, 1.2);
          H.sfx('swing', { pitch: 0.5, volume: 0.8 });
        }
        if (t > 1.4) this.endSpecial(6);
        return 0;
      }
      case 'vb': {
        // freezing breath in a cone, slowly tracking her
        if (t > 0.5 && t < 2.0) {
          this.face(player, dt, 1.6);
          const f = this.facing();
          const mouth = this.pos.clone().addScaledVector(f, this.radius * 1.1).setY(this.radius * 1.1);
          if (Math.random() < dt * 30) H.breath(mouth, f);
          const ang = Math.acos(THREE.MathUtils.clamp(dir.dot(f), -1, 1));
          if (dist < 7 && ang < 0.5) {
            H.chill(2.5);
            H.damagePlayer(9 * dm, this.pos, 0.15);
          }
        } else this.face(player, dt, 5);
        if (t > 2.2) this.endSpecial(8);
        return 0;
      }
      case 'ca': {
        // roars, the brood sacs on its back burst – kits pour out
        if (t >= 1.0 && this.sp.step === 0) {
          this.sp.step = 1;
          this.summoned++;
          this.look.burst?.();
          H.summon(this, 2);
          H.shake(0.5);
        }
        if (t > 1.4) this.endSpecial(3);
        return 0;
      }
    }
  }
}
