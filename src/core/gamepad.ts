// Standard-mapping gamepad (Xbox / ROG Ally / most controllers) polled once per frame.

export const BTN = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  VIEW: 8,
  MENU: 9,
  LS: 10,
  RS: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

const DEAD = 0.22;

function dz(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * k, y * k];
}

export class Pad {
  connected = false;
  lx = 0;
  ly = 0;
  rx = 0;
  ry = 0;
  lt = 0;
  rt = 0;
  private now: boolean[] = new Array(17).fill(false);
  private prev: boolean[] = new Array(17).fill(false);
  /** performance.now() of the last meaningful pad activity */
  lastUsed = 0;
  /** synthetic directional "presses" with key-repeat for menu navigation */
  private navHeld = '';
  private navT = 0;
  nav: '' | 'up' | 'down' | 'left' | 'right' = '';

  update(dt: number): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p && p.connected && (!gp || p.timestamp > gp.timestamp)) gp = p;
    this.prev = this.now.slice();
    if (!gp) {
      this.connected = false;
      this.now.fill(false);
      this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0;
      this.nav = '';
      return;
    }
    this.connected = true;
    for (let i = 0; i < 17; i++) {
      const b = gp.buttons[i];
      this.now[i] = !!b && (b.pressed || b.value > 0.5);
    }
    [this.lx, this.ly] = dz(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
    [this.rx, this.ry] = dz(gp.axes[2] ?? 0, gp.axes[3] ?? 0);
    this.lt = gp.buttons[BTN.LT]?.value ?? 0;
    this.rt = gp.buttons[BTN.RT]?.value ?? 0;
    if (this.now.some((v, i) => v && !this.prev[i]) || Math.hypot(this.lx, this.ly) > 0.3 || Math.hypot(this.rx, this.ry) > 0.3)
      this.lastUsed = performance.now();

    // menu navigation from d-pad or left stick, with repeat
    let dir = '';
    if (this.now[BTN.UP] || this.ly < -0.6) dir = 'up';
    else if (this.now[BTN.DOWN] || this.ly > 0.6) dir = 'down';
    else if (this.now[BTN.LEFT] || this.lx < -0.6) dir = 'left';
    else if (this.now[BTN.RIGHT] || this.lx > 0.6) dir = 'right';
    this.nav = '';
    if (dir !== this.navHeld) {
      this.navHeld = dir;
      this.navT = 0.38;
      this.nav = dir as Pad['nav'];
    } else if (dir) {
      this.navT -= dt;
      if (this.navT <= 0) {
        this.navT = 0.12;
        this.nav = dir as Pad['nav'];
      }
    }
  }

  down(b: number): boolean {
    return this.now[b];
  }
  pressed(b: number): boolean {
    return this.now[b] && !this.prev[b];
  }
  /** True if the pad was used more recently than mouse/keyboard. */
  active(lastKbm: number): boolean {
    return this.connected && this.lastUsed > lastKbm;
  }
}

export const pad = new Pad();
