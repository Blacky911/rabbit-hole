// Max – a low-poly rottweiler (black coat with rust-tan markings). Faces +Z, origin on the ground.
import * as THREE from 'three';

const BLACK = '#1b1a1c';
const TAN = '#a0572a';
const PINK = '#c76a7a';

function m(c: string, flat = true): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, flatShading: flat });
}

/** special poses: tilt = head tilted with half-closed bliss (ear scratch), kick = hind leg thumping (rump scratch),
 *  lie = sphinx on the ground (gnawing a bone), belly = rolled onto the back, paws up */
export type DogAct = 'none' | 'tilt' | 'kick' | 'lie' | 'belly';

export interface DogRig {
  root: THREE.Group;
  /** a point between the jaws: carried toys / bones are parented here */
  mouth: THREE.Object3D;
  /** speed 0..1, sit 0..1, bark trigger handled by bark() */
  update(dt: number, s: { speed: number; sit?: boolean; act?: DogAct }): void;
  bark(): void;
  lunge(): void;
  wag(): void;
  /** happy jump + spin (petting) */
  happy(): void;
}

export function createDog(): DogRig {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const mB = m(BLACK);
  const mT = m(TAN);
  const mesh = (g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(g, mat);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  };
  const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);

  /** vertex-painted coat: faces whose centre passes `tan` get the rust markings (no stuck-on blobs) */
  const mCoat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.75, flatShading: true });
  const cB = new THREE.Color(BLACK);
  const cT = new THREE.Color(TAN);
  const coat = (geo: THREE.BufferGeometry, tan: (x: number, y: number, z: number) => boolean) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const cols: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const c = tan(cx, cy, cz) ? cT : cB;
      for (let k = 0; k < 3; k++) cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, mCoat);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  };
  /** ellipsoid geometry already scaled/placed in the parent's space (so paint tests use parent coords) */
  const ell = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, d = 2) =>
    new THREE.IcosahedronGeometry(r, d).scale(sx, sy, sz).translate(x, y, z);

  // body: barrel chest, strong back
  const body = new THREE.Group();
  body.position.set(0, 0.5, 0);
  body.add(coat(ell(0.24, 0.85, 0.8, 1.55, 0, 0, 0), () => false));
  // chest with the tan "bib" painted on (two rust triangles either side of the breastbone)
  body.add(coat(ell(0.2, 1.0, 0.95, 0.9, 0, 0.02, 0.2), (x, y, z) => z > 0.3 && y > -0.13 && y < 0.07 && Math.abs(x) > 0.015 && Math.abs(x) < 0.12 - (y + 0.13) * 0.25));
  body.add(coat(ell(0.16, 0.95, 0.9, 0.9, 0, 0, -0.24), () => false)); // rump
  // neck: a thick tapered trunk joining chest and head; the collar sits around it
  const neck = new THREE.Group();
  neck.position.set(0, 0.12, 0.33);
  neck.rotation.x = 0.66;
  neck.add(coat(new THREE.CylinderGeometry(0.1, 0.135, 0.26, 9, 2), () => false));
  const collar = mesh(new THREE.TorusGeometry(0.118, 0.02, 6, 16), m('#b3261e'), 0, 0.02, 0);
  collar.rotation.x = Math.PI / 2; // ring around the neck axis
  neck.add(collar);
  neck.add(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 10), m('#e8c547'), 0, -0.01, 0.135).rotateX(Math.PI / 2)); // tag
  body.add(neck);
  inner.add(body);

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.42);
  // skull with painted tan cheeks and eyebrow dots (classic rottweiler markings)
  head.add(
    coat(ell(0.13, 1.05, 0.9, 1.0, 0, 0, 0), (x, y, z) => {
      const ax = Math.abs(x);
      const brow = z > 0.07 && y > 0.03 && y < 0.075 && ax > 0.03 && ax < 0.075;
      const cheek = z > 0.02 && y < -0.02 && ax > 0.045;
      return brow || cheek;
    }),
  );
  const muzzle = mesh(new THREE.BoxGeometry(0.13, 0.09, 0.14), mT, 0, -0.04, 0.12);
  head.add(muzzle);
  head.add(mesh(new THREE.BoxGeometry(0.13, 0.025, 0.12), mB, 0, 0.012, 0.115)); // black bridge of the nose
  head.add(mesh(new THREE.BoxGeometry(0.08, 0.045, 0.04), m('#0c0c0c'), 0, -0.005, 0.19)); // nose
  for (const sd of [-1, 1]) head.add(mesh(ico(0.016, 0), m('#2a1608'), sd * 0.05, 0.03, 0.118)); // eye
  // lower jaw (opens when barking)
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.08, 0.06);
  jaw.add(mesh(new THREE.BoxGeometry(0.11, 0.03, 0.12), mT, 0, 0, 0.05));
  const tongue = mesh(new THREE.BoxGeometry(0.06, 0.012, 0.08), m(PINK), 0, 0.018, 0.05);
  jaw.add(tongue);
  const mouth = new THREE.Group();
  mouth.position.set(0, 0.03, 0.1);
  jaw.add(mouth);
  head.add(jaw);
  // floppy triangular ears
  const ears: THREE.Object3D[] = [];
  for (const sd of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(sd * 0.1, 0.08, 0.0);
    const g = new THREE.ConeGeometry(0.06, 0.1, 3);
    const e = mesh(g, mB, 0, -0.04, 0.02, 1, 1, 0.35);
    e.rotation.z = Math.PI;
    ear.add(e);
    ear.rotation.z = sd * 0.5;
    head.add(ear);
    ears.push(ear);
  }
  inner.add(head);

  // legs with tan lower parts
  const legs: THREE.Group[] = [];
  for (const [x, z] of [
    [-0.12, 0.28],
    [0.12, 0.28],
    [-0.12, -0.27],
    [0.12, -0.27],
  ]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.42, z);
    leg.add(mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.24, 7), mB, 0, -0.12, 0));
    leg.add(mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.16, 7), mT, 0, -0.3, 0));
    leg.add(mesh(new THREE.BoxGeometry(0.08, 0.04, 0.1), mT, 0, -0.4, 0.02));
    inner.add(leg);
    legs.push(leg);
  }
  // docked tail stub
  // tail stub is part of the body so it follows when Max sits
  const tail = mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.09, 6), mB, 0, 0.07, -0.4);
  tail.rotation.x = -0.8;
  body.add(tail);
  inner.scale.setScalar(1.1);

  let t = 0;
  let barkT = -1;
  let lungeT = -1;
  let wagT = 0;
  let sitAmt = 0;
  let happyT = -1;
  const amt: Record<Exclude<DogAct, 'none'>, number> = { tilt: 0, kick: 0, lie: 0, belly: 0 };
  return {
    root,
    mouth,
    update(dt, s) {
      t += dt;
      for (const k of Object.keys(amt) as (keyof typeof amt)[]) amt[k] += ((s.act === k ? 1 : 0) - amt[k]) * Math.min(1, dt * 5);
      const sp = s.speed;
      sitAmt += ((s.sit ? 1 : 0) - sitAmt) * Math.min(1, dt * 5);
      const ph = t * (8 + sp * 8);
      legs.forEach((l, i) => {
        const front = i < 2;
        const off = i === 0 || i === 3 ? 0 : Math.PI;
        l.rotation.x = Math.sin(ph + off) * 0.6 * sp;
        // every pose below is layered on top of this base, so reset the full transform each frame
        l.position.y = 0.42;
        l.position.z = front ? 0.28 : -0.27;
        if (!front) {
          // sitting: hips drop with the rump, hind legs fold forward along the ground
          l.position.y = 0.42 - sitAmt * 0.16;
          l.position.z = -0.27 + sitAmt * 0.15;
          l.rotation.x -= sitAmt * 1.05;
        }
      });
      inner.position.y = Math.abs(Math.sin(ph)) * 0.03 * sp;
      // sit = body pitched up around the shoulders (front legs stay straight, rump on the ground)
      body.rotation.x = -sitAmt * 0.55;
      body.position.y = 0.5 - sitAmt * 0.146;
      body.position.z = sitAmt * 0.041;
      neck.rotation.x = 0.66 + sitAmt * 0.67; // the neck keeps pointing at the head while the body pitches up
      head.position.y = 0.72 + sitAmt * 0.05;
      head.position.z = 0.42 - sitAmt * 0.02;
      // breathing / panting
      jaw.rotation.x = 0.12 + Math.sin(t * 9) * 0.05;
      tongue.visible = sp > 0.2 || wagT > 0;
      head.rotation.y = Math.sin(t * 0.7) * 0.25 * (1 - sp);
      // tail wag
      wagT = Math.max(0, wagT - dt);
      tail.rotation.z = Math.sin(t * (wagT > 0 ? 30 : 6)) * (wagT > 0 ? 0.6 : 0.15);
      ears.forEach((e, i) => {
        e.rotation.x = Math.sin(t * 3 + i) * 0.05 + sp * 0.3;
        e.rotation.z = (i === 0 ? -1 : 1) * 0.5;
      });
      if (barkT >= 0) {
        barkT += dt;
        const k = Math.sin(Math.min(1, barkT / 0.25) * Math.PI);
        jaw.rotation.x = 0.12 + k * 0.6;
        head.rotation.x = -k * 0.25;
        if (barkT > 0.25) barkT = -1;
      } else head.rotation.x = 0;
      if (happyT >= 0) {
        happyT += dt;
        const k = Math.min(1, happyT / 0.9);
        inner.position.y = Math.sin(k * Math.PI) * 0.35;
        inner.rotation.y = k * Math.PI * 2;
        jaw.rotation.x = 0.35;
        tongue.visible = true;
        if (happyT > 0.9) {
          happyT = -1;
          inner.rotation.y = 0;
        }
      }
      if (lungeT >= 0) {
        lungeT += dt;
        const k = Math.sin(Math.min(1, lungeT / 0.35) * Math.PI);
        inner.position.z = k * 0.45;
        jaw.rotation.x = 0.12 + k * 0.7;
        if (lungeT > 0.35) {
          lungeT = -1;
          inner.position.z = 0;
        }
      }
      // ---- special poses (blended on top of the base pose)
      const { tilt, kick, lie, belly } = amt;
      if (tilt > 0.002) {
        // ear scratch: head leans into the hand, rocking slowly, mouth relaxed open
        head.rotation.z = (0.38 + Math.sin(t * 2.2) * 0.08) * tilt;
        head.rotation.x += -0.15 * tilt;
        ears[1].rotation.z = 0.5 + 0.5 * tilt;
        jaw.rotation.x += 0.2 * tilt;
        tongue.visible = true;
      } else head.rotation.z = 0;
      if (kick > 0.002) {
        // rump scratch: one hind leg thumps the air, head up, tongue out
        const l = legs[3];
        l.rotation.x = l.rotation.x * (1 - kick) + (-0.7 + Math.sin(t * 24) * 0.45) * kick;
        l.position.y += 0.07 * kick;
        head.rotation.x += -0.3 * kick;
        jaw.rotation.x += 0.3 * kick;
        tongue.visible = true;
      }
      if (lie > 0.002) {
        // sphinx: belly on the ground, front legs stretched forward, hind legs tucked; head bobs while gnawing
        body.position.y -= 0.3 * lie;
        head.position.y -= 0.3 * lie;
        head.position.z += 0.06 * lie;
        head.rotation.x += (0.18 + Math.sin(t * 7) * 0.12) * lie;
        legs.forEach((l, i) => {
          l.position.y -= 0.3 * lie;
          l.rotation.x = l.rotation.x * (1 - lie) + (i < 2 ? -1.5 : -1.35) * lie;
          if (i >= 2) l.position.z = l.position.z * (1 - lie) + -0.2 * lie;
        });
      }
      // belly: the whole dog rolls onto its back (a bit to the side), paws paddling in the air
      inner.rotation.z = 2.3 * belly;
      inner.position.x = 0.4 * belly;
      if (belly > 0.002) {
        inner.position.y += 0.52 * belly;
        legs.forEach((l, i) => (l.rotation.x = l.rotation.x * (1 - belly) + (-0.9 + Math.sin(t * 3 + i * 1.3) * 0.35 + (i < 2 ? 0 : 1.2)) * belly));
        head.rotation.x += -0.4 * belly;
        jaw.rotation.x += 0.25 * belly;
        tongue.visible = true;
      }
    },
    bark() {
      barkT = 0;
    },
    lunge() {
      lungeT = 0;
    },
    wag() {
      wagT = 2;
    },
    happy() {
      happyT = 0;
      wagT = 3;
    },
  };
}
