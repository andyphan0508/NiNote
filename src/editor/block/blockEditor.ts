import { Editor } from '@tiptap/core';
import { joinDoc, lostWords, splitDoc } from './convert';
import { blockExtensions } from './extensions';
import { NoteLink, resolveHref, type NoteLinks } from './noteLinks';
import type { DatabaseEmbed } from './database';
import type { NoteImages } from './images';
import { createBlockHandle, createBubble, createToolbar, SlashMenu } from './ui';

export interface Inner {
  editor?: Editor;
  getContent(): string;
  /** swap frontmatter/BOM/EOL when the body is unchanged (no remount: undo + selection survive); false otherwise */
  replaceHead?(text: string): boolean;
  destroy(): void;
}

/**
 * TipTap block editor over one Markdown note. Returns null when the parse would lose words
 * (caller then falls back to source mode), so the block editor can never silently drop content.
 *
 * Byte hygiene: `original` is returned verbatim until the serialised Markdown differs from the
 * serialisation made right after load; onChange fires only on such a real difference, so load-time
 * normalisation (trailing nodes, table fixes, ...) never triggers autosave.
 */
export function createBlockEditor(
  host: HTMLElement, original: string, onChange: (c: string) => void, links: NoteLinks | null = null, embed: DatabaseEmbed | null = null,
  images: NoteImages | null = null,
): Inner | null {
  let parts = splitDoc(original);
  let editor: Editor | undefined;
  const get = () => editor!;
  const bubble = createBubble(get);
  const handle = createBlockHandle(get, host);
  const toolbar = createToolbar(get, !!links, !!images);

  editor = new Editor({
    element: host,
    extensions: [...blockExtensions(undefined, embed, images), SlashMenu, NoteLink.configure({ links }), bubble.extension(), handle.extension()],
    content: parts.body,
    contentType: 'markdown',
    editorProps: { attributes: { class: 'np-prose', spellcheck: 'true' } },
  });
  host.prepend(toolbar.element);
  const baseline = editor.getMarkdown().replace(/\n+$/, "");
  if (lostWords(parts.body, baseline).length) {
    toolbar.element.remove();
    editor.destroy();
    return null;
  }
  let last = baseline;
  const out = (md: string) => (md === baseline ? original : joinDoc(parts, md));
  editor.on('transaction', () => {
    bubble.refresh();
    toolbar.refresh();
  });
  toolbar.refresh();
  editor.on('selectionUpdate', () => bubble.reset());
  editor.on('update', ({ transaction }) => {
    if (!transaction.docChanged) return;
    const md = get().getMarkdown().replace(/\n+$/, "");
    if (md === last) return;
    last = md;
    onChange(out(md));
  });
  // click in the empty area under the last block focuses the end of the document
  const scroller = host.closest('.np-scroller');
  const focusEnd = (e: Event) => {
    if (e.target === scroller) get().commands.focus('end');
  };
  scroller?.addEventListener('click', focusEnd);
  // a link to another note opens it (plain click, like Notion page links); external links stay inert
  const openNote = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a[href]');
    const path = a && links ? resolveHref(links.current(), a.getAttribute('href') ?? '') : null;
    if (!path || !get().state.selection.empty) return;
    e.preventDefault();
    links!.open(path);
  };
  host.addEventListener('click', openNote);

  const getContent = () => out(get().getMarkdown().replace(/\n+$/, ""));

  return {
    editor,
    getContent,
    replaceHead: (text) => {
      const p = splitDoc(text);
      if (p.body !== splitDoc(getContent()).body) return false;
      const raw = p.prefix + parts.body; // `original` keeps its exact body bytes
      original = p.bom + (p.eol === '\r\n' ? raw.replace(/\n/g, '\r\n') : raw);
      parts = { ...p, body: parts.body, finalNl: parts.finalNl };
      return true;
    },
    destroy: () => {
      scroller?.removeEventListener('click', focusEnd);
      host.removeEventListener('click', openNote);
      handle.close();
      toolbar.destroy();
      toolbar.element.remove();
      get().destroy();
    },
  };
}
