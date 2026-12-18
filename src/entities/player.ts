// The player character: a procedurally built low-poly young woman + movement controller.
import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Colliders } from '../world/colliders';
import { mat } from '../world/lowpoly';

const SKIN = '#e2b393';
const HAIR = '#1e120b';
const SHIRT = '#2b2e38';
const JEANS = '#3f5f8a';
const BOOTS = '#141414';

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
    // smooth-shaded materials for a more organic, human look (still low poly)
    const sm = (c: string, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
    const mSkin = sm(SKIN, 0.75);
    const mHair = sm(HAIR, 0.55);
    const mShirt = sm(SHIRT, 0.95);
    const mJeans = sm(JEANS, 0.95);
    const mBoots = sm(BOOTS, 0.6);
    const M = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      return o;
    };
    /** tapered limb segment hanging down from the origin, with rounded ends */
    const limb = (rTop: number, rBot: number, len: number, m: THREE.Material) => {
      const g = new THREE.Group();
      g.add(M(new THREE.CylinderGeometry(rTop, rBot, len, 12), m, 0, -len / 2, 0));
      g.add(M(new THREE.SphereGeometry(rTop, 12, 8), m));
      g.add(M(new THREE.SphereGeometry(rBot, 12, 8), m, 0, -len, 0));
      return g;
    };

    // ---- legs (pivot at hip)
    const mkLeg = (side: number, leg: THREE.Group, knee: THREE.Group) => {
      leg.position.set(side * 0.092, 0.87, 0);
      leg.add(limb(0.078, 0.056, 0.42, mJeans));
      knee.position.y = -0.42;
      knee.add(limb(0.054, 0.042, 0.36, mJeans));
      // black boot
      const boot = new THREE.Group();
      boot.add(M(new THREE.CylinderGeometry(0.05, 0.052, 0.12, 12), mBoots, 0, -0.33, 0));
      const foot = M(new THREE.SphereGeometry(0.06, 12, 8), mBoots, 0, -0.385, 0.045);
      foot.scale.set(0.85, 0.55, 1.6);
      boot.add(foot);
      boot.add(M(new THREE.BoxGeometry(0.1, 0.02, 0.22), sm('#0b0b0b', 0.9), 0, -0.415, 0.045));
      knee.add(boot);
      leg.add(knee);
      b.add(leg);
    };
    mkLeg(-1, this.legL, this.kneeL);
    mkLeg(1, this.legR, this.kneeR);

    // ---- pelvis & glutes (athletic, rounded)
    const pelvis = M(new THREE.SphereGeometry(0.17, 16, 10), mJeans, 0, 0.92, 0);
    pelvis.scale.set(1.05, 0.62, 0.8);
    b.add(pelvis);
    for (const sd of [-1, 1]) {
      const gl = M(new THREE.SphereGeometry(0.085, 14, 10), mJeans, sd * 0.07, 0.875, -0.055);
      gl.scale.set(1, 1, 0.95);
      b.add(gl);
    }
    b.add(M(new THREE.CylinderGeometry(0.152, 0.158, 0.035, 16), sm('#1c1c1c', 0.6), 0, 1.0, 0)).scale.z = 0.72; // belt

    // ---- torso: lathe profile (waist → chest → shoulders), flattened front-to-back
    const t = this.torso;
    t.position.y = 0.98;
    const prof = [
      [0.148, 0.0],
      [0.132, 0.08],
      [0.128, 0.14],
      [0.142, 0.24],
      [0.152, 0.32],
      [0.15, 0.39],
      [0.125, 0.45],
      [0.06, 0.49],
      [0.0, 0.5],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const chest = M(new THREE.LatheGeometry(prof, 18), mShirt);
    chest.scale.z = 0.68;
    t.add(chest);
    for (const sd of [-1, 1]) {
      const bust = M(new THREE.SphereGeometry(0.058, 12, 8), mShirt, sd * 0.06, 0.3, 0.06);
      bust.scale.set(1, 0.9, 0.62);
      t.add(bust);
      t.add(M(new THREE.SphereGeometry(0.05, 12, 8), mShirt, sd * 0.158, 0.415, 0)); // shoulder
    }
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.2),
      new THREE.MeshStandardMaterial({ map: shirtPrint(false), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    front.position.set(0, 0.19, 0.093);
    front.rotation.x = -0.06;
    t.add(front);
    const backP = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshStandardMaterial({ map: shirtPrint(true), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    backP.position.set(0, 0.22, -0.104);
    backP.rotation.y = Math.PI;
    t.add(backP);
    b.add(t);

    // ---- arms (pivot at shoulder)
    const mkArm = (side: number, arm: THREE.Group, elbow: THREE.Group) => {
      arm.position.set(side * 0.18, 0.41, 0);
      const sleeve = M(new THREE.CylinderGeometry(0.054, 0.05, 0.15, 12), mShirt, 0, -0.05, 0);
      arm.add(sleeve);
      arm.add(M(new THREE.SphereGeometry(0.054, 12, 8), mShirt, 0, 0.02, 0));
      const upper = limb(0.04, 0.034, 0.22, mSkin);
      upper.position.y = -0.04;
      arm.add(upper);
      elbow.position.y = -0.26;
      elbow.add(limb(0.033, 0.026, 0.23, mSkin));
      const hand = M(new THREE.SphereGeometry(0.036, 10, 8), mSkin, 0, -0.27, 0.005);
      hand.scale.set(0.75, 1.25, 0.55);
      elbow.add(hand);
      arm.add(elbow);
      arm.rotation.z = side * 0.07;
      t.add(arm);
    };
    mkArm(-1, this.armL, this.elbowL);
    mkArm(1, this.armR, this.elbowR);
    this.rightHand.position.set(0, -0.28, 0.02);
    this.elbowR.add(this.rightHand);

    // ---- neck & head
    t.add(M(new THREE.CylinderGeometry(0.04, 0.046, 0.1, 12), mSkin, 0, 0.53, 0));
    const head = new THREE.Group();
    head.position.y = 0.655;
    // one smooth head mesh: sphere narrowed towards a soft chin
    const hg = new THREE.SphereGeometry(0.1, 20, 16);
    const hp = hg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i);
      let y = hp.getY(i);
      let z = hp.getZ(i);
      if (y < 0) {
        const k = Math.pow(-y / 0.1, 1.6);
        x *= 1 - 0.38 * k;
        z = z * (1 - 0.2 * k) + 0.018 * k;
        y *= 1.18;
      }
      hp.setXYZ(i, x * 0.9, y * 1.04, z);
    }
    hg.computeVertexNormals();
    head.add(M(hg, mSkin));
    for (const sd of [-1, 1]) {
      // eyes: white + brown iris + pupil
      const white = M(new THREE.SphereGeometry(0.016, 10, 8), sm('#f5f1ea', 0.4), sd * 0.036, 0.008, 0.083);
      white.scale.set(1.15, 0.75, 0.5);
      head.add(white);
      head.add(M(new THREE.SphereGeometry(0.0095, 10, 8), sm('#4a2a12', 0.3), sd * 0.036, 0.007, 0.09));
      head.add(M(new THREE.SphereGeometry(0.0045, 8, 6), sm('#0d0805', 0.2), sd * 0.036, 0.007, 0.095));
      // brows
      const brow = M(new THREE.CapsuleGeometry(0.0028, 0.024, 2, 6), mHair, sd * 0.036, 0.032, 0.088);
      brow.rotation.z = Math.PI / 2 - sd * 0.08;
      head.add(brow);
      // ears
      const ear = M(new THREE.SphereGeometry(0.02, 8, 6), mSkin, sd * 0.09, -0.005, 0.0);
      ear.scale.set(0.45, 1, 0.8);
      head.add(ear);
    }
    const nose = M(new THREE.SphereGeometry(0.011, 10, 8), mSkin, 0, -0.02, 0.098);
    nose.scale.set(0.8, 1.3, 1);
    head.add(nose);
    const lips = M(new THREE.SphereGeometry(0.016, 10, 8), sm('#b86a62', 0.5), 0, -0.057, 0.088);
    lips.scale.set(1.3, 0.45, 0.5);
    head.add(lips);

    // ---- hair: dark brown, long and wavy, no fringe (forehead free, hair swept back/sides)
    const cap = M(new THREE.SphereGeometry(0.108, 18, 10, 0, Math.PI * 2, 0, 1.25), mHair, 0, 0.012, -0.008);
    cap.scale.set(0.95, 1.05, 1.03);
    cap.rotation.x = -0.32; // tilt back so the hairline sits high on the forehead
    head.add(cap);
    const backCap = M(new THREE.SphereGeometry(0.107, 18, 12, 0, Math.PI * 2, 0, 1.9), mHair, 0, 0.0, -0.012);
    backCap.rotation.x = -1.6; // covers the back of the head down to the nape
    backCap.scale.set(0.97, 1.02, 1);
    head.add(backCap);
    // wavy strands (tapered tubes)
    this.hairBack.position.set(0, 0.0, -0.02);
    const strands = 17;
    for (let i = 0; i < strands; i++) {
      const a = -1.35 + (2.7 * i) / (strands - 1); // around the back, from side to side
      const r0 = 0.095;
      const sx = Math.sin(a) * r0;
      const sz = -Math.cos(a) * r0 * 0.95;
      const side = Math.abs(Math.sin(a));
      const len = 0.38 + (1 - side) * 0.12 + (i % 3) * 0.02;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        const wave = Math.sin(u * Math.PI * 3 + i * 1.3) * 0.016 * u;
        const out = 0.02 * Math.sin(u * Math.PI) + 0.015;
        pts.push(new THREE.Vector3(sx * (1 + out * 4) + wave * Math.cos(a), 0.03 - u * len, sz * (1 + out * 3) - 0.01 * u + wave * Math.sin(a) * 0.5));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 16, 0.042, 7, false);
      // taper towards the tips and flatten slightly
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let k = 0; k < pos.count; k++) {
        const seg = Math.floor(k / 8) / 16;
        const c = curve.getPointAt(Math.min(1, seg));
        v.fromBufferAttribute(pos, k).sub(c);
        const taper = 1 - seg * 0.55;
        v.multiplyScalar(taper);
        v.z *= 0.6;
        pos.setXYZ(k, c.x + v.x, c.y + v.y, c.z + v.z);
      }
      geo.computeVertexNormals();
      this.hairBack.add(M(geo, mHair));
    }
    head.add(this.hairBack);
    t.add(head);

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
    let analog = 1;
    if (!this.frozen && input.enabled && (input.moveX || input.moveY)) {
      fx = input.moveX;
      fz = input.moveY;
      analog = Math.min(1, Math.hypot(fx, fz));
    }
    const len = Math.hypot(fx, fz);
    const running = input.isDown('ShiftLeft') || input.isDown('ShiftRight') || (input.enabled && input.analogRun);
    const speed = (running ? this.runSpeed : this.walkSpeed) * (running ? 1 : Math.max(0.35, analog));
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
    this.hairBack.rotation.x = 0.05 + m * 0.22 + Math.sin(this.phase * 2) * 0.04 * m;
  }
}
