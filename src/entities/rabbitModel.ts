// Procedural low-poly rabbit with six recognisable breeds, growth (kit -> slaughter weight),
// a continuous "blood-thirsty mutant" morph and procedural locomotion / one-shot actions.
//
// Conventions: the rabbit faces +Z, Y is up, origin is on the ground under the body centre.
// The rabbit's LEFT side is +X (facing +Z with +Y up). All modelling numbers below are metres
// for a medium adult (body ≈ 0.45 m long, ≈ 0.25 m tall); breed size, growth and mutation
// are applied as a uniform scale on an inner group, so the caller may freely move/rotate `root`.
//
// Markings are painted as per-face vertex colours on finely subdivided icosahedra, which
// keeps the flat-shaded low-poly look while allowing crisp spots / stripes / points.
import * as THREE from 'three';
import { rng } from '../world/lowpoly';

export type BreedId = 'nzw' | 'cal' | 'bo' | 'mb' | 'cs' | 'hyla' | 'bf' | 'vb' | 'ca';
export type RabbitAction = 'lunge' | 'stomp' | 'roar' | 'hit' | 'die';

export interface RabbitRig {
  root: THREE.Group; // origin on the ground under the body centre, rabbit faces +Z
  /** speed 0..1 (0 idle, 1 fast hopping). eating=true plays a nibbling head-down anim. */
  update(dt: number, s: { speed: number; eating?: boolean }): void;
  /** Growth scale for fattening: 0.55 (weaned kit) .. 1.0 (slaughter weight). Proportions: younger = relatively bigger head/ears. */
  setGrowth(g: number): void;
  /** 0 = normal rabbit, 1 = full blood-thirsty mutant. Must be continuous so it can be animated over ~3 s. */
  setMutation(m: number): void;
  /** One-shot procedural animations (mainly for the mutant boss). */
  play(a: RabbitAction): void;
  /** Meshes that can be hit (for raycasts / wound decals). */
  hitMeshes: THREE.Mesh[];
  /** Named anchor objects to attach wounds/effects to. */
  parts: {
    body: THREE.Object3D;
    head: THREE.Object3D;
    earL: THREE.Object3D;
    earR: THREE.Object3D;
    haunchL: THREE.Object3D;
    haunchR: THREE.Object3D;
  };
  /** Approx radius (m) of the body on the ground plane at current growth+mutation – for collisions. */
  radius(): number;
}

export const BREED_LOOK: Record<BreedId, { nameCs: string; nameEn: string; swatch: string }> = {
  nzw: { nameCs: 'Novozélandský bílý', nameEn: 'New Zealand White', swatch: '#f6f4ef' },
  cal: { nameCs: 'Kalifornský', nameEn: 'Californian', swatch: '#f4f1ea' },
  bo: { nameCs: 'Belgický obr', nameEn: 'Flemish Giant', swatch: '#857766' },
  mb: { nameCs: 'Moravský modrý', nameEn: 'Moravian Blue', swatch: '#6f7c8f' },
  cs: { nameCs: 'Český strakáč', nameEn: 'Czech Spotted', swatch: '#f5f3ee' },
  hyla: { nameCs: 'Hyla', nameEn: 'Hyla (meat hybrid)', swatch: '#f7f5f0' },
  bf: { nameCs: 'Burgundský', nameEn: 'Burgundy Fawn', swatch: '#d9924a' },
  vb: { nameCs: 'Vídeňský modrý', nameEn: 'Vienna Blue', swatch: '#5b687c' },
  ca: { nameCs: 'Český albín', nameEn: 'Czech Albin', swatch: '#fbfbf8' },
};

// ------------------------------------------------------------------ breed definitions

type Pattern = 'plain' | 'points' | 'agouti' | 'spotted';

interface BreedDef {
  size: number; // overall scale factor
  len: number; // body length factor
  wide: number; // body width factor
  tall: number; // body height factor
  ear: number; // ear length factor
  earW: number; // ear width factor
  fur: string; // main coat
  mark: string; // marking colour (points, spots, agouti ticking)
  light: string; // belly / eye ring (agouti)
  ears: string; // outer ear
  inner: string; // inner ear
  nose: string;
  eye: string;
  pattern: Pattern;
  tag?: boolean; // yellow commercial ear tag on the left ear
}

const WHITE = '#f6f4ef';
const ALBINO_EYE = '#d0283c';
const PINK_INNER = '#f0b2bb';
const PINK_NOSE = '#e597a6';

const BREEDS: Record<BreedId, BreedDef> = {
  nzw: {
    size: 1, len: 1, wide: 1.04, tall: 1, ear: 1, earW: 1,
    fur: WHITE, mark: WHITE, light: WHITE, ears: WHITE, inner: PINK_INNER, nose: PINK_NOSE, eye: ALBINO_EYE,
    pattern: 'plain',
  },
  cal: {
    size: 1, len: 1.02, wide: 1, tall: 1, ear: 1, earW: 1,
    fur: '#f4f1ea', mark: '#2a201c', light: '#f4f1ea', ears: '#2a201c', inner: '#5c4247', nose: '#3a2c2a', eye: ALBINO_EYE,
    pattern: 'points',
  },
  bo: {
    size: 1.35, len: 1.18, wide: 0.98, tall: 0.98, ear: 1.3, earW: 1.25,
    fur: '#87796a', mark: '#65574a', light: '#d9ccb3', ears: '#7a6c5b', inner: '#c89a94', nose: '#6b5450', eye: '#1b130f',
    pattern: 'agouti',
  },
  mb: {
    size: 1.2, len: 1.05, wide: 1, tall: 1, ear: 1.05, earW: 1.05,
    fur: '#6f7c8f', mark: '#6f7c8f', light: '#7c889a', ears: '#66738a', inner: '#ad939c', nose: '#4d5260', eye: '#2c3646',
    pattern: 'plain',
  },
  cs: {
    size: 1, len: 1.03, wide: 0.96, tall: 1, ear: 1.02, earW: 0.95,
    fur: '#f5f3ee', mark: '#18161a', light: '#f5f3ee', ears: '#18161a', inner: '#3e3238', nose: '#2c2428', eye: '#1b130f',
    pattern: 'spotted',
  },
  hyla: {
    size: 1.04, len: 0.95, wide: 1.2, tall: 1.06, ear: 0.82, earW: 1.05,
    fur: '#f7f5f0', mark: '#f7f5f0', light: '#f7f5f0', ears: '#f7f5f0', inner: PINK_INNER, nose: PINK_NOSE, eye: ALBINO_EYE,
    pattern: 'plain', tag: true,
  },
  // Burgundy Fawn: rusty fawn, cream eye rings / jaw / belly, long sturdy ears, brown eyes
  bf: {
    size: 1.12, len: 1.06, wide: 1, tall: 1.02, ear: 1.12, earW: 1.05,
    fur: '#d38a45', mark: '#c27a38', light: '#f0dcb8', ears: '#c98040', inner: '#e0a890', nose: '#a8705a', eye: '#4a2a16',
    pattern: 'agouti',
  },
  // Vienna Blue: deep dove blue-grey, blue-grey eyes, strong short ears
  vb: {
    size: 1.16, len: 1.05, wide: 1.02, tall: 1.02, ear: 0.95, earW: 1.08,
    fur: '#5b687c', mark: '#5b687c', light: '#66738a', ears: '#56637a', inner: '#9c8a98', nose: '#454a58', eye: '#4f6a86',
    pattern: 'plain',
  },
  // Czech Albin: white with a silver sheen, albino eyes, robust cylinder body
  ca: {
    size: 1.1, len: 1.06, wide: 1.06, tall: 1.0, ear: 0.96, earW: 1,
    fur: '#fbfbf8', mark: '#fbfbf8', light: '#fbfbf8', ears: '#f4f4f0', inner: PINK_INNER, nose: PINK_NOSE, eye: ALBINO_EYE,
    pattern: 'plain',
  },
};

// Gore / mutant palette
const BLOOD = '#8a0d16';
const BLOOD_FRESH = '#b5121d';
const VEIN = '#6b1840';
const FANG = '#fbf7ea';
const EYE_GLOW = new THREE.Color('#ff1a05');

// ------------------------------------------------------------------ small math helpers

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Egg-shaped body warp (unit space) plus a hunched-shoulder hump scaled by `hump` (0..1). */
function bodyWarp(v: THREE.Vector3, hump: number, out = new THREE.Vector3()): THREE.Vector3 {
  const x = v.x * (1 - 0.13 * v.z); // rump (−z) wider than chest
  let y = v.y * (1 - 0.1 * v.z);
  const z = v.z;
  if (v.y > 0) {
    const g = Math.exp(-(((v.z - 0.3) / 0.5) ** 2));
    y += hump * 0.5 * v.y * v.y * g; // muscular hunch over the shoulders
  }
  return out.set(x, y, z);
}

/** Outward surface normal of the warped body at unit direction n (numerical). */
function bodyNormal(n: THREE.Vector3, hump: number): THREE.Vector3 {
  const a = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const t1 = new THREE.Vector3().crossVectors(n, a).normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
  const e = 0.01;
  const p0 = bodyWarp(n, hump);
  const p1 = bodyWarp(n.clone().addScaledVector(t1, e).normalize(), hump).sub(p0);
  const p2 = bodyWarp(n.clone().addScaledVector(t2, e).normalize(), hump).sub(p0);
  const nn = new THREE.Vector3().crossVectors(p1, p2).normalize();
  if (nn.dot(p0) < 0) nn.negate();
  return nn;
}

type Paint = (p: THREE.Vector3, n: THREE.Vector3) => string;

/**
 * Icosphere (non-indexed, so every face can get its own colour) scaled to `radii`,
 * painted per face. `paint` gets the face centroid in parent space (after radii+offset)
 * and the unit direction. Optional `warp` deforms the unit sphere; `morph` adds a target.
 */
function paintedGeometry(
  detail: number,
  radii: THREE.Vector3,
  offset: THREE.Vector3,
  paint: Paint,
  warp?: (v: THREE.Vector3) => THREE.Vector3,
  morph?: (v: THREE.Vector3) => THREE.Vector3,
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const morphArr = morph ? new Float32Array(pos.count * 3) : null;
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    // face centroid direction
    const cen = new THREE.Vector3();
    for (let k = 0; k < 3; k++) cen.add(v.fromBufferAttribute(pos, i + k));
    cen.normalize();
    const wp = (warp ? warp(cen.clone()) : cen.clone()).multiply(radii).add(offset);
    c.set(paint(wp, cen));
    for (let k = 0; k < 3; k++) {
      col.set([c.r, c.g, c.b], (i + k) * 3);
      v.fromBufferAttribute(pos, i + k);
      if (morphArr && morph) {
        const m = morph(v.clone()).multiply(radii).add(offset);
        morphArr.set([m.x, m.y, m.z], (i + k) * 3);
      }
      const w = (warp ? warp(v.clone()) : v.clone()).multiply(radii).add(offset);
      pos.setXYZ(i + k, w.x, w.y, w.z);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (morphArr) g.morphAttributes.position = [new THREE.BufferAttribute(morphArr, 3)];
  g.computeVertexNormals();
  return g;
}

/** Rabbit ear: flat leaf shape with a "torn & notched" morph target for the mutant. */
function earGeometry(L: number, w: number, t: number, outward: number, rand: () => number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const torn = new Float32Array(pos.count * 3);
  // two notches (one on each edge) + a bitten-off tip
  const n1 = 0.42 + rand() * 0.15;
  const n2 = 0.62 + rand() * 0.12;
  const shape = (x: number, y: number, z: number) => {
    const yn = (y + 1) / 2;
    const prof = 0.5 + 0.55 * Math.sin(Math.PI * Math.min(1, yn * 0.95 + 0.05)) ** 0.7; // narrow base, pointed tip
    return new THREE.Vector3(x * w * prof, yn * L, z * t * (0.55 + 0.45 * prof));
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const yn = (y + 1) / 2;
    const p = shape(x, y, z);
    const q = p.clone();
    if (x * outward > 0.25 && Math.abs(yn - n1) < 0.08) q.x *= 0.15; // outer-edge bite
    if (x * outward < -0.25 && Math.abs(yn - n2) < 0.07) q.x *= 0.3; // inner-edge bite
    if (yn > 0.86) q.y = L * (0.86 + (yn - 0.86) * 0.25) - (x * outward > 0 ? 0.08 * L : 0); // ragged tip
    pos.setXYZ(i, p.x, p.y, p.z);
    torn.set([q.x, q.y, q.z], i * 3);
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(torn, 3)];
  g.computeVertexNormals();
  return g;
}

// Shared unit geometries (scaled per mesh)
const UNIT = [0, 1, 2].map((d) => new THREE.IcosahedronGeometry(1, d));
/** Cone with its base at y=0 and apex at y=1 (so scaling grows it out of a surface). */
const SPIKE = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0);
/** Downward cone: base at y=0, apex at y=−1 (fangs, drool drops). */
const FANG_GEO = new THREE.ConeGeometry(1, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, -0.5, 0); // hangs down from y=0
const LEG = new THREE.CylinderGeometry(1, 0.75, 1, 7).translate(0, -0.5, 0); // tapered limb segment

function stdMat(color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0, ...extra });
}

function meshOf(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  shadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...pos);
  m.scale.set(...scale);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ actions

/** Additive pose channels driven by locomotion and actions. */
interface Pose {
  y: number; // lift (m)
  z: number; // forward offset (m)
  pitch: number; // + nose down (pivots on front paws), − rear up (pivots on hind feet)
  roll: number; // + falls onto its right side (−X)
  head: number; // + nose down
  headY: number; // head drop (m)
  jaw: number; // 0 closed .. ~1.2 wide open
  ears: number; // 0 upright .. 1 pinned back
  front: number; // − reach forward, + tuck back
  hind: number; // + kick backwards
  shake: number; // 0..1 random body tremble
}
const ZERO: Pose = { y: 0, z: 0, pitch: 0, roll: 0, head: 0, headY: 0, jaw: 0, ears: 0, front: 0, hind: 0, shake: 0 };
type Key = [number, Partial<Pose>];

const ACTIONS: Record<RabbitAction, { dur: number; keys: Key[]; hold?: boolean }> = {
  lunge: {
    dur: 0.7,
    keys: [
      [0, {}],
      [0.25, { z: -0.06, pitch: 0.16, hind: -0.3, front: 0.3, jaw: 0.35, ears: 0.4, head: 0.1 }],
      [0.45, { z: 0.36, y: 0.05, pitch: 0.06, front: -1.2, hind: 1.0, jaw: 1.1, head: -0.25, ears: 0.9 }],
      [0.65, { z: 0.3, pitch: 0.12, front: -0.3, hind: 0.2, jaw: 0.7, ears: 0.6 }],
      [1, {}],
    ],
  },
  stomp: {
    dur: 1.1,
    keys: [
      [0, {}],
      [0.15, { pitch: 0.06, jaw: 0.2 }],
      [0.45, { pitch: -0.85, front: -1.4, head: 0.35, jaw: 0.5, ears: 0.3, hind: -0.2 }],
      [0.58, { pitch: 0.14, y: -0.01, front: 0.35, jaw: 0.8, ears: 0.8, shake: 1 }],
      [0.75, { pitch: 0.06, jaw: 0.4, ears: 0.5, shake: 0.5 }],
      [1, {}],
    ],
  },
  roar: {
    dur: 1.2,
    keys: [
      [0, {}],
      [0.2, { head: -0.75, jaw: 1.25, pitch: -0.18, ears: 1, shake: 0.4, front: -0.3 }],
      [0.8, { head: -0.8, jaw: 1.3, pitch: -0.2, ears: 1, shake: 1, front: -0.35 }],
      [1, {}],
    ],
  },
  hit: {
    dur: 0.4,
    keys: [
      [0, {}],
      [0.2, { z: -0.07, pitch: -0.15, roll: 0.15, head: -0.35, ears: 0.9, jaw: 0.4, shake: 0.6 }],
      [1, {}],
    ],
  },
  die: {
    dur: 1.2,
    hold: true,
    keys: [
      [0, {}],
      [0.15, { z: -0.03, pitch: -0.22, head: -0.35, jaw: 0.6, ears: 0.8, shake: 0.6 }],
      [0.6, { roll: 1.5, front: -0.5, hind: 0.7, head: 0.25, jaw: 0.7, ears: 0.7 }],
      [0.75, { roll: 1.42, front: -0.6, hind: 0.75, head: 0.3, jaw: 0.65, ears: 0.6 }],
      [1, { roll: 1.48, front: -0.6, hind: 0.8, head: 0.3, jaw: 0.6, ears: 0.6 }],
    ],
  },
};

function samplePose(keys: Key[], p: number, out: Pose): void {
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
  const [t0, a] = keys[i];
  const [t1, b] = keys[i + 1];
  const k = smooth((p - t0) / Math.max(1e-6, t1 - t0));
  for (const key of Object.keys(ZERO) as (keyof Pose)[]) out[key] += lerp(a[key] ?? 0, b[key] ?? 0, k);
}

// ------------------------------------------------------------------ factory

export function createRabbit(breed: BreedId, seed = 1): RabbitRig {
  const B = BREEDS[breed];
  const rand = rng(seed * 7919 + breed.length * 131 + breed.charCodeAt(0));
  const col = (hex: string) => new THREE.Color(hex);

  // ---- materials (per rabbit, so mutation tint can be animated independently)
  const tintables: { m: THREE.MeshStandardMaterial; base: THREE.Color }[] = [];
  const furMats = new Map<string, THREE.MeshStandardMaterial>();
  const fur = (hex: string) => {
    let m = furMats.get(hex);
    if (!m) {
      m = stdMat(hex);
      furMats.set(hex, m);
      tintables.push({ m, base: col(hex) });
    }
    return m;
  };
  const painted = stdMat('#ffffff', { vertexColors: true });
  tintables.push({ m: painted, base: col('#ffffff') });
  const eyeMat = stdMat(B.eye, { roughness: 0.35, emissive: '#000000' });
  const eyeBase = col(B.eye);
  const shine = stdMat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.2 });
  const bloodMat = stdMat(BLOOD, { roughness: 0.4 });
  const bloodFresh = stdMat(BLOOD_FRESH, { roughness: 0.3 });
  const veinMat = stdMat(VEIN, { roughness: 0.6 });
  const fangMat = stdMat(FANG, { roughness: 0.4 });
  const mouthMat = stdMat('#4a0c14', { roughness: 0.6 });
  const droolMat = stdMat('#e6f2ee', { roughness: 0.1, transparent: true, opacity: 0.75 });
  const lightFeet = B.pattern !== 'points' && (B.fur === WHITE || B.fur.startsWith('#f'));
  const clawMat = stdMat(lightFeet ? '#3a302c' : '#e9dfc4', { roughness: 0.5 });

  // ---- hierarchy: root > scaleG > rollG > pitchG > moveG > (everything)
  const root = new THREE.Group();
  root.name = `rabbit-${breed}`;
  const scaleG = new THREE.Group();
  const rollG = new THREE.Group();
  const pitchG = new THREE.Group();
  const moveG = new THREE.Group();
  root.add(scaleG);
  scaleG.add(rollG);
  rollG.add(pitchG);
  pitchG.add(moveG);
  const hitMeshes: THREE.Mesh[] = [];
  /** Mutant-only meshes: [object, full scale]; scaled by m (from 0). */
  const mutantBits: { o: THREE.Object3D; s: THREE.Vector3; from?: number }[] = [];
  const addMutant = (o: THREE.Object3D, from = 0) => {
    mutantBits.push({ o, s: o.scale.clone(), from });
    o.scale.setScalar(0);
    o.visible = false;
    return o;
  };

  // ================================================================ BODY
  const R0 = new THREE.Vector3(0.105 * B.wide, 0.1 * B.tall, 0.175 * B.len); // body radii (unit sphere scale)
  const bodyG = new THREE.Group();
  bodyG.position.set(0, 0.125 * B.tall, -0.03);
  moveG.add(bodyG);

  // paint the coat in unit space
  const spots: { d: THREE.Vector3; r: number }[] = [];
  if (B.pattern === 'spotted') {
    // English-spot "chain": spots from behind the shoulder sweeping down & back to the haunch
    for (const side of [-1, 1])
      for (let k = 0; k < 7; k++) {
        const t = k / 6;
        const d = new THREE.Vector3(side * (0.85 + rand() * 0.2), 0.15 - 0.55 * t + (rand() - 0.5) * 0.2, 0.55 - 1.25 * t + (rand() - 0.5) * 0.15);
        spots.push({ d: d.normalize(), r: 0.13 + rand() * 0.1 - t * 0.03 });
      }
  }
  const tick = rng(seed * 31 + 5);
  const bodyPaint: Paint = (_p, n) => {
    switch (B.pattern) {
      case 'agouti':
        if (n.y < -0.4) return B.light; // pale belly
        if (n.y > 0.35 && tick() < 0.32) return B.mark; // darker ticking along the back
        return B.fur;
      case 'spotted':
        if (Math.abs(n.x) < 0.2 && n.y > -0.2 && n.z < 0.85) return B.mark; // dorsal stripe ("úhoř")
        for (const s of spots) if (n.angleTo(s.d) < s.r) return B.mark;
        return B.fur;
      default:
        return B.fur;
    }
  };
  const bodyGeo = paintedGeometry(
    3,
    new THREE.Vector3(1, 1, 1),
    new THREE.Vector3(),
    bodyPaint,
    (v) => bodyWarp(v, 0),
    (v) => bodyWarp(v, 1),
  );
  const bodyMesh = meshOf(bodyGeo, painted);
  bodyMesh.morphTargetInfluences = [0];
  bodyG.add(bodyMesh);
  hitMeshes.push(bodyMesh);

  // chest / neck ruff bridging body and head
  const chest = meshOf(
    paintedGeometry(2, new THREE.Vector3(1, 1, 1), new THREE.Vector3(), (_p, n) =>
      B.pattern === 'agouti' && n.y < -0.1 ? B.light : B.fur,
    ),
    painted,
    [0, 0.135 * B.tall, 0.105 * B.len],
    [0.072 * B.wide, 0.075, 0.075],
  );
  moveG.add(chest);
  hitMeshes.push(chest);

  // cotton tail
  const tail = meshOf(
    paintedGeometry(1, new THREE.Vector3(1, 1, 1), new THREE.Vector3(), (_p, n) => {
      if (B.pattern === 'points') return B.mark;
      if ((B.pattern === 'agouti' || B.pattern === 'spotted') && n.y > 0.2 && n.z < 0.3) return B.mark;
      return B.pattern === 'agouti' ? '#f3efe6' : B.fur;
    }),
    painted,
    [0, 0.165 * B.tall, -0.205 * B.len],
    [0.036, 0.036, 0.03],
  );
  tail.rotation.x = -0.5;
  moveG.add(tail);

  // ---- surface-attached mutant bits on the body (follow the hump morph)
  const surf: { o: THREE.Object3D; n: THREE.Vector3; lift: number; up: THREE.Vector3; tilt: number }[] = [];
  const attach = (o: THREE.Object3D, n: THREE.Vector3, lift: number, up: THREE.Vector3, tilt = 0) => {
    surf.push({ o, n: n.clone().normalize(), lift, up, tilt });
    bodyMesh.add(o);
  };
  // spiky fur ridge along the spine
  const spikeMat = B.pattern === 'spotted' ? fur(B.mark) : fur(B.pattern === 'agouti' ? B.mark : B.fur);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const n = new THREE.Vector3(0, Math.sin(0.75 + t * 1.5), -Math.cos(0.75 + t * 1.5)); // rear-top (−z) .. shoulders
    const h = 0.4 + Math.sin(t * Math.PI) * 0.45 + rand() * 0.12;
    const sp = meshOf(SPIKE, spikeMat, [0, 0, 0], [0.16, h, 0.14]);
    attach(addMutant(sp), n, 0.96, new THREE.Vector3(0, 1, 0), -0.35);
  }
  // bulging veins (tubes on the flanks/haunch area, pushed out of the skin by m)
  const veins = new THREE.Group();
  for (const side of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const pts: THREE.Vector3[] = [];
      let a = 0.3 - k * 0.45 + rand() * 0.2; // around Z
      let b = 0.2 + rand() * 0.3; // elevation
      for (let s = 0; s < 6; s++) {
        const d = new THREE.Vector3(side * Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a));
        pts.push(bodyWarp(d.normalize(), 0));
        a += (rand() - 0.5) * 0.5;
        b -= 0.12 + rand() * 0.1;
      }
      veins.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 4), veinMat));
    }
  veins.visible = false;
  bodyMesh.add(veins);
  // blood smears on the chest
  for (let i = 0; i < 3; i++) {
    const s = meshOf(UNIT[1], i ? bloodMat : bloodFresh, [(rand() - 0.5) * 0.7, -0.2 - rand() * 0.4, 0.75], [0.28, 0.22, 0.12], false);
    s.rotation.z = rand() * 3;
    chest.add(addMutant(s));
  }

  // ================================================================ LEGS
  const mkHind = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.078 * B.wide, 0.1, -0.1 * B.len);
    const hPaint: Paint = (_p, n) => {
      if (B.pattern === 'spotted' && n.x * side > 0.55 && n.y > -0.2 && n.z < 0.3 && n.y < 0.6) return B.mark;
      if (B.pattern === 'agouti') return n.y < -0.3 ? B.light : tick() < 0.25 ? B.mark : B.fur;
      return B.fur;
    };
    const haunch = meshOf(
      paintedGeometry(2, new THREE.Vector3(1, 1, 1), new THREE.Vector3(), hPaint),
      painted,
      [side * 0.012, -0.005, 0.005],
      [0.048 * B.wide, 0.075 * B.tall, 0.088 * B.len],
    );
    g.add(haunch);
    const footG = new THREE.Group(); // pivots at the heel
    footG.position.set(side * 0.014, -0.08, -0.04);
    const footCol = B.pattern === 'points' ? B.mark : B.pattern === 'agouti' ? '#9a8b78' : B.fur;
    const foot = meshOf(UNIT[1], fur(footCol), [0, -0.0, 0.07], [0.03, 0.021, 0.09]);
    footG.add(foot);
    for (let c = -1; c <= 1; c++) {
      const claw = meshOf(SPIKE, clawMat, [c * 0.013, -0.006, 0.152], [0.006, 0.04, 0.006]);
      claw.rotation.x = Math.PI / 2 + 0.35;
      footG.add(addMutant(claw));
    }
    g.add(footG);
    moveG.add(g);
    hitMeshes.push(haunch, foot);
    return { g, haunch, footG };
  };
  const hindL = mkHind(1);
  const hindR = mkHind(-1);

  const mkFront = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.042 * B.wide, 0.1 * B.tall, 0.1 * B.len);
    const legCol = B.pattern === 'points' ? B.mark : B.pattern === 'agouti' ? '#8c7d6a' : B.fur;
    const upper = meshOf(LEG, fur(B.pattern === 'points' ? B.fur : legCol), [0, 0.01, 0], [0.022, 0.06, 0.022]);
    const lower = meshOf(LEG, fur(legCol), [0, -0.045, 0.003], [0.017, 0.05, 0.017]);
    // mutant: bulging forearm muscle
    const muscle = meshOf(UNIT[1], fur(B.pattern === 'points' ? B.fur : legCol), [0, -0.025, 0.006], [0.026, 0.04, 0.026]);
    g.add(addMutant(muscle));
    const paw = meshOf(UNIT[1], fur(legCol), [0, -0.093, 0.016], [0.02, 0.014, 0.03]);
    g.add(upper, lower, paw);
    for (const c of [-1, 1]) {
      const claw = meshOf(SPIKE, clawMat, [c * 0.009, -0.098, 0.044], [0.005, 0.032, 0.005]);
      claw.rotation.x = Math.PI / 2 + 0.4;
      g.add(addMutant(claw));
    }
    moveG.add(g);
    hitMeshes.push(upper, lower, paw);
    return g;
  };
  const frontL = mkFront(1);
  const frontR = mkFront(-1);

  // ================================================================ HEAD
  const headG = new THREE.Group(); // pivot at the neck
  moveG.add(headG);
  const head = new THREE.Group(); // scaled by growth
  headG.add(head);
  const EYE = new THREE.Vector3(0.046, 0.016, 0.03);
  const headPaint: Paint = (p) => {
    const ax = Math.abs(p.x);
    const de = Math.hypot(ax - EYE.x, p.y - EYE.y, p.z - EYE.z);
    switch (B.pattern) {
      case 'spotted':
        if (de < 0.03) return B.mark; // eye circle
        if (ax < 0.018 && p.z > 0.035 && p.y > -0.02) return B.mark; // butterfly body on the nose bridge
        if (Math.hypot(ax - 0.05, p.y + 0.025, p.z - 0.01) < 0.013) return B.mark; // cheek spot
        return B.fur;
      case 'points':
        if (p.z > 0.07 && p.y > -0.035) return B.mark; // nose smudge
        return B.fur;
      case 'agouti':
        if (de < 0.026 && de > 0.017) return B.light; // pale eye ring
        if (p.y < -0.03) return B.light; // chin / jaw
        if (p.y > 0.03 && tick() < 0.3) return B.mark;
        return B.fur;
      default:
        return B.fur;
    }
  };
  const skull = meshOf(
    paintedGeometry(2, new THREE.Vector3(0.062, 0.06, 0.07), new THREE.Vector3(0, 0, 0), headPaint),
    painted,
  );
  const cheeks = [1, -1].map((s) =>
    meshOf(paintedGeometry(1, new THREE.Vector3(0.034, 0.032, 0.036), new THREE.Vector3(s * 0.032, -0.02, 0.03), headPaint), painted),
  );
  // muzzle: for spotted breeds the butterfly wings are painted on it
  const muzzlePaint: Paint = (p, n) => {
    if (B.pattern === 'spotted' && p.z > 0.06 && p.y > -0.03 && Math.abs(n.x) > 0.15) return B.mark; // butterfly wings
    if (B.pattern === 'spotted' && p.z > 0.075 && p.y > -0.01) return B.mark;
    if (B.pattern === 'points' && p.y > -0.038) return B.mark;
    if (B.pattern === 'agouti' && p.y < -0.025) return B.light;
    return B.fur;
  };
  const muzzle = meshOf(paintedGeometry(2, new THREE.Vector3(0.04, 0.03, 0.034), new THREE.Vector3(0, -0.014, 0.06), muzzlePaint), painted);
  const nose = meshOf(UNIT[1], fur(B.nose), [0, 0.002, 0.092], [0.013, 0.009, 0.008], false);
  head.add(skull, ...cheeks, muzzle, nose);
  hitMeshes.push(skull, muzzle);
  // incisors (cute)
  head.add(meshOf(new THREE.BoxGeometry(1, 1, 1), fangMat, [0, -0.043, 0.084], [0.012, 0.012, 0.004], false));
  // mouth interior (visible when the jaw opens)
  head.add(meshOf(UNIT[1], mouthMat, [0, -0.034, 0.05], [0.024, 0.012, 0.034], false));
  // lower jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.034, 0.025);
  const jawMesh = meshOf(
    paintedGeometry(1, new THREE.Vector3(0.027, 0.012, 0.04), new THREE.Vector3(0, -0.005, 0.035), () =>
      B.pattern === 'agouti' ? B.light : B.fur,
    ),
    painted,
  );
  jaw.add(jawMesh);
  head.add(jaw);

  // eyes
  for (const s of [1, -1]) {
    const e = meshOf(UNIT[1], eyeMat, [s * EYE.x, EYE.y, EYE.z], [0.017, 0.018, 0.017], false);
    const hl = meshOf(UNIT[0], shine, [s * 0.3, 0.4, 0.8], [0.22, 0.22, 0.22], false);
    e.add(hl);
    // mutant: black vertical slit pupil
    e.add(addMutant(meshOf(UNIT[0], stdMat('#120404'), [0, 0, 0.9], [0.16, 0.85, 0.2], false)));
    head.add(e);
  }
  const eyes = head.children.filter((c) => (c as THREE.Mesh).material === eyeMat) as THREE.Mesh[];

  // whiskers
  const whiskerMat = stdMat(B.fur === WHITE || B.pattern === 'plain' ? '#d8d2c8' : '#e8e4da');
  for (const s of [1, -1])
    for (let k = 0; k < 3; k++) {
      const w = meshOf(new THREE.BoxGeometry(0.07, 0.0015, 0.0015), whiskerMat, [s * 0.065, -0.008 - k * 0.006, 0.075], [1, 1, 1], false);
      w.rotation.set(0, -s * 0.25, s * (0.15 - k * 0.15));
      head.add(w);
    }

  // ---- mutant head bits
  // angry brow ridges
  for (const s of [1, -1]) {
    const brow = meshOf(UNIT[0], fur(B.pattern === 'spotted' || B.pattern === 'points' ? B.mark : B.fur), [s * 0.04, 0.042, 0.042], [0.028, 0.01, 0.014]);
    brow.rotation.z = s * 0.45;
    head.add(addMutant(brow));
  }
  // long fangs from the upper jaw and shorter ones from the lower
  for (const s of [1, -1]) {
    head.add(addMutant(meshOf(FANG_GEO, fangMat, [s * 0.018, -0.036, 0.074], [0.0095, 0.072, 0.0095])));
    const lf = meshOf(FANG_GEO, fangMat, [s * 0.02, 0.0, 0.06], [0.005, 0.03, 0.005]);
    lf.rotation.x = Math.PI; // points up
    jaw.add(addMutant(lf));
  }
  // blood around the mouth + drips
  for (let i = 0; i < 5; i++) {
    const s = i % 2 ? 1 : -1;
    const b = meshOf(UNIT[1], i < 2 ? bloodFresh : bloodMat, [s * (0.018 + rand() * 0.012), -0.035 - rand() * 0.008, 0.07 + rand() * 0.01], [0.016, 0.012, 0.012], false);
    head.add(addMutant(b));
  }
  jaw.add(addMutant(meshOf(UNIT[1], bloodMat, [0, -0.012, 0.055], [0.022, 0.008, 0.022], false)));
  const drips: THREE.Mesh[] = [];
  for (const [x, z, h] of [
    [0.024, 0.07, 0.05],
    [-0.012, 0.08, 0.035],
  ]) {
    const d = meshOf(CYL, bloodFresh, [x, -0.04, z], [0.003, h, 0.003], false);
    head.add(addMutant(d));
    drips.push(d);
  }
  // drool string with a drop at the end
  const drool = new THREE.Group(); // swings; scaled in by the mutation
  drool.position.set(-0.026, -0.045, 0.06);
  const droolStretch = new THREE.Group(); // slowly stretches & contracts
  droolStretch.add(meshOf(CYL, droolMat, [0, 0, 0], [0.0025, 0.07, 0.0025], false));
  droolStretch.add(meshOf(UNIT[1], droolMat, [0, -0.072, 0], [0.006, 0.009, 0.006], false));
  drool.add(droolStretch);
  head.add(addMutant(drool));
  // two little spikes on the crown
  for (const s of [1, -1]) {
    const sp = meshOf(SPIKE, spikeMat, [s * 0.012, 0.05, -0.035], [0.011, 0.045, 0.011]);
    sp.rotation.x = -0.6;
    head.add(addMutant(sp));
  }

  // ---- ears (pivot at the skull top)
  const earLen = 0.12 * B.ear;
  const mkEar = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.024, 0.045, -0.025);
    const geo = earGeometry(earLen, 0.03 * B.earW, 0.011, side, rand);
    const outer = meshOf(geo, fur(B.ears));
    outer.morphTargetInfluences = [0];
    const inner = meshOf(geo, fur(B.inner), [0, 0.008, 0.0055], [0.62, 0.86, 0.5], false);
    inner.morphTargetInfluences = [0];
    g.add(outer, inner);
    // rim of blood on the torn edges
    const tear = meshOf(UNIT[1], bloodMat, [side * 0.02, earLen * 0.47, 0], [0.008, 0.012, 0.012], false);
    g.add(addMutant(tear));
    const vein = meshOf(CYL, veinMat, [0, earLen * 0.75, 0.007], [0.0025, earLen * 0.55, 0.0025], false);
    vein.rotation.z = side * 0.05;
    g.add(addMutant(vein));
    if (B.tag && side === 1) {
      // yellow commercial ear tag near the base of the LEFT ear
      const tag = new THREE.Group();
      tag.position.set(side * 0.022, earLen * 0.2, 0.0);
      tag.add(meshOf(new THREE.BoxGeometry(0.005, 0.034, 0.026), stdMat('#f2c41a', { roughness: 0.5 }), [0.005, -0.016, 0]));
      tag.add(meshOf(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 6), stdMat('#d8a80f'), [0.0, 0, 0], [1, 1, 1], false).rotateZ(Math.PI / 2));
      g.add(tag);
    }
    head.add(g);
    hitMeshes.push(outer);
    return { g, outer, inner };
  };
  const earL = mkEar(1);
  const earR = mkEar(-1);

  // ================================================================ state
  let growth = 1;
  let mut = 0;
  let mutScale = 1;
  let action: { a: RabbitAction; t: number } | null = null;
  let dead = false;
  let time = rand() * 10;
  let phase = 0;
  let sm = 0; // smoothed speed
  let eat = 0; // smoothed eating weight
  const twitch = [0, 0]; // ear twitch timers
  let nextTwitch = 1 + rand() * 3;

  // base transforms that depend on growth/mutation (written by applyShape, read by update)
  const headBase = new THREE.Vector3();
  let headPitchBase = 0;
  const bodyScale = new THREE.Vector3();

  const tmpC = new THREE.Color();
  const darkTarget = new THREE.Color();

  function applyShape(): void {
    const youth = clamp01((1 - growth) / 0.45); // 0 adult .. 1 weaned kit
    const m = mut;
    const em = smooth(m); // eased for appearing parts
    mutScale = 1 + 1.6 * m;
    scaleG.scale.setScalar(B.size * growth * mutScale);

    // body: kits rounder/shorter; mutants broad + hunched
    bodyScale.set(
      R0.x * (1 + 0.05 * youth) * (1 + 0.2 * m),
      R0.y * (1 + 0.04 * youth) * (1 + 0.08 * m),
      R0.z * (1 - 0.12 * youth) * (1 + 0.05 * m),
    );
    bodyMesh.scale.copy(bodyScale);
    bodyMesh.morphTargetInfluences![0] = m;
    chest.scale.set(0.072 * B.wide * (1 + 0.4 * m), 0.075 * (1 + 0.12 * m), 0.075);
    chest.position.y = 0.135 * B.tall - 0.012 * m;
    tail.position.z = -0.205 * B.len * (1 - 0.12 * youth);

    // legs: chunkier haunches & forearms for the mutant, big feet for kits
    for (const h of [hindL, hindR]) {
      h.g.scale.setScalar(1 + 0.3 * m);
      h.g.position.z = -0.1 * B.len * (1 - 0.1 * youth);
      h.footG.scale.setScalar(1 + 0.12 * youth);
    }
    for (const f of [frontL, frontR]) {
      f.scale.set(1 + 0.5 * m, 1 + 0.05 * m, 1 + 0.5 * m);
      f.position.x = Math.sign(f.position.x) * 0.042 * B.wide * (1 + 0.35 * m);
    }

    // head: kits relatively bigger head & ears; mutants hang their head low and forward
    head.scale.setScalar((1 + 0.32 * youth) * (1 + 0.12 * m));
    headBase.set(0, lerp(0.185, 0.17, m) * B.tall + 0.022 * youth, lerp(0.15, 0.2, m) * B.len + 0.012 * youth);
    headPitchBase = -0.1 * m;
    for (const e of [earL, earR]) {
      e.g.scale.set(1 + 0.15 * m, 1 - 0.1 * youth, 1);
      e.outer.morphTargetInfluences![0] = smooth((m - 0.2) / 0.6);
      e.inner.morphTargetInfluences![0] = e.outer.morphTargetInfluences![0];
    }

    // colour: slightly darker, reddish tint
    for (const t of tintables) {
      darkTarget.copy(t.base).multiplyScalar(0.86).lerp(tmpC.set('#7a2020'), 0.1);
      t.m.color.copy(t.base).lerp(darkTarget, m);
    }
    // eyes: glowing red for every breed
    eyeMat.color.copy(eyeBase).lerp(EYE_GLOW, smooth(m * 1.5));
    eyeMat.emissive.copy(EYE_GLOW);
    eyeMat.emissiveIntensity = 1.1 * smooth(m * 1.2);
    for (const e of eyes) e.scale.set(0.017, 0.018, 0.017).multiplyScalar(1 + 0.2 * m);

    // appearing parts grow from 0 (staggered slightly so it reads as a transformation)
    mutantBits.forEach((b, i) => {
      const k = smooth((m - (i % 5) * 0.04) / 0.8);
      b.o.scale.copy(b.s).multiplyScalar(k);
      b.o.visible = k > 0.001;
    });
    // veins: start just below the skin and bulge out
    veins.visible = m > 0.05;
    veins.scale.setScalar(lerp(0.92, 1.015, em));

    // re-seat body-surface attachments on the morphed body
    const q = new THREE.Quaternion();
    const tilt = new THREE.Quaternion();
    for (const s of surf) {
      bodyWarp(s.n, m, s.o.position).multiplyScalar(s.lift);
      q.setFromUnitVectors(s.up, bodyNormal(s.n, m));
      tilt.setFromAxisAngle(new THREE.Vector3(1, 0, 0), s.tilt);
      s.o.quaternion.copy(q).multiply(tilt);
    }
  }

  const pose: Pose = { ...ZERO };
  const pv = new THREE.Vector3();

  function update(dt: number, s: { speed: number; eating?: boolean }): void {
    time += dt;
    const speed = dead ? 0 : clamp01(s.speed);
    sm += (speed - sm) * Math.min(1, dt * 6);
    eat += ((s.eating && !dead && speed < 0.2 ? 1 : 0) - eat) * Math.min(1, dt * 5);
    const m = mut;

    // ---- locomotion pose
    Object.assign(pose, ZERO);
    phase = (phase + dt * lerp(1.4, 3.0, sm) * (1 - 0.25 * m)) % 1;
    const w = phase * Math.PI * 2;
    const sw = Math.sin(w);
    const amp = smooth(sm * 1.5);
    pose.y = 0.085 * amp * Math.max(0, sw);
    pose.pitch = -0.28 * amp * Math.cos(w) * (sw > -0.2 ? 1 : 0.4);
    pose.hind = amp * 0.95 * Math.max(0, Math.sin(w - 0.4));
    pose.front = -amp * 0.9 * Math.max(0, Math.sin(w + 0.5)) + amp * 0.35 * Math.max(0, -sw);
    pose.ears = 0.35 * amp + 0.12 * amp * Math.sin(w + 1);
    pose.head = -0.1 * amp;
    // idle: look around, breathe
    const idle = (1 - amp) * (1 - eat);
    // eating: lean forward, head down, chew
    pose.pitch += 0.1 * eat;
    pose.head += 0.65 * eat;
    pose.headY -= 0.028 * eat;
    pose.jaw += eat * 0.12 * (0.5 + 0.5 * Math.sin(time * 17));
    // mutant: permanent snarl, ears back, heavy breathing
    pose.jaw += 0.22 * m + 0.06 * m * Math.sin(time * 3);
    pose.ears -= 0.1 * m; // mutant ears stand up & splay like horns

    // ---- one-shot action (additive)
    if (action) {
      const def = ACTIONS[action.a];
      action.t += dt;
      const p = action.t / def.dur;
      if (p >= 1 && !def.hold) action = null;
      else samplePose(def.keys, Math.min(1, p), pose);
      if (def.hold && p >= 1) dead = true;
    }
    if (dead && !action) samplePose(ACTIONS.die.keys, 1, pose);
    const lying = smooth(pose.roll / 1.4);

    // ---- apply to the hierarchy
    // roll pivots on the right-hand side of the body so the rabbit topples onto its flank
    const rollPivotX = -0.1 * B.wide;
    rollG.rotation.z = pose.roll;
    pv.set(rollPivotX, 0, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), pose.roll);
    rollG.position.set(rollPivotX - pv.x, -pv.y + 0.01 * lying, 0);
    // pitch: nose-down pivots on the front paws, rear-up pivots on the hind feet
    const pz = pose.pitch >= 0 ? 0.11 * B.len : -0.16 * B.len;
    pitchG.rotation.x = pose.pitch;
    pv.set(0, 0, pz).applyAxisAngle(new THREE.Vector3(1, 0, 0), pose.pitch);
    pitchG.position.set(0, -pv.y, pz - pv.z);
    const shake = pose.shake * (0.4 + 0.6 * m);
    moveG.position.set(Math.sin(time * 61) * 0.006 * shake, pose.y, pose.z + Math.sin(time * 47) * 0.004 * shake);
    moveG.rotation.z = Math.sin(time * 53) * 0.05 * shake;

    // breathing
    const br = Math.sin(time * lerp(2.4, 1.6, m)) * lerp(0.018, 0.05, m) * (1 - lying * 0.8);
    bodyMesh.scale.set(bodyScale.x * (1 + br * 0.6), bodyScale.y * (1 + br), bodyScale.z);

    // head
    headG.position.set(headBase.x, headBase.y + pose.headY, headBase.z);
    headG.rotation.x = headPitchBase + pose.head + Math.sin(time * 0.9) * 0.04 * idle;
    headG.rotation.y = 0.3 * Math.sin(time * 0.37 + seed) * Math.sin(time * 0.23) * idle * (1 - m * 0.5);
    jaw.rotation.x = Math.min(1.3, pose.jaw) * 0.55;
    // nose twitch in bursts
    const nt = Math.sin(time * 0.8 + seed) > 0.2 ? Math.max(0, Math.sin(time * 22)) : 0;
    nose.position.y = 0.002 + nt * 0.0025;
    nose.scale.set(0.013 * (1 + nt * 0.15), 0.009, 0.008);

    // ears: occasional independent twitch
    nextTwitch -= dt;
    if (nextTwitch <= 0) {
      twitch[rand() < 0.5 ? 0 : 1] = 1;
      nextTwitch = 1.5 + rand() * 4;
    }
    [earL, earR].forEach((e, i) => {
      const side = i === 0 ? 1 : -1;
      twitch[i] = Math.max(0, twitch[i] - dt * 3);
      const tw = Math.sin(twitch[i] * Math.PI * 3) * 0.25 * twitch[i];
      e.g.rotation.x = -0.15 - pose.ears * 0.95 + tw * (1 - amp);
      e.g.rotation.z = -side * (0.14 + 0.32 * m + lying * 0.3) + side * tw * 0.5;
      e.g.rotation.y = side * 0.2;
    });

    // legs
    hindL.g.rotation.x = hindR.g.rotation.x = pose.hind * 0.75;
    hindL.footG.rotation.x = hindR.footG.rotation.x = pose.hind * 0.6 - pose.y * 1.5;
    frontL.rotation.x = frontR.rotation.x = pose.front;
    tail.rotation.x = -0.5 - 0.25 * amp * Math.sin(w) - 0.2 * m;

    // drool & drips sway
    drool.rotation.z = Math.sin(time * 2.1) * 0.25;
    drool.rotation.x = -headG.rotation.x * 0.8;
    droolStretch.scale.y = 1 + 0.3 * Math.sin(time * 1.3);
    for (const d of drips) d.rotation.x = -headG.rotation.x * 0.7;
  }

  function play(a: RabbitAction): void {
    if (a !== 'die') dead = false;
    action = { a, t: 0 };
  }

  applyShape();
  update(0, { speed: 0 });

  return {
    root,
    update,
    setGrowth(g: number) {
      growth = Math.min(1.2, Math.max(0.4, g));
      applyShape();
    },
    setMutation(m: number) {
      mut = clamp01(m);
      applyShape();
    },
    play,
    hitMeshes,
    parts: { body: bodyG, head: headG, earL: earL.g, earR: earR.g, haunchL: hindL.g, haunchR: hindR.g },
    radius() {
      return 0.2 * B.size * B.len * growth * mutScale * (1 + 0.1 * mut);
    },
  };
}
