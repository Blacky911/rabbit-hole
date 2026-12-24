// 3D figure in the inventory window (round 18 #10): a second, small renderer with its own copy of the player model
// wearing exactly what she wears (incl. modules on the pack and belt). Drag with the mouse (or the right stick)
// to turn the camera around her; the wheel zooms. The equipment slots stay around the figure as drop targets.
import * as THREE from 'three';
import { Player } from '../entities/player';
import { pad } from '../core/gamepad';

const W = 330;
const H = 430;

class DollView {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, W / H, 0.05, 50);
  private player: Player | null = null;
  /** camera orbit around her (radians; 0 = from the front) and distance */
  yaw = 0.35;
  private pitch = 0.08;
  private dist = 4.6;
  private raf = 0;
  private last = 0;
  private gearKey = '';
  private drag: { x: number; y: number; yaw: number; pitch: number } | null = null;

  private init(): boolean {
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return false;
    }
    const r = this.renderer;
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.setSize(W, H);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 0.95;
    r.setClearColor(0x000000, 0);
    r.domElement.className = 'doll3d';
    this.scene.add(new THREE.HemisphereLight('#cfe8ff', '#56703f', 1.0));
    const key = new THREE.DirectionalLight('#ffe9c4', 2.2);
    key.position.set(2.5, 5, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#bcd4ff', 1.1);
    rim.position.set(-3, 3, -5);
    this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    this.scene.add(floor);
    const p = new Player();
    p.pos.set(0, 0, 0);
    p.root.position.set(0, 0, 0);
    p.yaw = 0;
    p.body.rotation.y = 0;
    this.scene.add(p.root);
    this.player = p;
    // drag to orbit, wheel to zoom
    const el = r.domElement;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
      el.setPointerCapture(e.pointerId);
      el.classList.add('grab');
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.yaw = this.drag.yaw - (e.clientX - this.drag.x) * 0.012;
      this.pitch = THREE.MathUtils.clamp(this.drag.pitch + (e.clientY - this.drag.y) * 0.006, -0.25, 0.7);
    });
    const end = () => {
      this.drag = null;
      el.classList.remove('grab');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.dist = THREE.MathUtils.clamp(this.dist + Math.sign(e.deltaY) * 0.35, 2.4, 6);
      },
      { passive: false },
    );
    return true;
  }

  /** put the figure into `host` dressed in `gear` (same shape as Player.setGear takes); false = no WebGL */
  mount(host: HTMLElement, gear: Record<string, string | null>): boolean {
    if (!this.init()) return false;
    const key = JSON.stringify(gear);
    if (key !== this.gearKey) {
      this.gearKey = key;
      this.player!.setGear(gear);
    }
    host.prepend(this.renderer!.domElement);
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
    return true;
  }

  /** the canvas (tests) */
  get canvas(): HTMLCanvasElement | null {
    return this.renderer?.domElement ?? null;
  }

  private loop = (now: number): void => {
    const r = this.renderer!;
    if (!r.domElement.isConnected) {
      this.raf = 0;
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // right stick turns the camera (the left one moves the UI cursor)
    if (pad.connected && Math.abs(pad.rx) > 0.15) this.yaw += pad.rx * 2.4 * dt;
    if (pad.connected && Math.abs(pad.ry) > 0.15) this.pitch = THREE.MathUtils.clamp(this.pitch + pad.ry * 1.2 * dt, -0.25, 0.7);
    // idle animation (breathing, hair) – the walk cycle at zero speed
    (this.player as unknown as { animate(dt: number, amt: number): void }).animate(dt, 0);
    const ty = 0.9;
    const c = this.camera;
    c.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist, ty + Math.sin(this.pitch) * this.dist, Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist);
    c.lookAt(0, ty, 0);
    r.render(this.scene, c);
    this.raf = requestAnimationFrame(this.loop);
  };
}

export const dollView = new DollView();
(window as unknown as { __doll: DollView }).__doll = dollView;
