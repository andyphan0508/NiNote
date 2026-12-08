import { afterEach, describe, expect, it } from 'vitest';
import { errText, t } from './i18n';
import en from './i18n/en';
import { setTheme } from './theme';

/** Vietnamese letters (precomposed): a string holding one is UI text that needs translating */
const VI = /[ăâđêôơưĂÂĐÊÔƠƯÀ-ÖØ-öø-ÿẠ-ỹ]/;
const CALL = /\btk?\((['"`])((?:\\.|(?!\1).)*)\1/g;

const sources = Object.entries(import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../test/**', '!./i18n/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>);

/** the line with comments, t('…') arguments and quoted keys of the dictionary removed */
const residue = (line: string) =>
  line.replace(/\/\/.*$/, '').replace(CALL, 't()').replace(/\/\*.*?\*\//g, '');

describe('i18n', () => {
  afterEach(() => setTheme({ lang: 'vi' }));

  it('translates, fills slots and picks English plurals', () => {
    expect(t('{n} việc', { n: 2 })).toBe('2 việc');
    setTheme({ lang: 'en' });
    expect(t('Không có bản dịch')).toBe('Không có bản dịch'); // falls back to the source
    expect(t('{n} việc', { n: 1 })).toBe('1 task');
    expect(t('{n} việc', { n: 3 })).toBe('3 tasks');
    expect(errText({ code: 'not_found', message: 'không tìm thấy: a.md', diskHash: null })).toBe('not found: a.md');
  });

  it('every Vietnamese text in the UI goes through t() and has an English entry', () => {
    const untranslated: string[] = [];
    const missing = new Set<string>();
    for (const [file, src] of sources) {
      src.split('\n').forEach((line, i) => {
        const s = line.trim();
        if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*') || line.includes('i18n-ignore')) return;
        if (VI.test(residue(line))) untranslated.push(`${file}:${i + 1}  ${s.slice(0, 90)}`);
        for (const [, , key] of line.matchAll(CALL)) if (VI.test(key) && !key.includes('${') && !(key.replace(/\\'/g, "'").replace(/\\n/g, '\n') in en)) missing.add(`${file}:${i + 1}  ${key}`);
      });
    }
    expect(untranslated, 'Vietnamese text outside t() — wrap it, or mark the line // i18n-ignore if it is data').toEqual([]);
    expect([...missing], 'no English entry in src/lib/i18n/en/*').toEqual([]);
  });
});
