// Breed-specific mutant looks on top of the common mutation (glowing eyes, fangs, veins, hunch): every breed
// mutates differently – muscles, spikes, bone armour, stone plates, eyes in the spots, quills, ice crystals,
// brood sacs… Everything grows with the mutation level `m` (0..1) and some parts pulse / glow.
import * as THREE from 'three';
import type { BreedId } from '../data/breeds';
import type { RabbitVisual } from '../entities/rabbits';

const M = (color: string, o: { emissive?: string; ei?: number; rough?: number; metal?: number; opacity?: number } = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    emissive: o.emissive ?? '#000000',
    emissiveIntensity: o.ei ?? 0,
    roughness: o.rough ?? 0.6,
    metalness: o.metal ?? 0,
    transparent: o.opacity !== undefined,
    opacity: o.opacity ?? 1,
    flatShading: true,
  });

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], s: number | [number, number, number] = 1, r: [number, number, number] = [0, 0, 0]): THREE.Mesh => {
  const o = new THREE.Mesh(g, m);
  o.position.set(...p);
  if (typeof s === 'number') o.scale.setScalar(s);
  else o.scale.set(...s);
  o.rotation.set(...r);
  o.castShadow = true;
  return o;
};

export interface MutantLook {
  /** mutation level 0..1 (the cutscene animates it) */
  m: number;
  update(dt: number): void;
  /** a short flash of the special attack (eyes / crystals / sacs light up) */
  charge(on: boolean): void;
  /** the brood sacs burst (Czech Albin summons kits) */
  burst?(): void;
}

export function decorateMutant(vis: RabbitVisual, breed: BreedId): MutantLook {
  const body = vis.parts.body;
  const head = vis.parts.head;
  const bits: { o: THREE.Object3D; s: THREE.Vector3 }[] = [];
  const add = (parent: THREE.Object3D, o: THREE.Object3D) => {
    parent.add(o);
    // a bit oversized so it reads at a distance (low-poly, comic)
    bits.push({ o, s: o.scale.clone().multiplyScalar(o instanceof THREE.Light ? 1 : 1.45) });
    o.scale.setScalar(0);
    return o;
  };
  const glowMats: THREE.MeshStandardMaterial[] = [];
  const pulse: THREE.Object3D[] = [];
  let charging = false;
  let time = Math.random() * 10;
  let spin: THREE.Object3D | null = null;
  const gone = new Set<THREE.Object3D>();

  switch (breed) {
    case 'hyla': {
      // over-bred meat hybrid: bulging muscle lumps, a glowing commercial ear tag
      const flesh = M('#d98a8a', { rough: 0.5 });
      for (const [x, y, z, s] of [[0.09, 0.03, 0.08, 0.06], [-0.09, 0.03, 0.08, 0.06], [0.1, -0.01, -0.1, 0.07], [-0.1, -0.01, -0.1, 0.07], [0.0, 0.09, 0.03, 0.055]] as const)
        add(body, mesh(new THREE.IcosahedronGeometry(1, 1), flesh, [x, y, z], [s, s * 0.8, s * 1.2]));
      const tag = M('#ffe23a', { emissive: '#ffd000', ei: 0.4 });
      glowMats.push(tag);
      add(vis.parts.earL, mesh(new THREE.BoxGeometry(0.05, 0.04, 0.008), tag, [0, 0.06, 0.01]));
      break;
    }
    case 'nzw': {
      // albino: huge bulging blood-red eyes with a glow
      const eye = M('#ff1a1a', { emissive: '#ff0000', ei: 1.2, rough: 0.2 });
      glowMats.push(eye);
      for (const s of [1, -1]) add(head, mesh(new THREE.SphereGeometry(1, 12, 10), eye, [s * 0.055, 0.03, 0.035], 0.032));
      const light = new THREE.PointLight('#ff2020', 1.2, 3);
      light.position.set(0, 0.03, 0.08);
      add(head, light);
      break;
    }
    case 'cal': {
      // the dark points spread into a ridge of black spikes and spiked ears
      const spike = M('#1d1716', { rough: 0.4, metal: 0.2 });
      for (let i = 0; i < 7; i++) {
        const z = 0.13 - i * 0.045;
        add(body, mesh(new THREE.ConeGeometry(1, 1, 5), spike, [0, 0.095 + Math.sin(i * 0.5) * 0.01, z], [0.016, 0.07 - Math.abs(i - 3) * 0.006, 0.016], [-0.35, 0, 0]));
      }
      for (const sd of [1, -1]) for (let i = 0; i < 3; i++) add(body, mesh(new THREE.ConeGeometry(1, 1, 4), spike, [sd * 0.095, 0.03 - i * 0.02, 0.04 - i * 0.07], [0.012, 0.05, 0.012], [0, 0, -sd * 1.2]));
      spin = body;
      break;
    }
    case 'bo': {
      // the giant grows bone armour: plates over the back and shoulders, bony brow
      const bone = M('#e3d6b8', { rough: 0.8 });
      for (let i = 0; i < 5; i++) add(body, mesh(new THREE.BoxGeometry(1, 1, 1), bone, [0, 0.092, 0.12 - i * 0.06], [0.13 - Math.abs(i - 2) * 0.012, 0.02, 0.05], [0.1 - i * 0.05, 0, 0]));
      for (const sd of [1, -1]) add(body, mesh(new THREE.BoxGeometry(1, 1, 1), bone, [sd * 0.095, 0.05, 0.1], [0.02, 0.07, 0.08], [0, 0, sd * 0.4]));
      add(head, mesh(new THREE.BoxGeometry(1, 1, 1), bone, [0, 0.05, 0.03], [0.1, 0.02, 0.05], [0.3, 0, 0]));
      for (const sd of [1, -1]) add(head, mesh(new THREE.ConeGeometry(1, 1, 5), bone, [sd * 0.045, 0.06, 0.0], [0.012, 0.06, 0.012], [-0.5, 0, -sd * 0.4]));
      break;
    }
    case 'mb': {
      // blue-grey stone plates and glowing cracks: it shakes the ground
      const stone = M('#5b6576', { rough: 0.95 });
      const crack = M('#7fd4ff', { emissive: '#3aa8ff', ei: 0.8 });
      glowMats.push(crack);
      const r = [0.05, 0.06, 0.045, 0.055, 0.05];
      [[0.06, 0.08, 0.08], [-0.06, 0.08, 0.06], [0.0, 0.1, -0.02], [0.07, 0.06, -0.1], [-0.07, 0.07, -0.09]].forEach(([x, y, z], i) => {
        add(body, mesh(new THREE.DodecahedronGeometry(1, 0), stone, [x, y, z], r[i], [i, i * 2, 0]));
        add(body, mesh(new THREE.BoxGeometry(1, 1, 1), crack, [x, y + r[i] * 0.7, z], [r[i] * 1.2, 0.004, 0.006], [0, i, 0]));
      });
      break;
    }
    case 'cs': {
      // the black spots open up – they are eyes now, all looking at you
      const white = M('#f2ead8', { rough: 0.3 });
      const iris = M('#ffcf1a', { emissive: '#ff9a00', ei: 0.7, rough: 0.2 });
      glowMats.push(iris);
      const pupil = M('#050505');
      const spots: [number, number, number][] = [[0.1, 0.02, 0.06], [-0.1, 0.02, 0.06], [0.1, -0.02, -0.04], [-0.1, -0.02, -0.04], [0.08, 0.05, -0.12], [-0.08, 0.05, -0.12], [0.0, 0.1, 0.0]];
      for (const [x, y, z] of spots) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.lookAt(x * 3, y * 3 + 0.05, z * 3);
        g.add(mesh(new THREE.SphereGeometry(1, 10, 8), white, [0, 0, 0], 0.024));
        g.add(mesh(new THREE.SphereGeometry(1, 8, 6), iris, [0, 0, 0.016], [0.014, 0.014, 0.008]));
        g.add(mesh(new THREE.SphereGeometry(1, 6, 4), pupil, [0, 0, 0.022], [0.004, 0.011, 0.004]));
        add(body, g);
      }
      break;
    }
    case 'bf': {
      // the rusty Burgundy coat bristles into quills; long digging claws
      const quill = M('#b5541c', { rough: 0.5 });
      const tip = M('#2a1408');
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 * 3.3;
        const z = 0.12 - (i / 26) * 0.27;
        const x = Math.sin(a) * 0.07;
        const g = new THREE.Group();
        g.position.set(x, 0.085 - Math.abs(x) * 0.25, z);
        g.rotation.set(-0.9, 0, -x * 6);
        g.add(mesh(new THREE.ConeGeometry(1, 1, 4), quill, [0, 0.03, 0], [0.007, 0.06, 0.007]), mesh(new THREE.ConeGeometry(1, 1, 4), tip, [0, 0.065, 0], [0.004, 0.012, 0.004]));
        add(body, g);
      }
      const claw = M('#1a1410', { rough: 0.3 });
      for (const h of [vis.parts.haunchL, vis.parts.haunchR]) for (let k = 0; k < 3; k++) add(h, mesh(new THREE.ConeGeometry(1, 1, 4), claw, [(k - 1) * 0.012, -0.075, 0.07], [0.005, 0.04, 0.005], [1.4, 0, 0]));
      break;
    }
    case 'vb': {
      // the Vienna Blue freezes: ice crystals grow out of the back, frosty breath
      const ice = M('#bfe8ff', { emissive: '#6ac8ff', ei: 0.5, rough: 0.1, metal: 0.1, opacity: 0.85 });
      glowMats.push(ice);
      [[0.04, 0.09, 0.08, 0.06], [-0.05, 0.095, 0.02, 0.07], [0.02, 0.1, -0.06, 0.055], [-0.03, 0.085, -0.12, 0.05], [0.07, 0.06, -0.03, 0.04], [-0.08, 0.06, 0.06, 0.045]].forEach(([x, y, z, s], i) =>
        add(body, mesh(new THREE.OctahedronGeometry(1, 0), ice, [x, y, z], [s * 0.45, s * 1.4, s * 0.45], [0.2 * i, i, (x > 0 ? -1 : 1) * 0.35])),
      );
      for (const sd of [1, -1]) add(head, mesh(new THREE.OctahedronGeometry(1, 0), ice, [sd * 0.03, 0.075, -0.01], [0.012, 0.05, 0.012], [0, 0, -sd * 0.3]));
      break;
    }
    case 'ca': {
      // the most prolific Czech breed: translucent brood sacs with kits wriggling inside
      const sac = M('#f2b8c0', { emissive: '#ff6a8a', ei: 0.25, rough: 0.2, opacity: 0.7 });
      glowMats.push(sac);
      const kit = M('#f6f4ef');
      [[0.05, 0.085, 0.05], [-0.06, 0.09, -0.01], [0.04, 0.08, -0.09], [-0.03, 0.1, 0.1]].forEach(([x, y, z], i) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.add(mesh(new THREE.SphereGeometry(1, 12, 10), sac, [0, 0, 0], 0.045 + (i % 2) * 0.01));
        g.add(mesh(new THREE.SphereGeometry(1, 6, 5), kit, [0, -0.005, 0], [0.018, 0.014, 0.024]));
        add(body, g);
        pulse.push(g);
      });
      break;
    }
  }

  const look: MutantLook = {
    m: 1,
    update(dt: number) {
      time += dt;
      const k = Math.min(1, Math.max(0, (look.m - 0.25) / 0.75));
      const e = k * k * (3 - 2 * k);
      for (const b of bits) {
        b.o.scale.copy(b.s).multiplyScalar(e);
        b.o.visible = e > 0.001 && !gone.has(b.o);
      }
      for (const [i, p] of pulse.entries()) {
        if (gone.has(p)) continue;
        const s = 1 + Math.sin(time * 5 + i * 1.7) * 0.12 * e;
        p.scale.setScalar(e * s * 1.45);
      }
      for (const m of glowMats) m.emissiveIntensity = (charging ? 2.6 : 0.6 + Math.sin(time * 3) * 0.25) * e;
      void spin;
    },
    charge(on: boolean) {
      charging = on;
    },
  };
  if (breed === 'ca')
    look.burst = () => {
      // two sacs burst open per summon
      for (const p of pulse.filter((x) => !gone.has(x)).slice(0, 2)) {
        gone.add(p);
        p.visible = false;
      }
    };
  return look;
}
