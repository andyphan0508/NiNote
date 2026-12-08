import type { EditorView } from '@codemirror/view';
import type { Editor } from '@tiptap/core';
import { createBlockEditor, type Inner } from './block/blockEditor';
import type { NoteLinks } from './block/noteLinks';
import { sourceReason } from './block/convert';
import { createSourceEditor } from './source';
import './editor.css';

export { detectEol } from './source';
export { sourceReason } from './block/convert';
export { relHref, resolveHref, type NoteLinks, type NoteRef } from './block/noteLinks';
export type { DatabaseEmbed, DbAttrs, DbView } from './block/database';
import type { DatabaseEmbed } from './block/database';
import type { NoteImages } from './block/images';
import { t, tk } from '../lib/i18n';
export type { NoteImages } from './block/images';

export type EditorMode = 'block' | 'source';

export interface EditorHandle {
  getContent(): string;
  setContent(content: string): void; // does NOT call onChange
  destroy(): void;
  /** current mode: block editor (default) or CodeMirror Markdown source */
  readonly mode: EditorMode;
  /** why the note is stuck in source mode (null when block mode is possible) */
  readonly sourceReason: string | null;
  /** switch mode without firing onChange; false when the note cannot be shown as blocks */
  setMode(mode: EditorMode): boolean;
  /** CodeMirror view, only in source mode */
  readonly view?: EditorView;
  /** TipTap editor, only in block mode */
  readonly editor?: Editor;
}

export interface EditorOptions {
  /** 'block' (default, auto-falls back to source when unsupported content is found) or force 'source' */
  mode?: EditorMode;
  /** note-to-note links: `[[` picker + click to open (block mode) */
  links?: NoteLinks;
  /** renders inline database blocks (block mode) */
  database?: DatabaseEmbed;
  /** images: display URL + paste / drop / pick to add (block mode) */
  images?: NoteImages;
}

const LABEL: Record<EditorMode, string> = { block: 'Markdown', source: tk('Soạn thảo khối') };

export function createEditor(
  parent: HTMLElement,
  content: string,
  onChange: (content: string) => void,
  options: EditorOptions = {},
): EditorHandle {
  const root = document.createElement('div');
  root.className = 'np-root';
  const scroller = document.createElement('div');
  scroller.className = 'np-scroller';
  const host = document.createElement('div');
  host.className = 'np-host';
  scroller.append(host);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'np-mode-toggle';
  root.append(scroller, toggle);
  parent.append(root);

  let inner: Inner & { view?: EditorView; setContent?(t: string): void };
  let mode: EditorMode = 'source';
  let reason: string | null = null;
  // ponytail: read-only escape hatch (tests / power users): localStorage['ninote.editor.mode']='source' makes source the default
  const pref = options.mode ?? (globalThis.localStorage?.getItem('ninote.editor.mode') === 'source' ? 'source' : 'block');
  let userSource = pref === 'source';

  const mount = (text: string, want: EditorMode) => {
    reason = sourceReason(text);
    inner?.destroy();
    host.replaceChildren();
    const b = want === 'block' && !reason ? createBlockEditor(host, text, onChange, options.links ?? null, options.database ?? null, options.images ?? null) : null;
    if (want === 'block' && !reason && !b) reason = t('Không thể chuyển đổi an toàn sang khối');
    mode = b ? 'block' : 'source';
    inner = b ?? createSourceEditor(host, text, onChange);
    root.dataset.mode = mode;
    toggle.textContent = t(LABEL[mode]);
    toggle.title = mode === 'block' ? t('Chuyển sang soạn Markdown thô') : reason ? t('Không hỗ trợ khối: {reason}', { reason }) : t('Chuyển sang soạn thảo khối');
    toggle.classList.toggle('is-disabled', mode === 'source' && !!reason);
    const tbWrap = host.querySelector('.np-toolbar-wrap');
    if (tbWrap) tbWrap.append(toggle);
    else root.append(toggle);
  };
  mount(content, userSource ? 'source' : 'block');

  const setMode = (m: EditorMode) => {
    if (m === mode) return true;
    const text = inner.getContent();
    if (m === 'block' && sourceReason(text)) {
      reason = sourceReason(text);
      mount(text, 'source');
      return false;
    }
    userSource = m === 'source';
    mount(text, m);
    return mode === m;
  };
  toggle.addEventListener('click', () => setMode(mode === 'block' ? 'source' : 'block'));

  return {
    getContent: () => inner.getContent(),
    setContent: (text) => {
      const r = sourceReason(text);
      if (mode === 'block' && !r && inner.replaceHead?.(text)) return;
      if (mode === 'source' && (userSource || r) && inner.setContent) {
        reason = r; // keep the same CodeMirror view (identical semantics to the old editor)
        inner.setContent(text);
        return;
      }
      mount(text, userSource ? 'source' : 'block');
    },
    destroy: () => {
      inner.destroy();
      root.remove();
    },
    get mode() {
      return mode;
    },
    get sourceReason() {
      return reason;
    },
    setMode,
    get view() {
      return inner.view;
    },
    get editor() {
      return inner.editor;
    },
  };
}
