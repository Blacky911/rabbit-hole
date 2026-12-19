// The 6-box (two-tier) rabbit hutch, the scale table and their animated construction.
import * as THREE from 'three';
import { LAYOUT } from './garden';
import type { Colliders } from './colliders';
import { box, cyl, group, mat } from './lowpoly';

export const HUTCH = {
  x: LAYOUT.hutch.x,
  z: LAYOUT.hutch.z,
  floorY: 0.72,
  boxW: 2,
  depth: 1.5,
  scale: { x: LAYOUT.hutch.x + 4.6, z: LAYOUT.hutch.z + 1.0 },
  /** height of one tier (the upper tier for the older rabbits sits on the lower one) */
  tierH: 1.2,
};

export class HutchModel {
  readonly root = new THREE.Group();
  /** Ordered construction pieces; revealed one by one while building. */
  private pieces: THREE.Object3D[] = [];
  /** Per-box anchor where the rabbit sits (world coords). */
  readonly boxAnchors: THREE.Vector3[] = [];
  readonly doors: THREE.Group[] = [];
  private feeders: THREE.Mesh[] = [];
  private water: THREE.Mesh[] = [];
  private dirt: THREE.Mesh[] = [];
  private scaleCanvas: HTMLCanvasElement;
  private scaleTex: THREE.CanvasTexture;
  readonly scalePlate = new THREE.Vector3();
  built = false;

  constructor() {
    const { x, z, floorY, boxW, depth } = HUTCH;
    const W = boxW * 3;
    const wood = '#b98a56';
    const dark = '#8a6038';
    const P = (o: THREE.Object3D) => {
      this.pieces.push(o);
      this.root.add(o);
      o.visible = false;
    };
    const TIER = HUTCH.tierH;
    // legs + tall corner posts carrying the upper tier
    for (const lx of [-W / 2 + 0.1, -W / 2 + boxW, W / 2 - boxW, W / 2 - 0.1])
      for (const lz of [-depth / 2 + 0.1, depth / 2 - 0.1]) P(box(0.12, floorY, 0.12, dark, { x: x + lx, y: floorY / 2, z: z + lz }));
    // two tiers of three boxes: lower = the fattening study, upper = the older rabbits
    for (let t = 0; t < 2; t++) {
      const fy = floorY + t * TIER;
      P(box(W, 0.08, depth, wood, { x, y: fy, z }));
      P(box(W, 1.1, 0.06, wood, { x, y: fy + 0.55, z: z - depth / 2 + 0.03 }));
      for (let i = 0; i <= 3; i++) P(box(0.06, 1.1, depth, i % 3 === 0 ? wood : '#c99a63', { x: x - W / 2 + i * boxW, y: fy + 0.55, z }));
      for (let i = 0; i < 3; i++) {
        const s = box(boxW - 0.1, 0.05, depth - 0.1, '#e3c766', { x: x - W / 2 + boxW * (i + 0.5), y: fy + 0.07, z, shadow: false });
        P(s);
        const d = box(boxW - 0.3, 0.052, depth - 0.4, '#6d5a2a', { x: x - W / 2 + boxW * (i + 0.5), y: fy + 0.075, z: z + 0.1, shadow: false });
        d.visible = false;
        this.root.add(d);
        this.dirt.push(d);
      }
    }
    // roof (corrugated sheet, sloping back) on top of the upper tier
    const roof = new THREE.Group();
    for (let i = 0; i < 16; i++)
      roof.add(box(W / 16 + 0.02, 0.04, depth + 0.6, i % 2 ? '#a9b4bd' : '#96a2ab', { x: -W / 2 + (i + 0.5) * (W / 16), y: (i % 2) * 0.03 }));
    roof.position.set(x, floorY + TIER + 1.22, z + 0.05);
    roof.rotation.x = 0.16;
    P(roof);
    // feeders, water bowls, doors
    for (let t = 0; t < 2; t++)
      for (let i = 0; i < 3; i++) {
        const fy = floorY + t * TIER;
        const cx = x - W / 2 + boxW * (i + 0.5);
        this.boxAnchors.push(new THREE.Vector3(cx - 0.15, fy + 0.1, z - 0.1));
        const feeder = box(0.4, 0.14, 0.2, '#6e7479', { x: cx + 0.6, y: fy + 0.12, z: z + 0.45 });
        P(feeder);
        const pellets = box(0.36, 0.05, 0.16, '#9c7b4a', { x: cx + 0.6, y: fy + 0.17, z: z + 0.45, shadow: false });
        pellets.visible = false;
        this.root.add(pellets);
        this.feeders.push(pellets);
        const bowl = cyl(0.14, 0.11, 0.08, '#d14b3a', 10, { x: cx + 0.6, y: fy + 0.09, z: z - 0.35 });
        P(bowl);
        const water = cyl(0.12, 0.12, 0.02, '#4aa3df', 10, { x: cx + 0.6, y: fy + 0.12, z: z - 0.35, shadow: false });
        water.visible = false;
        this.root.add(water);
        this.water.push(water);
        // mesh door: frame + see-through wire grid
        const door = new THREE.Group();
        const fw = boxW - 0.16;
        const fh = 1.0;
        door.add(box(fw, 0.05, 0.05, dark, { x: fw / 2, y: 0 }), box(fw, 0.05, 0.05, dark, { x: fw / 2, y: fh }));
        door.add(box(0.05, fh, 0.05, dark, { x: 0, y: fh / 2 }), box(0.05, fh, 0.05, dark, { x: fw, y: fh / 2 }));
        const wire = mat('#c5ccd1');
        for (let k = 1; k < 12; k++) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(0.01, fh, 0.01), wire);
          v.position.set((k * fw) / 12, fh / 2, 0);
          door.add(v);
        }
        for (let k = 1; k < 7; k++) {
          const hz = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.01, 0.01), wire);
          hz.position.set(fw / 2, (k * fh) / 7, 0);
          door.add(hz);
        }
        door.position.set(x - W / 2 + boxW * i + 0.08, fy + 0.06, z + depth / 2);
        this.doors.push(door);
        P(door);
        // name plate above the door
        P(box(0.5, 0.18, 0.03, t ? '#e8d9b5' : '#f3ead6', { x: cx, y: fy + 1.17, z: z + depth / 2 + 0.02 }));
      }

    // scale table (exists from the start, it is the "lab")
    const { x: sx, z: sz } = HUTCH.scale;
    const table = group(
      box(1.2, 0.06, 0.7, '#8a5a35', { y: 0.86 }),
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.06, 0.86, 0.06, '#6e4628', { x: a * 0.52, y: 0.43, z: b * 0.28 }))),
      box(0.42, 0.05, 0.34, '#d9dde0', { y: 0.92, x: -0.15 }),
      box(0.36, 0.015, 0.3, '#b9c0c5', { y: 0.95, x: -0.15 }),
      box(0.16, 0.1, 0.06, '#2e3236', { y: 0.95, x: -0.15, z: 0.2 }),
    );
    this.scaleCanvas = document.createElement('canvas');
    this.scaleCanvas.width = 128;
    this.scaleCanvas.height = 48;
    this.scaleTex = new THREE.CanvasTexture(this.scaleCanvas);
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.055), new THREE.MeshBasicMaterial({ map: this.scaleTex }));
    disp.position.set(-0.15, 0.97, 0.232);
    disp.rotation.x = -0.5;
    table.add(disp);
    // logbook on the table
    table.add(box(0.26, 0.03, 0.34, '#2f6b4f', { x: 0.33, y: 0.905, rz: 0.04 }));
    table.position.set(sx, 0, sz);
    table.rotation.y = -0.25;
    this.root.add(table);
    this.scalePlate.set(sx - 0.15, 0.96, sz);
    this.setScaleDisplay('0 g');
  }

  addColliders(c: Colliders): void {
    c.addBox(HUTCH.x, HUTCH.z, HUTCH.boxW * 3 + 0.2, HUTCH.depth + 0.1);
    c.addBox(HUTCH.scale.x, HUTCH.scale.z, 1.2, 0.8);
  }

  /** Reveal construction pieces progressively; progress 0..1. */
  setBuildProgress(p: number): void {
    const n = Math.floor(p * this.pieces.length);
    this.pieces.forEach((o, i) => {
      o.visible = i < n;
      if (i === n - 1 && p < 1) o.scale.setScalar(0.6 + 0.4 * ((p * this.pieces.length) % 1));
      else o.scale.setScalar(1);
    });
    if (p >= 1) this.built = true;
  }

  setBoxState(i: number, s: { food: boolean; water: boolean; dirty: boolean }): void {
    this.feeders[i].visible = s.food;
    this.water[i].visible = s.water;
    this.dirt[i].visible = s.dirty;
  }

  setScaleDisplay(text: string): void {
    const g = this.scaleCanvas.getContext('2d')!;
    g.fillStyle = '#9fd18b';
    g.fillRect(0, 0, 128, 48);
    g.fillStyle = '#132013';
    g.font = 'bold 30px monospace';
    g.textAlign = 'right';
    g.fillText(text, 122, 36);
    this.scaleTex.needsUpdate = true;
  }
}
