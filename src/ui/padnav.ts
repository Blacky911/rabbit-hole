// Gamepad navigation for HTML UI: spatial focus movement, A = click, number pad for numeric inputs.
import { BTN, type Pad } from '../core/gamepad';
import { h } from './dom';
import { qtyConfirm, qtyOpen, qtyStep } from './qtyDialog';

const css = `
.padfocus { outline: 3px solid #4fd8ff !important; outline-offset: 3px; box-shadow: 0 0 0 7px rgba(79,216,255,0.28), 0 0 18px rgba(79,216,255,0.55) !important; animation: padPulse 1.1s ease-in-out infinite; }
@keyframes padPulse { 50% { outline-color: #b8efff; box-shadow: 0 0 0 9px rgba(79,216,255,0.18), 0 0 24px rgba(79,216,255,0.7); } }
.numpad { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); padding:14px; z-index:50; pointer-events:auto; text-align:center; }
.numpad .v { font:700 30px monospace; background:#111; color:#7fff7a; border-radius:8px; padding:8px 12px; margin-bottom:8px; min-width:200px; }
.numpad .g { display:grid; grid-template-columns:repeat(3,62px); gap:6px; justify-content:center; }
.numpad button { height:50px; font-size:20px; }
.padhint { position:absolute; right:16px; bottom:16px; font-size:12px; color:var(--ink-dim); padding:6px 10px; }
`;

const FOCUSABLE = 'button:not([disabled]), input, .bcard, .slot';

export class PadNav {
  private focused: HTMLElement | null = null;
  private numpad: { el: HTMLDivElement; input: HTMLInputElement; val: string; btns: HTMLButtonElement[]; i: number } | null = null;

  constructor(private root: HTMLElement) {
    h('style', '', css, document.head);
  }

  private candidates(): HTMLElement[] {
    const scope = this.scope();
    if (!scope) return [];
    return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    });
  }

  /** The topmost interactive layer: numpad > window > menu > dialog. */
  private scope(): HTMLElement | null {
    const win = this.root.querySelector<HTMLElement>('.window-wrap[style*="flex"] .window');
    if (win) return win;
    const menu = this.root.querySelector<HTMLElement>('.menu');
    if (menu) return menu;
    return null;
  }

  hasUi(): boolean {
    return !!this.numpad || !!this.scope();
  }

  private setFocus(e: HTMLElement | null): void {
    this.focused?.classList.remove('padfocus');
    this.focused = e;
    if (e) {
      e.classList.add('padfocus');
      e.scrollIntoView({ block: 'nearest' });
      e.dispatchEvent(new MouseEvent('mouseenter'));
    }
  }

  /** Returns true if the pad input was consumed by the UI. */
  update(p: Pad): boolean {
    // the "how many?" dialog of a dragged stack owns the pad while it is open
    if (qtyOpen()) {
      if (p.nav === 'left') qtyStep(-1);
      else if (p.nav === 'right') qtyStep(1);
      else if (p.nav === 'up') qtyStep(5);
      else if (p.nav === 'down') qtyStep(-5);
      if (p.pressed(BTN.A)) qtyConfirm();
      else if (p.pressed(BTN.Y)) qtyConfirm(true);
      return true;
    }
    if (this.numpad) {
      this.updateNumpad(p);
      return true;
    }
    const list = this.candidates();
    if (!list.length) {
      this.setFocus(null);
      return false;
    }
    if (!this.focused || !list.includes(this.focused) || !this.focused.isConnected) {
      // re-find an equivalent element after a re-render (same text), else the first primary button
      const same = this.focused ? list.find((e) => e.textContent === this.focused!.textContent && e.tagName === this.focused!.tagName) : null;
      this.setFocus(same ?? list.find((e) => e.classList.contains('primary')) ?? list[0]);
    }
    if (p.nav) this.move(p.nav, list);
    if (p.pressed(BTN.A) && this.focused) {
      const f = this.focused;
      if (f instanceof HTMLInputElement && (f.type === 'number' || f.inputMode === 'numeric')) this.openNumpad(f);
      else if (f instanceof HTMLInputElement) f.focus();
      else f.click();
    }
    return true;
  }

  private move(dir: string, list: HTMLElement[]): void {
    const cur = this.focused!.getBoundingClientRect();
    const cx = cur.left + cur.width / 2;
    const cy = cur.top + cur.height / 2;
    let best: HTMLElement | null = null;
    let bs = Infinity;
    for (const e of list) {
      if (e === this.focused) continue;
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2 - cx;
      const y = r.top + r.height / 2 - cy;
      const along = dir === 'up' ? -y : dir === 'down' ? y : dir === 'left' ? -x : x;
      const vert = dir === 'up' || dir === 'down';
      // sideways offset = the gap between the two boxes (0 when they overlap), so a wide field above a row of
      // buttons leads to that row and not to a far-away button that happens to share its centre line
      const gap = vert ? Math.max(0, r.left - cur.right, cur.left - r.right) : Math.max(0, r.top - cur.bottom, cur.top - r.bottom);
      const across = vert ? Math.abs(x) : Math.abs(y);
      if (along <= 4) continue;
      // left/right stays in the same row unless nothing is there (tabs above a grid of cards…)
      const score = along + gap * (vert ? 2.2 : 5) + across * 0.1;
      if (score < bs) {
        bs = score;
        best = e;
      }
    }
    if (best) this.setFocus(best);
  }

  // ------------------------------------------------------------------ numeric pad
  private openNumpad(input: HTMLInputElement): void {
    const el = h('div', 'panel numpad', undefined, this.root);
    const v = h('div', 'v', input.value || '0', el);
    const g = h('div', 'g', undefined, el);
    const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '⌫', '0', 'OK'];
    const btns = keys.map((k) => h('button', k === 'OK' ? 'primary' : '', k, g));
    this.numpad = { el, input, val: input.value, btns, i: 10 };
    const np = this.numpad;
    const refresh = () => {
      v.textContent = np.val || '0';
      btns.forEach((b, i) => b.classList.toggle('padfocus', i === np.i));
    };
    btns.forEach((b, i) =>
      (b.onclick = () => {
        np.i = i;
        this.numKey(keys[i]);
        refresh();
      }),
    );
    (np as unknown as { refresh: () => void }).refresh = refresh;
    refresh();
  }

  private numKey(k: string): void {
    const np = this.numpad!;
    if (k === 'OK') {
      np.input.value = np.val;
      np.input.dispatchEvent(new Event('input'));
      np.el.remove();
      this.numpad = null;
      return;
    }
    if (k === '⌫') np.val = np.val.slice(0, -1);
    else if (np.val.length < 7) np.val = (np.val === '0' ? '' : np.val) + k;
  }

  private updateNumpad(p: Pad): void {
    const np = this.numpad!;
    const refresh = (np as unknown as { refresh: () => void }).refresh;
    if (p.nav) {
      const col = np.i % 3;
      const row = Math.floor(np.i / 3);
      if (p.nav === 'left' && col > 0) np.i--;
      if (p.nav === 'right' && col < 2) np.i++;
      if (p.nav === 'up' && row > 0) np.i -= 3;
      if (p.nav === 'down' && row < 3) np.i += 3;
      refresh();
    }
    if (p.pressed(BTN.A)) {
      this.numKey(np.btns[np.i].textContent!);
      if (this.numpad) refresh();
    } else if (p.pressed(BTN.X)) {
      this.numKey('⌫');
      refresh();
    } else if (p.pressed(BTN.B)) {
      np.el.remove();
      this.numpad = null;
    } else if (p.pressed(BTN.MENU) || p.pressed(BTN.Y)) {
      this.numKey('OK');
    }
  }
}
