import { isCmdError } from './ipc';
import { getTheme, type Lang } from './theme';
import en from './i18n/en';

export { tk } from './tk';

/**
 * Vietnamese is the source language: the Vietnamese text itself is the key, so code stays readable and a missing
 * English entry falls back to Vietnamese instead of showing a key. Values may hold {name} slots; an English value with
 * "one|other" picks by `n` (`t('{n} việc', { n })` → "1 task" / "3 tasks").
 * Switching language re-mounts the app (App keys its tree on the language), so plain calls at render time are enough.
 */
const DICTS: Record<Lang, Record<string, string> | null> = { vi: null, en };

export function t(vi: string, vars?: Record<string, string | number>): string {
  let s = DICTS[getTheme().lang]?.[vi] ?? vi;
  if (s.includes('|') && vars && typeof vars.n === 'number') s = s.split('|')[vars.n === 1 ? 0 : 1];
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** BCP-47 locale for dates and numbers */
export const locale = () => (getTheme().lang === 'en' ? 'en-US' : 'vi-VN');

/** Message of a failed command (or any error), in the UI language. Core errors read "<kind>: <detail>". */
export function errText(e: unknown): string {
  const m = isCmdError(e) ? e.message : e instanceof Error ? e.message : String(e);
  const i = m.indexOf(': ');
  return i < 0 ? t(m) : `${t(m.slice(0, i))}: ${t(m.slice(i + 2))}`;
}
