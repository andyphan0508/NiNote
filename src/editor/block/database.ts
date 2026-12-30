import { Node } from '@tiptap/core';
import { t } from '../../lib/i18n';

/**
 * Inline database: `<div data-db="folder" data-view="table"></div>` on its own line. Rows are the notes directly in
 * `folder` (relative to the note's own folder), columns their frontmatter properties. The editor only stores the
 * block; the host app renders it (`DatabaseEmbed`), so this package stays free of IPC / React.
 */
export const VIEWS = ['table', 'board', 'list'] as const;
export type DbView = (typeof VIEWS)[number];
export interface DbAttrs { folder: string; view: DbView }
export interface DbInstance { update(a: DbAttrs): void; destroy(): void }
/** Mount a live database view into `dom`; `set` changes the block's stored attributes (saved with the note). */
export type DatabaseEmbed = (dom: HTMLElement, attrs: DbAttrs, set: (a: Partial<DbAttrs>) => void) => DbInstance;

// attribute value: path text with only the characters HTML attributes / our whitelist cannot hold percent-encoded
export const encFolder = (f: string) => f.replace(/[%"<>&\n]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
export const decFolder = (f: string) => f.replace(/%(25|22|3C|3E|26|0A)/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const viewOf = (v: unknown): DbView => ((VIEWS as readonly unknown[]).includes(v) ? (v as DbView) : 'table');
/** Matches exactly what renderMarkdown writes. */
export const DB_LINE = `<div data-db="[^"<>&\\n]*" data-view="(?:${VIEWS.join('|')})"></div>`;

export const Database = Node.create<{ embed: DatabaseEmbed | null }>({
  name: 'database',
  group: 'block',
  atom: true,
  selectable: true,
  addOptions: () => ({ embed: null }),
  addAttributes: () => ({
    folder: { default: '', parseHTML: (el: HTMLElement) => decFolder(el.getAttribute('data-db') ?? '') },
    view: { default: 'table', parseHTML: (el: HTMLElement) => viewOf(el.getAttribute('data-view')) },
  }),
  parseHTML: () => [{ tag: 'div[data-db]' }],
  renderHTML: ({ node }) => ['div', { 'data-db': encFolder(node.attrs.folder), 'data-view': viewOf(node.attrs.view) }],
  addNodeView() {
    const embed = this.options.embed;
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('div');
      dom.className = 'np-db';
      dom.contentEditable = 'false';
      let cur = node;
      const attrs = () => ({ folder: String(cur.attrs.folder), view: viewOf(cur.attrs.view) });
      const set = (a: Partial<DbAttrs>) => {
        const pos = getPos();
        if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, ...a }));
      };
      const inst = embed?.(dom, attrs(), set);
      if (!inst) dom.textContent = `Database: ${cur.attrs.folder || t('(chưa chọn thư mục)')}`;
      return {
        dom,
        update: (n) => {
          if (n.type !== cur.type) return false;
          cur = n;
          inst?.update(attrs());
          return true;
        },
        destroy: () => inst?.destroy(),
        stopEvent: () => true, // inputs / clicks inside the view belong to it, not to ProseMirror
        ignoreMutation: () => true,
      };
    };
  },
  markdownTokenizer: {
    name: 'database',
    level: 'block',
    start: (src) => src.search(/^ {0,3}<div data-db="/m),
    tokenize(src) {
      const m = new RegExp(`^ {0,3}<div data-db="([^"<>&\\n]*)" data-view="(${VIEWS.join('|')})"></div>[ \\t]*(?:\\n|$)`).exec(src);
      return m ? { type: 'database', raw: m[0], folder: decFolder(m[1]), view: m[2] } : undefined;
    },
  },
  parseMarkdown: (token, h) => h.createNode('database', { folder: String(token.folder ?? ''), view: viewOf(token.view) }),
  renderMarkdown: (node) => `<div data-db="${encFolder(String(node.attrs?.folder ?? ''))}" data-view="${viewOf(node.attrs?.view)}"></div>`,
});
