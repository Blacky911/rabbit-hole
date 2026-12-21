// Simple way-finding round the buildings for mutants and game animals: head for the goal, or for the best
// corner of the first building in the way.
import * as THREE from 'three';
import { LAYOUT } from '../world/layout';

/** buildings the mutants walk around (centre + size) */
export const BLOCKS = [LAYOUT.house, LAYOUT.shed, LAYOUT.barn, LAYOUT.greenhouse].map((b) => ({ x1: b.x - b.w / 2, x2: b.x + b.w / 2, z1: b.z - b.d / 2, z2: b.z + b.d / 2 }));

/** grow a building's block to cover something standing against it (the ladder by the house) */
export function growBlock(i: number, x1: number, x2: number, z1: number, z2: number): void {
  const b = BLOCKS[i];
  b.x1 = Math.min(b.x1, x1);
  b.x2 = Math.max(b.x2, x2);
  b.z1 = Math.min(b.z1, z1);
  b.z2 = Math.max(b.z2, z2);
}

/** parameter (0..1) where the segment a→b enters the rectangle, or null (Liang–Barsky) */
export function hitRect(ax: number, az: number, bx: number, bz: number, r: { x1: number; x2: number; z1: number; z2: number }): number | null {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  for (const [p, q] of [
    [-dx, ax - r.x1],
    [dx, r.x2 - ax],
    [-dz, az - r.z1],
    [dz, r.z2 - az],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return null;
    }
  }
  return t0;
}

/** next point on the way from → to: straight, or round the corner of the first building in the way */
export function route(from: THREE.Vector3, to: THREE.Vector3, m: number): THREE.Vector3 {
  let best: { t: number; r: (typeof BLOCKS)[number] } | null = null;
  for (const b of BLOCKS) {
    const r = { x1: b.x1 - m, x2: b.x2 + m, z1: b.z1 - m, z2: b.z2 + m };
    // already inside the margin (pushed along a wall): keep heading for the corner
    const t = hitRect(from.x, from.z, to.x, to.z, r);
    if (t !== null && (!best || t < best.t)) best = { t, r };
  }
  if (!best) return to;
  const r = best.r;
  const e = 0.6;
  const corners = [
    [r.x1 - e, r.z1 - e],
    [r.x2 + e, r.z1 - e],
    [r.x1 - e, r.z2 + e],
    [r.x2 + e, r.z2 + e],
  ];
  // shrunk a little so sliding along a wall still counts as outside
  const inner = { x1: r.x1 + 0.6, x2: r.x2 - 0.6, z1: r.z1 + 0.6, z2: r.z2 - 0.6 };
  const d = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const goal = [to.x, to.z];
  /** from a corner to the goal: straight, or on round the neighbouring corner (sharing x or z) */
  const leg = (c: number[]): number => {
    if (hitRect(c[0], c[1], to.x, to.z, inner) === null) return d(c, goal);
    let best = Infinity;
    for (const n of corners) if (n !== c && (n[0] === c[0] || n[1] === c[1])) best = Math.min(best, d(c, n) + d(n, goal));
    return best;
  };
  // inside the margin (sliding along a wall) or at a corner: walking along the wall is fine
  const inMargin = (from.x > r.x1 && from.x < r.x2 && from.z > r.z1 && from.z < r.z2) || corners.some((c) => Math.hypot(c[0] - from.x, c[1] - from.z) < 1.2);
  let pick = corners[0];
  let cost = Infinity;
  for (const c of corners) {
    const a = Math.hypot(c[0] - from.x, c[1] - from.z);
    if (a < 1) continue; // standing on it – the next one
    // a corner reachable without crossing the building: from outside it the whole margin counts,
    // from inside the margin (sliding along a wall) only the building itself
    if (hitRect(from.x, from.z, c[0], c[1], inMargin ? inner : r) !== null) continue;
    const k = a + leg(c);
    if (k < cost) {
      cost = k;
      pick = c;
    }
  }
  return new THREE.Vector3(pick[0], 0, pick[1]);
}

