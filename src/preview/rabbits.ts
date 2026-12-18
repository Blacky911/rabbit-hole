// Dev preview of all rabbit breeds: http://localhost:5173/preview/rabbits.html
// Query: ?m=0.5 (mutation row value) ?action=roar (loop action) ?focus=cs (one breed close-up)
//        ?solo=mutant|adult|kit (with focus) ?view=top ?speed=1 (hop) ?eat=1 (nibble) ?rot=0 (no turntable) ?yaw=0.6 (fixed yaw) ?t=2 (pre-advance seconds) ?freeze=1
import * as THREE from 'three';
import { BREED_LOOK, createRabbit, type BreedId, type RabbitAction, type RabbitRig } from '../entities/rabbitModel';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const mutRow = num('m', 1);
const action = q.get('action') as RabbitAction | null;
const focus = q.get('focus') as BreedId | null;
const speed = num('speed', 0);
const eating = q.get('eat') === '1';
const rotate = q.get('rot') !== '0';
const fixedYaw = num('yaw', 0.5);
const freeze = q.get('freeze') === '1'; // stop time after the ?t= pre-advance (for screenshots)

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe3ee');
scene.add(new THREE.HemisphereLight('#cfe8ff', '#56703f', 0.85));
const sun = new THREE.DirectionalLight('#ffe9c4', 2.6);
sun.position.set(4, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 30 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#7fa05a', roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
const breeds = Object.keys(BREED_LOOK) as BreedId[];

interface Entry { rig: RabbitRig; label: HTMLDivElement; top: number }
const entries: Entry[] = [];
(window as unknown as { __rabbits: Entry[] }).__rabbits = entries; // debug / automated checks

function add(breed: BreedId, x: number, z: number, growth: number, m: number, tag: string): void {
  const rig = createRabbit(breed, entries.length + 1);
  rig.setGrowth(growth);
  rig.setMutation(m);
  rig.root.position.set(x, 0, z);
  scene.add(rig.root);
  const label = document.createElement('div');
  label.className = 'lbl';
  const L = BREED_LOOK[breed];
  label.innerHTML = `<i style="background:${L.swatch}"></i>${L.nameCs}<br><small>${L.nameEn} · ${tag}</small>`;
  document.body.appendChild(label);
  entries.push({ rig, label, top: -0.06 });
}

const solo = q.get('solo'); // 'mutant' | 'adult' | 'kit' – single rabbit close-up (with focus=)
if (focus && solo) {
  const g = solo === 'kit' ? 0.55 : 1;
  const m = solo === 'mutant' ? mutRow : 0;
  add(focus, 0, 0, g, m, solo);
  const s = (solo === 'mutant' ? 1 + 1.6 * m : g) * (focus === 'bo' ? 1.35 : focus === 'mb' ? 1.2 : 1);
  if (q.get('view') === 'top') camera.position.set(0.01, 1.3 * s, 0.25 * s);
  else camera.position.set(0, 0.32 * s, 1.25 * s);
  camera.lookAt(0, 0.15 * s, 0);
} else if (focus) {
  add(focus, -0.75, 0.6, 0.55, 0, 'kit g=0.55');
  add(focus, 0, 0.6, 1, 0, 'adult');
  add(focus, 1.5, -0.4, 1, mutRow, `mutant m=${mutRow}`);
  camera.position.set(0.3, 1.1, 3.6);
  camera.lookAt(0.3, 0.35, 0);
} else {
  breeds.forEach((b, i) => {
    add(b, (i - 2.5) * 1.8, -2.2, 1, mutRow, `m=${mutRow}`);
    add(b, (i - 2.5) * 1.0, 0.9, 1, 0, 'adult');
    add(b, (i - 2.5) * 1.0, 2.2, 0.55, 0, 'kit');
  });
  camera.position.set(0, 2.6, 7.4);
  camera.lookAt(0, 0.55, -0.2);
}
(document.getElementById('info') as HTMLDivElement).textContent =
  `rabbits preview · m=${mutRow}${action ? ` · action=${action}` : ''}${speed ? ` · speed=${speed}` : ''}`;

let actionTimer = 0;
const timer = new THREE.Timer();
let t = 0;
const v = new THREE.Vector3();

function step(dt: number): void {
  t += dt;
  if (action) {
    actionTimer -= dt;
    if (actionTimer <= 0) {
      entries.forEach((e) => e.rig.play(action));
      actionTimer = action === 'die' ? 2.5 : 1.8;
    }
  }
  for (const e of entries) {
    e.rig.root.rotation.y = rotate ? t * 0.35 : fixedYaw;
    e.rig.update(dt, { speed, eating });
  }
}

const preT = num('t', 0);
for (let i = 0; i < preT * 30; i++) step(1 / 30);

renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(0.05, timer.getDelta());
  if (!freeze) step(dt);
  renderer.render(scene, camera);
  for (const e of entries) {
    v.copy(e.rig.root.position).setY(e.top);
    v.project(camera);
    e.label.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`;
    e.label.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
  }
});
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
