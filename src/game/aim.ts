// Aiming down the sights and the binoculars.
// Right click toggles aim mode (gamepad: hold LT) with any ranged weapon: the view zooms in, look speed drops,
// shots land tighter and each weapon shows its own sights – pistol iron sights (notch + post), the rifle open iron sights (rear notch + hooded front post),
// the shotgun a red-dot reflex sight, the bow keeps the crosshair. B (gamepad: d-pad ←) raises the binoculars:
// strong zoom, the two-circle view and names + distances of the game animals in sight; no shooting meanwhile.
import * as THREE from 'three';
import { events } from '../core/events';
import { L } from '../core/L';
import { h } from '../ui/dom';
import type { Game } from './game';
import { WEAPONS, type WeaponId } from './weapons';

type SightKind = 'iron' | 'rifle' | 'reddot' | 'scope' | 'cross' | 'binos';

interface Sight {
  kind: SightKind;
  /** vertical field of view in degrees */
  fov: number;
  /** camera distance (small = first person, the body is hidden) */
  dist: number;
  shoulder: number;
  /** look-speed multiplier */
  look: number;
  /** spread multiplier while aimed */
  spread: number;
}

const SIGHTS: Partial<Record<WeaponId, Sight>> = {
  pistol: { kind: 'iron', fov: 44, dist: 0.05, shoulder: 0.12, look: 0.7, spread: 0.25 },
  shotgun: { kind: 'reddot', fov: 46, dist: 0.05, shoulder: 0.12, look: 0.7, spread: 0.6 },
  vz58: { kind: 'rifle', fov: 34, dist: 0.05, shoulder: 0.12, look: 0.55, spread: 0.16 },
  bow: { kind: 'cross', fov: 42, dist: 2.1, shoulder: 0.5, look: 0.7, spread: 0.3 },
};
const BINOS: Sight = { kind: 'binos', fov: 11, dist: 0.05, shoulder: 0.12, look: 0.22, spread: 1 };
/** shooting from the hip: the bow (otherwise nearly pin-point) scatters more */
const HIP: Partial<Record<WeaponId, number>> = { bow: 2.6 };

const css = `
.aimov { position:absolute; inset:0; pointer-events:none; display:none; }
.aimov svg { position:absolute; inset:0; width:100%; height:100%; }
.aimov .lbls { position:absolute; inset:0; }
.aimov .alb { position:absolute; transform:translate(-50%,-100%); padding:2px 8px; border-radius:6px; background:rgba(10,14,20,.72); border:1px solid rgba(255,255,255,.35);
  color:#fff; font:700 13px var(--display, sans-serif); white-space:nowrap; text-shadow:0 1px 2px #000; }
.aimov .alb.dead { color:#d9c9a0; }
.aimov .alb::after { content:''; position:absolute; left:50%; bottom:-6px; margin-left:-5px; border:5px solid transparent; border-top-color:rgba(255,255,255,.45); border-bottom:0; }
.aimov .ahint { position:absolute; left:50%; bottom:118px; transform:translateX(-50%); font-size:12px; color:#dfe6ee; text-shadow:0 1px 2px #000; white-space:nowrap; }
body.rh-sight .crosshair { visibility:hidden; }
`;

export class Aiming {
  /** aim mode toggled by the right mouse button */
  private toggled = false;
  /** looking through the binoculars */
  binos = false;
  /** aim mode active this frame (toggle or LT held, with a ranged weapon) */
  aiming = false;
  private baseFov: number;
  private root: HTMLDivElement;
  private svg: SVGSVGElement;
  private lbls: HTMLDivElement;
  private hint: HTMLDivElement;
  private shown: SightKind | null = null;
  private shownSize = '';
  private labelEls: HTMLDivElement[] = [];
  private ray = new THREE.Raycaster();
  private t = 0;
  private hidBody = false;

  constructor(private g: Game, uiRoot: HTMLElement) {
    h('style', '', css, document.head);
    this.root = h('div', 'aimov');
    // under every HUD panel
    uiRoot.prepend(this.root);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.root.appendChild(this.svg);
    this.lbls = h('div', 'lbls', undefined, this.root);
    this.hint = h('div', 'ahint', '', this.root);
    this.baseFov = g.rig.camera.fov;
  }

  /** the sight in use now (null = normal view) */
  get sight(): Sight | null {
    if (this.binos) return BINOS;
    const id = this.g.combat.current;
    return this.aiming && id ? (SIGHTS[id] ?? null) : null;
  }

  /** spread multiplier for a shot with this weapon */
  spreadMul(id: WeaponId): number {
    return this.aiming && SIGHTS[id] ? SIGHTS[id]!.spread : (HIP[id] ?? 1);
  }

  /** put everything away (cutscenes, death, windows) */
  reset(): void {
    this.toggled = false;
    this.binos = false;
    this.aiming = false;
  }

  update(dt: number, blocked: boolean): void {
    const g = this.g;
    const inp = g.input;
    const p = g.player;
    this.t += dt;
    const id = g.combat.current;
    const ranged = !!id && WEAPONS[id].kind === 'gun';
    const can = !blocked && !g.camFocus && !p.dead && (!p.frozen || p.seated);
    if (!can) this.reset();
    else {
      if (inp.wasPressed('KeyB')) {
        this.binos = !this.binos;
        if (this.binos) this.toggled = false;
        g.sfx(this.binos ? 'ui_open' : 'ui_close', { volume: 0.4 });
      }
      if (inp.rightToggle) {
        if (this.binos) this.binos = false;
        else if (ranged) this.toggled = !this.toggled;
        else events.emit('toast', { text: L('Mířit se dá jen se zbraní na dálku (pistole, puška, brokovnice, luk).', 'You can only aim with a ranged weapon (pistol, rifle, shotgun, bow).'), kind: 'info' });
      }
      if (inp.padAim && this.binos) this.binos = false;
      this.tip();
      if (!ranged) this.toggled = false;
      this.aiming = ranged && !this.binos && (this.toggled || inp.padAim);
    }
    this.apply(dt);
  }

  private tipped = false;
  /** the first time an animal shows up far away: mention the binoculars (once per browser) */
  private tip(): void {
    if (this.tipped || this.binos) return;
    const a = this.g.wildlife.animals.find((x) => x.state !== 'dead' && x.pos.distanceTo(this.g.player.pos) > 25);
    if (!a) return;
    this.tipped = true;
    try {
      if (localStorage.getItem('rh.binosTip')) return;
      localStorage.setItem('rh.binosTip', '1');
    } catch {
      /* no storage – show it anyway */
    }
    const key = this.g.padActive() ? L('◀ na kříži', '◀ on the d-pad') : 'B';
    events.emit('toast', { text: L(`🔭 V dálce se něco hýbe – dalekohledem (${key}) poznáš, co to je.`, `🔭 Something moves in the distance – the binoculars (${key}) tell you what it is.`), kind: 'info' });
  }

  /** camera, body visibility and the overlay for the current sight */
  private apply(dt: number): void {
    const g = this.g;
    const rig = g.rig;
    const s = this.sight;
    const cam = rig.camera;
    const want = s ? s.fov : this.baseFov;
    if (Math.abs(cam.fov - want) > 0.01) {
      cam.fov += (want - cam.fov) * Math.min(1, dt * 14);
      if (Math.abs(cam.fov - want) < 0.05) cam.fov = want;
      cam.updateProjectionMatrix();
    }
    rig.distOverride = s ? s.dist : null;
    rig.shoulder += ((s ? s.shoulder : 0.55) - rig.shoulder) * Math.min(1, dt * 14);
    rig.lookMul = s ? s.look : 1;
    // first person: hide her body so it does not fill the zoomed view
    const hide = !!s && s.dist < 0.5 && rig.distance < 0.8;
    if (hide !== this.hidBody) {
      this.hidBody = hide;
      g.player.root.visible = !hide;
    }
    const kind = s && (s.dist >= 0.5 || rig.distance < 0.8) ? s.kind : null;
    document.body.classList.toggle('rh-sight', !!kind && kind !== 'cross');
    const size = `${window.innerWidth}x${window.innerHeight}`;
    if (kind !== this.shown || size !== this.shownSize) {
      this.shown = kind;
      this.shownSize = size;
      this.draw(kind);
    }
    if (kind === 'iron' || kind === 'rifle' || kind === 'reddot') {
      // a little sway while walking
      const v = g.player.vel.length();
      const bx = Math.sin(this.t * 5.5) * Math.min(1, v / 3) * 5;
      const by = Math.abs(Math.cos(this.t * 5.5)) * Math.min(1, v / 3) * 4;
      this.svg.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px)`;
    } else if (this.svg.style.transform) this.svg.style.transform = '';
    this.labels(kind === 'binos');
  }

  private draw(kind: SightKind | null): void {
    this.root.style.display = kind && kind !== 'cross' ? 'block' : 'none';
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cx = W / 2;
    const cy = H / 2;
    const m = Math.min(W, H);
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    let s = '';
    const pad = this.g.padActive();
    if (kind === 'binos') {
      const r = m * 0.4;
      const dx = r * 0.66;
      // the two lenses with soft edges (one blurred mask, so the overlap stays clear)
      s = `<defs><filter id="bblur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(m * 0.011).toFixed(1)}"/></filter>
        <mask id="bmask"><rect width="${W}" height="${H}" fill="#fff"/><g filter="url(#bblur)"><circle cx="${cx - dx}" cy="${cy}" r="${r}" fill="#000"/><circle cx="${cx + dx}" cy="${cy}" r="${r}" fill="#000"/></g></mask></defs>
        <rect width="${W}" height="${H}" fill="#050607" mask="url(#bmask)"/>
        <line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="rgba(0,0,0,.6)" stroke-width="1.5"/><line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy + 14}" stroke="rgba(0,0,0,.6)" stroke-width="1.5"/>`;
      this.hint.textContent = pad ? L('🔭 Dalekohled · ◀ (kříž) – odložit', '🔭 Binoculars · ◀ (d-pad) – put away') : L('🔭 Dalekohled · B – odložit', '🔭 Binoculars · B – put away');
    } else if (kind === 'scope') {
      const r = m * 0.42;
      const post = r * 0.72;
      let dots = '';
      for (let k = 1; k <= 4; k++)
        dots += `<circle cx="${cx + k * r * 0.11}" cy="${cy}" r="2.2"/><circle cx="${cx - k * r * 0.11}" cy="${cy}" r="2.2"/><circle cx="${cx}" cy="${cy + k * r * 0.11}" r="2.2"/><circle cx="${cx}" cy="${cy - k * r * 0.11}" r="2.2"/>`;
      s = `<defs><mask id="smask"><rect width="${W}" height="${H}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#000"/></mask>
        <radialGradient id="svig"><stop offset="82%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".7"/></radialGradient></defs>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#svig)"/>
        <rect width="${W}" height="${H}" fill="#040505" mask="url(#smask)"/>
        <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="none" stroke="#1d2022" stroke-width="10"/>
        <g fill="#111" stroke="#111">
          <line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke-width="1.4"/><line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r}" stroke-width="1.4"/>
          <rect x="${cx - r}" y="${cy - 3}" width="${r - post * 0.35}" height="6" stroke="none"/>
          <rect x="${cx + post * 0.35}" y="${cy - 3}" width="${r - post * 0.35}" height="6" stroke="none"/>
          <rect x="${cx - 3}" y="${cy + post * 0.35}" width="6" height="${r - post * 0.35}" stroke="none"/>
          ${dots}
        </g>
        <circle cx="${cx}" cy="${cy}" r="1.6" fill="#d22"/>`;
      this.hint.textContent = '';
    } else if (kind === 'iron') {
      // looking down the slide: rear sight with a U notch and the front post, its top on the screen centre
      const k = m / 900;
      const nw = 15 * k;
      const rw = 62 * k;
      const top = cy;
      s = `<defs><linearGradient id="islide" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3e43"/><stop offset="1" stop-color="#1c1e21"/></linearGradient></defs>
        <polygon points="${cx - 58 * k},${top + 50 * k} ${cx + 58 * k},${top + 50 * k} ${cx + 120 * k},${H} ${cx - 120 * k},${H}" fill="url(#islide)"/>
        <line x1="${cx - 58 * k}" y1="${top + 50 * k}" x2="${cx + 58 * k}" y2="${top + 50 * k}" stroke="#5a6068" stroke-width="${1.5 * k}"/>
        <rect x="${cx - 4.5 * k}" y="${top}" width="${9 * k}" height="${60 * k}" rx="${1.5 * k}" fill="#15171a"/>
        <circle cx="${cx}" cy="${top + 5 * k}" r="${2.6 * k}" fill="#e9f5d0"/>
        <path d="M${cx - rw},${top + 3 * k} L${cx - nw},${top + 3 * k} L${cx - nw},${top + 24 * k} Q${cx},${top + 30 * k} ${cx + nw},${top + 24 * k} L${cx + nw},${top + 3 * k} L${cx + rw},${top + 3 * k} L${cx + rw + 12 * k},${top + 70 * k} L${cx - rw - 12 * k},${top + 70 * k} Z" fill="#202326" stroke="#30343a" stroke-width="${1.2 * k}"/>
        <circle cx="${cx - nw - 14 * k}" cy="${top + 13 * k}" r="${2.6 * k}" fill="#e9f5d0"/>
        <circle cx="${cx + nw + 14 * k}" cy="${top + 13 * k}" r="${2.6 * k}" fill="#e9f5d0"/>`;
      this.hint.textContent = '';
    } else if (kind === 'rifle') {
      // vz. 58 open sights: the wooden handguard runs to the hooded front post far ahead, the rear sight leaf with its
      // V notch is close to the eye; the tip of the post sits on the screen centre, level with the leaf's shoulders
      const k = m / 900;
      const top = cy;
      const nw = 26 * k;
      const rw = 120 * k;
      const lh = 46 * k;
      s = `<defs><linearGradient id="rwood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6a40"/><stop offset="1" stop-color="#5a3a20"/></linearGradient>
          <linearGradient id="rsteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4e53"/><stop offset="1" stop-color="#1e2023"/></linearGradient></defs>
        <polygon points="${cx - 12 * k},${top + 34 * k} ${cx + 12 * k},${top + 34 * k} ${cx + 90 * k},${top + lh + 4 * k} ${cx - 90 * k},${top + lh + 4 * k}" fill="url(#rwood)"/>
        <path d="M${cx - 13 * k},${top + 22 * k} A${13 * k},${13 * k} 0 0 1 ${cx + 13 * k},${top + 22 * k}" fill="none" stroke="#17191b" stroke-width="${3.5 * k}"/>
        <rect x="${cx - 2.4 * k}" y="${top}" width="${4.8 * k}" height="${26 * k}" fill="#111315"/>
        <rect x="${cx - 15 * k}" y="${top + 22 * k}" width="${30 * k}" height="${12 * k}" rx="${3 * k}" fill="#17191b"/>
        <path d="M${cx - rw},${top} L${cx - nw},${top} L${cx},${top + 30 * k} L${cx + nw},${top} L${cx + rw},${top} L${cx + rw + 8 * k},${top + lh} L${cx - rw - 8 * k},${top + lh} Z" fill="#202326" stroke="#3a3f45" stroke-width="${1.4 * k}"/>
        <polygon points="${cx - rw - 8 * k},${top + lh} ${cx + rw + 8 * k},${top + lh} ${cx + 200 * k},${H} ${cx - 200 * k},${H}" fill="url(#rsteel)"/>
        <line x1="${cx - rw}" y1="${top + lh + 8 * k}" x2="${cx + rw}" y2="${top + lh + 8 * k}" stroke="#55595e" stroke-width="${1.5 * k}"/>`;
      this.hint.textContent = '';
    } else if (kind === 'reddot') {
      // reflex sight: a dark frame with a faint glass tint and the red dot in the middle, the receiver below
      const k = m / 900;
      const fw = 130 * k;
      const fh = 92 * k;
      s = `<defs><radialGradient id="rdg"><stop offset="0%" stop-color="#ff3030" stop-opacity=".9"/><stop offset="100%" stop-color="#ff3030" stop-opacity="0"/></radialGradient></defs>
        <polygon points="${cx - 75 * k},${cy + fh + 18 * k} ${cx + 75 * k},${cy + fh + 18 * k} ${cx + 140 * k},${H} ${cx - 140 * k},${H}" fill="#2a2420"/>
        <rect x="${cx - fw}" y="${cy - fh}" width="${fw * 2}" height="${fh * 2}" rx="${22 * k}" fill="rgba(120,190,255,.07)" stroke="#1c1e20" stroke-width="${16 * k}"/>
        <rect x="${cx - fw - 10 * k}" y="${cy + fh}" width="${(fw + 10 * k) * 2}" height="${28 * k}" rx="${6 * k}" fill="#1c1e20"/>
        <rect x="${cx + fw - 8 * k}" y="${cy - 30 * k}" width="${22 * k}" height="${60 * k}" rx="${5 * k}" fill="#26292c"/>
        <circle cx="${cx}" cy="${cy}" r="${10 * k}" fill="url(#rdg)"/>
        <circle cx="${cx}" cy="${cy}" r="${3.2 * k + 1}" fill="#ff2020"/>`;
      this.hint.textContent = '';
    } else this.hint.textContent = '';
    this.svg.innerHTML = s;
  }

  /** names + distances over the game animals seen through the binoculars */
  private labels(on: boolean): void {
    const list = on ? this.g.wildlife.sightings() : [];
    const cam = this.g.rig.camera;
    const W = window.innerWidth;
    const H = window.innerHeight;
    let n = 0;
    for (const a of list) {
      const v = a.pos.clone().project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      // hidden behind a building?
      const d = cam.position.distanceTo(a.pos);
      this.ray.set(cam.position, a.pos.clone().sub(cam.position).normalize());
      this.ray.far = Math.max(0.1, d - 0.6);
      if (this.ray.intersectObjects(this.g.rig.occluders, true).some((hh) => hh.object.visible)) continue;
      const el = this.labelEls[n] ?? (this.labelEls[n] = h('div', 'alb', '', this.lbls));
      el.style.display = 'block';
      el.style.left = `${((v.x + 1) / 2) * W}px`;
      el.style.top = `${((1 - v.y) / 2) * H - 6}px`;
      el.classList.toggle('dead', a.dead);
      const dist = Math.round(this.g.player.pos.distanceTo(a.pos));
      const txt = `${a.name}${a.dead ? ' ✝' : ''} · ${dist} m`;
      if (el.textContent !== txt) el.textContent = txt;
      n++;
    }
    for (let i = n; i < this.labelEls.length; i++) this.labelEls[i].style.display = 'none';
  }

  /** tests: labels currently shown */
  shownLabels(): string[] {
    return this.labelEls.filter((e) => e.style.display !== 'none').map((e) => e.textContent ?? '');
  }
}
