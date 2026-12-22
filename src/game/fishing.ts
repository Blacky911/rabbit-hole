// Fishing in the pond: from the pier, sitting on the garden bench, or anywhere along the shore.
// Animated: cast (bobber flies out on the line), wait, bite (bobber dips, splash), reel in (the catch
// wriggles on the line up to the rod), then she holds it up. Six kinds of fish – or junk, or nothing.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { t } from '../core/i18n';
import { ITEMS } from '../data/items';
import { itemModel } from '../world/itemModels';
import { LAYOUT } from '../world/garden';
import { ball, box, cyl, group } from '../world/lowpoly';
import type { Game } from './game';

const POND = LAYOUT.pond;

type Catch = { id: string | null; junk?: [string, string] };
/** what bites: nothing ~18 %, junk ~17 %, fish 65 % (carp most often, catfish rarely) */
const TABLE: { w: number; c: Catch }[] = [
  { w: 18, c: { id: null } },
  { w: 6, c: { id: 'cloth', junk: ['starý hadr', 'an old rag'] } },
  { w: 6, c: { id: 'rope', junk: ['zamotanou šňůru', 'a tangled cord'] } },
  { w: 5, c: { id: 'scrap', junk: ['rezavou plechovku', 'a rusty can'] } },
  { w: 21, c: { id: 'fish' } },
  { w: 13, c: { id: 'tench' } },
  { w: 10, c: { id: 'amur' } },
  { w: 8, c: { id: 'pike' } },
  { w: 8, c: { id: 'eel' } },
  { w: 5, c: { id: 'catfish' } },
];

function roll(): Catch {
  let r = Math.random() * TABLE.reduce((a, x) => a + x.w, 0);
  for (const x of TABLE) if ((r -= x.w) < 0) return x.c;
  return TABLE[0].c;
}

type Stage = 'cast' | 'fly' | 'wait' | 'bite' | 'reel' | 'show';

export class Fishing {
  private rod: THREE.Group;
  private tip: THREE.Object3D;
  private bobber: THREE.Group;
  private line: THREE.Line;
  private linePts = new Float32Array(12 * 3);
  private run: {
    stage: Stage;
    t: number;
    target: THREE.Vector3;
    from: THREE.Vector3;
    wait: number;
    res: Catch;
    obj: THREE.Object3D | null;
    seated: boolean;
  } | null = null;
  private rings: { m: THREE.Mesh; t: number }[] = [];

  constructor(private g: Game) {
    // rod held like a tool: grip at the origin, extending along -Y
    this.tip = new THREE.Object3D();
    this.tip.position.y = -2.1;
    this.rod = group(
      cyl(0.022, 0.03, 0.4, '#2e3236', 6, { y: -0.05 }),
      cyl(0.007, 0.02, 1.85, '#6e4b2c', 5, { y: -1.15 }),
      // the reel sits on the side of the rod (spool axis across the rod) with a small crank
      cyl(0.045, 0.045, 0.04, '#9aa3a9', 10, { y: -0.12, x: 0.055, rz: Math.PI / 2 }),
      cyl(0.006, 0.006, 0.04, '#2e3236', 4, { y: -0.12, x: 0.09, rz: Math.PI / 2 }),
      box(0.012, 0.05, 0.012, '#2e3236', { y: -0.1, x: 0.11 }),
    );
    this.rod.add(this.tip);
    this.rod.rotation.set(-1.1, 0, 0);
    this.bobber = group(ball(0.05, '#e0302a', 0, { y: 0.02 }), ball(0.045, '#ffffff', 0, { y: -0.03 }), cyl(0.006, 0.006, 0.08, '#222', 4, { y: 0.09 }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.linePts, 3));
    this.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#f2f2f2', transparent: true, opacity: 0.8 }));
    this.line.frustumCulled = false;
  }

  get busy(): boolean {
    return !!this.run;
  }

  /** Start fishing towards the water in front of `from` (the player keeps standing / sitting where she is). */
  start(seated = false): boolean {
    const g = this.g;
    const inv = g.state.inventory;
    if (!g.gear.has('rod')) {
      events.emit('toast', { text: L('Na ryby potřebuješ prut (vyrobíš v dílně) a žížaly (kompost).', 'To fish you need a rod (workbench) and worms (compost).'), kind: 'info' });
      return false;
    }
    if (!inv.remove('worm', 1)) {
      events.emit('toast', { text: L('Nemáš návnadu – žížaly najdeš v kompostu.', 'No bait – dig worms in the compost.'), kind: 'bad' });
      return false;
    }
    const p = g.player;
    // cast towards the pond centre, 3–4 m out, always landing well inside the water
    const dir = new THREE.Vector3(POND.x - p.pos.x, 0, POND.z - p.pos.z);
    const toCentre = dir.length();
    dir.normalize();
    const dist = Math.min(toCentre - 0.3, 3 + Math.random() * 1.2);
    const target = p.pos.clone().addScaledVector(dir, dist).setY(0.08);
    const off = new THREE.Vector3(target.x - POND.x, 0, target.z - POND.z);
    if (off.length() > POND.r - 1.0) target.copy(new THREE.Vector3(POND.x, 0.08, POND.z).addScaledVector(off.normalize(), POND.r - 1.0));
    p.yaw = Math.atan2(target.x - p.pos.x, target.z - p.pos.z);
    p.frozen = true;
    p.vel.set(0, 0, 0);
    p.startAct('cast');
    p.rightHand.add(this.rod);
    g.combat.hideHeld(true);
    this.run = { stage: 'cast', t: 0, target, from: new THREE.Vector3(), wait: 1.8 + Math.random() * 2.5, res: roll(), obj: null, seated };
    g.sfx('swing', { pitch: 1.5, volume: 0.5 });
    return true;
  }

  private tipPos(): THREE.Vector3 {
    this.g.player.root.updateMatrixWorld(true);
    return this.tip.getWorldPosition(new THREE.Vector3());
  }

  private ring(at: THREE.Vector3, big = false): void {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.12, 20), new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(at.x, 0.09, at.z);
    m.userData.big = big;
    this.g.scene.add(m);
    this.rings.push({ m, t: 0 });
  }

  private setLine(a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
    const n = this.linePts.length / 3;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      this.linePts[i * 3] = a.x + (b.x - a.x) * k;
      this.linePts[i * 3 + 1] = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * sag;
      this.linePts[i * 3 + 2] = a.z + (b.z - a.z) * k;
    }
    this.line.geometry.attributes.position.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const s = 1 + r.t * (r.m.userData.big ? 9 : 5);
      r.m.scale.set(s, s, s);
      (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - r.t * 0.9);
      if (r.t > 0.9) {
        this.g.scene.remove(r.m);
        this.rings.splice(i, 1);
      }
    }
    const run = this.run;
    if (!run) return;
    const g = this.g;
    const p = g.player;
    run.t += dt;
    const tip = this.tipPos();
    const bob = this.bobber;
    switch (run.stage) {
      case 'cast':
        if (run.t >= 0.42) {
          run.stage = 'fly';
          run.t = 0;
          run.from.copy(tip);
          g.scene.add(bob, this.line);
          bob.position.copy(tip);
        }
        break;
      case 'fly': {
        const k = Math.min(1, run.t / 0.6);
        bob.position.lerpVectors(run.from, run.target, k);
        bob.position.y += Math.sin(k * Math.PI) * 1.4;
        this.setLine(tip, bob.position, 0.1);
        if (k >= 1) {
          run.stage = 'wait';
          run.t = 0;
          p.startAct('rod');
          g.sfx('plop', { volume: 0.7 });
          this.ring(run.target);
        }
        break;
      }
      case 'wait': {
        bob.position.y = run.target.y + Math.sin(run.t * 2.4) * 0.015;
        // little nibbles near the end
        if (run.res.id && run.t > run.wait - 0.8) bob.position.y -= Math.max(0, Math.sin(run.t * 18)) * 0.03;
        if (Math.random() < dt * 0.4) this.ring(bob.position);
        this.setLine(tip, bob.position, 0.35);
        const giveUp = !run.res.id && run.t > run.wait + 1.5;
        if ((run.res.id && run.t > run.wait) || giveUp) {
          run.stage = run.res.id ? 'bite' : 'reel';
          run.t = 0;
          if (!run.res.id) p.startAct('reel');
        }
        break;
      }
      case 'bite': {
        // the bobber is pulled under – strike!
        bob.position.y = run.target.y - Math.min(0.12, run.t * 0.5);
        if (run.t < dt * 1.5) {
          g.sfx('splash', { volume: 0.8 });
          this.ring(bob.position, true);
          this.ring(bob.position);
        }
        this.setLine(tip, bob.position, 0.05);
        if (run.t > 0.35) {
          run.stage = 'reel';
          run.t = 0;
          p.startAct('reel');
          const o = itemModel(run.res.id!);
          o.scale.setScalar(run.res.junk ? 0.9 : 1.6);
          run.obj = o;
          g.scene.add(o);
          bob.visible = false;
        }
        break;
      }
      case 'reel': {
        const dur = run.res.id ? 1.4 : 1.0;
        const k = Math.min(1, run.t / dur);
        if (Math.random() < dt * 6) g.sfx('reel', { volume: 0.35 });
        const end = new THREE.Vector3().lerpVectors(run.target, tip, k * 0.92);
        end.y = run.target.y + (tip.y - 0.4 - run.target.y) * Math.pow(k, 0.7);
        if (run.obj) {
          run.obj.position.copy(end).add(new THREE.Vector3(0, -0.1, 0));
          run.obj.rotation.set(Math.sin(run.t * 20) * 0.6, run.t * 3, Math.PI / 2 + Math.sin(run.t * 15) * 0.4);
          if (run.t < 0.4 && Math.random() < dt * 8) this.ring(end);
        } else bob.position.copy(end);
        this.setLine(tip, end, 0.02);
        if (k >= 1) {
          if (!run.res.id) {
            events.emit('toast', { text: L('Nic nezabralo… a žížala je pryč.', 'Nothing bit… and the worm is gone.'), kind: 'bad' });
            this.finish();
            return;
          }
          run.stage = 'show';
          run.t = 0;
          p.startAct('show');
          this.line.removeFromParent();
          bob.removeFromParent();
          g.sfx(run.res.junk ? 'pickup' : 'splash', { volume: 0.5, pitch: 1.4 });
          const name = t(ITEMS[run.res.id!].name);
          if (run.res.junk) events.emit('toast', { text: L(`Místo ryby jsi vytáhla ${run.res.junk[0]}. Aspoň něco: +1× ${name}`, `Instead of a fish you pulled out ${run.res.junk[1]}. Better than nothing: +1× ${name}`), kind: 'info' });
          else {
            events.emit('toast', { text: `🎣 ${L('Zabral', 'Caught')}: ${name}!`, kind: 'good' });
            g.achievements.caughtFish(run.res.id!);
          }
        }
        break;
      }
      case 'show': {
        // held up in front of her chest, still wriggling
        const o = run.obj!;
        const fw = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
        o.position.copy(p.pos).addScaledVector(fw, 0.42).setY(p.pos.y + (run.seated ? 0.85 : 1.25) + p.body.position.y * 0);
        o.rotation.set(0, p.yaw + Math.PI / 2, Math.sin(run.t * 12) * 0.25 * Math.max(0, 1 - run.t));
        if (run.t > 1.4) {
          const left = g.gear.giveOrDrop(run.res.id!, 1);
          if (left) events.emit('toast', { text: L('Batoh je plný – úlovek leží na zemi.', 'Backpack full – the catch is on the ground.'), kind: 'info' });
          this.finish();
        }
        break;
      }
    }
  }

  /** stop and clean up (also when interrupted) */
  finish(): void {
    const run = this.run;
    this.run = null;
    run?.obj?.removeFromParent();
    this.line.removeFromParent();
    this.bobber.removeFromParent();
    this.bobber.visible = true;
    this.rod.removeFromParent();
    const p = this.g.player;
    p.act = run?.seated ? 'sit' : 'none';
    if (!run?.seated) p.frozen = false;
    this.g.combat.hideHeld(false);
  }
}
