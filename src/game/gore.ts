// Comic gore: blood particles, puddles, weapon-specific wound decals, mesh dents and severed parts.
import * as THREE from 'three';
import type { WoundType } from './weapons';

const MAX_PARTICLES = 900;
const MAX_PUDDLES = 160;
/** blood on the ground dries away within 4 in-game hours (1 game hour = 60 s of play); shrinks over the last part */
export const PUDDLE_LIFE = 4 * 60;
const PUDDLE_FADE = 30;

const bloodMat = new THREE.MeshStandardMaterial({ color: '#b3121a', roughness: 0.35, metalness: 0.05, flatShading: true });
const darkMat = new THREE.MeshBasicMaterial({ color: '#1a0204', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
const woundMat = new THREE.MeshStandardMaterial({ color: '#a50f18', roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
const fleshMat = new THREE.MeshStandardMaterial({ color: '#d9545c', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const bruiseMat = new THREE.MeshBasicMaterial({ color: '#5b2a6e', transparent: true, opacity: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
const puddleMat = new THREE.MeshStandardMaterial({ color: '#8e0d14', roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -1, depthWrite: false });

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  s: number;
  life: number;
}

interface Flyer {
  obj: THREE.Object3D;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  grounded: boolean;
  t: number;
}

export class Gore {
  private inst: THREE.InstancedMesh;
  private parts: Particle[] = [];
  private puddles: THREE.Mesh[] = [];
  private puddleIdx = 0;
  /** age (s) of each puddle and its full size */
  private puddleAge: number[] = [];
  private puddleSize: [number, number][] = [];
  private flyers: Flyer[] = [];
  private tmp = new THREE.Object3D();
  private dirty = false;

  constructor(private scene: THREE.Scene) {
    this.inst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), bloodMat, MAX_PARTICLES);
    this.inst.count = 0;
    this.inst.frustumCulled = false;
    this.inst.castShadow = false;
    scene.add(this.inst);
    const pg = new THREE.CircleGeometry(1, 9);
    pg.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_PUDDLES; i++) {
      const m = new THREE.Mesh(pg, puddleMat);
      m.visible = false;
      m.receiveShadow = true;
      scene.add(m);
      this.puddles.push(m);
      this.puddleAge.push(0);
      this.puddleSize.push([1, 1]);
    }
  }

  /** Blood spray from a point in a direction (world). amount ≈ number of droplets. */
  spray(at: THREE.Vector3, dir: THREE.Vector3, amount: number, force = 4, size = 1): void {
    for (let i = 0; i < amount && this.parts.length < MAX_PARTICLES; i++) {
      const v = dir
        .clone()
        .normalize()
        .multiplyScalar(force * (0.4 + Math.random() * 0.9))
        .add(new THREE.Vector3((Math.random() - 0.5) * force, Math.random() * force * 0.8, (Math.random() - 0.5) * force));
      this.parts.push({ p: at.clone(), v, s: (0.025 + Math.random() * 0.045) * size, life: 3 });
    }
  }

  puddle(x: number, z: number, r: number): void {
    const i = this.puddleIdx;
    const m = this.puddles[i];
    this.puddleIdx = (this.puddleIdx + 1) % MAX_PUDDLES;
    m.position.set(x, 0.025 + Math.random() * 0.01, z);
    this.puddleSize[i] = [r * (0.7 + Math.random() * 0.6), r * (0.7 + Math.random() * 0.6)];
    this.puddleAge[i] = 0;
    m.scale.set(this.puddleSize[i][0], 1, this.puddleSize[i][1]);
    m.rotation.y = Math.random() * Math.PI;
    m.visible = true;
  }

  /**
   * Attach a weapon-specific wound decal to `mesh` at world `point` with world `normal`.
   * `along` is the swing/shot direction used to orient cuts. `s` scales the wound to the target size.
   */
  wound(mesh: THREE.Object3D, point: THREE.Vector3, normal: THREE.Vector3, type: WoundType, along: THREE.Vector3, s: number): void {
    const n = normal.clone().normalize();
    let x = along.clone().sub(n.clone().multiplyScalar(along.dot(n)));
    if (x.lengthSq() < 1e-4) x = new THREE.Vector3(0, 1, 0).cross(n);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    const y = n.clone().cross(x).normalize();
    const g = new THREE.Group();
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    g.position.copy(point).add(n.clone().multiplyScalar(0.005));
    const disc = (r: number, m: THREE.Material, ox = 0, oy = 0, z = 0) => {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r * s, 8), m);
      d.position.set(ox * s, oy * s, z);
      g.add(d);
    };
    const strip = (w: number, h: number, m: THREE.Material, ox = 0, oy = 0, rot = 0, z = 0) => {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(w * s, h * s), m);
      d.position.set(ox * s, oy * s, z);
      d.rotation.z = rot;
      g.add(d);
    };
    switch (type) {
      case 'holeBig':
        disc(0.17, woundMat);
        disc(0.12, fleshMat, 0, 0, 0.001);
        disc(0.085, darkMat, 0, 0, 0.002);
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = 0.2 + Math.random() * 0.15;
          disc(0.03, woundMat, Math.cos(a) * d, Math.sin(a) * d);
          disc(0.018, darkMat, Math.cos(a) * d, Math.sin(a) * d, 0.001);
        }
        break;
      case 'holeSmall':
        disc(0.05, woundMat);
        disc(0.028, darkMat, 0, 0, 0.001);
        break;
      case 'holeMid':
        disc(0.075, woundMat);
        disc(0.05, fleshMat, 0, 0, 0.001);
        disc(0.035, darkMat, 0, 0, 0.002);
        break;
      case 'holes3':
        for (const o of [-0.09, 0, 0.09]) {
          disc(0.035, woundMat, o, 0);
          disc(0.02, darkMat, o, 0, 0.001);
        }
        break;
      case 'cut':
        strip(0.34, 0.04, woundMat);
        strip(0.3, 0.012, darkMat, 0, 0, 0, 0.001);
        break;
      case 'snip':
        strip(0.2, 0.05, woundMat, 0, 0, 0.4);
        strip(0.2, 0.05, woundMat, 0, 0, -0.4);
        strip(0.16, 0.014, darkMat, 0, 0, 0.4, 0.001);
        break;
      case 'longCut':
        strip(0.7, 0.05, woundMat);
        strip(0.62, 0.016, darkMat, 0, 0, 0, 0.001);
        break;
      case 'gash':
        strip(0.42, 0.11, woundMat);
        strip(0.36, 0.06, fleshMat, 0, 0, 0, 0.001);
        strip(0.3, 0.025, darkMat, 0, 0, 0, 0.002);
        break;
      case 'scratch4':
        for (let i = 0; i < 4; i++) strip(0.32, 0.016, woundMat, 0, -0.075 + i * 0.05, 0.08);
        break;
      case 'bruise':
        disc(0.13, bruiseMat);
        break;
      case 'dent':
      case 'dentSmall':
        disc(type === 'dent' ? 0.16 : 0.08, bruiseMat);
        break;
      case 'saw':
        for (let i = 0; i < 6; i++) strip(0.09, 0.05, woundMat, -0.22 + i * 0.09, (i % 2) * 0.03, i % 2 ? 0.5 : -0.5);
        strip(0.5, 0.02, darkMat, 0, 0.015, 0, 0.001);
        break;
    }
    this.scene.add(g);
    mesh.attach(g);
  }

  /** Push vertices of the given meshes inward around a world point (shovel/hammer dents). */
  dent(meshes: THREE.Mesh[], point: THREE.Vector3, dir: THREE.Vector3, radius: number, depth: number): void {
    const v = new THREE.Vector3();
    const push = dir.clone().normalize().multiplyScalar(depth);
    for (const m of meshes) {
      m.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(m);
      if (box.distanceToPoint(point) > radius) continue;
      if (!m.userData.ownGeo) {
        m.geometry = m.geometry.clone();
        m.userData.ownGeo = true;
      }
      const pos = m.geometry.attributes.position as THREE.BufferAttribute;
      const inv = m.matrixWorld.clone().invert();
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const d = v.distanceTo(point);
        if (d < radius) {
          const k = Math.pow(1 - d / radius, 2);
          v.add(push.clone().multiplyScalar(k)).applyMatrix4(inv);
          pos.setXYZ(i, v.x, v.y, v.z);
          changed = true;
        }
      }
      if (changed) {
        pos.needsUpdate = true;
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
      }
    }
  }

  /** Detach `part` (e.g. an ear) into a tumbling world object with a blood fountain. */
  sever(part: THREE.Object3D, impulse: THREE.Vector3): void {
    if (!part.parent || part.userData.severed) return;
    part.updateWorldMatrix(true, true);
    const wp = new THREE.Vector3();
    part.getWorldPosition(wp);
    const copy = part.clone(true);
    part.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    this.scene.add(copy);
    part.visible = false;
    part.userData.severed = true;
    this.flyers.push({
      obj: copy,
      v: impulse.clone().add(new THREE.Vector3(0, 4.5, 0)),
      spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      grounded: false,
      t: 0,
    });
    this.spray(wp, new THREE.Vector3(0, 1, 0), 60, 5, 1.3);
  }

  /** every puddle gone (a new day) */
  clearPuddles(): void {
    for (const m of this.puddles) m.visible = false;
  }

  /** puddles still on the ground (tests) */
  get puddleCount(): number {
    return this.puddles.filter((m) => m.visible).length;
  }

  update(dt: number): void {
    // blood dries: shrinks over the last half minute, gone after PUDDLE_LIFE
    for (let i = 0; i < MAX_PUDDLES; i++) {
      const m = this.puddles[i];
      if (!m.visible) continue;
      const a = (this.puddleAge[i] += dt);
      if (a >= PUDDLE_LIFE) m.visible = false;
      else if (a > PUDDLE_LIFE - PUDDLE_FADE) {
        const k = Math.max(0.05, (PUDDLE_LIFE - a) / PUDDLE_FADE);
        m.scale.set(this.puddleSize[i][0] * k, 1, this.puddleSize[i][1] * k);
      }
    }
    const g = 14;
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.v.y -= g * dt;
      p.p.addScaledVector(p.v, dt);
      p.life -= dt;
      if (p.p.y <= 0.03) {
        if (Math.random() < 0.18) this.puddle(p.p.x, p.p.z, 0.08 + Math.random() * 0.22);
        this.parts.splice(i, 1);
        continue;
      }
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
    }
    for (const p of this.parts) {
      this.tmp.position.copy(p.p);
      this.tmp.scale.setScalar(p.s);
      this.tmp.updateMatrix();
      this.inst.setMatrixAt(n++, this.tmp.matrix);
    }
    if (n || this.dirty) {
      this.inst.count = n;
      this.inst.instanceMatrix.needsUpdate = true;
      this.dirty = n > 0;
    }
    for (const f of this.flyers) {
      if (f.grounded) continue;
      f.t += dt;
      f.v.y -= g * dt;
      f.obj.position.addScaledVector(f.v, dt);
      f.obj.rotation.x += f.spin.x * dt;
      f.obj.rotation.y += f.spin.y * dt;
      f.obj.rotation.z += f.spin.z * dt;
      if (Math.random() < 0.5) this.spray(f.obj.position, new THREE.Vector3(0, -1, 0), 1, 1, 0.8);
      if (f.obj.position.y < 0.08) {
        f.obj.position.y = 0.08;
        f.grounded = true;
        this.puddle(f.obj.position.x, f.obj.position.z, 0.35);
      }
    }
  }
}
