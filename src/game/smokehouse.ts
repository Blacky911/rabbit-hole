// The smokehouse (round 18): built once at the workbench, it stands next to the woodpile. Firewood from the
// chopping block smokes fish and meat into food that heals well (smoked eel, fish, meat, boar ham).
import * as THREE from 'three';
import { L } from '../core/L';
import { LAYOUT } from '../world/garden';
import { box, cone, cyl, group } from '../world/lowpoly';
import type { Game } from './game';

export class Smokehouse {
  /** where it stands (set once built) */
  pos: { x: number; z: number } | null = null;
  private obj: THREE.Group | null = null;
  private puffs: THREE.Mesh[] = [];
  /** seconds of thick smoke after something was smoked */
  smokeT = 0;

  constructor(private g: Game) {
    g.interactables.push({
      get x() {
        return g.gear.smokehouse.pos?.x ?? 9999;
      },
      get z() {
        return (g.gear.smokehouse.pos?.z ?? 9999) + 1.15;
      },
      radius: 1.3,
      label: () => L('Udírna – udit', 'Smokehouse – smoke food'),
      enabled: () => !!this.obj && g.state.phase !== 'boss',
      act: () => g.gear.openCraft('smoke'),
    });
  }

  /** a free spot near the woodpile, door facing south (towards the beds and the path) */
  private spot(): { x: number; z: number } {
    const w = LAYOUT.woodpile;
    const gd = this.g.garden;
    const cands: [number, number][] = [[w.x - 4.6, w.z + 3.2], [w.x + 5.2, w.z - 1.4], [w.x, w.z + 4], [w.x - 5, w.z - 2.5], [w.x + 4.5, w.z + 4.5]];
    const free = (x: number, z: number) => [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8], [0, 1.6]].every(([dx, dz]) => gd.isFree(x + dx, z + dz));
    const c = cands.find(([x, z]) => free(x, z)) ?? cands[0];
    return { x: c[0], z: c[1] };
  }

  /** put it up (crafted, or restored from a save) */
  build(): void {
    if (this.obj) return;
    const p = (this.pos = this.spot());
    const wood = '#7a5232';
    const dark = '#4a3220';
    const g = group(
      box(1.3, 0.12, 1.3, '#6d6f73', { y: 0.06 }), // stone footing
      box(1.2, 1.5, 1.2, wood, { y: 0.87 }),
      ...[-0.45, -0.15, 0.15, 0.45].map((x) => box(0.04, 1.5, 1.22, dark, { x, y: 0.87 })), // planks
      box(0.55, 1.0, 0.04, dark, { y: 0.7, z: 0.62 }), // door
      box(0.06, 0.06, 0.05, '#9aa3a9', { x: 0.2, y: 0.75, z: 0.65 }),
      cone(1.05, 0.6, '#5a3a24', 4, { y: 1.92, ry: Math.PI / 4 }), // roof
      cyl(0.08, 0.08, 0.6, '#3a3a3a', 8, { x: 0.3, y: 2.2, z: -0.2 }), // chimney pipe
      cyl(0.13, 0.13, 0.05, '#3a3a3a', 8, { x: 0.3, y: 2.52, z: -0.2 }),
    );
    g.position.set(p.x, 0, p.z);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    // a thin wisp of smoke from the pipe (thicker right after smoking)
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: '#cfcfcf', transparent: true, opacity: 0.5, flatShading: true }));
      m.userData.ph = i / 5;
      g.add(m);
      this.puffs.push(m);
    }
    this.obj = g;
    this.g.scene.add(g);
    this.g.garden.colliders.addBox(p.x, p.z, 1.35, 1.35);
    this.g.garden.exclude(p.x, p.z, 1.4, 1.4, 0.8);
  }

  get built(): boolean {
    return !!this.obj;
  }

  update(dt: number): void {
    if (!this.obj) return;
    this.smokeT = Math.max(0, this.smokeT - dt);
    const thick = this.smokeT > 0;
    for (const m of this.puffs) {
      m.userData.ph = (m.userData.ph + dt * (thick ? 0.35 : 0.18)) % 1;
      const k = m.userData.ph as number;
      m.position.set(0.3 + Math.sin(k * 6 + m.id) * 0.12 + k * 0.4, 2.55 + k * 1.6, -0.2 + k * 0.3);
      m.scale.setScalar((thick ? 1.2 : 0.6) + k * (thick ? 2.2 : 1.2));
      (m.material as THREE.MeshStandardMaterial).opacity = (1 - k) * (thick ? 0.6 : 0.3);
    }
  }
}
