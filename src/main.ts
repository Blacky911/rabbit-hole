import './ui/style.css';
import { Game } from './game/game';
import { getLang, setLang } from './core/i18n';
import { showMainMenu } from './ui/menu';

async function boot(): Promise<void> {
  setLang(getLang());
  const gameEl = document.getElementById('game')!;
  const uiEl = document.getElementById('ui')!;
  const { name } = await showMainMenu(uiEl);
  const game = new Game(gameEl, uiEl, name);
  (window as unknown as { __game: Game }).__game = game; // debug / automated tests
  game.start();
}

boot();
