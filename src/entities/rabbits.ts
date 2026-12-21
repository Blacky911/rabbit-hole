// Thin adapter between game logic and the rabbit model module.
// Until the full model lands this renders a simple placeholder rabbit with the same interface.
import * as THREE from 'three';
import type { BreedId } from '../data/breeds';
import { ball, box } from '../world/lowpoly';
import { BREED_LOOK, createRabbit } from './rabbitModel';

export type RabbitAction = 'lunge' | 'stomp' | 'roar' | 'hit' | 'die';

export interface RabbitVisual {
  root: THREE.Group;
  update(dt: number, s: { speed: number; eating?: boolean }): void;
  setGrowth(g: number): void;
  setMutation(m: number): void;
  play(a: RabbitAction): void;
  hitMeshes: THREE.Mesh[];
  parts: { body: THREE.Object3D; head: THREE.Object3D; earL: THREE.Object3D; earR: THREE.Object3D; haunchL: THREE.Object3D; haunchR: THREE.Object3D };
  radius(): number;
}

const FUR: Record<BreedId, string> = { nzw: '#f4f4f0', cal: '#f4f4f0', bo: '#8a7f72', mb: '#7f8ea3', cs: '#f4f4f0', hyla: '#f4f4f0', bf: '#d38a45', vb: '#5b687c', ca: '#fbfbf8' };

function placeholder(breed: BreedId): RabbitVisual {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const body = ball(0.2, FUR[breed], 1, { y: 0.16 });
  body.scale.set(0.8, 0.75, 1.15);
  const head = ball(0.11, FUR[breed], 1, { y: 0.27, z: 0.2 });
  const earL = box(0.05, 0.18, 0.02, FUR[breed], { x: -0.04, y: 0.42, z: 0.18 });
  const earR = box(0.05, 0.18, 0.02, FUR[breed], { x: 0.04, y: 0.42, z: 0.18 });
  inner.add(body, head, earL, earR);
  let t = 0;
  let growth = 1;
  let mut = 0;
  const apply = () => inner.scale.setScalar(growth * (1 + mut * 1.6));
  return {
    root,
    update(dt, s) {
      t += dt;
      inner.position.y = s.speed > 0 ? Math.abs(Math.sin(t * 10)) * 0.08 * s.speed : 0;
      head.position.y = s.eating ? 0.2 + Math.sin(t * 12) * 0.01 : 0.27;
    },
    setGrowth(g) {
      growth = g;
      apply();
    },
    setMutation(m) {
      mut = m;
      apply();
    },
    play() {},
    hitMeshes: [body, head],
    parts: { body, head, earL, earR, haunchL: body, haunchR: body },
    radius: () => 0.25 * growth * (1 + mut * 1.6),
  };
}

export function makeRabbit(breed: BreedId, seed?: number): RabbitVisual {
  return createRabbit(breed, seed);
}

/** Simple fallback model (kept for debugging / low-end). */
export const placeholderRabbit = placeholder;

export const SWATCH = Object.fromEntries(Object.entries(BREED_LOOK).map(([k, v]) => [k, v.swatch])) as Record<BreedId, string>;
void FUR;
