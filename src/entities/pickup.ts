import * as THREE from 'three';
import type { PickupDef } from '../data/pickups';
import { itemModel } from '../world/itemModels';

const ringGeo = new THREE.RingGeometry(0.55, 0.7, 20);
const ringMat = new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });

export class Pickup {
  readonly root = new THREE.Group();
  private model: THREE.Object3D;
  private ring: THREE.Mesh;
  private sparkle: THREE.Mesh;
  count: number;
  private t = Math.random() * 10;

  constructor(readonly def: PickupDef) {
    this.count = def.count;
    this.model = itemModel(def.item);
    this.model.traverse((o) => (o.castShadow = true));
    this.root.add(this.model);
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.root.add(this.ring);
    this.sparkle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09),
      new THREE.MeshBasicMaterial({ color: '#fff4b8' }),
    );
    this.root.add(this.sparkle);
    this.root.position.set(def.x, def.y ?? 0, def.z);
    this.model.rotation.y = def.rot ?? (def.x * 13.7 + def.z) % (Math.PI * 2);
  }

  get x(): number {
    return this.def.x;
  }
  get z(): number {
    return this.def.z;
  }

  update(dt: number): void {
    this.t += dt;
    const p = 0.5 + 0.5 * Math.sin(this.t * 3);
    this.ring.scale.setScalar(0.9 + p * 0.2);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + p * 0.35;
    this.sparkle.position.set(Math.cos(this.t * 2) * 0.4, 0.8 + Math.sin(this.t * 3) * 0.15, Math.sin(this.t * 2) * 0.4);
    this.sparkle.rotation.y += dt * 4;
  }
}
