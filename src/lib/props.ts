import { findFrontmatterEnd } from '../editor/frontmatter';

/**
 * Notion-style page icon + properties, stored as flat YAML frontmatter so the note stays plain Markdown:
 *
 *   ---
 *   icon: 🪆
 *   Trạng thái: Đang làm
 *   Hạn: 2026-12-31
 *   tags: [sna, agg]
 *   ---
 *
 * Only the lines of the property being edited are rewritten; anything else (comments, nested YAML) stays byte-for-byte.
 * ponytail: types are inferred from value/key, not stored; add a schema key if inference ever gets it wrong.
 */
export type PropType = 'text' | 'select' | 'date' | 'range' | 'status' | 'tags' | 'check';
export interface PropValue { type: PropType; value: string; items: string[] }
export interface Prop extends PropValue { key: string; readonly: boolean }

export const STATUSES = ['Chưa bắt đầu', 'Đang làm', 'Hoàn thành']; // i18n-ignore: note data
export const PILL_TONES = ['blue', 'purple', 'pink', 'rose', 'orange', 'amber', 'green', 'slate'] as const;
export type PillTone = (typeof PILL_TONES)[number];

/** Deterministic Notion-style pastel pill color for any option/tag label. */
export function pillTone(label: string): PillTone {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  return PILL_TONES[h % PILL_TONES.length];
}

const HIDDEN = new Set(['icon', 'title']);
const DATE_VAL = /^\d{4}-\d{2}-\d{2}$/;
const RANGE_VAL = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;
const DATE_KEY = /date|ngày|hạn|deadline|due/i; // i18n-ignore: note data
const RANGE_KEY = /range|khoảng|thời gian|lịch|timeline|schedule/i; // i18n-ignore: note data
const SELECT_KEY = /^(phân loại|loại|danh mục|nhóm|diễn giả|tác giả|category|type|select|speaker|author|owner|priority|ưu tiên)( \d+)?$/i; // i18n-ignore: note data
const STATUS_KEY = /^(status|trạng thái)( \d+)?$/i; // i18n-ignore: note data

/** Parse a `YYYY-MM-DD..YYYY-MM-DD` range string into `[start, end]`. */
export function parseRange(v: string): [string, string] {
  const m = RANGE_VAL.exec(v.trim());
  if (m) return m[1] <= m[2] ? [m[1], m[2]] : [m[2], m[1]];
  if (DATE_VAL.test(v.trim())) return [v.trim(), v.trim()];
  return ['', ''];
}

interface Entry { key: string; start: number; end: number; value: string; items: string[] | null; complex: boolean; quoted: boolean }

function split(content: string) {
  const bom = content.startsWith('﻿') ? '﻿' : '';
  const t = content.slice(bom.length);
  const eol = t.includes('\r\n') ? '\r\n' : '\n';
  const end = findFrontmatterEnd(t);
  if (end === null) return { bom, eol, lines: null, closer: '---', rest: t };
  const ls = t.slice(0, end).split(/\r?\n/);
  return { bom, eol, lines: ls.slice(1, -1), closer: ls[ls.length - 1], rest: t.slice(end) };
}

/** The leading frontmatter block of a note ('' when it has none): all readFront needs. */
export function headOf(content: string): string {
  const off = content.startsWith('﻿') ? 1 : 0;
  const end = findFrontmatterEnd(content.slice(off));
  return end === null ? '' : content.slice(0, off + end);
}

const unq = (v: string) => {
  if (/^".*"$/.test(v)) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  return v.replace(/\s+#.*$/, '');
};

const KEY = /^([^\s#-][^:]*?):(?:[ \t]+(.*?))?[ \t]*$/;
function entries(lines: string[]): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = KEY.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && /^([ \t]|-(\s|$)|$)/.test(lines[j])) j++;
    while (j > i + 1 && !lines[j - 1].trim()) j--;
    const cont = lines.slice(i + 1, j);
    const raw = m[2] ?? '';
    let items: string[] | null = null;
    let complex = false;
    if (cont.length && !raw && cont.every((l) => /^\s*-\s+\S/.test(l))) items = cont.map((l) => unq(l.replace(/^\s*-\s+/, '').trim()));
    else if (cont.length || /^[{|>&*!]/.test(raw)) complex = true;
    else if (/^\[.*\]$/.test(raw)) items = (raw.slice(1, -1).match(/\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+)/g) ?? []).map((x) => unq(x.trim())).filter(Boolean);
    out.push({ key: m[1].trim(), start: i, end: j, value: complex ? [raw, ...cont.map((l) => l.trim())].join(' ').trim() : items ? '' : unq(raw), items, complex, quoted: /^["']/.test(raw) });
    i = j - 1;
  }
  return out;
}

function typeOf(e: Entry): PropType {
  if (e.items) return 'tags';
  // a quoted value is a string the user typed as text ("true", "2026-01-01"): keep it text
  if (!e.quoted && /^(true|false)$/i.test(e.value)) return 'check';
  if ((!e.quoted && RANGE_VAL.test(e.value)) || (!e.value && RANGE_KEY.test(e.key))) return 'range';
  if ((!e.quoted && DATE_VAL.test(e.value)) || (!e.value && DATE_KEY.test(e.key))) return 'date';
  if (STATUS_KEY.test(e.key) || STATUSES.includes(e.value)) return 'status';
  if (SELECT_KEY.test(e.key)) return 'select';
  return 'text';
}

export function readFront(content: string): { icon: string | null; props: Prop[] } {
  const { lines } = split(content);
  const es = lines ? entries(lines) : [];
  const icon = es.find((e) => e.key === 'icon')?.value || null;
  const props = es
    .filter((e) => !HIDDEN.has(e.key))
    .map((e) => ({ key: e.key, type: typeOf(e), value: e.value, items: e.items ?? [], readonly: e.complex }));
  return { icon, props };
}

const PLAIN = /^[\p{L}\p{N}\p{Extended_Pictographic}][\p{L}\p{N}\p{Extended_Pictographic}‍️ _./()-]*$/u;
const q = (s: string) =>
  PLAIN.test(s) && !/\s$/.test(s) && !/^(true|false|null|yes|no|on|off|~)$/i.test(s) && !/^[\d.+-]+$/.test(s) ? s : JSON.stringify(s);

function ser(p: PropValue): string {
  switch (p.type) {
    case 'tags': return `[${p.items.map(q).join(', ')}]`;
    case 'check': return p.value === 'true' ? 'true' : 'false';
    case 'date': return DATE_VAL.test(p.value) ? p.value : '';
    case 'range': return RANGE_VAL.test(p.value) ? p.value : '';
    default: return p.value ? q(p.value) : '';
  }
}

/**
 * Set, rename (`rename`) or remove (`p` null) one frontmatter key; new keys go last. Creates the frontmatter
 * when the note has none and drops it when its last key goes.
 */
export function setProp(content: string, key: string, p: PropValue | null, rename = key): string {
  const f = split(content);
  const lines = [...(f.lines ?? [])];
  const e = entries(lines).find((x) => x.key === key);
  const line = p && `${rename}:${ser(p) ? ' ' + ser(p) : ''}`;
  if (e) lines.splice(e.start, e.end - e.start, ...(line ? [line] : []));
  else if (line) lines.push(line);
  else return content;
  if (!lines.some((l) => l.trim())) return f.bom + (f.lines ? f.rest.replace(/^\r?\n/, '') : f.rest);
  const head = ['---', ...lines, f.closer].join(f.eol);
  return f.bom + head + (f.lines ? f.rest : f.eol + f.rest);
}

/** `base`, or `base 2`, `base 3`… so a new property never overwrites one that exists. */
export function freeKey(content: string, base: string): string {
  const taken = new Set([...readFront(content).props.map((p) => p.key.toLowerCase()), ...HIDDEN]);
  for (let i = 1; ; i++) {
    const k = i === 1 ? base : `${base} ${i}`;
    if (!taken.has(k.toLowerCase())) return k;
  }
}
