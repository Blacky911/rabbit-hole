// Night sky: a moon and stars that fade in at dusk and out at dawn (hidden by heavy clouds / rain / snow).
// The group follows the camera so they always sit "at infinity", just inside the sky dome.
import * as THREE from 'three';

const R = 260;
/** where the moon hangs: east-south-east, low (the camera can only look a little above the horizon) */
const MOON_AZ = 0.42;
const MOON_EL = THREE.MathUtils.degToRad(17);
export const MOON_DIR = new THREE.Vector3(Math.cos(MOON_AZ) * Math.cos(MOON_EL), Math.sin(MOON_EL), Math.sin(MOON_AZ) * Math.cos(MOON_EL)).normalize();

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dotTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const cx = cv.getContext('2d')!;
  const gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = gr;
  cx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(cv);
}

function moonTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const cx = cv.getContext('2d')!;
  const c = S / 2;
  const r = S * 0.46;
  const gr = cx.createRadialGradient(c - r * 0.25, c - r * 0.25, r * 0.1, c, c, r);
  gr.addColorStop(0, '#fffdf2');
  gr.addColorStop(0.75, '#eae6d6');
  gr.addColorStop(1, '#c9c6bb');
  cx.fillStyle = gr;
  cx.beginPath();
  cx.arc(c, c, r, 0, Math.PI * 2);
  cx.fill();
  // maria and craters
  const rr = rng(11);
  cx.fillStyle = 'rgba(150,150,145,0.35)';
  for (const [x, y, s] of [
    [-0.25, -0.15, 0.28],
    [0.15, -0.3, 0.2],
    [0.05, 0.1, 0.22],
    [-0.35, 0.3, 0.14],
  ]) {
    cx.beginPath();
    cx.ellipse(c + x * r, c + y * r, s * r, s * r * 0.8, rr() * 3, 0, Math.PI * 2);
    cx.fill();
  }
  cx.fillStyle = 'rgba(130,130,125,0.35)';
  for (let i = 0; i < 9; i++) {
    const a = rr() * Math.PI * 2;
    const d = Math.sqrt(rr()) * r * 0.8;
    cx.beginPath();
    cx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 2 + rr() * 5, 0, Math.PI * 2);
    cx.fill();
  }
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

function glowTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const cx = cv.getContext('2d')!;
  const gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(220,230,255,0.55)');
  gr.addColorStop(0.35, 'rgba(200,215,255,0.18)');
  gr.addColorStop(1, 'rgba(200,215,255,0)');
  cx.fillStyle = gr;
  cx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

export class NightSky {
  readonly group = new THREE.Group();
  private moon: THREE.Sprite;
  private glow: THREE.Sprite;
  private starMats: THREE.PointsMaterial[] = [];
  private t = 0;
  /** last visibility (tests) */
  stars = 0;
  moonA = 0;

  constructor(scene: THREE.Scene) {
    const r = rng(77);
    const dot = dotTexture();
    // two layers: many faint stars and a few bright ones
    for (const [n, size, op] of [
      [650, 1.5, 0.75],
      [90, 2.8, 1],
    ] as const) {
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const az = r() * Math.PI * 2;
        // more stars higher up, none right at the horizon
        const el = Math.asin(0.06 + r() * 0.94);
        pos[i * 3] = Math.cos(az) * Math.cos(el) * R;
        pos[i * 3 + 1] = Math.sin(el) * R;
        pos[i * 3 + 2] = Math.sin(az) * Math.cos(el) * R;
        const tint = r();
        col[i * 3] = tint < 0.15 ? 1 : 0.85 + r() * 0.15;
        col[i * 3 + 1] = 0.88 + r() * 0.12;
        col[i * 3 + 2] = tint > 0.8 ? 1 : 0.85 + r() * 0.15;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, map: dot, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
      m.userData.base = op;
      this.starMats.push(m);
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      p.renderOrder = -0.5;
      this.group.add(p);
    }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.glow.scale.setScalar(52);
    this.glow.position.copy(MOON_DIR).multiplyScalar(R + 2);
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.moon.scale.setScalar(13);
    this.moon.position.copy(MOON_DIR).multiplyScalar(R);
    this.moon.renderOrder = -0.4;
    this.glow.renderOrder = -0.45;
    this.group.add(this.glow, this.moon);
    this.group.visible = false;
    scene.add(this.group);
  }

  /**
   * dark 0..1 (dusk → night), clear 0..1 (1 = cloudless dry sky)
   */
  update(dt: number, camPos: THREE.Vector3, dark: number, clear: number): void {
    this.t += dt;
    this.group.position.copy(camPos);
    this.stars = THREE.MathUtils.clamp(dark * dark * clear, 0, 1);
    this.moonA = THREE.MathUtils.clamp(dark * (0.15 + 0.85 * clear), 0, 1);
    this.group.visible = this.stars > 0.01 || this.moonA > 0.01;
    if (!this.group.visible) return;
    this.starMats.forEach((m, i) => (m.opacity = this.stars * m.userData.base * (0.9 + 0.1 * Math.sin(this.t * (1.3 + i) + i))));
    this.moon.material.opacity = this.moonA;
    this.glow.material.opacity = this.moonA * clear;
  }
}
