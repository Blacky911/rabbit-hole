// 2D (XZ-plane) static collision: axis-aligned boxes and circles vs. a moving circle.

export interface BoxCollider {
  kind: 'box';
  x: number;
  z: number;
  hw: number;
  hd: number;
}
export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
}
export type Collider = BoxCollider | CircleCollider;

export class Colliders {
  list: Collider[] = [];

  addBox(x: number, z: number, w: number, d: number): void {
    this.list.push({ kind: 'box', x, z, hw: w / 2, hd: d / 2 });
  }
  addCircle(x: number, z: number, r: number): void {
    this.list.push({ kind: 'circle', x, z, r });
  }

  /** Push a circle at (x,z) with radius r out of all colliders. Returns corrected position. */
  resolve(x: number, z: number, r: number, skipCircles = false, limit = true): { x: number; z: number } {
    for (let iter = 0; iter < 3; iter++) {
      for (const c of this.list) {
        if (c.kind === 'circle') {
          if (skipCircles) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const min = r + c.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < min * min && d2 > 1e-8) {
            const d = Math.sqrt(d2);
            x = c.x + (dx / d) * min;
            z = c.z + (dz / d) * min;
          }
        } else {
          const cx = Math.max(c.x - c.hw, Math.min(x, c.x + c.hw));
          const cz = Math.max(c.z - c.hd, Math.min(z, c.z + c.hd));
          const dx = x - cx;
          const dz = z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              x = cx + (dx / d) * r;
              z = cz + (dz / d) * r;
            } else {
              // Centre inside the box: push out along the shallowest axis.
              const px = c.hw + r - Math.abs(x - c.x);
              const pz = c.hd + r - Math.abs(z - c.z);
              if (px < pz) x += Math.sign(x - c.x || 1) * px;
              else z += Math.sign(z - c.z || 1) * pz;
            }
          }
        }
      }
    }
    // hard limit: stay inside the fenced garden (survival mutants come from the forest outside)
    if (!limit) return { x, z };
    const lim = 44.4;
    x = Math.max(-lim, Math.min(lim, x));
    z = Math.max(-lim, Math.min(lim, z));
    return { x, z };
  }

  /** True if the segment from a to b is blocked (used for line of sight / projectiles). */
  blocked(ax: number, az: number, bx: number, bz: number): boolean {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      for (const c of this.list) {
        if (c.kind === 'circle') {
          if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return true;
        } else if (Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd) return true;
      }
    }
    return false;
  }
}
