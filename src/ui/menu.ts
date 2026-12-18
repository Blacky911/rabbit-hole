import { getLang, setLang, t, type Lang } from '../core/i18n';
import { events } from '../core/events';
import { h, TORNADO_SVG } from './dom';

/** Start screen: player name + language. Resolves when the player starts. */
export function showMainMenu(root: HTMLElement): Promise<{ name: string; lang: Lang }> {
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
    const start = h('button', 'primary start', '', card);
    const controls = h('div', 'controls', '', card);

    const render = () => {
      title.textContent = t('menu.title');
      sub.textContent = t('menu.subtitle');
      lName.textContent = t('menu.name');
      input.placeholder = t('menu.namePlaceholder');
      lLang.textContent = t('menu.lang');
      start.textContent = t('menu.start');
      controls.textContent = t('menu.controlsText');
      bCs.classList.toggle('on', getLang() === 'cs');
      bEn.classList.toggle('on', getLang() === 'en');
      if (err.textContent) err.textContent = t('menu.nameMissing');
    };
    const off = events.on('langChanged', render);
    bCs.onclick = () => setLang('cs');
    bEn.onclick = () => setLang('en');
    const go = () => {
      const name = input.value.trim();
      if (!name) {
        err.textContent = t('menu.nameMissing');
        input.focus();
        return;
      }
      localStorage.setItem('rh.name', name);
      off();
      wrap.remove();
      resolve({ name, lang: getLang() });
    };
    start.onclick = go;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    render();
    setTimeout(() => input.focus(), 50);
  });
}
