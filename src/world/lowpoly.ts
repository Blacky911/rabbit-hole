// Helpers for building flat-shaded low-poly meshes procedurally.
import * as THREE from 'three';

const matCache = new Map<string, THREE.Material>();

export function mat(color: THREE.ColorRepresentation, opts: { emissive?: number; transparent?: number } = {}): THREE.Material {
  const key = `${new THREE.Color(color).getHexString()}|${opts.emissive ?? 0}|${opts.transparent ?? 1}`;
  let m = matCache.get(key);
  if (!m) {
    const c = new THREE.Color(color);
    m = new THREE.MeshStandardMaterial({
      color: c,
      flatShading: true,
      roughness: 0.95,
      metalness: 0,
      emissive: opts.emissive ? c : new THREE.Color(0),
      emissiveIntensity: opts.emissive ?? 0,
      transparent: (opts.transparent ?? 1) < 1,
      opacity: opts.transparent ?? 1,
    });
    matCache.set(key, m);
  }
  return m;
}

export interface MeshOpts {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  shadow?: boolean;
  receive?: boolean;
}

function place(m: THREE.Mesh, o: MeshOpts): THREE.Mesh {
  m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  m.castShadow = o.shadow ?? true;
  m.receiveShadow = o.receive ?? true;
  return m;
}

export function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)), o);
}

export function cyl(
  rTop: number,
  rBot: number,
  h: number,
  color: THREE.ColorRepresentation,
  seg = 6,
  o: MeshOpts = {},
): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat(color)), o);
}

export function cone(r: number, h: number, color: THREE.ColorRepresentation, seg = 6, o: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color)), o);
}

export function ball(r: number, color: THREE.ColorRepresentation, detail = 0, o: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color)), o);
}

/** Icosahedron with random vertex jitter – rocks, bushes, tree crowns. */
export function blob(r: number, color: THREE.ColorRepresentation, rand: () => number, jitter = 0.25, o: MeshOpts = {}): THREE.Mesh {
  const g = new THREE.IcosahedronGeometry(r, 0);
  const pos = g.attributes.position;
  // Jitter shared vertices identically so the surface stays closed.
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) {
      d = [(rand() - 0.5) * jitter * r, (rand() - 0.5) * jitter * r, (rand() - 0.5) * jitter * r];
      seen.set(key, d);
    }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  return place(new THREE.Mesh(g, mat(color)), o);
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  children.forEach((c) => g.add(c));
  return g;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A real drawer (front, bottom, sides, back – open at the top). Origin = centre of the front panel's
 *  inner face; the drawer body extends towards −Z, so pulling it out means moving it along +Z. */
export function drawerModel(w: number, h: number, d: number, color: THREE.ColorRepresentation, inner: THREE.ColorRepresentation = '#c9b08a'): THREE.Group {
  const t = 0.02;
  return group(
    box(w, h, 0.03, color, { z: 0.015 }),
    box(Math.min(0.22, w * 0.4), 0.03, 0.03, '#6e7479', { z: 0.045 }),
    box(w - 0.06, t, d, inner, { y: -h / 2 + 0.03, z: -d / 2 }),
    box(t, h * 0.75, d, inner, { x: -w / 2 + 0.04, y: -h * 0.1, z: -d / 2 }),
    box(t, h * 0.75, d, inner, { x: w / 2 - 0.04, y: -h * 0.1, z: -d / 2 }),
    box(w - 0.06, h * 0.75, t, inner, { y: -h * 0.1, z: -d + t / 2 }),
  );
}
