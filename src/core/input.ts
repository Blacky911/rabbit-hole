// Keyboard + mouse input (+ gamepad mapped onto the same actions).
// Movement keys are read by code (KeyW…) so they work on any layout.
import { BTN, type Pad } from './gamepad';

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  mouseDown = false;
  mouseClicked = false;
  rightClicked = false;
  /** right button toggles aiming: on press while the mouse is captured, otherwise on a release without a drag */
  rightToggle = false;
  /** gamepad LT held = aiming */
  padAim = false;
  private rightDrag = 0;
  wheel = 0;
  /** When false, gameplay input is ignored (menus open). */
  enabled = true;
  /** analog movement from the gamepad (-1..1), 0 when idle */
  moveX = 0;
  moveY = 0;
  analogRun = false;
  /** accumulated mouse-look deltas (pointer lock or right-drag) */
  lookDX = 0;
  lookDY = 0;
  /** the game wants the pointer locked (no menus open) */
  wantLock = false;
  readonly el: HTMLElement;
  /** time of the last keyboard/mouse activity – used to decide which device is active */
  lastKbm = 0;
  private padRt = false;
  /** wheel delta came from LB/RB (weapon switch only, no zoom) */
  wheelIsPad = false;

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }

  constructor(el: HTMLElement) {
    this.el = el;
    document.addEventListener('mousemove', (e) => {
      if (this.locked || e.buttons & 2) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
      if (e.buttons & 2) this.rightDrag += Math.abs(e.movementX) + Math.abs(e.movementY);
    });
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.lastKbm = performance.now();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      // Ctrl = crouch: keep the browser's Ctrl+S / Ctrl+D… shortcuts out of the game (Ctrl+W / Ctrl+T cannot be blocked)
      if (e.ctrlKey && !e.altKey && !['KeyC', 'KeyV', 'KeyX', 'KeyR'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    el.addEventListener('mousemove', (e) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.lastKbm = performance.now();
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    el.addEventListener('mousedown', (e) => {
      this.lastKbm = performance.now();
      if (this.wantLock && !this.locked && e.button === 0) {
        el.requestPointerLock?.();
        return; // the locking click does not attack
      }
      if (e.button === 0) {
        this.mouseDown = true;
        this.mouseClicked = true;
      } else if (e.button === 2) {
        this.rightClicked = true;
        this.rightDrag = 0;
        if (this.locked) this.rightToggle = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
      // without pointer lock a right drag turns the camera – only a plain right click toggles aiming
      if (e.button === 2 && !this.locked && this.rightDrag < 8 && e.target === el) this.rightToggle = true;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // a click / key that closed a window: re-capture the mouse inside the same user gesture
    const relock = (e: Event) => {
      if (e instanceof KeyboardEvent && e.code === 'Escape') return;
      if (!this.locked && !this.padActive && this.shouldLock()) {
        try {
          const r = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
          r?.catch?.(() => {});
        } catch {
          /* denied – the click hint stays */
        }
      }
    };
    window.addEventListener('click', relock);
    window.addEventListener('keyup', relock);
    el.addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
  }

  /** live "should the mouse be captured now" check (set by the game) */
  shouldLock: () => boolean = () => false;
  /** true while a gamepad is the active device (no pointer lock then) */
  padActive = false;
  private relockAt = 0;
  /** Re-acquire pointer lock after a window closed. Browsers only allow it right after a user
   *  gesture (click / key), so we try while the page still has transient user activation. */
  tryRelock(padActive: boolean): void {
    if (padActive || !document.hasFocus()) return;
    const now = performance.now();
    if (now < this.relockAt) return;
    const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (ua && !ua.isActive) return;
    this.relockAt = now + 400;
    try {
      const r = this.el.requestPointerLock?.() as unknown as Promise<void> | undefined;
      r?.catch?.(() => {});
    } catch {
      /* not allowed now – the click hint stays */
    }
  }

  /** Inject a one-frame key press (used by the gamepad mapping). */
  press(code: string): void {
    this.pressed.add(code);
  }

  /** Map gamepad state onto gameplay actions. `ui` = a menu/window is consuming the pad. */
  applyPad(p: Pad, ui: boolean): void {
    this.moveX = this.moveY = 0;
    this.analogRun = false;
    this.padAim = false;
    if (!p.connected) return;
    if (ui) {
      if (p.pressed(BTN.B) || p.pressed(BTN.MENU)) this.press('Escape');
      if (p.pressed(BTN.VIEW)) this.press('KeyM');
      return;
    }
    this.moveX = p.lx;
    this.moveY = p.ly;
    this.analogRun = Math.hypot(p.lx, p.ly) > 0.92 || p.down(BTN.LS);
    if (p.pressed(BTN.A)) this.press('KeyE');
    if (p.pressed(BTN.X)) this.press('KeyR');
    if (p.pressed(BTN.Y)) this.press('KeyH');
    if (p.pressed(BTN.B)) this.press('Space');
    if (p.pressed(BTN.VIEW)) this.press('KeyM');
    if (p.pressed(BTN.MENU)) this.press('Escape');
    if (p.pressed(BTN.UP)) this.press('KeyI');
    if (p.pressed(BTN.DOWN)) this.press('KeyJ');
    if (p.pressed(BTN.RS)) this.press('Crouch');
    // d-pad left: binoculars
    if (p.pressed(BTN.LEFT)) this.press('KeyB');
    if (p.pressed(BTN.RIGHT)) this.press('CamRight');
    if (p.pressed(BTN.LB) || p.pressed(BTN.RB)) {
      this.wheel += p.pressed(BTN.RB) ? 1 : -1;
      this.wheelIsPad = true;
    }
    // LT held: aim (sights, zoom, tighter spread)
    const lt = p.lt > 0.5;
    this.padAim = lt;
    const rt = p.rt > 0.5;
    if (rt && !this.padRt) this.mouseClicked = true;
    if (rt) this.mouseDown = true;
    else if (this.padRt) this.mouseDown = false;
    this.padRt = rt;
  }

  isDown(code: string): boolean {
    return this.enabled && this.down.has(code);
  }
  /** True only on the frame the key went down. UI keys work even when disabled. */
  wasPressed(code: string, ignoreEnabled = false): boolean {
    return (this.enabled || ignoreEnabled) && this.pressed.has(code);
  }
  endFrame(): void {
    this.pressed.clear();
    this.mouseClicked = false;
    this.rightClicked = false;
    this.rightToggle = false;
    this.wheel = 0;
    this.wheelIsPad = false;
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
