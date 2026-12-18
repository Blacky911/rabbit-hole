// Low-poly world models for items lying on the ground / held in hand.
import * as THREE from 'three';
import { box, cyl, group } from './lowpoly';

export function itemModel(id: string): THREE.Object3D {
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
    default:
      return box(0.3, 0.3, 0.3, '#ff00ff', { y: 0.15 });
  }
}
