import './ui/style.css';
import { Game } from './game/game';
import { getLang, setLang } from './core/i18n';
import { showMainMenu } from './ui/menu';
import { audio } from './core/audio';
import { pad } from './core/gamepad';
import { PadNav } from './ui/padnav';
import { initFullscreen } from './core/fullscreen';

async function boot(): Promise<void> {
  setLang(getLang());
  initFullscreen();
  audio.music('menu');
  const gameEl = document.getElementById('game')!;
  const uiEl = document.getElementById('ui')!;
  // gamepad navigation for the main menu (the game loop takes over afterwards)
  const nav = new PadNav(uiEl);
  let inMenu = true;
  let last = performance.now();
  const menuLoop = (now: number) => {
    if (!inMenu) return;
    pad.update(Math.min(0.05, (now - last) / 1000));
    last = now;
    if (pad.connected) {
      if (pad.pressed(0)) audio.unlock();
      nav.update(pad);
    }
    requestAnimationFrame(menuLoop);
  };
  requestAnimationFrame(menuLoop);
  const { name, cont, tester, mode } = await showMainMenu(uiEl, (m) => Game.hasSave(m));
  inMenu = false;
  if (!cont && mode !== 'arena') Game.clearSave(mode);
  const game = new Game(gameEl, uiEl, name, mode);
  if (cont) game.load();
  else game.setTester(tester);
  (window as unknown as { __game: Game }).__game = game; // debug / automated tests
  game.start();
}

boot();
