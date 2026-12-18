import { getLang } from './i18n';

/** Inline bilingual text: L('Ahoj', 'Hello'). Used for longer UI copy that lives next to its code. */
export function L(cs: string, en: string): string {
  return getLang() === 'en' ? en : cs;
}

/** Locale-formatted number. */
export function num(n: number, digits = 0): string {
  return n.toLocaleString(getLang() === 'en' ? 'en-GB' : 'cs-CZ', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
