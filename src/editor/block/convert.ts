import { findFrontmatterEnd } from '../frontmatter';
import { alignRe, colorRe, fontRe, sizeRe } from './palette';
import { DB_LINE } from './database';
import { t } from '../../lib/i18n';

export const MAX_BLOCK_BYTES = 200_000;

export function detectEol(text: string): '\n' | '\r\n' {
  return text.includes('\r\n') && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n';
}

/** Everything the block editor must not touch: BOM, frontmatter + blank lines, EOL style, final newline. */
export interface Parts {
  bom: string;
  prefix: string; // LF-normalised frontmatter + following blank lines
  body: string; // LF-normalised Markdown handed to the parser
  eol: '\n' | '\r\n';
  finalNl: boolean;
}

export function splitDoc(text: string): Parts {
  const bom = text.startsWith('﻿') ? '﻿' : '';
  const rest = text.slice(bom.length);
  const eol = detectEol(rest);
  const lf = rest.replace(/\r\n/g, '\n');
  const fm = findFrontmatterEnd(lf);
  const head = fm === null ? 0 : fm;
  const blanks = (fm === null ? /^(?:[ \t]*\n)*/ : /^\n?(?:[ \t]*\n)*/).exec(lf.slice(head))![0];
  const prefix = lf.slice(0, head + blanks.length);
  const body = lf.slice(prefix.length);
  return { bom, prefix, body, eol, finalNl: body.endsWith('\n') };
}

export function joinDoc(p: Parts, md: string): string {
  const out = p.prefix + md + (p.finalNl && md ? '\n' : '');
  return p.bom + (p.eol === '\r\n' ? out.replace(/\n/g, '\r\n') : out);
}

// --- fallback detection -----------------------------------------------------------------------

const stripCode = (s: string) =>
  s.replace(/^( {0,3})(```|~~~)[^\n]*\n[^]*?(?:\n {0,3}\2[^\n]*|$)/gm, '').replace(/`[^`\n]*`/g, '');
// inline whitelist: palette/font/size span, mark, u (exactly what the editor writes)
const allowedTags = new RegExp(
  `<span(?= data-)(?: data-color="(?:${colorRe})")?(?: data-font="(?:${fontRe})")?(?: data-size="(?:${sizeRe})")?>|<mark data-color="(?:${colorRe})">|</(?:span|mark|u)>|<u>`,
  'g',
);
// summary text: plain, with only &lt; / &amp; escapes (what the editor writes)
const SUM = '(?:[^<&\\n]|&lt;|&amp;)*';
// block whitelist: only alone on a line (optionally inside a quote/callout or indented), as the editor writes them
const blockTags = new RegExp(
  `^[ \\t>]*(?:<details(?: open)?>(?:[ \\t]*<summary>${SUM}</summary>)?|<summary>${SUM}</summary>|</details>|<div data-align="(?:${alignRe})">|<div data-bg="(?:${colorRe})">|${DB_LINE}|</div>)[ \\t]*$`,
  'gm',
);
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

/** Reason the note must stay in source mode, or null when the block editor can round-trip it. */
export function sourceReason(text: string): string | null {
  if (text.length > MAX_BLOCK_BYTES) return t('Ghi chú quá lớn');
  text = splitDoc(text).body; // frontmatter is kept byte-for-byte, never parsed: `[[x]]`/HTML there are fine
  if (text.includes('[^')) return t('Chú thích (footnote)');
  if (text.includes('<!--')) return t('Chú thích HTML');
  if (text.includes('$$')) return t('Công thức toán');
  if (text.includes('[[')) return t('Liên kết wiki');
  const code = stripCode(text);
  const bare = code.replace(blockTags, '').replace(allowedTags, '');
  if (/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?>/.test(bare)) return t('HTML thô');
  if (count(code, /<details(?: open)?>/g) !== count(code, /<\/details>/g) || count(code, /<div data-(?:align|bg|db)=/g) !== count(code, /<\/div>/g)) return t('HTML thô');
  if (/&(?:[A-Za-z][A-Za-z0-9]*|#\d+|#[xX][0-9a-fA-F]+);/.test(bare)) return 'HTML entity';
  if (/^ {0,3}\[[^\]\n]+\]:\s/m.test(code)) return t('Định nghĩa liên kết tham chiếu');
  return null;
}

// --- runtime no-loss guard --------------------------------------------------------------------

const words = (s: string) =>
  s
    .replace(/^[ \t]*\d+[.)][ \t]/gm, '') // ordered-list numbers are markers, renumbering is allowed
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words of `src` that are absent (as a multiset) from `out`. */
export function lostWords(src: string, out: string): string[] {
  const bag = new Map<string, number>();
  for (const w of words(out)) bag.set(w, (bag.get(w) ?? 0) + 1);
  return words(src).filter((w) => {
    const n = bag.get(w) ?? 0;
    bag.set(w, n - 1);
    return n <= 0;
  });
}
