// Third-person over-the-shoulder camera: mouse-look (pointer lock), arrow keys or right stick.
// Collides with building meshes so walls/roofs never block the view.
import * as THREE from 'three';
import type { Input } from './input';
import type { Pad } from './gamepad';

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  /** yaw 0 = camera south of the player looking north (-Z) */
  yaw = 0;
  /** elevation angle of the camera above the player (radians) */
  pitch = 0.32;
  dist = 4.3;
  private curDist = 4.3;
  private shake = 0;
  private focus = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  /** meshes the camera must not pass through */
  occluders: THREE.Object3D[] = [];
  sensitivity = 0.0024;
  invertY = false;
  /** kept for API compatibility with older code (unused in third person) */
  lockRotate = false;
  lockZoom = false;
  /** legacy field used by test scenarios */
  targetYaw = 0;
  /** aiming / binoculars: camera distance override (null = normal), shoulder offset and look-speed multiplier */
  distOverride: number | null = null;
  shoulder = 0.55;
  lookMul = 1;
  /** current camera distance from the pivot (after collisions and easing) */
  get distance(): number {
    return this.curDist;
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.08, 400);
  }

  addShake(a: number): void {
    this.shake = Math.max(this.shake, a);
  }

  /** Unit vector the camera looks along on the ground plane. */
  forward(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  /** Feed look input (mouse delta when pointer-locked, arrows, right stick). */
  look(dt: number, input: Input, pad: Pad, enabled: boolean): void {
    if (!enabled) {
      input.lookDX = input.lookDY = 0;
      return;
    }
    const sens = this.sensitivity * this.lookMul;
    this.yaw -= input.lookDX * sens;
    this.pitch += input.lookDY * sens * (this.invertY ? -1 : 1);
    input.lookDX = input.lookDY = 0;
    const k = 2.2 * dt * this.lookMul;
    if (input.isDown('ArrowLeft')) this.yaw += k;
    if (input.isDown('ArrowRight')) this.yaw -= k;
    if (input.isDown('ArrowUp')) this.pitch -= k * 0.6;
    if (input.isDown('ArrowDown')) this.pitch += k * 0.6;
    if (pad.connected) {
      this.yaw -= pad.rx * 2.6 * dt * this.lookMul;
      this.pitch += pad.ry * 1.6 * dt * this.lookMul * (this.invertY ? -1 : 1);
    }
    // looking through the sights / binoculars (first person) she can look higher up
    this.pitch = THREE.MathUtils.clamp(this.pitch, this.distOverride !== null && this.distOverride < 0.5 ? -0.9 : -0.35, 1.15);
  }

  update(dt: number, target: THREE.Vector3, cutscene: THREE.Vector3 | null, indoors: boolean): void {
    let pivot: THREE.Vector3;
    let want: number;
    if (cutscene) {
      pivot = cutscene.clone().setY(cutscene.y + 1.2);
      want = 9;
      this.focus.lerp(pivot, Math.min(1, dt * 4));
    } else {
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      pivot = target.clone().setY(target.y + 1.55).addScaledVector(right, this.shoulder);
      want = this.distOverride ?? (indoors ? 2.6 : this.dist);
      this.focus.lerp(pivot, Math.min(1, dt * 18));
    }
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    let d = want;
    if (this.occluders.length && !cutscene) {
      this.ray.set(this.focus, dir);
      this.ray.far = want;
      const hit = this.ray.intersectObjects(this.occluders, true).find((h) => h.object.visible);
      if (hit) d = Math.min(want, Math.max(0.6, hit.distance - 0.25));
    }
    this.curDist = d < this.curDist ? d : this.curDist + (d - this.curDist) * Math.min(1, dt * 4);
    const pos = this.focus.clone().addScaledVector(dir, this.curDist);
    pos.y = Math.max(0.25, pos.y);
    this.camera.position.copy(pos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.5;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.5;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.focus);
  }
}
