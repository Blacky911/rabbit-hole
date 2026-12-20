// Dev preview of the player model: http://localhost:5173/preview/player.html
// Query: ?view=front|side|back|face|faceSide|q (3/4) ?yaw=<rad> (camera orbit angle, overrides view)
//        ?walk=0..1 (walk amount) ?t=<s> (pre-advance) ?weapon=pistol|axe|... ?pose=gun|melee ?rot=1 (turntable)
import * as THREE from 'three';
import { Player } from '../entities/player';
import { holdWeapon, swingStyle, weaponModel, WEAPONS, type WeaponId } from '../game/weapons';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const view = q.get('view') ?? 'front';
const walk = num('walk', 0);
const rotate = q.get('rot') === '1';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe3ee');
scene.add(new THREE.HemisphereLight('#cfe8ff', '#56703f', 0.9));
const sun = new THREE.DirectionalLight('#ffe9c4', 2.4);
sun.position.set(3, 7, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 30 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight('#dfe9ff', 1.0);
fill.position.set(-3, 4, -6);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#7fa05a', roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const player = new Player();
player.pos.set(0, 0, 0);
player.root.position.set(0, 0, 0);
player.yaw = 0;
player.body.rotation.y = 0;
scene.add(player.root);
const wid = q.get('weapon') as WeaponId | null;
if (wid && WEAPONS[wid]) {
  const m = weaponModel(wid);
  const def = WEAPONS[wid];
  holdWeapon(m, wid);
  player.swingStyle = swingStyle(wid);
  if (q.has('swing')) player.swing = Number(q.get('swing'));
  player.rightHand.add(m);
  player.pose = def.kind === 'melee' ? 'melee' : 'gun';
}
if (q.get('gear')) player.setGear(Object.fromEntries(q.get('gear')!.split(',').map((kv) => kv.split(':'))));
if (q.get('pose')) player.pose = q.get('pose') as Player['pose'];
(window as unknown as { __player: Player }).__player = player;

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.02, 100);
const views: Record<string, { yaw: number; y: number; dist: number; ty: number }> = {
  front: { yaw: 0, y: 0.95, dist: 4.2, ty: 0.85 },
  q: { yaw: 0.7, y: 1.0, dist: 4.2, ty: 0.85 },
  side: { yaw: Math.PI / 2, y: 0.95, dist: 4.2, ty: 0.85 },
  back: { yaw: Math.PI, y: 0.95, dist: 4.2, ty: 0.85 },
  face: { yaw: 0, y: 1.58, dist: 0.85, ty: 1.55 },
  faceQ: { yaw: 0.6, y: 1.6, dist: 0.85, ty: 1.55 },
  faceSide: { yaw: Math.PI / 2, y: 1.58, dist: 0.85, ty: 1.55 },
  faceBack: { yaw: Math.PI * 0.8, y: 1.62, dist: 1.1, ty: 1.45 },
  torso: { yaw: 0, y: 1.25, dist: 1.6, ty: 1.2 },
  torsoBack: { yaw: Math.PI, y: 1.25, dist: 1.6, ty: 1.2 },
  hipsQ: { yaw: 2.4, y: 1.0, dist: 2.2, ty: 0.9 },
  game: { yaw: 0.5, y: 4.5, dist: 7, ty: 0.9 },
};
const v = views[view] ?? views.front;
let camYaw = num('yaw', v.yaw);

const P = player as unknown as { animate(dt: number, amt: number): void };
let t = num('t', 0);
for (let s = 0; s < t; s += 1 / 60) P.animate(1 / 60, walk);
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (q.get('freeze') !== '1') P.animate(dt, walk);
  if (rotate) camYaw += dt * 0.6;
  const hd = Math.sqrt(Math.max(0, v.dist * v.dist - (v.y - v.ty) ** 2));
  camera.position.set(Math.sin(camYaw) * hd, v.y, Math.cos(camYaw) * hd);
  camera.lookAt(0, v.ty, 0);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
