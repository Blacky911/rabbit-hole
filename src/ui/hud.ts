// In-game HUD: objective, minimap, interaction prompt, toasts, inventory window, full map, pause.
import { L } from '../core/L';
import { events } from '../core/events';
import { getLang, t } from '../core/i18n';
import type { Inventory } from '../core/state';
import { ITEMS } from '../data/items';
import type { MapFeature } from '../world/garden';
import { iconEl } from './icons';
import { h } from './dom';
import { audio } from '../core/audio';
import { drawMap, MARKER_KINDS, type MapMarker } from './map';

export type WindowKind = 'none' | 'inventory' | 'map' | 'pause' | 'custom' | 'phone';

/** An app on the in-game smartphone (map, cookbook, workshop manual, farm market…). */
export interface PhoneApp {
  id: string;
  icon: string;
  name: () => string;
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
    this.windowWrap = h('div', 'window-wrap', undefined, this.root);
    this.windowWrap.style.display = 'none';
    this.windowWrap.addEventListener('mousedown', (e) => {
      if (e.target === this.windowWrap && this.window !== 'pause' && ((this.window !== 'custom' && this.window !== 'phone') || this.customClosable)) this.closeWindow();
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
    this.closeWindow();
    this.window = kind;
    this.windowWrap.style.display = 'flex';
    this.winEl = h('div', `panel window ${kind === 'pause' ? 'pause' : ''}`, undefined, this.windowWrap);
    if (kind === 'inventory') this.renderInventory();
    else if (kind === 'pause') this.renderPause();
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
    this.keepLock = false;
    this.window = 'none';
    this.windowWrap.style.display = 'none';
    this.winEl?.remove();
    this.winEl = null;
    this.bigMap = null;
    this.phoneTemp = null;
    this.phoneBody = null;
  }

  // ----------------------------------------------------------- the smartphone
  /** apps on the phone (the map is built in; modules add the cookbook, workshop manual, market…) */
  phoneApps: PhoneApp[] = [];
  phoneApp = 'home';
  /** a one-off app shown on the phone (breed choice); `closable` false = must be finished */
  private phoneTemp: PhoneApp | null = null;
  private phoneBody: HTMLDivElement | null = null;
  private phoneTitle: HTMLSpanElement | null = null;
  private phoneDock: HTMLDivElement | null = null;

  private mapApp: PhoneApp = { id: 'map', icon: '🗺️', name: () => L('Mapa', 'Map'), render: (el) => this.renderMap(el) };

  private allApps(): PhoneApp[] {
    return [this.mapApp, ...this.phoneApps];
  }

  /** Open the phone on an app ('home' = the app grid). `temp` = a one-off app (e.g. the breed choice). */
  openPhone(app = 'home', temp?: PhoneApp, closable = true): void {
    this.closeWindow();
    this.window = 'phone';
    this.customClosable = closable;
    this.phoneTemp = temp ?? null;
    this.phoneApp = temp ? temp.id : app;
    this.windowWrap.style.display = 'flex';
    const w = h('div', 'panel window phone-win', undefined, this.windowWrap);
    this.winEl = w;
    h('div', 'ph-cam', undefined, w);
    const screen = h('div', 'ph-screen', undefined, w);
    const bar = h('div', 'ph-status', undefined, screen);
    this.phoneTitle = h('span', 'ph-title', '', bar);
    h('span', 'ph-icons', `▂▄▆█  📶  🔋 ${closable ? `· [Esc] ${L('zavřít', 'close')}` : ''}`, bar);
    const body = h('div', 'ph-main', undefined, screen);
    this.phoneDock = h('div', 'ph-dock', undefined, body);
    this.phoneBody = h('div', 'ph-app', undefined, body);
    this.renderPhoneApp(false);
    audio.play('ui_open');
  }

  /** switch the open phone to another app */
  phoneGo(app: string): void {
    if (this.window !== 'phone' || this.phoneTemp) return;
    this.phoneApp = app;
    this.renderPhoneApp(false);
    audio.play('ui_click');
  }

  private renderPhoneApp(keepScroll: boolean): void {
    const body = this.phoneBody;
    if (!body || !this.phoneDock || !this.phoneTitle) return;
    const apps = this.allApps().filter((a) => !a.visible || a.visible());
    // dock: home + every app (hidden while a one-off app must be finished)
    const dock = this.phoneDock;
    dock.innerHTML = '';
    dock.style.display = this.phoneTemp ? 'none' : '';
    if (!this.phoneTemp) {
      const hb = h('button', `ph-dapp ${this.phoneApp === 'home' ? 'on' : ''}`, undefined, dock);
      h('span', 'i', '⌂', hb);
      h('span', 'l', L('Plocha', 'Home'), hb);
      hb.onclick = () => this.phoneGo('home');
      for (const a of apps) {
        const b = h('button', `ph-dapp ${this.phoneApp === a.id ? 'on' : ''}`, undefined, dock);
        h('span', 'i', a.icon, b);
        h('span', 'l', a.name(), b);
        b.onclick = () => this.phoneGo(a.id);
      }
    }
    const top = keepScroll ? [body, ...body.querySelectorAll<HTMLElement>('*')].map((e) => e.scrollTop) : [];
    body.innerHTML = '';
    body.className = 'ph-app';
    this.bigMap = null;
    const app = this.phoneTemp ?? apps.find((a) => a.id === this.phoneApp);
    if (!app) {
      this.phoneApp = 'home';
      this.phoneTitle.textContent = L('Telefon', 'Phone');
      const grid = h('div', 'ph-home', undefined, body);
      for (const a of apps) {
        const b = h('button', 'ph-hicon', undefined, grid);
        h('span', 'i', a.icon, b);
        h('span', 'l', a.name(), b);
        b.onclick = () => this.phoneGo(a.id);
      }
      return;
    }
    this.phoneTitle.textContent = `${app.icon} ${app.name()}`;
    if (app.cls) body.classList.add(...app.cls.split(' '));
    app.render(body);
    if (keepScroll) {
      const after = [body, ...body.querySelectorAll<HTMLElement>('*')];
      top.forEach((t, i) => {
        if (t > 0 && after[i]) after[i].scrollTop = t;
      });
    }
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
    const side = h('div', 'ph-mapside', undefined, el);
    h('div', 'ph-maptip', L('[M] mapa · Esc zavřít', '[M] map · Esc close'), side);
    this.legendEl = h('div', 'legend', undefined, side);
    this.legendKey = '';
    // square canvas as tall as the screen allows (measured after layout)
    const fit = () => {
      const size = Math.max(200, Math.floor(Math.min(el.clientHeight - 24, el.clientWidth - 230)));
      cv.width = cv.height = size;
    };
    cv.width = cv.height = 420;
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
    const item = (c: string, shape: string, txt: string) => {
      const s = h('span', '', undefined, lg);
      const i = h('i', '', undefined, s);
      i.style.background = c;
      if (shape === 'square') i.style.borderRadius = '2px';
      if (shape === 'diamond') i.style.cssText += ';border-radius:1px;transform:rotate(45deg) scale(.85)';
      s.append(txt);
    };
    item('#ffffff', 'arrow', L('▲ Ty', '▲ You'));
    for (const k of kinds) {
      const d = MARKER_KINDS[k];
      item(d.color, d.shape, L(d.cs, d.en));
    }
  }

  private renderPause(): void {
    this.header(t('hud.paused'), '');
    const btns = h('div', 'btns', undefined, this.winEl!);
    const r = h('button', 'primary', t('hud.resume'), btns);
    r.onclick = () => {
      this.closeWindow();
      this.onResume?.();
    };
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
    if (this.onAchievements) h('button', '', L('🏆 Úspěchy', '🏆 Achievements'), btns).onclick = () => this.onAchievements?.();
    tog('music', L('🎵 Hudba: zapnutá', '🎵 Music: on'), L('🎵 Hudba: vypnutá', '🎵 Music: off'));
    tog('sfx', L('🔊 Zvuky: zapnuté', '🔊 Sounds: on'), L('🔇 Zvuky: vypnuté', '🔇 Sounds: off'));
    if (this.onMenu) h('button', '', L('🏠 Hlavní menu', '🏠 Main menu'), btns).onclick = () => this.onMenu?.();
    for (const k of ['menu.controlsText', 'menu.padText'] as const)
      h('div', 'controls', t(k), this.winEl!).style.cssText = 'margin-top:14px;font-size:12px;color:var(--ink-dim);max-width:340px;line-height:1.5';
    h('div', 'version', __APP_VERSION__, this.winEl!);
  }
}
