import { Extension, mergeAttributes, type ChainedCommands, Mark, Node, type AnyExtension, type Editor } from '@tiptap/core';
import type { Mark as PMMark } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { ViewMutationRecord } from '@tiptap/pm/view';
import Heading from '@tiptap/extension-heading';
import Paragraph from '@tiptap/extension-paragraph';
import { Markdown } from '@tiptap/markdown';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import { NoteImage, type NoteImages } from './images';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { ALIGNS, colorRe, FONTS, isColor, isIn, SIZES, alignRe } from './palette';
import { Database, type DatabaseEmbed } from './database';
import { t } from '../../lib/i18n';

const colorAttr = {
  color: {
    default: null,
    parseHTML: (el: HTMLElement) => {
      const c = el.getAttribute('data-color');
      return isColor(c) ? c : null;
    },
    renderHTML: (a: Record<string, unknown>) => (isColor(a.color) ? { 'data-color': a.color } : {}),
  },
};

const styleAttr = (name: 'font' | 'size', ok: (v: unknown) => boolean) => ({
  default: null,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return ok(v) ? v : null;
  },
  renderHTML: (a: Record<string, unknown>) => (ok(a[name]) ? { [`data-${name}`]: a[name] as string } : {}),
});
const okFont = (v: unknown) => isIn(FONTS, v);
const okSize = (v: unknown) => isIn(SIZES, v);
const STYLE_KEYS: [keyof TextStyle, (v: unknown) => boolean][] = [['color', isColor], ['font', okFont], ['size', okSize]];
export interface TextStyle {
  color: string | null;
  font: string | null;
  size: string | null;
}
const spanAttrs = (a?: Record<string, unknown>) => STYLE_KEYS.filter(([k, ok]) => ok(a?.[k])).map(([k]) => ` data-${k}="${a![k]}"`).join('');

/** `<span data-color="blue" data-font="serif" data-size="lg">text</span>` — attribute-only, whitelist-only, any subset. */
export const TextColor = Mark.create({
  name: 'textColor',
  addAttributes: () => ({ ...colorAttr, font: styleAttr('font', okFont), size: styleAttr('size', okSize) }),
  // no valid whitelisted attribute => rule rejected => plain text
  parseHTML: () => [
    {
      tag: 'span[data-color],span[data-font],span[data-size]',
      getAttrs: (el) => (STYLE_KEYS.some(([k, ok]) => ok((el as HTMLElement).getAttribute(`data-${k}`))) ? null : false),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), 0],
  markdownTokenizer: {
    name: 'textColor',
    level: 'inline',
    start: (src) => src.indexOf('<span data-'),
    tokenize(src, _t, lexer) {
      const m = /^<span((?: data-(?:color|font|size)="[^"<>]*")+)>([^]*?)<\/span>/.exec(src);
      if (!m) return;
      const tok: Record<string, unknown> = { type: 'textColor', raw: m[0], color: null, font: null, size: null, tokens: lexer.inlineTokens(m[2]) };
      for (const [, k, v] of m[1].matchAll(/ data-(color|font|size)="([^"]*)"/g)) {
        const ok = STYLE_KEYS.find(([n]) => n === k)![1];
        if (tok[k] === null && ok(v)) tok[k] = v; // unknown values are dropped
      }
      return tok as never;
    },
  },
  parseMarkdown: (token, h) => {
    const attrs = { color: token.color ?? null, font: token.font ?? null, size: token.size ?? null };
    const kids = h.parseInline(token.tokens ?? []);
    return attrs.color || attrs.font || attrs.size ? h.applyMark('textColor', kids, attrs) : kids;
  },
  renderMarkdown: (node, h) => {
    const at = spanAttrs(node.attrs);
    const inner = h.renderChildren(node);
    return at ? `<span${at}>${inner}</span>` : inner;
  },
});

/** Merge `patch` into the textColor mark over the selection (cursor: stored mark). Empty result removes the mark. */
export function setTextStyle(editor: Editor, patch: Partial<TextStyle>, range?: { from: number; to: number }) {
  return editor
    .chain()
    .command(({ tr, state }) => {
      const type = state.schema.marks.textColor;
      const merge = (m?: PMMark | null): Record<string, unknown> => ({ color: null, font: null, size: null, ...(m?.attrs ?? {}), ...patch });
      const has = (a: Record<string, unknown>) => !!(a.color || a.font || a.size);
      const { from, to, empty, $from } = range ? { ...range, empty: false, $from: tr.selection.$from } : tr.selection;
      if (empty) {
        const a = merge(type.isInSet(tr.storedMarks ?? $from.marks()));
        tr.removeStoredMark(type);
        if (has(a)) tr.addStoredMark(type.create(a));
        return true;
      }
      tr.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isInline) return;
        const s = Math.max(pos, from), e = Math.min(pos + node.nodeSize, to);
        const a = merge(type.isInSet(node.marks));
        tr.removeMark(s, e, type);
        if (has(a)) tr.addMark(s, e, type.create(a));
      });
      return true;
    })
    .focus()
    .run();
}

/** `<u>text</u>` */
export const Underline = Mark.create({
  name: 'underline',
  parseHTML: () => [{ tag: 'u' }],
  renderHTML: ({ HTMLAttributes }) => ['u', mergeAttributes(HTMLAttributes), 0],
  addKeyboardShortcuts() {
    return { 'Mod-u': () => this.editor.commands.toggleMark(this.name) };
  },
  markdownTokenizer: {
    name: 'underline',
    level: 'inline',
    start: (src) => src.indexOf('<u>'),
    tokenize(src, _t, lexer) {
      const m = /^<u>([^]*?)<\/u>/.exec(src);
      if (m) return { type: 'underline', raw: m[0], tokens: lexer.inlineTokens(m[1]) };
    },
  },
  parseMarkdown: (token, h) => h.applyMark('underline', h.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, h) => `<u>${h.renderChildren(node)}</u>`,
});

/** `==text==` (no colour) or `<mark data-color="yellow">text</mark>`. */
export const Highlight = Mark.create({
  name: 'highlight',
  addAttributes: () => colorAttr,
  parseHTML: () => [{ tag: 'mark', getAttrs: (el) => ((el as HTMLElement).hasAttribute('data-color') && !isColor((el as HTMLElement).getAttribute('data-color')) ? false : null) }],
  renderHTML: ({ HTMLAttributes }) => ['mark', mergeAttributes(HTMLAttributes), 0],
  markdownTokenizer: {
    name: 'highlight',
    level: 'inline',
    start: (src) => {
      const a = src.indexOf('=='), b = src.indexOf('<mark data-color=');
      return a < 0 ? b : b < 0 ? a : Math.min(a, b);
    },
    tokenize(src, _t, lexer) {
      let m = new RegExp(`^<mark data-color="(${colorRe})">([^]*?)</mark>`).exec(src);
      if (m) return { type: 'highlight', raw: m[0], color: m[1], tokens: lexer.inlineTokens(m[2]) };
      m = /^==(?!\s)([^=]*[^=\s])==/.exec(src);
      if (m) return { type: 'highlight', raw: m[0], color: null, tokens: lexer.inlineTokens(m[1]) };
    },
  },
  parseMarkdown: (token, h) => h.applyMark('highlight', h.parseInline(token.tokens ?? []), { color: token.color ?? null }),
  renderMarkdown: (node, h) =>
    isColor(node.attrs?.color) ? `<mark data-color="${node.attrs?.color}">${h.renderChildren(node)}</mark>` : `==${h.renderChildren(node)}==`,
});

export const CALLOUT_KINDS = ['note', 'info', 'tip', 'warning', 'danger'] as const;

/** Obsidian callout: `> [!note] Title` + `> body`. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      kind: { default: 'note', parseHTML: (el: HTMLElement) => el.getAttribute('data-callout') ?? 'note', renderHTML: (a: Record<string, unknown>) => ({ 'data-callout': a.kind as string }) },
      title: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '', renderHTML: (a: Record<string, unknown>) => (a.title ? { 'data-title': a.title as string } : {}) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: 'np-callout' }), 0],
  markdownTokenizer: {
    name: 'callout',
    level: 'block',
    start: (src) => src.search(/^> ?\[![A-Za-z0-9-]+\]/m),
    tokenize(src, _t, lexer) {
      const m = /^> ?\[!([A-Za-z0-9-]+)\][+-]?[ \t]*([^\n]*)(?:\n|$)((?:>.*(?:\n|$))*)/.exec(src);
      if (!m) return;
      const body = m[3].replace(/^> ?/gm, '').replace(/\n$/, '');
      return { type: 'callout', raw: m[0], kind: m[1].toLowerCase(), title: m[2].trim(), tokens: body ? lexer.blockTokens(body) : [] };
    },
  },
  parseMarkdown: (token, h) => {
    const content = h.parseChildren(token.tokens ?? []);
    return h.createNode('callout', { kind: token.kind, title: token.title }, content.length ? content : [h.createNode('paragraph')]);
  },
  renderMarkdown: (node, h) => {
    const head = `> [!${node.attrs?.kind ?? 'note'}]${node.attrs?.title ? ' ' + node.attrs.title : ''}`;
    const body = (node.content ?? [])
      .map((c, i) => (h.renderChild?.(c, i) ?? h.renderChildren([c])).split('\n').map((l) => (l.trim() === '' ? '>' : `> ${l}`)).join('\n'))
      .join('\n>\n');
    return body.trim() === '>' || !body ? head : `${head}\n${body}`;
  },
});

const ALIGN_PARENTS = new Set(['doc', 'callout', 'toggle', 'colorBlock']);
/** wrap an aligned paragraph/heading in the CommonMark-safe `<div data-align>` block (top level / callout / toggle only) */
const withAlign = (md: string, node: { attrs?: Record<string, unknown> }, ctx?: { parentType?: string | null }) => {
  const a = node.attrs?.align;
  if (!isIn(ALIGNS, a) || !md.trim() || md.trim() === '&nbsp;' || (ctx?.parentType && !ALIGN_PARENTS.has(ctx.parentType))) return md;
  return `<div data-align="${a}">\n\n${md}\n\n</div>`;
};
const AlignedParagraph = Paragraph.extend({
  renderMarkdown(node, h, ctx) {
    const md: string = (this as unknown as { parent?: (...a: unknown[]) => string }).parent?.(node, h, ctx) ?? h.renderChildren(node.content ?? []);
    return withAlign(md, node, ctx);
  },
});
const AlignedHeading = Heading.extend({
  renderMarkdown(node, h, ctx) {
    const md: string = (this as unknown as { parent?: (...a: unknown[]) => string }).parent?.(node, h, ctx) ?? '';
    return withAlign(md, node, ctx);
  },
});

/** `align` attribute for paragraph/heading + the `<div data-align="center">` wrapper tokenizer. */
export const TextAlign = Extension.create({
  name: 'alignBlock',
  addGlobalAttributes: () => [
    {
      types: ['paragraph', 'heading'],
      attributes: {
        align: {
          default: null,
          parseHTML: (el: HTMLElement) => {
            const v = el.getAttribute('data-align');
            return isIn(ALIGNS, v) ? v : null;
          },
          renderHTML: (a: Record<string, unknown>) => (isIn(ALIGNS, a.align) ? { 'data-align': a.align as string } : {}),
        },
      },
    },
  ],
  markdownTokenizer: {
    name: 'alignBlock',
    level: 'block',
    start: (src) => src.search(new RegExp(`^ {0,3}<div data-align="(?:${alignRe})">`, 'm')),
    tokenize(src, _t, lexer) {
      const open = new RegExp(`^ {0,3}<div data-align="(${alignRe})">[ \\t]*\\n?`).exec(src);
      if (!open) return;
      const end = src.indexOf('</div>', open[0].length);
      if (end < 0) return;
      const tail = /^[ \t]*(?:\n|$)/.exec(src.slice(end + 6))?.[0] ?? '';
      const body = src.slice(open[0].length, end).trim();
      return { type: 'alignBlock', raw: src.slice(0, end + 6 + tail.length), align: open[1], tokens: body ? lexer.blockTokens(body) : [] };
    },
  },
  parseMarkdown: (token, h) => {
    const kids = h.parseChildren(token.tokens ?? []);
    for (const k of kids) if (k.type === 'paragraph' || k.type === 'heading') k.attrs = { ...k.attrs, align: token.align };
    return kids.length ? kids : h.createNode('paragraph');
  },
});

/** `<summary>` line of a toggle: plain text only. */
export const ToggleSummary = Node.create({
  name: 'toggleSummary',
  content: 'text*',
  marks: '',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'summary' }],
  renderHTML: ({ HTMLAttributes }) => ['summary', mergeAttributes(HTMLAttributes, { class: 'np-toggle-summary' }), 0],
});

/** `<details><summary>T</summary>` blank line, child blocks, blank line, `</details>`. Open/closed is view state only. */
export const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'toggleSummary block+',
  defining: true,
  parseHTML: () => [{ tag: 'details' }],
  renderHTML: ({ HTMLAttributes }) => ['details', mergeAttributes(HTMLAttributes, { open: 'open' }), 0],
  addNodeView: () => () => {
    const dom = document.createElement('div');
    dom.className = 'np-toggle';
    dom.dataset.open = 'true';
    const caret = document.createElement('button');
    caret.type = 'button';
    caret.className = 'np-toggle-caret';
    caret.contentEditable = 'false';
    caret.title = t('Thu gọn / mở rộng');
    caret.setAttribute('aria-label', t('Thu gọn / mở rộng'));
    caret.setAttribute('aria-expanded', 'true');
    caret.addEventListener('mousedown', (e) => e.preventDefault());
    caret.addEventListener('click', () => {
      const open = dom.dataset.open !== 'true';
      dom.dataset.open = String(open);
      caret.setAttribute('aria-expanded', String(open));
    });
    const body = document.createElement('div');
    body.className = 'np-toggle-body';
    dom.append(caret, body);
    // open/closed is view state: keep ProseMirror from re-reading (and redrawing) our own attribute changes
    const ignoreMutation = (m: ViewMutationRecord) => m.type === 'attributes' && (m.target === dom || m.target === caret);
    return { dom, contentDOM: body, ignoreMutation };
  },
  addKeyboardShortcuts() {
    // Enter in the summary jumps into the body (and opens a collapsed toggle)
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.type.name !== 'toggleSummary') return false;
        const togglePos = $from.before(-1);
        const dom = editor.view.nodeDOM(togglePos) as HTMLElement | null;
        if (dom?.dataset) dom.dataset.open = 'true';
        const target = $from.after() + 1; // inside the first body block
        return editor.commands.command(({ tr }) => (tr.setSelection(TextSelection.near(tr.doc.resolve(target))), true));
      },
    };
  },
  markdownTokenizer: {
    name: 'toggle',
    level: 'block',
    start: (src) => src.search(/^ {0,3}<details(?: open)?>/m),
    tokenize(src, _t, lexer) {
      const open = /^ {0,3}<details(?: open)?>[ \t]*\n?/.exec(src);
      if (!open) return;
      const re = /<details(?: open)?>|<\/details>/g;
      re.lastIndex = open[0].length;
      let depth = 1, end = -1, endLen = 0;
      for (let m = re.exec(src); m; m = re.exec(src)) {
        if (m[0][1] === '/') {
          if (--depth === 0) { end = m.index; endLen = m[0].length; break; }
        } else depth++;
      }
      if (end < 0) return;
      const inner = src.slice(open[0].length, end);
      const sm = /^\s*<summary>([^<\n]*)<\/summary>[ \t]*\n?/.exec(inner);
      const body = (sm ? inner.slice(sm[0].length) : inner).trim();
      const tail = /^[ \t]*(?:\n|$)/.exec(src.slice(end + endLen))?.[0] ?? '';
      return { type: 'toggle', raw: src.slice(0, end + endLen + tail.length), title: (sm?.[1] ?? '').trim(), tokens: body ? lexer.blockTokens(body) : [] };
    },
  },
  parseMarkdown: (token, h) => {
    const kids = h.parseChildren(token.tokens ?? []);
    const text = String(token.title ?? '').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
    const title = text ? [h.createTextNode(text)] : [];
    return h.createNode('toggle', undefined, [h.createNode('toggleSummary', undefined, title), ...(kids.length ? kids : [h.createNode('paragraph')])]);
  },
  renderMarkdown: (node, h) => {
    const [head, ...rest] = node.content ?? [];
    const title = (head?.content ?? []).map((t) => t.text ?? '').join('').replace(/[\r\n]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const body = rest.map((c, i) => h.renderChild?.(c, i + 1) ?? h.renderChildren([c])).join('\n\n');
    return `<details>\n<summary>${title}</summary>\n\n${body.trim() ? body + '\n\n' : ''}</details>`;
  },
});

const bgOf = (v: unknown) => (isColor(v) ? v : 'gray');
/** Notion-style block background: `<div data-bg="blue">` blank line, child blocks, blank line, `</div>`. */
export const ColorBlock = Node.create({
  name: 'colorBlock',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({
    color: { default: 'gray', parseHTML: (el: HTMLElement) => bgOf(el.getAttribute('data-bg')), renderHTML: (a: Record<string, unknown>) => ({ 'data-bg': bgOf(a.color) }) },
  }),
  parseHTML: () => [{ tag: 'div[data-bg]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: 'np-bgblock' }), 0],
  markdownTokenizer: {
    name: 'colorBlock',
    level: 'block',
    start: (src) => src.search(new RegExp(`^ {0,3}<div data-bg="(?:${colorRe})">`, 'm')),
    tokenize(src, _t, lexer) {
      const open = new RegExp(`^ {0,3}<div data-bg="(${colorRe})">[ \\t]*\\n?`).exec(src);
      if (!open) return;
      const re = /<div data-(?:align|bg)="[a-z]+">|<div data-db="[^"]*"[^>]*>|<\/div>/g; // nested coloured / aligned blocks, databases
      re.lastIndex = open[0].length;
      let depth = 1, end = -1;
      for (let m = re.exec(src); m; m = re.exec(src)) {
        if (m[0][1] === '/') {
          if (--depth === 0) { end = m.index; break; }
        } else depth++;
      }
      if (end < 0) return;
      const body = src.slice(open[0].length, end).trim();
      const tail = /^[ \t]*(?:\n|$)/.exec(src.slice(end + 6))?.[0] ?? '';
      return { type: 'colorBlock', raw: src.slice(0, end + 6 + tail.length), color: open[1], tokens: body ? lexer.blockTokens(body) : [] };
    },
  },
  parseMarkdown: (token, h) => {
    const kids = h.parseChildren(token.tokens ?? []);
    return h.createNode('colorBlock', { color: bgOf(token.color) }, kids.length ? kids : [h.createNode('paragraph')]);
  },
  renderMarkdown: (node, h) => {
    const body = (node.content ?? []).map((c, i) => h.renderChild?.(c, i) ?? h.renderChildren([c])).join('\n\n');
    return `<div data-bg="${bgOf(node.attrs?.color)}">\n\n${body.trim() ? body + '\n\n' : ''}</div>`;
  },
});

/** Turn the current text block into a toggle (its text becomes the summary). */
export const setToggle: Parameters<ChainedCommands['command']>[0] = ({ tr, dispatch }) => {
  const { $from } = tr.selection;
  const s = tr.doc.type.schema.nodes;
  if (!$from.parent.isTextblock || $from.depth < 1) return false;
  const host = $from.node(-1);
  if (!host.canReplaceWith($from.index(-1), $from.indexAfter(-1), s.toggle)) return false;
  if (dispatch) {
    const title = $from.parent.textContent;
    const summary = s.toggleSummary.create(null, title ? tr.doc.type.schema.text(title) : null);
    const from = $from.before();
    tr.replaceWith(from, $from.after(), s.toggle.create(null, [summary, s.paragraph.create()]));
    tr.setSelection(TextSelection.near(tr.doc.resolve(title ? from + 2 + summary.nodeSize : from + 2)));
  }
  return true;
};

export function blockExtensions(placeholder = t("Gõ '/' để chọn khối…"), embed: DatabaseEmbed | null = null, images: NoteImages | null = null): AnyExtension[] {
  return [
    StarterKit.configure({ underline: false, paragraph: false, heading: false, trailingNode: false, link: { openOnClick: false, autolink: false } }),
    AlignedParagraph,
    AlignedHeading,
    TextAlign,
    Toggle,
    ToggleSummary,
    ColorBlock,
    Database.configure({ embed }),
    Underline,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    NoteImage.configure({ images }),
    TextColor,
    Highlight,
    Callout,
    Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'toggleSummary' ? t('Tiêu đề toggle…') : placeholder) }),
    Markdown,
  ];
}
