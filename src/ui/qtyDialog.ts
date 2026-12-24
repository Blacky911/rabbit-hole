// "How many?" after dragging a stack (round 18): Move all / Move N pieces, N from 1 to the stack size.
// Mouse: slider, number field, −/+ buttons. Gamepad (PadNav hands the pad over while it is open): d-pad
// left/right changes N (up/down by 5), A confirms N, Y = all, B cancels. Keyboard: Esc cancels, Enter confirms.
import { L } from '../core/L';
import { h } from './dom';

interface Open {
  el: HTMLDivElement;
  n: number;
  max: number;
  sync: () => void;
  done: (n: number) => void;
}

let cur: Open | null = null;

export function qtyOpen(): boolean {
  return !!cur && cur.el.isConnected;
}

export function qtyCancel(): void {
  cur?.el.remove();
  cur = null;
}

/** confirm the current choice (n = all when `all`) */
export function qtyConfirm(all = false): void {
  if (!cur) return;
  const c = cur;
  cur = null;
  c.el.remove();
  c.done(all ? c.max : c.n);
}

export function qtyStep(d: number): void {
  if (!cur) return;
  cur.n = Math.max(1, Math.min(cur.max, cur.n + d));
  cur.sync();
}

/** ask how many of `max` pieces of `name` to move; `done(n)` gets 1..max */
export function askQty(name: string, max: number, done: (n: number) => void): void {
  qtyCancel();
  const host = document.querySelector<HTMLElement>('.window-wrap[style*="flex"]') ?? document.body;
  const el = h('div', 'panel qty-dlg', undefined, host);
  h('b', '', `${L('Kolik přesunout?', 'How many to move?')} – ${name}`, el);
  const row = h('div', 'qrow', undefined, el);
  const minus = h('button', '', '−', row);
  const range = h('input', '', undefined, row) as HTMLInputElement;
  range.type = 'range';
  range.min = '1';
  range.max = String(max);
  const num = h('input', 'qnum', undefined, row) as HTMLInputElement;
  num.type = 'number';
  num.min = '1';
  num.max = String(max);
  const plus = h('button', '', '+', row);
  const btns = h('div', 'qbtns', undefined, el);
  const all = h('button', '', `${L('Přesunout vše', 'Move all')} (${max})`, btns);
  const some = h('button', 'primary', '', btns);
  const cancel = h('button', '', L('Zrušit', 'Cancel'), btns);
  h('div', 'small', L('Ovladač: ◀ ▶ počet, A = přesunout, Y = vše, B = zrušit', 'Gamepad: ◀ ▶ amount, A = move, Y = all, B = cancel'), el).style.cssText = 'font-size:11px;color:var(--ink-dim);margin-top:6px';
  const o: Open = {
    el,
    n: 1, // default: one piece (round 19 #9)
    max,
    done,
    sync: () => {
      range.value = String(o.n);
      num.value = String(o.n);
      some.textContent = `${L('Přesunout', 'Move')} ${o.n} ${L('ks', 'pcs')}`;
    },
  };
  cur = o;
  o.sync();
  range.oninput = () => {
    o.n = +range.value;
    o.sync();
  };
  num.oninput = () => {
    const v = Math.round(+num.value);
    if (Number.isFinite(v) && v >= 1) {
      o.n = Math.min(max, v);
      some.textContent = `${L('Přesunout', 'Move')} ${o.n} ${L('ks', 'pcs')}`;
      range.value = String(o.n);
    }
  };
  num.onkeydown = (e) => {
    if (e.key === 'Enter') qtyConfirm();
  };
  minus.onclick = () => qtyStep(-1);
  plus.onclick = () => qtyStep(1);
  all.onclick = () => qtyConfirm(true);
  some.onclick = () => qtyConfirm();
  cancel.onclick = () => qtyCancel();
  // clicks inside must not reach the window below (slot clicks, drag start)
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
}
