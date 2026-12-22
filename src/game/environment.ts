// Time of day (6:00 → 20:00 in 14 real minutes, no clock on screen – only the sun shows the time; afterwards it just stays dusky), the moving sun, daily weather
// (sunny, clear, partly cloudy, cloudy, overcast, rain, thunderstorm, snow) with rain/snow particles, lightning,
// snow cover on the lawn and the outside temperature used by the warmth system.
import * as THREE from 'three';
import { L } from '../core/L';
import { h } from '../ui/dom';
import type { Game } from './game';
import { MOON_DIR, NightSky } from './sky';

/** weather icons at night (the rest stay as they are) */
const NIGHT_ICON: Partial<Record<string, string>> = { sunny: '🌙', clear: '🌙', partly: '☁️🌙', cloudy: '☁️' };

export type Weather = 'sunny' | 'clear' | 'partly' | 'cloudy' | 'overcast' | 'rain' | 'storm' | 'snow';

interface WxDef {
  cs: string;
  en: string;
  icon: string;
  /** cloud cover 0..1 */
  cloud: number;
  rain: number;
  snow: number;
  storm: boolean;
  /** daily mean temperature °C and day/night amplitude */
  temp: number;
  amp: number;
}

export const WEATHER: Record<Weather, WxDef> = {
  sunny: { cs: 'Slunečno', en: 'Sunny', icon: '☀️', cloud: 0.12, rain: 0, snow: 0, storm: false, temp: 15, amp: 7 },
  clear: { cs: 'Jasno', en: 'Clear', icon: '🌞', cloud: 0, rain: 0, snow: 0, storm: false, temp: 13, amp: 8 },
  partly: { cs: 'Polojasno', en: 'Partly cloudy', icon: '⛅', cloud: 0.35, rain: 0, snow: 0, storm: false, temp: 12, amp: 6 },
  cloudy: { cs: 'Oblačno', en: 'Cloudy', icon: '🌥️', cloud: 0.6, rain: 0, snow: 0, storm: false, temp: 10, amp: 4 },
  overcast: { cs: 'Zataženo', en: 'Overcast', icon: '☁️', cloud: 0.9, rain: 0, snow: 0, storm: false, temp: 8, amp: 2.5 },
  rain: { cs: 'Déšť', en: 'Rain', icon: '🌧️', cloud: 0.95, rain: 1, snow: 0, storm: false, temp: 7, amp: 2 },
  storm: { cs: 'Bouřka', en: 'Thunderstorm', icon: '⛈️', cloud: 1, rain: 1.4, snow: 0, storm: true, temp: 11, amp: 3 },
  snow: { cs: 'Sněžení', en: 'Snow', icon: '🌨️', cloud: 0.95, rain: 0, snow: 1, storm: false, temp: -2, amp: 2 },
};

const DAY_START = 6 * 60;
const DAY_END = 20 * 60;
/** real seconds for 6:00 → 20:00 */
const DAY_REAL = 14 * 60;
const RATE = (DAY_END - DAY_START) / DAY_REAL;

interface Key {
  h: number;
  top: string;
  hor: string;
  sun: string;
  si: number;
  hi: number;
  fogN: number;
  fogF: number;
}
const KEYS: Key[] = [
  { h: 6, top: '#6a80bc', hor: '#f4bc94', sun: '#ffb488', si: 1.3, hi: 0.68, fogN: 55, fogF: 170 },
  { h: 7.6, top: '#5fa8e8', hor: '#e6f0e8', sun: '#ffe2b8', si: 2.3, hi: 0.8, fogN: 70, fogF: 190 },
  { h: 12, top: '#5fa8e8', hor: '#e6f0e8', sun: '#ffe9c4', si: 2.6, hi: 0.85, fogN: 70, fogF: 190 },
  { h: 17, top: '#5a9fe0', hor: '#ebe8da', sun: '#ffe2b0', si: 2.4, hi: 0.82, fogN: 70, fogF: 190 },
  { h: 18.6, top: '#3d4f8f', hor: '#f0a46a', sun: '#ff9a5a', si: 1.5, hi: 0.62, fogN: 60, fogF: 170 },
  // dusk: dim but still readable (the player has to see)
  { h: 20, top: '#1c2446', hor: '#5e4358', sun: '#d98a6a', si: 0.6, hi: 0.5, fogN: 40, fogF: 140 },
];
const OVERRIDE: Record<'evening' | 'night' | 'dawn', Omit<Key, 'h'>> = {
  evening: { top: '#3d4f8f', hor: '#f0a46a', sun: '#ff9a5a', si: 1.6, hi: 0.6, fogN: 60, fogF: 170 },
  night: { top: '#070a18', hor: '#1c2a4a', sun: '#9fb4ff', si: 0.75, hi: 0.32, fogN: 22, fogF: 85 },
  dawn: { top: '#6c86c4', hor: '#ffc9a1', sun: '#ffd2a8', si: 1.8, hi: 0.7, fogN: 60, fogF: 180 },
};

const ca = new THREE.Color();
const cb = new THREE.Color();

function rngFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Environment {
  /** minutes since midnight */
  min = DAY_START;
  /** weather of the morning, the afternoon one and the hour it changes */
  w0: Weather = 'sunny';
  w1: Weather = 'sunny';
  hc = 13;
  day = 0;
  /** finale scenes force a look (evening / night / dawn) */
  override: 'evening' | 'night' | 'dawn' | null = null;
  /** 0..1 snow lying on the lawn */
  cover = 0;
  /** current blended values */
  cloud = 0;
  rain = 0;
  snow = 0;
  storm = false;
  readonly sunOffset = new THREE.Vector3(25, 45, 18);
  private rainMesh: THREE.LineSegments;
  private snowMesh: THREE.Points;
  private rainPos: Float32Array;
  private snowPos: Float32Array;
  private rainLoop: { stop(): void; setVolume(v: number): void } | null = null;
  private windLoop: { stop(): void; setVolume(v: number): void } | null = null;
  private flash = 0;
  private boltT = 6;
  private thunderAt = -1;
  private ui: { root: HTMLDivElement; clock: HTMLSpanElement; wx: HTMLSpanElement; temp: HTMLSpanElement };
  private cloudMats: THREE.MeshStandardMaterial[] = [];
  /** HUD row hosts (vitals add their bars here) */
  readonly panel: HTMLDivElement;
  /** moon + stars */
  readonly nightSky: NightSky;
  /** 0 = day … 1 = night (dusk fades in, the finale overrides set it) */
  dark = 0;

  constructor(private g: Game, host: HTMLElement) {
    const RN = 1400;
    this.rainPos = new Float32Array(RN * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#b8c8d8', transparent: true, opacity: 0.55, fog: true }));
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    const SN = 1600;
    this.snowPos = new Float32Array(SN * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    // round soft flakes (a tiny canvas sprite instead of square points)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const cx = cv.getContext('2d')!;
    const gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, 32, 32);
    this.snowMesh = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.11, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.95, depthWrite: false }));
    this.snowMesh.frustumCulled = false;
    this.snowMesh.visible = false;
    for (let i = 0; i < RN; i++) this.seedDrop(i, true);
    for (let i = 0; i < SN; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 40;
      this.snowPos[i * 3 + 1] = Math.random() * 18;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    g.scene.add(this.rainMesh, this.snowMesh);
    this.nightSky = new NightSky(g.scene);
    for (const c of g.clouds)
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && !this.cloudMats.includes(m)) this.cloudMats.push(m);
      });

    this.panel = h('div', 'panel envw', undefined, host);
    const r1 = h('div', 'r1', undefined, this.panel);
    const clock = h('span', 'clock', '', r1);
    const wx = h('span', 'wx', '', r1);
    const temp = h('span', 'temp', '', r1);
    this.ui = { root: this.panel, clock, wx, temp };
    const css = `
.envw { position:absolute; top:248px; right:16px; width:202px; padding:6px 9px; font-size:12px; box-sizing:border-box; }
.envw .r1 { display:flex; gap:5px; align-items:center; justify-content:space-between; font-weight:700; }
.envw .clock { font:800 15px var(--display, sans-serif); letter-spacing:.5px; }
.envw .wx { flex:1; font-size:11px; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.envw .vit { display:flex; align-items:center; gap:6px; margin-top:4px; }
.envw .vit .ic { width:16px; text-align:center; }
.envw .vit .tr { flex:1; height:8px; border-radius:4px; background:rgba(0,0,0,.45); overflow:hidden; }
.envw .vit .fl { height:100%; transition:width .3s, background-color .3s; }
.envw .vit.low .tr { animation: hpPulse .9s ease-in-out infinite; }
.frost { position:absolute; inset:0; pointer-events:none; opacity:0; transition:opacity 1s;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(190,225,255,.55) 100%); }`;
    h('style', '', css, document.head);
    this.newDay(0);
  }

  private seedDrop(i: number, anyY: boolean): void {
    const c = this.g.rig?.camera.position ?? new THREE.Vector3();
    const x = c.x + (Math.random() - 0.5) * 36;
    const z = c.z + (Math.random() - 0.5) * 36;
    const y = anyY ? c.y - 4 + Math.random() * 20 : c.y + 12 + Math.random() * 6;
    const p = this.rainPos;
    p[i * 6] = x;
    p[i * 6 + 1] = y;
    p[i * 6 + 2] = z;
    p[i * 6 + 3] = x + 0.03;
    p[i * 6 + 4] = y - 0.55;
    p[i * 6 + 5] = z + 0.02;
  }

  /** a new morning: 6:00 and the day's weather */
  newDay(seed: number, force?: Weather): void {
    this.day = seed;
    this.min = DAY_START;
    const r = rngFrom(4242 + seed * 97);
    const pick = (): Weather => {
      const x = r();
      // sunny 22 %, clear 12, partly 18, cloudy 14, overcast 10, rain 12, storm 6, snow 6
      const table: [Weather, number][] = [['sunny', 0.22], ['clear', 0.12], ['partly', 0.18], ['cloudy', 0.14], ['overcast', 0.1], ['rain', 0.12], ['storm', 0.06], ['snow', 0.06]];
      let acc = 0;
      for (const [w, p] of table) if (x < (acc += p)) return w;
      return 'sunny';
    };
    this.w0 = force ?? (seed === 0 ? 'sunny' : pick());
    this.hc = 10 + r() * 6;
    // the weather may turn in the afternoon (about every other day)
    this.w1 = seed === 0 || r() < 0.5 ? this.w0 : pick();
    if (this.w0 !== 'snow' && this.w1 !== 'snow' && this.cover > 0) this.cover *= 0.4;
  }

  get hour(): number {
    return this.min / 60;
  }

  /** after 20:00 – the clock is hidden, nothing else happens */
  get late(): boolean {
    return this.min >= DAY_END;
  }

  /** weather now (the dominant one of the blend) */
  get weather(): Weather {
    return this.hour < this.hc ? this.w0 : this.w1;
  }

  /** outside air temperature (°C) */
  get temp(): number {
    const a = WEATHER[this.w0];
    const b = WEATHER[this.w1];
    const k = this.blendK();
    const base = a.temp + (b.temp - a.temp) * k;
    const amp = a.amp + (b.amp - a.amp) * k;
    const hr = this.override === 'night' ? 2 : this.override === 'evening' ? 20 : this.hour;
    return base + amp * Math.cos(((hr - 15) / 24) * Math.PI * 2) - (this.override === 'night' ? 2 : 0);
  }

  private blendK(): number {
    return THREE.MathUtils.clamp((this.hour - this.hc) / 0.6 + 0.5, 0, 1);
  }

  /** finale scenes: 'day' returns to the clock-driven look */
  setOverride(t: 'day' | 'evening' | 'night' | 'dawn'): void {
    this.override = t === 'day' ? null : t;
    this.apply();
  }

  serialize(): { min: number; w0: Weather; w1: Weather; hc: number; day: number; cover: number } {
    return { min: this.min, w0: this.w0, w1: this.w1, hc: this.hc, day: this.day, cover: this.cover };
  }

  restore(d?: { min: number; w0: Weather; w1: Weather; hc: number; day: number; cover: number }): void {
    if (!d) return;
    Object.assign(this, { min: d.min, w0: d.w0, w1: d.w1, hc: d.hc, day: d.day, cover: d.cover ?? 0 });
    this.apply();
  }

  /** player outdoors, not under a roof */
  private outdoors(): boolean {
    const p = this.g.player.pos;
    return !this.g.garden.isInsideHouse(p.x, p.z, p.y);
  }

  update(dt: number, clockRuns: boolean): void {
    if (clockRuns && this.min < DAY_END) this.min = Math.min(DAY_END, this.min + dt * RATE);
    const a = WEATHER[this.w0];
    const b = WEATHER[this.w1];
    const k = this.blendK();
    this.cloud = a.cloud + (b.cloud - a.cloud) * k;
    this.rain = a.rain + (b.rain - a.rain) * k;
    this.snow = a.snow + (b.snow - a.snow) * k;
    this.storm = (k < 0.5 ? a : b).storm;
    // snow settles / melts
    if (this.snow > 0.3) this.cover = Math.min(1, this.cover + dt * 0.006 * this.snow);
    else if (this.temp > 1) this.cover = Math.max(0, this.cover - dt * 0.002 * (this.temp - 1));
    this.precip(dt);
    this.lightning(dt);
    this.apply();
    // moon and stars: gone behind heavy clouds, rain or snow
    const clear = THREE.MathUtils.clamp(1 - Math.max(0, this.cloud - 0.3) / 0.55 - (this.rain + this.snow) * 0.8, 0, 1);
    this.nightSky.update(dt, this.g.rig.camera.position, this.dark, clear);
    this.hud();
  }

  private precip(dt: number): void {
    const cam = this.g.rig.camera.position;
    const out = this.outdoors();
    const rainOn = this.rain > 0.05 && out;
    this.rainMesh.visible = rainOn;
    if (rainOn) {
      const n = Math.floor((this.rainPos.length / 6) * Math.min(1, this.rain));
      const p = this.rainPos;
      const fall = 17 * dt;
      for (let i = 0; i < n; i++) {
        p[i * 6 + 1] -= fall;
        p[i * 6 + 4] -= fall;
        if (p[i * 6 + 4] < 0 || Math.abs(p[i * 6] - cam.x) > 20 || Math.abs(p[i * 6 + 2] - cam.z) > 20) this.seedDrop(i, false);
      }
      this.rainMesh.geometry.setDrawRange(0, n * 2);
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
    }
    const snowOn = this.snow > 0.05 && out;
    this.snowMesh.visible = snowOn;
    if (snowOn) {
      const p = this.snowPos;
      const n = Math.floor((p.length / 3) * Math.min(1, this.snow));
      const t = performance.now() / 1000;
      for (let i = 0; i < n; i++) {
        p[i * 3] += Math.sin(t * 0.7 + i) * 0.4 * dt + 0.25 * dt;
        p[i * 3 + 1] -= (1.1 + (i % 7) * 0.08) * dt;
        p[i * 3 + 2] += Math.cos(t * 0.5 + i * 1.3) * 0.35 * dt;
        if (p[i * 3 + 1] < 0 || Math.abs(p[i * 3] - cam.x) > 20 || Math.abs(p[i * 3 + 2] - cam.z) > 20) {
          p[i * 3] = cam.x + (Math.random() - 0.5) * 38;
          p[i * 3 + 1] = cam.y + 8 + Math.random() * 8;
          p[i * 3 + 2] = cam.z + (Math.random() - 0.5) * 38;
        }
      }
      this.snowMesh.geometry.setDrawRange(0, n);
      this.snowMesh.geometry.attributes.position.needsUpdate = true;
    }
    // sounds
    const rv = Math.min(1, this.rain) * (out ? 0.7 : 0.25);
    if (rv > 0.02) {
      this.rainLoop ??= this.g.loop('rain');
      this.rainLoop.setVolume(rv);
    } else if (this.rainLoop) {
      this.rainLoop.stop();
      this.rainLoop = null;
    }
    const wv = (this.storm ? 0.5 : 0) + this.snow * 0.35;
    if (wv > 0.02) {
      this.windLoop ??= this.g.loop('wind');
      this.windLoop.setVolume(wv * (out ? 1 : 0.4));
    } else if (this.windLoop) {
      this.windLoop.stop();
      this.windLoop = null;
    }
  }

  private lightning(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.thunderAt >= 0) {
      this.thunderAt -= dt;
      if (this.thunderAt < 0) this.g.sfx('thunder', { volume: 0.8 + Math.random() * 0.3, pitch: 0.85 + Math.random() * 0.3 });
    }
    if (!this.storm) return;
    this.boltT -= dt;
    if (this.boltT <= 0) {
      this.boltT = 6 + Math.random() * 10;
      this.flash = 1;
      setTimeout(() => (this.flash = 0.7), 140);
      this.thunderAt = 0.4 + Math.random() * 1.6;
    }
  }

  /** set sky, sun, fog, clouds and the snow cover from the clock + weather (+ finale override) */
  apply(): void {
    const g = this.g;
    let P: Omit<Key, 'h'>;
    let hr = this.hour;
    if (this.override) {
      P = OVERRIDE[this.override];
      hr = this.override === 'dawn' ? 6.5 : 19.5;
    } else {
      hr = Math.min(20, hr);
      let i = 0;
      while (i < KEYS.length - 2 && hr > KEYS[i + 1].h) i++;
      const A = KEYS[i];
      const B = KEYS[i + 1];
      const t = THREE.MathUtils.clamp((hr - A.h) / (B.h - A.h), 0, 1);
      const mix = (x: string, y: string) => '#' + ca.set(x).lerp(cb.set(y), t).getHexString();
      P = {
        top: mix(A.top, B.top),
        hor: mix(A.hor, B.hor),
        sun: mix(A.sun, B.sun),
        si: A.si + (B.si - A.si) * t,
        hi: A.hi + (B.hi - A.hi) * t,
        fogN: A.fogN + (B.fogN - A.fogN) * t,
        fogF: A.fogF + (B.fogF - A.fogF) * t,
      };
    }
    const c = this.cloud;
    const wet = Math.min(1, this.rain + this.snow);
    const light = THREE.MathUtils.clamp(P.si / 2.6, 0.15, 1);
    const grey = ca.set('#8b96a2').multiplyScalar(0.35 + 0.65 * light);
    g.skyU.top.value.set(P.top).lerp(grey, c * 0.8);
    g.skyU.horizon.value.set(P.hor).lerp(cb.set('#aab3bb').multiplyScalar(0.35 + 0.65 * light), c * 0.7);
    const fog = g.scene.fog as THREE.Fog;
    fog.color.copy(g.skyU.horizon.value);
    fog.near = P.fogN * (1 - 0.5 * wet);
    fog.far = P.fogF * (1 - 0.4 * wet);
    g.sun.color.set(P.sun).lerp(cb.set('#d6dde4'), c * 0.8);
    g.sun.intensity = P.si * (1 - 0.68 * c);
    g.hemi.intensity = P.hi * (1 + 0.22 * c) + this.flash * 2.5;
    const night = this.override === 'night';
    g.hemi.color.set(night ? '#4a5a9a' : '#cfe8ff');
    g.hemi.groundColor.set(night ? '#101a10' : this.cover > 0.2 ? '#9aa3a8' : '#56703f');
    if (this.flash > 0) g.skyU.top.value.lerp(cb.set('#e8ecff'), this.flash * 0.6);
    // clouds: count + darkness by cover
    const n = Math.round(2 + c * (g.clouds.length - 2));
    g.clouds.forEach((cl, i) => (cl.visible = !night && i < n));
    const cc = ca.set('#ffffff').lerp(cb.set('#7d858d'), Math.max(0, c - 0.4) * 1.4).multiplyScalar(0.4 + 0.6 * light);
    for (const m of this.cloudMats) m.color.copy(cc);
    // sun travels east (+x) → south (+z) → west (−x); low in the morning and evening
    const s = THREE.MathUtils.clamp((hr - 6) / 14, 0, 1);
    const az = s * Math.PI;
    const el = THREE.MathUtils.degToRad(6 + Math.sin(s * Math.PI) * 52);
    this.sunOffset.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(52);
    // after sunset the light (and its glint on the pond) comes from the moon
    this.dark = this.override === 'night' ? 1 : this.override === 'evening' ? 0.12 : this.override === 'dawn' ? 0.08 : THREE.MathUtils.smoothstep(this.hour, 19, 20);
    if (this.dark > 0) {
      const sd = this.sunOffset.clone().normalize();
      this.sunOffset.copy(sd.lerp(MOON_DIR, THREE.MathUtils.smoothstep(this.dark, 0.3, 1)).normalize().multiplyScalar(52));
      if (!this.override) g.sun.color.lerp(cb.set('#b4c2f0'), 0.55 * this.dark);
    }
    // snow cover
    g.garden.groundMat.emissive.set('#e6edf5').multiplyScalar(this.cover * 0.55 * (0.4 + 0.6 * light));
  }

  private lastHud = '';
  private hud(): void {
    // no exact time on screen – the light and the sun tell the time of day
    const clock = '';
    const w = WEATHER[this.weather];
    // after dark the clear-sky icons show the moon instead of the sun
    const dark = this.override === 'night' || (this.late && this.override !== 'dawn');
    const icon = dark ? (NIGHT_ICON[this.weather] ?? w.icon) : w.icon;
    const wx = `${icon} ${L(w.cs, w.en)}`;
    const tmp = `${Math.round(this.temp)} °C`;
    const key = clock + wx + tmp;
    if (key === this.lastHud) return;
    this.lastHud = key;
    this.ui.clock.textContent = clock;
    this.ui.clock.style.display = 'none';
    this.ui.wx.textContent = wx;
    this.ui.temp.textContent = tmp;
    // the story needs neither: the player sees the weather and feels the cold (other modes keep the panel)
    if (this.g.mode === 'story') this.panel.style.display = 'none';
  }

  setVisible(v: boolean): void {
    this.panel.style.display = v ? '' : 'none';
  }
}
