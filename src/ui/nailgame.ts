// Hammering mini-game: a marker swings over a bar, hit when it is inside the green zone.
// Works with mouse (button), keyboard (Space / E / Enter) and gamepad (A clicks the focused button).
import { L } from '../core/L';
import { h } from './dom';
import type { Hud } from './hud';

const css = `
.nailgame { text-align:center; min-width:420px; }
.nailgame .bar { position:relative; height:26px; border-radius:13px; background:linear-gradient(90deg,#5a1f1f,#6b3a1f 30%,#3f6b2f 42%,#3f6b2f 58%,#6b3a1f 70%,#5a1f1f); margin:16px 0 10px; box-shadow:inset 0 2px 6px rgba(0,0,0,.5); }
.nailgame .zone { position:absolute; top:-3px; bottom:-3px; border:2px solid #9cff7b; border-radius:8px; }
.nailgame .mk { position:absolute; top:-8px; width:6px; height:42px; margin-left:-3px; background:#fff; border-radius:3px; box-shadow:0 0 6px #fff; }
.nailgame .nails { font-size:22px; letter-spacing:3px; margin:6px 0; }
.nailgame .msg { min-height:20px; font-weight:700; }
`;
let cssDone = false;

export interface NailGameOpts {
  title: string;
  nails: number;
  onHit: (done: number, total: number) => void;
  onMiss: () => void;
  onDone: () => void;
}

export function nailGame(hud: Hud, o: NailGameOpts): void {
  if (!cssDone) {
    h('style', '', css, document.head);
    cssDone = true;
  }
  let done = 0;
  let pos = 0;
  let dir = 1;
  let speed = 0.9;
  let zoneC = 0.5;
  const zoneW = 0.16;
  let msg = '';
  let msgCls = '';
  let alive = true;
  let mk: HTMLDivElement | null = null;
  let lock = 0;

  const hit = () => {
    if (!alive || performance.now() < lock) return;
    lock = performance.now() + 250;
    if (Math.abs(pos - zoneC) <= zoneW / 2 || (window as unknown as { __autoNail?: boolean }).__autoNail) {
      done++;
      msg = L('Bum! Hřebík sedí.', 'Bang! Nail in.');
      msgCls = 'ok';
      o.onHit(done, o.nails);
      zoneC = 0.2 + Math.random() * 0.6;
      speed = Math.min(1.8, speed + 0.08);
      if (done >= o.nails) {
        alive = false;
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('mousedown', onMouse, true);
        setTimeout(() => {
          hud.closeWindow();
          o.onDone();
        }, 350);
      }
    } else {
      msg = L('Au! Vedle – málem palec.', 'Ouch! Missed – nearly the thumb.');
      msgCls = 'bad';
      o.onMiss();
    }
    hud.refresh();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter') {
      e.preventDefault();
      hit();
    }
  };
  // with the mouse still captured, a left click anywhere strikes
  const onMouse = (e: MouseEvent) => {
    if (document.pointerLockElement && e.button === 0) hit();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('mousedown', onMouse, true);

  const render = (el: HTMLDivElement) => {
    el.classList.add('nailgame');
    h('h2', '', o.title, el).style.justifyContent = 'center';
    h('div', 'small', L('Uhoď, když je ukazatel v zeleném poli (Mezerník / E / A / klik).', 'Strike when the marker is in the green zone (Space / E / A / click).'), el);
    const bar = h('div', 'bar', undefined, el);
    const zone = h('div', 'zone', undefined, bar);
    zone.style.left = `${(zoneC - zoneW / 2) * 100}%`;
    zone.style.width = `${zoneW * 100}%`;
    mk = h('div', 'mk', undefined, bar);
    mk.style.left = `${pos * 100}%`;
    h('div', 'nails', '🔨 ' + '●'.repeat(done) + '○'.repeat(o.nails - done), el);
    h('div', `msg ${msgCls}`, msg, el);
    const b = h('button', 'primary', L('Uhodit!', 'Strike!'), el);
    b.onclick = hit;
  };
  hud.openCustom('', render, false);
  hud.keepLock = true;
  let last = performance.now();
  const tick = (now: number) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pos += dir * speed * dt;
    if (pos > 1) {
      pos = 1;
      dir = -1;
    } else if (pos < 0) {
      pos = 0;
      dir = 1;
    }
    if (mk) mk.style.left = `${pos * 100}%`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
