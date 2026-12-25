// The player character: a procedurally built low-poly young woman + movement controller.
import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Colliders } from '../world/colliders';
import { mat } from '../world/lowpoly';
import { ARMOR_BY_ID, ARMOR_COLOR, type ArmorDef } from '../data/armor';

const SKIN = '#e2b393';
const HAIR = '#1e120b';
const HAIR_HI = '#2a1a10';
const SHIRT = '#1c1d21';
const JEANS = '#41618f';
const BOOTS = '#141414';
const LIPS = '#b5736a';
const IRIS = '#5b3417';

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
  tex.anisotropy = 4;
  return tex;
}

/** jeans back pocket: slightly darker patch with contrast stitching */
function pocketTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const shape = () => {
    g.beginPath();
    g.moveTo(8, 8);
    g.lineTo(56, 8);
    g.lineTo(54, 46);
    g.lineTo(32, 58);
    g.lineTo(10, 46);
    g.closePath();
  };
  shape();
  g.fillStyle = 'rgba(30,48,80,0.55)';
  g.fill();
  g.strokeStyle = 'rgba(214,160,90,0.8)';
  g.lineWidth = 1.5;
  g.setLineDash([3, 2]);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Procedural "loft" helpers: smooth organic body parts from a few elliptical cross-section keys.

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bump = (x: number, c: number, w: number) => Math.exp(-(((Math.abs(x) - c) / w) ** 2));
const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

/** Cross-section ring: half-width rx, front depth f (+Z), back depth b (-Z), centre z shift zo,
 *  bust = two soft bumps on the front, seat = two soft bumps on the back. */
interface Ring {
  y: number;
  rx: number;
  f: number;
  b: number;
  zo: number;
  bust: number;
  seat: number;
}
/** key: [y, rx, front, back, zo?, bust?, seat?] — keys must be in ascending y. */
type Key = number[];

class Shell {
  readonly rings: Ring[] = [];
  constructor(keys: Key[], per = 5) {
    const K = keys.map((k) => [k[0], k[1], k[2], k[3], k[4] ?? 0, k[5] ?? 0, k[6] ?? 0]);
    const n = K.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = K[Math.max(0, i - 1)];
      const p1 = K[i];
      const p2 = K[i + 1];
      const p3 = K[Math.min(n - 1, i + 2)];
      for (let s = 0; s < per; s++) {
        const t = s / per;
        const v = p1.map((_, j) => (j === 0 ? lerp(p1[0], p2[0], t) : catmull(p0[j], p1[j], p2[j], p3[j], t)));
        this.rings.push({ y: v[0], rx: v[1], f: v[2], b: v[3], zo: v[4], bust: v[5], seat: v[6] });
      }
    }
    const l = K[n - 1];
    this.rings.push({ y: l[0], rx: l[1], f: l[2], b: l[3], zo: l[4], bust: l[5], seat: l[6] });
  }
  /** interpolated cross-section at height y */
  ring(y: number): Ring {
    const R = this.rings;
    if (y <= R[0].y) return R[0];
    for (let i = 0; i < R.length - 1; i++) {
      const a = R[i];
      const b = R[i + 1];
      if (y <= b.y) {
        const t = (y - a.y) / (b.y - a.y || 1);
        return {
          y,
          rx: lerp(a.rx, b.rx, t),
          f: lerp(a.f, b.f, t),
          b: lerp(a.b, b.b, t),
          zo: lerp(a.zo, b.zo, t),
          bust: lerp(a.bust, b.bust, t),
          seat: lerp(a.seat, b.seat, t),
        };
      }
    }
    return R[R.length - 1];
  }
  /** point on the section at angle a (0 = front/+Z, π/2 = +X), pushed outward by off */
  static point(r: Ring, a: number, off = 0): THREE.Vector3 {
    const s = Math.sin(a);
    const c = Math.cos(a);
    const x = r.rx * s;
    let d = c >= 0 ? r.f : r.b;
    if (c >= 0 && r.bust) d += r.bust * bump(x, 0.056, 0.05);
    if (c < 0 && r.seat) d += r.seat * bump(x, 0.066, 0.055);
    let nx = s / Math.max(1e-4, r.rx);
    let nz = c / Math.max(1e-4, d);
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    return new THREE.Vector3(x + off * nx, r.y, d * c + r.zo + off * nz);
  }
  at(y: number, a: number, off = 0): THREE.Vector3 {
    return Shell.point(this.ring(y), a, off);
  }
  /** closed, smooth-shaded mesh geometry */
  geometry(segs = 24): THREE.BufferGeometry {
    const pos: number[] = [];
    for (const r of this.rings)
      for (let j = 0; j < segs; j++) {
        const p = Shell.point(r, (j / segs) * Math.PI * 2);
        pos.push(p.x, p.y, p.z);
      }
    const f = this.rings[0];
    const l = this.rings[this.rings.length - 1];
    const p0 = this.rings.length * segs;
    pos.push(0, f.y, f.zo, 0, l.y, l.zo);
    const idx: number[] = [];
    for (let i = 0; i < this.rings.length - 1; i++)
      for (let j = 0; j < segs; j++) {
        const a = i * segs + j;
        const b = i * segs + ((j + 1) % segs);
        const c = b + segs;
        const d = a + segs;
        idx.push(a, b, c, a, c, d);
      }
    const top = (this.rings.length - 1) * segs;
    for (let j = 0; j < segs; j++) {
      idx.push(p0, (j + 1) % segs, j);
      idx.push(p0 + 1, top + j, top + ((j + 1) % segs));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  /** conforming decal patch (planar-projected UVs) of size w×h centred at height yc on the front or back */
  decal(yc: number, w: number, h: number, back: boolean, off = 0.0025, n = 16, xc = 0): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i <= n; i++) {
      const v = i / n;
      const r = this.ring(yc - h / 2 + v * h);
      for (let j = 0; j <= n; j++) {
        const u = j / n;
        const x = xc + (back ? -1 : 1) * (u - 0.5) * w;
        const a0 = Math.asin(Math.max(-1, Math.min(1, x / r.rx)));
        const p = Shell.point(r, back ? Math.PI - a0 : a0, off);
        pos.push(p.x, p.y, p.z);
        uv.push(u, v);
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = i * (n + 1) + j;
        idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  /** thin band (belt, hems) hugging the shell between y0 and y1 */
  band(y0: number, y1: number, off: number, segs = 28): THREE.BufferGeometry {
    const keys: Key[] = [];
    const ring = (y: number, o: number) => {
      const r = this.ring(y);
      keys.push([y, r.rx + o, r.f + o, r.b + o, r.zo, r.bust, r.seat]);
    };
    ring(y0 - 0.002, -0.004);
    ring(y0, off);
    ring(y1, off);
    ring(y1 + 0.002, -0.004);
    const s = new Shell(keys, 1);
    // the end rings dip just under the surface, so the band edges (and its pole caps) stay hidden
    return s.geometry(segs);
  }
}

/** grid surface; fn(u,v) with u across (wraps if wrapU) and v along. */
function gridGeo(nu: number, nv: number, fn: (u: number, v: number) => THREE.Vector3, wrapU: boolean, flip: boolean): THREE.BufferGeometry {
  const cols = wrapU ? nu : nu + 1;
  const pos: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < cols; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
    }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = j * cols + ((i + 1) % cols);
      const c = b + cols;
      const d = a + cols;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Head shape: round cranium and soft round cheeks, V-tapered jaw to a small pointed chin.
const HX = 0.08;
const HY = 0.098;
const HZ = 0.09;
function headPt(dx: number, dy: number, dz: number): THREE.Vector3 {
  const h = Math.hypot(dx, dz);
  const cx = h > 1e-7 ? dx / h : 0;
  const cz = h > 1e-7 ? dz / h : 0;
  let W = h;
  let Zf = h;
  let Zb = h * 1.06;
  let Y = dy * HY;
  if (dy < 0) {
    const t = -dy;
    // front of the lower face: full round cheeks (S) meeting a straight jawline (L) that runs to a small chin
    const S = Math.sqrt(1 - (0.8 * t) ** 2);
    const L = 0.27 + 1.5 * (1 - t);
    const soft = 0.06;
    const face = 0.5 * (S + L - Math.sqrt((S - L) ** 2 + soft * soft)); // smooth min
    const front = smoothstep(-0.3, 0.45, cz);
    W = Math.min(lerp(h * (1 - 0.12 * t), face, front), h * 4);
    Zf = Math.min(Math.sqrt(1 - (0.62 * t) ** 2) - 0.04 * t, h * 4);
    Zb = h * (1.06 - 0.3 * t);
    Y = dy * HY * 1.07;
    // soft round cheeks
    const ch = Math.exp(-(((t - 0.32) / 0.18) ** 2)) * bump(cx, 0.6, 0.3) * Math.max(0, cz);
    W *= 1 + 0.06 * ch;
    Zf *= 1 + 0.05 * ch;
  } else {
    // slightly flatter forehead, fuller back of the skull
    Zf = h * (1 - 0.04 * dy);
  }
  return new THREE.Vector3(cx * W * HX, Y, cz * (cz > 0 ? Zf : Zb) * HZ);
}

export type SwingStyle = 'chop' | 'sweep' | 'stab';
/** [armR.x, armR.z offset, elbowR.x, torso.y, torso.x] */
type SwingPose = [number, number, number, number, number];
const SWING_NEUTRAL: SwingPose = [0, 0, -0.2, 0, 0];
const SWING_KEYS: Record<SwingStyle, { w: SwingPose; s: SwingPose }> = {
  // overhead: raise high, strike down in front
  chop: { w: [-2.7, 0, -0.7, -0.15, -0.05], s: [-0.55, 0, -0.1, 0.1, 0.22] },
  // horizontal: arm out to the right, sweep across to the left with the torso
  sweep: { w: [-0.4, -0.95, -0.25, -0.75, 0.05], s: [-0.55, 0.55, -0.1, 0.65, 0.12] },
  // thrust: pull the hand back to the hip, then punch straight forward
  stab: { w: [0.45, 0, -0.95, -0.3, -0.05], s: [-0.6, 0, -0.02, 0.25, 0.18] },
};
const ease = (t: number) => t * t * (3 - 2 * t);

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
  private headGroup!: THREE.Group;
  private hands: THREE.Group[] = [];
  /** worn equipment meshes per slot */
  private gearObjs: Record<string, THREE.Object3D | null> = {};
  private gearKey = '';

  pos = new THREE.Vector3(0, 0, 40);
  vel = new THREE.Vector3();
  yaw = Math.PI; // facing north (-Z)
  readonly radius = 0.35;
  walkSpeed = 4.2;
  runSpeed = 7.2;
  /** hunger / cold slow her down */
  speedMul = 1;
  private phase = 0;
  private moveAmt = 0;
  /** 0..1 attack swing progress, <0 when idle. */
  swing = -1;
  frozen = false;
  /** how the current melee weapon is swung */
  swingStyle: SwingStyle = 'chop';
  /** 'gun' raises the right arm to aim. */
  pose: 'none' | 'melee' | 'gun' = 'none';
  recoil = 0;
  /** While set, overrides WASD movement (dash / knockback). */
  forcedVel: THREE.Vector3 | null = null;
  /** red flash timer when hurt */
  hurtT = 0;
  dead = false;
  /** jumping allowed right now (set by the game every frame) */
  canJump = false;
  /** Space / B eases off the drawn bow instead of jumping */
  drawingBow = false;
  /** crouching (Ctrl / C / right stick click toggles it): slow and quiet, game animals notice her late */
  crouched = false;
  /** jumps so far (the tutorial asks for one) */
  jumps = 0;
  private crouchBlend = 0;
  /** scripted full-body action (petting Max, throwing a toy); blended over the normal animation */
  act: PlayerAct = 'none';
  private actT = 0;
  private actPose: PlayerAct = 'none';
  private actBlend = 0;
  /** restart the action clock (e.g. for a fresh throw) */
  startAct(a: PlayerAct): void {
    this.act = a;
    this.actT = 0;
  }
  private vy = 0;
  /** surface height under the player (null = flat ground) – the game supplies the roof and the pier */
  floorAt: ((x: number, z: number, y: number) => number) | null = null;
  /** height of the surface she currently stands on */
  floorY = 0;
  /** position is driven by a script (climbing the ladder): no gravity */
  scripted = false;
  /** sitting (on the garden bench): legs bent, hips down – combines with any arm action */
  seated = false;
  private seatBlend = 0;
  onHardLanding: ((speed: number) => void) | null = null;

  constructor() {
    this.build();
    this.root.add(this.body);
    this.root.position.copy(this.pos);
  }

  private build(): void {
    const b = this.body;
    // smooth-shaded materials for a more organic, human look (still low poly)
    const sm = (c: string, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
    const mSkin = sm(SKIN, 0.7);
    const mHair = sm(HAIR, 0.62);
    const mHairHi = sm(HAIR_HI, 0.55);
    const mShirt = sm(SHIRT, 0.92);
    const mJeans = sm(JEANS, 0.95);
    const mBoots = sm(BOOTS, 0.55);
    const mSole = sm('#0a0a0a', 0.9);
    const M = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = shadow;
      o.receiveShadow = true;
      return o;
    };
    const S = (keys: Key[], m: THREE.Material, segs = 18) => M(new Shell(keys, 5).geometry(segs), m);
    const ball = (r: number, m: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, shadow = true) => {
      const o = M(new THREE.SphereGeometry(r, 16, 12), m, x, y, z, shadow);
      o.scale.set(sx, sy, sz);
      return o;
    };
    // NB: she faces +Z, so her RIGHT side is -X.  side = -1 → right, +1 → left.

    // ---- legs (pivot at hip): long, athletic, jeans + black boots
    const mkLeg = (side: number, leg: THREE.Group, knee: THREE.Group) => {
      leg.position.set(side * 0.088, 0.86, 0);
      leg.rotation.z = -side * 0.035; // knees slightly in
      // thigh: full at the top, tapering to the knee
      leg.add(
        S(
          [
            [-0.445, 0.03, 0.03, 0.03],
            [-0.43, 0.049, 0.05, 0.048],
            [-0.36, 0.055, 0.057, 0.054],
            [-0.24, 0.066, 0.068, 0.066],
            [-0.11, 0.077, 0.077, 0.08],
            [0.0, 0.083, 0.08, 0.085],
            [0.05, 0.06, 0.06, 0.06],
            [0.07, 0.02, 0.02, 0.02],
          ],
          mJeans,
        ),
      );
      knee.position.y = -0.42;
      knee.rotation.z = side * 0.035; // shin back to vertical
      knee.add(ball(0.05, mJeans, 1, 1, 1));
      // shin with calf muscle at the back
      knee.add(
        S(
          [
            [-0.33, 0.03, 0.03, 0.03],
            [-0.3, 0.038, 0.037, 0.038],
            [-0.2, 0.043, 0.041, 0.05],
            [-0.1, 0.05, 0.045, 0.06],
            [0.0, 0.05, 0.049, 0.05],
            [0.03, 0.03, 0.03, 0.03],
          ],
          mJeans,
        ),
      );
      // black boot: shaft, foot, sole, heel
      const boot = new THREE.Group();
      boot.add(
        S(
          [
            [-0.42, 0.03, 0.03, 0.03],
            [-0.405, 0.044, 0.046, 0.05],
            [-0.36, 0.044, 0.044, 0.048],
            [-0.3, 0.047, 0.047, 0.05],
            [-0.255, 0.05, 0.05, 0.053],
            [-0.245, 0.03, 0.03, 0.03],
          ],
          mBoots,
        ),
      );
      boot.add(ball(1, mBoots, 0.044, 0.036, 0.115, 0, -0.4, 0.045));
      boot.add(ball(1, mBoots, 0.04, 0.032, 0.05, 0, -0.395, 0.105));
      boot.add(ball(1, mSole, 0.047, 0.012, 0.128, 0, -0.43, 0.045));
      boot.add(ball(1, mSole, 0.04, 0.02, 0.04, 0, -0.425, -0.03)); // heel
      boot.rotation.y = -side * 0.08; // toes slightly out
      knee.add(boot);
      leg.add(knee);
      b.add(leg);
    };
    mkLeg(1, this.legL, this.kneeL); // left leg on +X
    mkLeg(-1, this.legR, this.kneeR); // right leg on -X

    // ---- pelvis: fuller hips + round athletic seat, narrowing into the waist
    const pelvis = new Shell(
      [
        [0.735, 0.03, 0.02, 0.03],
        [0.755, 0.08, 0.05, 0.06],
        [0.79, 0.142, 0.072, 0.084, 0, 0, 0.022],
        [0.84, 0.17, 0.082, 0.094, 0, 0, 0.04],
        [0.895, 0.165, 0.083, 0.09, 0, 0, 0.024],
        [0.95, 0.132, 0.077, 0.077],
        [0.985, 0.113, 0.071, 0.07],
        [1.0, 0.05, 0.035, 0.035],
      ],
      5,
    );
    b.add(M(pelvis.geometry(32), mJeans));
    b.add(M(pelvis.band(0.952, 0.984, 0.004), sm('#18130f', 0.6))); // belt
    // back pockets
    const mPocket = new THREE.MeshStandardMaterial({ map: pocketTex(), transparent: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const sd of [-1, 1]) b.add(M(pelvis.decal(0.9, 0.085, 0.085, true, 0.0015, 10, sd * 0.066), mPocket, 0, 0, 0, false));

    // ---- torso (pivot at waist): narrow waist → ribcage → tasteful chest → athletic shoulders
    const t = this.torso;
    t.position.y = 0.97;
    const torso = new Shell(
      [
        [-0.06, 0.122, 0.076, 0.074],
        [0.0, 0.114, 0.072, 0.071],
        [0.07, 0.101, 0.067, 0.068, 0.002],
        [0.15, 0.113, 0.071, 0.073, 0.006],
        [0.22, 0.131, 0.077, 0.079, 0.01, 0.022],
        [0.275, 0.142, 0.079, 0.08, 0.01, 0.038],
        [0.33, 0.148, 0.076, 0.079, 0.006, 0.014],
        [0.36, 0.158, 0.068, 0.074],
        [0.392, 0.142, 0.058, 0.066],
        [0.42, 0.102, 0.047, 0.053],
        [0.445, 0.065, 0.042, 0.045],
        [0.46, 0.03, 0.03, 0.03],
      ],
      5,
    );
    t.add(M(torso.geometry(36), mShirt));
    t.add(M(new THREE.TorusGeometry(0.043, 0.006, 6, 20), sm('#121316', 0.9), 0, 0.438, 0.004).rotateX(Math.PI / 2 + 0.15)); // crew neck
    const printMat = (back: boolean) =>
      new THREE.MeshStandardMaterial({ map: shirtPrint(back), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    t.add(M(torso.decal(0.235, 0.17, 0.17, false), printMat(false), 0, 0, 0, false));
    t.add(M(torso.decal(0.14, 0.17, 0.17, true), printMat(true), 0, 0, 0, false));
    b.add(t);

    // ---- arms (pivot at shoulder): defined deltoids, toned arms, slim wrists
    const mkArm = (side: number, arm: THREE.Group, elbow: THREE.Group) => {
      arm.position.set(side * 0.156, 0.348, -0.005);
      arm.add(
        S(
          [
            [-0.135, 0.03, 0.03, 0.03],
            [-0.128, 0.0475, 0.0485, 0.0475],
            [-0.06, 0.049, 0.05, 0.049],
            [-0.01, 0.049, 0.049, 0.049],
            [0.018, 0.038, 0.038, 0.038],
            [0.03, 0.012, 0.012, 0.012],
          ],
          mShirt,
        ),
      ); // sleeve over the deltoid
      arm.add(
        S(
          [
            [-0.285, 0.02, 0.02, 0.02],
            [-0.27, 0.032, 0.032, 0.032],
            [-0.2, 0.036, 0.036, 0.037],
            [-0.11, 0.045, 0.047, 0.046],
            [-0.03, 0.047, 0.047, 0.047],
            [0.0, 0.03, 0.03, 0.03],
          ],
          mSkin,
        ),
      );
      elbow.position.y = -0.27;
      elbow.rotation.z = side * 0.06; // natural carrying angle
      elbow.add(ball(0.031, mSkin, 1, 1, 1));
      elbow.add(
        S(
          [
            [-0.235, 0.015, 0.012, 0.012],
            [-0.225, 0.024, 0.018, 0.018],
            [-0.19, 0.025, 0.02, 0.02],
            [-0.1, 0.031, 0.029, 0.03],
            [-0.04, 0.035, 0.034, 0.034],
            [0.0, 0.03, 0.03, 0.03],
          ],
          mSkin,
        ),
      );
      // hand: palm facing the thigh, fingers slightly curled, thumb forward
      const hand = new THREE.Group();
      this.hands.push(hand);
      hand.position.y = -0.225;
      hand.add(ball(1, mSkin, 0.015, 0.042, 0.034, 0, -0.035, 0.003));
      const fingers = ball(1, mSkin, 0.013, 0.036, 0.03, -side * 0.004, -0.08, 0.0);
      fingers.rotation.z = -side * 0.2;
      hand.add(fingers);
      const thumb = M(new THREE.CapsuleGeometry(0.0085, 0.028, 3, 8), mSkin, -side * 0.006, -0.035, 0.03);
      thumb.rotation.set(0.5, 0, -side * 0.25);
      hand.add(thumb);
      elbow.add(hand);
      arm.add(elbow);
      arm.rotation.z = side * 0.11;
      t.add(arm);
    };
    mkArm(1, this.armL, this.elbowL); // left arm on +X
    mkArm(-1, this.armR, this.elbowR); // right arm on -X (weapon hand)
    this.rightHand.position.set(0, -0.285, 0.01);
    this.elbowR.add(this.rightHand);

    // ---- neck & head
    const neck = M(new THREE.CylinderGeometry(0.037, 0.045, 0.17, 16), mSkin, 0, 0.5, 0.004);
    neck.rotation.x = 0.12;
    t.add(neck);
    const head = new THREE.Group();
    head.position.set(0, 0.582, 0.016);
    head.rotation.x = -0.04; // chin up a touch: confident
    head.scale.setScalar(1.05);
    const hg = new THREE.SphereGeometry(1, 40, 30);
    const hp = hg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      const p = headPt(hp.getX(i), hp.getY(i), hp.getZ(i));
      hp.setXYZ(i, p.x, p.y, p.z);
    }
    hg.computeVertexNormals();
    const headMesh = M(hg, mSkin);
    head.add(headMesh);
    // face features are placed on the actual head surface (ray cast from the front)
    const ray = new THREE.Raycaster();
    const fwd = new THREE.Vector3(0, 0, -1);
    const surfZ = (x: number, y: number) => {
      ray.set(new THREE.Vector3(x, y, 1), fwd);
      const hit = ray.intersectObject(headMesh)[0];
      return hit ? hit.point.z : 0.08;
    };
    const ey = -0.004; // eye line
    const mLash = sm('#100a07', 0.6);
    const mBrow = sm('#24160d', 0.8);
    const tube = (pts: THREE.Vector3[], r: number, m: THREE.Material, taper = 0.5) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, 16, r, 6, false);
      // taper both ends
      const pos = g.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let k = 0; k < pos.count; k++) {
        const u = Math.floor(k / 7) / 16;
        const c = curve.getPointAt(Math.min(1, u));
        v.fromBufferAttribute(pos, k).sub(c);
        v.multiplyScalar(1 - taper * Math.abs(u * 2 - 1) ** 2);
        pos.setXYZ(k, c.x + v.x, c.y + v.y, c.z + v.z);
      }
      g.computeVertexNormals();
      return M(g, m, 0, 0, 0, false);
    };
    for (const sd of [-1, 1]) {
      const ex = sd * 0.031;
      const zs = surfZ(ex, ey);
      const eye = new THREE.Group();
      eye.position.set(ex, ey, zs);
      eye.rotation.y = sd * 0.32;
      eye.add(ball(0.0145, sm('#f3efe8', 0.35), 1.2, 0.66, 0.5, 0, 0, -0.0062, false));
      eye.add(ball(0.0079, sm(IRIS, 0.3), 1, 1, 0.35, -sd * 0.0028, -0.0004, -0.0003, false));
      eye.add(ball(0.0035, sm('#0c0705', 0.2), 1, 1, 0.3, -sd * 0.0028, -0.0004, 0.0014, false));
      const glint = ball(0.0011, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 1, 1, 0.5, -sd * 0.0028 + 0.0016, 0.0024, 0.0022, false);
      eye.add(glint);
      head.add(eye);
      // upper lash line with a small outer flick
      const lash: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k++) {
        const s = -1 + (2 * k) / 6; // -1 inner → +1 outer
        const x = ex + sd * s * 0.0178;
        const y = ey + 0.0066 * Math.cos(s * Math.PI * 0.45) + (s > 0.6 ? (s - 0.6) * 0.007 : 0) - 0.0006;
        lash.push(new THREE.Vector3(x, y, surfZ(x, y) + 0.0012));
      }
      head.add(tube(lash, 0.0014, mLash, 0.6));
      // natural brows (slightly thicker on the inner end)
      const brow: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k++) {
        const s = k / 6;
        const x = sd * (0.011 + s * 0.04);
        const y = ey + 0.021 + Math.sin(s * Math.PI * 0.85) * 0.006 - s * 0.002;
        brow.push(new THREE.Vector3(x, y, surfZ(x, y) + 0.0008));
      }
      const br = tube(brow, 0.0026, mBrow, 0.55);
      br.scale.z = 0.6;
      head.add(br);
    }
    // nose: one small smooth wedge, narrow bridge widening to a soft rounded tip
    const ng = new THREE.SphereGeometry(1, 16, 14);
    const np = ng.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < np.count; i++) {
      const x = np.getX(i);
      const y = np.getY(i);
      const z = np.getZ(i);
      const s = (1 - y) / 2; // 0 at the bridge top → 1 at the tip/underside
      const w = lerp(0.0042, 0.0108, s ** 1.3);
      const d = z > 0 ? z * lerp(0.002, 0.0115, s ** 1.6) : z * 0.004;
      np.setXYZ(i, x * w, y * 0.0175 - (y < -0.5 ? (y + 0.5) * 0.004 : 0), d);
    }
    ng.computeVertexNormals();
    const noseY = ey - 0.029;
    const nose = M(ng, mSkin, 0, noseY, surfZ(0, noseY) - 0.0005, false);
    nose.rotation.x = -0.08;
    head.add(nose);
    // lips
    const my = ey - 0.068;
    const mLips = sm(LIPS, 0.45);
    head.add(ball(0.012, mLips, 1.22, 0.3, 0.45, 0, my + 0.0036, surfZ(0, my + 0.0036) + 0.0006, false));
    head.add(ball(0.0108, mLips, 1.18, 0.42, 0.5, 0, my - 0.0042, surfZ(0, my - 0.0042) + 0.0002, false));

    // ---- hair: dark brown, long and wavy, swept back off the forehead (no fringe)
    // sculpted cap following the skull, with combed-back strand grooves
    // hairline: high on the forehead, down to the widest point of the skull at the sides/back (the curtain continues there)
    const thFront = (th: number) => Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
    const phiMax = (th: number) => 1.02 + 0.6 * smoothstep(0, 1.65, thFront(th));
    const cap = gridGeo(
      64,
      18,
      (u, v) => {
        const th = u * Math.PI * 2;
        const ph = v * phiMax(th);
        const d = headPt(Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th));
        const groove = 0.05 * Math.sin(th * 22 + Math.sin(ph * 3) * 0.8) ** 2;
        // thin at the rim: at the face hairline, and at the sides/back where the curtain takes over
        const edge = lerp(smoothstep(1, 0.72, v), smoothstep(0.92, 0.5, v), smoothstep(0.8, 1.6, thFront(th)));
        const off = v > 0.985 ? -0.004 : 0.018 + (0.05 + 0.07 * Math.cos(ph) ** 2 + groove * smoothstep(0.1, 0.4, v)) * edge;
        return d.multiplyScalar(1 + off);
      },
      true,
      true,
    );
    head.add(M(cap, mHair));
    // long wavy curtain hanging from the back of the head (sways)
    this.hairBack.position.set(0, 0, 0);
    // keys: [y, centreZ, halfWidthX, depthZ, wrap angle]
    const CK: number[][] = [
      [0.06, 0.0, 0.068, 0.076, 1.95],
      [0.0, 0.0, 0.087, 0.1015, 1.9],
      [-0.07, -0.006, 0.1, 0.106, 1.8],
      [-0.15, -0.012, 0.13, 0.104, 1.6],
      [-0.2, -0.022, 0.15, 0.094, 1.42],
      [-0.26, -0.04, 0.145, 0.075, 1.3],
      [-0.33, -0.048, 0.13, 0.068, 1.25],
    ];
    const curtainSec = (v: number) => {
      const s = v * (CK.length - 1);
      const i = Math.min(CK.length - 2, Math.floor(s));
      const f = s - i;
      return CK[0].map((_, j) =>
        catmull(CK[Math.max(0, i - 1)][j], CK[i][j], CK[i + 1][j], CK[Math.min(CK.length - 1, i + 2)][j], f),
      );
    };
    /** point on the outer (w=0) or inner (w=1) curtain surface; a in [-1,1] across, v down */
    const curtainPt = (a: number, v: number, extra = 0, inner = false) => {
      const [y, cz, ax, az, al] = curtainSec(v);
      const ang = Math.PI + a * al;
      const lock = 0.0045 * Math.abs(Math.sin(a * 9 + v * 2.2)) + 0.004 * Math.sin(v * 11 + a * 5) * v;
      const bulge = 0.006 * Math.sin(v * 14 + a * 3) * smoothstep(0.1, 0.4, v);
      const th = (inner ? -(0.013 * (1 - smoothstep(0.8, 1, v)) + 0.001) : lock + extra) + bulge;
      const wave = 0.011 * Math.sin(v * 10.5 + a * 1.5) * smoothstep(0.12, 0.5, v);
      const tip = (0.028 * Math.sin(a * 7.3 + 1) + 0.018 * Math.sin(a * 13.1)) * smoothstep(0.75, 1, v);
      const sx = Math.sin(ang);
      const cc = Math.cos(ang);
      let nx = sx / ax;
      let nz = cc / az;
      const nl = Math.hypot(nx, nz);
      nx /= nl;
      nz /= nl;
      return new THREE.Vector3(ax * sx + nx * th + wave, y + tip, cz + az * cc + nz * th);
    };
    const curtain = gridGeo(
      96,
      40,
      (u, v) => (u < 0.5 ? curtainPt(-1 + u * 4, v) : curtainPt(1 - (u - 0.5) * 4, v, 0, true)),
      true,
      true,
    );
    this.hairBack.add(M(curtain, mHair));
    // a few flattened wavy locks on top of the curtain for depth
    const locks = 11;
    for (let i = 0; i < locks; i++) {
      const a0 = -0.9 + (1.8 * i) / (locks - 1) + Math.sin(i * 2.7) * 0.05;
      const len = 0.78 + 0.18 * Math.abs(Math.sin(i * 1.9));
      const v0 = 0.2 + 0.1 * Math.abs(Math.sin(i * 3.1));
      const ph = i * 1.7;
      const g = gridGeo(
        8,
        24,
        (u, v) => {
          const vv = v0 + v * (len - v0);
          const aa = a0 + 0.06 * Math.sin(vv * 8 + ph);
          const c = curtainPt(aa, vv, 0.0035);
          const tng = curtainPt(aa + 0.01, vv, 0.0035).sub(c).normalize();
          const out = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(-1); // outward normal (xz)
          const w = 0.017 * (1 - 0.75 * v ** 2) * smoothstep(0, 0.25, v);
          const ang = u * Math.PI * 2;
          return c.add(tng.multiplyScalar(Math.cos(ang) * w)).add(out.multiplyScalar(Math.sin(ang) * w * 0.35 + w * 0.3));
        },
        true,
        false,
      );
      this.hairBack.add(M(g, i % 3 === 1 ? mHairHi : mHair));
    }
    head.add(this.hairBack);
    t.add(head);
    this.headGroup = head;

    // blob shadow-catcher ring under feet for readability
    const ring = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), mat('#000000', { transparent: 0.18 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.castShadow = false;
    this.root.add(ring);
  }

  /** Show worn equipment on the body (ids from the gear slots). */
  /** a module (pocket, ammo pouch, quiver…) to hang on a belt or a pack; built facing +Z */
  private moduleMesh(
    id: string,
    mat: (c: string, rough?: number) => THREE.Material,
    mesh: (g: THREE.BufferGeometry, m: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh,
    onBelt: boolean,
  ): THREE.Group {
    const g = new THREE.Group();
    if (id === 'quiver' || id === 'quiverhunt' || id === 'quiverwar') {
      const h = onBelt ? 0.34 : 0.42;
      // each kind of arrow has its own quiver: brown (basic), olive (hunting), dark red (war)
      const col = id === 'quiverhunt' ? '#4f6a2a' : id === 'quiverwar' ? '#6a2a24' : '#7a4a2a';
      const tube = mesh(new THREE.CylinderGeometry(0.035, 0.03, h, 8), mat(col), 0, onBelt ? -h / 2 + 0.06 : 0, 0);
      g.add(tube);
      for (let k = 0; k < 4; k++) {
        const top = (onBelt ? 0.06 : h / 2) + 0.06;
        g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 4), mat('#c9a46b'), (k - 1.5) * 0.012, top, (k % 2) * 0.012 - 0.006));
        g.add(mesh(new THREE.BoxGeometry(0.003, 0.04, 0.025), mat(k % 2 ? '#4f8a3a' : '#d23b2a'), (k - 1.5) * 0.012, top + 0.06, (k % 2) * 0.012 - 0.006));
      }
      if (onBelt) g.rotation.x = 0.15;
      return g;
    }
    const size: Record<string, [number, number, number, string]> = {
      clothpocket: [0.05, 0.055, 0.03, '#b9a27a'],
      fishpocket: [0.06, 0.065, 0.04, '#4a4f3a'],
      pocket: [0.06, 0.065, 0.04, '#a08a6a'],
      bigpouch: [0.085, 0.085, 0.05, '#8a6a46'],
      pouch: [0.06, 0.07, 0.05, '#7a5a3a'],
      duckpouch: [0.055, 0.06, 0.035, '#8a8478'],
      badgerpouch: [0.075, 0.075, 0.045, '#8a8680'],
      boarpack: [0.1, 0.09, 0.06, '#3d3229'],
      bigammo: [0.075, 0.075, 0.055, '#5a3d27'],
      bigammo762: [0.075, 0.075, 0.055, '#4a5530'],
      bigammoshell: [0.075, 0.075, 0.055, '#6a2e26'],
      pouch762: [0.06, 0.07, 0.05, '#5a6a3a'],
      pouchshell: [0.06, 0.07, 0.05, '#7a3a2e'],
    };
    const [w, hh, d, c] = size[id] ?? [0.05, 0.05, 0.04, '#7a5a3a'];
    g.add(mesh(new THREE.BoxGeometry(w, hh, d), mat(c), 0, 0, d / 2));
    g.add(mesh(new THREE.BoxGeometry(w * 1.04, hh * 0.32, d * 1.06), mat('#5a3a1e'), 0, hh * 0.36, d / 2));
    if (/^(pouch|bigammo)/.test(id)) for (let k = 0; k < 3; k++) g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 5), mat('#c23b2f'), (k - 1) * 0.015, hh * 0.55, d * 0.6));
    return g;
  }

  setGear(eq: Record<string, string | null>): void {
    const key = JSON.stringify(eq);
    if (key === this.gearKey) return;
    this.gearKey = key;
    for (const o of Object.values(this.gearObjs)) o?.removeFromParent();
    this.gearObjs = {};
    const mat = (c: string, rough = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      return o;
    };
    let nObj = 0;
    const put = (slot: string, parent: THREE.Object3D, o: THREE.Object3D) => {
      parent.add(o);
      // a unique key: several pieces can hang on one bone (trousers + knee pad…) and all must go on a change
      this.gearObjs[`${slot}${parent.id}_${nObj++}`] = o;
    };
    const head = eq.head;
    if (head === 'pot') {
      const m = mat('#9aa3a9', 0.4);
      const g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(0.118, 0.11, 0.1, 18, 1, true), m, 0, 0, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.01, 18), m, 0, 0.05, 0));
      g.add(mesh(new THREE.BoxGeometry(0.14, 0.02, 0.03), mat('#2a2a2a'), -0.18, 0.02, 0));
      (g.children[0] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: '#9aa3a9', roughness: 0.4, side: THREE.DoubleSide });
      g.position.set(0, 0.085, -0.005);
      g.rotation.set(-0.12, 0, 0.1);
      put('head', this.headGroup, g);
    } else if (head === 'cap') {
      const g = new THREE.Group();
      const dome = mesh(new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#8a5a35'));
      dome.scale.set(1, 0.85, 1.08);
      g.add(dome);
      g.add(mesh(new THREE.BoxGeometry(0.15, 0.012, 0.07), mat('#6e4628'), 0, 0.005, 0.135));
      g.position.set(0, 0.035, -0.005);
      g.rotation.x = -0.12;
      put('head', this.headGroup, g);
    } else if (head === 'wreath') {
      const g = new THREE.Group();
      g.add(mesh(new THREE.TorusGeometry(0.1, 0.011, 6, 24), mat('#4f8a3a')).rotateX(Math.PI / 2));
      const cols = ['#ffffff', '#f2d23b', '#e45d8c', '#9b6fe0', '#ff7b39'];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        g.add(mesh(new THREE.IcosahedronGeometry(0.018, 0), mat(cols[k % 5]), Math.cos(a) * 0.1, 0.008, Math.sin(a) * 0.1));
      }
      g.position.set(0, 0.075, -0.01);
      g.rotation.x = -0.18;
      put('head', this.headGroup, g);
    }
    else if (head === 'furhat') {
      // fox-fur ushanka: round crown, folded front, ear flaps
      const g = new THREE.Group();
      const fur = mat('#c9692a', 0.95);
      const dome = mesh(new THREE.SphereGeometry(0.122, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), fur);
      dome.scale.set(1, 0.95, 1.08);
      g.add(dome);
      g.add(mesh(new THREE.TorusGeometry(0.118, 0.028, 6, 22), mat('#e3a46a', 1)).rotateX(Math.PI / 2));
      for (const sd of [-1, 1]) {
        const flap = mesh(new THREE.BoxGeometry(0.035, 0.11, 0.09), mat('#e3a46a', 1), sd * 0.118, -0.05, 0.0);
        flap.rotation.z = sd * 0.12;
        g.add(flap);
      }
      g.position.set(0, 0.045, -0.005);
      g.rotation.x = -0.1;
      put('head', this.headGroup, g);
    }
    // round 18: the armour matrix – one look per kind, more coverage / trim with the quality
    const AR = (id: string | null | undefined): ArmorDef | null => (id && ARMOR_BY_ID[id] && !ARMOR_BY_ID[id].legacy ? ARMOR_BY_ID[id] : null);
    const iron = mat('#8a9096', 0.35);
    const sc = (o: THREE.Mesh, x: number, y: number, z: number) => (o.scale.set(x, y, z), o);
    const ah = AR(head);
    if (ah) {
      const [c0, c1] = ARMOR_COLOR[ah.kind];
      const g = new THREE.Group();
      const fur = ah.kind === 'fur';
      const dome = mesh(new THREE.SphereGeometry(fur ? 0.124 : 0.116, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2 + (ah.kind === 'leather' ? 0 : 0.18)), mat(c0, fur ? 0.95 : ah.kind === 'boar' ? 0.6 : 0.75));
      dome.scale.set(1, ah.kind === 'leather' ? 0.85 : 0.95, 1.08);
      g.add(dome);
      if (ah.kind === 'leather') {
        g.add(mesh(new THREE.BoxGeometry(0.15, 0.012, 0.07), mat(c1), 0, 0.005, 0.135));
        if (ah.tier >= 2) g.add(mesh(new THREE.TorusGeometry(0.114, 0.008, 5, 22).rotateX(Math.PI / 2), mat(c1), 0, 0.01, 0));
        if (ah.tier >= 3) g.add(mesh(new THREE.BoxGeometry(0.02, 0.012, 0.2), iron, 0, 0.1, 0));
      } else if (fur) {
        g.add(mesh(new THREE.TorusGeometry(0.12, 0.026 + ah.tier * 0.004, 6, 22).rotateX(Math.PI / 2), mat(c1, 1)));
        for (const sd of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.035, 0.1 + ah.tier * 0.015, 0.09), mat(c1, 1), sd * 0.12, -0.05, 0).rotateZ(sd * 0.12));
      } else {
        // bone / boar helmet: a band, a crest of ridges, cheek guards, tusks on the master boar helmet
        g.add(mesh(new THREE.TorusGeometry(0.118, 0.012, 5, 22).rotateX(Math.PI / 2), ah.kind === 'boar' ? iron : mat(c1), 0, -0.01, 0));
        const n = ah.tier + 1;
        for (let k = 0; k < n; k++) g.add(mesh(new THREE.ConeGeometry(0.014, 0.05, 4), mat(ah.kind === 'boar' ? '#8a9096' : c0), 0, 0.105, 0.06 - (k / Math.max(1, n - 1)) * 0.12));
        if (ah.tier >= 2) for (const sd of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.02, 0.07, 0.07), ah.kind === 'boar' ? iron : mat(c1), sd * 0.115, -0.05, 0.03));
        if (ah.tier >= 2 && ah.kind === 'boar') g.add(mesh(new THREE.BoxGeometry(0.018, 0.07, 0.015), iron, 0, -0.02, 0.125));
        if (ah.tier >= 3) for (const sd of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.012, 0.07, 5), mat(ah.kind === 'boar' ? '#f2ecdc' : '#d9c9a8'), sd * 0.1, 0.07, -0.02).rotateZ(-sd * 0.6));
      }
      g.position.set(0, ah.kind === 'leather' ? 0.035 : 0.04, -0.005);
      g.rotation.x = -0.1;
      put('head', this.headGroup, g);
    }
    /** the outer garment over the torso (vest / coat): the scarf is laid over it */
    let outer: Shell | null = null;
    if (eq.body === 'hidecoat') {
      // deerskin coat: longer than the vest, closed, with a fur collar
      const coat = new Shell(
        [
          [-0.16, 0.16, 0.1, 0.1],
          [-0.06, 0.15, 0.095, 0.094],
          [0.0, 0.134, 0.09, 0.089],
          [0.07, 0.121, 0.086, 0.086, 0.002],
          [0.15, 0.132, 0.09, 0.091, 0.006],
          [0.22, 0.15, 0.096, 0.097, 0.01, 0.022],
          [0.275, 0.161, 0.098, 0.098, 0.01, 0.038],
          [0.33, 0.167, 0.095, 0.097, 0.006, 0.014],
          [0.375, 0.17, 0.086, 0.09],
        ],
        4,
      );
      outer = coat;
      const g = new THREE.Group();
      g.add(mesh(coat.geometry(30), new THREE.MeshStandardMaterial({ color: '#8a5a35', roughness: 0.85, side: THREE.DoubleSide })));
      const collar = mesh(new THREE.TorusGeometry(0.075, 0.026, 6, 20), mat('#d9b98a', 1), 0, 0.385, 0.005);
      collar.rotation.x = Math.PI / 2;
      g.add(collar);
      for (const y of [-0.08, 0.02, 0.12, 0.22]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.012, 0.012), mat('#e8dcc0'), 0, y, 0.1 + (y > 0.2 ? 0.004 : 0)));
      put('body', this.torso, g);
    }
    if (eq.body === 'vest' || eq.body === 'scalevest') {
      // a leather shell slightly larger than the torso, open at the neck
      const vest = new Shell(
        [
          [0.0, 0.125, 0.084, 0.083],
          [0.07, 0.113, 0.08, 0.08, 0.002],
          [0.15, 0.125, 0.084, 0.085, 0.006],
          [0.22, 0.143, 0.09, 0.091, 0.01, 0.022],
          [0.275, 0.154, 0.092, 0.092, 0.01, 0.038],
          [0.33, 0.16, 0.089, 0.091, 0.006, 0.014],
          [0.37, 0.164, 0.08, 0.085],
        ],
        4,
      );
      outer = vest;
      const g = new THREE.Group();
      const scales = eq.body === 'scalevest';
      g.add(mesh(vest.geometry(30), new THREE.MeshStandardMaterial({ color: scales ? '#6f7d74' : '#7a4a2a', roughness: scales ? 0.4 : 0.75, metalness: scales ? 0.3 : 0, side: THREE.DoubleSide })));
      if (scales)
        for (let k = 0; k < 18; k++) {
          // rows of shiny scales on the front
          const row = Math.floor(k / 6);
          const sc = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 6), mat(k % 2 ? '#c8d8d0' : '#a8b8b0', 0.3), ((k % 6) - 2.5) * 0.034, 0.06 + row * 0.08, 0.09 + row * 0.004);
          sc.rotation.x = Math.PI / 2;
          g.add(sc);
        }
      else for (const y of [0.08, 0.16, 0.24]) g.add(mesh(new THREE.SphereGeometry(0.008, 6, 4), mat('#d9cfc0'), 0, y, 0.09 + (y > 0.2 ? 0.006 : 0)));
      put('body', this.torso, g);
    }
    if (eq.hands === 'furgloves')
      for (const hnd of this.hands) {
        const g = new THREE.Group();
        const palm = mesh(new THREE.SphereGeometry(1, 10, 8), mat('#a08a6a', 0.95), 0, -0.05, 0.003);
        palm.scale.set(0.025, 0.062, 0.043);
        g.add(palm);
        g.add(mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.055, 10), mat('#e8dcc0', 1), 0, 0.008, 0));
        put('hands', hnd, g);
      }
    if (eq.hands === 'gloves')
      for (const hnd of this.hands) {
        const g = new THREE.Group();
        const palm = mesh(new THREE.SphereGeometry(1, 10, 8), mat('#d39a48'), 0, -0.05, 0.003);
        palm.scale.set(0.022, 0.06, 0.04);
        g.add(palm);
        g.add(mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.05, 10), mat('#8a5a25'), 0, 0.005, 0));
        put('hands', hnd, g);
      }
    const ab = AR(eq.body);
    if (ab) {
      const [c0, c1] = ARMOR_COLOR[ab.kind];
      const long = ab.kind === 'fur' || ab.kind === 'boar';
      const sh = new Shell(
        long
          ? [[-0.16, 0.16, 0.1, 0.1], [-0.06, 0.15, 0.095, 0.094], [0.0, 0.134, 0.09, 0.089], [0.07, 0.121, 0.086, 0.086, 0.002], [0.15, 0.132, 0.09, 0.091, 0.006], [0.22, 0.15, 0.096, 0.097, 0.01, 0.022], [0.275, 0.161, 0.098, 0.098, 0.01, 0.038], [0.33, 0.167, 0.095, 0.097, 0.006, 0.014], [0.375, 0.17, 0.086, 0.09]]
          : [[0.0, 0.125, 0.084, 0.083], [0.07, 0.113, 0.08, 0.08, 0.002], [0.15, 0.125, 0.084, 0.085, 0.006], [0.22, 0.143, 0.09, 0.091, 0.01, 0.022], [0.275, 0.154, 0.092, 0.092, 0.01, 0.038], [0.33, 0.16, 0.089, 0.091, 0.006, 0.014], [0.37, 0.164, 0.08, 0.085]],
        4,
      );
      outer = sh;
      const g = new THREE.Group();
      g.add(mesh(sh.geometry(30), new THREE.MeshStandardMaterial({ color: c0, roughness: ab.kind === 'fur' ? 0.95 : ab.kind === 'boar' ? 0.6 : 0.75, side: THREE.DoubleSide })));
      if (ab.kind === 'fur') {
        g.add(mesh(new THREE.TorusGeometry(0.075, 0.022 + ab.tier * 0.006, 6, 20).rotateX(Math.PI / 2), mat(c1, 1), 0, 0.385, 0.005));
        if (ab.tier >= 2) g.add(sc(mesh(new THREE.TorusGeometry(0.15, 0.014, 5, 24).rotateX(Math.PI / 2), mat(c1, 1), 0, -0.15, 0), 1, 1, 0.66));
      } else if (ab.kind === 'leather') {
        for (const y of [0.08, 0.16, 0.24]) g.add(mesh(new THREE.SphereGeometry(0.008, 6, 4), mat('#d9cfc0'), 0, y, 0.09 + (y > 0.2 ? 0.006 : 0)));
        if (ab.tier >= 2) g.add(mesh(new THREE.BoxGeometry(0.2, 0.02, 0.012), mat(c1), 0, 0.03, 0.088));
        if (ab.tier >= 3) for (const sd of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.22, 0.008), iron, sd * 0.05, 0.16, 0.094));
      } else {
        // rows of plates on the front: bone plates / iron-banded boar hide
        const rows = ab.tier + 1;
        for (let r = 0; r < rows; r++) {
          const y = 0.04 + r * (0.28 / rows);
          if (ab.kind === 'boar') g.add(mesh(new THREE.BoxGeometry(0.2, 0.014, 0.01), iron, 0, y, 0.094 + y * 0.02));
          else for (let k = 0; k < 4; k++) g.add(mesh(new THREE.BoxGeometry(0.036, 0.05, 0.008), mat(k % 2 ? c0 : '#e8e0c8', 0.5), (k - 1.5) * 0.042, y, 0.092 + y * 0.02));
        }
      }
      // master pieces: shoulder guards
      if (ab.tier >= 3) for (const sd of [-1, 1]) {
        const p = mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), ab.kind === 'boar' ? iron : mat(ab.kind === 'fur' ? c1 : c0, 0.6), sd * 0.16, 0.36, 0);
        p.scale.set(1, 0.6, 1);
        g.add(p);
      }
      put('body', this.torso, g);
    }
    const aw = AR(eq.hands);
    if (aw) {
      const [c0, c1] = ARMOR_COLOR[aw.kind];
      for (const hnd of this.hands) {
        const g = new THREE.Group();
        const palm = mesh(new THREE.SphereGeometry(1, 10, 8), mat(c0, aw.kind === 'fur' ? 0.95 : 0.7), 0, -0.05, 0.003);
        palm.scale.set(0.024, 0.061, 0.042);
        g.add(palm);
        g.add(mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.04 + aw.tier * 0.015, 10), mat(aw.kind === 'fur' ? c1 : c0, 0.8), 0, 0.006, 0));
        if (aw.kind === 'bone' || aw.kind === 'boar' || aw.tier >= 3) g.add(mesh(new THREE.BoxGeometry(0.05, 0.035, 0.012), aw.kind === 'boar' || aw.kind === 'leather' ? iron : mat(c1, 0.5), 0, -0.06, 0.03));
        put('hands', hnd, g);
      }
    }
    const al = AR(eq.legs);
    if (al) {
      const [c0, c1] = ARMOR_COLOR[al.kind];
      const soft = al.kind === 'leather' || al.kind === 'fur';
      if (soft) {
        // the seat of the trousers over the jeans' hips
        const seat = new Shell([[0.735, 0.04, 0.03, 0.04], [0.755, 0.088, 0.058, 0.068], [0.79, 0.15, 0.08, 0.092, 0, 0, 0.022], [0.84, 0.178, 0.09, 0.102, 0, 0, 0.04], [0.895, 0.173, 0.091, 0.098, 0, 0, 0.024], [0.95, 0.14, 0.085, 0.085], [0.975, 0.125, 0.08, 0.079]], 5);
        put('legs', this.body, mesh(seat.geometry(32), new THREE.MeshStandardMaterial({ color: c0, roughness: al.kind === 'fur' ? 0.95 : 0.75 })));
      }
      for (const [leg, knee] of [[this.legL, this.kneeL], [this.legR, this.kneeR]] as const) {
        if (soft) {
          // trousers a little wider than the jeans, down into the boots
          const m = new THREE.MeshStandardMaterial({ color: c0, roughness: al.kind === 'fur' ? 0.95 : 0.75 });
          const th = new Shell([[-0.445, 0.054, 0.055, 0.053], [-0.36, 0.062, 0.064, 0.061], [-0.24, 0.073, 0.075, 0.073], [-0.11, 0.084, 0.084, 0.087], [0.0, 0.09, 0.087, 0.092], [0.04, 0.07, 0.07, 0.07]], 5);
          put('legs', leg, mesh(th.geometry(18), m));
          const sn = new Shell([[-0.25, 0.054, 0.054, 0.057], [-0.2, 0.05, 0.048, 0.057], [-0.1, 0.057, 0.052, 0.067], [0.0, 0.057, 0.056, 0.057], [0.03, 0.04, 0.04, 0.04]], 5);
          put('legs', knee, mesh(sn.geometry(18), m));
          if (al.kind === 'fur') put('legs', knee, mesh(new THREE.TorusGeometry(0.056, 0.012 + al.tier * 0.004, 5, 16).rotateX(Math.PI / 2), mat(c1, 1), 0, -0.235, 0.004));
          if (al.tier >= 2) put('legs', knee, sc(mesh(new THREE.SphereGeometry(0.045, 10, 6), mat(al.kind === 'fur' ? c1 : '#5a3418', 0.8), 0, 0, 0.03), 1, 1, 0.6));
          if (al.tier >= 3 && al.kind === 'leather') put('legs', knee, mesh(new THREE.BoxGeometry(0.05, 0.16, 0.012), iron, 0, -0.12, 0.062));
        } else {
          // greaves: a shin plate and a knee cap; better ones also guard the thigh
          const pm = al.kind === 'boar' ? mat(c0, 0.6) : mat(c0, 0.5);
          put('legs', knee, mesh(new THREE.BoxGeometry(0.075, 0.2, 0.018), pm, 0, -0.13, 0.06));
          put('legs', knee, sc(mesh(new THREE.SphereGeometry(0.05, 10, 6), al.kind === 'boar' ? iron : mat(c1, 0.5), 0, 0, 0.03), 1, 1, 0.7));
          if (al.kind === 'boar') for (const y of [-0.07, -0.17]) put('legs', knee, mesh(new THREE.BoxGeometry(0.08, 0.012, 0.022), iron, 0, y, 0.062));
          if (al.tier >= 2) put('legs', leg, mesh(new THREE.BoxGeometry(0.1, 0.2, 0.02), pm, 0, -0.22, 0.078));
          if (al.tier >= 3) put('legs', leg, mesh(new THREE.BoxGeometry(0.1, 0.014, 0.024), al.kind === 'boar' ? iron : mat(c1), 0, -0.16, 0.088));
        }
      }
    }
    if (['sack', 'bag', 'framepack', 'huntpack', 'badgerpack', 'stagpack'].includes(eq.back ?? '')) {
      const g = new THREE.Group();
      if (eq.back === 'framepack' || eq.back === 'badgerpack' || eq.back === 'stagpack') {
        // frame poles (wood, or antler on the stag pack) + a bag lashed on, taller than the other packs
        const pole = mat(eq.back === 'stagpack' ? '#d9c9a8' : '#7a5634');
        const big = eq.back === 'framepack' ? 1 : eq.back === 'badgerpack' ? 1.1 : 1.18;
        const [bc, lc] = eq.back === 'framepack' ? ['#8a6a46', '#6e4628'] : eq.back === 'badgerpack' ? ['#6a6660', '#1a1a1a'] : ['#7a4a2e', '#5a3520'];
        for (const sd of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52 * big, 6), pole, sd * 0.11 * big, 0.24 * big, -0.2));
        g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24 * big, 6).rotateZ(Math.PI / 2), pole, 0, 0.47 * big, -0.2));
        g.add(mesh(new THREE.BoxGeometry(0.22 * big, 0.3 * big, 0.13 * big), mat(bc), 0, 0.24 * big, -0.165 - (big - 1) * 0.06));
        g.add(mesh(new THREE.BoxGeometry(0.225 * big, 0.08, 0.135 * big), mat(lc), 0, 0.36 * big, -0.163 - (big - 1) * 0.06));
      } else if (eq.back === 'huntpack') {
        g.add(mesh(new THREE.BoxGeometry(0.27, 0.28, 0.13), mat('#9a5a2a'), 0, 0.22, -0.16));
        g.add(mesh(new THREE.BoxGeometry(0.275, 0.1, 0.135), mat('#d9752a', 0.95), 0, 0.33, -0.158));
        g.add(mesh(new THREE.BoxGeometry(0.16, 0.1, 0.04), mat('#9a5a2a'), 0, 0.15, -0.235));
      } else if (eq.back === 'sack') {
        g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.26, 10), mat('#a68b5b'), 0, 0.2, -0.17));
        g.add(mesh(new THREE.ConeGeometry(0.1, 0.07, 10), mat('#a68b5b'), 0, 0.365, -0.17));
      } else {
        g.add(mesh(new THREE.BoxGeometry(0.26, 0.24, 0.11), mat('#8a5a35'), 0, 0.22, -0.155));
        g.add(mesh(new THREE.BoxGeometry(0.265, 0.1, 0.115), mat('#6e4628'), 0, 0.3, -0.153));
        g.add(mesh(new THREE.BoxGeometry(0.04, 0.04, 0.01), mat('#d9a62c'), 0, 0.27, -0.095));
      }
      // shoulder straps
      for (const sd of [-1, 1]) {
        const st = mesh(new THREE.BoxGeometry(0.022, 0.012, 0.2), mat('#5a3a1e'), sd * 0.085, 0.405, -0.005);
        st.rotation.x = 0.05;
        g.add(st);
        g.add(mesh(new THREE.BoxGeometry(0.022, 0.2, 0.01), mat('#5a3a1e'), sd * 0.085, 0.3, 0.088));
      }
      put('back', this.torso, g);
    }
    if (eq.charm === 'foxscarf') {
      const g = new THREE.Group();
      const fur = mat('#d9752a', 0.95);
      const ring = mesh(new THREE.TorusGeometry(0.068, 0.03, 6, 18), fur, 0, 0.39, 0.0);
      ring.rotation.x = Math.PI / 2 - 0.15;
      g.add(ring);
      if (outer) {
        // worn over a vest / coat: a wider loop and the hanging end laid on the garment's surface
        ring.scale.set(1.45, 1.2, 1);
        ring.position.y = 0.395;
        const top = outer.at(0.35, 0.3, 0.02);
        const bot = outer.at(0.2, 0.3, 0.02);
        const len = top.distanceTo(bot);
        const end = mesh(new THREE.BoxGeometry(0.05, len, 0.025), fur);
        end.position.copy(top).add(bot).multiplyScalar(0.5);
        end.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
        end.rotateZ(0.08);
        g.add(end);
        const tip = mesh(new THREE.BoxGeometry(0.052, 0.035, 0.027), mat('#f2ead8', 1));
        tip.position.copy(outer.at(0.19, 0.3, 0.022));
        tip.quaternion.copy(end.quaternion);
        g.add(tip);
      } else {
        const end = mesh(new THREE.BoxGeometry(0.05, 0.16, 0.025), fur, 0.04, 0.31, 0.095);
        end.rotation.z = 0.15;
        g.add(end);
        g.add(mesh(new THREE.BoxGeometry(0.052, 0.035, 0.027), mat('#f2ead8', 1), 0.052, 0.225, 0.097));
      }
      put('charm', this.torso, g);
    }
    if (eq.belt) {
      // the belt round the waist
      const g = new THREE.Group();
      const ring = mesh(new THREE.TorusGeometry(0.122, eq.belt === 'ropebelt' ? 0.009 : 0.012, 5, 28), mat(eq.belt === 'ropebelt' ? '#c9a46b' : eq.belt === 'eelbelt' ? '#3f4a2e' : eq.belt === 'bandolier' ? '#5a3d27' : eq.belt === 'stagbelt' ? '#7a4a2e' : '#6e4628'), 0, -0.012, 0);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(1, 0.66, 1);
      g.add(ring);
      if (eq.belt !== 'ropebelt') g.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.01), mat('#d9a62c', 0.4), 0, -0.012, 0.083));
      if (eq.belt === 'bandolier') {
        // diagonal strap with shells across the chest
        const strap = mesh(new THREE.BoxGeometry(0.04, 0.48, 0.012), mat('#5a3d27'), 0, 0.19, 0.104);
        strap.rotation.z = 0.62;
        g.add(strap);
        const back = mesh(new THREE.BoxGeometry(0.04, 0.48, 0.012), mat('#5a3d27'), 0, 0.19, -0.1);
        back.rotation.z = -0.62;
        g.add(back);
        for (let k = 0; k < 6; k++) {
          const sh = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6), mat('#c23b2f'), 0, 0, 0);
          const tt = (k - 2.5) * 0.055;
          sh.position.set(-Math.sin(0.62) * tt, 0.19 + Math.cos(0.62) * tt, 0.113);
          sh.rotation.z = 0.62;
          g.add(sh);
        }
      }
      // modules on the belt: hips first, then the back of the belt
      const spots: [number, number, number][] = [
        [-0.13, 0.0, 0.02],
        [0.13, 0.0, 0.02],
        [-0.085, -0.075, -1],
        [0.085, -0.075, -1],
        [0, -0.1, -1],
      ];
      (eq.mt ?? '').split(',').forEach((m, k) => {
        if (!m || !spots[k]) return;
        const [x, z, f] = spots[k];
        const o = this.moduleMesh(m, mat, mesh, true);
        o.position.set(x, -0.03, z);
        o.rotation.y = f < 0 ? Math.PI : x < 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(o);
      });
      put('belt', this.torso, g);
    }
    // modules on the backpack: on its sides and under it
    // a quiver worn straight on the back (no pack): across the back, arrows over the right shoulder
    if (eq.back && eq.back.startsWith('quiver')) {
      const g = new THREE.Group();
      const o = this.moduleMesh(eq.back, mat, mesh, false);
      o.position.set(0.05, 0.22, -0.13);
      o.rotation.z = -0.45;
      g.add(o);
      g.add(mesh(new THREE.BoxGeometry(0.02, 0.5, 0.01), mat('#4a3020'), 0, 0.2, 0.105));
      g.children[1].rotation.z = 0.7;
      put('back', this.torso, g);
    }
    if (eq.back && eq.mb) {
      const g = new THREE.Group();
      const spots: [number, number, number][] = [
        [-0.15, 0.2, -0.17],
        [0.15, 0.2, -0.17],
        [0, 0.06, -0.24],
        [0, 0.4, -0.27],
      ];
      eq.mb.split(',').forEach((m, k) => {
        if (!m || !spots[k]) return;
        const [x, y, z] = spots[k];
        const o = this.moduleMesh(m, mat, mesh, false);
        o.position.set(x, y, z);
        if (m.startsWith('quiver')) {
          // across the back, arrows over the shoulder
          o.position.set(x * 0.6, 0.27, -0.25);
          o.rotation.z = x <= 0 ? -0.45 : 0.45;
        } else o.rotation.y = x < 0 ? -Math.PI / 2 : x > 0 ? Math.PI / 2 : Math.PI;
        g.add(o);
      });
      put('backmods', this.torso, g);
    }
    // thigh bag on the right leg, strapped round the thigh
    if (eq.leg === 'legbag' || eq.leg === 'deerlegbag' || eq.leg === 'badgerlegbag') {
      const g = new THREE.Group();
      const c = eq.leg === 'legbag' ? '#7a5a3a' : eq.leg === 'badgerlegbag' ? '#6a6660' : '#8a6a46';
      g.add(mesh(new THREE.BoxGeometry(0.035, 0.14, 0.1), mat(c), -0.088, -0.17, 0.005));
      g.add(mesh(new THREE.BoxGeometry(0.038, 0.045, 0.104), mat('#5a3a1e'), -0.09, -0.115, 0.005));
      for (const y of [-0.13, -0.22]) {
        const st = mesh(new THREE.TorusGeometry(0.072, 0.006, 4, 16), mat('#3a2414'), 0, y, 0);
        st.rotation.x = Math.PI / 2;
        g.add(st);
      }
      put('leg', this.legR, g);
    }
    if (eq.charm === 'luckypaw') {
      const g = new THREE.Group();
      const cord = mesh(new THREE.TorusGeometry(0.075, 0.0025, 4, 20), mat('#d23b2a'), 0, 0.395, 0.035);
      cord.rotation.x = Math.PI / 2 - 0.5;
      g.add(cord);
      const paw = mesh(new THREE.CapsuleGeometry(0.013, 0.03, 3, 8), mat('#efe6d6'), 0, 0.33, 0.106);
      g.add(paw);
      put('charm', this.torso, g);
    }
  }

  /** Move with WASD relative to the camera yaw; face the aim point (shooter style). */
  update(dt: number, input: Input, camYaw: number, aim: THREE.Vector3 | null, col: Colliders): void {
    let fx = 0;
    let fz = 0;
    if (!this.frozen) {
      if (input.isDown('KeyW')) fz -= 1;
      if (input.isDown('KeyS')) fz += 1;
      if (input.isDown('KeyA')) fx -= 1;
      if (input.isDown('KeyD')) fx += 1;
    }
    let analog = 1;
    if (!this.frozen && input.enabled && (input.moveX || input.moveY)) {
      fx = input.moveX;
      fz = input.moveY;
      analog = Math.min(1, Math.hypot(fx, fz));
    }
    const len = Math.hypot(fx, fz);
    // crouch toggle (only where jumping is allowed: not in a fight, a window or a scripted action)
    if (this.crouched && (!this.canJump || this.frozen || this.dead || this.scripted || this.seated)) this.crouched = false;
    else if (this.canJump && !this.frozen && !this.dead && !this.seated && ['ControlLeft', 'ControlRight', 'KeyC', 'Crouch'].some((k) => input.wasPressed(k)))
      this.crouched = !this.crouched;
    let running = input.isDown('ShiftLeft') || input.isDown('ShiftRight') || (input.enabled && input.analogRun);
    // sprint only forwards (W, W+A, W+D): forward component must dominate or equal the side one
    const fwd = len > 0 ? -fz / len : 0;
    if (fwd < 0.6 || this.crouched) running = false;
    // strafing is a bit slower, back-pedalling much slower
    const dirMul = fwd >= 0.6 ? 1 : fwd > -0.3 ? 0.85 : 0.6;
    const speed = (running ? this.runSpeed : this.walkSpeed) * (running ? 1 : Math.max(0.35, analog)) * dirMul * this.speedMul * (this.crouched ? 0.45 : 1);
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
    if (!this.scripted) {
      const r = col.resolve(nx, nz, this.radius);
      this.pos.x = r.x;
      this.pos.z = r.z;
    }
    // jump (simple ballistic hop, ~0.75 m); the floor can be raised (roof, pier) or drop away (walking off the roof)
    if (!this.scripted) {
      const floor = this.floorAt ? this.floorAt(this.pos.x, this.pos.z, this.pos.y) : 0;
      this.floorY = floor;
      const grounded = this.pos.y <= floor + 0.03 && this.vy <= 0;
      if (grounded) {
        this.pos.y = floor; // walking up / down a slope
        this.vy = 0;
      }
      // Space while crouched = stand up (no jump)
      if (this.crouched && input.wasPressed('Space')) this.crouched = false;
      else if (grounded && this.canJump && !this.drawingBow && !this.frozen && !this.dead && input.wasPressed('Space')) {
        this.vy = 4.3;
        this.jumps++;
      }
      if (this.vy !== 0 || this.pos.y > floor) {
        this.vy -= 12.5 * dt;
        this.pos.y = Math.max(floor, this.pos.y + this.vy * dt);
        if (this.pos.y === floor) {
          if (this.vy < -7) this.onHardLanding?.(-this.vy);
          this.vy = 0;
        }
      }
    }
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

    // movement in body space (for strafe / back-pedal animation)
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    this.localFwd = this.vel.x * sy + this.vel.z * cy;
    this.localSide = this.vel.x * cy - this.vel.z * sy;
    this.animate(dt, this.vel.length() / this.runSpeed);
  }
  private localFwd = 0;
  private localSide = 0;
  private sideMix = 0;

  private animate(dt: number, amt: number): void {
    this.moveAmt += (amt - this.moveAmt) * Math.min(1, dt * 10);
    const m = this.moveAmt;
    this.phase += dt * (6 + m * 7);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    const swingA = m * 1.1;
    // gait blend: forward/back walk vs. side-step shuffle
    const v = Math.hypot(this.localFwd, this.localSide);
    const ratio = v > 0.3 ? Math.abs(this.localSide) / v : 0;
    const sideT = THREE.MathUtils.clamp((ratio - 0.75) / 0.2, 0, 1);
    this.sideMix += (sideT - this.sideMix) * Math.min(1, dt * 8);
    const sm = this.sideMix;
    const fwdSign = v > 0.3 && this.localFwd < -0.3 * v ? -1 : 1;
    const sideDir = this.localSide >= 0 ? 1 : -1; // +1 = towards her left (+X)
    const fw = (1 - sm) * fwdSign;
    // side-step: legs open and close (never cross much), lead leg in the direction of travel
    const open = Math.max(-0.12, s) * 0.42 * sm * Math.min(1, m * 2.2);
    const lead = Math.max(0, c) * 0.1 * sm * Math.min(1, m * 2.2);
    this.legL.rotation.z = -0.035 + open + (sideDir > 0 ? lead : 0);
    this.legR.rotation.z = 0.035 - open - (sideDir < 0 ? lead : 0);
    this.legL.rotation.x = s * swingA * fw;
    this.legR.rotation.x = -s * swingA * fw;
    this.kneeL.rotation.x = Math.max(0, -c) * swingA * 1.1 * (1 - sm) + sm * m * (0.25 + Math.abs(s) * 0.25);
    this.kneeR.rotation.x = Math.max(0, c) * swingA * 1.1 * (1 - sm) + sm * m * (0.25 + Math.abs(s) * 0.25);
    this.armL.rotation.x = -s * swingA * 0.8 * (1 - sm * 0.8);
    this.elbowL.rotation.x = -0.2 - m * 0.6;
    let swingTorsoY = 0;
    let swingTorsoX = 0;
    if (this.pose === 'gun' && this.swing < 0) {
      this.armR.rotation.x = -Math.PI / 2 + 0.1 - this.recoil * 0.6;
      this.elbowR.rotation.x = 0;
      this.armL.rotation.x = -1.2;
      this.elbowL.rotation.x = -0.6;
      this.recoil = Math.max(0, this.recoil - dt * 6);
    } else if (this.swing < 0) {
      this.armR.rotation.x = s * swingA * 0.8 * (1 - sm * 0.8);
      this.elbowR.rotation.x = -0.2 - m * 0.6;
    } else {
      // attack: neutral -> wind-up -> strike -> recover; the pose set depends on the weapon
      const p = this.swing;
      const K = SWING_KEYS[this.swingStyle];
      const N = SWING_NEUTRAL;
      let a: SwingPose, b: SwingPose, k: number;
      if (p < 0.3) [a, b, k] = [N, K.w, ease(p / 0.3)];
      else if (p < 0.5) [a, b, k] = [K.w, K.s, ease((p - 0.3) / 0.2)];
      else [a, b, k] = [K.s, N, ease((p - 0.5) / 0.5)];
      const lerp = (i: number) => a[i] + (b[i] - a[i]) * k;
      this.armR.rotation.x = lerp(0);
      this.armR.rotation.z = -0.11 + lerp(1);
      this.elbowR.rotation.x = lerp(2);
      swingTorsoY = lerp(3);
      swingTorsoX = lerp(4);
    }
    if (this.swing < 0) this.armR.rotation.z = -0.11;
    const bob = Math.abs(s) * 0.05 * m;
    this.body.position.y = bob;
    if (this.dead) {
      this.body.rotation.x = Math.min(Math.PI / 2, this.body.rotation.x + dt * 4);
      this.body.position.y = 0.15;
      this.body.rotation.z = 0;
    } else {
      this.body.rotation.x = 0;
      // lean slightly into a side-step
      this.body.rotation.z = -sideDir * 0.07 * sm * Math.min(1, m * 2);
    }
    this.torso.rotation.y = s * 0.12 * m * (1 - sm) + swingTorsoY;
    this.torso.rotation.x = m * 0.12 * (fwdSign > 0 ? 1 : -0.4) * (1 - sm * 0.6) + swingTorsoX;
    this.hairBack.rotation.x = 0.05 + m * 0.22 + Math.sin(this.phase * 2) * 0.04 * m;
    this.applyAct(dt);
    // in the air: tuck the legs, reach up with the left arm (grabbing apples)
    const air = this.scripted ? 0 : Math.max(0, Math.min(1, (this.pos.y - this.floorY) / 0.3));
    if (air > 0) {
      this.kneeL.rotation.x += air * 0.7;
      this.kneeR.rotation.x += air * 0.5;
      this.legL.rotation.x -= air * 0.35;
      this.armL.rotation.x = -2.6 * air + this.armL.rotation.x * (1 - air);
      this.elbowL.rotation.x = -0.15;
      if (this.swing < 0 && this.pose !== 'gun') this.armR.rotation.x = -0.6 * air + this.armR.rotation.x * (1 - air);
    }
  }

  /** kneel = one knee down, petting at head height (Max sitting); kneelLow = same, hand down to a belly;
   *  bend = knees soft, leaning over to scratch a standing dog's rump; throw = overhand toss; give = crouch + hand out */
  private applyAct(dt: number): void {
    // crouch: hips down, knees bent, leaning forward – added on top of the walk cycle (sneaking)
    this.crouchBlend += ((this.crouched ? 1 : 0) - this.crouchBlend) * Math.min(1, dt * 10);
    const cb = this.crouchBlend;
    if (cb > 0.002) {
      this.body.position.y -= 0.29 * cb;
      this.legL.rotation.x -= 1.0 * cb;
      this.legR.rotation.x -= 1.0 * cb;
      this.kneeL.rotation.x += 1.7 * cb;
      this.kneeR.rotation.x += 1.7 * cb;
      this.torso.rotation.x += (this.pose === 'gun' ? 0.18 : 0.38) * cb;
      this.elbowL.rotation.x -= 0.3 * cb;
    }
    // sitting: thighs forward, shins down, hips lowered to the seat
    this.seatBlend += ((this.seated ? 1 : 0) - this.seatBlend) * Math.min(1, dt * 8);
    const sb = this.seatBlend;
    if (sb > 0.002) {
      const sm = (o: THREE.Object3D, ax: 'x' | 'y' | 'z', v: number) => (o.rotation[ax] += (v - o.rotation[ax]) * sb);
      this.body.position.y += (-0.42 - this.body.position.y) * sb;
      sm(this.legL, 'x', -1.5);
      sm(this.legR, 'x', -1.45);
      sm(this.kneeL, 'x', 1.5);
      sm(this.kneeR, 'x', 1.4);
      sm(this.legL, 'z', -0.08);
      sm(this.legR, 'z', 0.08);
      sm(this.torso, 'x', -0.05);
    }
    if (this.act !== 'none') this.actPose = this.act;
    this.actBlend += ((this.act !== 'none' ? 1 : 0) - this.actBlend) * Math.min(1, dt * (this.actPose === 'throw' ? 14 : 7));
    this.actT += dt;
    const a = this.actBlend;
    if (a < 0.002 || this.actPose === 'none') return;
    const T = this.actT;
    const mix = (o: THREE.Object3D, ax: 'x' | 'y' | 'z', v: number) => (o.rotation[ax] += (v - o.rotation[ax]) * a);
    const stroke = Math.sin(T * 9);
    switch (this.actPose) {
      case 'kneel':
      case 'kneelLow':
      case 'give': {
        const low = this.actPose === 'kneelLow';
        this.body.position.y += (-0.4 - this.body.position.y) * a;
        mix(this.legL, 'x', -1.45);
        mix(this.kneeL, 'x', 1.45);
        mix(this.legR, 'x', 0.12);
        mix(this.kneeR, 'x', 1.6);
        mix(this.torso, 'x', low ? 0.5 : 0.12);
        mix(this.torso, 'y', 0);
        if (this.actPose === 'give') {
          mix(this.armR, 'x', -1.25);
          mix(this.elbowR, 'x', -0.15);
        } else {
          mix(this.armR, 'x', (low ? -0.75 : -1.7) + stroke * 0.14);
          mix(this.elbowR, 'x', (low ? -0.25 : -0.45) + Math.sin(T * 9 + 1.2) * 0.18);
          mix(this.armR, 'z', -0.11 + stroke * 0.05);
        }
        mix(this.armL, 'x', -0.35);
        mix(this.elbowL, 'x', -1.0);
        break;
      }
      case 'bend': {
        this.body.position.y += (-0.1 - this.body.position.y) * a;
        mix(this.legL, 'x', -0.4);
        mix(this.kneeL, 'x', 0.7);
        mix(this.legR, 'x', -0.25);
        mix(this.kneeR, 'x', 0.55);
        mix(this.torso, 'x', 0.62);
        mix(this.torso, 'y', 0);
        // quick scratching with the fingertips
        mix(this.armR, 'x', -0.55 + Math.sin(T * 16) * 0.1);
        mix(this.elbowR, 'x', -0.35 + Math.sin(T * 16 + 1) * 0.2);
        mix(this.armL, 'x', -0.2);
        mix(this.elbowL, 'x', -0.5);
        break;
      }
      case 'cast': {
        // rod back over the shoulder (0–0.3 s), flick forward (0.3–0.5 s), then hold it out
        const k = T < 0.3 ? T / 0.3 : T < 0.5 ? 1 + (T - 0.3) / 0.2 : 2;
        const lerp = (x0: number, x1: number, x2: number) => (k <= 1 ? x0 + (x1 - x0) * k : x1 + (x2 - x1) * (k - 1));
        mix(this.armR, 'x', lerp(-0.9, -2.9, -1.05));
        mix(this.elbowR, 'x', lerp(-0.5, -1.2, -0.35));
        mix(this.armL, 'x', lerp(-0.6, -0.4, -0.85));
        mix(this.elbowL, 'x', -0.9);
        mix(this.torso, 'y', lerp(0, -0.3, 0.1));
        break;
      }
      case 'rod': {
        // holding the rod out over the water, the left hand on the reel; a little nervous bob
        mix(this.armR, 'x', -1.0 + Math.sin(T * 1.7) * 0.04);
        mix(this.elbowR, 'x', -0.4);
        mix(this.armL, 'x', -0.85);
        mix(this.elbowL, 'x', -0.95);
        break;
      }
      case 'reel': {
        // strike! rod jerks up, then she cranks the reel
        const up = Math.min(1, T / 0.25);
        mix(this.armR, 'x', -1.0 - up * 1.1 + Math.sin(T * 14) * 0.06);
        mix(this.elbowR, 'x', -0.5 - up * 0.3);
        mix(this.armL, 'x', -1.0 + Math.sin(T * 16) * 0.25);
        mix(this.elbowL, 'x', -1.1 + Math.cos(T * 16) * 0.3);
        mix(this.torso, 'x', -0.1 * up);
        break;
      }
      case 'show': {
        // holding the catch up with both hands
        mix(this.armR, 'x', -1.55);
        mix(this.elbowR, 'x', -0.7);
        mix(this.armL, 'x', -1.55);
        mix(this.elbowL, 'x', -0.7);
        mix(this.torso, 'x', -0.08);
        break;
      }
      case 'chop': {
        // two-handed overhead swing: lift (0–0.45 s), strike (0.45–0.6 s), stay down
        const k = T < 0.45 ? T / 0.45 : T < 0.6 ? 1 + (T - 0.45) / 0.15 : 2;
        const lerp = (x0: number, x1: number, x2: number) => (k <= 1 ? x0 + (x1 - x0) * k : x1 + (x2 - x1) * (k - 1));
        mix(this.armR, 'x', lerp(-0.6, -3.0, -0.75));
        mix(this.elbowR, 'x', lerp(-0.3, -0.9, -0.1));
        mix(this.armL, 'x', lerp(-0.6, -3.0, -0.75));
        mix(this.elbowL, 'x', lerp(-0.3, -0.9, -0.1));
        mix(this.torso, 'x', lerp(0, -0.2, 0.45));
        mix(this.legL, 'x', -0.25);
        mix(this.legR, 'x', 0.2);
        mix(this.kneeL, 'x', lerp(0.1, 0.1, 0.35));
        mix(this.kneeR, 'x', lerp(0.1, 0.1, 0.35));
        break;
      }
      case 'dig': {
        // shovel work, one swing per 1.25 s: thrust the blade down, lever it, lift and toss the dirt aside, back
        const u = (T % 1.25) / 1.25;
        const keys: [number, number, number, number, number][] = [
          // u, arms x, torso x (bend), torso y (twist), knees
          [0, -0.9, 0.15, 0, 0.15],
          [0.3, -0.45, 0.5, 0, 0.55],
          [0.55, -0.85, 0.3, 0, 0.35],
          [0.8, -1.5, 0.05, 0.55, 0.15],
          [1, -0.9, 0.15, 0, 0.15],
        ];
        let i = 0;
        while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
        const a = keys[i];
        const b = keys[i + 1];
        const k = (u - a[0]) / (b[0] - a[0]);
        const v = (j: number) => a[j] + (b[j] - a[j]) * k;
        mix(this.armR, 'x', v(1));
        mix(this.elbowR, 'x', -0.35);
        mix(this.armL, 'x', v(1) - 0.25);
        mix(this.elbowL, 'x', -0.6);
        mix(this.torso, 'x', v(2));
        mix(this.torso, 'y', v(3));
        mix(this.legL, 'x', -0.35);
        mix(this.legR, 'x', 0.15);
        mix(this.kneeL, 'x', v(4));
        mix(this.kneeR, 'x', v(4) * 0.7);
        break;
      }
      case 'climb': {
        // hand over hand, foot over foot
        const c = Math.sin(T * 6);
        mix(this.armR, 'x', -2.6 + c * 0.45);
        mix(this.armL, 'x', -2.6 - c * 0.45);
        mix(this.elbowR, 'x', -0.6 - Math.max(0, c) * 0.5);
        mix(this.elbowL, 'x', -0.6 - Math.max(0, -c) * 0.5);
        mix(this.legL, 'x', -0.7 - c * 0.5);
        mix(this.legR, 'x', -0.7 + c * 0.5);
        mix(this.kneeL, 'x', 1.0 + c * 0.4);
        mix(this.kneeR, 'x', 1.0 - c * 0.4);
        break;
      }
      case 'pick': {
        // reaching up into the branches
        const k = Math.min(1, T / 0.25);
        mix(this.armR, 'x', -2.95 * k);
        mix(this.elbowR, 'x', -0.1);
        mix(this.armL, 'x', -0.4);
        mix(this.torso, 'x', -0.12 * k);
        break;
      }
      case 'sit': {
        // resting on the bench: hands on the knees, slow breathing
        mix(this.armR, 'x', -0.75);
        mix(this.elbowR, 'x', -0.55 + Math.sin(T * 1.3) * 0.03);
        mix(this.armL, 'x', -0.75);
        mix(this.elbowL, 'x', -0.55);
        break;
      }
      case 'throw': {
        // wind-up behind the head (0–0.35 s), whip forward (0.35–0.5 s), follow through
        const k = T < 0.35 ? T / 0.35 : T < 0.5 ? 1 + (T - 0.35) / 0.15 : 2;
        const lerp = (x0: number, x1: number, x2: number) => (k <= 1 ? x0 + (x1 - x0) * k : x1 + (x2 - x1) * (k - 1));
        mix(this.armR, 'x', lerp(-0.3, -3.3, -1.2));
        mix(this.elbowR, 'x', lerp(-0.3, -1.5, -0.1));
        mix(this.torso, 'y', lerp(0, -0.45, 0.35));
        mix(this.torso, 'x', lerp(0, -0.12, 0.2));
        mix(this.armL, 'x', lerp(0, -1.2, -0.4));
        mix(this.legL, 'x', -0.3);
        mix(this.legR, 'x', 0.25);
        break;
      }
    }
  }
}

export type PlayerAct = 'none' | 'kneel' | 'kneelLow' | 'bend' | 'throw' | 'give' | 'cast' | 'rod' | 'reel' | 'show' | 'chop' | 'dig' | 'climb' | 'pick' | 'sit';
