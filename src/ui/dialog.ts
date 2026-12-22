// Speech dialog with a procedurally drawn portrait. Click / Space / E / Enter advances.
import { h } from './dom';
import { L } from '../core/L';

export type Speaker = 'supervisor' | 'player' | 'narrator';

export interface Line {
  who: Speaker;
  name: string;
  text: string;
}

function drawPortrait(c: HTMLCanvasElement, who: Speaker): void {
  const g = c.getContext('2d')!;
  const W = c.width;
  g.clearRect(0, 0, W, W);
  if (who === 'supervisor') {
    // grey-haired professor with glasses, on a phone screen
    g.fillStyle = '#3a4b5a';
    g.fillRect(0, 0, W, W);
    g.fillStyle = '#5a6f80';
    g.fillRect(0, W * 0.78, W, W * 0.22);
    g.fillStyle = '#6b4f3a'; // jacket
    g.beginPath();
    g.moveTo(W * 0.12, W);
    g.lineTo(W * 0.25, W * 0.72);
    g.lineTo(W * 0.75, W * 0.72);
    g.lineTo(W * 0.88, W);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(W * 0.42, W * 0.72);
    g.lineTo(W * 0.5, W * 0.9);
    g.lineTo(W * 0.58, W * 0.72);
    g.fill();
    g.fillStyle = '#e8c2a0'; // face
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.46, W * 0.2, W * 0.24, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d7d7d7'; // hair + beard
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.28, W * 0.21, W * 0.1, 0, Math.PI, 0);
    g.fill();
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.62, W * 0.15, W * 0.09, 0, 0, Math.PI);
    g.fill();
    g.strokeStyle = '#222';
    g.lineWidth = W * 0.025;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(W * (0.5 + s * 0.085), W * 0.45, W * 0.055, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(W * 0.47, W * 0.45);
    g.lineTo(W * 0.53, W * 0.45);
    g.stroke();
    // rabbit-ear tie pin, because of course
    g.fillStyle = '#ffcf4a';
    g.fillRect(W * 0.485, W * 0.8, W * 0.03, W * 0.12);
  } else if (who === 'player') {
    g.fillStyle = '#4d3a5a';
    g.fillRect(0, 0, W, W);
    g.fillStyle = '#3a2316';
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.55, W * 0.3, W * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2b2e38';
    g.fillRect(W * 0.2, W * 0.8, W * 0.6, W * 0.2);
    g.fillStyle = '#e2b393';
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.48, W * 0.17, W * 0.21, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a2316';
    g.beginPath();
    g.ellipse(W * 0.5, W * 0.3, W * 0.19, W * 0.09, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#4a2c17';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(W * (0.5 + s * 0.07), W * 0.47, W * 0.022, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = '#222';
    g.fillRect(0, 0, W, W);
  }
}

export class Dialog {
  private el: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private who: HTMLDivElement;
  private txt: HTMLDivElement;
  private more: HTMLDivElement;
  private queue: Line[] = [];
  private shown = '';
  private full = '';
  private typing = 0;
  private resolveFn: (() => void) | null = null;
  open = false;
  /** every spoken line (the phone's Messages app keeps them) */
  onLine: ((l: Line) => void) | null = null;
  /** a phone call (a batch with the supervisor) has ended */
  onCallEnd: (() => void) | null = null;
  private inCall = false;
  skipLabel = '';
  onSkip: (() => void) | null = null;
  /** a clickable skip button is shown (the mouse must stay free) */
  get hasSkip(): boolean {
    return this.open && !!this.onSkip && !!this.skipLabel;
  }

  constructor(root: HTMLElement) {
    this.el = h('div', 'panel dialog', undefined, root);
    this.el.style.display = 'none';
    this.canvas = h('canvas', '', undefined, this.el);
    this.canvas.width = this.canvas.height = 96;
    const col = h('div', 'col', undefined, this.el);
    col.style.flex = '1';
    this.who = h('div', 'who', '', col);
    this.txt = h('div', 'txt', '', col);
    this.more = h('div', 'more', '', col);
    this.el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).classList.contains('skip')) return;
      this.advance();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        this.advance();
      }
    });
  }

  /** Show lines in sequence; resolves after the last one is dismissed. */
  say(lines: Line[]): Promise<void> {
    this.queue.push(...lines);
    if (!this.open) this.next();
    return new Promise((r) => {
      const prev = this.resolveFn;
      this.resolveFn = () => {
        prev?.();
        r();
      };
    });
  }

  update(dt: number): void {
    if (!this.open || this.shown.length >= this.full.length) return;
    this.typing += dt * 55;
    const n = Math.min(this.full.length, Math.floor(this.typing));
    if (n !== this.shown.length) {
      this.shown = this.full.slice(0, n);
      this.txt.textContent = this.shown;
      this.txt.scrollTop = this.txt.scrollHeight;
    }
  }

  /** Gamepad: trigger the skip button if present. */
  skip(): void {
    (this.more.querySelector('.skip') as HTMLButtonElement | null)?.click();
  }

  private next(): void {
    const line = this.queue.shift();
    if (!line) {
      if (this.inCall) {
        this.inCall = false;
        this.onCallEnd?.();
      }
      this.open = false;
      this.el.style.display = 'none';
      const r = this.resolveFn;
      this.resolveFn = null;
      r?.();
      return;
    }
    this.open = true;
    if (line.who === 'supervisor') this.inCall = true;
    if (line.who !== 'narrator') this.onLine?.(line);
    this.el.dataset.call = line.who === 'narrator' ? '' : this.inCall ? L('Hovor', 'Call') : '';
    this.el.style.display = 'flex';
    this.el.className = `panel dialog ${line.who === 'narrator' ? 'caption' : `phone ${line.who}`}`;
    this.canvas.style.display = line.who === 'narrator' ? 'none' : 'block';
    drawPortrait(this.canvas, line.who);
    this.who.textContent = line.name;
    this.full = line.text;
    this.shown = '';
    this.typing = 0;
    this.txt.textContent = '';
    this.more.innerHTML = '';
    const hint = h('span', '', '▶ Space / E', this.more);
    hint.style.opacity = '0.7';
    if (this.onSkip && this.skipLabel) {
      const b = h('button', 'skip', this.skipLabel, this.more);
      b.onclick = () => {
        this.queue = [];
        const cb = this.onSkip;
        this.next();
        cb?.();
      };
    }
  }

  advance(): void {
    if (this.shown.length < this.full.length) {
      this.shown = this.full;
      this.txt.textContent = this.full;
      return;
    }
    this.next();
  }
}
