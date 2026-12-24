import { fullscreenSupported, isFullscreen, toggleFullscreen } from '../core/fullscreen';
// In-game HUD: objective, minimap, interaction prompt, toasts, inventory window, full map, pause.
import { L } from '../core/L';
import { events } from '../core/events';
import { getLang, t } from '../core/i18n';
import type { Inventory } from '../core/state';
import { ITEMS } from '../data/items';
import type { MapFeature } from '../world/garden';
import { iconEl } from './icons';
import { h } from './dom';
import { qtyCancel } from './qtyDialog';
import { audio } from '../core/audio';
import { drawMap, drawPlayerArrow, MARKER_KINDS, type MapMarker } from './map';

export type WindowKind = 'none' | 'inventory' | 'map' | 'pause' | 'custom' | 'phone';

/** An app on the in-game smartphone (map, cookbook, workshop manual, farm market…). */
export interface PhoneApp {
  id: string;
  icon: string;
  name: () => string;
  /** icon / app bar colour */
  color?: string;
  /** extra class for the app's content area (reuse of a window's CSS, e.g. 'farm') */
  cls?: string;
  /** hidden on the home screen when false */
  visible?: () => boolean;
  render: (el: HTMLDivElement) => void;
}

export class Hud {
  readonly root: HTMLElement;
  private objective: HTMLDivElement;
  private objK: HTMLDivElement;
  private objV: HTMLDivElement;
  private objList: HTMLUListElement;
  private dayEl: HTMLDivElement;
  private mini: HTMLCanvasElement;
  private miniHint: HTMLDivElement;
  private prompt: HTMLDivElement;
  private toasts: HTMLDivElement;
  private hintbar: HTMLDivElement;
  private windowWrap: HTMLDivElement;
  private winEl: HTMLDivElement | null = null;
  private bigMap: HTMLCanvasElement | null = null;
  window: WindowKind = 'none';
  /** label shown on the interact prompt ('E' or 'A') */
  keyLabel = 'E';
  private time = 0;
  onResume: (() => void) | null = null;
  onAchievements: (() => void) | null = null;
  onQuitToMenu: (() => void) | null = null;

  constructor(parent: HTMLElement, private inv: () => Inventory, private features: MapFeature[]) {
    this.root = h('div', '', undefined, parent);
    this.root.style.cssText = 'position:absolute;inset:0;';
    this.objective = h('div', 'panel objective', undefined, this.root);
    this.objK = h('div', 'k', '', this.objective);
    this.objV = h('div', 'v', '', this.objective);
    this.objList = h('ul', '', undefined, this.objective);
    this.dayEl = h('div', 'panel daylabel', '', this.root);
    this.dayEl.style.display = 'none';
    const mm = h('div', 'panel minimap', undefined, this.root);
    this.mini = h('canvas', '', undefined, mm);
    this.mini.width = this.mini.height = 190;
    this.miniHint = h('div', 'hint', '', mm);
    this.prompt = h('div', 'panel prompt', '', this.root);
    this.prompt.style.display = 'none';
    this.toasts = h('div', 'toasts', undefined, this.root);
    this.hintbar = h('div', 'panel hintbar', '', this.root);
    this.hintbar.style.display = 'none';
    document.addEventListener('fullscreenchange', () => {
      if (this.window === 'phone' || this.window === 'pause') this.refresh();
    });
    this.windowWrap = h('div', 'window-wrap', undefined, this.root);
    this.windowWrap.style.display = 'none';
    this.windowWrap.addEventListener('mousedown', (e) => {
      if (e.target === this.windowWrap && this.window !== 'pause' && !this.phonePause && ((this.window !== 'custom' && this.window !== 'phone') || this.customClosable)) this.closeWindow();
    });

    events.on('toast', (p) => this.toast(p.text, p.kind));
    events.on('inventoryChanged', () => {
      if (this.window === 'inventory') this.renderInventory();
    });
  }

  private objKey = '';
  setObjective(title: string, text: string, list?: { text: string; done: boolean }[]): void {
    const key = JSON.stringify([title, text, list]);
    if (key === this.objKey) return; // refreshed periodically – touch the DOM only on change
    this.objKey = key;
    this.objK.textContent = title;
    this.objV.textContent = text;
    this.objText = text;
    this.objList.innerHTML = '';
    for (const it of list ?? []) h('li', it.done ? 'done' : '', (it.done ? '✔ ' : '• ') + it.text, this.objList);
  }

  setDay(text: string | null): void {
    this.dayEl.style.display = text ? 'block' : 'none';
    if (text) this.dayEl.textContent = text;
  }

  private cross: HTMLDivElement | null = null;
  private lockHint: HTMLDivElement | null = null;
  /** crosshair in the screen centre + "click to control camera" hint */
  setCrosshair(show: boolean, hint: boolean): void {
    if (!this.cross) {
      this.cross = h('div', 'crosshair', undefined, this.root);
      this.lockHint = h('div', 'panel lockhint', '', this.root);
    }
    this.cross.style.display = show ? 'block' : 'none';
    this.lockHint!.style.display = show && hint ? 'block' : 'none';
    if (show && hint) this.lockHint!.textContent = getLang() === 'en' ? '🖱 Click to control the camera with the mouse' : '🖱 Klikni pro ovládání kamery myší';
  }

  setPrompt(text: string | null): void {
    if (!text) {
      this.prompt.style.display = 'none';
      return;
    }
    this.prompt.style.display = 'block';
    this.prompt.innerHTML = '';
    h('span', 'key', this.keyLabel, this.prompt);
    this.prompt.append(text);
  }

  setHint(text: string | null): void {
    this.hintbar.style.display = text ? 'flex' : 'none';
    if (!text) return;
    this.hintbar.innerHTML = '';
    h('div', 'ph', '☎', this.hintbar);
    h('div', '', text, this.hintbar);
  }

  toast(text: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
    const el = h('div', `panel toast ${kind}`, text, this.toasts);
    setTimeout(() => el.classList.add('out'), 2200);
    setTimeout(() => el.remove(), 2700);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove();
  }

  update(dt: number, player: { x: number; z: number; yaw: number }, markers: MapMarker[]): void {
    this.time += dt;
    const ctx = this.mini.getContext('2d')!;
    drawMap(ctx, this.mini.width, { cx: player.x, cz: player.z, radius: 28, labels: false, markerScale: 1 }, this.features, markers, player, this.time);
    this.miniHint.textContent = `[M] ${t('hud.map')}`;
    if (this.window === 'phone' && this.phoneApp === 'map' && this.bigMap) {
      drawMap(this.bigMap.getContext('2d')!, this.bigMap.width, { cx: 0, cz: 0, radius: 50, labels: true, markerScale: 1.5 }, this.features, markers, player, this.time);
      this.updateLegend(markers);
    }
  }

  // ----------------------------------------------------------- windows
  toggleWindow(kind: WindowKind): void {
    if (kind === 'map') {
      if (this.window === 'phone' && this.phoneApp === 'map') this.closeWindow();
      else this.openPhone('map');
      return;
    }
    if (this.window === kind) this.closeWindow();
    else this.openWindow(kind);
  }

  openWindow(kind: WindowKind): void {
    if (kind === 'map' || kind === 'phone') {
      this.openPhone(kind === 'map' ? 'map' : 'home');
      return;
    }
    if (kind === 'pause') {
      // the pause menu lives in the phone (Settings); the game stays paused until the phone closes
      this.openPhone('system');
      this.phonePause = true;
      this.renderPhoneApp(false);
      return;
    }
    this.closeWindow();
    this.window = kind;
    this.windowWrap.style.display = 'flex';
    this.winEl = h('div', 'panel window', undefined, this.windowWrap);
    if (kind === 'inventory') this.renderInventory();
  }

  private customRender: ((el: HTMLDivElement) => void) | null = null;
  /** Open a modal window rendered by `render`; call refresh() to re-render. */
  openCustom(cls: string, render: (el: HTMLDivElement) => void, closable = true): void {
    this.closeWindow();
    this.window = 'custom';
    this.customClosable = closable;
    this.windowWrap.style.display = 'flex';
    this.winEl = h('div', `panel window ${cls}`, undefined, this.windowWrap);
    this.customRender = render;
    render(this.winEl);
  }
  customClosable = true;
  /** the open custom window stops game time (storage / loot windows – round 18); reset when it closes */
  stopsTime = false;
  /** manual save from the pause menu; returns false when saving is not possible now */
  onSave: (() => boolean) | null = null;
  /** back to the start screen (pause menu) */
  onMenu: (() => void) | null = null;
  /** the open window is keyboard-driven: keep the mouse captured (no click needed afterwards) */
  keepLock = false;
  refresh(): void {
    if (this.window === 'custom' && this.winEl && this.customRender) {
      // keep every scrolled list where it was (e.g. the crafting list after clicking "Craft")
      const scrolled = (root: HTMLElement) => [root, ...root.querySelectorAll<HTMLElement>('*')];
      const before = scrolled(this.winEl).map((e, i) => [i, e.scrollTop, e.className] as const).filter(([, t]) => t > 0);
      this.winEl.innerHTML = '';
      this.customRender(this.winEl);
      const after = scrolled(this.winEl);
      for (const [i, top, cls] of before) if (after[i] && after[i].className === cls) after[i].scrollTop = top;
    } else if (this.window === 'inventory') this.renderInventory();
    else if (this.window === 'phone') this.renderPhoneApp(true);
  }

  closeWindow(): void {
    this.customRender = null;
    this.stopsTime = false;
    qtyCancel();
    this.keepLock = false;
    this.window = 'none';
    this.windowWrap.style.display = 'none';
    this.winEl?.remove();
    this.winEl = null;
    this.bigMap = null;
    this.phoneTemp = null;
    this.phoneBody = null;
    this.phoneBar = null;
    if (this.phonePause) {
      this.phonePause = false;
      this.onResume?.();
    }
  }

  // ----------------------------------------------------------- the smartphone
  // A portrait Android-style phone: status bar, home screen with app icons, an app bar with ← back,
  // and the navigation bar (◁ back · ○ home · ▢ recent apps). Everything goes through it: map, recipes,
  // workshop manuals, breed choice, logbook, messages, help and the pause menu (Settings).
  /** apps on the phone (built in: map, messages, help, badges, settings; modules add the rest) */
  phoneApps: PhoneApp[] = [];
  phoneApp = 'home';
  /** a one-off app shown on the phone (breed choice); `closable` false = must be finished */
  private phoneTemp: PhoneApp | null = null;
  private phoneBody: HTMLDivElement | null = null;
  private phoneBar: HTMLDivElement | null = null;
  private phoneRecent: string[] = [];
  /** Android back stack: the screens we came from (empty = back closes the phone, i.e. returns to the game) */
  private phoneStack: string[] = [];
  /** the phone was opened as the pause menu: closing it resumes the game */
  phonePause = false;
  /** messages from calls (the Messages app) */
  messages: { who: string; name: string; text: string }[] = [];
  /** current objective text for the home-screen widget */
  private objText = '';

  private mapApp: PhoneApp = { id: 'map', icon: '🗺️', color: '#2f8f5b', name: () => L('Mapa', 'Map'), render: (el) => this.renderMap(el) };
  private msgApp: PhoneApp = { id: 'msgs', icon: '💬', color: '#2f6fd0', name: () => L('Zprávy', 'Messages'), render: (el) => this.renderMessages(el) };
  private helpApp: PhoneApp = { id: 'help', icon: '❓', color: '#7a5bd0', name: () => L('Nápověda', 'Help'), render: (el) => this.renderHelp(el) };
  private achApp: PhoneApp = {
    id: 'ach',
    icon: '🏆',
    color: '#c99a1c',
    name: () => L('Odznaky', 'Badges'),
    visible: () => !!this.achRender,
    render: (el) => this.achRender?.(el),
  };
  private sysApp: PhoneApp = { id: 'system', icon: '⚙️', color: '#59616e', name: () => L('Nastavení', 'Settings'), render: (el) => this.renderPause(el) };
  /** renders the badge list (set by the achievements module) */
  achRender: ((el: HTMLDivElement) => void) | null = null;

  private allApps(): PhoneApp[] {
    return [this.mapApp, this.msgApp, ...this.phoneApps, this.achApp, this.helpApp, this.sysApp];
  }

  /** Open the phone on an app ('home' = the home screen). `temp` = a one-off app (e.g. the breed choice). */
  openPhone(app = 'home', temp?: PhoneApp, closable = true): void {
    this.closeWindow();
    this.window = 'phone';
    this.customClosable = closable;
    this.phoneTemp = temp ?? null;
    this.phoneApp = temp ? temp.id : app;
    this.phoneStack = [];
    this.windowWrap.style.display = 'flex';
    const w = h('div', 'panel window phone-win', undefined, this.windowWrap);
    this.winEl = w;
    const screen = h('div', 'ph-screen', undefined, w);
    h('div', 'ph-cam', undefined, screen);
    const bar = h('div', 'ph-status', undefined, screen);
    h('span', 'ph-carrier', 'RH mobil', bar);
    h('span', 'ph-icons', '📶 ▂▄▆█  🔋 87 %', bar);
    this.phoneBar = h('div', 'ph-appbar', undefined, screen);
    this.phoneBody = h('div', 'ph-app', undefined, screen);
    const nav = h('div', 'ph-nav', undefined, screen);
    const nb = (txt: string, title: string, fn: () => void) => {
      const b = h('button', 'ph-navb', txt, nav);
      b.title = title;
      b.onclick = fn;
    };
    nb('◁', L('Zpět (Esc / B)', 'Back (Esc / B)'), () => this.phoneBack());
    nb('○', L('Plocha', 'Home'), () => this.phoneGo('home'));
    nb('▢', L('Nedávné aplikace', 'Recent apps'), () => this.phoneGo('recent'));
    this.renderPhoneApp(false);
    audio.play('ui_open');
  }

  /** switch the open phone to another app ('home', 'recent' or an app id) */
  phoneGo(app: string, back = false): void {
    if (this.window !== 'phone' || this.phoneTemp || app === this.phoneApp) return;
    if (!back) {
      // ○ home clears the history, like on Android
      if (app === 'home') this.phoneStack = [];
      else this.phoneStack.push(this.phoneApp);
    }
    this.phoneApp = app;
    this.renderPhoneApp(false);
    audio.play('ui_click');
  }

  /** Android back: to the screen we came from; with nothing behind, the phone goes away (back to the game).
   *  Returns false when it closed. */
  phoneBack(): boolean {
    if (this.window !== 'phone') return false;
    if (this.phoneTemp) {
      if (this.customClosable) this.closeWindow();
      return false;
    }
    const prev = this.phoneStack.pop();
    if (prev !== undefined) {
      this.phoneGo(prev, true);
      return true;
    }
    this.closeWindow();
    return false;
  }

  private renderPhoneApp(keepScroll: boolean): void {
    const body = this.phoneBody;
    const bar = this.phoneBar;
    if (!body || !bar || !this.winEl) return;
    const apps = this.allApps().filter((a) => !a.visible || a.visible());
    const top = keepScroll ? [body, ...body.querySelectorAll<HTMLElement>('*')].map((e) => e.scrollTop) : [];
    body.innerHTML = '';
    body.className = 'ph-app';
    bar.innerHTML = '';
    this.bigMap = null;
    const app = this.phoneTemp ?? apps.find((a) => a.id === this.phoneApp);
    this.winEl.classList.toggle('pause', app?.id === 'system');
    if (!app) {
      bar.style.display = 'none';
      if (this.phoneApp === 'recent') this.renderRecent(body, apps);
      else this.renderHome(body, apps);
      return;
    }
    bar.style.display = '';
    bar.style.background = app.color ?? '#2a3346';
    if (!this.phoneTemp || this.customClosable) {
      const back = h('button', 'ph-back', '←', bar);
      back.title = L('Zpět', 'Back');
      back.onclick = () => this.phoneBack();
    }
    h('span', 'ph-atitle', `${app.icon} ${app.name()}`, bar);
    this.phoneRecent = [app.id, ...this.phoneRecent.filter((x) => x !== app.id)].slice(0, 6);
    if (app.cls) body.classList.add(...app.cls.split(' '));
    app.render(body);
    if (keepScroll) {
      const after = [body, ...body.querySelectorAll<HTMLElement>('*')];
      top.forEach((t, i) => {
        if (t > 0 && after[i]) after[i].scrollTop = t;
      });
    }
  }

  private appIcon(a: PhoneApp, parent: HTMLElement): void {
    const b = h('button', 'ph-hicon', undefined, parent);
    const i = h('span', 'i', a.icon, b);
    i.style.background = a.color ?? '#3a4458';
    h('span', 'l', a.name(), b);
    b.onclick = () => this.phoneGo(a.id);
  }

  private renderHome(body: HTMLDivElement, apps: PhoneApp[]): void {
    body.classList.add('ph-homescr');
    // widget: the current task (what the professor wants now)
    const wg = h('div', 'ph-widget', undefined, body);
    h('div', 'k', L('📌 Úkol', '📌 Task'), wg);
    h('div', 'v', this.objText || L('Žádný úkol', 'No task'), wg);
    const dockIds = ['map', 'msgs', 'log', 'system'];
    const grid = h('div', 'ph-home', undefined, body);
    for (const a of apps) if (!dockIds.includes(a.id)) this.appIcon(a, grid);
    const dock = h('div', 'ph-dock', undefined, body);
    for (const id of dockIds) {
      const a = apps.find((x) => x.id === id);
      if (a) this.appIcon(a, dock);
    }
  }

  private renderRecent(body: HTMLDivElement, apps: PhoneApp[]): void {
    body.classList.add('ph-recent');
    h('div', 'ph-rtitle', L('Nedávné aplikace', 'Recent apps'), body);
    const list = this.phoneRecent.map((id) => apps.find((a) => a.id === id)).filter((a): a is PhoneApp => !!a);
    if (!list.length) h('div', 'small', L('Zatím nic.', 'Nothing yet.'), body);
    for (const a of list) {
      const c = h('button', 'ph-rcard', undefined, body);
      const hd = h('span', 'hd', `${a.icon} ${a.name()}`, c);
      hd.style.background = a.color ?? '#3a4458';
      c.onclick = () => this.phoneGo(a.id);
    }
  }

  private renderMessages(el: HTMLDivElement): void {
    el.classList.add('ph-msgs');
    if (this.objText) {
      const pin = h('div', 'ph-pin', undefined, el);
      h('b', '', L('📌 Aktuální úkol: ', '📌 Current task: '), pin);
      pin.append(this.objText);
    }
    if (!this.messages.length) h('div', 'small', L('Žádné zprávy.', 'No messages.'), el);
    let last = '';
    for (const m of this.messages) {
      if (m.name !== last && m.who !== 'player') h('div', 'ph-from', m.name, el);
      last = m.name;
      h('div', `ph-bub ${m.who === 'player' ? 'me' : ''}`, m.text, el);
    }
    requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
  }

  private renderHelp(el: HTMLDivElement): void {
    el.classList.add('ph-help');
    h('h3', '', L('Ovládání – klávesnice a myš', 'Controls – keyboard & mouse'), el);
    h('div', 'controls', t('menu.controlsText'), el);
    h('h3', '', L('Ovládání – gamepad', 'Controls – gamepad'), el);
    h('div', 'controls', t('menu.padText'), el);
    h('h3', '', L('Telefon', 'Phone'), el);
    h(
      'div',
      'controls',
      L(
        'P otevře plochu telefonu, M rovnou mapu (na gamepadu tlačítko View), J deník. Esc / B = zpět tam, odkud jsi přišla (nakonec zpět do hry), ○ = plocha, ▢ = nedávné aplikace. Esc ve hře otevře Nastavení (pauza).',
        'P opens the phone home screen, M the map (gamepad: View), J the logbook. Esc / B = back to where you came from (in the end back to the game), ○ = home, ▢ = recent apps. Esc in the game opens Settings (pause).',
      ),
      el,
    );
  }


  private header(title: string, keyHint: string): void {
    const h2 = h('h2', '', undefined, this.winEl!);
    h('span', '', title, h2);
    h('small', '', keyHint, h2);
  }

  /** optional custom inventory renderer (equipment, actions) */
  inventoryRenderer: ((el: HTMLDivElement) => void) | null = null;

  private renderInventory(): void {
    if (!this.winEl) return;
    if (this.inventoryRenderer) {
      this.inventoryRenderer(this.winEl);
      return;
    }
    this.winEl.innerHTML = '';
    const inv = this.inv();
    this.header(t('hud.inventory'), `[I] ${t('hud.close')}`);
    const grid = h('div', 'inv-grid', undefined, this.winEl);
    const desc = h('div', 'inv-desc', '', this.winEl);
    inv.slots.forEach((s) => {
      const slot = h('div', 'slot interactive', undefined, grid);
      if (!s) return;
      const d = ITEMS[s.id];
      iconEl(s.id, slot);
      if (s.count > 1) h('div', 'n', String(s.count), slot);
      slot.addEventListener('mouseenter', () => {
        grid.querySelectorAll('.sel').forEach((e) => e.classList.remove('sel'));
        slot.classList.add('sel');
        desc.innerHTML = '';
        h('b', '', t(d.name), desc);
        desc.append(' — ' + t(d.desc));
      });
    });
  }

  private renderMap(el: HTMLDivElement): void {
    el.classList.add('ph-map');
    const cv = h('canvas', '', undefined, el);
    this.bigMap = cv;
    h('div', 'ph-maptip', L('[M] mapa · Esc zpět', '[M] map · Esc back'), el);
    this.legendEl = h('div', 'legend', undefined, el);
    this.legendKey = '';
    // square canvas as wide as the phone screen (measured after layout)
    const fit = () => {
      cv.width = cv.height = Math.max(200, Math.floor(el.clientWidth - 20));
    };
    cv.width = cv.height = 360;
    requestAnimationFrame(fit);
  }

  private legendEl: HTMLDivElement | null = null;
  private legendKey = '';
  /** legend = exactly the kinds of markers on the map right now (+ you) */
  private updateLegend(markers: MapMarker[]): void {
    const kinds = [...new Set(markers.map((m) => m.k))].sort((a, b) => Object.keys(MARKER_KINDS).indexOf(a) - Object.keys(MARKER_KINDS).indexOf(b));
    const key = kinds.join(',') + getLang();
    if (!this.legendEl || key === this.legendKey) return;
    this.legendKey = key;
    const lg = this.legendEl;
    lg.innerHTML = '';
    // the player: the very same arrow the map draws
    const me = h('span', '', undefined, lg);
    const ac = h('canvas', 'me', undefined, me);
    ac.width = ac.height = 18;
    drawPlayerArrow(ac.getContext('2d')!, 9, 9.5, 0, 0.85);
    me.append(L('Ty (špička = kam se díváš)', 'You (tip = where you look)'));
    for (const k of kinds) {
      const d = MARKER_KINDS[k];
      const s = h('span', '', undefined, lg);
      const i = h('i', '', undefined, s);
      i.style.background = d.color;
      if (d.shape === 'square') i.style.borderRadius = '2px';
      if (d.shape === 'diamond') i.style.cssText += ';border-radius:1px;transform:rotate(45deg) scale(.85)';
      s.append(L(d.cs, d.en));
    }
  }

  private renderPause(el: HTMLDivElement): void {
    el.classList.add('ph-sys');
    if (this.phonePause) h('div', 'ph-paused', `⏸ ${t('hud.paused')}`, el);
    const btns = h('div', 'btns', undefined, el);
    const r = h('button', 'primary', t('hud.resume'), btns);
    r.onclick = () => this.closeWindow();
    if (this.onSave) {
      const sv = h('button', '', L('💾 Uložit hru', '💾 Save game'), btns);
      sv.onclick = () => {
        const ok = this.onSave?.() ?? false;
        this.toast(ok ? L('Hra uložena.', 'Game saved.') : L('Teď uložit nejde (stavba, výběr plemene nebo souboj). Hra se uloží sama hned potom.', 'Cannot save right now (building, breed choice or fight). It autosaves right after.'), ok ? 'good' : 'bad');
      };
    }
    // music / sound effects on-off (remembers the previous level)
    const tog = (kind: 'music' | 'sfx', on: string, off: string) => {
      const b = h('button', '', '', btns);
      const draw = () => (b.textContent = audio.volumes[kind] > 0 ? on : off);
      b.onclick = () => {
        const cur = audio.volumes[kind];
        const key = `rh.vol.prev.${kind}`;
        if (cur > 0) {
          localStorage.setItem(key, String(cur));
          audio.setVolumes({ [kind]: 0 });
        } else audio.setVolumes({ [kind]: Number(localStorage.getItem(key)) || (kind === 'music' ? 0.6 : 0.9) });
        draw();
      };
      draw();
    };
    if (this.achRender) h('button', '', L('🏆 Úspěchy', '🏆 Achievements'), btns).onclick = () => this.phoneGo('ach');
    tog('music', L('🎵 Hudba: zapnutá', '🎵 Music: on'), L('🎵 Hudba: vypnutá', '🎵 Music: off'));
    tog('sfx', L('🔊 Zvuky: zapnuté', '🔊 Sounds: on'), L('🔇 Zvuky: vypnuté', '🔇 Sounds: off'));
    // fullscreen (round 19 #8): in Chrome / Edge Esc stays the game's (hold Esc = leave full screen), F toggles
    if (fullscreenSupported()) {
      const fs = h('button', '', isFullscreen() ? L('⛶ Celá obrazovka: zapnutá', '⛶ Full screen: on') : L('⛶ Celá obrazovka: vypnutá', '⛶ Full screen: off'), btns);
      fs.title = L('Klávesa F kdykoli. Ven: F, nebo podrž Esc.', 'Key F any time. To leave: F, or hold Esc.');
      fs.onclick = () => void toggleFullscreen();
    }
    h('button', '', L('❓ Ovládání', '❓ Controls'), btns).onclick = () => this.phoneGo('help');
    if (this.onMenu) h('button', '', L('🏠 Hlavní menu', '🏠 Main menu'), btns).onclick = () => this.onMenu?.();
    h('div', 'version', __APP_VERSION__, el);
  }
}

