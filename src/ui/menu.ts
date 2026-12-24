import { fullscreenSupported, isFullscreen, toggleFullscreen } from '../core/fullscreen';
import { getLang, setLang, t, type Lang } from '../core/i18n';
import { events } from '../core/events';
import { h, TORNADO_SVG } from './dom';
import { L } from '../core/L';
import { MODE_KEY, MODES, type GameMode } from '../game/modes';

/** Start screen: player name + language + game mode. Resolves when the player starts. */
export function showMainMenu(root: HTMLElement, hasSave: (mode: GameMode) => boolean): Promise<{ name: string; lang: Lang; cont: boolean; tester: boolean; mode: GameMode }> {
  return new Promise((resolve) => {
    let mode: GameMode = (localStorage.getItem(MODE_KEY) as GameMode) ?? 'story';
    if (!MODES.some((m) => m.id === mode && m.ready)) mode = 'story';
    const wrap = h('div', 'menu', undefined, root);
    const card = h('div', 'panel menu-card', undefined, wrap);
    const logo = h('div', 'menu-logo', undefined, card);
    logo.innerHTML = TORNADO_SVG;
    const title = h('h1', '', '', card);
    const sub = h('div', 'sub', '', card);
    const lName = h('label', '', '', card);
    const input = h('input', '', undefined, card);
    input.maxLength = 18;
    input.value = localStorage.getItem('rh.name') ?? '';
    const lLang = h('label', '', '', card);
    const row = h('div', 'row', undefined, card);
    const bCs = h('button', '', 'Čeština', row);
    const bEn = h('button', '', 'English', row);
    // game mode
    const lMode = h('label', '', '', card);
    const modes = h('div', 'modes', undefined, card);
    const modeBtns = MODES.map((m) => {
      const b = h('button', 'mode', undefined, modes);
      b.dataset.mode = m.id;
      if (!m.ready) b.disabled = true;
      b.onclick = () => {
        mode = m.id;
        render();
      };
      return b;
    });
    // tester build: only one feeding period (quick playthrough)
    const tRow = h('label', 'tester', undefined, card);
    tRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:10px;cursor:pointer;font-size:13px';
    const tBox = h('input', '', undefined, tRow) as HTMLInputElement;
    tBox.type = 'checkbox';
    tBox.style.cssText = 'width:18px;height:18px;margin:0';
    tBox.checked = localStorage.getItem('rh.tester') === '1';
    const tTxt = h('span', '', '', tRow);
    const err = h('div', 'err', '', card);
    const cont = h('button', 'primary start', '', card);
    const start = h('button', 'start', '', card);
    const controls = h('div', 'controls', '', card);
    const padc = h('div', 'controls', '', card);
    h('div', 'menu-version', __APP_VERSION__, wrap);
    // fullscreen (round 19 #8) – also F anywhere
    if (fullscreenSupported()) {
      const fs = h('button', 'fs-btn', '', wrap);
      const draw = () => (fs.textContent = isFullscreen() ? L('⛶ Ukončit celou obrazovku (F)', '⛶ Exit full screen (F)') : L('⛶ Celá obrazovka (F)', '⛶ Full screen (F)'));
      draw();
      fs.onclick = () => void toggleFullscreen();
      document.addEventListener('fullscreenchange', draw);
    }

    const render = () => {
      title.textContent = t('menu.title');
      sub.textContent = t('menu.subtitle');
      lName.textContent = t('menu.name');
      input.placeholder = t('menu.namePlaceholder');
      lLang.textContent = t('menu.lang');
      const saved = hasSave(mode);
      cont.style.display = saved ? 'block' : 'none';
      start.classList.toggle('primary', !saved);
      start.style.marginTop = saved ? '8px' : '';
      start.textContent = mode === 'arena' ? L('⚔️ Do arény', '⚔️ Enter the arena') : mode === 'free' ? (saved ? L('🌻 Nová farma', '🌻 New farm') : L('🌻 Začít farmu', '🌻 Start the farm')) : mode === 'survival' ? (saved ? L('🌙 Nová hra (od 1. noci)', '🌙 New game (from night 1)') : L('🌙 Začít přežívat', '🌙 Start surviving')) : saved ? t('menu.newGame') : t('menu.start');
      cont.textContent = t('menu.continue');
      lMode.textContent = L('Herní režim', 'Game mode');
      MODES.forEach((m, i) => {
        const b = modeBtns[i];
        b.classList.toggle('on', m.id === mode);
        b.innerHTML = '';
        h('span', 'mi', m.icon, b);
        h('b', '', L(m.cs, m.en), b);
        h('small', '', L(m.descCs, m.descEn), b);
      });
      controls.textContent = t('menu.controlsText');
      padc.textContent = t('menu.padText');
      tTxt.textContent =
        mode === 'arena'
          ? L('Verze pro testery – všichni mutanti odemčení', 'Tester version – all mutants unlocked')
          : mode === 'free'
            ? L('Verze pro testery – 20 000 Kč na začátek', 'Tester version – 20,000 CZK to start with')
            : mode === 'survival'
              ? L('Verze pro testery – krátké noci (45 s)', 'Tester version – short nights (45 s)')
          : L('Verze pro testery – jen jedno období krmení (rychlý průchod)', 'Tester version – only one feeding period (quick playthrough)');
      bCs.classList.toggle('on', getLang() === 'cs');
      bEn.classList.toggle('on', getLang() === 'en');
      if (err.textContent) err.textContent = t('menu.nameMissing');
    };
    const off = events.on('langChanged', render);
    bCs.onclick = () => setLang('cs');
    bEn.onclick = () => setLang('en');
    cont.onclick = () => {
      off();
      wrap.remove();
      localStorage.setItem(MODE_KEY, mode);
      resolve({ name: input.value.trim() || 'Pajonado', lang: getLang(), cont: true, tester: false, mode });
    };
    const go = () => {
      let name = input.value.trim();
      if (!name && navigator.getGamepads && [...navigator.getGamepads()].some((g) => g?.connected)) name = 'Pajonado';
      if (!name) {
        err.textContent = t('menu.nameMissing');
        input.focus();
        return;
      }
      localStorage.setItem('rh.name', name);
      localStorage.setItem('rh.tester', tBox.checked ? '1' : '0');
      localStorage.setItem(MODE_KEY, mode);
      off();
      wrap.remove();
      resolve({ name, lang: getLang(), cont: false, tester: tBox.checked, mode });
    };
    start.onclick = go;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    render();
    setTimeout(() => input.focus(), 50);
  });
}
