// Dev preview of single models from four angles: http://localhost:5173/preview/model.html?m=dog&sit=1
import * as THREE from 'three';
import { createDog } from '../entities/dog';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe3ee');
scene.add(new THREE.HemisphereLight('#cfe8ff', '#56703f', 1.0));
const sun = new THREE.DirectionalLight('#ffe9c4', 2.2);
sun.position.set(3, 7, 6);
scene.add(sun);
const fill = new THREE.DirectionalLight('#dfe9ff', 0.9);
fill.position.set(-3, 4, -6);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: '#7fa05a' }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const m = q.get('m') ?? 'dog';
let target = new THREE.Vector3(0, 0.45, 0);
let dist = 2.0;
let tick: (dt: number) => void = () => {};
if (m === 'dog') {
  const d = createDog();
  scene.add(d.root);
  const sit = q.get('sit') === '1';
  const sp = Number(q.get('speed') ?? 0);
  const act = (q.get('act') ?? 'none') as import('../entities/dog').DogAct;
  tick = (dt) => d.update(dt, { speed: sp, sit, act });
  for (let i = 0; i < 120; i++) tick(1 / 60);
}
const cams = [0, Math.PI / 2, 0.8, Math.PI].map(() => new THREE.PerspectiveCamera(32, (innerWidth / 2) / (innerHeight / 2), 0.02, 100));
const yaws = [0, Math.PI / 2, 0.8, Math.PI * 0.85];
const pitch = Number(q.get('pitch') ?? 0.25);
function frame(): void {
  if (q.get('freeze') !== '1') tick(1 / 60);
  const W = innerWidth / 2;
  const H = innerHeight / 2;
  cams.forEach((c, i) => {
    c.position.set(target.x + Math.sin(yaws[i]) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaws[i]) * Math.cos(pitch) * dist);
    c.lookAt(target);
    const x = (i % 2) * W;
    const y = (1 - Math.floor(i / 2)) * H;
    renderer.setViewport(x, y, W, H);
    renderer.setScissor(x, y, W, H);
    renderer.render(scene, c);
  });
  requestAnimationFrame(frame);
}
(window as unknown as { __setTarget: (x: number, y: number, z: number, d: number) => void }).__setTarget = (x, y, z, d) => {
  target = new THREE.Vector3(x, y, z);
  dist = d;
};
frame();
