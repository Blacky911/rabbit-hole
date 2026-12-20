// The compact 6-box (two-tier) rabbit hutch, the scale table and their animated construction.
import * as THREE from 'three';
import { LAYOUT } from './garden';
import type { Colliders } from './colliders';
import { box, cyl, group, mat } from './lowpoly';

const HL = LAYOUT.hutch;
const cosR = Math.cos(HL.rot);
const sinR = Math.sin(HL.rot);

/** Local hutch coords (x along the row of boxes, z out of the front) → world x/z. */
export function hutchPoint(along: number, out: number): { x: number; z: number } {
  return { x: HL.x + along * cosR + out * sinR, z: HL.z - along * sinR + out * cosR };
}

export const HUTCH = {
  x: HL.x,
  z: HL.z,
  /** yaw of the whole hutch (local +Z = the side with the doors) */
  rot: HL.rot,
  floorY: 0.62,
  boxW: HL.len / 3,
  depth: HL.depth,
  /** height of one box / of one tier (the upper tier for the older rabbits sits on the lower one) */
  boxH: 0.8,
  tierH: 0.92,
  /** scale table beside the south end of the hutch, in front */
  scale: hutchPoint(HL.len / 2 + 1.0, 0.35),
  /** yaw the player has when facing the doors */
  faceYaw: HL.rot + Math.PI,
};

export class HutchModel {
  readonly root = new THREE.Group();
  /** the hutch itself (rotated); the scale table lives in world space on `root` */
  private body = new THREE.Group();
  /** Ordered construction pieces; revealed one by one while building. */
  private pieces: THREE.Object3D[] = [];
  /** Per-box anchor where the rabbit sits (world coords). */
  readonly boxAnchors: THREE.Vector3[] = [];
  readonly doors: THREE.Group[] = [];
  private feeders: THREE.Mesh[] = [];
  private water: THREE.Mesh[] = [];
  private dirt: THREE.Mesh[] = [];
  private bottles: THREE.Object3D[] = [];
  private scaleCanvas: HTMLCanvasElement;
  private scaleTex: THREE.CanvasTexture;
  readonly scalePlate = new THREE.Vector3();
  built = false;

  constructor() {
    const { floorY, boxW, depth, boxH } = HUTCH;
    const x = 0;
    const z = 0;
    this.body.position.set(HUTCH.x, 0, HUTCH.z);
    this.body.rotation.y = HUTCH.rot;
    this.root.add(this.body);
    const W = boxW * 3;
    const wood = '#b98a56';
    const dark = '#8a6038';
    const P = (o: THREE.Object3D) => {
      this.pieces.push(o);
      this.body.add(o);
      o.visible = false;
    };
    const TIER = HUTCH.tierH;
    // legs
    for (const lx of [-W / 2 + 0.08, W / 2 - 0.08])
      for (const lz of [-depth / 2 + 0.08, depth / 2 - 0.08]) P(box(0.1, floorY, 0.1, dark, { x: x + lx, y: floorY / 2, z: z + lz }));
    // two tiers of three boxes: lower = the fattening study, upper = the older rabbits
    for (let t = 0; t < 2; t++) {
      const fy = floorY + t * TIER;
      P(box(W, 0.07, depth, wood, { x, y: fy, z }));
      P(box(W, boxH, 0.05, wood, { x, y: fy + boxH / 2, z: z - depth / 2 + 0.025 }));
      for (let i = 0; i <= 3; i++) P(box(0.05, boxH, depth, i % 3 === 0 ? wood : '#c99a63', { x: x - W / 2 + i * boxW, y: fy + boxH / 2, z }));
      // lid between the tiers
      P(box(W, 0.05, depth, dark, { x, y: fy + boxH + 0.03, z }));
      for (let i = 0; i < 3; i++) {
        const s = box(boxW - 0.08, 0.04, depth - 0.08, '#e3c766', { x: x - W / 2 + boxW * (i + 0.5), y: fy + 0.06, z, shadow: false });
        P(s);
        const d = box(boxW - 0.24, 0.042, depth - 0.3, '#6d5a2a', { x: x - W / 2 + boxW * (i + 0.5), y: fy + 0.065, z: z + 0.08, shadow: false });
        d.visible = false;
        this.body.add(d);
        this.dirt.push(d);
      }
    }
    // roof (corrugated sheet, sloping back) on top of the upper tier
    const roof = new THREE.Group();
    for (let i = 0; i < 12; i++)
      roof.add(box(W / 12 + 0.02, 0.04, depth + 0.5, i % 2 ? '#a9b4bd' : '#96a2ab', { x: -W / 2 + (i + 0.5) * (W / 12), y: (i % 2) * 0.03 }));
    roof.position.set(x, floorY + TIER + boxH + 0.1, z + 0.05);
    roof.rotation.x = 0.16;
    P(roof);
    // feeders, water bowls, doors
    for (let t = 0; t < 2; t++)
      for (let i = 0; i < 3; i++) {
        const fy = floorY + t * TIER;
        const cx = x - W / 2 + boxW * (i + 0.5);
        this.boxAnchors.push(new THREE.Vector3(cx - 0.12, fy + 0.09, z - 0.08));
        const feeder = box(0.3, 0.12, 0.16, '#6e7479', { x: cx + 0.38, y: fy + 0.1, z: z + 0.32 });
        P(feeder);
        const pellets = box(0.27, 0.04, 0.13, '#9c7b4a', { x: cx + 0.38, y: fy + 0.15, z: z + 0.32, shadow: false });
        pellets.visible = false;
        this.body.add(pellets);
        this.feeders.push(pellets);
        const bowl = cyl(0.11, 0.09, 0.07, '#d14b3a', 10, { x: cx + 0.38, y: fy + 0.08, z: z - 0.28 });
        P(bowl);
        const water = cyl(0.095, 0.095, 0.02, '#4aa3df', 10, { x: cx + 0.38, y: fy + 0.11, z: z - 0.28, shadow: false });
        water.visible = false;
        this.body.add(water);
        this.water.push(water);
        // automatic drinker (crafted later): a bottle on the back wall with a nipple
        const bottle = group(
          cyl(0.06, 0.06, 0.32, '#bfe3f2', 8, { y: 0.42 }),
          cyl(0.055, 0.055, 0.2, '#4aa3df', 8, { y: 0.36 }),
          cyl(0.015, 0.01, 0.1, '#8a8f93', 5, { y: 0.22 }),
        );
        bottle.position.set(cx - 0.42, fy, z - depth / 2 + 0.11);
        bottle.visible = false;
        this.body.add(bottle);
        this.bottles.push(bottle);
        // mesh door: frame + see-through wire grid
        const door = new THREE.Group();
        const fw = boxW - 0.12;
        const fh = boxH - 0.1;
        door.add(box(fw, 0.04, 0.04, dark, { x: fw / 2, y: 0 }), box(fw, 0.04, 0.04, dark, { x: fw / 2, y: fh }));
        door.add(box(0.04, fh, 0.04, dark, { x: 0, y: fh / 2 }), box(0.04, fh, 0.04, dark, { x: fw, y: fh / 2 }));
        const wire = mat('#c5ccd1');
        for (let k = 1; k < 9; k++) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(0.01, fh, 0.01), wire);
          v.position.set((k * fw) / 9, fh / 2, 0);
          door.add(v);
        }
        for (let k = 1; k < 6; k++) {
          const hz = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.01, 0.01), wire);
          hz.position.set(fw / 2, (k * fh) / 6, 0);
          door.add(hz);
        }
        door.position.set(x - W / 2 + boxW * i + 0.06, fy + 0.05, z + depth / 2);
        this.doors.push(door);
        P(door);
        // name plate above the door
        P(box(0.4, 0.12, 0.03, t ? '#e8d9b5' : '#f3ead6', { x: cx, y: fy + boxH - 0.02, z: z + depth / 2 + 0.03 }));
      }
    // anchors to world space
    this.body.updateMatrixWorld(true);
    for (const a of this.boxAnchors) this.body.localToWorld(a);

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
    table.rotation.y = HUTCH.rot; // display faces the same way as the hutch doors
    this.root.add(table);
    table.updateMatrixWorld(true);
    this.scalePlate.copy(table.localToWorld(new THREE.Vector3(-0.15, 0.96, 0)));
    this.setScaleDisplay('0 g');
  }

  /** world point inside box `i`, offset (along, out) from its anchor in hutch-local axes */
  boxPoint(i: number, along: number, out: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = this.boxAnchors[i];
    return target.set(a.x + along * cosR + out * sinR, a.y, a.z - along * sinR + out * cosR);
  }

  /** show the drinking bottles once the automatic drinker is built */
  setAutoWater(on: boolean): void {
    for (const b of this.bottles) b.visible = on && this.built;
  }

  addColliders(c: Colliders): void {
    const alongX = Math.abs(cosR) > 0.5;
    const L = HUTCH.boxW * 3 + 0.2;
    const D = HUTCH.depth + 0.1;
    c.addBox(HUTCH.x, HUTCH.z, alongX ? L : D, alongX ? D : L);
    c.addBox(HUTCH.scale.x, HUTCH.scale.z, alongX ? 1.2 : 0.8, alongX ? 0.8 : 1.2);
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
