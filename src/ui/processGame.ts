// Processing mini-game at the slaughter table: stunning → bleeding → skinning → evisceration → weighing.
// Mirrors the real steps of a rabbit carcass analysis in a short (~40 s), comic, skill-based sequence.
// Performance only changes the rating, the pelt grade and a tiny bonus (meat trimmings for a 3-star job) –
// the dressing percentage always comes from the breed model of the caller (live and carcass weight are passed in).
// Controls: mouse (click / hold / move), keyboard (Space/E/Enter, ←/→ or A/D) and gamepad (A, LB/RB, left stick, D-pad).
import { L, num } from '../core/L';
import { BTN, pad } from '../core/gamepad';
import type { BreedId } from '../data/breeds';
import { SWATCH } from '../entities/rabbits';
import { h } from './dom';
import type { Hud } from './hud';

export interface ProcessCtx {
  hud: Hud;
  sfx(name: string, opts?: { volume?: number; pitch?: number }): void;
}

export interface ProcessInput {
  name: string;
  breed: BreedId;
  /** slaughter weight (g) – shown on the scale, never changed */
  live: number;
  /** hot carcass weight (g) – shown on the scale, never changed */
  carcass: number;
}

export interface ProcessOutcome {
  /** true = skipped / quick processing (no rating) */
  quick: boolean;
  /** 0..1 weighted performance */
  score: number;
  stars: 0 | 1 | 2 | 3;
  pelt: 'A' | 'B' | 'C';
  /** extra pieces of meat (trimmings) for a 3-star job */
  bonusMeat: number;
  /** per-step scores 0..1 (stun, bleed, skin, evisceration, weighing) */
  steps: number[];
}

const QUICK_KEY = 'rh.procgame.quick';
const TUT_KEY = 'rh.procgame.tut';
const lsGet = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window – fine */
  }
};

/** free play: the player can turn the mini-game off ("quick processing") */
export function quickProcessing(): boolean {
  return lsGet(QUICK_KEY) === '1';
}
export function setQuickProcessing(on: boolean): void {
  lsSet(QUICK_KEY, on ? '1' : '0');
}

export function quickOutcome(): ProcessOutcome {
  return { quick: true, score: 0, stars: 0, pelt: 'B', bonusMeat: 0, steps: [] };
}

/** one line for the result window ("Processing: ★★☆ · pelt B") */
export function outcomeText(o: ProcessOutcome): string {
  if (o.quick) return L('rychlé (bez hodnocení)', 'quick (no rating)');
  return `${'★'.repeat(o.stars)}${'☆'.repeat(3 - o.stars)} · ${L('kůže', 'pelt')} ${o.pelt}${o.bonusMeat ? ` · ${L('maso', 'meat')} +${o.bonusMeat}` : ''}`;
}

const WEIGHTS = [0.2, 0.2, 0.25, 0.2, 0.15];
const STEPS = [
  { icon: '🔨', t: () => L('Omráčení', 'Stunning') },
  { icon: '🩸', t: () => L('Vykrvení', 'Bleeding') },
  { icon: '🧤', t: () => L('Stažení kůže', 'Skinning') },
  { icon: '🫀', t: () => L('Vykolení', 'Evisceration') },
  { icon: '⚖️', t: () => L('Vážení', 'Weighing') },
];

type OrganId = 'stomach' | 'gut' | 'bladder' | 'gall' | 'liver' | 'kidney';
const ORGANS: Record<OrganId, { keep: boolean; name: () => string; why: () => string }> = {
  stomach: { keep: false, name: () => L('Žaludek', 'Stomach'), why: () => L('Trávicí trakt do jatečného trupu nepatří.', 'The digestive tract is not part of the carcass.') },
  gut: { keep: false, name: () => L('Střeva', 'Intestines'), why: () => L('Střeva ven – a hlavně je neprořízni.', 'Intestines out – and do not cut them open.') },
  bladder: { keep: false, name: () => L('Močový měchýř', 'Bladder'), why: () => L('Měchýř opatrně ven, ať nepraskne.', 'Bladder out carefully so it does not burst.') },
  gall: { keep: false, name: () => L('Žlučník', 'Gall bladder'), why: () => L('Žlučník pryč od jater – žluč by maso zhořkla.', 'Gall bladder off the liver – bile makes the meat bitter.') },
  liver: { keep: true, name: () => L('Játra', 'Liver'), why: () => L('Játra (bez žlučníku) se v jatečném trupu obvykle ponechávají.', 'The liver (without the gall bladder) usually stays in the carcass.') },
  kidney: { keep: true, name: () => L('Ledviny', 'Kidneys'), why: () => L('Ledviny i s tukem zůstávají v trupu.', 'The kidneys with their fat stay in the carcass.') },
};

const INK = '#1a1210';
const BLOOD = '#c8102e';

type Phase = 'intro' | 'play' | 'summary';
type Drop = { x: number; y: number; vy: number };

class ProcessGame {
  phase: Phase = 'intro';
  step = 0;
  scores: number[] = [0, 0, 0, 0, 0];
  /** time in the current step */
  t = 0;
  /** step finished, waiting before the next one */
  doneT = -1;
  msg = '';
  msgCls = '';
  private alive = true;
  private last = performance.now();
  private keys = new Set<string>();
  private padPrev: boolean[] = [];
  private lock = 0;
  private confirm: { what: string; until: number } | null = null;
  private el: HTMLDivElement | null = null;
  private cv: HTMLCanvasElement | null = null;
  private cx: CanvasRenderingContext2D | null = null;
  private refs: Record<string, HTMLElement> = {};
  private fur: string;
  private splats: { x: number; y: number; r: number; seed: number }[] = [];
  // stun
  private pos = 0;
  private dir = 1;
  private zc = 0.5;
  private tries = 0;
  private stunned = -1;
  // bleed
  private holding = false;
  private depth = 0;
  private band: [number, number] = [0.6, 0.8];
  private released = -1;
  private fill = 0;
  private drops: Drop[] = [];
  // skin
  private cur = 0.5;
  private zone = 0.5;
  private prog = 0;
  private inside = 0;
  private total = 0;
  // evisceration
  private order: OrganId[] = [];
  private oi = 0;
  private itemT = 0;
  private correct = 0;
  private fly: { id: OrganId; keep: boolean; ok: boolean; t: number } | null = null;
  // weighing
  private stableAt = 2.4;
  private early = 0;
  private recorded = -1;

  constructor(
    private ctx: ProcessCtx,
    private inp: ProcessInput,
    private done: (o: ProcessOutcome) => void,
  ) {
    this.fur = SWATCH[inp.breed] ?? '#d9cfc0';
    this.phase = lsGet(TUT_KEY) ? 'play' : 'intro';
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('pointerup', this.onUp, true);
    window.addEventListener('mousemove', this.onMove, true);
    (window as unknown as { __proc?: ProcessGame }).__proc = this;
    ctx.hud.openCustom('procgame', (el) => this.render(el), false);
    if (this.phase === 'play') this.beginStep(0);
    requestAnimationFrame(this.tick);
  }

  // ------------------------------------------------------------------ flow
  private beginStep(i: number): void {
    this.step = i;
    this.t = 0;
    this.doneT = -1;
    this.msg = '';
    this.msgCls = '';
    this.confirm = null;
    this.holding = false;
    if (i === 0) {
      this.pos = 0;
      this.dir = 1;
      this.zc = 0.35 + Math.random() * 0.4;
      this.tries = 0;
      this.stunned = -1;
    } else if (i === 1) {
      const lo = 0.5 + Math.random() * 0.2;
      this.band = [lo, lo + 0.2];
      this.depth = 0;
      this.released = -1;
      this.fill = 0;
      this.drops = [];
    } else if (i === 2) {
      this.cur = 0.5;
      this.zone = 0.5;
      this.prog = 0;
      this.inside = 0;
      this.total = 0;
    } else if (i === 3) {
      const all = Object.keys(ORGANS) as OrganId[];
      this.order = all.sort(() => Math.random() - 0.5);
      this.oi = 0;
      this.itemT = 0;
      this.correct = 0;
      this.fly = null;
    } else if (i === 4) {
      this.stableAt = 2.2 + Math.random() * 0.6;
      this.early = 0;
      this.recorded = -1;
    }
    this.ctx.hud.refresh();
  }

  /** finish the current step with a score and a comment; the next step starts after a short pause */
  private finish(score: number, text: string, cls = ''): void {
    if (this.doneT >= 0) return;
    this.scores[this.step] = Math.max(0, Math.min(1, score));
    this.doneT = 0;
    const pct = Math.round(this.scores[this.step] * 100);
    this.say(`${text} (${pct} %)`, cls || (pct >= 70 ? 'ok' : pct >= 40 ? '' : 'bad'));
    this.updateDots();
  }

  private say(text: string, cls = ''): void {
    this.msg = text;
    this.msgCls = cls;
    const m = this.refs.msg;
    if (m) {
      m.textContent = text;
      m.className = `pg-msg ${cls}`;
    }
  }

  private next(): void {
    if (this.step < 4) this.beginStep(this.step + 1);
    else {
      this.phase = 'summary';
      this.ctx.sfx('victory_sting', { volume: 0.35 });
      this.ctx.hud.refresh();
    }
  }

  outcome(): ProcessOutcome {
    const score = this.scores.reduce((a, s, i) => a + s * WEIGHTS[i], 0);
    const stars = (score >= 0.8 ? 3 : score >= 0.5 ? 2 : 1) as 1 | 2 | 3;
    const sk = this.scores[2];
    return { quick: false, score, stars, pelt: sk >= 0.75 ? 'A' : sk >= 0.45 ? 'B' : 'C', bonusMeat: stars === 3 ? 1 : 0, steps: this.scores.slice() };
  }

  private close(o: ProcessOutcome): void {
    if (!this.alive) return;
    this.alive = false;
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('pointerup', this.onUp, true);
    window.removeEventListener('mousemove', this.onMove, true);
    const w = window as unknown as { __proc?: ProcessGame };
    if (w.__proc === this) delete w.__proc;
    this.ctx.hud.closeWindow();
    this.done(o);
  }

  /** two-step buttons (skip a step / quick finish) so a stray A press does not throw the run away */
  private confirmed(what: string, btn: HTMLButtonElement, label: string): boolean {
    const now = performance.now();
    if (this.confirm?.what === what && now < this.confirm.until) {
      this.confirm = null;
      return true;
    }
    const c = { what, until: now + 2500 };
    this.confirm = c;
    const old = btn.textContent;
    btn.textContent = label;
    btn.classList.add('pg-sure');
    setTimeout(() => {
      if (this.confirm === c) this.confirm = null;
      if (btn.isConnected && btn.textContent === label) {
        btn.classList.remove('pg-sure');
        btn.textContent = old;
      }
    }, 2600);
    return false;
  }

  // ------------------------------------------------------------------ input
  /** the main action: stun / record the weight */
  action(): void {
    if (this.phase !== 'play' || this.doneT >= 0 || performance.now() < this.lock) return;
    this.lock = performance.now() + 220;
    if (this.step === 0) this.strike();
    else if (this.step === 4) this.record();
  }

  /** evisceration decision (true = keep in the carcass) */
  decide(keep: boolean): void {
    if (this.phase !== 'play' || this.step !== 3 || this.doneT >= 0 || this.fly || performance.now() < this.lock) return;
    this.lock = performance.now() + 180;
    const id = this.order[this.oi];
    const ok = ORGANS[id].keep === keep;
    if (ok) this.correct++;
    this.fly = { id, keep, ok, t: 0 };
    this.ctx.sfx(ok ? (keep ? 'plop' : 'splat') : 'error', { volume: 0.45 });
    this.say(`${ok ? '✓' : '✗'} ${ORGANS[id].name()}: ${ORGANS[id].why()}`, ok ? 'ok' : 'bad');
  }

  private holdStart(): void {
    if (this.phase !== 'play' || this.step !== 1 || this.doneT >= 0 || this.released >= 0) return;
    if (!this.holding) this.ctx.sfx('hit_cut', { volume: 0.35 });
    this.holding = true;
  }
  private holdEnd(): void {
    if (!this.holding) return;
    this.holding = false;
    if (this.step === 1 && this.released < 0 && this.depth > 0.04) this.cut();
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.alive || this.ctx.hud.window !== 'custom') return;
    const c = e.code;
    const act = c === 'Space' || c === 'Enter' || c === 'KeyE';
    const lr = c === 'ArrowLeft' || c === 'ArrowRight' || c === 'KeyA' || c === 'KeyD';
    if (!act && !lr) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    this.keys.add(c);
    if (this.phase === 'intro' && act) return this.startPlay();
    if (this.phase === 'summary' && act) return this.close(this.outcome());
    if (act) {
      if (this.step === 1) this.holdStart();
      else this.action();
    }
    if (this.step === 3 && lr) this.decide(c === 'ArrowRight' || c === 'KeyD');
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    if (!this.alive) return;
    const c = e.code;
    if (this.keys.has(c)) {
      e.preventDefault();
      this.keys.delete(c);
    }
    if ((c === 'Space' || c === 'Enter' || c === 'KeyE') && !this.keys.has('Space') && !this.keys.has('Enter') && !this.keys.has('KeyE')) this.holdEnd();
  };
  private onUp = (): void => {
    if (this.step === 1 && this.holding && !this.keys.size && !pad.down(BTN.A)) this.holdEnd();
  };
  private onMove = (e: MouseEvent): void => {
    if (this.phase !== 'play' || this.step !== 2) return;
    const tr = this.refs.track;
    if (!tr) return;
    const r = tr.getBoundingClientRect();
    if (r.width <= 0) return;
    this.cur = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };

  /** gamepad polled every frame; own edge detection so it does not depend on the game loop */
  private pollPad(): { lx: number; edge: (b: number) => boolean; down: (b: number) => boolean } {
    const now: boolean[] = [];
    for (let b = 0; b < 17; b++) now[b] = pad.connected && pad.down(b);
    const prev = this.padPrev;
    this.padPrev = now;
    return { lx: pad.connected ? pad.lx : 0, edge: (b) => now[b] && !prev[b], down: (b) => now[b] };
  }

  private startPlay(): void {
    lsSet(TUT_KEY, '1');
    this.phase = 'play';
    this.beginStep(0);
  }

  // ------------------------------------------------------------------ step logic
  private strike(): void {
    const inZone = Math.abs(this.pos - this.zc) <= 0.08 || (window as unknown as { __autoProc?: boolean }).__autoProc;
    this.stunned = 0;
    this.ctx.sfx('rabbit_thump', { volume: 0.6 });
    if (inZone) {
      const acc = 1 - Math.min(1, Math.abs(this.pos - this.zc) / 0.12);
      this.ctx.sfx('bone_crack', { volume: 0.35 });
      this.finish((this.tries ? 0.6 : 1) * (0.6 + 0.4 * acc), this.tries ? L('BONK! Napodruhé to sedí.', 'BONK! Second time lucky.') : L('BONK! Čisté omráčení – zvíře nic necítí.', 'BONK! A clean stun – the animal feels nothing.'));
    } else if (this.tries === 0) {
      this.tries = 1;
      this.stunned = -1;
      this.say(L('Vedle! Ještě jednou – rychle a přesně.', 'Missed! Once more – quick and precise.'), 'bad');
    } else this.finish(0.15, L('Zase vedle… nakonec se to povedlo, ale moc hezké to nebylo.', 'Missed again… it worked in the end, but not nicely.'), 'bad');
  }

  private cut(): void {
    this.released = this.t;
    const [lo, hi] = this.band;
    const mid = (lo + hi) / 2;
    const d = this.depth;
    this.splats.push(...Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => ({ x: 150 + Math.random() * 260, y: 222 + Math.random() * 22, r: 5 + Math.random() * 9, seed: Math.random() * 99 })));
    this.ctx.sfx('splat', { volume: 0.5 });
    if (d >= lo && d <= hi) this.finish(1 - (Math.abs(d - mid) / (hi - lo)) * 0.4, L('Šmik! Přesný řez – krev odtéká, maso bude světlé.', 'Snip! A precise cut – the blood drains, the meat will be pale.'));
    else if (d < lo) this.finish(Math.max(0.1, 0.55 - (lo - d) * 2), L('Moc mělce – vykrvení bude horší.', 'Too shallow – it will not bleed out well.'));
    else this.finish(Math.max(0.1, 0.55 - (d - hi) * 2), L('Moc hluboko – zbytečně jsi řízl/a až na obratel.', 'Too deep – you cut right down to the bone.'));
  }

  private record(): void {
    const stable = this.t >= this.stableAt;
    if (!stable && !(window as unknown as { __autoProc?: boolean }).__autoProc) {
      this.early++;
      this.ctx.sfx('error', { volume: 0.4 });
      this.say(L('Ručička se ještě houpe – počkej na zelenou kontrolku.', 'The needle is still swinging – wait for the green light.'), 'bad');
      return;
    }
    this.recorded = this.t;
    this.ctx.sfx('scale_beep', { volume: 0.5 });
    const late = Math.max(0, this.t - this.stableAt - 1.5);
    this.finish(Math.max(0.3, 1 - this.early * 0.25 - late * 0.08), `${L('Zapsáno', 'Recorded')}: ${num(this.inp.carcass)} g`);
  }

  private tick = (now: number): void => {
    if (!this.alive) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // somebody else replaced the window (should not happen – the window is modal): finish with what we have
    if (this.el && !this.el.isConnected) {
      this.close(this.phase === 'play' && this.step === 0 && this.t < 0.1 ? quickOutcome() : this.outcome());
      return;
    }
    try {
      const p = this.pollPad();
      if (this.phase === 'play') this.update(dt, p);
      this.draw();
    } catch (e) {
      console.error('processGame', e);
    }
    requestAnimationFrame(this.tick);
  };

  private update(dt: number, p: ReturnType<ProcessGame['pollPad']>): void {
    this.t += dt;
    if (this.doneT >= 0) {
      this.doneT += dt;
      if (this.step === 1) this.bleedAnim(dt);
      if (this.doneT > (this.step === 1 ? 1.9 : 1.3)) this.next();
      return;
    }
    const auto = (window as unknown as { __autoProc?: boolean }).__autoProc;
    const r = this.refs;
    if (this.step === 0) {
      const sp = 0.85 + this.tries * 0.25;
      this.pos += this.dir * sp * dt;
      if (this.pos > 1) (this.pos = 1), (this.dir = -1);
      else if (this.pos < 0) (this.pos = 0), (this.dir = 1);
      if (r.mk) r.mk.style.left = `${this.pos * 100}%`;
      if (this.t > 9) this.finish(0.2, L('Moc dlouho jsi váhal/a – zkus to příště rázněji.', 'You hesitated too long – be more decisive next time.'), 'bad');
    } else if (this.step === 1) {
      // gamepad: hold A (while the cut button has the pad focus – not when the focus sits on "skip")
      const pf = document.querySelector('.padfocus');
      const padHold = p.down(BTN.A) && (!pf || pf === r.hold);
      if (padHold && !this.padHeld) this.holdStart();
      if (!padHold && this.padHeld && !this.keys.size) this.holdEnd();
      this.padHeld = padHold;
      if (auto && !this.holding && this.released < 0 && this.t > 0.3) this.holdStart();
      if (this.holding) {
        this.depth = Math.min(1.2, this.depth + dt / 1.7);
        if (auto && this.depth >= (this.band[0] + this.band[1]) / 2) this.holdEnd();
        if (this.depth >= 1.2) this.holdEnd();
      }
      if (r.fillbar) r.fillbar.style.width = `${(Math.min(1.2, this.depth) / 1.2) * 100}%`;
      if (this.t > 10 && !this.holding) this.finish(0.1, L('Nic se nestalo – vedoucí/soused to dodělal za tebe.', 'Nothing happened – somebody finished it for you.'), 'bad');
    } else if (this.step === 2) {
      // the guide zone wanders; the hand follows the mouse, or moves with keys / stick / D-pad
      this.zone = 0.5 + 0.3 * Math.sin(this.t * 1.15) + 0.12 * Math.sin(this.t * 2.7 + 1.3);
      let v = p.lx;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA') || p.down(BTN.LEFT)) v -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD') || p.down(BTN.RIGHT)) v += 1;
      if (v) this.cur = Math.max(0, Math.min(1, this.cur + Math.max(-1, Math.min(1, v)) * dt * 1.25));
      if (auto) this.cur = this.zone;
      const inz = Math.abs(this.cur - this.zone) <= 0.11;
      this.total += dt;
      if (inz) this.inside += dt;
      this.prog = Math.min(1, this.prog + dt / (inz ? 4.5 : 22));
      if (r.zone) r.zone.style.left = `${(this.zone - 0.11) * 100}%`;
      if (r.hand) r.hand.style.left = `${this.cur * 100}%`;
      if (r.hand) r.hand.classList.toggle('in', inz);
      if (r.prog) r.prog.style.width = `${this.prog * 100}%`;
      if (this.prog >= 1 || this.total > 11) {
        const s = this.inside / Math.max(0.01, this.total);
        this.ctx.sfx('hit_cut', { volume: 0.4, pitch: 0.8 });
        this.finish(this.prog >= 1 ? s : s * 0.8, s >= 0.75 ? L('Švih! Kůže dole vcelku, bez jediné díry.', 'Whoosh! The pelt is off in one piece, not a single hole.') : s >= 0.45 ? L('Kůže je dole, pár míst je natržených.', 'The pelt is off, a few spots are torn.') : L('Kůže je dole… spíš na cucky.', 'The pelt is off… mostly in tatters.'));
      }
    } else if (this.step === 3) {
      if (p.edge(BTN.LB) || p.edge(BTN.LEFT)) this.decide(false);
      if (p.edge(BTN.RB) || p.edge(BTN.RIGHT)) this.decide(true);
      if (this.fly) {
        this.fly.t += dt;
        if (this.fly.t > 0.75) {
          this.fly = null;
          this.oi++;
          this.itemT = 0;
          if (this.oi >= this.order.length) {
            this.finish(this.correct / this.order.length, `${L('Správně roztříděno', 'Sorted correctly')}: ${this.correct}/${this.order.length}`);
            return;
          }
          this.updateOrgan();
        }
      } else {
        this.itemT += dt;
        if (auto && this.itemT > 0.2) this.decide(ORGANS[this.order[this.oi]].keep);
        else if (this.itemT > 4) {
          const id = this.order[this.oi];
          this.fly = { id, keep: !ORGANS[id].keep, ok: false, t: 0 };
          this.ctx.sfx('error', { volume: 0.35 });
          this.say(`⏱ ${ORGANS[id].name()}: ${ORGANS[id].why()}`, 'bad');
        }
      }
      if (r.otimer) r.otimer.style.width = `${Math.max(0, 1 - this.itemT / 4) * 100}%`;
    } else if (this.step === 4) {
      const stable = this.t >= this.stableAt;
      if (r.lamp) r.lamp.className = `pg-lamp ${stable ? 'on' : ''}`;
      if (auto && stable) this.record();
      if (this.t > this.stableAt + 9) {
        this.recorded = this.t;
        this.finish(0.5, `${L('Zapsáno pozdě', 'Recorded late')}: ${num(this.inp.carcass)} g`);
      }
    }
  }
  private padHeld = false;

  private bleedAnim(dt: number): void {
    this.fill = Math.min(1, this.fill + dt * 0.55);
    if (this.fill < 0.98 && Math.random() < dt * 14) this.drops.push({ x: 280 + (Math.random() - 0.5) * 6, y: 196, vy: 40 });
    for (const d of this.drops) {
      d.vy += 600 * dt;
      d.y += d.vy * dt;
    }
    this.drops = this.drops.filter((d) => d.y < 216);
  }

  // ------------------------------------------------------------------ DOM
  private render(el: HTMLDivElement): void {
    this.el = el;
    this.refs = {};
    el.classList.add('procgame');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (this.phase === 'intro') return this.renderIntro(el);
    if (this.phase === 'summary') return this.renderSummary(el);
    const hd = h('h2', '', undefined, el);
    h('span', '', `🔪 ${L('Zpracování', 'Processing')}: ${this.inp.name}`, hd);
    h('small', '', `${L('krok', 'step')} ${this.step + 1}/5`, hd);
    const dots = h('div', 'pg-dots', undefined, el);
    this.refs.dots = dots;
    STEPS.forEach((s, i) => h('span', 'pg-dot', `${s.icon} ${s.t()}`, dots).dataset.i = String(i));
    this.updateDots();
    const ins = h('div', 'pg-instr', undefined, el);
    const [title, text, keys] = this.instr();
    h('b', '', `${STEPS[this.step].icon} ${title}`, ins);
    h('div', '', text, ins);
    const kk = h('div', 'pg-keys', undefined, ins);
    for (const k of keys) h('span', '', k, kk);
    this.cv = h('canvas', 'pg-cv', undefined, el);
    this.cv.width = 560;
    this.cv.height = 250;
    this.cx = this.cv.getContext('2d');
    const ctl = h('div', 'pg-ctl', undefined, el);
    this.controls(ctl);
    this.refs.msg = h('div', `pg-msg ${this.msgCls}`, this.msg, el);
    const foot = h('div', 'pg-foot', undefined, el);
    const sk = h('button', 'pg-small', L('Přeskočit krok', 'Skip step'), foot);
    sk.onclick = () => {
      if (this.doneT >= 0 || !this.confirmed('skip', sk, L('Opravdu přeskočit? (0 %)', 'Really skip? (0 %)'))) return;
      if (this.step === 4) this.recorded = this.t;
      this.finish(0, L('Krok přeskočen.', 'Step skipped.'), 'bad');
    };
    const qk = h('button', 'pg-small', L('⏩ Rychle dokončit', '⏩ Quick finish'), foot);
    qk.onclick = () => {
      if (this.confirmed('quick', qk, L('Opravdu? (bez hodnocení)', 'Really? (no rating)'))) this.close(quickOutcome());
    };
    // skinning is steered with the stick / D-pad: keep the pad focus off these buttons (the step ends by itself within ~11 s)
    if (this.step === 2) sk.disabled = qk.disabled = true;
    this.draw();
  }

  private instr(): [string, string, string[]] {
    const s = this.step;
    if (s === 0)
      return [
        L('Omráčení', 'Stunning'),
        L('Rychlé a přesné omráčení je základ welfare – zvíře nesmí trpět. Uhoď, když je ukazatel v zeleném poli.', 'A quick, precise stun is the basis of welfare – the animal must not suffer. Strike when the marker is in the green zone.'),
        ['🖱 ' + L('klik', 'click'), '⌨ ' + L('Mezerník', 'Space'), '🎮 A'],
      ];
    if (s === 1)
      return [
        L('Vykrvení', 'Bleeding'),
        L('Králík visí za zadní běhy. Podřízni krkavice: drž tlačítko (nůž jde hlouběji) a pusť v zeleném pásmu.', 'The rabbit hangs by its hind legs. Cut the carotids: hold the button (the knife goes deeper) and release in the green band.'),
        ['🖱 ' + L('držet tlačítko', 'hold the button'), '⌨ ' + L('držet Mezerník', 'hold Space'), '🎮 ' + L('držet A', 'hold A')],
      ];
    if (s === 2)
      return [
        L('Stažení kůže', 'Skinning'),
        L('Kůže se stahuje od zadních běhů dolů jako punčocha. Drž ruku ✋ v zeleném pásu, který se posouvá – táhni rovnoměrně.', 'The pelt comes off from the hind legs down, like a sock. Keep the hand ✋ in the moving green band – pull evenly.'),
        ['🖱 ' + L('pohyb myší', 'move the mouse'), '⌨ ← → / A D', '🎮 ' + L('levá páčka / kříž', 'left stick / D-pad')],
      ];
    if (s === 3)
      return [
        L('Vykolení', 'Evisceration'),
        L('Otevři dutinu břišní a roztřiď orgány: co do jatečného trupu nepatří, vyjmi; co k němu patří, nech.', 'Open the abdomen and sort the organs: what does not belong to the carcass comes out, the rest stays.'),
        ['🖱 ' + L('tlačítka', 'buttons'), '⌨ ← ' + L('vyjmout', 'remove') + ' · → ' + L('nechat', 'keep'), '🎮 LB / RB'],
      ];
    return [
      L('Vážení jatečného trupu', 'Weighing the carcass'),
      L('Teplý trup (s hlavou) jde na váhu. Počkej, až se ručička ustálí (zelená kontrolka), a hmotnost zapiš. Moc brzy = nepřesné čtení.', 'The hot carcass (with head) goes on the scale. Wait until the needle settles (green light), then record it. Too early = a wrong reading.'),
      ['🖱 ' + L('klik', 'click'), '⌨ ' + L('Mezerník', 'Space'), '🎮 A'],
    ];
  }

  private controls(ctl: HTMLDivElement): void {
    const r = this.refs;
    const s = this.step;
    const noFocus = (b: HTMLButtonElement) => {
      b.tabIndex = -1;
      b.addEventListener('mousedown', (e) => e.preventDefault());
    };
    if (s === 0) {
      const bar = h('div', 'pg-bar', undefined, ctl);
      const z = h('div', 'pg-zone', undefined, bar);
      z.style.left = `${(this.zc - 0.08) * 100}%`;
      z.style.width = '16%';
      r.mk = h('div', 'pg-mk', undefined, bar);
      const b = h('button', 'primary pg-act', `🔨 ${L('Omráčit!', 'Stun!')}`, ctl);
      noFocus(b);
      b.onclick = () => this.action();
    } else if (s === 1) {
      const bar = h('div', 'pg-bar pg-depth', undefined, ctl);
      const z = h('div', 'pg-zone', undefined, bar);
      z.style.left = `${(this.band[0] / 1.2) * 100}%`;
      z.style.width = `${((this.band[1] - this.band[0]) / 1.2) * 100}%`;
      r.fillbar = h('div', 'pg-fill', undefined, bar);
      h('span', 'pg-lbl l', L('mělce', 'shallow'), bar);
      h('span', 'pg-lbl r', L('hluboko', 'deep'), bar);
      const b = h('button', 'primary pg-act', `🔪 ${L('Držet = řez', 'Hold = cut')}`, ctl);
      noFocus(b);
      r.hold = b;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.holdStart();
      });
      b.addEventListener('pointerup', () => this.holdEnd());
      b.addEventListener('pointerleave', () => this.holdEnd());
    } else if (s === 2) {
      const bar = h('div', 'pg-bar pg-track', undefined, ctl);
      r.track = bar;
      r.zone = h('div', 'pg-zone', undefined, bar);
      r.zone.style.width = '22%';
      r.hand = h('div', 'pg-hand', '✋', bar);
      const pr = h('div', 'pg-prog', undefined, ctl);
      r.prog = h('div', '', undefined, pr);
    } else if (s === 3) {
      const row = h('div', 'pg-sort', undefined, ctl);
      const rm = h('button', 'pg-act', `⬅ 🗑 ${L('Vyjmout', 'Remove')}`, row);
      noFocus(rm);
      rm.onclick = () => this.decide(false);
      r.organ = h('div', 'pg-organ', '', row);
      const kp = h('button', 'pg-act', `${L('Nechat v trupu', 'Keep in carcass')} ✅ ➡`, row);
      noFocus(kp);
      kp.onclick = () => this.decide(true);
      const tm = h('div', 'pg-prog pg-timer', undefined, ctl);
      r.otimer = h('div', '', undefined, tm);
      this.updateOrgan();
    } else {
      const row = h('div', 'pg-sort', undefined, ctl);
      r.lamp = h('div', 'pg-lamp', L('STABILNÍ', 'STABLE'), row);
      const b = h('button', 'primary pg-act', `📝 ${L('Zapsat hmotnost', 'Record the weight')}`, row);
      noFocus(b);
      b.onclick = () => this.action();
    }
  }

  private updateOrgan(): void {
    const o = this.refs.organ;
    if (o && this.order[this.oi]) o.textContent = `${this.oi + 1}/${this.order.length}: ${ORGANS[this.order[this.oi]].name()}`;
  }

  private updateDots(): void {
    const d = this.refs.dots;
    if (!d) return;
    d.querySelectorAll<HTMLElement>('.pg-dot').forEach((e) => {
      const i = Number(e.dataset.i);
      const done = i < this.step || (i === this.step && this.doneT >= 0);
      e.className = `pg-dot ${i === this.step && !done ? 'cur' : ''} ${done ? (this.scores[i] >= 0.7 ? 'good' : this.scores[i] >= 0.4 ? 'mid' : 'bad') : ''}`;
    });
  }

  private renderIntro(el: HTMLDivElement): void {
    h('h2', '', `🔪 ${L('Zpracování králíka', 'Processing a rabbit')}: ${this.inp.name}`, el);
    h('p', 'small', L('Jatečný rozbor má pět kroků. Každý je krátká dovednostní hra – když se nepovede, nevadí, jen klesne hodnocení.', 'A carcass analysis has five steps. Each is a short skill game – failing one is fine, only the rating drops.'), el);
    const ol = h('ol', 'pg-list', undefined, el);
    const lines = [
      L('Omráčení – uhoď ve správnou chvíli (klik / Mezerník / A).', 'Stunning – strike at the right moment (click / Space / A).'),
      L('Vykrvení – drž a pusť v zeleném pásmu.', 'Bleeding – hold and release in the green band.'),
      L('Stažení kůže – drž ruku v pohyblivém zeleném pásu (myš / šipky / páčka).', 'Skinning – keep the hand in the moving green band (mouse / arrows / stick).'),
      L('Vykolení – roztřiď orgány: vyjmout, nebo nechat v trupu (← → / LB RB).', 'Evisceration – sort the organs: remove or keep in the carcass (← → / LB RB).'),
      L('Vážení – zapiš hmotnost, až se váha ustálí.', 'Weighing – record the weight once the scale settles.'),
    ];
    lines.forEach((t, i) => h('li', '', `${STEPS[i].icon} ${t}`, ol));
    h('p', 'pg-note', L('Věda zůstává poctivá: jatečná výtěžnost se počítá jen z vážení (hmotnost trupu ÷ porážková hmotnost). Tvůj výkon ovlivní jen hodnocení, kvalitu kůže a případný ořez masa navíc.', 'Science stays honest: the dressing percentage comes only from the weighing (carcass ÷ slaughter weight). Your performance only affects the rating, the pelt grade and maybe some extra meat trimmings.'), el);
    const b = h('div', 'pg-foot', undefined, el);
    const qk = h('button', '', L('⏩ Rychle (bez minihry)', '⏩ Quick (no mini-game)'), b);
    qk.onclick = () => {
      lsSet(TUT_KEY, '1');
      this.close(quickOutcome());
    };
    h('button', 'primary', L('Rozumím, začít!', 'Got it, start!'), b).onclick = () => this.startPlay();
  }

  private renderSummary(el: HTMLDivElement): void {
    const o = this.outcome();
    h('h2', '', `✅ ${L('Zpracováno', 'Processed')}: ${this.inp.name}`, el);
    h('div', 'pg-stars', '★'.repeat(o.stars) + '☆'.repeat(3 - o.stars), el);
    const verdict = o.stars === 3 ? L('Mistrovská práce – vedoucí by tleskal!', 'Masterful work – the supervisor would applaud!') : o.stars === 2 ? L('Solidní řemeslo. Příště to bude ještě čistší.', 'Solid craft. Next time it will be even cleaner.') : L('Hotovo, i když… cvičení dělá mistra.', 'Done, although… practice makes perfect.');
    h('div', 'pg-verdict', verdict, el);
    const tb = h('div', 'pg-sum', undefined, el);
    STEPS.forEach((s, i) => {
      h('span', '', `${s.icon} ${s.t()}`, tb);
      const bar = h('span', 'pg-sbar', undefined, tb);
      const f = h('i', '', undefined, bar);
      f.style.width = `${Math.round(this.scores[i] * 100)}%`;
      f.className = this.scores[i] >= 0.7 ? 'good' : this.scores[i] >= 0.4 ? 'mid' : 'bad';
      h('b', '', `${Math.round(this.scores[i] * 100)} %`, tb);
    });
    const st = h('div', 'pg-sum2', undefined, el);
    const row = (k: string, v: string) => {
      h('span', '', k, st);
      h('b', '', v, st);
    };
    row(L('Kvalita kůže', 'Pelt grade'), o.pelt === 'A' ? L('A – vcelku, bez děr', 'A – one piece, no holes') : o.pelt === 'B' ? L('B – drobné trhliny', 'B – small tears') : L('C – na cucky', 'C – in tatters'));
    row(L('Porážková hmotnost', 'Slaughter weight'), `${num(this.inp.live)} g`);
    row(L('Jatečný trup (zváženo)', 'Carcass (weighed)'), `${num(this.inp.carcass)} g`);
    if (o.bonusMeat) row(L('Bonus za čistou práci', 'Clean-work bonus'), `${L('maso', 'meat')} +${o.bonusMeat}`);
    h('p', 'pg-note', L('Hodnocení nemá vliv na jatečnou výtěžnost – ta vychází jen z hmotností.', 'The rating does not change the dressing percentage – that comes only from the weights.'), el);
    const b = h('div', 'pg-foot', undefined, el);
    h('button', 'primary', L('Pokračovat k výsledkům', 'Continue to the results'), b).onclick = () => this.close(o);
  }

  // ------------------------------------------------------------------ canvas art (comic: thick outlines, flat colours, halftone)
  private draw(): void {
    const c = this.cx;
    if (!c || !this.cv?.isConnected || this.phase !== 'play') return;
    const W = 560;
    const H = 250;
    c.save();
    c.clearRect(0, 0, W, H);
    // background panel + halftone dots
    c.fillStyle = this.step === 4 ? '#e7eef0' : '#f3e4c4';
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(120,70,30,0.12)';
    for (let y = 6; y < H; y += 12) for (let x = (y / 12) % 2 ? 6 : 0; x < W; x += 12) dot(c, x, y, 1.8);
    // floor / table
    c.fillStyle = this.step === 4 ? '#b9c6cb' : '#c9a170';
    c.fillRect(0, 226, W, 24);
    line(c, 0, 226, W, 226, 3);
    for (const s of this.splats) splat(c, s.x, s.y, s.r * 0.8, s.seed);
    const t = this.t;
    if (this.step === 0) this.drawStun(c, t);
    else if (this.step === 1) this.drawHanging(c, t, 0);
    else if (this.step === 2) this.drawHanging(c, t, this.prog);
    else if (this.step === 3) this.drawEvisc(c, t);
    else this.drawScale(c, t);
    c.restore();
    c.lineWidth = 6;
    c.strokeStyle = INK;
    c.strokeRect(3, 3, W - 6, H - 6);
  }

  private drawStun(c: CanvasRenderingContext2D, t: number): void {
    const out = this.stunned >= 0 && this.doneT >= 0;
    const x = 250;
    const y = 170;
    const bob = out ? 0 : Math.sin(t * 6) * 2;
    c.save();
    c.translate(x, y + bob);
    if (out) c.rotate(0.08);
    // tail, body, head, ears
    blob(c, -78, 18, 14, 13, '#fff');
    blob(c, -20, 14, 66, 44, this.fur);
    blob(c, 38, -4, 22, 30, this.fur); // front leg
    blob(c, 52, -30, 34, 30, this.fur);
    c.save();
    c.translate(44, -56);
    c.rotate(out ? -1.35 : -0.35 + Math.sin(t * 3) * 0.06);
    blob(c, 0, -26, 10, 30, this.fur);
    blob(c, 0, -26, 5, 22, '#f3b4b4', 0);
    c.restore();
    c.save();
    c.translate(58, -58);
    c.rotate(out ? -1.0 : -0.1 + Math.sin(t * 3 + 1) * 0.06);
    blob(c, 0, -26, 10, 30, this.fur);
    blob(c, 0, -26, 5, 22, '#f3b4b4', 0);
    c.restore();
    blob(c, 84, -26, 5, 4, '#e88');
    if (out) {
      c.strokeStyle = INK;
      c.lineWidth = 3;
      line(c, 58, -40, 68, -30, 3);
      line(c, 68, -40, 58, -30, 3);
      // swirling stars
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + (i * Math.PI * 2) / 3;
        star(c, 50 + Math.cos(a) * 34, -72 + Math.sin(a) * 9, 7, '#ffd23a');
      }
    } else {
      blob(c, 64, -36, 6, 7, INK, 0);
      dot(c, 66, -38, 2, '#fff');
    }
    c.restore();
    // the stick swings down on a strike
    const swing = out ? Math.max(0, 1 - this.doneT * 3) : this.stunned >= 0 ? 0.5 : 0;
    c.save();
    c.translate(360, 40);
    c.rotate(-0.9 + (1 - swing) * -0.5 + swing * 1.0);
    c.fillStyle = '#8b5a2b';
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(-8, 0, 16, 120, 6);
    c.fill();
    c.stroke();
    c.restore();
    if (out && this.doneT < 1) burst(c, 330, 70, 'BONK!', '#ffd23a', 1 + this.doneT * 0.3);
    if (this.tries && !out && this.t % 1 < 0.6) burst(c, 470, 60, L('ZNOVU!', 'AGAIN!'), '#ff9a3a', 0.8);
  }

  /** the rabbit hanging upside down by the hind legs; skin = how far the pelt is pulled down (0..1) */
  private drawHanging(c: CanvasRenderingContext2D, t: number, skin: number, x = 280): void {
    const sway = Math.sin(t * 1.6) * (this.step === 3 ? 0.012 : 0.03);
    // gallows bar and hooks
    c.fillStyle = '#7a7f86';
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.rect(x - 130, 14, 260, 10);
    c.fill();
    c.stroke();
    c.save();
    c.translate(x, 24);
    c.rotate(sway);
    line(c, -16, 0, -16, 18, 3);
    line(c, 16, 0, 16, 18, 3);
    // local coordinates: 0 = the bar; hind legs on the hooks, body, head and ears hanging down
    const meat = '#e9a6a0';
    const B0 = 44; // body top
    const B1 = 132; // body bottom
    const cut = B0 + skin * (B1 - B0);
    // body: skinned part above the cut line, fur below
    c.save();
    c.beginPath();
    c.rect(-80, -10, 160, cut + 10);
    c.clip();
    blob(c, 0, 88, 32, 44, meat);
    if (skin > 0) {
      c.strokeStyle = '#b76a63';
      c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(0, 62 + i * 18, 20, 0.35, Math.PI - 0.35);
        c.stroke();
      }
    }
    c.restore();
    c.save();
    c.beginPath();
    c.rect(-80, cut, 160, 300);
    c.clip();
    blob(c, 0, 88, 32, 44, this.fur);
    c.restore();
    // hind legs (spread on the hooks)
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 14, 38);
      c.rotate(-s * 0.35);
      blob(c, 0, 0, 8, 22, skin > 0.05 ? meat : this.fur);
      c.restore();
    }
    // head + ears hang down
    const hy = 146;
    const done = skin >= 0.999;
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 10, hy + 20);
      c.rotate(s * 0.25);
      blob(c, 0, 6, 7, 17, done ? meat : this.fur);
      c.restore();
    }
    blob(c, 0, hy, 23, 21, done ? meat : this.fur);
    if (this.step === 3) {
      // opened belly
      blob(c, 0, 88, 10, 30, '#7d1d22', 3);
      blob(c, 0, 88, 4, 22, '#4a0f14', 0);
    }
    if (!done) {
      c.strokeStyle = INK;
      line(c, -10, hy + 4, -4, hy - 2, 3);
      line(c, -4, hy + 4, -10, hy - 2, 3);
      line(c, 4, hy + 4, 10, hy - 2, 3);
      line(c, 10, hy + 4, 4, hy - 2, 3);
    }
    // rolled-up pelt bunched at the cut line (the "sock")
    if (skin > 0 && !done) {
      blob(c, 0, cut, 38, 9, this.fur);
      c.strokeStyle = 'rgba(0,0,0,.35)';
      line(c, -28, cut, 28, cut, 2);
    }
    // bleeding: a red line on the neck
    if (this.step === 1 && this.released >= 0) {
      c.strokeStyle = BLOOD;
      c.lineWidth = 5;
      line(c, -15, hy - 19, 15, hy - 19, 5);
    }
    c.restore();
    if (this.step === 1) {
      // knife comes in while holding
      if (this.released < 0) {
        const kx = 410 - Math.min(1, this.depth) * 100;
        c.save();
        c.translate(kx, 151);
        c.fillStyle = '#dfe4ea';
        c.strokeStyle = INK;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(0, -6);
        c.lineTo(-46, 0);
        c.lineTo(0, 7);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = '#5a3a20';
        c.beginPath();
        c.roundRect(0, -7, 40, 14, 4);
        c.fill();
        c.stroke();
        c.restore();
      }
      // bowl
      c.fillStyle = '#d9d2c6';
      c.strokeStyle = INK;
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(280, 222, 46, 12, 0, 0, Math.PI);
      c.lineTo(234, 216);
      c.ellipse(280, 216, 46, 8, 0, Math.PI, 0, true);
      c.closePath();
      c.fill();
      c.stroke();
      if (this.fill > 0) {
        c.fillStyle = BLOOD;
        c.beginPath();
        c.ellipse(280, 217, 40 * Math.min(1, 0.4 + this.fill), 3 + this.fill * 3, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = BLOOD;
      for (const d of this.drops) drop(c, d.x, d.y, 4);
      if (this.released >= 0 && this.doneT >= 0 && this.doneT < 1) burst(c, 420, 120, L('ŠMIK!', 'SNIP!'), '#ff6a6a', 1);
    }
    if (this.step === 2 && skin >= 1 && this.doneT >= 0) {
      // the pelt flies off
      const k = Math.min(1, this.doneT * 1.6);
      c.save();
      c.translate(280 + k * 170, 160 - k * 60);
      c.rotate(k * 2.5);
      blob(c, 0, 0, 40, 22, this.fur);
      c.restore();
      if (this.doneT < 1) burst(c, 150, 70, L('ŠVIH!', 'WHOOSH!'), '#ffd23a', 1);
    }
  }

  private drawEvisc(c: CanvasRenderingContext2D, t: number): void {
    // skinned carcass on the left with an opened belly
    this.drawHanging(c, t, 1, 130);
    // bins: waste (left) and carcass tray (right)
    bucket(c, 300, 196, L('ODPAD', 'WASTE'), '#5b8a3a');
    tray(c, 470, 206, L('TRUP', 'CARCASS'));
    const cur = this.fly ?? (this.oi < this.order.length ? { id: this.order[this.oi], keep: false, ok: true, t: -1 } : null);
    if (cur) {
      let ox = 385;
      let oy = 90 + Math.sin(t * 3) * 4;
      let sc = 1;
      if (cur.t >= 0) {
        const k = Math.min(1, cur.t / 0.6);
        const tx = cur.keep ? 470 : 300;
        const ty = cur.keep ? 190 : 175;
        ox = ox + (tx - ox) * k;
        oy = oy + (ty - oy) * k - Math.sin(k * Math.PI) * 50;
        sc = 1 - k * 0.45;
      }
      organ(c, cur.id, ox, oy, sc);
      if (cur.t >= 0 && cur.t < 0.7) burst(c, 400, 40, cur.ok ? L('SPRÁVNĚ!', 'RIGHT!') : L('CHYBA!', 'WRONG!'), cur.ok ? '#8fe36a' : '#ff6a6a', 0.75);
      if (cur.t >= 0 && !cur.keep && cur.t > 0.45) splat(c, 300, 214, 9, 3.3);
    }
  }

  private drawScale(c: CanvasRenderingContext2D, t: number): void {
    const w = this.inp.carcass;
    const max = Math.ceil((w + 400) / 1000) * 1000;
    const settle = this.t;
    const k = Math.min(1, settle / 0.5);
    const osc = settle < this.stableAt ? Math.exp(-settle * 1.4) * Math.cos(settle * 9) * 0.35 : 0;
    const read = this.recorded >= 0 ? w : Math.max(0, w * k * (1 + osc));
    const cx0 = 200;
    const cy0 = 128;
    // stand
    c.fillStyle = '#d33f3f';
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(cx0 - 70, 196, 140, 30, 8);
    c.fill();
    c.stroke();
    c.beginPath();
    c.roundRect(cx0 - 14, 180, 28, 20, 4);
    c.fill();
    c.stroke();
    // weighing pan on top with the carcass (bounces with the needle)
    const py = 62 + osc * 14;
    c.fillStyle = '#9aa6ad';
    c.beginPath();
    c.roundRect(cx0 - 10, py, 20, 40, 3);
    c.fill();
    c.stroke();
    blob(c, cx0 + 6, py - 14, 62, 13, '#e9a6a0');
    blob(c, cx0 - 58, py - 16, 15, 13, '#e9a6a0');
    c.strokeStyle = '#b76a63';
    c.lineWidth = 2;
    for (let i = 0; i < 4; i++) line(c, cx0 - 20 + i * 18, py - 22, cx0 - 26 + i * 18, py - 6, 2);
    c.fillStyle = '#cfd6db';
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(cx0, py, 86, 8, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // dial (a bit smaller, below the pan)
    c.save();
    c.translate(cx0, 146);
    c.scale(0.72, 0.72);
    c.translate(-cx0, -cy0);
    c.fillStyle = '#fffaf0';
    c.beginPath();
    c.arc(cx0, cy0, 74, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = '#d33f3f';
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.beginPath();
    c.arc(cx0, cy0, 78, 0, Math.PI * 2);
    c.stroke();
    const ang = (v: number) => -Math.PI * 0.75 + (v / max) * Math.PI * 1.5;
    c.font = '700 11px system-ui, sans-serif';
    c.fillStyle = INK;
    c.textAlign = 'center';
    for (let v = 0; v <= max; v += 250) {
      const a = ang(v);
      const big = v % 1000 === 0;
      line(c, cx0 + Math.cos(a - Math.PI / 2) * (big ? 56 : 62), cy0 + Math.sin(a - Math.PI / 2) * (big ? 56 : 62), cx0 + Math.cos(a - Math.PI / 2) * 68, cy0 + Math.sin(a - Math.PI / 2) * 68, big ? 3 : 1.5);
      if (big) c.fillText(`${v / 1000}`, cx0 + Math.cos(a - Math.PI / 2) * 44, cy0 + Math.sin(a - Math.PI / 2) * 44 + 4);
    }
    c.fillText('kg', cx0, cy0 + 40);
    const a = ang(read);
    c.strokeStyle = BLOOD;
    line(c, cx0, cy0, cx0 + Math.cos(a - Math.PI / 2) * 60, cy0 + Math.sin(a - Math.PI / 2) * 60, 4);
    dot(c, cx0, cy0, 6, INK);
    c.restore();
    // digital read-out
    const stable = this.t >= this.stableAt || this.recorded >= 0;
    c.fillStyle = '#1d2a1d';
    c.beginPath();
    c.roundRect(330, 90, 190, 56, 8);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.stroke();
    c.font = '700 30px monospace';
    c.fillStyle = stable ? '#8fff7a' : '#e0d36a';
    c.textAlign = 'right';
    c.fillText(`${Math.round(stable ? w : read)} g`, 508, 129);
    c.font = '700 12px system-ui, sans-serif';
    c.fillStyle = INK;
    c.textAlign = 'left';
    c.fillText(L('JATEČNÝ TRUP (TEPLÝ)', 'HOT CARCASS'), 332, 82);
    // reference: slaughter weight noted before
    c.font = '700 13px system-ui, sans-serif';
    c.fillStyle = INK;
    c.fillText(`${L('Porážková hmotnost', 'Slaughter weight')}: ${num(this.inp.live)} g`, 332, 172);
    if (this.recorded >= 0 && this.doneT < 1) burst(c, 430, 40, L('ZAPSÁNO!', 'RECORDED!'), '#8fe36a', 0.9);
    void t;
  }
}

// ------------------------------------------------------------------ tiny drawing helpers
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, col?: string): void {
  if (col) c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number): void {
  c.lineWidth = w;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}
/** filled ellipse with the comic outline */
function blob(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string, outline = 4): void {
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
  if (outline) {
    c.strokeStyle = INK;
    c.lineWidth = outline;
    c.stroke();
  }
}
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  c.fillStyle = col;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  c.stroke();
}
function drop(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.moveTo(x, y - r * 2.2);
  c.quadraticCurveTo(x + r, y - r * 0.4, x + r, y);
  c.arc(x, y, r, 0, Math.PI);
  c.quadraticCurveTo(x - r, y - r * 0.4, x, y - r * 2.2);
  c.fill();
}
/** cartoon blood splat (irregular blob + satellite drops) */
function splat(c: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
  const rnd = (i: number) => {
    const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  c.fillStyle = BLOOD;
  c.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rr = r * (0.7 + rnd(i) * 0.6);
    c.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr * 0.5);
  }
  c.closePath();
  c.fill();
  for (let i = 0; i < 4; i++) dot(c, x + (rnd(i + 20) - 0.5) * r * 5, y + (rnd(i + 30) - 0.5) * r, 1.5 + rnd(i + 40) * 2.5, BLOOD);
}
/** comic sound-effect burst with text */
function burst(c: CanvasRenderingContext2D, x: number, y: number, text: string, col: string, s: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = col;
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = i % 2 ? 34 : 52;
    c.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 0.75);
  }
  c.closePath();
  c.fill();
  c.stroke();
  c.font = '900 22px Impact, "Arial Black", system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 4;
  c.strokeStyle = '#fff';
  c.strokeText(text, 0, 1);
  c.fillStyle = INK;
  c.fillText(text, 0, 1);
  c.restore();
}
function bucket(c: CanvasRenderingContext2D, x: number, y: number, label: string, col: string): void {
  c.fillStyle = col;
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(x - 38, y - 40);
  c.lineTo(x + 38, y - 40);
  c.lineTo(x + 30, y + 28);
  c.lineTo(x - 30, y + 28);
  c.closePath();
  c.fill();
  c.stroke();
  c.font = '900 12px system-ui, sans-serif';
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.fillText(label, x, y);
}
function tray(c: CanvasRenderingContext2D, x: number, y: number, label: string): void {
  c.fillStyle = '#cfd6db';
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.roundRect(x - 54, y - 12, 108, 22, 6);
  c.fill();
  c.stroke();
  c.font = '900 12px system-ui, sans-serif';
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.fillText(label, x, y + 4);
}
function organ(c: CanvasRenderingContext2D, id: OrganId, x: number, y: number, s: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  if (id === 'stomach') {
    blob(c, 0, 0, 40, 28, '#e8b49a');
    blob(c, 26, -20, 10, 14, '#e8b49a');
  } else if (id === 'gut') {
    c.strokeStyle = INK;
    c.lineWidth = 14;
    c.lineCap = 'round';
    const path = () => {
      c.beginPath();
      for (let i = 0; i <= 60; i++) {
        const a = i * 0.42;
        const r = 6 + i * 0.6;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8);
      }
    };
    path();
    c.stroke();
    c.strokeStyle = '#e7a2a2';
    c.lineWidth = 8;
    path();
    c.stroke();
  } else if (id === 'bladder') {
    blob(c, 0, 4, 22, 24, '#f1e39a');
    blob(c, 0, -24, 5, 8, '#f1e39a', 3);
  } else if (id === 'gall') {
    c.fillStyle = '#6fa84a';
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(0, -30);
    c.quadraticCurveTo(22, 4, 0, 22);
    c.quadraticCurveTo(-22, 4, 0, -30);
    c.fill();
    c.stroke();
  } else if (id === 'liver') {
    blob(c, -22, 0, 26, 20, '#7a1f24');
    blob(c, 18, -4, 30, 22, '#7a1f24');
    blob(c, 0, 14, 22, 14, '#8a272c');
  } else {
    for (const sx of [-24, 24]) {
      blob(c, sx, 0, 16, 24, '#8a3030');
      dot(c, sx - Math.sign(sx) * 8, 0, 5, '#f3e4c4');
    }
  }
  c.restore();
}

/** Run the processing mini-game; resolves when the player has finished (or skipped) it. */
export function processGame(ctx: ProcessCtx, inp: ProcessInput): Promise<ProcessOutcome> {
  if ((window as unknown as { __skipProc?: boolean }).__skipProc) return Promise.resolve(quickOutcome());
  return new Promise((res) => new ProcessGame(ctx, inp, res));
}
