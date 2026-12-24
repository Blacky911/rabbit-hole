// Procedural audio engine: every sound and every music track is synthesized at
// runtime with the Web Audio API (no asset files).
//
// Graph:  voices -> pan -> sfxBus ─┐            (sfxRev convolver -> sfxBus)
//         players -> fader -> musicBus -> musicComp ─┤-> master -> limiter -> clipper -> out
//
// Music is a bar-based sequencer driven by AudioContext time with look-ahead
// scheduling (timer only decides *when to schedule*, never *when to play*).

export type SfxName =
  | 'step_grass' | 'step_wood' | 'pickup' | 'ui_click' | 'ui_open' | 'ui_close' | 'error'
  | 'hammer' | 'saw' | 'build_done' | 'phone_ring' | 'write' | 'scale_beep' | 'eat_crunch' | 'pour_feed'
  | 'rabbit_squeak' | 'rabbit_thump' | 'mutant_growl' | 'mutant_roar' | 'mutant_bite' | 'mutant_stomp'
  | 'swing' | 'hit_blunt' | 'hit_cut' | 'hit_stab' | 'splat' | 'bone_crack'
  | 'pistol' | 'shotgun' | 'reload' | 'shell_drop' | 'empty_click' | 'chainsaw_start'
  | 'player_hurt' | 'player_death' | 'heal' | 'keypad' | 'keypad_wrong' | 'safe_open' | 'door' | 'drawer'
  | 'victory_sting' | 'mutation_sting' | 'grade_fanfare' | 'notify'
  | 'dog_bark' | 'dog_whine' | 'rifle' | 'bow' | 'bow_draw' | 'chew' | 'splash' | 'plop' | 'reel' | 'wood_split'
  | 'thunder' | 'fox_yelp' | 'pheasant' | 'deer_bark' | 'hare_squeal' | 'boar_grunt' | 'duck_quack' | 'badger_hiss' | 'stag_roar' | 'achievement' | 'squash' | 'shiver' | 'stomach' | 'coin';
export type MusicTrack = 'menu' | 'garden' | 'evening' | 'tension' | 'boss' | 'results';
export type LoopName = 'chainsaw' | 'rain' | 'heartbeat' | 'wind';
export interface PlayOpts { volume?: number; pitch?: number; /** stereo pan -1..1 */ pan?: number }
export interface LoopHandle { stop(): void; setVolume(v: number): void }

type BCtx = BaseAudioContext;
type Rng = () => number;

const rand = Math.random;
const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const EPS = 0.0001;

function mulberry(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────────── per-context resources ─────────────────────────────

class Kit {
  readonly noise: AudioBuffer;
  readonly impulse: AudioBuffer;
  private curves = new Map<number, Float32Array<ArrayBuffer>>();
  private ks = new Map<number, AudioBuffer>();
  constructor(readonly c: BCtx) {
    const sr = c.sampleRate;
    this.noise = c.createBuffer(1, sr * 2, sr);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
    // Stereo impulse: decaying noise, progressively darker (one-pole lowpass with falling coeff).
    const len = Math.floor(sr * 2.2);
    this.impulse = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const x = this.impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const tt = i / len;
        const coef = 0.9 - 0.75 * tt;
        lp += coef * (rand() * 2 - 1 - lp);
        const pre = i < sr * 0.012 ? 0 : 1; // short predelay
        x[i] = lp * Math.pow(1 - tt, 2.6) * pre * 0.5;
      }
    }
  }
  /** Soft-saturation curve, bounded to ±1. */
  curve(k: number): Float32Array<ArrayBuffer> {
    let cv = this.curves.get(k);
    if (!cv) {
      const n = 2048;
      cv = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / (n - 1) - 1;
        cv[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this.curves.set(k, cv);
    }
    return cv;
  }
  /** Karplus-Strong plucked string, cached per midi note. Returns buffer + rate fix for exact tuning. */
  pluck(m: number): { buf: AudioBuffer; rate: number } {
    const sr = this.c.sampleRate;
    const f = mtof(m);
    const N = Math.max(8, Math.round(sr / f - 0.5));
    let buf = this.ks.get(m);
    if (!buf) {
      const len = Math.floor(sr * 1.8);
      buf = this.c.createBuffer(1, len, sr);
      const y = buf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < N; i++) {
        lp += 0.55 * (rand() * 2 - 1 - lp);
        y[i] = lp;
      }
      const damp = 0.9965 - Math.max(0, m - 60) * 0.00008;
      for (let i = N; i < len; i++) y[i] = damp * 0.5 * (y[i - N] + y[i - N - 1 < 0 ? 0 : i - N - 1]);
      let pk = 0;
      for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(y[i]));
      const norm = pk > 0 ? 0.9 / pk : 1;
      for (let i = 0; i < len; i++) y[i] *= norm;
      // fade tail to avoid click at buffer end
      const fl = Math.floor(sr * 0.05);
      for (let i = 0; i < fl; i++) y[len - 1 - i] *= i / fl;
      this.ks.set(m, buf);
    }
    return { buf, rate: f / (sr / (N + 0.5)) };
  }
}

interface Graph {
  ctx: BCtx;
  kit: Kit;
  master: GainNode;
  sfx: GainNode;
  sfxRev: ConvolverNode;
  music: GainNode;
}

function buildGraph(ctx: BCtx): Graph {
  const kit = new Kit(ctx);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.15;
  // Final safety clipper: linear to 0.85, soft knee, never reaches 1.0.
  const clip = ctx.createWaveShaper();
  const n = 4096;
  const cv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const ax = Math.abs(x);
    cv[i] = ax <= 0.85 ? x : Math.sign(x) * (0.85 + 0.13 * Math.tanh((ax - 0.85) / 0.13));
  }
  clip.curve = cv;
  const master = ctx.createGain();
  master.connect(limiter).connect(clip).connect(ctx.destination);

  const sfx = ctx.createGain();
  sfx.connect(master);
  const sfxRev = ctx.createConvolver();
  sfxRev.buffer = kit.impulse;
  sfxRev.connect(sfx);

  const musicComp = ctx.createDynamicsCompressor();
  // NB: DynamicsCompressorNode applies automatic make-up gain, so trim after it.
  musicComp.threshold.value = -14;
  musicComp.knee.value = 10;
  musicComp.ratio.value = 3;
  musicComp.attack.value = 0.02;
  musicComp.release.value = 0.3;
  const music = ctx.createGain();
  const musicTrim = ctx.createGain();
  musicTrim.gain.value = 0.5;
  music.connect(musicComp).connect(musicTrim).connect(master);
  return { ctx, kit, master, sfx, sfxRev, music };
}

// ───────────────────────────── synthesis helpers ─────────────────────────────

/** Voice environment: context, kit, output, start time, pitch multiplier. */
interface E { c: BCtx; k: Kit; o: AudioNode; t: number; p: number }

/** AR envelope with optional hold: 0 -> peak (a) -> hold (s) -> exp decay (d). */
function env(p: AudioParam, t: number, peak: number, a: number, d: number, s = 0): void {
  p.setValueAtTime(EPS, t);
  p.linearRampToValueAtTime(Math.max(peak, EPS), t + a);
  if (s > 0) p.setValueAtTime(Math.max(peak, EPS), t + a + s);
  p.exponentialRampToValueAtTime(EPS, t + a + s + d);
}

interface ToneO {
  type?: OscillatorType; f: number; f2?: number; sweep?: number;
  t?: number; a?: number; s?: number; d: number; g: number; dest?: AudioNode; detune?: number;
}
function tone(e: E, o: ToneO): { osc: OscillatorNode; g: GainNode; t: number } {
  const t = e.t + (o.t ?? 0);
  const a = o.a ?? 0.002;
  const s = o.s ?? 0;
  const osc = e.c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f * e.p, t);
  if (o.f2 !== undefined) osc.frequency.exponentialRampToValueAtTime(o.f2 * e.p, t + (o.sweep ?? a + s + o.d));
  if (o.detune) osc.detune.value = o.detune;
  const g = e.c.createGain();
  env(g.gain, t, o.g, a, o.d, s);
  osc.connect(g).connect(o.dest ?? e.o);
  osc.start(t);
  osc.stop(t + a + s + o.d + 0.05);
  return { osc, g, t };
}

interface NoiseO {
  t?: number; a?: number; s?: number; d: number; g: number;
  ft?: BiquadFilterType; f?: number; f2?: number; sweep?: number; q?: number; dest?: AudioNode; rate?: number;
}
function noise(e: E, o: NoiseO): { src: AudioBufferSourceNode; fl: BiquadFilterNode | null; g: GainNode; t: number } {
  const t = e.t + (o.t ?? 0);
  const a = o.a ?? 0.002;
  const s = o.s ?? 0;
  const src = e.c.createBufferSource();
  src.buffer = e.k.noise;
  src.loop = true;
  src.playbackRate.value = o.rate ?? 1;
  const g = e.c.createGain();
  env(g.gain, t, o.g, a, o.d, s);
  let fl: BiquadFilterNode | null = null;
  if (o.ft) {
    fl = e.c.createBiquadFilter();
    fl.type = o.ft;
    const f = clamp((o.f ?? 1000) * e.p, 20, 20000);
    fl.frequency.setValueAtTime(f, t);
    if (o.f2 !== undefined) fl.frequency.exponentialRampToValueAtTime(clamp(o.f2 * e.p, 20, 20000), t + (o.sweep ?? a + s + o.d));
    if (o.q !== undefined) fl.Q.value = o.q;
    src.connect(fl).connect(g);
  } else src.connect(g);
  g.connect(o.dest ?? e.o);
  src.start(t, rand() * 1.5);
  src.stop(t + a + s + o.d + 0.05);
  return { src, fl, g, t };
}

function filt(e: E, type: BiquadFilterType, f: number, q = 0.7, dest?: AudioNode): BiquadFilterNode {
  const fl = e.c.createBiquadFilter();
  fl.type = type;
  fl.frequency.value = clamp(f * e.p, 20, 20000);
  fl.Q.value = q;
  fl.connect(dest ?? e.o);
  return fl;
}

/** Distortion stage; returns its input node. */
function shaper(e: E, k: number, out: number, dest?: AudioNode): AudioNode {
  const ws = e.c.createWaveShaper();
  ws.curve = e.k.curve(k);
  ws.oversample = '2x';
  const g = e.c.createGain();
  g.gain.value = out;
  ws.connect(g).connect(dest ?? e.o);
  return ws;
}

/** Gain node whose gain is amplitude-modulated by an LFO (base ± depth). */
function amp(e: E, rate: number, base: number, depth: number, dur: number, type: OscillatorType = 'sine', dest?: AudioNode): GainNode {
  const g = e.c.createGain();
  g.gain.value = base;
  const lfo = e.c.createOscillator();
  lfo.type = type;
  lfo.frequency.value = rate;
  const lg = e.c.createGain();
  lg.gain.value = depth;
  lfo.connect(lg).connect(g.gain);
  lfo.start(e.t);
  lfo.stop(e.t + dur + 0.1);
  g.connect(dest ?? e.o);
  return g;
}

/** Brass-ish note: detuned saws through an enveloped lowpass. */
function brass(c: BCtx, dest: AudioNode, t: number, f: number, len: number, g: number): void {
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(f * 1.5, t);
  lp.frequency.linearRampToValueAtTime(Math.min(f * 7, 6000), t + 0.05);
  lp.frequency.exponentialRampToValueAtTime(f * 3, t + 0.05 + Math.max(0.1, len));
  const vca = c.createGain();
  env(vca.gain, t, g, 0.03, 0.18, Math.max(0, len - 0.05));
  lp.connect(vca).connect(dest);
  for (const dt of [-8, 7]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    o.detune.value = dt;
    o.connect(lp);
    o.start(t);
    o.stop(t + len + 0.3);
  }
}

/** Wooden creak: buzzy saw with jittery pitch through a resonant bandpass. */
function creak(e: E, t0: number, dur: number, f0: number, f1: number, g: number): void {
  const bp = filt(e, 'bandpass', 900, 7);
  const bp2 = filt(e, 'bandpass', 1900, 9);
  const vca = e.c.createGain();
  const t = e.t + t0;
  env(vca.gain, t, g, 0.08, 0.2, dur - 0.28);
  vca.connect(bp);
  vca.connect(bp2);
  const o = e.c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * e.p, t);
  const steps = Math.floor(dur / 0.06);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    o.frequency.linearRampToValueAtTime((f0 + (f1 - f0) * Math.sin(k * Math.PI * 0.8)) * e.p * (0.85 + rand() * 0.3), t + i * 0.06);
  }
  o.connect(vca);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function thud(e: E, t: number, f: number, g: number, d = 0.15): void {
  tone(e, { t, f, f2: f * 0.45, d, g });
  noise(e, { t, d: d * 0.6, g: g * 0.6, ft: 'lowpass', f: 600 });
}

// ───────────────────────────── SFX definitions ─────────────────────────────

interface Sfx { f: (e: E) => number; vol?: number; rev?: number; vary?: number }

const SFX: Record<SfxName, Sfx> = {
  step_grass: { vol: 1.4, vary: 0.15, f: (e) => {
    noise(e, { a: 0.006, d: 0.09, g: 0.5, ft: 'bandpass', f: 1800 + rand() * 1200, f2: 1100, q: 0.9 });
    noise(e, { t: 0.015 + rand() * 0.02, d: 0.06, g: 0.22, ft: 'highpass', f: 4500 });
    noise(e, { d: 0.05, g: 0.25, ft: 'lowpass', f: 300 });
    return 0.15;
  } },
  step_wood: { vol: 1.2, rev: 0.1, vary: 0.12, f: (e) => {
    tone(e, { type: 'triangle', f: 190, f2: 110, d: 0.09, g: 0.5 });
    noise(e, { d: 0.035, g: 0.35, ft: 'bandpass', f: 1100, q: 2 });
    tone(e, { f: 420 + rand() * 80, d: 0.06, g: 0.15 });
    return 0.14;
  } },
  pickup: { vol: 1.0, rev: 0.2, f: (e) => {
    tone(e, { type: 'triangle', f: 988, d: 0.08, g: 0.3 });
    tone(e, { type: 'triangle', t: 0.07, f: 1319, d: 0.2, g: 0.3 });
    tone(e, { t: 0.07, f: 2637, d: 0.12, g: 0.08 });
    return 0.32;
  } },
  ui_click: { vol: 1.2, f: (e) => {
    tone(e, { f: 1600, f2: 1100, d: 0.025, g: 0.3 });
    noise(e, { d: 0.012, g: 0.15, ft: 'highpass', f: 3000 });
    return 0.06;
  } },
  ui_open: { vol: 1.1, rev: 0.1, f: (e) => {
    tone(e, { type: 'triangle', f: 500, f2: 1000, sweep: 0.1, d: 0.14, g: 0.25 });
    tone(e, { t: 0.05, f: 1000, f2: 1500, d: 0.1, g: 0.12 });
    return 0.2;
  } },
  ui_close: { vol: 1.1, rev: 0.1, f: (e) => {
    tone(e, { type: 'triangle', f: 900, f2: 450, sweep: 0.1, d: 0.14, g: 0.25 });
    tone(e, { t: 0.04, f: 600, f2: 350, d: 0.1, g: 0.12 });
    return 0.2;
  } },
  error: { vol: 0.55, f: (e) => {
    const lp = filt(e, 'lowpass', 1400);
    tone(e, { type: 'square', f: 233, d: 0.09, s: 0.03, g: 0.22, dest: lp });
    tone(e, { type: 'square', t: 0.13, f: 175, d: 0.16, s: 0.04, g: 0.22, dest: lp });
    return 0.36;
  } },
  hammer: { vol: 1.3, rev: 0.25, vary: 0.1, f: (e) => {
    tone(e, { f: 260, f2: 120, d: 0.1, g: 0.8 });
    noise(e, { d: 0.035, g: 0.6, ft: 'bandpass', f: 2400, q: 1.5 });
    noise(e, { d: 0.08, g: 0.4, ft: 'lowpass', f: 600 });
    tone(e, { f: 1270 + rand() * 60, d: 0.22, g: 0.07 });
    tone(e, { f: 1910 + rand() * 90, d: 0.16, g: 0.05 });
    return 0.3;
  } },
  saw: { vol: 0.7, rev: 0.1, f: (e) => {
    for (let i = 0; i < 4; i++) {
      const t = i * 0.2 + rand() * 0.02;
      const up = i % 2 === 0;
      const am = amp({ ...e, t: e.t + t }, 70 + rand() * 40, 0.55, 0.45, 0.2, 'square');
      noise(e, { t, a: 0.06, d: 0.12, g: 0.5, ft: 'bandpass', f: up ? 1400 : 2600, f2: up ? 2600 : 1400, q: 3, dest: am });
      noise(e, { t, a: 0.05, d: 0.1, g: 0.08, ft: 'highpass', f: 5000 });
    }
    return 0.9;
  } },
  build_done: { vol: 0.75, rev: 0.4, f: (e) => {
    SFX.hammer.f(e);
    [72, 76, 79, 84].forEach((m, i) => {
      const t = 0.12 + i * 0.09;
      tone(e, { t, f: mtof(m), d: 0.5, g: 0.2 });
      tone(e, { t, f: mtof(m) * 2, d: 0.25, g: 0.06 });
      tone(e, { t, type: 'triangle', f: mtof(m) / 2, d: 0.3, g: 0.06 });
    });
    return 1.1;
  } },
  phone_ring: { vol: 0.6, rev: 0.15, vary: 0, f: (e) => {
    for (const t of [0, 0.55]) {
      const am = amp({ ...e, t: e.t + t }, 22, 0.5, 0.5, 0.45, 'square');
      tone(e, { t, type: 'triangle', f: 1100, a: 0.01, s: 0.32, d: 0.12, g: 0.28, dest: am });
      tone(e, { t, type: 'triangle', f: 1370, a: 0.01, s: 0.32, d: 0.12, g: 0.2, dest: am });
    }
    return 1.1;
  } },
  write: { vol: 1.2, f: (e) => {
    let t = 0;
    for (let i = 0; i < 5; i++) {
      const d = 0.04 + rand() * 0.08;
      noise(e, { t, a: 0.01, d, g: 0.2, ft: 'bandpass', f: 2500 + rand() * 2000, f2: 2500 + rand() * 2000, q: 1.2 });
      t += d + 0.02 + rand() * 0.05;
    }
    return t + 0.05;
  } },
  scale_beep: { vol: 0.8, vary: 0, f: (e) => {
    tone(e, { f: 2100, a: 0.002, s: 0.08, d: 0.03, g: 0.25 });
    tone(e, { type: 'square', f: 2100, a: 0.002, s: 0.08, d: 0.03, g: 0.03 });
    return 0.14;
  } },
  eat_crunch: { vol: 1.1, f: (e) => {
    for (let i = 0; i < 4; i++) {
      const t = i * 0.065 + rand() * 0.02;
      noise(e, { t, d: 0.03 + rand() * 0.03, g: 0.5, ft: 'bandpass', f: 1200 + rand() * 2500, q: 1.5 });
      noise(e, { t, d: 0.05, g: 0.3, ft: 'lowpass', f: 400 });
    }
    return 0.35;
  } },
  pour_feed: { vol: 0.65, f: (e) => {
    for (let i = 0; i < 45; i++) {
      const t = Math.pow(rand(), 0.8) * 0.9;
      noise(e, { t, a: 0.001, d: 0.012, g: 0.3, ft: 'bandpass', f: 2500 + rand() * 4000, q: 4 });
    }
    noise(e, { a: 0.1, s: 0.6, d: 0.2, g: 0.06, ft: 'highpass', f: 2000 });
    return 1.0;
  } },
  rabbit_squeak: { vol: 1.4, rev: 0.12, vary: 0.15, f: (e) => {
    const chirp = (t0: number, g: number): void => {
      const t = e.t + t0;
      for (const [type, mul, gg] of [['sine', 1, g], ['triangle', 2, g * 0.15]] as const) {
        const o = e.c.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(1600 * mul * e.p, t);
        o.frequency.linearRampToValueAtTime(2700 * mul * e.p, t + 0.05);
        o.frequency.exponentialRampToValueAtTime(1900 * mul * e.p, t + 0.13);
        const vg = e.c.createGain();
        env(vg.gain, t, gg, 0.01, 0.12);
        o.connect(vg).connect(e.o);
        o.start(t);
        o.stop(t + 0.18);
      }
    };
    chirp(0, 0.3);
    if (rand() < 0.5) chirp(0.16, 0.2);
    return 0.35;
  } },
  rabbit_thump: { vol: 1.3, f: (e) => {
    tone(e, { f: 120, f2: 45, d: 0.14, g: 0.7 });
    noise(e, { d: 0.05, g: 0.4, ft: 'lowpass', f: 250 });
    return 0.2;
  } },
  mutant_growl: { vol: 0.8, rev: 0.3, vary: 0.12, f: (e) => {
    const dur = 1.1;
    const lp = filt(e, 'lowpass', 2600);
    const sh = shaper(e, 30, 0.35, lp);
    const bp = filt(e, 'bandpass', 350, 1.4, sh);
    bp.frequency.setValueAtTime(350 * e.p, e.t);
    bp.frequency.linearRampToValueAtTime(650 * e.p, e.t + 0.5);
    bp.frequency.linearRampToValueAtTime(400 * e.p, e.t + dur);
    const am = amp(e, 26 + rand() * 8, 0.6, 0.4, dur, 'sine', bp);
    for (const f of [62, 63.5, 60.7]) {
      const r = tone(e, { type: 'sawtooth', f, a: 0.08, s: 0.6, d: 0.4, g: 0.5, dest: am });
      r.osc.frequency.linearRampToValueAtTime(f * 1.15 * e.p, r.t + 0.4);
      r.osc.frequency.linearRampToValueAtTime(f * 0.9 * e.p, r.t + dur);
    }
    noise(e, { a: 0.1, s: 0.5, d: 0.4, g: 0.4, ft: 'bandpass', f: 300, q: 1, dest: am });
    return dur + 0.1;
  } },
  mutant_roar: { vol: 0.9, rev: 0.45, vary: 0.1, f: (e) => {
    const dur = 1.8;
    const lp = filt(e, 'lowpass', 3500);
    const sh = shaper(e, 50, 0.3, lp);
    const f1 = filt(e, 'bandpass', 500, 4, sh);
    const f2 = filt(e, 'bandpass', 1100, 5, sh);
    const mix = amp(e, 33, 0.7, 0.3, dur, 'sine', f1);
    mix.connect(f2);
    const t = e.t;
    for (const [fl, a, b, c] of [[f1, 500, 900, 450], [f2, 1100, 1900, 900]] as const) {
      fl.frequency.setValueAtTime(a * e.p, t);
      fl.frequency.linearRampToValueAtTime(b * e.p, t + 0.5);
      fl.frequency.exponentialRampToValueAtTime(c * e.p, t + dur);
    }
    for (const f of [95, 97, 93.5, 190]) {
      const r = tone(e, { type: 'sawtooth', f, a: 0.12, s: 0.9, d: 0.7, g: 0.6, dest: mix });
      r.osc.frequency.setValueAtTime(f * 0.8 * e.p, t);
      r.osc.frequency.linearRampToValueAtTime(f * 1.25 * e.p, t + 0.45);
      r.osc.frequency.exponentialRampToValueAtTime(f * 0.7 * e.p, t + dur);
    }
    noise(e, { a: 0.1, s: 0.8, d: 0.7, g: 0.6, ft: 'lowpass', f: 2000, dest: mix });
    tone(e, { f: 55, f2: 40, a: 0.1, s: 0.8, d: 0.6, g: 0.35 });
    return dur + 0.2;
  } },
  mutant_bite: { vol: 1.3, rev: 0.15, f: (e) => {
    noise(e, { d: 0.04, g: 0.7, ft: 'highpass', f: 2500 });
    const sh = shaper(e, 20, 0.5);
    tone(e, { type: 'square', f: 320, f2: 70, d: 0.1, g: 0.4, dest: sh });
    noise(e, { t: 0.03, d: 0.15, g: 0.45, ft: 'lowpass', f: 900, f2: 300, q: 6 });
    tone(e, { f: 140, f2: 60, d: 0.1, g: 0.5 });
    return 0.3;
  } },
  mutant_stomp: { vol: 0.95, rev: 0.35, vary: 0.08, f: (e) => {
    tone(e, { f: 90, f2: 28, d: 0.45, g: 1 });
    noise(e, { d: 0.25, g: 0.6, ft: 'lowpass', f: 300 });
    tone(e, { type: 'triangle', f: 45, d: 0.3, g: 0.4 });
    noise(e, { t: 0.01, d: 0.06, g: 0.25, ft: 'bandpass', f: 900, q: 1 });
    return 0.55;
  } },
  swing: { vol: 1.4, vary: 0.15, f: (e) => {
    const r = noise(e, { a: 0.08, d: 0.2, g: 0.55, ft: 'bandpass', f: 500, q: 1.8 });
    const fl = r.fl!;
    fl.frequency.cancelScheduledValues(r.t);
    fl.frequency.setValueAtTime(500 * e.p, r.t);
    fl.frequency.exponentialRampToValueAtTime(2200 * e.p, r.t + 0.12);
    fl.frequency.exponentialRampToValueAtTime(600 * e.p, r.t + 0.28);
    return 0.32;
  } },
  hit_blunt: { vol: 1.6, rev: 0.15, f: (e) => {
    tone(e, { f: 150, f2: 50, d: 0.18, g: 0.9 });
    noise(e, { d: 0.08, g: 0.6, ft: 'lowpass', f: 1500 });
    noise(e, { d: 0.12, g: 0.4, ft: 'bandpass', f: 400, q: 1 });
    noise(e, { d: 0.01, g: 0.3, ft: 'highpass', f: 3000 });
    return 0.25;
  } },
  hit_cut: { vol: 1.7, rev: 0.15, f: (e) => {
    noise(e, { d: 0.1, g: 0.5, ft: 'highpass', f: 2000, f2: 6000 });
    tone(e, { f: 3400 + rand() * 400, d: 0.1, g: 0.06 });
    noise(e, { t: 0.01, d: 0.12, g: 0.5, ft: 'bandpass', f: 900, q: 2 });
    tone(e, { f: 120, f2: 60, d: 0.08, g: 0.4 });
    return 0.22;
  } },
  hit_stab: { vol: 1.8, rev: 0.12, f: (e) => {
    noise(e, { d: 0.06, g: 0.5, ft: 'bandpass', f: 1400, q: 2 });
    tone(e, { f: 220, f2: 80, d: 0.12, g: 0.55 });
    noise(e, { t: 0.03, d: 0.14, g: 0.4, ft: 'lowpass', f: 700, f2: 250, q: 8 });
    return 0.25;
  } },
  splat: { vol: 1.4, rev: 0.2, f: (e) => {
    noise(e, { a: 0.005, d: 0.3, g: 0.6, ft: 'lowpass', f: 2200, f2: 250, q: 9 });
    noise(e, { d: 0.2, g: 0.3, ft: 'bandpass', f: 600, q: 1 });
    tone(e, { f: 90, f2: 50, d: 0.12, g: 0.4 });
    for (let i = 0; i < 6; i++) {
      const f = 500 + rand() * 700;
      tone(e, { t: 0.05 + rand() * 0.3, f, f2: f * 0.5, d: 0.04, g: 0.15 });
    }
    return 0.45;
  } },
  bone_crack: { vol: 0.85, rev: 0.15, f: (e) => {
    for (let i = 0; i < 5; i++) {
      const t = i * 0.012 + rand() * 0.008;
      noise(e, { t, a: 0.0005, d: 0.012, g: 0.7, ft: 'highpass', f: 1800 });
      tone(e, { t, type: 'square', f: 900 + rand() * 600, d: 0.015, g: 0.08 });
    }
    noise(e, { d: 0.1, g: 0.5, ft: 'bandpass', f: 350, q: 2 });
    tone(e, { f: 180, f2: 90, d: 0.06, g: 0.3 });
    return 0.2;
  } },
  pistol: { vol: 1.4, rev: 0.35, vary: 0.06, f: (e) => {
    const sh = shaper(e, 20, 0.6);
    noise(e, { a: 0.001, d: 0.03, g: 0.9, ft: 'highpass', f: 1200 });
    noise(e, { a: 0.001, d: 0.14, g: 0.8, ft: 'bandpass', f: 1800, f2: 700, q: 0.7, dest: sh });
    tone(e, { f: 180, f2: 45, d: 0.14, g: 0.9, dest: sh });
    noise(e, { t: 0.03, a: 0.02, d: 0.35, g: 0.15, ft: 'lowpass', f: 1200 });
    return 0.5;
  } },
  rifle: { vol: 1.35, rev: 0.4, vary: 0.05, f: (e) => {
    const sh = shaper(e, 25, 0.6);
    noise(e, { a: 0.001, d: 0.025, g: 1, ft: 'highpass', f: 1600 });
    noise(e, { a: 0.001, d: 0.12, g: 0.9, ft: 'bandpass', f: 2200, f2: 800, q: 0.8, dest: sh });
    tone(e, { f: 150, f2: 40, d: 0.12, g: 0.9, dest: sh });
    noise(e, { t: 0.04, d: 0.03, g: 0.2, ft: 'bandpass', f: 3500, q: 6 });
    return 0.35;
  } },
  dog_bark: { vol: 1.2, rev: 0.25, vary: 0.1, f: (e) => {
    const woof = (t0: number, g: number): void => {
      const t = e.t + t0;
      const sh = shaper(e, 8, 0.5);
      const bp = e.c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900 * e.p, t);
      bp.frequency.exponentialRampToValueAtTime(500 * e.p, t + 0.14);
      bp.Q.value = 1.2;
      bp.connect(sh);
      const o = e.c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420 * e.p, t);
      o.frequency.exponentialRampToValueAtTime(230 * e.p, t + 0.15);
      const vg = e.c.createGain();
      env(vg.gain, t, g, 0.008, 0.16);
      o.connect(vg).connect(bp);
      o.start(t);
      o.stop(t + 0.2);
      noise(e, { t: t0, a: 0.005, d: 0.1, g: g * 0.5, ft: 'bandpass', f: 1500, q: 1 });
    };
    woof(0, 0.7);
    if (rand() < 0.6) woof(0.22, 0.55);
    return 0.5;
  } },
  dog_whine: { vol: 0.8, rev: 0.2, f: (e) => {
    tone(e, { f: 900, f2: 1300, d: 0.35, g: 0.25 });
    tone(e, { t: 0.3, f: 1250, f2: 800, d: 0.3, g: 0.2 });
    return 0.7;
  } },
  bow: { vol: 1.2, rev: 0.2, vary: 0.08, f: (e) => {
    // string twang + the arrow's whoosh
    tone(e, { type: 'triangle', f: 160, f2: 120, d: 0.22, g: 0.55 });
    tone(e, { f: 320, f2: 240, d: 0.12, g: 0.2 });
    noise(e, { a: 0.002, d: 0.02, g: 0.5, ft: 'bandpass', f: 1800, q: 3 });
    noise(e, { t: 0.02, a: 0.04, d: 0.18, g: 0.3, ft: 'bandpass', f: 900, f2: 2600, q: 1.5 });
    return 0.4;
  } },
  bow_draw: { vol: 0.9, rev: 0.1, f: (e) => {
    creak(e, 0, 0.42, 140, 230, 0.35);
    noise(e, { d: 0.03, g: 0.3, ft: 'bandpass', f: 2500, q: 4 });
    return 0.5;
  } },
  splash: { vol: 1.0, rev: 0.25, vary: 0.12, f: (e) => {
    // a fish breaking the surface
    noise(e, { a: 0.005, d: 0.35, g: 0.7, ft: 'lowpass', f: 2600, f2: 500, sweep: 0.3 });
    for (let i = 0; i < 5; i++) tone(e, { t: 0.03 + i * 0.05 + rand() * 0.03, f: 700 + rand() * 900, f2: 1500 + rand() * 900, d: 0.04, g: 0.12 });
    return 0.5;
  } },
  plop: { vol: 0.8, rev: 0.2, vary: 0.15, f: (e) => {
    // bobber hitting the water
    tone(e, { f: 380, f2: 900, d: 0.08, g: 0.45 });
    noise(e, { t: 0.01, d: 0.12, g: 0.25, ft: 'bandpass', f: 1200, q: 2 });
    return 0.25;
  } },
  reel: { vol: 0.6, vary: 0.05, f: (e) => {
    // ratchety reel crank
    for (let i = 0; i < 10; i++) noise(e, { t: i * 0.045, d: 0.015, g: 0.5, ft: 'bandpass', f: 3800, q: 6 });
    return 0.5;
  } },
  wood_split: { vol: 1.1, rev: 0.25, vary: 0.08, f: (e) => {
    // axe biting in + the log cracking apart
    noise(e, { a: 0.001, d: 0.05, g: 0.9, ft: 'bandpass', f: 1800, q: 2 });
    tone(e, { f: 180, f2: 90, d: 0.12, g: 0.6 });
    creak(e, 0.04, 0.18, 300, 120, 0.4);
    noise(e, { t: 0.06, d: 0.2, g: 0.35, ft: 'lowpass', f: 1200 });
    return 0.45;
  } },
  thunder: { vol: 1.4, rev: 0.6, vary: 0.15, f: (e) => {
    // crack + long rolling rumble
    noise(e, { a: 0.002, d: 0.25, g: 0.7, ft: 'highpass', f: 1500 });
    noise(e, { t: 0.02, a: 0.05, d: 2.6, g: 1, ft: 'lowpass', f: 380, f2: 90, sweep: 2.2 });
    for (let i = 0; i < 4; i++) noise(e, { t: 0.4 + i * 0.45 + rand() * 0.2, a: 0.08, d: 0.7, g: 0.5 - i * 0.08, ft: 'lowpass', f: 220 });
    tone(e, { f: 48, f2: 30, d: 2.2, g: 0.5 });
    return 3.2;
  } },
  fox_yelp: { vol: 0.8, rev: 0.25, vary: 0.12, f: (e) => {
    for (let i = 0; i < 2; i++) {
      tone(e, { t: i * 0.26, type: 'sawtooth', f: 900, f2: 1500, d: 0.16, g: 0.35 });
      noise(e, { t: i * 0.26, d: 0.14, g: 0.2, ft: 'bandpass', f: 1800, q: 3 });
    }
    return 0.6;
  } },
  pheasant: { vol: 0.8, rev: 0.25, vary: 0.1, f: (e) => {
    tone(e, { type: 'square', f: 1300, f2: 900, d: 0.12, g: 0.25 });
    tone(e, { t: 0.14, type: 'square', f: 1250, f2: 820, d: 0.14, g: 0.22 });
    for (let i = 0; i < 6; i++) noise(e, { t: 0.3 + i * 0.05, d: 0.04, g: 0.35, ft: 'bandpass', f: 600, q: 1 });
    return 0.7;
  } },
  deer_bark: { vol: 0.9, rev: 0.4, vary: 0.1, f: (e) => {
    tone(e, { type: 'sawtooth', f: 420, f2: 260, d: 0.22, g: 0.4 });
    noise(e, { d: 0.2, g: 0.3, ft: 'bandpass', f: 700, q: 2 });
    return 0.4;
  } },
  boar_grunt: { vol: 1.0, rev: 0.3, vary: 0.12, f: (e) => {
    // two deep snorting grunts
    for (let i = 0; i < 2; i++) {
      tone(e, { t: i * 0.28, type: 'sawtooth', f: 110, f2: 75, d: 0.2, g: 0.45 });
      noise(e, { t: i * 0.28, d: 0.18, g: 0.35, ft: 'lowpass', f: 500 });
    }
    return 0.6;
  } },
  duck_quack: { vol: 0.8, rev: 0.25, vary: 0.12, f: (e) => {
    // quack-quack-quack, nasal and falling
    for (let i = 0; i < 3; i++) {
      tone(e, { t: i * 0.17, type: 'square', f: 620 - i * 40, f2: 420, d: 0.12, g: 0.22 });
      noise(e, { t: i * 0.17, d: 0.1, g: 0.18, ft: 'bandpass', f: 1100, q: 4 });
    }
    return 0.6;
  } },
  badger_hiss: { vol: 0.7, rev: 0.15, vary: 0.15, f: (e) => {
    noise(e, { a: 0.02, d: 0.35, g: 0.4, ft: 'highpass', f: 2400 });
    tone(e, { t: 0.05, type: 'sawtooth', f: 240, f2: 180, d: 0.15, g: 0.18 });
    return 0.45;
  } },
  stag_roar: { vol: 1.1, rev: 0.6, vary: 0.08, f: (e) => {
    // the long rutting bellow
    tone(e, { type: 'sawtooth', f: 140, f2: 95, a: 0.1, d: 1.1, g: 0.45 });
    tone(e, { type: 'sawtooth', f: 280, f2: 190, a: 0.1, d: 1.0, g: 0.18 });
    noise(e, { a: 0.1, d: 1.0, g: 0.25, ft: 'bandpass', f: 600, q: 1.5 });
    return 1.3;
  } },
  hare_squeal: { vol: 0.7, rev: 0.2, vary: 0.15, f: (e) => {
    tone(e, { type: 'triangle', f: 1600, f2: 2200, d: 0.18, g: 0.35 });
    return 0.3;
  } },
  achievement: { vol: 0.8, rev: 0.35, f: (e) => {
    [72, 76, 79, 84].forEach((m, i) => tone(e, { t: i * 0.08, type: 'triangle', f: mtof(m), d: 0.35, g: 0.3 }));
    return 0.8;
  } },
  squash: { vol: 1.0, rev: 0.2, vary: 0.1, f: (e) => {
    // cartoon "bonk-splat"
    tone(e, { type: 'sine', f: 380, f2: 90, d: 0.18, g: 0.7 });
    noise(e, { t: 0.02, d: 0.12, g: 0.5, ft: 'lowpass', f: 900 });
    tone(e, { t: 0.12, type: 'triangle', f: 220, f2: 520, d: 0.25, g: 0.25 });
    return 0.45;
  } },
  shiver: { vol: 0.5, vary: 0.1, f: (e) => {
    for (let i = 0; i < 8; i++) noise(e, { t: i * 0.035, d: 0.025, g: 0.4, ft: 'bandpass', f: 2600, q: 4 });
    return 0.35;
  } },
  stomach: { vol: 0.8, vary: 0.15, f: (e) => {
    tone(e, { type: 'sawtooth', f: 90, f2: 140, d: 0.35, g: 0.25 });
    tone(e, { t: 0.3, type: 'sawtooth', f: 130, f2: 70, d: 0.4, g: 0.22 });
    return 0.8;
  } },
  chew: { vol: 1.1, vary: 0.15, f: (e) => {
    for (let i = 0; i < 3; i++) {
      noise(e, { t: i * 0.11, d: 0.05, g: 0.5, ft: 'bandpass', f: 1300 + rand() * 900, q: 1.5 });
      tone(e, { t: i * 0.11, f: 120, f2: 70, d: 0.05, g: 0.25 });
    }
    return 0.4;
  } },
  shotgun: { vol: 1.3, rev: 0.5, vary: 0.05, f: (e) => {
    const sh = shaper(e, 15, 0.55);
    noise(e, { a: 0.001, d: 0.04, g: 0.9, ft: 'highpass', f: 1000 });
    noise(e, { a: 0.002, d: 0.55, g: 1, ft: 'lowpass', f: 4000, f2: 300, sweep: 0.3, dest: sh });
    tone(e, { f: 110, f2: 32, sweep: 0.3, d: 0.5, g: 1 });
    tone(e, { type: 'triangle', f: 70, f2: 30, d: 0.3, g: 0.5, dest: sh });
    noise(e, { t: 0.05, a: 0.05, d: 0.9, g: 0.22, ft: 'lowpass', f: 700 });
    return 1.3;
  } },
  reload: { vol: 0.7, rev: 0.12, f: (e) => {
    noise(e, { d: 0.03, g: 0.7, ft: 'bandpass', f: 3200, q: 5 });
    tone(e, { f: 2100, d: 0.06, g: 0.15 });
    noise(e, { t: 0.08, a: 0.03, d: 0.1, g: 0.25, ft: 'bandpass', f: 1500, f2: 3000, q: 3 });
    noise(e, { t: 0.28, d: 0.04, g: 0.8, ft: 'bandpass', f: 2400, q: 4 });
    tone(e, { t: 0.28, type: 'square', f: 1400, d: 0.03, g: 0.1 });
    tone(e, { t: 0.28, f: 300, f2: 150, d: 0.06, g: 0.3 });
    return 0.45;
  } },
  shell_drop: { vol: 0.9, rev: 0.15, vary: 0.1, f: (e) => {
    [0, 0.14, 0.24, 0.31, 0.36].forEach((t, i) => {
      const a = Math.pow(0.65, i);
      const j = 1 + rand() * 0.05;
      tone(e, { t, f: 3100 * j, d: 0.06, g: 0.14 * a });
      tone(e, { t, f: 4700 * j, d: 0.04, g: 0.09 * a });
      tone(e, { t, f: 6900 * j, d: 0.03, g: 0.05 * a });
      noise(e, { t, d: 0.008, g: 0.2 * a, ft: 'highpass', f: 5000 });
    });
    return 0.5;
  } },
  empty_click: { vol: 1.3, f: (e) => {
    noise(e, { d: 0.012, g: 0.5, ft: 'highpass', f: 3000 });
    tone(e, { type: 'square', f: 2600, d: 0.015, g: 0.08 });
    tone(e, { t: 0.03, f: 1200, d: 0.02, g: 0.1 });
    return 0.08;
  } },
  chainsaw_start: { vol: 0.85, rev: 0.15, vary: 0.04, f: (e) => {
    noise(e, { a: 0.02, d: 0.25, g: 0.35, ft: 'bandpass', f: 600, f2: 1800, q: 2 });
    const lp = filt(e, 'lowpass', 2400);
    const sh = shaper(e, 25, 0.45, lp);
    for (const t of [0.35, 0.5, 0.62]) {
      tone(e, { t, type: 'sawtooth', f: 45 + rand() * 10, d: 0.08, g: 0.5, dest: sh });
      noise(e, { t, d: 0.06, g: 0.3, ft: 'bandpass', f: 800, dest: sh });
    }
    const t0 = 0.75;
    const am = amp({ ...e, t: e.t + t0 }, 30, 0.6, 0.4, 1.2, 'sine', sh);
    const r = tone(e, { t: t0, type: 'sawtooth', f: 50, f2: 115, sweep: 0.4, a: 0.05, s: 0.6, d: 0.4, g: 0.7, dest: am });
    r.osc.frequency.setValueAtTime(115 * e.p, r.t + 0.45);
    r.osc.frequency.linearRampToValueAtTime(70 * e.p, r.t + 1.0);
    noise(e, { t: t0, a: 0.05, s: 0.6, d: 0.4, g: 0.25, ft: 'bandpass', f: 1500, dest: am });
    return 1.8;
  } },
  player_hurt: { vol: 1.4, rev: 0.12, vary: 0.12, f: (e) => {
    const mix = e.c.createGain();
    const b1 = filt(e, 'bandpass', 700, 5);
    const b2 = filt(e, 'bandpass', 1200, 6);
    mix.connect(b1);
    mix.connect(b2);
    tone(e, { type: 'sawtooth', f: 220, f2: 150, a: 0.01, d: 0.2, g: 1.4, dest: mix });
    tone(e, { f: 120, f2: 60, d: 0.1, g: 0.5 });
    noise(e, { d: 0.05, g: 0.3, ft: 'lowpass', f: 1200 });
    return 0.28;
  } },
  player_death: { vol: 0.85, rev: 0.4, vary: 0.03, f: (e) => {
    const mix = e.c.createGain();
    const b1 = filt(e, 'bandpass', 700, 4);
    const b2 = filt(e, 'bandpass', 1100, 5);
    b1.frequency.linearRampToValueAtTime(400 * e.p, e.t + 1.1);
    b2.frequency.linearRampToValueAtTime(800 * e.p, e.t + 1.1);
    mix.connect(b1);
    mix.connect(b2);
    tone(e, { type: 'sawtooth', f: 260, f2: 55, sweep: 1.1, a: 0.02, s: 0.3, d: 0.9, g: 1.2, dest: mix });
    thud(e, 0.9, 90, 0.8, 0.4);
    return 1.5;
  } },
  heal: { vol: 1.0, rev: 0.5, f: (e) => {
    [72, 76, 79, 83, 84, 88].forEach((m, i) => {
      const t = i * 0.07;
      tone(e, { t, f: mtof(m), d: 0.45, g: 0.12 });
      tone(e, { t, type: 'triangle', f: mtof(m) * 2, d: 0.2, g: 0.03, detune: 6 });
    });
    noise(e, { a: 0.2, d: 0.4, g: 0.04, ft: 'highpass', f: 6000 });
    return 1.0;
  } },
  keypad: { vol: 0.8, vary: 0, f: (e) => {
    const r = [697, 770, 852, 941][Math.floor(rand() * 4)];
    const c = [1209, 1336, 1477][Math.floor(rand() * 3)];
    tone(e, { f: r, a: 0.003, s: 0.07, d: 0.03, g: 0.18 });
    tone(e, { f: c, a: 0.003, s: 0.07, d: 0.03, g: 0.18 });
    return 0.12;
  } },
  keypad_wrong: { vol: 0.5, vary: 0, f: (e) => {
    const lp = filt(e, 'lowpass', 1500);
    tone(e, { type: 'square', f: 150, a: 0.005, s: 0.3, d: 0.06, g: 0.14, dest: lp });
    tone(e, { type: 'square', f: 157, a: 0.005, s: 0.3, d: 0.06, g: 0.14, dest: lp });
    return 0.4;
  } },
  safe_open: { vol: 0.75, rev: 0.3, f: (e) => {
    noise(e, { d: 0.06, g: 0.6, ft: 'bandpass', f: 800, q: 2 });
    tone(e, { f: 140, f2: 70, d: 0.1, g: 0.5 });
    noise(e, { t: 0.18, d: 0.08, g: 0.7, ft: 'bandpass', f: 600, q: 2 });
    tone(e, { t: 0.18, f: 110, f2: 55, d: 0.14, g: 0.6 });
    tone(e, { t: 0.18, f: 1700, d: 0.2, g: 0.05 });
    creak(e, 0.35, 0.95, 80, 130, 0.35);
    return 1.4;
  } },
  door: { vol: 0.75, rev: 0.3, f: (e) => {
    creak(e, 0, 0.8, 60, 100, 0.35);
    thud(e, 0.85, 100, 0.7, 0.2);
    return 1.1;
  } },
  drawer: { vol: 0.7, rev: 0.12, f: (e) => {
    const am = amp(e, 35, 0.6, 0.4, 0.4, 'square');
    noise(e, { a: 0.05, s: 0.2, d: 0.12, g: 0.45, ft: 'bandpass', f: 450, q: 1.5, dest: am });
    tone(e, { t: 0.36, f: 160, f2: 80, d: 0.08, g: 0.5 });
    noise(e, { t: 0.36, d: 0.04, g: 0.3, ft: 'lowpass', f: 1200 });
    return 0.55;
  } },
  victory_sting: { vol: 0.7, rev: 0.4, vary: 0, f: (e) => {
    const p = e.p;
    [72, 76, 79].forEach((m, i) => brass(e.c, e.o, e.t + i * 0.12, mtof(m) * p, 0.12, 0.12));
    for (const m of [60, 64, 67, 72]) brass(e.c, e.o, e.t + 0.4, mtof(m) * p, 0.9, 0.1);
    noise(e, { t: 0.4, d: 1.2, g: 0.08, ft: 'highpass', f: 6000 });
    tone(e, { t: 0.4, f: 65, f2: 60, d: 0.6, g: 0.5 });
    return 2.0;
  } },
  mutation_sting: { vol: 0.85, rev: 0.6, vary: 0, f: (e) => {
    tone(e, { f: 55, f2: 30, d: 1.2, g: 0.9 });
    noise(e, { d: 0.5, g: 0.5, ft: 'lowpass', f: 800 });
    const lp = filt(e, 'lowpass', 1800);
    lp.frequency.exponentialRampToValueAtTime(400, e.t + 2.2);
    const sh = shaper(e, 8, 0.6, lp);
    for (const m of [48, 49, 54, 55, 61]) {
      tone(e, { type: 'sawtooth', f: mtof(m), f2: mtof(m) * 0.7, sweep: 2.2, a: 0.02, s: 0.8, d: 1.2, g: 0.14, dest: sh, detune: rand() * 20 - 10 });
    }
    const scr = tone(e, { f: 1800, f2: 600, sweep: 1.6, a: 0.3, s: 0.6, d: 0.8, g: 0.05 });
    const vib = e.c.createOscillator();
    vib.frequency.value = 7;
    const vg = e.c.createGain();
    vg.gain.value = 40;
    vib.connect(vg).connect(scr.osc.frequency);
    vib.start(e.t);
    vib.stop(e.t + 2);
    return 2.6;
  } },
  grade_fanfare: { vol: 0.7, rev: 0.4, vary: 0, f: (e) => {
    for (let i = 0; i < 10; i++) noise(e, { t: i * 0.045, d: 0.04, g: 0.03 + i * 0.01, ft: 'highpass', f: 2000 });
    const seq: Array<[number, number, number]> = [[0.45, 67, 0.13], [0.6, 72, 0.13], [0.75, 76, 0.13], [0.9, 79, 0.35], [1.3, 76, 0.12], [1.45, 79, 0.8]];
    for (const [t, m, l] of seq) brass(e.c, e.o, e.t + t, mtof(m) * e.p, l, 0.13);
    brass(e.c, e.o, e.t + 1.45, mtof(72) * e.p, 0.8, 0.09);
    brass(e.c, e.o, e.t + 1.45, mtof(64) * e.p, 0.8, 0.08);
    noise(e, { t: 1.45, d: 1.0, g: 0.08, ft: 'highpass', f: 5000 });
    tone(e, { t: 1.45, f: 98, f2: 90, d: 0.5, g: 0.45 });
    return 2.5;
  } },
  coin: { vol: 0.8, rev: 0.25, vary: 0.04, f: (e) => {
    // cash-register "ka-ching": two bright metallic pings over a short rattle
    noise(e, { d: 0.06, g: 0.25, ft: 'bandpass', f: 3500, q: 2 });
    tone(e, { t: 0.04, type: 'triangle', f: 1975, d: 0.18, g: 0.25 });
    tone(e, { t: 0.11, type: 'triangle', f: 2637, d: 0.4, g: 0.28 });
    tone(e, { t: 0.11, f: 5274, d: 0.2, g: 0.05 });
    return 0.55;
  } },
  notify: { vol: 1.1, rev: 0.3, vary: 0, f: (e) => {
    tone(e, { f: 880, d: 0.25, g: 0.2 });
    tone(e, { t: 0.1, f: 1318.5, d: 0.35, g: 0.2 });
    tone(e, { t: 0.1, f: 2637, d: 0.15, g: 0.04 });
    return 0.5;
  } },
};

// ───────────────────────────── looping SFX ─────────────────────────────

/** Each returns a function that stops all its sources (at given time). */
const LOOPS: Record<LoopName, (e: E) => (t: number) => void> = {
  chainsaw: (e) => {
    const c = e.c;
    const lp = filt(e, 'lowpass', 2200);
    const sh = shaper(e, 25, 0.4, lp);
    const am = c.createGain();
    am.gain.value = 0.6;
    am.connect(sh);
    const lfo = c.createOscillator();
    lfo.frequency.value = 18;
    const lg = c.createGain();
    lg.gain.value = 0.35;
    lfo.connect(lg).connect(am.gain);
    const o1 = c.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 52;
    const o2 = c.createOscillator();
    o2.type = 'square';
    o2.frequency.value = 104;
    o2.detune.value = 12;
    const wob = c.createOscillator();
    wob.frequency.value = 3;
    const wg = c.createGain();
    wg.gain.value = 3;
    wob.connect(wg);
    wg.connect(o1.frequency);
    wg.connect(o2.frequency);
    const g2 = c.createGain();
    g2.gain.value = 0.4;
    o1.connect(am);
    o2.connect(g2).connect(am);
    const n = c.createBufferSource();
    n.buffer = e.k.noise;
    n.loop = true;
    const nb = filt(e, 'bandpass', 1500, 1, am);
    const ng = c.createGain();
    ng.gain.value = 0.3;
    n.connect(ng).connect(nb);
    const srcs = [lfo, o1, o2, wob, n];
    srcs.forEach((s) => s.start(e.t));
    return (t) => srcs.forEach((s) => s.stop(t));
  },
  rain: (e) => {
    const c = e.c;
    const mk = (type: BiquadFilterType, f: number, g: number): [AudioBufferSourceNode, BiquadFilterNode] => {
      const n = c.createBufferSource();
      n.buffer = e.k.noise;
      n.loop = true;
      n.playbackRate.value = 0.9 + rand() * 0.2;
      const gg = c.createGain();
      gg.gain.value = g;
      gg.connect(e.o);
      const fl = filt(e, type, f, 0.5, gg);
      n.connect(fl);
      return [n, fl];
    };
    const [a, af] = mk('lowpass', 4500, 0.18);
    const [b] = mk('lowpass', 900, 0.25);
    const [h] = mk('highpass', 6000, 0.05);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.13;
    const lg = c.createGain();
    lg.gain.value = 800;
    lfo.connect(lg).connect(af.frequency);
    const srcs = [a, b, h, lfo];
    srcs.forEach((s) => s.start(e.t));
    return (t) => srcs.forEach((s) => s.stop(t));
  },
  heartbeat: (e) => {
    const c = e.c;
    const sr = c.sampleRate;
    const len = Math.floor(sr * 0.86); // ~70 bpm
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const beat = (t0: number, a: number): void => {
      let ph = 0;
      for (let i = Math.floor(t0 * sr); i < len; i++) {
        const t = i / sr - t0;
        if (t > 0.25) break;
        const f = 45 + 25 * Math.exp(-t / 0.03);
        ph += (2 * Math.PI * f) / sr;
        d[i] += Math.sin(ph) * a * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.06);
      }
    };
    beat(0.01, 0.9);
    beat(0.24, 0.6);
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(filt(e, 'lowpass', 300));
    s.start(e.t);
    return (t) => s.stop(t);
  },
  wind: (e) => {
    const c = e.c;
    const n = c.createBufferSource();
    n.buffer = e.k.noise;
    n.loop = true;
    n.playbackRate.value = 0.5;
    const am = c.createGain();
    am.gain.value = 0.5;
    am.connect(e.o);
    const bp = filt(e, 'bandpass', 450, 1.2, am);
    const bp2 = filt(e, 'bandpass', 1100, 3, am);
    n.connect(bp);
    n.connect(bp2);
    const l1 = c.createOscillator();
    l1.frequency.value = 0.07;
    const l1g = c.createGain();
    l1g.gain.value = 250;
    l1.connect(l1g).connect(bp.frequency);
    const l2 = c.createOscillator();
    l2.frequency.value = 0.13;
    const l2g = c.createGain();
    l2g.gain.value = 0.3;
    l2.connect(l2g).connect(am.gain);
    const l3 = c.createOscillator();
    l3.frequency.value = 0.21;
    const l3g = c.createGain();
    l3g.gain.value = 500;
    l3.connect(l3g).connect(bp2.frequency);
    const srcs = [n, l1, l2, l3];
    srcs.forEach((s) => s.start(e.t));
    return (t) => srcs.forEach((s) => s.stop(t));
  },
};

// ───────────────────────────── music instruments ─────────────────────────────

type BassKind = 'soft' | 'drive' | 'sub' | 'pizz';

class Mus {
  private driveIn: AudioNode | null = null;
  readonly revLo: GainNode;
  readonly revHi: GainNode;
  constructor(readonly k: Kit, readonly c: BCtx, readonly out: AudioNode, rev: AudioNode) {
    this.revLo = c.createGain();
    this.revLo.gain.value = 0.15;
    this.revLo.connect(rev);
    this.revHi = c.createGain();
    this.revHi.gain.value = 0.45;
    this.revHi.connect(rev);
  }
  private vca(t: number, peak: number, a: number, hold: number, rel: number, wet?: AudioNode): GainNode {
    const g = this.c.createGain();
    env(g.gain, t, peak, a, rel, hold);
    g.connect(this.out);
    if (wet) g.connect(wet);
    return g;
  }
  private osc(type: OscillatorType, f: number, t: number, end: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(end);
    return o;
  }
  private nz(t: number, end: number, dest: AudioNode): void {
    const s = this.c.createBufferSource();
    s.buffer = this.k.noise;
    s.loop = true;
    s.connect(dest);
    s.start(t, rand() * 1.5);
    s.stop(end);
  }
  private bq(type: BiquadFilterType, f: number, q: number, dest: AudioNode): BiquadFilterNode {
    const b = this.c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(dest);
    return b;
  }
  private drive(): AudioNode {
    if (!this.driveIn) {
      const lp = this.bq('lowpass', 3200, 0.7, this.out);
      const g = this.c.createGain();
      g.gain.value = 0.25;
      g.connect(lp);
      g.connect(this.revLo);
      const ws = this.c.createWaveShaper();
      ws.curve = this.k.curve(18);
      ws.connect(g);
      this.driveIn = ws;
    }
    return this.driveIn;
  }

  pluck(t: number, m: number, vel: number, len = 1.6, bright = 5000): void {
    const { buf, rate } = this.k.pluck(m);
    const s = this.c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = this.vca(t, vel, 0.002, 0, len, this.revLo);
    s.connect(this.bq('lowpass', bright, 0.5, g));
    s.start(t);
    s.stop(t + len + 0.05);
  }
  bass(t: number, m: number, dur: number, vel: number, kind: BassKind = 'soft'): void {
    const f = mtof(m);
    if (kind === 'pizz') {
      const g = this.vca(t, vel, 0.004, 0, Math.min(dur, 0.35));
      const lp = this.bq('lowpass', f * 4, 1, g);
      this.osc('triangle', f, t, t + dur + 0.1, lp);
      this.osc('sawtooth', f, t, t + dur + 0.1, this.gain(0.3, lp));
      return;
    }
    if (kind === 'drive') {
      const g = this.c.createGain();
      env(g.gain, t, vel, 0.004, 0.08, Math.max(0, dur - 0.08));
      const lp = this.c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 4;
      lp.frequency.setValueAtTime(f * 12, t);
      lp.frequency.exponentialRampToValueAtTime(f * 3, t + dur);
      lp.connect(g).connect(this.drive());
      this.osc('sawtooth', f, t, t + dur + 0.1, lp);
      this.osc('square', f / 2, t, t + dur + 0.1, lp, 5);
      // clean sub under the distortion
      const sg = this.vca(t, vel * 0.6, 0.004, Math.max(0, dur - 0.08), 0.08);
      this.osc('sine', f / 2, t, t + dur + 0.1, sg);
      return;
    }
    if (kind === 'sub') {
      const g = this.vca(t, vel, 0.02, Math.max(0, dur - 0.15), 0.15);
      this.osc('sine', f, t, t + dur + 0.05, g);
      this.osc('triangle', f * 2, t, t + dur + 0.05, this.gain(0.15, g));
      return;
    }
    const g = this.vca(t, vel, 0.01, Math.max(0, dur * 0.4), dur * 0.6 + 0.1);
    const lp = this.bq('lowpass', 900, 0.7, this.gain(0.55, g));
    this.osc('triangle', f, t, t + dur + 0.2, lp);
    this.osc('sine', f, t, t + dur + 0.2, lp);
  }
  private gain(v: number, dest: AudioNode): GainNode {
    const g = this.c.createGain();
    g.gain.value = v;
    g.connect(dest);
    return g;
  }
  pad(t: number, ms: number[], dur: number, vel: number, cutoff = 1500): void {
    const att = Math.min(0.6, dur * 0.3);
    const g = this.vca(t, vel, att, Math.max(0, dur - att - 0.2), 0.9, this.revHi);
    const lp = this.bq('lowpass', cutoff, 0.6, g);
    for (const m of ms) {
      this.osc('sawtooth', mtof(m), t, t + dur + 1, lp, -7);
      this.osc('sawtooth', mtof(m), t, t + dur + 1, lp, 7);
    }
  }
  lead(t: number, m: number, dur: number, vel: number): void {
    const f = mtof(m);
    const g = this.c.createGain();
    env(g.gain, t, vel, 0.005, 0.1, Math.max(0, dur - 0.1));
    g.connect(this.drive());
    g.connect(this.revLo);
    const o1 = this.osc('sawtooth', f, t, t + dur + 0.15, g, -6);
    const o2 = this.osc('square', f, t, t + dur + 0.15, g, 6);
    for (const o of [o1, o2]) {
      o.frequency.setValueAtTime(f * 0.97, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    }
  }
  brass(t: number, m: number, dur: number, vel: number): void {
    const g = this.gain(1, this.out);
    g.connect(this.revLo);
    brass(this.c, g, t, mtof(m), dur, vel);
  }
  bell(t: number, m: number, vel: number): void {
    const f = mtof(m);
    const g = this.vca(t, vel, 0.002, 0, 1.6, this.revHi);
    const car = this.osc('sine', f, t, t + 1.7, g);
    const mod = this.c.createOscillator();
    mod.frequency.value = f * 3.5;
    const mg = this.c.createGain();
    env(mg.gain, t, f * 1.6, 0.001, 0.5);
    mod.connect(mg).connect(car.frequency);
    mod.start(t);
    mod.stop(t + 1.7);
  }
  kick(t: number, vel: number): void {
    const g = this.vca(t, vel, 0.002, 0, 0.32);
    const o = this.osc('sine', 140, t, t + 0.4, g);
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const cg = this.vca(t, vel * 0.3, 0.001, 0, 0.012);
    this.nz(t, t + 0.03, this.bq('highpass', 2500, 0.7, cg));
  }
  snare(t: number, vel: number): void {
    const g = this.vca(t, vel, 0.001, 0, 0.16, this.revLo);
    this.nz(t, t + 0.2, this.bq('bandpass', 1900, 0.8, g));
    const tg = this.vca(t, vel * 0.6, 0.001, 0, 0.09);
    const o = this.osc('triangle', 200, t, t + 0.12, tg);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
  }
  hat(t: number, vel: number, open = false): void {
    const g = this.vca(t, vel, 0.001, 0, open ? 0.25 : 0.04);
    this.nz(t, t + (open ? 0.3 : 0.06), this.bq('highpass', 7000, 0.7, g));
  }
  shaker(t: number, vel: number): void {
    const g = this.vca(t, vel, 0.012, 0, 0.06);
    this.nz(t, t + 0.1, this.bq('bandpass', 6000, 1, g));
  }
  crash(t: number, vel: number): void {
    const g = this.vca(t, vel, 0.002, 0, 1.3, this.revLo);
    this.nz(t, t + 1.4, this.bq('highpass', 4000, 0.5, g));
  }
  tom(t: number, m: number, vel: number): void {
    const g = this.vca(t, vel, 0.002, 0, 0.25);
    const o = this.osc('sine', mtof(m) * 1.5, t, t + 0.3, g);
    o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.1);
  }
  heart(t: number, vel: number): void {
    for (const [dt, v] of [[0, 1], [0.22, 0.7]] as const) {
      const tt = t + dt;
      const g = this.vca(tt, vel * v, 0.004, 0, 0.16);
      const o = this.osc('sine', 70, tt, tt + 0.22, this.bq('lowpass', 200, 0.7, g));
      o.frequency.setValueAtTime(70, tt);
      o.frequency.exponentialRampToValueAtTime(42, tt + 0.12);
    }
  }
}

// ───────────────────────────── music tracks ─────────────────────────────

interface Chord { r: number; t: number[] }
const ch = (r: number, ...t: number[]): Chord => ({ r, t });
interface Mem { prev: number }
interface TrackDef {
  bpm: number;
  bars: number;
  swing: number;
  seed: number;
  /** Schedule one whole bar. at(step) gives the swung time of 16th step (0..15). */
  bar(m: Mus, b: number, loop: number, at: (s: number) => number, sd: number, mem: Mem, rng: (salt: number) => Rng): void;
}

type Note = [step: number, midi: number, dur: number];
const RHY: number[][] = [[0, 4, 6, 8, 12], [0, 6, 8, 10, 12], [0, 2, 4, 8, 12, 14], [0, 8, 12, 14], [4, 6, 8, 12], [0, 3, 6, 8, 12], [0, 4, 8, 10]];
const RHY_SLOW: number[][] = [[0, 8], [0, 6, 8], [4, 8, 12], [0, 12], [0, 4, 8], [2, 8, 14]];
const RHY_FAST: number[][] = [[0, 2, 4, 6, 8, 10, 12, 14], [0, 3, 6, 8, 10, 12, 14], [0, 2, 3, 4, 8, 10, 11, 12], [0, 4, 6, 8, 12, 14], [0, 3, 6, 10, 12, 13, 14]];

/** Generative melody: chord tones on strong beats, stepwise motion elsewhere. */
function genMel(r: Rng, tones: number[], scale: number[], lo: number, hi: number, mem: Mem, rhy: number[][], maxDur = 4): Note[] {
  const al: number[] = [];
  for (let m = lo; m <= hi; m++) if (scale.includes(m % 12)) al.push(m);
  const tpc = tones.map((x) => x % 12);
  let i = 0;
  for (let k = 0; k < al.length; k++) if (Math.abs(al[k] - mem.prev) < Math.abs(al[i] - mem.prev)) i = k;
  const rh = rhy[Math.floor(r() * rhy.length)];
  const out: Note[] = [];
  rh.forEach((s, j) => {
    if (s % 4 === 0) {
      const cands: number[] = [];
      for (let d = -3; d <= 3; d++) {
        const k = i + d;
        if (k >= 0 && k < al.length && tpc.includes(al[k] % 12)) cands.push(k);
      }
      if (cands.length) i = cands[Math.floor(r() * cands.length)];
    } else {
      const downBias = i > al.length * 0.65 ? 0.7 : i < al.length * 0.35 ? 0.3 : 0.5;
      const step = (r() < 0.7 ? 1 : 2) * (r() < downBias ? -1 : 1);
      i = clamp(i + step, 0, al.length - 1);
    }
    const nx = j + 1 < rh.length ? rh[j + 1] : 16;
    out.push([s, al[i], Math.min(nx - s, maxDur)]);
  });
  mem.prev = al[i];
  return out;
}

const SC_MAJ = (root: number): number[] => [0, 2, 4, 5, 7, 9, 11].map((x) => (x + root) % 12);
const SC_HMIN = (root: number): number[] => [0, 2, 3, 5, 7, 8, 11].map((x) => (x + root) % 12);

const TRACKS: Record<MusicTrack, TrackDef> = {
  // G major, plucked folk guitar, soft bass, shaker. A: 8 bars, B: 8 bars with melody.
  garden: (() => {
    const G = ch(43, 55, 59, 62, 67), D = ch(38, 54, 57, 62, 66), Em = ch(40, 55, 59, 64, 67);
    const C = ch(36, 55, 60, 64, 67), Am = ch(45, 57, 60, 64, 69);
    const prog = [G, D, Em, C, G, D, C, D, C, G, Am, Em, C, G, D, D];
    return {
      bpm: 95, bars: 16, swing: 0.12, seed: 11,
      bar(m, b, loop, at, sd, mem, rng) {
        const c = prog[b];
        const B = b >= 8;
        const pat = B ? [0, 2, 1, 3, 2, 1, 3, 2] : loop % 2 ? [0, 1, 2, 3, 1, 2, 3, 2] : [0, 1, 2, 3, 2, 1, 2, 3];
        for (let i = 0; i < 8; i++) m.pluck(at(i * 2), c.t[pat[i] % c.t.length], i % 2 ? 0.2 : 0.27, 1.4, 3500);
        m.bass(at(0), c.r, 6 * sd, 0.45);
        m.bass(at(8), b % 4 === 3 ? c.r + 12 : c.r + 7, 5 * sd, 0.35);
        if (B && b % 2) m.bass(at(14), c.r + 5, 1.5 * sd, 0.25);
        for (let s = 0; s < 16; s += 2) m.shaker(at(s), s % 4 === 2 ? 0.1 : 0.05);
        m.kick(at(0), 0.3);
        if (B) {
          m.kick(at(10), 0.2);
          m.snare(at(8), 0.08);
        }
        if (B || (b >= 4 && loop % 2 === 1)) {
          const r = rng(B ? b : b % 4);
          for (const [s, n, d] of genMel(r, c.t, SC_MAJ(7), 67, 86, mem, RHY)) m.pluck(at(s), n, 0.3, Math.max(0.6, d * sd * 2), 6000);
        }
        if (b === 15) m.pluck(at(14), 74, 0.2);
      },
    };
  })(),

  // D major, slow maj7 harmony, pad + soft arpeggio + bell melody.
  evening: (() => {
    const D = ch(38, 54, 57, 61, 62), Bm = ch(35, 54, 57, 59, 62), Gm7 = ch(43, 54, 59, 62, 66), A = ch(45, 57, 61, 64, 66);
    const Em = ch(40, 55, 59, 62, 64), A7 = ch(45, 55, 57, 61, 64), Fm = ch(42, 54, 57, 61, 64);
    const prog = [D, Bm, Gm7, A, D, Bm, Gm7, A, Em, A7, Fm, Bm, Gm7, A7, D, D];
    return {
      bpm: 72, bars: 16, swing: 0.15, seed: 23,
      bar(m, b, loop, at, sd, mem, rng) {
        const c = prog[b];
        const B = b >= 8;
        m.pad(at(0), c.t, 16 * sd, 0.05, 1300);
        const r = rng(b);
        [0, 4, 8, 12].forEach((s, i) => m.pluck(at(s), c.t[(i + (loop % 2)) % c.t.length] + 12, 0.16, 1.6, 2800));
        if (r() < 0.6) m.pluck(at(r() < 0.5 ? 6 : 14), c.t[Math.floor(r() * c.t.length)] + 12, 0.1, 1.2, 2500);
        m.bass(at(0), c.r, 10 * sd, 0.4);
        m.bass(at(12), c.r + 7, 4 * sd, 0.28);
        m.shaker(at(4), 0.035);
        m.shaker(at(12), 0.04);
        m.kick(at(0), 0.12);
        if (B || (b >= 4 && loop % 2 === 1)) {
          for (const [s, n] of genMel(rng(100 + (B ? b : b % 4)), c.t, SC_MAJ(2), 69, 86, mem, RHY_SLOW)) m.bell(at(s), n, 0.07);
        }
      },
    };
  })(),

  // A minor, sparse: drone pad, heartbeat pulse, dissonant high plucks.
  tension: (() => {
    const Am = ch(45, 57, 60, 64), F = ch(41, 57, 60, 65), E = ch(40, 56, 59, 64), Dm = ch(38, 57, 62, 65), Bb = ch(46, 58, 62, 65);
    const prog = [Am, Am, F, E, Am, Am, Dm, E, F, F, Dm, E, Am, F, Bb, E];
    const hi = [69, 70, 72, 75, 76, 81];
    return {
      bpm: 84, bars: 16, swing: 0, seed: 37,
      bar(m, b, loop, at, sd, _mem, rng) {
        const c = prog[b];
        const B = b >= 8;
        m.pad(at(0), c.t.map((x) => x - 12), 16 * sd, 0.06, 650);
        m.heart(at(0), B ? 0.7 : 0.55);
        if (B) m.heart(at(8), 0.6);
        if (B) for (let i = 0; i < 8; i++) m.bass(at(i * 2), c.r, sd * 1.4, 0.12, 'sub');
        else m.bass(at(0), c.r, 16 * sd, 0.13, 'sub');
        const r = rng(b + (loop % 4) * 16);
        const n = B ? 3 : 2;
        for (let i = 0; i < n; i++) m.pluck(at(Math.floor(r() * 16)), hi[Math.floor(r() * hi.length)], 0.12, 1.6, 3000);
        if (B) for (let s = 0; s < 16; s += 4) m.hat(at(s), 0.035);
        if (b % 4 === 3) m.bell(at(8), 82, 0.05);
      },
    };
  })(),

  // E minor, 150 bpm: driving distorted bass riff, rock drums, power stabs, lead in B.
  boss: (() => {
    const Em = ch(40, 64, 67, 71), C = ch(36, 64, 67, 72), D = ch(38, 66, 69, 74), B = ch(35, 66, 71, 75), Am = ch(45, 64, 69, 72);
    const prog = [Em, Em, C, D, Em, Em, C, B, Em, C, Am, B, Em, C, D, B];
    const riffs = [[0, 0, 12, 0, 10, 0, 7, 5], [0, 0, 12, 0, 0, 3, 5, 7], [0, 12, 0, 10, 0, 7, 0, 5], [0, 0, 12, 0, 0, 12, 7, 5]];
    const penta = [4, 7, 9, 11, 2];
    return {
      bpm: 150, bars: 16, swing: 0, seed: 51,
      bar(m, b, loop, at, sd, mem, rng) {
        const c = prog[b];
        const S = b >= 8;
        const riff = c === Em ? riffs[(b + loop) % 3] : riffs[3];
        for (let i = 0; i < 8; i++) m.bass(at(i * 2), c.r + riff[i], sd * 1.6, 0.5, 'drive');
        const fill = b % 8 === 7;
        if (b % 8 === 0) m.crash(at(0), 0.25);
        const kicks = S ? [0, 3, 8, 10] : [0, 6, 8];
        for (const s of kicks) m.kick(at(s), 0.85);
        m.snare(at(4), 0.45);
        if (!fill) m.snare(at(12), 0.45);
        for (let s = 0; s < (fill ? 12 : 16); s += S ? 1 : 2) m.hat(at(s), s % 4 === 2 ? 0.12 : 0.06, s === 14 && !S);
        if (fill) {
          for (let s = 12; s < 16; s++) m.snare(at(s), 0.25 + (s - 12) * 0.07);
          m.tom(at(8), 50, 0.5);
          m.tom(at(10), 45, 0.5);
        }
        if (!S) {
          m.lead(at(0), c.r + 24, 3 * sd, 0.12);
          m.lead(at(0), c.r + 31, 3 * sd, 0.1);
          m.lead(at(10), c.r + 24, 2 * sd, 0.1);
          m.lead(at(10), c.r + 31, 2 * sd, 0.08);
          if (loop % 2 === 1 && b >= 4) {
            for (const [s, n, d] of genMel(rng(200 + (b % 4)), c.t, penta, 59, 76, mem, RHY_SLOW)) m.lead(at(s), n, d * sd * 0.9, 0.09);
          }
        } else {
          m.pad(at(0), c.t, 16 * sd, 0.03, 1800);
          for (const [s, n, d] of genMel(rng(b + (loop % 2) * 16), c.t, penta, 64, 83, mem, RHY_FAST, 2)) m.lead(at(s), n, d * sd * 0.9, 0.13);
        }
      },
    };
  })(),

  // C major, triumphant brass + march drums, 8-bar loop.
  results: (() => {
    const C = ch(36, 60, 64, 67), F = ch(41, 60, 65, 69), G = ch(43, 59, 62, 67), Am = ch(45, 60, 64, 69);
    const prog = [C, F, G, C, Am, F, G, C];
    return {
      bpm: 112, bars: 8, swing: 0, seed: 71,
      bar(m, b, loop, at, sd, mem, rng) {
        const c = prog[b];
        const last = b === 7;
        if (b === 0) m.crash(at(0), 0.2);
        for (const n of c.t) {
          m.brass(at(0), n, (last ? 13 : 5) * sd, 0.06);
          if (!last) {
            m.brass(at(8), n, 2.5 * sd, 0.05);
            m.brass(at(12), n, 2.5 * sd, 0.05);
          }
        }
        m.bass(at(0), c.r, 7 * sd, 0.45);
        if (!last) m.bass(at(8), c.r + 7, 7 * sd, 0.4);
        for (let s = 0; s < 16; s += 4) m.kick(at(s), 0.45);
        m.snare(at(4), 0.18);
        m.snare(at(12), 0.18);
        if (b === 3 || b === 7) for (let s = 12; s < 16; s++) m.snare(at(s), 0.1 + (s - 12) * 0.03);
        if (!last) for (const [s, n] of genMel(rng(b + (loop % 2) * 8), c.t, SC_MAJ(0), 72, 91, mem, RHY)) m.bell(at(s), n, 0.08);
        else m.bell(at(0), 84, 0.09);
      },
    };
  })(),

  // D minor, swung, pizzicato walking bass + bell melody, mysterious-playful.
  menu: (() => {
    const Dm = ch(38, 57, 62, 65), Bb = ch(34, 58, 62, 65), Gm = ch(43, 58, 62, 67), A = ch(45, 57, 61, 64);
    const F = ch(41, 57, 60, 65), C = ch(36, 55, 60, 64), A7 = ch(45, 55, 57, 61, 64), Ed = ch(40, 58, 64, 67);
    const prog = [Dm, Bb, Gm, A, Dm, Bb, Gm, A7, F, C, Gm, Dm, Bb, Gm, Ed, A7];
    return {
      bpm: 104, bars: 16, swing: 0.22, seed: 89,
      bar(m, b, loop, at, sd, mem, rng) {
        const c = prog[b];
        const B = b >= 8;
        const walk = b % 2 ? [0, 12, 7, 5] : [0, 7, 12, 7];
        walk.forEach((o, i) => m.bass(at(i * 4), c.r + o, sd * 2, 0.55, 'pizz'));
        for (let s = 0; s < 16; s += 2) m.hat(at(s), s % 4 === 2 ? 0.06 : 0.035);
        m.snare(at(4), 0.06);
        m.snare(at(12), 0.07);
        if (B || b % 2 === 0) {
          for (const [s, n] of genMel(rng(B ? b : b % 4), c.t, SC_HMIN(2), 69, 86, mem, B ? RHY : RHY_SLOW)) m.bell(at(s), n, 0.11);
        }
        if (B) for (let i = 0; i < 8; i++) m.pluck(at(i * 2 + 1), c.t[i % c.t.length] + 12, 0.08, 0.8, 4000);
        if (loop % 2 === 1) m.pad(at(0), c.t, 16 * sd, 0.03, 900);
      },
    };
  })(),
};

// ───────────────────────────── engine ─────────────────────────────

interface Player { track: MusicTrack; def: TrackDef; fader: GainNode; m: Mus; bar: number; loop: number; next: number; stopAt: number; mem: Mem }
interface Voice { name: SfxName; g: GainNode; end: number }

const MAX_VOICES = 24;
const PER_NAME = 4;
const STORE_KEY = 'rh.vol';

function createPlayer(G: Graph, track: MusicTrack, start: number): Player {
  const c = G.ctx;
  const fader = c.createGain();
  fader.connect(G.music);
  const rev = c.createConvolver();
  rev.buffer = G.kit.impulse;
  rev.connect(fader);
  const def = TRACKS[track];
  return { track, def, fader, m: new Mus(G.kit, c, fader, rev), bar: 0, loop: 0, next: start, stopAt: Infinity, mem: { prev: 72 } };
}

function scheduleBar(p: Player): void {
  const { def } = p;
  const sd = 60 / def.bpm / 4;
  const t0 = p.next;
  const at = (s: number): number => t0 + s * sd + (Math.floor(s) % 2 === 1 ? def.swing * sd : 0);
  const loop = p.loop;
  const rng = (salt: number): Rng => mulberry(def.seed * 7919 + salt * 104729 + 13);
  def.bar(p.m, p.bar, loop, at, sd, p.mem, rng);
  p.next += sd * 16;
  p.bar++;
  if (p.bar >= def.bars) {
    p.bar = 0;
    p.loop++;
  }
}

function loadVolumes(): { master: number; music: number; sfx: number; muted: boolean } {
  const d = { master: 0.8, music: 0.6, sfx: 0.9, muted: false };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    if (raw) {
      const j = JSON.parse(raw) as Partial<typeof d>;
      for (const k of ['master', 'music', 'sfx'] as const) if (typeof j[k] === 'number' && isFinite(j[k]!)) d[k] = clamp(j[k]!, 0, 1);
      if (typeof j.muted === 'boolean') d.muted = j.muted;
    }
  } catch {
    /* ignore */
  }
  return d;
}

class AudioEngine {
  private G: Graph | null = null;
  private vol = loadVolumes();
  private voices: Voice[] = [];
  private players: Player[] = [];
  private desired: MusicTrack | null = null;
  private desiredFade = 1.5;
  private pendingLoops: Array<() => void> = [];

  get volumes(): { master: number; music: number; sfx: number } {
    return { master: this.vol.master, music: this.vol.music, sfx: this.vol.sfx };
  }
  get muted(): boolean {
    return this.vol.muted;
  }
  set muted(v: boolean) {
    this.vol.muted = !!v;
    this.applyVolumes();
    this.save();
  }

  unlock(): void {
    try {
      if (!this.G) {
        const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
        const AC = w.AudioContext ?? w.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC({ latencyHint: 'interactive' });
        this.G = buildGraph(ctx);
        this.applyVolumes(true);
        setInterval(() => this.tick(), 40);
        const pl = this.pendingLoops;
        this.pendingLoops = [];
        pl.forEach((f) => f());
        if (this.desired) this.applyMusic(this.desiredFade);
      }
      const ctx = this.G.ctx as AudioContext;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (err) {
      console.warn('[audio] unlock failed', err);
    }
  }

  play(name: SfxName, opts: PlayOpts = {}): void {
    const G = this.G;
    if (!G) return;
    const def = SFX[name];
    if (!def) return;
    try {
      const c = G.ctx;
      const now = c.currentTime;
      this.voices = this.voices.filter((v) => v.end > now);
      const same = this.voices.filter((v) => v.name === name);
      if (same.length >= PER_NAME) this.kill(same[0], now);
      if (this.voices.length >= MAX_VOICES) this.kill(this.voices[0], now);
      const vary = def.vary ?? 0.06;
      const pitch = (opts.pitch ?? 1) * (1 + (rand() * 2 - 1) * vary * 0.5);
      const vol = (opts.volume ?? 1) * (def.vol ?? 0.8) * (1 - rand() * vary);
      const g = c.createGain();
      g.gain.value = clamp(vol, 0, 2);
      const pan = c.createStereoPanner();
      pan.pan.value = clamp(opts.pan ?? 0, -1, 1);
      g.connect(pan).connect(G.sfx);
      const rs = c.createGain();
      rs.gain.value = def.rev ?? 0.08;
      pan.connect(rs).connect(G.sfxRev);
      const t = now + 0.005;
      const dur = def.f({ c, k: G.kit, o: g, t, p: pitch > 0 ? pitch : 1 });
      const v: Voice = { name, g, end: t + dur };
      this.voices.push(v);
      setTimeout(() => {
        try {
          g.disconnect();
          rs.disconnect();
        } catch {
          /* ignore */
        }
      }, (dur + 3) * 1000);
    } catch (err) {
      console.warn('[audio] play failed', name, err);
    }
  }

  private kill(v: Voice, now: number): void {
    v.g.gain.cancelScheduledValues(now);
    v.g.gain.setValueAtTime(v.g.gain.value, now);
    v.g.gain.linearRampToValueAtTime(0, now + 0.03);
    v.end = 0;
    this.voices = this.voices.filter((x) => x !== v);
  }

  loop(name: LoopName): LoopHandle {
    let stopped = false;
    let level = 1;
    let ctrl: GainNode | null = null;
    let stopper: ((t: number) => void) | null = null;
    const base = name === 'chainsaw' ? 0.6 : name === 'heartbeat' ? 0.9 : 0.7;
    const start = (): void => {
      const G = this.G;
      if (stopped || !G) return;
      try {
        const c = G.ctx;
        ctrl = c.createGain();
        const t = c.currentTime + 0.01;
        ctrl.gain.setValueAtTime(0, t);
        ctrl.gain.linearRampToValueAtTime(level * base, t + 0.3);
        ctrl.connect(G.sfx);
        stopper = LOOPS[name]({ c, k: G.kit, o: ctrl, t, p: 1 });
      } catch (err) {
        console.warn('[audio] loop failed', name, err);
      }
    };
    if (this.G) start();
    else this.pendingLoops.push(start);
    const engine = this;
    return {
      stop(): void {
        if (stopped) return;
        stopped = true;
        const G = engine.G;
        if (!G || !ctrl || !stopper) return;
        const now = G.ctx.currentTime;
        const g = ctrl;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.linearRampToValueAtTime(0, now + 0.3);
        stopper(now + 0.35);
        setTimeout(() => g.disconnect(), 800);
      },
      setVolume(v: number): void {
        level = clamp(v, 0, 2);
        const G = engine.G;
        if (!G || !ctrl || stopped) return;
        ctrl.gain.cancelScheduledValues(G.ctx.currentTime);
        ctrl.gain.setTargetAtTime(level * base, G.ctx.currentTime, 0.05);
      },
    };
  }

  music(track: MusicTrack | null, fadeSec = 1.5): void {
    this.desired = track;
    this.desiredFade = Math.max(0.05, fadeSec);
    if (this.G) this.applyMusic(this.desiredFade);
  }

  private applyMusic(fade: number): void {
    const G = this.G!;
    const now = G.ctx.currentTime;
    const live = this.players.filter((p) => p.stopAt === Infinity);
    if (live.length === 1 && live[0].track === this.desired) return;
    for (const p of live) {
      const g = p.fader.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fade);
      p.stopAt = now + fade;
    }
    if (this.desired) {
      const p = createPlayer(G, this.desired, now + 0.08);
      p.fader.gain.setValueAtTime(0, now);
      p.fader.gain.linearRampToValueAtTime(1, now + fade);
      this.players.push(p);
      this.tick();
    }
  }

  private tick(): void {
    const G = this.G;
    if (!G) return;
    try {
      const now = G.ctx.currentTime;
      const hidden = typeof document !== 'undefined' && document.hidden;
      const ahead = hidden ? 1.5 : 0.3;
      for (const p of this.players) {
        if (p.next < now - 0.02) p.next = now + 0.05; // fell behind (throttled timer): resync
        while (p.next < now + ahead && p.next < p.stopAt) scheduleBar(p);
      }
      this.players = this.players.filter((p) => {
        if (now > p.stopAt + 0.1) {
          const f = p.fader;
          setTimeout(() => f.disconnect(), 4000);
          return false;
        }
        return true;
      });
    } catch (err) {
      console.warn('[audio] scheduler error', err);
    }
  }

  setVolumes(v: { master?: number; music?: number; sfx?: number }): void {
    for (const k of ['master', 'music', 'sfx'] as const) {
      const x = v[k];
      if (typeof x === 'number' && isFinite(x)) this.vol[k] = clamp(x, 0, 1);
    }
    this.applyVolumes();
    this.save();
  }

  private applyVolumes(instant = false): void {
    const G = this.G;
    if (!G) return;
    const t = G.ctx.currentTime;
    const set = (p: AudioParam, v: number): void => {
      // perceptual curve
      const val = v * v;
      if (instant) p.setValueAtTime(val, t);
      else {
        p.cancelScheduledValues(t);
        p.setTargetAtTime(val, t, 0.03);
      }
    };
    set(G.master.gain, this.vol.muted ? 0 : this.vol.master);
    set(G.music.gain, this.vol.music);
    set(G.sfx.gain, this.vol.sfx);
  }

  private save(): void {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.vol));
    } catch {
      /* ignore */
    }
  }

  /** For tests / debugging. */
  get context(): AudioContext | null {
    return (this.G?.ctx as AudioContext | undefined) ?? null;
  }
  get currentTrack(): MusicTrack | null {
    return this.desired;
  }
}

export const audio = new AudioEngine();

// Convenience: unlock on the first user gesture even if the game forgets to.
if (typeof window !== 'undefined') {
  const once = (): void => {
    audio.unlock();
    window.removeEventListener('pointerdown', once, true);
    window.removeEventListener('keydown', once, true);
  };
  window.addEventListener('pointerdown', once, true);
  window.addEventListener('keydown', once, true);
}

// ───────────────────────────── offline rendering (tests) ─────────────────────────────

export interface RenderStats { peak: number; rms: number; seconds: number }

function stats(buf: AudioBuffer): RenderStats {
  let peak = 0;
  let sum = 0;
  let n = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      sum += d[i] * d[i];
      n++;
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, n)), seconds: buf.duration };
}

/** Render one SFX at full volume through the real master chain; returns peak/RMS. */
export async function renderSfxOffline(name: SfxName, seconds = 3): Promise<RenderStats> {
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
  const G = buildGraph(ctx);
  const g = ctx.createGain();
  g.gain.value = SFX[name].vol ?? 0.8;
  g.connect(G.sfx);
  const rs = ctx.createGain();
  rs.gain.value = SFX[name].rev ?? 0.08;
  g.connect(rs).connect(G.sfxRev);
  SFX[name].f({ c: ctx, k: G.kit, o: g, t: 0.01, p: 1 });
  return stats(await ctx.startRendering());
}

/** Render N bars of a music track at full volume; returns peak/RMS. */
export async function renderMusicOffline(track: MusicTrack, bars = 4): Promise<RenderStats> {
  const sr = 44100;
  const def = TRACKS[track];
  const len = (bars * 4 * 60) / def.bpm + 2;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * len), sr);
  const G = buildGraph(ctx);
  const p = createPlayer(G, track, 0.05);
  for (let i = 0; i < bars; i++) scheduleBar(p);
  return stats(await ctx.startRendering());
}

export const SFX_NAMES = Object.keys(SFX) as SfxName[];
export const MUSIC_TRACKS = Object.keys(TRACKS) as MusicTrack[];
export const LOOP_NAMES = Object.keys(LOOPS) as LoopName[];
