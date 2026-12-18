// Angled follow camera with Q/E rotation and wheel zoom.
import * as THREE from 'three';
import type { Input } from './input';

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0;
  private targetYaw = 0;
  dist = 10.5;
  pitch = 0.74; // radians above horizon
  private focus = new THREE.Vector3();
  private shake = 0;
  lockRotate = false;
  lockZoom = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 400);
  }

  addShake(a: number): void {
    this.shake = Math.max(this.shake, a);
  }

  update(dt: number, target: THREE.Vector3, input: Input, indoors: boolean): void {
    if (!this.lockRotate && (input.wasPressed('KeyQ') || input.wasPressed('CamLeft'))) this.targetYaw += Math.PI / 4;
    if (!this.lockRotate && (input.wasPressed('KeyR') || input.wasPressed('CamRight'))) this.targetYaw -= Math.PI / 4;
    if (input.wheel && !this.lockZoom && !input.wheelIsPad) this.dist = THREE.MathUtils.clamp(this.dist + input.wheel * 1.2, 7, 24);
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 8);
    const dist = indoors ? Math.min(this.dist, 10) : this.dist;
    const pitch = indoors ? 1.15 : this.pitch;
    this.focus.lerp(new THREE.Vector3(target.x, target.y + 1.0, target.z), Math.min(1, dt * 10));
    const off = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(pitch) * dist,
      Math.sin(pitch) * dist,
      Math.cos(this.yaw) * Math.cos(pitch) * dist,
    );
    this.camera.position.copy(this.focus).add(off);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.focus);
  }
}
