// Inventory icons rendered once from the same low-poly models used in the world.
// One small offscreen renderer; results cached as data URLs.
import * as THREE from 'three';
import { ITEMS } from '../data/items';
import { itemModel } from '../world/itemModels';
import { weaponModel, type WeaponId } from '../game/weapons';

const SIZE = 96;
const cache = new Map<string, string>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let cam: THREE.PerspectiveCamera;

function setup(): void {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 4, 3);
  scene.add(key);
  cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
}

/** Data URL of a transparent icon for an inventory item (null if WebGL is unavailable). */
export function itemIcon(id: string): string | null {
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  try {
    if (!renderer) setup();
    const obj = id.startsWith('w:') ? weaponModel(id.slice(2) as WeaponId) : itemModel(id);
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2 || 0.3;
    obj.position.sub(c);
    scene.add(obj);
    // 3/4 view from the front-right and above
    const d = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.92;
    cam.position.set(d * 0.55, d * 0.6, d * 0.6);
    cam.lookAt(0, 0, 0);
    renderer!.render(scene, cam);
    const url = renderer!.domElement.toDataURL('image/png');
    scene.remove(obj);
    cache.set(id, url);
    return url;
  } catch {
    cache.set(id, '');
    return null;
  }
}

/** Icon element for an item: rendered picture on a soft tinted tile (falls back to the glyph). */
export function iconEl(id: string, parent: HTMLElement, tag: 'div' | 'span' = 'div'): HTMLElement {
  const el = document.createElement(tag);
  el.className = 'ic';
  const url = itemIcon(id);
  const d = ITEMS[id];
  if (url) {
    el.classList.add('pic');
    el.style.backgroundImage = `url(${url})`;
    if (d) el.style.backgroundColor = d.color + '40';
  } else if (d) {
    el.textContent = d.glyph;
    el.style.background = d.color;
  }
  parent.appendChild(el);
  return el;
}
