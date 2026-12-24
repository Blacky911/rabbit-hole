// The garden: terrain, fence, buildings, vegetation. Also exposes colliders and minimap features.
import * as THREE from 'three';
import type { StringKey } from '../data/strings';
import { PICKUPS } from '../data/pickups';
import { GARDEN_HALF, HOUSE_SPOTS, LAYOUT, PROP_ZONES } from './layout';
export { GARDEN_HALF, HOUSE_SPOTS, LAYOUT, PROP_ZONES };
import { Colliders } from './colliders';
import { ball, blob, box, cone, cyl, group, mat, rng } from './lowpoly';


export interface MapFeature {
  kind: 'rect' | 'circle';
  x: number;
  z: number;
  w?: number;
  d?: number;
  r?: number;
  color: string;
  label?: StringKey;
}

/** Axis-aligned region used for "is player inside building" checks. */
export interface Region {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}



/** flower colours on the lawn and the herb each one is (all give medicinal herbs) */
export const FLOWER_KINDS: { color: string; cs: string; en: string }[] = [
  { color: '#f2d23b', cs: 'třezalku', en: "St John's wort" },
  { color: '#e45d8c', cs: 'sléz', en: 'mallow' },
  { color: '#ffffff', cs: 'heřmánek', en: 'chamomile' },
  { color: '#9b6fe0', cs: 'levanduli', en: 'lavender' },
  { color: '#ff7b39', cs: 'měsíček', en: 'marigold' },
];

export class Garden {
  readonly root = new THREE.Group();
  readonly colliders = new Colliders();
  readonly features: MapFeature[] = [];
  /** Objects hidden when the player is inside the house. */
  private houseHide: THREE.Object3D[] = [];
  /** building meshes the camera collides with */
  readonly occluders: THREE.Object3D[] = [];
  /** other buildings: roofs hidden while the player is inside */
  private roofZones: { r: Region; objs: THREE.Object3D[] }[] = [];
  houseRegion!: Region;
  private exclusions: Region[] = [];
  private water!: THREE.Mesh;
  /** Stakes and sign of the hutch building site (hidden once built). */
  hutchSite!: THREE.Group;
  private time = 0;
  /** Trees that fade out when they block the view of the player. */
  private fadeables: { x: number; z: number; mats: THREE.MeshStandardMaterial[]; o: number }[] = [];
  /** pickable flower clusters (herbs) – kind indexes FLOWER_KINDS */
  readonly flowers: { x: number; z: number; obj: THREE.Group; kind: number }[] = [];
  /** bushes carrying berries (currants / raspberries) */
  readonly berryBushes: { x: number; z: number; berries: THREE.Group }[] = [];
  /** beehives in the orchard */
  readonly hives: { x: number; z: number }[] = [];
  /** apple trees (the apples hang high – jump to pick them) */
  readonly appleTrees: { x: number; z: number; apples: THREE.Object3D[] }[] = [];
  /** round hay bales on the meadow (SW corner) */
  readonly hayBales: { x: number; z: number }[] = [];
  /** the garden bench by the pond (seat centre) and the yaw you sit facing */
  bench = { x: 0, z: 0, yaw: 0 };
  /** wooden pier into the pond: deck rectangle and top height */
  pier = { x1: 0, x2: 0, z: 0, hw: 0.65, y: 0.24 };
  private pierFeature!: MapFeature;
  /** chopping block next to the woodpile */
  choppingBlock = { x: 0, z: 0 };
  /** ladder on the house's east gable: foot, top (on the roof edge) */
  ladder = { footX: 0, topX: 0, z: 0, topY: 0 };
  /** tomato plants in the greenhouse */
  readonly tomatoes: { x: number; z: number; fruit: THREE.Group }[] = [];

  constructor() {
    this.buildGround();
    this.buildFence();
    this.buildPath();
    this.buildHouse();
    this.buildShed();
    this.buildBarn();
    this.buildGreenhouse();
    this.buildCompost();
    this.buildBeds();
    this.buildWoodpile();
    this.buildHutchSite();
    this.buildPond();
    this.buildOrchard();
    for (const z of Object.values(PROP_ZONES)) this.exclude(z.x, z.z, z.w, z.d, 1.2);
    this.buildVegetation();
    this.buildSpruces();
  }

  /** the hidden Magnum shells: a box tucked in the top of one of the dwarf spruces (jump for it like a high apple) */
  secretShells: { x: number; z: number; obj: THREE.Object3D } | null = null;

  /** a small grove of dwarf spruces in the west corner; grandpa hid a box of shells in the top of one of them */
  private buildSpruces(): void {
    const r = rng(1717);
    const spots: [number, number][] = [];
    for (const [cx, cz] of [[-40, -36], [-38, -38], [-40, 38], [-36, -40]] as [number, number][]) {
      for (const [dx, dz] of [[0, 0], [2.6, 0.8], [0.9, 2.7], [-1.9, 2.1]] as [number, number][]) if (this.isFree(cx + dx, cz + dz)) spots.push([cx + dx, cz + dz]);
      if (spots.length >= 4) break;
      spots.length = 0;
    }
    spots.forEach(([x, z], i) => {
      const s = 0.55 + r() * 0.08;
      const t = new THREE.Group();
      t.add(cyl(0.1, 0.14, 1.0 * s, '#5b3d24', 5, { y: 0.5 * s }));
      for (let k = 0; k < 3; k++) t.add(cone((1.35 - k * 0.32) * s, 1.8 * s, k % 2 ? '#2f5e3a' : '#2a5434', 7, { y: (1.5 + k * 1.0) * s }));
      t.position.set(x, 0, z);
      t.rotation.y = r() * Math.PI * 2;
      this.root.add(t);
      this.colliders.addCircle(x, z, 0.3);
      this.exclude(x, z, 0.5, 0.5, 1.2);
      this.features.push({ kind: 'circle', x, z, r: 1.0, color: '#2f5e3a' });
      if (i === 2) {
        // a dark-red cardboard box hidden among the needles near the tip
        const top = (1.5 + 2 * 1.0) * s;
        const box3 = new THREE.Group();
        box3.add(box(0.2, 0.1, 0.14, '#5a1e1a', { y: 0 }));
        box3.add(box(0.205, 0.02, 0.145, '#c9a227', { y: 0.03 }));
        box3.position.set(0.12, top - 0.05, 0.1);
        box3.rotation.set(0.3, 0.6, -0.2);
        t.add(box3);
        this.secretShells = { x, z, obj: box3 };
      }
    });
  }

  update(dt: number, px: number, pz: number, camX: number, camZ: number, py = 0): void {
    this.time += dt;
    // fade trees standing between camera and player
    const sx = camX - px;
    const sz = camZ - pz;
    const sl = sx * sx + sz * sz;
    for (const f of this.fadeables) {
      const tt = Math.max(0, Math.min(1, ((f.x - px) * sx + (f.z - pz) * sz) / sl));
      const d = Math.hypot(px + sx * tt - f.x, pz + sz * tt - f.z);
      const target = tt > 0.02 && d < 2.6 ? 0.22 : 1;
      if (Math.abs(f.o - target) > 0.01) {
        f.o += (target - f.o) * Math.min(1, dt * 8);
        for (const m of f.mats) {
          m.opacity = f.o;
          m.transparent = f.o < 0.99;
          m.depthWrite = f.o >= 0.99;
        }
      }
    }
    const r = this.houseRegion;
    const inside = py < 2 && px > r.x1 && px < r.x2 && pz > r.z1 && pz < r.z2;
    for (const o of this.houseHide) o.visible = !inside;
    for (const z of this.roofZones) {
      const inZ = px > z.r.x1 && px < z.r.x2 && pz > z.r.z1 && pz < z.r.z2;
      for (const o of z.objs) o.visible = !inZ;
    }
    const wp = this.water.geometry.attributes.position;
    for (let i = 0; i < wp.count; i++) {
      const x = wp.getX(i);
      const y = wp.getY(i);
      wp.setZ(i, Math.sin(this.time * 1.5 + x * 1.3 + y * 0.9) * 0.04);
    }
    wp.needsUpdate = true;
  }

  /** lawn material (snow cover brightens it) */
  groundMat!: THREE.MeshStandardMaterial;

  isInsideHouse(px: number, pz: number, py = 0): boolean {
    const r = this.houseRegion;
    return py < 2 && px > r.x1 && px < r.x2 && pz > r.z1 && pz < r.z2;
  }

  /** Top of the house roof at (x, z), or null when not above the roof. Ridge along X, eaves at y 2.9. */
  roofY(x: number, z: number): number | null {
    const { x: hx, z: hz, w, d } = LAYOUT.house;
    const half = d / 2 + 0.5;
    if (Math.abs(x - hx) > w / 2 + 0.5 || Math.abs(z - hz) > half) return null;
    return 2.9 + 2.4 * (1 - Math.abs(z - hz) / half) + 0.09;
  }

  /** meshes things are put down on: the lawn and the building floors (see surfaceY) */
  readonly floors: THREE.Object3D[] = [];
  private floorRay = new THREE.Raycaster();
  private floorsReady = false;

  /** Height of the ground or the building floor under (x, z) – where an item put down there should stand.
   *  (Round 18 #14: one place for it instead of hand-tuned heights, so nothing sinks into a floor.) */
  surfaceY(x: number, z: number): number {
    if (!this.floorsReady) {
      this.floorsReady = true;
      this.root.updateMatrixWorld(true);
    }
    this.floorRay.set(new THREE.Vector3(x, 1.2, z), new THREE.Vector3(0, -1, 0));
    this.floorRay.far = 3;
    const hit = this.floorRay.intersectObjects(this.floors, false)[0];
    return hit ? Math.max(-0.1, hit.point.y) : 0;
  }

  /** Put `obj` at (x, z) standing on the surface there (or on a shelf / table top at `y`): its lowest point is
   *  lifted to that height if the model would poke below it. */
  placeOn(obj: THREE.Object3D, x: number, z: number, y?: number): void {
    const base = y ?? this.surfaceY(x, z);
    obj.position.set(x, base, z);
    obj.updateMatrixWorld(true);
    const min = new THREE.Box3().setFromObject(obj, true).min.y;
    if (Number.isFinite(min) && min < base - 0.004) obj.position.y += base - min;
  }

  /** Height of whatever the player can stand on at (x, z) besides the lawn: the pier deck, the roof. */
  floorAt(x: number, z: number, y: number): number {
    const P = this.pier;
    if (y < 1.5 && x > P.x2 && x < P.x1 && Math.abs(z - P.z) < P.hw) return P.y;
    if (y > 2.2) {
      const r = this.roofY(x, z);
      if (r !== null) return r;
    }
    return 0;
  }

  exclude(x: number, z: number, w: number, d: number, margin = 2): void {
    this.exclusions.push({ x1: x - w / 2 - margin, z1: z - d / 2 - margin, x2: x + w / 2 + margin, z2: z + d / 2 + margin });
  }
  /** true on open lawn: away from buildings, beds, the pond, trees, bushes, rocks and placed props */
  isFree(x: number, z: number): boolean {
    return !this.exclusions.some((r) => x > r.x1 && x < r.x2 && z > r.z1 && z < r.z2);
  }

  // ---------------------------------------------------------------- terrain
  private buildGround(): void {
    const size = 240;
    const seg = 80;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors: number[] = [];
    const r = rng(7);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const out = Math.max(Math.abs(x), Math.abs(z)) - (GARDEN_HALF + 4);
      let y = 0;
      if (out > 0) y = Math.min(out * 0.12, 6) * (0.6 + 0.4 * Math.sin(x * 0.11) * Math.cos(z * 0.09)) + (r() - 0.5) * 0.4;
      else y = (r() - 0.5) * 0.05;
      // under the buildings the lawn dips a little, so no grass pokes through the floors (grid step 3 m)
      for (const b of [LAYOUT.house, LAYOUT.shed, LAYOUT.barn, LAYOUT.greenhouse])
        if (Math.abs(x - b.x) < b.w / 2 + 3.1 && Math.abs(z - b.z) < b.d / 2 + 3.1) y = Math.min(y, -0.04);
      pos.setY(i, y);
      const v = 0.85 + r() * 0.2;
      c.setHSL(0.27 + (r() - 0.5) * 0.03, 0.45, 0.36 * v);
      if (out > 0) c.offsetHSL(0.01, -0.05, -0.03);
      colors.push(c.r, c.g, c.b);
    }
    // Non-indexed for faceted per-face colouring.
    const ng = g.toNonIndexed();
    const npos = ng.attributes.position;
    const fc: number[] = [];
    for (let i = 0; i < npos.count; i += 3) {
      const shade = 0.9 + r() * 0.18;
      c.setHSL(0.27 + (r() - 0.5) * 0.035, 0.55, 0.3 * shade);
      const cx = (npos.getX(i) + npos.getX(i + 1) + npos.getX(i + 2)) / 3;
      const cz = (npos.getZ(i) + npos.getZ(i + 1) + npos.getZ(i + 2)) / 3;
      if (Math.max(Math.abs(cx), Math.abs(cz)) > GARDEN_HALF + 4) c.offsetHSL(0.015, -0.06, -0.04);
      for (let k = 0; k < 3; k++) fc.push(c.r, c.g, c.b);
    }
    ng.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    ng.computeVertexNormals();
    this.groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
    const m = new THREE.Mesh(ng, this.groundMat);
    m.receiveShadow = true;
    this.root.add(m);
    this.floors.push(m);
    void colors;
  }

  private buildFence(): void {
    const H = GARDEN_HALF;
    const fence = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(0.14, 1.3, 0.14);
    const picketGeo = new THREE.BoxGeometry(0.09, 1.1, 0.04);
    const postMat = mat('#7a5634');
    const picketMat = mat('#a87c4f');
    const posts: THREE.Matrix4[] = [];
    const pickets: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    const side = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const ang = Math.atan2(z2 - z1, x2 - x1);
      const n = Math.round(len / 2.5);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        tmp.position.set(x1 + (x2 - x1) * t, 0.65, z1 + (z2 - z1) * t);
        tmp.rotation.set(0, -ang, 0);
        tmp.updateMatrix();
        posts.push(tmp.matrix.clone());
      }
      const np = Math.floor(len / 0.22);
      for (let i = 0; i < np; i++) {
        const t = (i + 0.5) / np;
        tmp.position.set(x1 + (x2 - x1) * t, 0.55 + (i % 2) * 0.05, z1 + (z2 - z1) * t);
        tmp.rotation.set(0, -ang, 0);
        tmp.updateMatrix();
        pickets.push(tmp.matrix.clone());
      }
      // rails
      for (const y of [0.35, 0.85]) {
        const rail = box(len, 0.08, 0.05, '#7a5634', { x: (x1 + x2) / 2, y, z: (z1 + z2) / 2, ry: -ang });
        fence.add(rail);
      }
      this.colliders.addBox((x1 + x2) / 2, (z1 + z2) / 2, Math.abs(x2 - x1) + 0.3, Math.abs(z2 - z1) + 0.3);
    };
    const gw = 1.8;
    side(-H, -H, H, -H);
    side(-H, -H, -H, H);
    side(H, -H, H, H);
    side(-H, H, -gw, H);
    side(gw, H, H, H);
    const ip = new THREE.InstancedMesh(postGeo, postMat, posts.length);
    posts.forEach((m, i) => ip.setMatrixAt(i, m));
    const ik = new THREE.InstancedMesh(picketGeo, picketMat, pickets.length);
    pickets.forEach((m, i) => ik.setMatrixAt(i, m));
    ip.castShadow = ik.castShadow = true;
    fence.add(ip, ik);
    // gate (open)
    const gate = group(
      box(1.7, 0.08, 0.05, '#7a5634', { y: 0.35, x: 0.85 }),
      box(1.7, 0.08, 0.05, '#7a5634', { y: 0.85, x: 0.85 }),
      box(0.05, 1.0, 1.7 * 0 + 0.05, '#7a5634', { y: 0.6, x: 1.65 }),
    );
    gate.position.set(gw, 0, H);
    gate.rotation.y = Math.PI; // closed
    fence.add(gate);
    this.colliders.addBox(0, H, gw * 2 + 0.4, 0.4); // nobody leaves the garden
    this.root.add(fence);
  }

  private buildPath(): void {
    const r = rng(11);
    const tiles = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.45, 0.5, 0.08, 6);
    const path = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.floor(len / 0.75);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const m = new THREE.Mesh(geo, mat(r() > 0.5 ? '#9c9a92' : '#8b8a83'));
        m.position.set(x1 + (x2 - x1) * t + (r() - 0.5) * 0.5, 0.03, z1 + (z2 - z1) * t + (r() - 0.5) * 0.3);
        m.rotation.y = r() * 3;
        m.scale.setScalar(0.8 + r() * 0.35);
        m.receiveShadow = true;
        tiles.add(m);
      }
    };
    path(0, GARDEN_HALF + 2, 0, LAYOUT.house.z + LAYOUT.house.d / 2 + 0.5);
    const porch = LAYOUT.house.z + LAYOUT.house.d / 2 + 1.6;
    path(0, LAYOUT.hutch.z, LAYOUT.hutch.x - LAYOUT.hutch.depth / 2 - 1.3, LAYOUT.hutch.z);
    path(0, LAYOUT.woodpile.z, LAYOUT.woodpile.x - 2, LAYOUT.woodpile.z);
    path(0, porch, LAYOUT.barn.x - LAYOUT.barn.w / 2 - 1, LAYOUT.barn.z);
    path(0, porch, LAYOUT.shed.x + LAYOUT.shed.w / 2 + 1, LAYOUT.shed.z);
    path(0, LAYOUT.greenhouse.z, LAYOUT.greenhouse.x + LAYOUT.greenhouse.w / 2 + 1, LAYOUT.greenhouse.z);
    this.root.add(tiles);
  }

  // ---------------------------------------------------------------- buildings
  /** A straight wall segment along X or Z with optional collider. */
  private wall(
    parent: THREE.Object3D,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    h: number,
    color: string,
    t = 0.3,
    collide = true,
  ): THREE.Mesh {
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    const len = alongX ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
    const w = alongX ? len : t;
    const d = alongX ? t : len;
    const m = box(w, h, d, color, { x: (x1 + x2) / 2, y: h / 2, z: (z1 + z2) / 2 });
    parent.add(m);
    if (collide) this.colliders.addBox((x1 + x2) / 2, (z1 + z2) / 2, w, d);
    return m;
  }

  private gableRoof(w: number, d: number, h: number, wallH: number, color: string, overhang = 0.5): THREE.Group {
    // Ridge along X.
    const half = d / 2 + overhang;
    const slope = Math.hypot(half, h);
    const ang = Math.atan2(h, half);
    const g = new THREE.Group();
    const a = box(w + overhang * 2, 0.15, slope, color, { y: wallH + h / 2, z: -half / 2, rx: -ang });
    const b = box(w + overhang * 2, 0.15, slope, color, { y: wallH + h / 2, z: half / 2, rx: ang });
    g.add(a, b);
    // gable triangles
    const tri = new THREE.Shape();
    tri.moveTo(-d / 2, 0);
    tri.lineTo(d / 2, 0);
    tri.lineTo(0, h);
    tri.closePath();
    const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.25, bevelEnabled: false });
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(tg, mat('#d8cfc0'));
      m.rotation.y = Math.PI / 2;
      m.position.set(sx * (w / 2) - (sx > 0 ? 0.25 : 0), wallH, 0);
      m.castShadow = true;
      g.add(m);
    }
    return g;
  }

  private buildHouse(): void {
    const { x, z, w, d } = LAYOUT.house;
    const h = 2.9;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const wallC = '#efe6d6';
    const hw = w / 2;
    const hd = d / 2;
    const door = 1.8;
    // floor
    const hf = box(w, 0.02, d, '#9b7653', { y: 0.0, shadow: false }); // floor top at y 0.01 – you stand on it, dropped items show
    g.add(hf);
    this.floors.push(hf);
    // outer walls (local coords, colliders need world coords -> offset)
    const W = (x1: number, z1: number, x2: number, z2: number, hh = h, c = wallC, t = 0.3) => {
      const m = this.wall(g, x1, z1, x2, z2, hh, c, t, false);
      const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
      this.colliders.addBox(x + (x1 + x2) / 2, z + (z1 + z2) / 2, alongX ? Math.abs(x2 - x1) : t, alongX ? t : Math.abs(z2 - z1));
      return m;
    };
    W(-hw, -hd, hw, -hd);
    W(-hw, -hd, -hw, hd);
    W(hw, -hd, hw, hd);
    // south wall with door gap; these are hidden when inside so the camera can see
    const s1 = W(-hw, hd, -door / 2, hd);
    const s2 = W(door / 2, hd, hw, hd);
    const lintel = box(door, 0.6, 0.3, wallC, { x: 0, y: h - 0.3, z: hd });
    g.add(lintel);
    this.houseHide.push(s1, s2, lintel);
    // interior: vestibule (south 3.2 m) with a pantry (west) and a utility room (east);
    // north part = kitchen + living room (west) and the bedroom (east, behind a wall with a doorway)
    const pz = hd - 3.2;
    const IW = '#e4d7bf';
    W(-hw, pz, -1.2, pz, h, IW, 0.2);
    W(1.2, pz, hw, pz, h, IW, 0.2);
    W(-3.5, pz, -3.5, pz + 0.5, h, IW, 0.2);
    W(-3.5, pz + 1.5, -3.5, hd, h, IW, 0.2);
    W(3.5, pz, 3.5, pz + 0.5, h, IW, 0.2);
    W(3.5, pz + 1.5, 3.5, hd, h, IW, 0.2);
    const bx = HOUSE_SPOTS.bedroomWallX - x;
    W(bx, -hd, bx, pz - 1.7, h, IW, 0.2);
    W(bx, pz - 0.5, bx, pz, h, IW, 0.2);
    g.add(box(0.2, 0.6, 1.2, IW, { x: bx, y: h - 0.3, z: pz - 1.1 })); // lintel over the bedroom door
    // windows: glass + a white sill on the inside (the one above the counter sits on the worktop)
    const sill = (wx: number, wz: number, alongX: boolean) =>
      g.add(box(alongX ? 1.6 : 0.5, 0.06, alongX ? 0.5 : 1.6, '#ffffff', { x: wx, y: 1.08, z: wz, shadow: false }));
    for (const wx of [-5, 5]) {
      // the bedroom's north window sits centred over the bed (round 19 #11)
      const nx = wx > 0 ? HOUSE_SPOTS.bed.x - x : wx;
      g.add(box(1.4, 1.0, 0.34, '#9fd0e6', { x: nx, y: 1.6, z: -hd, shadow: false }));
      sill(nx, -hd + 0.1, true);
      const sw = box(1.4, 1.0, 0.34, '#9fd0e6', { x: wx, y: 1.6, z: hd, shadow: false });
      g.add(sw);
      this.houseHide.push(sw);
    }
    for (const sx of [-1, 1]) {
      g.add(box(0.34, 1.0, 1.4, '#9fd0e6', { x: sx * hw, y: 1.6, z: -1, shadow: false }));
      sill(sx * (hw - 0.1), -1, false);
    }
    // roof + chimney
    const roof = this.gableRoof(w, d, 2.4, h, '#a2432f');
    const chimney = box(0.8, 2.2, 0.8, '#8a4b3a', { x: -3.2, y: h + 2.2, z: -1.5 });
    roof.add(chimney);
    g.add(roof);
    this.houseHide.push(roof);
    // porch step + door frame
    g.add(box(2.6, 0.15, 1.2, '#8c8c86', { y: 0.075, z: hd + 0.6 }));
    const F = (m: THREE.Object3D, cw?: number, cd?: number) => {
      g.add(m);
      if (cw) this.colliders.addBox(x + m.position.x, z + m.position.z, cw, cd!);
      return m;
    };
    const L = (p: { x: number; z: number }) => ({ x: p.x - x, z: p.z - z });
    // ---- kitchen: counter along the north wall with sink, cooktop, drawers, upper cabinets, fridge
    const cz = -hd + 0.5;
    F(box(4.4, 0.95, 0.7, '#ddd6c8', { x: -4.4, y: 0.47, z: cz }), 4.4, 0.7);
    F(box(4.5, 0.05, 0.75, '#6b6b6b', { x: -4.4, y: 0.975, z: cz }));
    for (const dx of [-6.2, -5.4, -3.2, -2.5]) F(box(0.5, 0.02, 0.02, '#6e7479', { x: dx, y: 0.78, z: cz + 0.36 })); // cabinet handles
    const sk = L(HOUSE_SPOTS.sink);
    F(box(0.6, 0.04, 0.42, '#b9c0c5', { x: sk.x, y: 0.985, z: sk.z }));
    F(box(0.5, 0.03, 0.32, '#7d868c', { x: sk.x, y: 0.99, z: sk.z }));
    F(cyl(0.02, 0.02, 0.3, '#b9c0c5', 6, { x: sk.x, y: 1.14, z: sk.z - 0.24 }));
    F(box(0.04, 0.03, 0.18, '#b9c0c5', { x: sk.x, y: 1.28, z: sk.z - 0.16 }));
    const st = L(HOUSE_SPOTS.stove);
    F(box(0.62, 0.025, 0.5, '#1d1f22', { x: st.x, y: 1.0, z: st.z }));
    for (const [ox, oz] of [[-0.15, -0.12], [0.15, -0.12], [-0.15, 0.12], [0.15, 0.12]])
      F(cyl(0.09, 0.09, 0.006, '#4a4d52', 14, { x: st.x + ox, y: 1.015, z: st.z + oz, shadow: false }));
    F(box(0.7, 0.35, 0.45, '#c9c9c9', { x: st.x, y: 2.15, z: -hd + 0.38 })); // cooker hood
    for (const [ux, uw] of [[-6.3, 0.9], [-2.45, 0.7]]) F(box(uw, 0.7, 0.35, '#cfc6b4', { x: ux, y: 2.15, z: -hd + 0.33 }));
    F(box(0.7, 1.85, 0.65, '#e9eef0', { x: -1.75, y: 0.93, z: cz + 0.02 }), 0.7, 0.65); // fridge
    F(box(0.03, 0.5, 0.03, '#9aa3a9', { x: -1.52, y: 1.2, z: cz + 0.36 }));
    // dining table + chairs
    F(box(1.8, 0.08, 1.0, '#8a5a35', { x: -4.6, y: 0.78, z: -1.4 }), 1.8, 1.0);
    for (const [lx, lz] of [[-5.4, -1.8], [-3.8, -1.8], [-5.4, -1.0], [-3.8, -1.0]]) F(box(0.07, 0.74, 0.07, '#6e4628', { x: lx, y: 0.37, z: lz }));
    for (const [cx2, cz2] of [[-5.2, -0.5], [-4.0, -0.5], [-5.2, -2.3], [-4.0, -2.3]]) {
      F(box(0.45, 0.06, 0.45, '#6e4628', { x: cx2, y: 0.46, z: cz2 }));
      F(box(0.45, 0.5, 0.05, '#6e4628', { x: cx2, y: 0.72, z: cz2 + (cz2 > -1.4 ? 0.2 : -0.2) }));
      for (const [a, b2] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) F(box(0.04, 0.44, 0.04, '#5a391f', { x: cx2 + a, y: 0.22, z: cz2 + b2 }));
    }
    // ---- living corner: sofa facing the TV on the bedroom wall, rug, coffee table
    const so = L(HOUSE_SPOTS.sofa);
    F(box(0.9, 0.45, 2.3, '#5a7d8c', { x: so.x, y: 0.23, z: so.z }), 0.9, 2.3);
    F(box(0.25, 0.55, 2.3, '#4d6c79', { x: so.x - 0.38, y: 0.65, z: so.z }));
    for (const s2 of [-1, 1]) F(box(0.9, 0.3, 0.2, '#4d6c79', { x: so.x, y: 0.55, z: so.z + s2 * 1.1 }));
    F(box(2.4, 0.01, 2.0, '#b5524a', { x: so.x + 1.4, y: 0.012, z: so.z, shadow: false }));
    F(box(0.5, 0.4, 0.9, '#7b5232', { x: so.x + 1.45, y: 0.2, z: so.z }));
    const tv = L(HOUSE_SPOTS.tv);
    F(box(0.4, 0.5, 1.6, '#3b2a1e', { x: tv.x - 0.05, y: 0.25, z: tv.z }), 0.4, 1.6);
    F(box(0.06, 0.62, 1.1, '#111316', { x: tv.x - 0.05, y: 0.86, z: tv.z }));
    F(box(0.01, 0.54, 1.02, '#26323c', { x: tv.x - 0.085, y: 0.86, z: tv.z }));
    F(box(0.12, 0.04, 0.3, '#111316', { x: tv.x - 0.05, y: 0.52, z: tv.z }));
    // ---- bedroom: double bed, nightstand, wardrobe, dresser, rug (the safe is added by the game)
    const bd = L(HOUSE_SPOTS.bed);
    F(box(1.7, 0.35, 2.15, '#7b5232', { x: bd.x, y: 0.2, z: bd.z }), 1.7, 2.15);
    F(box(1.6, 0.18, 2.05, '#f3efe6', { x: bd.x, y: 0.45, z: bd.z }));
    F(box(1.66, 0.1, 1.4, '#6d8fb3', { x: bd.x, y: 0.56, z: bd.z + 0.35 })); // duvet
    for (const px of [-0.4, 0.4]) F(box(0.6, 0.14, 0.38, '#ffffff', { x: bd.x + px, y: 0.6, z: bd.z - 0.78 }));
    F(box(1.8, 1.0, 0.08, '#6a4528', { x: bd.x, y: 0.5, z: bd.z - 1.06 })); // headboard
    const ns = L(HOUSE_SPOTS.nightstand);
    F(box(0.55, 0.55, 0.45, '#7b5232', { x: ns.x, y: 0.275, z: ns.z }), 0.55, 0.45);
    F(cyl(0.08, 0.1, 0.05, '#d8c79a', 8, { x: ns.x - 0.1, y: 0.58, z: ns.z - 0.05 }));
    F(cone(0.12, 0.16, '#f2e4b8', 8, { x: ns.x - 0.1, y: 0.78, z: ns.z - 0.05 }));
    F(cyl(0.012, 0.012, 0.2, '#555', 4, { x: ns.x - 0.1, y: 0.68, z: ns.z - 0.05 }));
    F(box(1.6, 2.1, 0.6, '#8a6038', { x: hw - 0.35, y: 1.05, z: 0.75, ry: Math.PI / 2 }), 0.6, 1.6); // wardrobe
    F(box(0.02, 1.9, 0.02, '#3b2a1e', { x: hw - 0.66, y: 1.05, z: 0.75 }));
    const dr = L(HOUSE_SPOTS.dresser);
    F(box(1.2, 0.85, 0.45, '#7b5232', { x: dr.x, y: 0.43, z: dr.z }), 1.2, 0.45);
    for (const dy of [0.25, 0.5, 0.75]) F(box(0.2, 0.025, 0.02, '#c9a46b', { x: dr.x, y: dy, z: dr.z - 0.23 }));
    F(box(2.0, 0.01, 1.4, '#c9b28a', { x: bd.x, y: 0.012, z: bd.z + 1.8, shadow: false }));
    // vestibule: shoe rack, coat hooks; pantry shelves (west), washing machine (east)
    F(box(0.4, 0.5, 1.2, '#7b5232', { x: -2.9, y: 0.25, z: hd - 1.2 }), 0.4, 1.2);
    // coat rack on the east vestibule wall, south of the laundry doorway
    F(box(0.06, 0.06, 0.9, '#6e4628', { x: 3.3, y: 1.7, z: hd - 0.6 }));
    for (const [cz2, cc] of [[hd - 0.85, '#3d5a7a'], [hd - 0.4, '#7a3d3d']] as const) F(box(0.12, 0.7, 0.4, cc, { x: 3.25, y: 1.3, z: cz2 }));
    for (const ky of [0.6, 1.2, 1.8]) F(box(0.4, 0.05, 1.6, '#a88a62', { x: -hw + 0.4, y: ky, z: 3.4 }));
    F(box(0.6, 0.85, 0.6, '#f2f2f2', { x: 6.4, y: 0.43, z: hd - 0.5 }), 0.6, 0.6);
    F(cyl(0.2, 0.2, 0.02, '#7d868c', 12, { x: 6.4, y: 0.5, z: hd - 0.81, rx: Math.PI / 2 })); // drum door faces the room
    F(cyl(0.15, 0.15, 0.022, '#a9c4d6', 12, { x: 6.4, y: 0.5, z: hd - 0.815, rx: Math.PI / 2 }));
    F(box(0.5, 0.06, 0.02, '#c9c9c9', { x: 6.4, y: 0.8, z: hd - 0.81 }));
    this.root.add(g);
    this.buildLadder();
    this.houseRegion = { x1: x - hw, z1: z - hd, x2: x + hw, z2: z + hd + 0.2 };
    this.occluders.push(g);
    this.exclude(x, z, w, d, 3);
    this.features.push({ kind: 'rect', x, z, w, d, color: '#c8b8a0', label: 'place.house' });
  }

  /** wooden ladder leaning on the east gable near the north corner – up to the roof */
  private buildLadder(): void {
    const { x, z, w } = LAYOUT.house;
    const lz = z - 4.4;
    const topY = this.roofY(x + w / 2 + 0.45, lz)!;
    const footX = x + w / 2 + 1.45;
    const topX = x + w / 2 + 0.55;
    this.ladder = { footX, topX, z: lz, topY };
    const len = Math.hypot(footX - topX, topY) + 0.5;
    const tilt = Math.atan2(footX - topX, topY);
    const lad = new THREE.Group();
    for (const sz of [-0.24, 0.24]) lad.add(box(0.07, len, 0.07, '#9a6d41', { y: len / 2, z: sz }));
    for (let i = 0; i * 0.32 + 0.25 < len; i++) lad.add(box(0.05, 0.05, 0.5, '#b07a45', { y: 0.25 + i * 0.32 }));
    lad.position.set(footX, 0, lz);
    lad.rotation.z = tilt;
    lad.traverse((o) => (o.castShadow = true));
    this.root.add(lad);
    this.colliders.addBox(footX - 0.25, lz, 0.7, 0.7);
  }

  private buildShed(): void {
    const { x, z, w, d } = LAYOUT.shed;
    const g = new THREE.Group();
    const h = 2.4;
    const c = '#6b5136';
    this.wall(g, x - w / 2, z - d / 2, x + w / 2, z - d / 2, h, c, 0.2);
    this.wall(g, x - w / 2, z + d / 2, x + w / 2, z + d / 2, h, c, 0.2);
    this.wall(g, x - w / 2, z - d / 2, x - w / 2, z + d / 2, h, c, 0.2);
    // open east side with posts
    g.add(box(0.2, h, 0.2, c, { x: x + w / 2, y: h / 2, z: z - d / 2 }));
    g.add(box(0.2, h, 0.2, c, { x: x + w / 2, y: h / 2, z: z + d / 2 }));
    const shedRoof = box(w + 0.8, 0.12, d + 0.8, '#56575a', { x, y: h + 0.25, z, rz: 0.12 });
    g.add(shedRoof);
    this.roofZones.push({ r: { x1: x - w / 2, z1: z - d / 2, x2: x + w / 2 + 0.6, z2: z + d / 2 }, objs: [shedRoof] });
    this.occluders.push(g);
    // concrete floor just above the (dipped) lawn: top at y 0.02 – things put down stand on it, not in it
    const sf = box(w, 0.04, d, '#6f6a5f', { x, y: 0.0, z, shadow: false });
    g.add(sf);
    this.floors.push(sf);
    // workbench
    g.add(box(0.8, 0.9, 3, '#8a6a46', { x: x - w / 2 + 0.6, y: 0.45, z }));
    this.colliders.addBox(x - w / 2 + 0.6, z, 0.8, 3);
    // storage shelf (regál) against the north wall: uprights, three boards, a bit of clutter on the right
    const sz = z - d / 2 + 0.3;
    for (const ux of [-0.5, 1.5]) for (const uz of [-0.18, 0.18]) g.add(box(0.06, 2.1, 0.06, '#6e5030', { x: x + ux, y: 1.05, z: sz + uz }));
    for (let i = 0; i < 4; i++) g.add(box(2.06, 0.05, 0.44, '#8a6a46', { x: x + 0.5, y: 0.25 + i * 0.58, z: sz }));
    g.add(box(0.3, 0.28, 0.3, '#c44', { x: x + 1.15, y: 1.0, z: sz }));
    g.add(box(0.36, 0.22, 0.3, '#4a7', { x: x + 0.7, y: 1.55, z: sz }));
    g.add(cyl(0.1, 0.1, 0.24, '#dd3', 8, { x: x + 1.2, y: 1.55, z: sz }));
    g.add(box(0.5, 0.18, 0.32, '#7d6a5a', { x: x + 0.9, y: 0.37, z: sz }));
    g.add(box(0.28, 0.32, 0.26, '#3d5a7a', { x: x + 0.1, y: 2.15, z: sz }));
    this.colliders.addBox(x + 0.5, sz, 2.1, 0.45);
    this.root.add(g);
    this.exclude(x, z, w, d);
    this.features.push({ kind: 'rect', x, z, w, d, color: '#7d6347', label: 'place.shed' });
  }

  private buildBarn(): void {
    const { x, z, w, d } = LAYOUT.barn;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const h = 3.6;
    const c = '#9e3b2e';
    const W = (x1: number, z1: number, x2: number, z2: number) => {
      this.wall(g, x1, z1, x2, z2, h, c, 0.3, false);
      const ax = Math.abs(x2 - x1) > Math.abs(z2 - z1);
      this.colliders.addBox(x + (x1 + x2) / 2, z + (z1 + z2) / 2, ax ? Math.abs(x2 - x1) : 0.3, ax ? 0.3 : Math.abs(z2 - z1));
    };
    W(-w / 2, -d / 2, w / 2, -d / 2);
    W(-w / 2, d / 2, w / 2, d / 2);
    W(w / 2, -d / 2, w / 2, d / 2);
    W(-w / 2, -d / 2, -w / 2, -1.8);
    W(-w / 2, 1.8, -w / 2, d / 2);
    // white trims
    for (const zz of [-d / 2, d / 2]) g.add(box(w + 0.1, 0.2, 0.34, '#f2f2f2', { y: h - 0.1, z: zz }));
    // open door leaves
    g.add(box(0.1, 3, 1.8, '#8a3328', { x: -w / 2 - 0.9, y: 1.5, z: -2.6, ry: 1.1 }));
    g.add(box(0.1, 3, 1.8, '#8a3328', { x: -w / 2 - 0.9, y: 1.5, z: 2.6, ry: -1.1 }));
    const roof = this.gableRoof(w, d, 2.6, h, '#4b4b50');
    g.add(roof);
    this.roofZones.push({ r: { x1: x - w / 2 - 0.5, z1: z - d / 2, x2: x + w / 2, z2: z + d / 2 }, objs: [roof] });
    this.occluders.push(g);
    const bf = box(w, 0.04, d, '#a48a5c', { y: 0.0, shadow: false }); // plank floor, top at y 0.02
    g.add(bf);
    this.floors.push(bf);
    // hay bales
    const bale = (bx: number, bz: number, by = 0.35) => {
      g.add(box(1.2, 0.7, 0.8, '#d9bb5f', { x: bx, y: by, z: bz }));
      if (by < 1) this.colliders.addBox(x + bx, z + bz, 1.2, 0.8);
    };
    bale(3.5, -3);
    bale(3.5, -2.1);
    bale(3.5, -2.55, 1.05);
    bale(2.2, -3);
    // (the lone bale by the south-east corner is gone – the rifle crate stands there now)
    this.root.add(g);
    this.exclude(x, z, w, d);
    this.features.push({ kind: 'rect', x, z, w, d, color: '#9e3b2e', label: 'place.barn' });
  }

  private buildGreenhouse(): void {
    const { x, z, w, d } = LAYOUT.greenhouse;
    const g = new THREE.Group();
    const h = 2.3;
    const glass = mat('#cfe9f0', { transparent: 0.35 });
    const frame = '#e8e8e8';
    const pane = (px: number, pz: number, pw: number, pd: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, h, pd), glass);
      m.position.set(px, h / 2, pz);
      g.add(m);
      this.colliders.addBox(px, pz, Math.max(pw, 0.2), Math.max(pd, 0.2));
    };
    pane(x, z - d / 2, w, 0.05);
    pane(x, z + d / 2, w, 0.05);
    pane(x - w / 2, z, 0.05, d);
    pane(x + w / 2, z - d / 2 + 0.9, 0.05, 1.8);
    pane(x + w / 2, z + d / 2 - 0.9, 0.05, 1.8);
    for (const px of [-w / 2, -w / 4, 0, w / 4, w / 2])
      for (const pz of [-d / 2, d / 2]) g.add(box(0.08, h, 0.08, frame, { x: x + px, y: h / 2, z: z + pz }));
    const roofA = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d / 2 + 0.3), glass);
    roofA.position.set(x, h + 0.6, z - d / 4);
    roofA.rotation.x = -0.45; // ridge in the middle (north pane rises towards the centre)
    const roofB = roofA.clone();
    roofB.position.z = z + d / 4;
    roofB.rotation.x = 0.45;
    g.add(roofA, roofB);
    this.roofZones.push({ r: { x1: x - w / 2, z1: z - d / 2, x2: x + w / 2 + 0.4, z2: z + d / 2 }, objs: [roofA, roofB] });
    // brick-paved floor (top at y 0.01) so nothing put down here sinks into the dipped lawn
    const gf = box(w - 0.1, 0.02, d - 0.1, '#a5654a', { x, y: 0.0, z, shadow: false });
    g.add(gf);
    this.floors.push(gf);
    // tomato plants
    const r = rng(5);
    for (let i = 0; i < 8; i++) {
      const px = x - w / 2 + 0.8 + (i % 4) * 1.8;
      const pz = z + (i < 4 ? -1.4 : 1.4);
      g.add(box(1.4, 0.3, 0.8, '#5a3d27', { x: px, y: 0.15, z: pz }));
      if (i < 4) continue; // north row: kale (picked during the research, see Research)
      g.add(blob(0.4, '#3f8a3a', r, 0.4, { x: px, y: 0.65, z: pz }));
      const fruit = group(
        ball(0.08, '#d23b2a', 0, { x: px + 0.2, y: 0.7, z: pz + 0.2 }),
        ball(0.07, '#d23b2a', 0, { x: px - 0.22, y: 0.55, z: pz + 0.15 }),
        ball(0.07, '#e0502e', 0, { x: px + 0.05, y: 0.85, z: pz - 0.2 }),
      );
      g.add(fruit);
      this.tomatoes.push({ x: px, z: pz - 0.7, fruit });
    }
    this.root.add(g);
    this.exclude(x, z, w, d);
    this.features.push({ kind: 'rect', x, z, w, d, color: '#bfe3ea', label: 'place.greenhouse' });
  }

  private buildCompost(): void {
    const { x, z } = LAYOUT.compost;
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const cx = x - 2.2 + i * 2.2;
      for (const s of [-1, 1]) g.add(box(0.1, 0.9, 1.8, '#7a5634', { x: cx + s * 1, y: 0.45, z }));
      g.add(box(2, 0.9, 0.1, '#7a5634', { x: cx, y: 0.45, z: z - 0.9 }));
      g.add(box(1.9, 0.5, 1.7, ['#4b3a26', '#5d4a2b', '#6e6a2e'][i], { x: cx, y: 0.25, z }));
    }
    this.colliders.addBox(x, z, 6.6, 1.9);
    this.root.add(g);
    this.exclude(x, z, 6.6, 2);
    this.features.push({ kind: 'rect', x, z, w: 6.6, d: 2, color: '#5d4a2b', label: 'place.compost' });
  }

  private buildBeds(): void {
    const { x, z, w, d } = LAYOUT.beds;
    const g = new THREE.Group();
    const r = rng(9);
    for (let i = 0; i < 4; i++) {
      const bz = z - d / 2 + 1 + i * 2.1;
      g.add(box(w, 0.25, 1.3, '#5a3d27', { x, y: 0.12, z: bz }));
      for (let k = 0; k < 18; k++) {
        const px = x - w / 2 + 0.7 + k * (w - 1.4) / 17;
        if (i % 2 === 0) {
          g.add(cone(0.12, 0.35, '#4f9a3c', 4, { x: px, y: 0.42, z: bz, rz: (r() - 0.5) * 0.3 }));
        } else {
          g.add(blob(0.22, '#3d8a45', r, 0.5, { x: px, y: 0.38, z: bz }));
        }
      }
    }
    this.root.add(g);
    this.exclude(x, z, w, d);
    this.features.push({ kind: 'rect', x, z, w, d, color: '#6b4a2f', label: 'place.beds' });
  }

  private buildWoodpile(): void {
    const { x, z } = LAYOUT.woodpile;
    const g = new THREE.Group();
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 9 - row; i++)
        g.add(
          cyl(0.17, 0.17, 1.2, i % 2 ? '#8c6239' : '#9a6d41', 6, {
            x: x - 1.5 + i * 0.36 + row * 0.18,
            y: 0.17 + row * 0.3,
            z,
            rx: Math.PI / 2,
          }),
        );
    // chopping block
    g.add(cyl(0.35, 0.4, 0.6, '#7a5634', 8, { x: x + 2.4, y: 0.3, z: z + 1.2 }));
    this.colliders.addBox(x, z, 3.6, 1.3);
    this.colliders.addCircle(x + 2.4, z + 1.2, 0.4);
    this.choppingBlock = { x: x + 2.4, z: z + 1.2 };
    this.root.add(g);
    this.exclude(x, z, 4, 2);
    this.features.push({ kind: 'rect', x, z, w: 3.6, d: 1.3, color: '#8c6239', label: 'place.woodpile' });
  }

  private buildHutchSite(): void {
    const { x, z, len, depth, rot } = LAYOUT.hutch;
    // stakes + string outline of the (rotated) hutch footprint, sign in front
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    const hl = len / 2 + 0.15;
    const hd2 = depth / 2 + 0.15;
    for (const [sx, sz] of [
      [-hl, -hd2],
      [hl, -hd2],
      [-hl, hd2],
      [hl, hd2],
    ])
      g.add(box(0.08, 0.6, 0.08, '#c9a46b', { x: sx, y: 0.3, z: sz }));
    const s = mat('#ffffff');
    const line = (x1: number, z1: number, x2: number, z2: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x2 - x1) || 0.015, 0.015, Math.abs(z2 - z1) || 0.015), s);
      m.position.set((x1 + x2) / 2, 0.5, (z1 + z2) / 2);
      g.add(m);
    };
    line(-hl, -hd2, hl, -hd2);
    line(-hl, hd2, hl, hd2);
    line(-hl, -hd2, -hl, hd2);
    line(hl, -hd2, hl, hd2);
    // sign
    g.add(box(0.08, 1.1, 0.08, '#7a5634', { x: hl + 0.6, y: 0.55, z: hd2 + 0.3 }));
    g.add(box(0.9, 0.5, 0.06, '#e8d9b5', { x: hl + 0.6, y: 1.1, z: hd2 + 0.33 }));
    this.root.add(g);
    this.hutchSite = g;
    const alongX = Math.abs(Math.cos(rot)) > 0.5;
    const fw = alongX ? len : depth;
    const fd = alongX ? depth : len;
    this.exclude(x, z, fw + 2, fd + 2, 1.5);
    this.features.push({ kind: 'rect', x, z, w: fw, d: fd, color: '#e8d9b5', label: 'place.hutch' });
  }

  /** Fills the garden edges: an apple orchard with beehives (SE), a hay meadow (SW), berry bushes along the north fence. */
  private buildOrchard(): void {
    const r = rng(77);
    const { x, z, w, d } = LAYOUT.orchard;
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 3; k++) {
        const tx = x - w / 2 + 2 + i * ((w - 4) / 3) + (r() - 0.5) * 0.8;
        const tz = z - d / 2 + 2 + k * ((d - 4) / 2) + (r() - 0.5) * 0.8;
        this.tree(tx, tz, r, 'apple');
        this.features.push({ kind: 'circle', x: tx, z: tz, r: 1.4, color: '#4f8f3a' });
      }
    // beehives at the orchard edge
    for (let i = 0; i < 3; i++) {
      const bx = x - w / 2 + 1 + i * 1.4;
      const bz = z + d / 2 + 0.8;
      this.root.add(
        group(
          box(0.9, 0.35, 0.9, '#6e4628', { y: 0.17 }),
          box(0.8, 0.55, 0.8, ['#e3c766', '#7fb2d6', '#e3c766'][i], { y: 0.62 }),
          box(0.8, 0.28, 0.8, '#d8b24a', { y: 1.03 }),
          box(0.95, 0.06, 0.95, '#8c8c86', { y: 1.2 }),
          box(0.3, 0.04, 0.05, '#222', { y: 0.42, z: 0.41 }),
        ).translateX(bx).translateZ(bz),
      );
      this.colliders.addBox(bx, bz, 0.9, 0.9);
      this.hives.push({ x: bx, z: bz });
    }
    this.exclude(x, z, w, d + 2, 1);
    // hay meadow with round bales (SW corner)
    for (const [hx, hz] of [
      [-34, 36],
      [-30, 39],
      [-37, 31],
      [-26, 36],
    ]) {
      const bale = cyl(0.8, 0.8, 1.2, '#d9bb5f', 12, { x: hx, y: 0.8, z: hz, rz: Math.PI / 2, ry: r() * 3 });
      this.root.add(bale);
      this.colliders.addCircle(hx, hz, 0.85);
      this.exclude(hx, hz, 1.6, 1.6, 1);
      this.hayBales.push({ x: hx, z: hz });
    }
    // garden bench by the pond
    const pb = { x: LAYOUT.pond.x + LAYOUT.pond.r + 1.6, z: LAYOUT.pond.z - 2 };
    this.bench = { x: pb.x, z: pb.z, yaw: -Math.PI / 2 };
    this.root.add(
      group(
        box(1.6, 0.06, 0.45, '#8a6038', { y: 0.45 }),
        box(1.6, 0.4, 0.06, '#8a6038', { y: 0.75, z: -0.2 }),
        ...[-0.7, 0.7].map((bx) => box(0.08, 0.45, 0.4, '#4a4f55', { x: bx, y: 0.22 })),
      ).translateX(pb.x).translateZ(pb.z).rotateY(-Math.PI / 2),
    );
    this.colliders.addBox(pb.x, pb.z, 0.5, 1.6);
    this.exclude(pb.x, pb.z, 1, 2, 1);
    // currant / raspberry bushes along the north fence
    for (let i = 0; i < 16; i++) {
      const bx = -GARDEN_HALF + 4 + i * 5.4 + (r() - 0.5) * 1.5;
      if (Math.abs(bx - LAYOUT.house.x) < 9) continue;
      const bz = -GARDEN_HALF + 2 + r() * 1.2;
      this.root.add(blob(0.7 + r() * 0.3, r() < 0.5 ? '#3f7d36' : '#4a8c3a', r, 0.5, { x: bx, y: 0.5, z: bz }));
      const berries = new THREE.Group();
      for (let k = 0; k < 7; k++)
        berries.add(ball(0.07, i % 2 ? '#c8302a' : '#7a2a6a', 0, { x: bx + (r() - 0.5) * 1.1, y: 0.4 + r() * 0.5, z: bz + 0.4 + r() * 0.3, shadow: false }));
      this.root.add(berries);
      this.berryBushes.push({ x: bx, z: bz + 0.9, berries });
      this.colliders.addCircle(bx, bz, 0.6);
      this.exclude(bx, bz, 1.4, 1.4, 0.5);
    }
  }

  private buildPond(): void {
    const { x, z, r } = LAYOUT.pond;
    const geo = new THREE.CircleGeometry(r, 18, 0, Math.PI * 2);
    // Widen plane resolution for waves
    const waterGeo = new THREE.CircleGeometry(r, 24, 0, Math.PI * 2);
    void geo;
    this.water = new THREE.Mesh(
      waterGeo,
      new THREE.MeshStandardMaterial({ color: '#3d86b8', flatShading: true, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(x, 0.06, z);
    this.root.add(this.water);
    const rr = rng(13);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const sr = 0.35 + rr() * 0.3;
      const blob1 = blob(sr, '#8c8c84', rr, 0.5, { x: x + Math.cos(a) * (r + 0.2), y: 0.1, z: z + Math.sin(a) * (r + 0.2) });
      if (Math.abs(Math.atan2(Math.sin(a - 0.31), Math.cos(a - 0.31))) < 0.3) continue; // the pier starts here
      this.root.add(blob1);
      this.colliders.addCircle(x + Math.cos(a) * (r + 0.2), z + Math.sin(a) * (r + 0.2), sr * 0.8);
    }
    for (let i = 0; i < 6; i++) {
      const a = rr() * Math.PI * 2;
      const d = rr() * (r - 1);
      this.root.add(cyl(0.45, 0.45, 0.03, '#3f8a3a', 7, { x: x + Math.cos(a) * d, y: 0.09, z: z + Math.sin(a) * d, shadow: false }));
    }
    for (let i = 0; i < 9; i++) {
      const a = rr() * Math.PI * 2;
      this.root.add(cyl(0.03, 0.03, 1.2, '#5b7a35', 4, { x: x + Math.cos(a) * (r + 0.6), y: 0.6, z: z + Math.sin(a) * (r + 0.6) }));
      this.root.add(cyl(0.07, 0.07, 0.3, '#5a3d27', 5, { x: x + Math.cos(a) * (r + 0.6), y: 1.15, z: z + Math.sin(a) * (r + 0.6) }));
    }
    // wooden pier from the east shore into the water (deck top at y 0.24)
    const pz = z + 1.6;
    const px1 = x + r + 0.4; // shore end
    const px2 = x + r - 3.3; // water end
    this.pier = { x1: px1, x2: px2, z: pz, hw: 0.65, y: 0.24 };
    const pier = new THREE.Group();
    for (let i = 0; i * 0.32 < px1 - px2; i++) pier.add(box(0.3, 0.06, 1.3, i % 2 ? '#9a7048' : '#8a6038', { x: px1 - 0.16 - i * 0.32, y: 0.21, z: pz }));
    for (const bx of [px1 - 0.2, (px1 + px2) / 2, px2 + 0.15]) for (const sz of [-0.6, 0.6]) pier.add(cyl(0.06, 0.06, 0.6, '#5a3d27', 6, { x: bx, y: 0.05, z: pz + sz }));
    for (const sz of [-0.62, 0.62]) pier.add(box(px1 - px2, 0.08, 0.08, '#6e4628', { x: (px1 + px2) / 2, y: 0.15, z: pz + sz }));
    this.root.add(pier);
    this.pierFeature = { kind: 'rect', x: (px1 + px2) / 2, z: pz, w: px1 - px2, d: 1.3, color: '#8a6038' };
    // the water blocks walking – except the corridor of the pier (strips of boxes, the pier cut out)
    const R = r - 0.3;
    const cz1 = pz - 0.62;
    const cz2 = pz + 0.62;
    const step = 0.4;
    for (let z0 = z - R; z0 < z + R; z0 += step) {
      const z1 = Math.min(z + R, z0 + step);
      const near = Math.min(Math.abs(z0 - z), Math.abs(z1 - z), z0 < z && z1 > z ? 0 : Infinity);
      const hwid = Math.sqrt(Math.max(0, R * R - near * near));
      if (hwid < 0.05) continue;
      const add = (a: number, b: number, xa: number, xb: number) => b - a > 0.01 && xb - xa > 0.01 && this.colliders.addBox((xa + xb) / 2, (a + b) / 2, xb - xa, b - a);
      if (z1 <= cz1 || z0 >= cz2) add(z0, z1, x - hwid, x + hwid);
      else {
        add(z0, Math.max(z0, cz1), x - hwid, x + hwid);
        add(Math.min(z1, cz2), z1, x - hwid, x + hwid);
        add(Math.max(z0, cz1), Math.min(z1, cz2), x - hwid, px2 - 0.05);
      }
    }
    this.exclude(x, z, r * 2, r * 2, 1.5);
    this.features.push({ kind: 'circle', x, z, r, color: '#3d86b8', label: 'place.pond' });
    this.features.push(this.pierFeature);
  }

  // ---------------------------------------------------------------- vegetation
  private tree(x: number, z: number, r: () => number, kind: 'apple' | 'pine' | 'birch', collide = true): void {
    const g = new THREE.Group();
    if (kind === 'pine') {
      const s = 0.8 + r() * 0.7;
      g.add(cyl(0.15 * s, 0.22 * s, 1.2 * s, '#5b3d24', 5, { y: 0.6 * s }));
      for (let i = 0; i < 3; i++) g.add(cone((1.5 - i * 0.35) * s, 1.8 * s, i % 2 ? '#2f5e3a' : '#2a5434', 7, { y: (1.6 + i * 1.0) * s }));
    } else if (kind === 'birch') {
      const s = 0.8 + r() * 0.5;
      g.add(cyl(0.12 * s, 0.16 * s, 3 * s, '#e9e6de', 5, { y: 1.5 * s }));
      g.add(blob(1.1 * s, '#7fb24a', r, 0.4, { y: 3.4 * s }));
      g.add(blob(0.8 * s, '#8cc052', r, 0.4, { y: 3.0 * s, x: 0.6 * s }));
    } else {
      const s = 0.9 + r() * 0.4;
      g.add(cyl(0.16 * s, 0.24 * s, 1.8 * s, '#6a4528', 5, { y: 0.9 * s }));
      g.add(blob(1.5 * s, '#4f8f3a', r, 0.45, { y: 2.6 * s }));
      g.add(blob(1.0 * s, '#5b9e43', r, 0.45, { y: 2.3 * s, x: 0.9 * s, z: 0.3 }));
      const apples: THREE.Object3D[] = [];
      for (let i = 0; i < 6; i++) {
        const a = r() * Math.PI * 2;
        // three apples hang low on the outer branches (reach up), the rest high in the crown (jump)
        const rv = r();
        const low = i < 3;
        const ap = ball(0.1, '#c8302a', 0, { x: Math.cos(a) * (low ? 1.45 : 1.2) * s, y: low ? 2.0 + rv * 0.3 : (2.75 + rv * 0.6) * s, z: Math.sin(a) * (low ? 1.45 : 1.2) * s });
        g.add(ap);
        apples.push(ap);
      }
      if (collide) this.appleTrees.push({ x, z, apples });
    }
    g.position.set(x, 0, z);
    g.rotation.y = r() * Math.PI * 2;
    this.root.add(g);
    if (collide) {
      this.colliders.addCircle(x, z, 0.35);
      const mats: THREE.MeshStandardMaterial[] = [];
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = (m.material as THREE.MeshStandardMaterial).clone();
          mats.push(m.material as THREE.MeshStandardMaterial);
        }
      });
      this.fadeables.push({ x, z, mats, o: 1 });
    }
  }

  private buildVegetation(): void {
    const r = rng(42);
    for (const p of PICKUPS) this.exclude(p.x, p.z, 0.5, 0.5, 1.5);
    // garden trees
    let placed = 0;
    let tries = 0;
    while (placed < 34 && tries < 3000) {
      tries++;
      const x = (r() * 2 - 1) * (GARDEN_HALF - 3);
      const z = (r() * 2 - 1) * (GARDEN_HALF - 3);
      if (!this.isFree(x, z) || Math.abs(x) < 3) continue;
      this.tree(x, z, r, r() < 0.6 ? 'apple' : 'birch');
      this.exclude(x, z, 0.5, 0.5, 2.5);
      this.features.push({ kind: 'circle', x, z, r: 1.4, color: '#4f8f3a' });
      placed++;
    }
    // bushes and flowers
    for (let i = 0; i < 110; i++) {
      const x = (r() * 2 - 1) * (GARDEN_HALF - 1.5);
      const z = (r() * 2 - 1) * (GARDEN_HALF - 1.5);
      if (!this.isFree(x, z) || Math.abs(x) < 2) continue;
      if (r() < 0.45) {
        const bs = 0.5 + r() * 0.4;
        this.root.add(blob(bs, r() < 0.5 ? '#3f7d36' : '#4a8c3a', r, 0.5, { x, y: 0.35, z }));
        this.exclude(x, z, bs * 2, bs * 2, 0.4);
        if (r() < 0.4) {
          // raspberry bush
          const berries = new THREE.Group();
          for (let k = 0; k < 6; k++) {
            const a = r() * Math.PI * 2;
            berries.add(ball(0.06, '#c8302a', 0, { x: x + Math.cos(a) * bs * 0.85, y: 0.3 + r() * bs * 0.5, z: z + Math.sin(a) * bs * 0.85, shadow: false }));
          }
          this.root.add(berries);
          this.berryBushes.push({ x, z, berries });
        }
      } else {
        const kind = Math.floor(r() * FLOWER_KINDS.length);
        const fc = FLOWER_KINDS[kind].color;
        const cluster = new THREE.Group();
        cluster.position.set(x, 0, z);
        for (let k = 0; k < 5; k++) {
          const fx = (r() - 0.5) * 1.2;
          const fz = (r() - 0.5) * 1.2;
          cluster.add(cyl(0.015, 0.015, 0.35, '#4f8a3a', 3, { x: fx, y: 0.17, z: fz, shadow: false }));
          cluster.add(ball(0.08, fc, 0, { x: fx, y: 0.37, z: fz, shadow: false }));
        }
        this.root.add(cluster);
        this.flowers.push({ x, z, obj: cluster, kind });
        this.exclude(x, z, 1.2, 1.2, 0.3);
      }
    }
    // rocks
    for (let i = 0; i < 18; i++) {
      const x = (r() * 2 - 1) * (GARDEN_HALF - 2);
      const z = (r() * 2 - 1) * (GARDEN_HALF - 2);
      if (!this.isFree(x, z) || Math.abs(x) < 2) continue;
      const s = 0.3 + r() * 0.5;
      this.root.add(blob(s, '#8d8b84', r, 0.6, { x, y: s * 0.4, z }));
      this.colliders.addCircle(x, z, s * 0.85); // every rock is solid
      this.exclude(x, z, s * 2, s * 2, 0.6);
    }
    // forest outside the fence
    for (let i = 0; i < 230; i++) {
      const a = r() * Math.PI * 2;
      const d = GARDEN_HALF + 6 + r() * 55;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (Math.abs(x) < 6 && z > 0) continue; // keep the view past the gate
      const tg = new THREE.Group();
      this.tree(0, 0, r, r() < 0.75 ? 'pine' : 'birch', false);
      const last = this.root.children[this.root.children.length - 1];
      last.position.set(x, Math.min(Math.max(Math.max(Math.abs(x), Math.abs(z)) - (GARDEN_HALF + 4), 0) * 0.1, 5), z);
      void tg;
    }
  }
}
