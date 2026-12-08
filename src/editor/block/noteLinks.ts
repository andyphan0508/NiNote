import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { fold } from './blocks';
import { listMenu } from './ui';
import { t } from '../../lib/i18n';

export interface NoteRef {
  title: string;
  /** workspace-relative, '/'-separated */
  path: string;
}

/** What the host app gives the editor so notes can link to each other. */
export interface NoteLinks {
  list(): Promise<NoteRef[]>;
  /** workspace-relative path of the note being edited */
  current(): string;
  /** open a linked note */
  open(path: string): void;
}

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const segs = (p: string) => p.split('/').filter(Boolean);

/** Relative, CommonMark-safe link target from note `from` to note `to` (spaces/brackets percent-encoded). */
export function relHref(from: string, to: string): string {
  const a = segs(dirOf(from)), b = segs(to);
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const rel = [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
  return rel.replace(/[ ()<>%]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}

/** Workspace path a link in note `from` points to, or null for external / non-note links (`mdOnly` false: any file). */
export function resolveHref(from: string, href: string, mdOnly = true): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#')) return null;
  let p = href.split(/[#?]/)[0];
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep raw */
  }
  if (mdOnly && !/\.md$/i.test(p)) return null;
  const out = p.startsWith('/') ? [] : segs(dirOf(from));
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.join('/');
}

export function matchNotes(notes: NoteRef[], query: string, current: string, limit = 8): NoteRef[] {
  const q = fold(query).trim();
  return notes
    .filter((n) => n.path !== current && (!q || fold(`${n.title} ${n.path}`).includes(q)))
    .sort((a, b) => Number(!fold(a.title).startsWith(q)) - Number(!fold(b.title).startsWith(q)))
    .slice(0, limit);
}

/** `[[` opens a note picker; choosing a note inserts `[Title](relative/path.md)`. */
export const NoteLink = Extension.create<{ links: NoteLinks | null }>({
  name: 'noteLink',
  addOptions: () => ({ links: null }),
  addProseMirrorPlugins() {
    const links = this.options.links;
    if (!links) return [];
    let cache: Promise<NoteRef[]> | null = null;
    return [
      Suggestion<NoteRef, NoteRef>({
        editor: this.editor,
        pluginKey: new PluginKey('noteLink'),
        char: '[[',
        allowSpaces: true,
        allowedPrefixes: null,
        items: async ({ query }) => matchNotes(await (cache ??= links.list().catch(() => [])), query, links.current()),
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: 'text', text: props.title, marks: [{ type: 'link', attrs: { href: relHref(links.current(), props.path) } }] },
              { type: 'text', text: ' ' },
            ])
            .run();
        },
        render: () => {
          const m = listMenu<NoteRef>((n) => [n.title, n.path, n.path], t('Không có ghi chú phù hợp'), 'np-notes')();
          return { ...m, onExit: () => { cache = null; m.onExit(); } };
        },
      }),
    ];
  },
});
