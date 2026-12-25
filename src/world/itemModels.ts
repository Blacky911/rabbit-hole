// Low-poly world models for items lying on the ground / held in hand.
import * as THREE from 'three';
import { ball, box, cone, cyl, group, mat } from './lowpoly';
import { ARMOR_BY_ID, ARMOR_COLOR, type ArmorDef } from '../data/armor';

const torus = (r: number, t: number, color: string, o: { x?: number; y?: number; z?: number; rx?: number; ry?: number } = {}) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 6, 14), mat(color));
  m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, 0);
  return m;
};
/** a fish lying on its side: body stretched along X, tail cone, eye (whiskers for the catfish) */
function fishBody(c: string, len = 1.9, tall = 0.8, opts: { whiskers?: boolean; snout?: boolean; belly?: string } = {}): THREE.Group {
  const body = ball(0.09, c, 1, { y: 0.06 });
  body.scale.set(len, tall, 0.55);
  const g = group(
    body,
    cone(0.07, 0.12, c, 4, { x: -0.085 * len - 0.04, y: 0.06, rz: -Math.PI / 2 }),
    ball(0.015, '#111', 0, { x: 0.05 * len, y: 0.075, z: 0.04 }),
    box(0.06 * len, 0.03, 0.01, opts.belly ?? '#e8e0c0', { y: 0.035, z: 0.045 }),
    cone(0.03, 0.06, c, 3, { x: 0.0, y: 0.06 + 0.075 * tall, rz: 0 }),
  );
  if (opts.snout) g.add(cone(0.035, 0.09, c, 4, { x: 0.09 * len + 0.03, y: 0.06, rz: -Math.PI / 2 - Math.PI }));
  if (opts.whiskers) for (const z of [-0.03, 0.03]) g.add(box(0.12, 0.006, 0.006, '#2a2a2a', { x: 0.09 * len + 0.04, y: 0.05, z, ry: z * 6 }));
  return g;
}

/** a plate with a meal on it */
function dish(top: THREE.Object3D, sauce?: string): THREE.Group {
  const g = group(cyl(0.24, 0.2, 0.03, '#f2ece0', 14, { y: 0.015 }));
  if (sauce) g.add(cyl(0.17, 0.17, 0.012, sauce, 12, { y: 0.034 }));
  top.position.y += 0.03;
  g.add(top);
  return g;
}

/** round 18 armour: one shape per slot, coloured by kind, more trim with quality */
function armorModel(a: ArmorDef): THREE.Group {
  const [c0, c1] = ARMOR_COLOR[a.kind];
  const trim = a.kind === 'boar' ? '#8a9096' : c1;
  const g = new THREE.Group();
  if (a.slot === 'head') {
    const dome = ball(0.15, c0, 1, { y: 0.05 });
    dome.scale.set(1, a.kind === 'leather' ? 0.7 : 0.85, 1);
    g.add(dome, torus(0.15, 0.025 + a.tier * 0.006, trim, { y: 0.05, rx: Math.PI / 2 }));
    if (a.kind === 'fur') g.add(box(0.04, 0.13, 0.11, c1, { x: -0.16 }), box(0.04, 0.13, 0.11, c1, { x: 0.16 }));
    if (a.kind === 'bone' || a.kind === 'boar') for (let k = 0; k <= a.tier; k++) g.add(cone(0.02, 0.07, trim, 4, { y: 0.19, z: 0.08 - k * (0.16 / Math.max(1, a.tier)) }));
    if (a.tier === 3 && (a.kind === 'bone' || a.kind === 'boar')) g.add(cone(0.02, 0.1, '#f2ecdc', 5, { x: 0.15, y: 0.1, rz: -0.6 }), cone(0.02, 0.1, '#f2ecdc', 5, { x: -0.15, y: 0.1, rz: 0.6 }));
  } else if (a.slot === 'body') {
    const len = a.kind === 'fur' || a.kind === 'boar' ? 0.75 : 0.55;
    g.add(box(0.2, len, 0.09, c0, { x: -0.11, y: len / 2 }), box(0.2, len, 0.09, c0, { x: 0.11, y: len / 2 }), box(0.09, 0.15, 0.09, c0, { x: -0.17, y: len + 0.05 }), box(0.09, 0.15, 0.09, c0, { x: 0.17, y: len + 0.05 }));
    for (let r = 0; r <= a.tier; r++) g.add(box(0.42, 0.025, 0.1, trim, { y: 0.1 + r * (len / (a.tier + 1.5)) }));
    if (a.kind === 'fur') g.add(torus(0.1, 0.035 + a.tier * 0.008, c1, { y: len + 0.03, rx: Math.PI / 2 }));
    if (a.tier === 3) g.add(ball(0.08, trim, 0, { x: -0.22, y: len + 0.1 }), ball(0.08, trim, 0, { x: 0.22, y: len + 0.1 }));
  } else if (a.slot === 'hands') {
    for (const sd of [-1, 1]) {
      const palm = ball(0.07, c0, 1, { x: sd * 0.1, y: 0.05 });
      palm.scale.set(0.8, 0.5, 1.2);
      g.add(palm, cyl(0.06, 0.055, 0.05 + a.tier * 0.02, a.kind === 'fur' ? c1 : c0, 8, { x: sd * 0.1, y: 0.04, z: -0.1, rx: Math.PI / 2 }));
      if (a.kind !== 'fur') g.add(box(0.08, 0.02, 0.05, trim, { x: sd * 0.1, y: 0.085, z: 0.03 }));
    }
  } else {
    for (const sd of [-1, 1]) {
      g.add(box(0.13, 0.7, 0.1, c0, { x: sd * 0.08, y: 0.35 }));
      if (a.kind === 'bone' || a.kind === 'boar') g.add(box(0.11, 0.26, 0.03, trim, { x: sd * 0.08, y: 0.15, z: 0.06 }), ball(0.05, trim, 0, { x: sd * 0.08, y: 0.36, z: 0.05 }));
      else if (a.tier >= 2) g.add(ball(0.045, c1, 0, { x: sd * 0.08, y: 0.36, z: 0.05 }));
      if (a.kind === 'fur') g.add(torus(0.07, 0.02, c1, { x: sd * 0.08, y: 0.03, rx: Math.PI / 2 }));
    }
    g.add(box(0.29, 0.1, 0.11, c0, { y: 0.72 }));
  }
  // lying on the ground: hats stand, the rest lies flat
  if (a.slot !== 'head' && a.slot !== 'hands') g.rotation.x = -Math.PI / 2;
  return g;
}

export function itemModel(id: string): THREE.Object3D {
  const ar = ARMOR_BY_ID[id];
  if (ar && !ar.legacy) return armorModel(ar);
  // a broken trap: jaws shut, one bent out of line, the spring hanging loose
  if (id.startsWith('trapbroken')) return group(
    cyl(0.2, 0.2, 0.02, '#5a5f63', 10, { y: 0.01 }),
    box(0.34, 0.012, 0.05, '#7d8287', { y: 0.02, z: -0.12 }),
    box(0.34, 0.012, 0.05, '#8a6a4a', { y: 0.06, z: 0.16, rx: 0.7, ry: 0.3 }),
    cyl(0.012, 0.012, 0.16, '#9aa0a5', 5, { x: 0.18, y: 0.02, z: 0.05, rz: Math.PI / 2, ry: 0.6 }),
  );
  switch (id) {
    case 'plank':
      return group(
        box(1.6, 0.05, 0.2, '#c08a52', { y: 0.03 }),
        box(1.6, 0.05, 0.2, '#b07a45', { y: 0.08, z: 0.05, ry: 0.12 }),
      );
    case 'mesh': {
      const roll = cyl(0.22, 0.22, 0.9, '#9aa3a9', 10, { y: 0.22, rz: Math.PI / 2 });
      const inner = cyl(0.1, 0.1, 0.92, '#5f676d', 8, { y: 0.22, rz: Math.PI / 2 });
      return group(roll, inner);
    }
    case 'nails':
      return group(
        box(0.3, 0.12, 0.2, '#c23b2f', { y: 0.06 }),
        box(0.31, 0.03, 0.21, '#e8e0cf', { y: 0.1 }),
      );
    case 'hammer':
      return group(
        box(0.05, 0.05, 0.45, '#8a6038', { y: 0.04 }),
        box(0.18, 0.07, 0.07, '#5d6166', { y: 0.05, z: 0.22 }),
      );
    case 'sheet':
      return group(
        ...Array.from({ length: 6 }, (_, i) =>
          box(0.18, 0.03, 1.2, '#b4bec6', { x: -0.45 + i * 0.18, y: 0.04 + (i % 2) * 0.04, rz: i % 2 ? 0.3 : -0.3 }),
        ),
      );
    case 'straw':
      return group(
        box(0.7, 0.4, 0.45, '#e3c766', { y: 0.2 }),
        box(0.72, 0.03, 0.47, '#a2862f', { y: 0.2, x: 0.18 }),
        box(0.72, 0.03, 0.47, '#a2862f', { y: 0.2, x: -0.18, ry: 0 }),
      );
    case 'hinge':
      return group(
        box(0.12, 0.02, 0.2, '#55595e', { y: 0.02, x: -0.07 }),
        box(0.12, 0.02, 0.2, '#55595e', { y: 0.02, x: 0.07 }),
        cyl(0.02, 0.02, 0.2, '#3d4045', 6, { y: 0.03, rx: Math.PI / 2 }),
      );
    case 'pellets':
      return group(
        box(0.42, 0.55, 0.22, '#d8c49a', { y: 0.28 }),
        box(0.43, 0.16, 0.23, '#2f7a3a', { y: 0.3 }),
        box(0.36, 0.05, 0.16, '#bfa77a', { y: 0.58 }),
        ...Array.from({ length: 6 }, (_, i) => cyl(0.025, 0.025, 0.05, '#8a6a3a', 5, { x: -0.25 + (i % 3) * 0.05, y: 0.025, z: 0.2 + Math.floor(i / 3) * 0.06, rz: Math.PI / 2 })),
      );
    case 'hay':
      return group(
        box(0.6, 0.34, 0.4, '#d9c065', { y: 0.17 }),
        box(0.62, 0.02, 0.42, '#8a6a2a', { y: 0.17, x: 0.15 }),
        box(0.62, 0.02, 0.42, '#8a6a2a', { y: 0.17, x: -0.15 }),
        ...Array.from({ length: 5 }, (_, i) => box(0.02, 0.12, 0.02, '#e8d48a', { x: -0.25 + i * 0.12, y: 0.38, z: (i % 2) * 0.1 - 0.05, rz: (i - 2) * 0.3 })),
      );
    case 'carrot':
      return group(
        cone(0.08, 0.45, '#f07c1f', 6, { y: 0.08, rz: Math.PI / 2 }),
        cone(0.035, 0.2, '#3f9a35', 4, { x: 0.3, y: 0.12, rz: -1.2 }),
        cone(0.035, 0.22, '#4fae3f', 4, { x: 0.3, y: 0.06, rz: -1.9 }),
        cone(0.035, 0.18, '#3f9a35', 4, { x: 0.29, y: 0.09, z: 0.04, rz: -1.5 }),
      );
    case 'dandelion':
      return group(
        ...Array.from({ length: 6 }, (_, k) => {
          const a = (k / 6) * Math.PI * 2;
          return cone(0.05, 0.28, '#3f8a3a', 3, { x: Math.cos(a) * 0.12, y: 0.03, z: Math.sin(a) * 0.12, rx: Math.PI / 2.2, ry: -a });
        }),
        cyl(0.012, 0.012, 0.2, '#5aa04a', 4, { y: 0.1 }),
        ball(0.08, '#f2d23b', 1, { y: 0.22 }),
      );
    case 'kale':
      return group(
        ...Array.from({ length: 7 }, (_, j) => {
          const a = (j / 7) * Math.PI * 2;
          return cone(0.1, 0.38, j % 2 ? '#2f7a3a' : '#3d8f45', 4, { x: Math.cos(a) * 0.12, y: 0.16, z: Math.sin(a) * 0.12, rx: Math.sin(a) * 0.6, rz: -Math.cos(a) * 0.6 });
        }),
        ball(0.12, '#2a6b33', 0, { y: 0.1 }),
      );
    case 'turbo':
      return group(
        cyl(0.13, 0.13, 0.4, '#8de04a', 10, { y: 0.2 }),
        cyl(0.135, 0.135, 0.16, '#1d1d1d', 10, { y: 0.2 }),
        cyl(0.06, 0.1, 0.08, '#8de04a', 10, { y: 0.44 }),
        cyl(0.065, 0.065, 0.06, '#d23b2a', 10, { y: 0.5 }),
      );
    case 'water':
      return group(
        cyl(0.2, 0.15, 0.34, '#3a7fc0', 10, { y: 0.17 }),
        cyl(0.18, 0.18, 0.02, '#7fc4f0', 10, { y: 0.3 }),
        torus(0.2, 0.012, '#6b6f74', { y: 0.36, rx: 0.3 }),
      );
    case 'ammo9':
      // pistol: small cardboard box + short, round-nosed cartridges standing up
      return group(
        box(0.26, 0.1, 0.18, '#c9a26b', { y: 0.05 }),
        box(0.265, 0.035, 0.185, '#b8322a', { y: 0.06 }),
        ...[-0.07, 0, 0.07].map((x) =>
          group(cyl(0.024, 0.024, 0.05, '#d9a62c', 8, { x, y: 0.125, z: 0.02 }), ball(0.024, '#b87333', 1, { x, y: 0.152, z: 0.02 })),
        ),
      );
    case 'magnum':
      return group(...[-0.12, 0, 0.12].map((z) => group(cyl(0.05, 0.05, 0.24, '#26262b', 8, { x: 0.02, y: 0.05, z, rz: Math.PI / 2 }), cyl(0.052, 0.052, 0.07, '#e0b43a', 8, { x: -0.13, y: 0.05, z, rz: Math.PI / 2 }))));
    case 'shells':
      return group(...[-0.12, 0, 0.12].map((z) => group(cyl(0.045, 0.045, 0.22, '#c23b2f', 8, { x: 0.02, y: 0.045, z, rz: Math.PI / 2 }), cyl(0.047, 0.047, 0.06, '#d9a62c', 8, { x: -0.12, y: 0.045, z, rz: Math.PI / 2 }))));
    case 'ammo762':
      // rifle: olive military ammo can + long pointed cartridges lying on top
      return group(
        box(0.42, 0.2, 0.2, '#4a5a32', { y: 0.1 }),
        box(0.43, 0.03, 0.21, '#3c4a28', { y: 0.2 }),
        box(0.12, 0.025, 0.03, '#2b2d2f', { y: 0.225 }),
        box(0.005, 0.06, 0.12, '#e8d24a', { x: 0.213, y: 0.11 }),
        ...[-0.06, 0.06].map((z) =>
          group(
            cyl(0.016, 0.019, 0.17, '#d9a62c', 8, { x: -0.03, y: 0.235, z, rz: Math.PI / 2 }),
            cone(0.016, 0.09, '#b87333', 8, { x: 0.1, y: 0.235, z, rz: -Math.PI / 2 }),
          ),
        ),
      );
    case 'skin':
      return group(
        box(0.5, 0.03, 0.36, '#d9cfc0', { y: 0.015 }),
        box(0.1, 0.03, 0.1, '#d9cfc0', { x: -0.29, y: 0.015, z: -0.18, ry: 0.5 }),
        box(0.1, 0.03, 0.1, '#d9cfc0', { x: -0.29, y: 0.015, z: 0.18, ry: -0.5 }),
        box(0.1, 0.03, 0.1, '#d9cfc0', { x: 0.29, y: 0.015, z: -0.18, ry: -0.5 }),
        box(0.1, 0.03, 0.1, '#d9cfc0', { x: 0.29, y: 0.015, z: 0.18, ry: 0.5 }),
        box(0.3, 0.035, 0.2, '#b9ab98', { y: 0.02 }),
      );
    case 'meat':
      return group(
        cyl(0.2, 0.22, 0.09, '#c9434c', 9, { y: 0.045 }),
        cyl(0.17, 0.17, 0.092, '#e27a80', 9, { x: 0.03, y: 0.046 }),
        cyl(0.04, 0.04, 0.095, '#f2e7d5', 6, { x: -0.08, y: 0.047 }),
      );
    case 'paw':
      return group(
        cyl(0.05, 0.07, 0.28, '#efe6d6', 7, { y: 0.06, rz: Math.PI / 2 }),
        ball(0.07, '#efe6d6', 0, { x: 0.15, y: 0.06 }),
        ...[-0.035, 0, 0.035].map((z) => ball(0.025, '#c9a99a', 0, { x: 0.21, y: 0.05, z })),
        cyl(0.052, 0.052, 0.03, '#d23b2a', 7, { x: -0.15, y: 0.06, rz: Math.PI / 2 }),
      );
    case 'arrow':
    case 'arrowhunt':
    case 'arrowwar': {
      // a bundle of three arrows; fletching colour = type, war arrows have big barbed heads
      const fl = id === 'arrowhunt' ? '#4f8a3a' : id === 'arrowwar' ? '#1d1d1d' : '#d23b2a';
      const head = id === 'arrowwar' ? '#3d4045' : '#9aa3a9';
      return group(
        ...[-0.05, 0, 0.05].flatMap((z, i) => [
          cyl(0.008, 0.008, 0.62, '#c9a46b', 4, { x: 0, y: 0.02 + i * 0.012, z, rz: Math.PI / 2 }),
          cone(id === 'arrowwar' ? 0.035 : 0.018, id === 'arrowwar' ? 0.09 : 0.06, head, 4, { x: 0.34, y: 0.02 + i * 0.012, z, rz: -Math.PI / 2 }),
          box(0.09, 0.004, 0.04, fl, { x: -0.27, y: 0.03 + i * 0.012, z }),
          box(0.09, 0.04, 0.004, fl, { x: -0.27, y: 0.03 + i * 0.012, z }),
        ]),
      );
    }
    case 'quiver':
    case 'quiverhunt':
    case 'quiverwar':
      // leather quiver with fletched arrows sticking out (colour = the kind of arrows it is for)
      return group(
        cyl(0.07, 0.06, 0.42, id === 'quiverhunt' ? '#4f6a2a' : id === 'quiverwar' ? '#6a2a24' : '#7a4a2a', 8, { y: 0.21, rz: 0.12 }),
        ...[-0.03, 0.02, 0.0, 0.035].map((x, i) => cyl(0.006, 0.006, 0.22, '#c9a46b', 4, { x: x - 0.03, y: 0.48, z: (i % 2) * 0.03 - 0.015, rz: 0.12 })),
        ...[-0.03, 0.02, 0.0, 0.035].map((x, i) => box(0.004, 0.06, 0.04, '#d23b2a', { x: x - 0.045, y: 0.57, z: (i % 2) * 0.03 - 0.015, rz: 0.12, ry: i })),
      );
    case 'bones':
      return group(
        cyl(0.03, 0.03, 0.4, '#e8e0cf', 6, { y: 0.04, rz: Math.PI / 2, ry: 0.3 }),
        ...[-1, 1].flatMap((sd) => [ball(0.045, '#e8e0cf', 0, { x: sd * 0.2, y: 0.04, z: -sd * 0.06 + 0.03 }), ball(0.045, '#e8e0cf', 0, { x: sd * 0.2, y: 0.04, z: -sd * 0.06 - 0.05 })]),
        cyl(0.025, 0.025, 0.3, '#ddd3bf', 6, { y: 0.1, z: 0.1, rz: Math.PI / 2, ry: -0.4 }),
      );
    case 'goulash':
      return group(
        cyl(0.2, 0.13, 0.14, '#f2ece0', 12, { y: 0.07 }),
        cyl(0.18, 0.18, 0.01, '#8a3b1f', 12, { y: 0.13 }),
        ball(0.03, '#5a2410', 0, { x: 0.05, y: 0.14 }),
        ball(0.03, '#e8c547', 0, { x: -0.06, y: 0.14, z: 0.04 }),
        box(0.03, 0.01, 0.3, '#9aa3a9', { x: 0.1, y: 0.2, rx: 0.5 }),
      );
    case 'tabletop':
      return group(box(1.0, 0.06, 0.6, '#9b7653', { y: 0.03 }), box(1.0, 0.005, 0.02, '#7d5c3e', { y: 0.062, z: 0.1 }), box(1.0, 0.005, 0.02, '#7d5c3e', { y: 0.062, z: -0.12 }));
    case 'tableleg':
      return group(box(0.08, 0.08, 0.8, '#6e4628', { y: 0.04 }));
    case 'bandage':
      return group(cyl(0.1, 0.1, 0.12, '#f2f2f2', 12, { y: 0.1, rx: Math.PI / 2 }), cyl(0.03, 0.03, 0.125, '#d8d0c4', 8, { y: 0.1, rx: Math.PI / 2 }), box(0.2, 0.005, 0.12, '#f2f2f2', { x: 0.14, y: 0.003 }), box(0.06, 0.02, 0.12, '#d23b2a', { x: 0.14, y: 0.01 }));
    case 'scrap':
      return group(
        cyl(0.13, 0.13, 0.05, '#7d828a', 8, { y: 0.03 }),
        ...Array.from({ length: 8 }, (_, k) => box(0.05, 0.05, 0.05, '#7d828a', { x: Math.cos((k / 8) * Math.PI * 2) * 0.15, y: 0.03, z: Math.sin((k / 8) * Math.PI * 2) * 0.15 })),
        cyl(0.04, 0.04, 0.06, '#3d4045', 6, { y: 0.035 }),
        box(0.3, 0.02, 0.06, '#9a6a4a', { x: 0.12, y: 0.07, z: 0.12, ry: 0.6 }),
      );
    case 'cloth':
      return group(box(0.4, 0.05, 0.3, '#b9a27a', { y: 0.025 }), box(0.38, 0.05, 0.28, '#c9b48a', { y: 0.07, ry: 0.15 }), box(0.36, 0.04, 0.12, '#a9926a', { y: 0.11, z: 0.05, ry: 0.15 }));
    case 'rope':
      return group(torus(0.16, 0.035, '#c9a46b', { y: 0.035, rx: Math.PI / 2 }), torus(0.11, 0.035, '#b8925a', { y: 0.07, rx: Math.PI / 2 }), box(0.2, 0.04, 0.04, '#c9a46b', { x: 0.2, y: 0.03, ry: 0.4 }));
    case 'pot':
      return group(cyl(0.17, 0.15, 0.18, '#9aa3a9', 12, { y: 0.09 }), torus(0.17, 0.012, '#7d858c', { y: 0.18, rx: Math.PI / 2 }), box(0.46, 0.025, 0.04, '#2a2a2a', { y: 0.15 }));
    case 'gloves':
      return group(
        ...[-1, 1].map((sd) => {
          const c = '#d39a48';
          const parts = [
            box(0.17, 0.06, 0.18, c, { y: 0.03 }), // palm
            ...[-0.06, -0.02, 0.02, 0.06].map((fx, k) => box(0.035, 0.05, 0.11 + (k === 1 || k === 2 ? 0.02 : 0), c, { x: fx, y: 0.03, z: 0.14 + (k === 1 || k === 2 ? 0.01 : 0) })),
            box(0.04, 0.05, 0.1, c, { x: sd * 0.1, y: 0.03, z: 0.05, ry: sd * 0.7 }), // thumb
            box(0.19, 0.07, 0.08, '#8a5a25', { y: 0.035, z: -0.12 }), // cuff
          ];
          const gl = group(...parts);
          gl.position.x = sd * 0.13;
          gl.rotation.y = sd * 0.25;
          return gl;
        }),
      );
    case 'sack':
      return group(cyl(0.16, 0.22, 0.42, '#a68b5b', 8, { y: 0.21 }), cone(0.16, 0.14, '#a68b5b', 8, { y: 0.48 }), torus(0.07, 0.015, '#c9a46b', { y: 0.45, rx: Math.PI / 2 }), box(0.04, 0.4, 0.02, '#c9a46b', { x: 0.1, y: 0.22, z: 0.2 }));
    case 'bag':
      return group(box(0.42, 0.3, 0.16, '#8a5a35', { y: 0.15 }), box(0.43, 0.16, 0.17, '#6e4628', { y: 0.24, z: 0.005 }), box(0.06, 0.06, 0.02, '#d9a62c', { y: 0.2, z: 0.09 }), torus(0.18, 0.012, '#6e4628', { y: 0.32 }));
    case 'vest':
      return group(
        box(0.18, 0.5, 0.08, '#7a4a2a', { x: -0.13, y: 0.25 }),
        box(0.18, 0.5, 0.08, '#7a4a2a', { x: 0.13, y: 0.25 }),
        box(0.08, 0.14, 0.08, '#7a4a2a', { x: -0.17, y: 0.56 }),
        box(0.08, 0.14, 0.08, '#7a4a2a', { x: 0.17, y: 0.56 }),
        ...[0.15, 0.27, 0.39].map((y) => box(0.03, 0.03, 0.02, '#d9cfc0', { x: -0.035, y, z: 0.045 })),
        box(0.42, 0.04, 0.085, '#5a3420', { y: 0.06 }),
      );
    case 'luckypaw':
      return group(
        cyl(0.04, 0.055, 0.2, '#efe6d6', 7, { y: 0.12 }),
        ball(0.06, '#efe6d6', 0, { y: 0.03 }),
        cyl(0.045, 0.045, 0.03, '#e8c547', 7, { y: 0.23 }),
        torus(0.1, 0.008, '#d23b2a', { y: 0.33, rx: 0.2 }),
      );
    case 'herbs':
      // a small bunch of flowers tied with string
      return group(
        ...Array.from({ length: 7 }, (_, k) => cyl(0.008, 0.008, 0.32, '#4f8a3a', 3, { x: -0.02 + k * 0.006, y: 0.03, z: (k - 3) * 0.012, rz: Math.PI / 2 - 0.12 + k * 0.04 })),
        ...['#ffffff', '#ff7b39', '#9b6fe0', '#ffffff', '#f2d23b', '#ff7b39', '#9b6fe0'].map((c, k) => ball(0.04, c, 0, { x: 0.17 + (k % 3) * 0.02, y: 0.04 + (k % 2) * 0.03, z: (k - 3) * 0.035 })),
        cyl(0.025, 0.025, 0.03, '#c9a46b', 6, { x: -0.04, y: 0.03, rz: Math.PI / 2 }),
      );
    case 'berries':
      return group(
        cyl(0.13, 0.1, 0.07, '#c9b48a', 10, { y: 0.035 }),
        ...Array.from({ length: 9 }, (_, k) => ball(0.035, k % 3 === 0 ? '#7a2a6a' : '#c8302a', 0, { x: Math.cos(k * 2.4) * 0.07 * (k % 2 ? 1 : 0.5), y: 0.08 + (k % 2) * 0.02, z: Math.sin(k * 2.4) * 0.07 * (k % 2 ? 1 : 0.5) })),
      );
    case 'honey':
      return group(
        cyl(0.09, 0.09, 0.16, '#e0a526', 10, { y: 0.08 }),
        cyl(0.095, 0.095, 0.04, '#e8e0cf', 10, { y: 0.17 }),
        box(0.12, 0.06, 0.005, '#f7f0dc', { y: 0.09, z: 0.09 }),
      );
    case 'worm':
      return group(
        cyl(0.12, 0.1, 0.1, '#7a6a5a', 10, { y: 0.05 }),
        cyl(0.11, 0.11, 0.01, '#4b3a26', 10, { y: 0.1 }),
        ...[0, 1, 2].map((k) => torus(0.03, 0.012, '#c97a6a', { x: -0.04 + k * 0.04, y: 0.11, z: (k - 1) * 0.03, rx: Math.PI / 2 })),
      );
    case 'fish':
    case 'friedfish': {
      const c = id === 'fish' ? '#8a9a7a' : '#c98a3a';
      const fish = group(
        ball(0.09, c, 1, { y: 0.06 }),
        cone(0.07, 0.12, c, 4, { x: -0.16, y: 0.06, rz: -Math.PI / 2 }),
        ball(0.015, '#111', 0, { x: 0.1, y: 0.08, z: 0.04 }),
      );
      fish.children[0].scale.set(1.9, 0.8, 0.55);
      if (id === 'fish') return fish;
      return group(cyl(0.24, 0.2, 0.03, '#f2ece0', 14, { y: 0.015 }), fish.translateY(0.02), ball(0.03, '#e8d24a', 0, { x: 0.15, y: 0.05, z: 0.1 }));
    }
    case 'muck':
      return group(cyl(0.18, 0.2, 0.14, '#6d5a2a', 9, { y: 0.07 }), ...Array.from({ length: 5 }, (_, k) => box(0.18, 0.015, 0.02, '#c9b25a', { y: 0.14, ry: k * 0.7, x: (k - 2) * 0.03 })));
    case 'pie':
      return group(cyl(0.18, 0.15, 0.07, '#c98a4a', 12, { y: 0.035 }), cyl(0.165, 0.165, 0.01, '#8a1f2a', 12, { y: 0.07 }), ...Array.from({ length: 4 }, (_, k) => box(0.33, 0.012, 0.025, '#d9a55a', { y: 0.078, ry: (k * Math.PI) / 4 })));
    case 'salve':
      return group(cyl(0.08, 0.08, 0.06, '#f2c84a', 12, { y: 0.03 }), cyl(0.085, 0.085, 0.025, '#d6dbe0', 12, { y: 0.07 }), box(0.1, 0.005, 0.03, '#ff7b39', { y: 0.083 }));
    case 'wreath':
      return group(
        torus(0.15, 0.025, '#4f8a3a', { y: 0.03, rx: Math.PI / 2 }),
        ...Array.from({ length: 10 }, (_, k) => ball(0.035, ['#ffffff', '#f2d23b', '#e45d8c', '#9b6fe0', '#ff7b39'][k % 5], 0, { x: Math.cos((k / 10) * Math.PI * 2) * 0.15, y: 0.05, z: Math.sin((k / 10) * Math.PI * 2) * 0.15 })),
      );
    case 'cap': {
      const dome = ball(0.15, '#8a5a35', 1, { y: 0.04 });
      dome.scale.set(1, 0.75, 1);
      return group(dome, cyl(0.16, 0.16, 0.04, '#6e4628', 12, { y: 0.03 }), box(0.18, 0.02, 0.1, '#6e4628', { y: 0.03, z: 0.17 }));
    }
    case 'apple':
      return group(ball(0.1, '#c8302a', 1, { y: 0.1 }), cyl(0.008, 0.008, 0.06, '#5a3d27', 4, { y: 0.21 }), cone(0.03, 0.06, '#4f8a3a', 3, { x: 0.03, y: 0.22, rz: -1 }));
    case 'tomato':
      return group(ball(0.09, '#d23b2a', 1, { y: 0.08 }), ...Array.from({ length: 5 }, (_, k) => cone(0.02, 0.06, '#3f8a3a', 3, { x: Math.cos(k * 1.26) * 0.03, y: 0.165, z: Math.sin(k * 1.26) * 0.03, rz: Math.PI / 2, ry: -k * 1.26 })));
    case 'strudel':
      return group(cyl(0.22, 0.2, 0.025, '#f2ece0', 14, { y: 0.012 }), cyl(0.07, 0.07, 0.34, '#d9a55a', 10, { y: 0.09, rz: Math.PI / 2 }), ...[-0.1, 0, 0.1].map((x) => box(0.012, 0.03, 0.1, '#b8823a', { x, y: 0.155 })), box(0.3, 0.004, 0.06, '#ffffff', { y: 0.162 }));
    case 'soup':
      return group(cyl(0.16, 0.1, 0.1, '#f2ece0', 14, { y: 0.05 }), cyl(0.145, 0.145, 0.01, '#c8402a', 14, { y: 0.095 }), box(0.025, 0.01, 0.26, '#9aa3a9', { x: 0.08, y: 0.13, rx: 0.4 }));
    case 'eel': {
      const parts = Array.from({ length: 7 }, (_, k) => ball(0.04, '#4a4a2e', 0, { x: -0.24 + k * 0.08, y: 0.04, z: Math.sin(k * 1.1) * 0.05 }));
      return group(...parts, ball(0.012, '#111', 0, { x: 0.26, y: 0.06, z: Math.sin(6.6) * 0.05 + 0.02 }));
    }
    case 'catfish':
      return fishBody('#4a4f55', 2.3, 0.75, { whiskers: true, belly: '#c9c4b0' });
    case 'amur':
      return fishBody('#7a8a5a', 2.4, 0.7, { belly: '#e0dcc0' });
    case 'pike':
      return fishBody('#6a7a4a', 2.6, 0.6, { snout: true, belly: '#f0ead0' });
    case 'tench':
      return fishBody('#8a8a3a', 1.7, 0.9, { belly: '#d9c060' });
    case 'compost':
      return group(cyl(0.2, 0.17, 0.2, '#7a6a5a', 10, { y: 0.1 }), cyl(0.19, 0.19, 0.03, '#3a2a1a', 10, { y: 0.2 }), box(0.04, 0.02, 0.04, '#4f8a3a', { y: 0.22, x: 0.05 }), box(0.03, 0.02, 0.05, '#c9b25a', { y: 0.22, x: -0.06, ry: 0.6 }));
    case 'firewood':
      return group(
        ...[[-0.08, 0.07, 0], [0.08, 0.07, 0], [0, 0.2, 0]].map(([x, y]) => cyl(0.07, 0.07, 0.4, '#9a6d41', 5, { x, y, rx: Math.PI / 2 })),
        ...[[-0.08, 0.07], [0.08, 0.07], [0, 0.2]].map(([x, y]) => cyl(0.06, 0.06, 0.005, '#d9b27a', 5, { x, y, z: 0.2, rx: Math.PI / 2 })),
      );
    case 'carpveg':
      return dish(group(fishBody('#c98a3a'), ...[-0.12, 0.12].map((z) => cone(0.025, 0.12, '#f07c1f', 5, { x: 0.05, y: 0.04, z, rz: Math.PI / 2 }))));
    case 'eeltomato':
      return dish(group(...Array.from({ length: 6 }, (_, k) => ball(0.035, '#7a5a2a', 0, { x: -0.15 + k * 0.06, y: 0.03 }))), '#c8402a');
    case 'smokedfish':
      return dish(fishBody('#a0682a', 1.8, 0.8));
    case 'smokedmeat':
      return dish(group(box(0.22, 0.08, 0.13, '#7a3a24', { y: 0.04 }), box(0.2, 0.02, 0.11, '#a0582a', { y: 0.085 }), cyl(0.004, 0.004, 0.2, '#c9a46b', 4, { y: 0.09, rz: Math.PI / 2 })));
    case 'smokedham':
      return dish(group(ball(0.11, '#6a2a1a', 1, { y: 0.07 }).translateX(0.03), cyl(0.03, 0.025, 0.14, '#f2e7d5', 6, { x: -0.12, y: 0.07, rz: Math.PI / 2 }), cyl(0.004, 0.004, 0.18, '#c9a46b', 4, { x: 0.03, y: 0.15, rz: Math.PI / 2 })));
    case 'smokehouse':
      return group(box(0.4, 0.5, 0.4, '#7a5232', { y: 0.25 }), cone(0.36, 0.22, '#5a3a24', 4, { y: 0.61, ry: Math.PI / 4 }), cyl(0.03, 0.03, 0.22, '#3a3a3a', 6, { x: 0.1, y: 0.72, z: -0.06 }), box(0.18, 0.32, 0.02, '#4a3220', { y: 0.2, z: 0.21 }), ball(0.06, '#cfcfcf', 0, { x: 0.12, y: 0.9, z: -0.06 }));
    case 'smokedeel':
      return dish(group(...Array.from({ length: 6 }, (_, k) => ball(0.035, '#8a4a1a', 0, { x: -0.15 + k * 0.06, y: 0.03, z: Math.sin(k) * 0.04 }))));
    case 'catgoulash':
      return group(cyl(0.17, 0.12, 0.11, '#3a3a3a', 14, { y: 0.055 }), cyl(0.155, 0.155, 0.01, '#a0401f', 14, { y: 0.105 }), ...[0, 1, 2].map((k) => box(0.05, 0.03, 0.05, '#e8dcc0', { x: Math.cos(k * 2) * 0.07, y: 0.115, z: Math.sin(k * 2) * 0.07 })));
    case 'amurkale':
      return dish(group(fishBody('#b08a4a', 2.2, 0.7), ...[-0.1, 0.1].map((z) => ball(0.06, '#2f7a3a', 0, { x: -0.1, y: 0.02, z }))));
    case 'pikeherb':
      return dish(group(fishBody('#c9a04a', 2.4, 0.6, { snout: true }), ...[0, 1, 2].map((k) => box(0.03, 0.01, 0.02, '#4f8a3a', { x: -0.05 + k * 0.05, y: 0.12 }))));
    case 'tenchbaked':
      return dish(fishBody('#c9963a', 1.7, 0.9));
    case 'fishsoup':
      return group(cyl(0.16, 0.1, 0.1, '#f2ece0', 14, { y: 0.05 }), cyl(0.145, 0.145, 0.01, '#d9a55a', 14, { y: 0.095 }), box(0.06, 0.015, 0.04, '#f2f2e0', { y: 0.105, x: 0.04 }), box(0.03, 0.015, 0.03, '#f07c1f', { y: 0.105, x: -0.05 }));
    case 'vegsoup':
      return group(cyl(0.16, 0.1, 0.1, '#f2ece0', 14, { y: 0.05 }), cyl(0.145, 0.145, 0.01, '#e07a2a', 14, { y: 0.095 }), box(0.04, 0.015, 0.04, '#2f7a3a', { y: 0.105, x: 0.05 }), box(0.03, 0.015, 0.03, '#f07c1f', { y: 0.105, x: -0.05, z: 0.03 }));
    case 'rabbitcarrot':
      return dish(group(ball(0.09, '#b0623a', 1, { y: 0.05 }).translateX(-0.03), ...[-0.1, 0, 0.1].map((z) => cone(0.025, 0.12, '#f07c1f', 5, { x: 0.12, y: 0.03, z, rz: Math.PI / 2 }))));
    // ---- game animals and what is made of them
    case 'haremeat':
      return group(cyl(0.16, 0.18, 0.08, '#a8443c', 8, { y: 0.04 }), cyl(0.13, 0.13, 0.082, '#cf6a62', 8, { x: 0.02, y: 0.041 }), cyl(0.03, 0.03, 0.085, '#f2e7d5', 6, { x: -0.06, y: 0.042 }));
    case 'pheasantmeat':
      return group(ball(0.13, '#e0a08a', 1, { y: 0.09 }).translateX(0.02), cyl(0.025, 0.02, 0.2, '#e8b8a0', 5, { x: -0.14, y: 0.08, z: 0.06, rz: 1.2 }), cyl(0.025, 0.02, 0.2, '#e8b8a0', 5, { x: -0.14, y: 0.08, z: -0.06, rz: 1.2 }));
    case 'venison':
      return group(box(0.38, 0.1, 0.26, '#8a2f2a', { y: 0.05 }), box(0.34, 0.012, 0.22, '#b0504a', { y: 0.1 }), box(0.06, 0.104, 0.27, '#f2e7d5', { x: 0.14, y: 0.05 }));
    case 'harefur':
      return group(box(0.42, 0.03, 0.3, '#a08a6a', { y: 0.015 }), box(0.1, 0.03, 0.06, '#8a745a', { x: 0.24, y: 0.015, z: -0.08, ry: 0.4 }), box(0.1, 0.03, 0.06, '#8a745a', { x: 0.24, y: 0.015, z: 0.08, ry: -0.4 }));
    case 'foxfur':
      return group(box(0.48, 0.035, 0.3, '#d9752a', { y: 0.017 }), box(0.3, 0.036, 0.14, '#f2ead8', { y: 0.019 }), cyl(0.06, 0.03, 0.4, '#d9752a', 6, { x: -0.42, y: 0.04, rz: Math.PI / 2 }), ball(0.05, '#f2ead8', 0, { x: -0.62, y: 0.04 }));
    case 'deerhide':
      return group(box(0.62, 0.03, 0.44, '#a5774a', { y: 0.015 }), ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.12, 0.03, 0.08, '#8a5f38', { x: sx * 0.33, y: 0.015, z: sz * 0.24, ry: sx * sz * 0.5 }))));
    case 'feather':
      return group(...[0, 1, 2].map((k) => group(box(0.04, 0.006, 0.32, '#b8743a', { x: k * 0.06 - 0.06, y: 0.01 + k * 0.006, ry: (k - 1) * 0.25 }), box(0.012, 0.008, 0.34, '#3a2a1a', { x: k * 0.06 - 0.06, y: 0.012 + k * 0.006, ry: (k - 1) * 0.25 }))));
    case 'furhat': {
      const dome = ball(0.15, '#c9692a', 1, { y: 0.05 });
      dome.scale.set(1, 0.8, 1);
      return group(dome, torus(0.15, 0.035, '#e3a46a', { y: 0.05, rx: Math.PI / 2 }), box(0.04, 0.13, 0.11, '#e3a46a', { x: -0.16, y: 0.0 }), box(0.04, 0.13, 0.11, '#e3a46a', { x: 0.16, y: 0.0 }));
    }
    case 'hidecoat':
      return group(
        box(0.2, 0.75, 0.09, '#8a5a35', { x: -0.11, y: 0.37 }),
        box(0.2, 0.75, 0.09, '#8a5a35', { x: 0.11, y: 0.37 }),
        box(0.1, 0.5, 0.09, '#8a5a35', { x: -0.27, y: 0.47, rz: -0.15 }),
        box(0.1, 0.5, 0.09, '#8a5a35', { x: 0.27, y: 0.47, rz: 0.15 }),
        torus(0.1, 0.035, '#d9b98a', { y: 0.76, rx: Math.PI / 2 }),
        ...[0.2, 0.4, 0.6].map((y) => box(0.03, 0.02, 0.02, '#e8dcc0', { y, z: 0.05 })),
      );
    case 'furgloves':
      return group(
        ...[-1, 1].map((sd) => {
          const palm = ball(0.07, '#a08a6a', 1, { x: sd * 0.1, y: 0.05 });
          palm.scale.set(0.9, 0.6, 1.4);
          return group(palm, cyl(0.06, 0.06, 0.06, '#e8dcc0', 8, { x: sd * 0.1, y: 0.05, z: -0.1, rx: Math.PI / 2 }));
        }),
      );
    case 'foxscarf':
      return group(torus(0.14, 0.04, '#d9752a', { y: 0.04, rx: Math.PI / 2 }), box(0.08, 0.04, 0.3, '#d9752a', { x: 0.1, y: 0.04, z: 0.25 }), box(0.082, 0.042, 0.06, '#f2ead8', { x: 0.1, y: 0.04, z: 0.42 }));
    case 'framepack':
      // wooden frame with a deerskin bag lashed on
      return group(
        ...[-0.16, 0.16].map((x) => cyl(0.018, 0.018, 0.62, '#7a5634', 5, { x, y: 0.31 })),
        ...[0.08, 0.5].map((y) => cyl(0.014, 0.014, 0.34, '#7a5634', 5, { y, rz: Math.PI / 2 })),
        box(0.3, 0.34, 0.16, '#8a6a46', { y: 0.32, z: 0.06 }),
        box(0.31, 0.1, 0.17, '#6e4628', { y: 0.46, z: 0.06 }),
        torus(0.06, 0.012, '#c9a46b', { y: 0.2, z: 0.15 }),
      );
    case 'ropebelt':
      return group(torus(0.2, 0.018, '#c9a46b', { y: 0.02, rx: Math.PI / 2 }), box(0.05, 0.03, 0.12, '#b8925a', { x: 0.2, y: 0.02, ry: 0.3 }));
    case 'leatherbelt':
      return group(torus(0.2, 0.022, '#6e4628', { y: 0.02, rx: Math.PI / 2 }), box(0.07, 0.05, 0.02, '#d9a62c', { z: 0.2, y: 0.02 }), box(0.04, 0.03, 0.025, '#3a2414', { z: 0.2, y: 0.02 }));
    case 'legbag':
    case 'deerlegbag': {
      const c = id === 'legbag' ? '#7a5a3a' : '#8a6a46';
      return group(
        box(0.18, 0.24, 0.07, c, { y: 0.12 }),
        box(0.185, 0.07, 0.075, '#5a3a1e', { y: 0.21, z: 0.003 }),
        ...[0.06, 0.2].map((y) => box(0.3, 0.025, 0.02, '#3a2414', { y, z: -0.04 })),
        box(0.03, 0.03, 0.01, '#c9a227', { y: 0.18, z: 0.04 }),
      );
    }
    case 'clothpocket':
      return group(box(0.14, 0.12, 0.05, '#b9a27a', { y: 0.06 }), box(0.145, 0.04, 0.055, '#a9926a', { y: 0.11 }));
    case 'pocket':
      return group(box(0.16, 0.14, 0.06, '#a08a6a', { y: 0.07 }), box(0.165, 0.05, 0.065, '#e8dcc0', { y: 0.13 }), box(0.025, 0.025, 0.01, '#c9a227', { y: 0.1, z: 0.035 }));
    case 'bigpouch':
      return group(box(0.26, 0.2, 0.1, '#8a6a46', { y: 0.1 }), box(0.265, 0.07, 0.105, '#6e4628', { y: 0.18 }), ...[-0.07, 0.07].map((x) => box(0.03, 0.03, 0.01, '#c9a227', { x, y: 0.15, z: 0.055 })));
    case 'pouch':
    case 'pouch762':
    case 'pouchshell': {
      // one per gun (round 20): brown = pistol, olive = rifle, red-brown = shells; a cartridge tip shows the kind
      const c = id === 'pouch762' ? ['#5a6a3a', '#3e4a26'] : id === 'pouchshell' ? ['#7a3a2e', '#552520'] : ['#7a5a3a', '#5a3a1e'];
      const tip = id === 'pouchshell' ? cyl(0.022, 0.022, 0.05, '#c23b2f', 8, { y: 0.2 }) : id === 'pouch762' ? cyl(0.01, 0.008, 0.08, '#c9a227', 6, { y: 0.21 }) : cyl(0.011, 0.011, 0.04, '#c9a227', 6, { y: 0.19 });
      return group(box(0.2, 0.16, 0.08, c[0], { y: 0.08 }), box(0.21, 0.06, 0.085, c[1], { y: 0.15, z: 0.005 }), box(0.03, 0.03, 0.01, '#c9a227', { y: 0.12, z: 0.045 }), tip);
    }
    case 'bandolier':
      return group(torus(0.22, 0.025, '#5a3d27', { y: 0.02, rx: Math.PI / 2 }), ...Array.from({ length: 9 }, (_, k) => cyl(0.018, 0.018, 0.07, '#c23b2f', 6, { x: Math.cos(k * 0.35 - 1.4) * 0.22, y: 0.04, z: Math.sin(k * 0.35 - 1.4) * 0.22 })));
    case 'harestew':
      return group(cyl(0.17, 0.12, 0.11, '#3a3a3a', 14, { y: 0.055 }), cyl(0.155, 0.155, 0.01, '#9a4a2a', 14, { y: 0.105 }), ...[0, 1, 2].map((k) => box(0.05, 0.03, 0.04, '#f07c1f', { x: Math.cos(k * 2.1) * 0.08, y: 0.115, z: Math.sin(k * 2.1) * 0.08 })));
    case 'roastpheasant':
      return dish(group(ball(0.11, '#c98a3a', 1, { y: 0.07 }), ...[-0.12, 0.12].map((z) => ball(0.045, '#c8302a', 0, { x: 0.12, y: 0.04, z }))));
    case 'pheasantsoup':
      return group(cyl(0.16, 0.1, 0.1, '#f2ece0', 14, { y: 0.05 }), cyl(0.145, 0.145, 0.01, '#e0b860', 14, { y: 0.095 }), box(0.03, 0.015, 0.03, '#f07c1f', { y: 0.105, x: 0.05 }), box(0.06, 0.006, 0.01, '#4f8a3a', { y: 0.103, x: -0.04 }));
    case 'venisonsteak':
      return dish(group(box(0.22, 0.05, 0.14, '#6a2a24', { y: 0.03 }), ...[0, 1, 2, 3].map((k) => ball(0.018, '#c8302a', 0, { x: -0.06 + k * 0.04, y: 0.065, z: 0.02 }))), '#7a1f2a');
    case 'venisongoulash':
      return group(cyl(0.17, 0.12, 0.11, '#3a3a3a', 14, { y: 0.055 }), cyl(0.155, 0.155, 0.01, '#8a3a1f', 14, { y: 0.105 }), ...[0, 1, 2, 3].map((k) => box(0.045, 0.035, 0.045, '#5a2018', { x: Math.cos(k * 1.6) * 0.08, y: 0.115, z: Math.sin(k * 1.6) * 0.08 })));
    // ---- pictures for recipes that are upgrades / tools rather than items
    case 'autowater':
      return group(cyl(0.07, 0.07, 0.28, '#bfe3ea', 10, { y: 0.16 }), cyl(0.04, 0.04, 0.04, '#d6dbe0', 8, { y: 0.32 }), cyl(0.012, 0.008, 0.12, '#9aa3a9', 5, { y: 0.0, z: 0.04, rx: 0.6 }), box(0.04, 0.3, 0.02, '#8a6a46', { y: 0.16, z: -0.08 }));
    case 'hayrack':
      return group(
        ...Array.from({ length: 6 }, (_, k) => cyl(0.012, 0.012, 0.3, '#6d6f73', 4, { x: -0.2 + k * 0.08, y: 0.15, z: 0.05, rx: 0.35 })),
        box(0.5, 0.04, 0.04, '#8a6a46', { y: 0.02 }),
        box(0.5, 0.04, 0.04, '#8a6a46', { y: 0.3, z: 0.1 }),
        box(0.4, 0.12, 0.12, '#cdb35a', { y: 0.2, z: 0.02 }),
      );
    case 'smoker':
      return group(
        cyl(0.08, 0.08, 0.24, '#9aa3a9', 10, { y: 0.12 }),
        cone(0.08, 0.09, '#9aa3a9', 10, { y: 0.285 }),
        cyl(0.015, 0.02, 0.06, '#7d868c', 6, { y: 0.35, z: 0.02, rx: 0.5 }),
        box(0.12, 0.2, 0.06, '#8a5a35', { x: -0.13, y: 0.12 }),
        ball(0.05, '#d9d9d9', 0, { y: 0.42, z: 0.05 }),
      );
    // ---- fish parts and what is made of them
    case 'fillet':
      return group(box(0.3, 0.04, 0.14, '#f0b8a0', { y: 0.02 }), box(0.26, 0.012, 0.1, '#f7d2c0', { y: 0.045 }), ...[-0.08, 0, 0.08].map((x) => box(0.008, 0.013, 0.1, '#e8a088', { x, y: 0.046, ry: 0.4 })));
    case 'fishscale':
      return group(...Array.from({ length: 9 }, (_, k) => cyl(0.045, 0.045, 0.008, k % 2 ? '#c8d8d0' : '#a8b8b0', 8, { x: ((k % 3) - 1) * 0.07, y: 0.006 + (k % 2) * 0.004, z: (Math.floor(k / 3) - 1) * 0.07 })));
    case 'fishskin':
      return group(box(0.42, 0.02, 0.12, '#4a4f3a', { y: 0.01 }), box(0.4, 0.022, 0.05, '#c9c4a0', { y: 0.011, z: 0.04 }), cone(0.06, 0.1, '#4a4f3a', 4, { x: -0.25, y: 0.01, rz: -Math.PI / 2 }));
    case 'fishbone':
      return group(
        box(0.36, 0.015, 0.015, '#e8e4d8', { y: 0.01 }),
        ...Array.from({ length: 7 }, (_, k) => box(0.01, 0.012, 0.12, '#e8e4d8', { x: -0.14 + k * 0.045, y: 0.01, ry: 0.35 })),
        ball(0.04, '#e8e4d8', 0, { x: 0.2, y: 0.03 }),
      );
    case 'scalevest':
      return group(
        box(0.18, 0.5, 0.08, '#6f7d74', { x: -0.13, y: 0.25 }),
        box(0.18, 0.5, 0.08, '#6f7d74', { x: 0.13, y: 0.25 }),
        box(0.08, 0.14, 0.08, '#6f7d74', { x: -0.17, y: 0.56 }),
        box(0.08, 0.14, 0.08, '#6f7d74', { x: 0.17, y: 0.56 }),
        ...Array.from({ length: 12 }, (_, k) => cyl(0.035, 0.035, 0.01, '#b8c8c0', 6, { x: (k % 2 ? 0.13 : -0.13) + ((k >> 1) % 2 ? 0.04 : -0.04), y: 0.08 + Math.floor(k / 4) * 0.14, z: 0.045, rx: Math.PI / 2 })),
      );
    case 'eelbelt':
      return group(torus(0.2, 0.016, '#3f4a2e', { y: 0.02, rx: Math.PI / 2 }), box(0.05, 0.035, 0.02, '#9aa3a9', { z: 0.2, y: 0.02 }));
    case 'fishpocket':
      return group(box(0.16, 0.14, 0.06, '#4a4f3a', { y: 0.07 }), box(0.165, 0.05, 0.065, '#c9c4a0', { y: 0.13 }), box(0.025, 0.025, 0.01, '#9aa3a9', { y: 0.1, z: 0.035 }));
    case 'fishcakes':
      return dish(group(...[[-0.07, -0.04], [0.07, -0.03], [0, 0.07]].map(([x, z]) => cyl(0.06, 0.065, 0.035, '#b8803a', 8, { x, y: 0.02, z }))));
    case 'rod':
      return group(
        cyl(0.012, 0.02, 1.1, '#6e4b2c', 5, { y: 0.03, rz: Math.PI / 2 }),
        // reel on the side of the rod, not on top
        cyl(0.04, 0.04, 0.035, '#2e3236', 10, { x: -0.38, y: 0.04, z: 0.05, rx: Math.PI / 2 }),
        box(0.012, 0.012, 0.05, '#9aa3a9', { x: -0.38, y: 0.04, z: 0.085 }),
        ball(0.03, '#e0302a', 0, { x: 0.58, y: 0.0 }),
        cyl(0.002, 0.002, 0.3, '#e8e0cf', 3, { x: 0.56, y: 0.15 }),
      );
    // ---- round 18 game: boar, mallard, badger, stag
    case 'boarmeat':
      return group(box(0.36, 0.12, 0.26, '#7a2a2a', { y: 0.06 }), box(0.32, 0.03, 0.22, '#f2ead0', { y: 0.125 }), box(0.06, 0.124, 0.27, '#f2e7d5', { x: -0.13, y: 0.06 }));
    case 'boarhide':
      return group(box(0.6, 0.04, 0.42, '#3d3229', { y: 0.02 }), ...Array.from({ length: 6 }, (_, k) => box(0.03, 0.05, 0.36, '#241c16', { x: -0.2 + k * 0.08, y: 0.03 })), ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.12, 0.04, 0.08, '#2e251e', { x: sx * 0.32, y: 0.02, z: sz * 0.23, ry: sx * sz * 0.5 }))));
    case 'tusk':
      return group(...[-0.05, 0.05].map((x, i) => cone(0.025, 0.2, '#f2ecdc', 6, { x, y: 0.03, z: i * 0.03, rx: Math.PI / 2 - 0.5, rz: (i - 0.5) * 0.6 })));
    case 'lard':
      return group(box(0.22, 0.1, 0.16, '#f2ead0', { y: 0.05 }), box(0.23, 0.012, 0.17, '#d9cfb0', { y: 0.1 }), box(0.05, 0.1, 0.17, '#e8dcc0', { x: 0.08, y: 0.05 }));
    case 'duckmeat':
      return group(ball(0.11, '#d8907a', 1, { y: 0.08 }).translateX(0.02), cyl(0.022, 0.018, 0.16, '#e0a890', 5, { x: -0.12, y: 0.07, z: 0.05, rz: 1.2 }), cyl(0.022, 0.018, 0.16, '#e0a890', 5, { x: -0.12, y: 0.07, z: -0.05, rz: 1.2 }));
    case 'down':
      return group(...[[0, 0], [0.08, 0.04], [-0.07, 0.05], [0.02, -0.07]].map(([x, z], k) => ball(0.06 - k * 0.006, '#eeeae2', 1, { x, y: 0.05 + k * 0.01, z })));
    case 'badgerfur':
      return group(box(0.46, 0.04, 0.3, '#8a8680', { y: 0.02 }), box(0.46, 0.042, 0.06, '#1a1a1a', { y: 0.022, z: -0.06 }), box(0.46, 0.042, 0.06, '#1a1a1a', { y: 0.022, z: 0.06 }), box(0.12, 0.044, 0.04, '#f2f0ea', { x: 0.24, y: 0.024 }));
    case 'staghide':
      return group(box(0.72, 0.035, 0.5, '#7a4a2e', { y: 0.017 }), box(0.3, 0.037, 0.2, '#d8c4a0', { x: -0.22, y: 0.019 }), ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.14, 0.035, 0.09, '#5a3520', { x: sx * 0.38, y: 0.017, z: sz * 0.28, ry: sx * sz * 0.5 }))));
    case 'antler':
      return group(cyl(0.02, 0.028, 0.5, '#d9c9a8', 5, { y: 0.03, rz: Math.PI / 2 }), ...[-0.15, 0, 0.15].map((x, i) => cyl(0.01, 0.016, 0.16 - i * 0.02, '#d9c9a8', 4, { x, y: 0.03, z: 0.08, rx: Math.PI / 2 - 0.3 })));
    case 'boarroast':
      return dish(group(box(0.2, 0.09, 0.14, '#6a2a1f', { y: 0.045 }), box(0.18, 0.02, 0.12, '#8a4a2a', { y: 0.095 }), ...[-0.12, 0.12].map((x) => cyl(0.05, 0.05, 0.03, '#e8e0a0', 8, { x, y: 0.015, z: 0.08 }))), '#7a4a1f');
    case 'duckroast':
      return dish(group(ball(0.1, '#c97a3a', 1, { y: 0.06 }), ...[-0.12, 0.12].map((z) => ball(0.04, '#d0a020', 0, { x: 0.12, y: 0.04, z }))));
    case 'claw':
      // three dark curved fox claws
      return group(...[-0.06, 0, 0.06].map((x, i) => cone(0.022, 0.11, '#3a3430', 5, { x, y: 0.03, z: i * 0.02, rx: Math.PI / 2 - 0.4, ry: i * 0.3 })));
    case 'fang':
      return group(cone(0.03, 0.14, '#f2ecdc', 6, { y: 0.03, rx: Math.PI / 2, rz: 0.2 }), box(0.05, 0.03, 0.04, '#e0d6c0', { y: 0.03, z: -0.07 }));
    case 'sinew':
      // a bundle of pale sinew strands tied with a string
      return group(...[-0.02, 0, 0.02].map((x, i) => cyl(0.012, 0.012, 0.36, '#d8c49a', 5, { x, y: 0.02 + i * 0.012, rz: Math.PI / 2, ry: 0.15 * (i - 1) })), cyl(0.02, 0.02, 0.03, '#8a5a35', 6, { y: 0.03, rz: Math.PI / 2 }));
    case 'huntcharm':
      return group(
        cyl(0.004, 0.004, 0.3, '#d8c49a', 4, { y: 0.01, rz: Math.PI / 2 }),
        cone(0.02, 0.1, '#f2ecdc', 6, { y: 0.03, z: 0.04, rx: Math.PI / 2 }),
        cone(0.014, 0.07, '#3a3430', 5, { x: -0.06, y: 0.025, z: 0.03, rx: Math.PI / 2 }),
        cone(0.014, 0.07, '#3a3430', 5, { x: 0.06, y: 0.025, z: 0.03, rx: Math.PI / 2 }),
        box(0.02, 0.005, 0.12, '#b8743a', { x: 0.1, y: 0.01, ry: 0.5 }),
      );
    // ---- round 18: refined materials, packs, modules
    case 'ironstrip':
      return group(...[0, 1, 2].map((k) => box(0.36, 0.015, 0.05, '#8a9096', { y: 0.01 + k * 0.016, z: (k - 1) * 0.02, ry: (k - 1) * 0.15 })));
    case 'tanned':
      return group(box(0.46, 0.025, 0.32, '#9a6a3a', { y: 0.013 }), box(0.4, 0.027, 0.26, '#b07a45', { y: 0.015 }), cyl(0.04, 0.04, 0.3, '#8a5a2a', 8, { x: 0.25, y: 0.04, rx: Math.PI / 2 }));
    case 'cord':
      return group(torus(0.1, 0.018, '#c9a46b', { y: 0.02, rx: Math.PI / 2 }), torus(0.075, 0.016, '#d8c49a', { y: 0.05, rx: Math.PI / 2 }));
    case 'boneplate':
      return group(...[0, 1, 2].map((k) => box(0.12, 0.012, 0.16, k % 2 ? '#e0d6bc' : '#efe6d0', { x: (k - 1) * 0.13, y: 0.008 + k * 0.004, ry: (k - 1) * 0.2 })));
    case 'padding':
      return group(box(0.36, 0.06, 0.26, '#e8e4dc', { y: 0.03 }), ...[-0.1, 0, 0.1].map((x) => box(0.006, 0.062, 0.26, '#b9a27a', { x, y: 0.031 })));
    case 'huntpack':
    case 'badgerpack':
    case 'stagpack': {
      const c = id === 'huntpack' ? '#9a5a2a' : id === 'badgerpack' ? '#6a6660' : '#7a4a2e';
      const g = group(box(0.34, 0.44, 0.18, c, { y: 0.22 }), box(0.35, 0.12, 0.19, '#4a3220', { y: 0.4 }), box(0.2, 0.14, 0.06, c, { y: 0.16, z: 0.12 }));
      if (id !== 'huntpack') for (const sd of [-1, 1]) g.add(cyl(0.015, 0.015, 0.6, id === 'stagpack' ? '#d9c9a8' : '#7a5634', 6, { x: sd * 0.17, y: 0.3, z: -0.1 }));
      if (id === 'stagpack') g.add(cyl(0.012, 0.012, 0.36, '#d9c9a8', 5, { y: 0.6, z: -0.1, rz: Math.PI / 2 }));
      return g;
    }
    case 'duckpouch':
      return group(box(0.14, 0.12, 0.06, '#8a8478', { y: 0.06 }), box(0.145, 0.04, 0.065, '#2f4fa0', { y: 0.11 }));
    case 'badgerpouch':
      return group(box(0.2, 0.17, 0.08, '#8a8680', { y: 0.085 }), box(0.205, 0.05, 0.085, '#1a1a1a', { y: 0.15 }), box(0.04, 0.17, 0.082, '#f2f0ea', { y: 0.085 }));
    case 'boarpack':
      return group(box(0.28, 0.22, 0.12, '#3d3229', { y: 0.11 }), box(0.285, 0.06, 0.125, '#8a9096', { y: 0.19 }), box(0.03, 0.03, 0.01, '#d9a62c', { y: 0.15, z: 0.065 }));
    case 'bigammo':
    case 'bigammo762':
    case 'bigammoshell': {
      const c = id === 'bigammo762' ? '#4a5530' : id === 'bigammoshell' ? '#6a2e26' : '#5a3d27';
      const tc = id === 'bigammoshell' ? '#c23b2f' : '#c9a227';
      return group(box(0.22, 0.14, 0.08, c, { y: 0.07 }), box(0.225, 0.04, 0.085, '#8a9096', { y: 0.13 }), ...[-0.06, 0, 0.06].map((x) => cyl(0.012, 0.012, 0.05, tc, 6, { x, y: 0.17 })));
    }
    case 'stagbelt':
      return group(torus(0.2, 0.02, '#7a4a2e', { y: 0.02, rx: Math.PI / 2 }), box(0.06, 0.04, 0.025, '#d9c9a8', { z: 0.2, y: 0.02 }));
    case 'badgerlegbag':
      return group(box(0.2, 0.26, 0.08, '#6a6660', { y: 0.13 }), box(0.205, 0.07, 0.085, '#1a1a1a', { y: 0.22 }), torus(0.13, 0.008, '#3a2414', { y: 0.1, rx: Math.PI / 2 }));
    case 'trap':
      return group(
        cyl(0.2, 0.2, 0.02, '#5a5f63', 10, { y: 0.01 }),
        box(0.06, 0.03, 0.06, '#b8322a', { y: 0.025 }),
        box(0.34, 0.012, 0.05, '#7d8287', { y: 0.02, z: -0.12 }),
        box(0.34, 0.012, 0.05, '#7d8287', { y: 0.02, z: 0.12 }),
      );
    default:
      return box(0.3, 0.3, 0.3, '#ff00ff', { y: 0.15 });
  }
}
