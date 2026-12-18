// The player character: a procedurally built low-poly young woman + movement controller.
import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Colliders } from '../world/colliders';
import { ball, box, cyl, mat } from '../world/lowpoly';

const SKIN = '#e2b393';
const HAIR = '#3a2316';
const SHIRT = '#2b2e38';
const JEANS = '#3f5f8a';
const BOOTS = '#4a3324';

/** Front/back T-shirt print: tornado logo + PAJONADO. */
function shirtPrint(back: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  // tornado funnel: stacked ellipses getting smaller and drifting sideways
  g.strokeStyle = '#7fe0ff';
  g.lineCap = 'round';
  const top = back ? 30 : 20;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const w = 90 * (1 - t) + 10;
    const y = top + i * 15;
    const x = 128 + Math.sin(t * 3.2) * 18 * t;
    g.lineWidth = 7 - t * 3;
    g.beginPath();
    g.ellipse(x, y, w, 7 + 3 * (1 - t), 0, Math.PI * 0.05, Math.PI * 1.95);
    g.stroke();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 40px Arial Black, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('PAJONADO', 128, back ? 232 : 222);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Player {
  readonly root = new THREE.Group();
  /** Rotating body (yaw); root holds position. */
  readonly body = new THREE.Group();
  readonly rightHand = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private elbowR = new THREE.Group();
  private elbowL = new THREE.Group();
  private hairBack = new THREE.Group();
  private torso = new THREE.Group();

  pos = new THREE.Vector3(0, 0, 40);
  vel = new THREE.Vector3();
  yaw = Math.PI; // facing north (-Z)
  readonly radius = 0.35;
  walkSpeed = 4.2;
  runSpeed = 7.2;
  private phase = 0;
  private moveAmt = 0;
  /** 0..1 attack swing progress, <0 when idle. */
  swing = -1;
  frozen = false;
  /** 'gun' raises the right arm to aim. */
  pose: 'none' | 'melee' | 'gun' = 'none';
  recoil = 0;
  /** While set, overrides WASD movement (dash / knockback). */
  forcedVel: THREE.Vector3 | null = null;
  /** red flash timer when hurt */
  hurtT = 0;
  dead = false;

  constructor() {
    this.build();
    this.root.add(this.body);
    this.root.position.copy(this.pos);
  }

  private build(): void {
    const b = this.body;
    // ---- legs (pivot at hip)
    const mkLeg = (side: number, leg: THREE.Group, knee: THREE.Group) => {
      leg.position.set(side * 0.095, 0.86, 0);
      leg.add(cyl(0.085, 0.068, 0.44, JEANS, 7, { y: -0.22 }));
      knee.position.y = -0.43;
      knee.add(cyl(0.064, 0.05, 0.36, JEANS, 7, { y: -0.18 }));
      knee.add(box(0.11, 0.1, 0.22, BOOTS, { y: -0.38, z: 0.04 }));
      knee.add(box(0.12, 0.03, 0.24, '#2a1d14', { y: -0.435, z: 0.04 }));
      leg.add(knee);
      b.add(leg);
    };
    mkLeg(-1, this.legL, this.kneeL);
    mkLeg(1, this.legR, this.kneeR);

    // ---- hips (rounded, athletic)
    const hips = ball(0.2, JEANS, 1, { y: 0.92, z: -0.01 });
    hips.scale.set(0.95, 0.62, 0.78);
    b.add(hips);
    b.add(box(0.33, 0.04, 0.25, '#2a2a2a', { y: 1.0 })); // belt

    // ---- torso
    const t = this.torso;
    t.position.y = 1.0;
    const chest = cyl(0.17, 0.14, 0.44, SHIRT, 8, { y: 0.22 });
    chest.scale.z = 0.72;
    t.add(chest);
    const shoulders = ball(0.17, SHIRT, 1, { y: 0.4 });
    shoulders.scale.set(1.15, 0.45, 0.7);
    t.add(shoulders);
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshStandardMaterial({ map: shirtPrint(false), transparent: true, roughness: 1 }),
    );
    front.position.set(0, 0.26, 0.112);
    t.add(front);
    const backP = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.24),
      new THREE.MeshStandardMaterial({ map: shirtPrint(true), transparent: true, roughness: 1 }),
    );
    backP.position.set(0, 0.24, -0.106);
    backP.rotation.y = Math.PI;
    t.add(backP);
    b.add(t);

    // ---- arms (pivot at shoulder)
    const mkArm = (side: number, arm: THREE.Group, elbow: THREE.Group) => {
      arm.position.set(side * 0.215, 0.38, 0);
      arm.add(cyl(0.058, 0.052, 0.14, SHIRT, 6, { y: -0.06 }));
      arm.add(cyl(0.044, 0.04, 0.16, SKIN, 6, { y: -0.18 }));
      elbow.position.y = -0.27;
      elbow.add(cyl(0.04, 0.034, 0.24, SKIN, 6, { y: -0.12 }));
      elbow.add(ball(0.045, SKIN, 0, { y: -0.27 }));
      arm.add(elbow);
      arm.rotation.z = side * 0.08;
      t.add(arm);
    };
    mkArm(-1, this.armL, this.elbowL);
    mkArm(1, this.armR, this.elbowR);
    this.rightHand.position.set(0, -0.28, 0.02);
    this.elbowR.add(this.rightHand);

    // ---- neck & head
    t.add(cyl(0.045, 0.05, 0.1, SKIN, 6, { y: 0.49 }));
    const head = new THREE.Group();
    head.position.y = 0.62;
    const skull = ball(0.116, SKIN, 1);
    skull.scale.set(0.92, 1.08, 0.98);
    head.add(skull);
    // face
    for (const sd of [-1, 1]) {
      head.add(box(0.022, 0.026, 0.012, '#3b2412', { x: sd * 0.042, y: 0.008, z: 0.103, shadow: false }));
      head.add(box(0.008, 0.008, 0.006, '#ffffff', { x: sd * 0.042 + 0.005, y: 0.014, z: 0.11, shadow: false }));
      head.add(box(0.036, 0.007, 0.01, HAIR, { x: sd * 0.044, y: 0.04, z: 0.1, rz: sd * -0.12, shadow: false }));
      head.add(box(0.02, 0.012, 0.006, '#e9a08f', { x: sd * 0.062, y: -0.03, z: 0.094, shadow: false }));
    }
    head.add(box(0.038, 0.012, 0.01, '#b5524a', { y: -0.055, z: 0.098, shadow: false }));
    head.add(box(0.018, 0.03, 0.02, '#d9a585', { y: -0.017, z: 0.108, shadow: false }));
    // hair cap
    const cap = ball(0.125, HAIR, 1, { y: 0.03, z: -0.015 });
    cap.scale.set(0.98, 1.0, 1.02);
    head.add(cap);
    // side-swept fringe
    const fringe = ball(0.07, HAIR, 0, { x: -0.04, y: 0.085, z: 0.07 });
    fringe.scale.set(1.3, 0.55, 0.6);
    head.add(fringe);
    // long wavy hair behind (separate group so it can sway)
    this.hairBack.position.set(0, 0.02, -0.06);
    for (let i = 0; i < 6; i++) {
      const w = 0.22 + Math.min(i, 3) * 0.02 - Math.max(0, i - 3) * 0.02;
      const seg = ball(0.1, HAIR, 0, { x: (i % 2 ? 1 : -1) * 0.015, y: -i * 0.075, z: -0.03 - i * 0.008 });
      seg.scale.set(w / 0.2, 0.75, 0.45);
      this.hairBack.add(seg);
    }
    // side strands framing the face
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const st = ball(0.05, HAIR, 0, { x: s * (0.1 + (i % 2) * 0.012), y: -0.02 - i * 0.07, z: 0.0 - i * 0.015 });
        st.scale.set(0.6, 1.1, 0.7);
        head.add(st);
      }
    head.add(this.hairBack);
    t.add(head);

    b.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    // blob shadow-catcher ring under feet for readability
    const ring = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), mat('#000000', { transparent: 0.18 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.castShadow = false;
    this.root.add(ring);
  }

  /** Move with WASD relative to the camera yaw; face the aim point. */
  update(dt: number, input: Input, camYaw: number, aim: THREE.Vector3 | null, col: Colliders): void {
    let fx = 0;
    let fz = 0;
    if (!this.frozen) {
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) fz -= 1;
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) fz += 1;
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) fx -= 1;
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) fx += 1;
    }
    const len = Math.hypot(fx, fz);
    const running = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const speed = running ? this.runSpeed : this.walkSpeed;
    let mx = 0;
    let mz = 0;
    if (len > 0) {
      fx /= len;
      fz /= len;
      const c = Math.cos(camYaw);
      const s = Math.sin(camYaw);
      mx = fx * c + fz * s;
      mz = -fx * s + fz * c;
    }
    const target = new THREE.Vector3(mx * speed, 0, mz * speed);
    if (this.forcedVel) this.vel.copy(this.forcedVel);
    else this.vel.lerp(target, Math.min(1, dt * 12));
    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    const r = col.resolve(nx, nz, this.radius);
    this.pos.x = r.x;
    this.pos.z = r.z;
    this.root.position.copy(this.pos);

    // facing: aim point if present, otherwise movement direction
    let wantYaw = this.yaw;
    if (this.dead) wantYaw = this.yaw;
    else if (aim) {
      const dx = aim.x - this.pos.x;
      const dz = aim.z - this.pos.z;
      if (dx * dx + dz * dz > 0.04) wantYaw = Math.atan2(dx, dz);
    } else if (len > 0) wantYaw = Math.atan2(mx, mz);
    let d = wantYaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 14);
    this.body.rotation.y = this.yaw;

    this.animate(dt, this.vel.length() / this.runSpeed);
  }

  private animate(dt: number, amt: number): void {
    this.moveAmt += (amt - this.moveAmt) * Math.min(1, dt * 10);
    const m = this.moveAmt;
    this.phase += dt * (6 + m * 7);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    const swingA = m * 1.1;
    this.legL.rotation.x = s * swingA;
    this.legR.rotation.x = -s * swingA;
    this.kneeL.rotation.x = Math.max(0, -c) * swingA * 1.1;
    this.kneeR.rotation.x = Math.max(0, c) * swingA * 1.1;
    this.armL.rotation.x = -s * swingA * 0.8;
    this.elbowL.rotation.x = -0.2 - m * 0.6;
    if (this.pose === 'gun' && this.swing < 0) {
      this.armR.rotation.x = -Math.PI / 2 + 0.1 - this.recoil * 0.6;
      this.elbowR.rotation.x = 0;
      this.armL.rotation.x = -1.2;
      this.elbowL.rotation.x = -0.6;
      this.recoil = Math.max(0, this.recoil - dt * 6);
    } else if (this.swing < 0) {
      this.armR.rotation.x = s * swingA * 0.8;
      this.elbowR.rotation.x = -0.2 - m * 0.6;
    } else {
      // overhead swing: raise then strike
      const p = this.swing;
      const raise = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
      this.armR.rotation.x = -2.6 * raise + (p > 0.35 ? -0.4 * (1 - raise) : 0);
      this.elbowR.rotation.x = -0.6 * raise;
    }
    const bob = Math.abs(s) * 0.05 * m;
    this.body.position.y = bob;
    if (this.dead) {
      this.body.rotation.x = Math.min(Math.PI / 2, this.body.rotation.x + dt * 4);
      this.body.position.y = 0.15;
    } else this.body.rotation.x = 0;
    this.torso.rotation.y = s * 0.12 * m;
    this.torso.rotation.x = m * 0.12;
    this.hairBack.rotation.x = 0.1 + m * 0.35 + Math.sin(this.phase * 2) * 0.05 * m;
  }
}
