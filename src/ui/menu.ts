import { getLang, setLang, t, type Lang } from '../core/i18n';
import { events } from '../core/events';
import { h, TORNADO_SVG } from './dom';

/** Start screen: player name + language. Resolves when the player starts. */
export function showMainMenu(root: HTMLElement, hasSave = false): Promise<{ name: string; lang: Lang; cont: boolean }> {
  return new Promise((resolve) => {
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
    const err = h('div', 'err', '', card);
    const cont = h('button', 'primary start', '', card);
    cont.style.display = hasSave ? 'block' : 'none';
    const start = h('button', `${hasSave ? '' : 'primary '}start`, '', card);
    if (hasSave) start.style.marginTop = '8px';
    const controls = h('div', 'controls', '', card);
    const padc = h('div', 'controls', '', card);
    h('div', 'menu-version', __APP_VERSION__, wrap);

    const render = () => {
      title.textContent = t('menu.title');
      sub.textContent = t('menu.subtitle');
      lName.textContent = t('menu.name');
      input.placeholder = t('menu.namePlaceholder');
      lLang.textContent = t('menu.lang');
      start.textContent = hasSave ? t('menu.newGame') : t('menu.start');
      cont.textContent = t('menu.continue');
      controls.textContent = t('menu.controlsText');
      padc.textContent = t('menu.padText');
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
      resolve({ name: input.value.trim() || 'Pajonado', lang: getLang(), cont: true });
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
      off();
      wrap.remove();
      resolve({ name, lang: getLang(), cont: false });
    };
    start.onclick = go;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    render();
    setTimeout(() => input.focus(), 50);
  });
}
