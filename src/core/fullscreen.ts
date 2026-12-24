// Fullscreen (round 19 #8): F anywhere, or the button in the menu / the phone's Settings.
// The Esc conflict: in browser fullscreen Esc normally leaves fullscreen (and the page never sees it).
// Chromium has the Keyboard Lock API – with Esc locked the game gets Esc as usual (pause / back) and
// the browser leaves fullscreen only when Esc is HELD (it shows "Press and hold Esc to exit full screen").
// Other browsers: Esc leaves fullscreen and the game pauses (lost mouse capture) – F goes back in.

interface KeyboardLock {
  lock?: (codes?: string[]) => Promise<void>;
  unlock?: () => void;
}
const kb = (): KeyboardLock | undefined => (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

export function fullscreenSupported(): boolean {
  return !!document.documentElement.requestFullscreen;
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await kb()?.lock?.(['Escape']);
  } catch {
    /* refused (no user gesture / not allowed) */
  }
}

let wired = false;
/** F toggles fullscreen (not while typing); listeners run once */
export function initFullscreen(onChange?: () => void): void {
  if (wired) return;
  wired = true;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const tg = e.target as HTMLElement | null;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    void toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) kb()?.unlock?.();
    onChange?.();
  });
}
