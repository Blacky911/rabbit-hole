import { STRINGS, type StringKey } from '../data/strings';
import { events } from './events';

export type Lang = 'cs' | 'en';

let current: Lang = (localStorage.getItem('rh.lang') as Lang) || 'cs';

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  current = l;
  localStorage.setItem('rh.lang', l);
  document.documentElement.lang = l;
  events.emit('langChanged');
}

/** Translate a key, replacing {name} placeholders. Missing keys fall back to Czech, then to the key. */
export function t(key: StringKey, params?: Record<string, string | number>): string {
  let s: string = STRINGS[current][key] ?? STRINGS.cs[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
