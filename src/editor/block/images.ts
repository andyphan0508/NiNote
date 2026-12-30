import type { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import { errText, t } from '../../lib/i18n';

/**
 * What the host app gives the editor for images. The note keeps a plain relative link (`![alt](assets/x.png)`);
 * `url` only changes what is displayed, never what is saved.
 */
export interface NoteImages {
  /** display URL for an image `src` as written in the note */
  url(src: string): string | null;
  /** store an image file for this note; resolves to the `src` to write (relative to the note) */
  save(file: File): Promise<string>;
  error?(message: string): void;
}

const imageFiles = (dt: DataTransfer | null) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith('image/'));
const altOf = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[[\]\\]/g, ' ').trim();
const optionsOf = (editor: Editor) => editor.extensionManager.extensions.find((e) => e.name === 'image')?.options.images as NoteImages | null | undefined;

function remoteUrl(src: string): URL | null {
  // Match the browser's treatment of ASCII whitespace and slashes in HTTP URLs.
  const value = src.trim().replace(/[\t\n\r]/g, '');
  const relative = /^[\\/]{2}/.test(value);
  if (!relative && !/^https?:/i.test(value)) return null;
  try {
    return new URL(relative ? `https:${value}` : value);
  } catch {
    return null;
  }
}

function deferPastedImages(html: string): string {
  if (!/<(?:img|picture)\b/i.test(html)) return html;
  // Template content is inert while removing the sources, before ProseMirror parses the clipboard.
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const img of template.content.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (src && remoteUrl(src)) {
      if (!img.hasAttribute('data-src')) img.setAttribute('data-src', src);
      img.removeAttribute('src');
    }
    img.removeAttribute('srcset');
  }
  for (const source of template.content.querySelectorAll('picture source')) source.removeAttribute('srcset');
  return template.innerHTML;
}

function remoteImage(img: HTMLImageElement, url: URL) {
  const dom = document.createElement('span');
  dom.className = 'np-remote-image';
  dom.contentEditable = 'false';
  img.hidden = true;
  img.referrerPolicy = 'no-referrer';
  const controls = document.createElement('span');
  controls.className = 'np-remote-image-controls';
  const label = document.createElement('span');
  label.textContent = img.alt ? `${img.alt} · ${url.host}` : url.host;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = t('Tải ảnh này');
  button.setAttribute('aria-label', t('Tải ảnh này từ {host}', { host: url.host }));
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  controls.append(label, button, status);
  dom.append(img, controls);

  let stalled: ReturnType<typeof setTimeout> | undefined;
  const fail = () => {
    clearTimeout(stalled);
    img.removeAttribute('src');
    button.removeAttribute('aria-disabled');
    status.textContent = t('Không tải được ảnh.');
  };
  img.addEventListener('load', () => {
    clearTimeout(stalled);
    img.hidden = false;
    const focused = document.activeElement === button;
    controls.hidden = true;
    if (focused) {
      img.tabIndex = -1;
      img.focus({ preventScroll: true });
    }
  });
  img.addEventListener('error', fail);
  button.addEventListener('click', () => {
    if (button.hasAttribute('aria-disabled')) return;
    button.setAttribute('aria-disabled', 'true');
    status.textContent = t('Đang tải ảnh…');
    img.src = url.href;
    // a request that neither loads nor errors would leave the button dead
    stalled = setTimeout(fail, 30_000);
  });
  return { dom, stopEvent: (event: Event) => event.target === button };
}

/** Save each file and insert it (at `pos`, or at the cursor). */
export async function insertImages(editor: Editor, files: File[], pos?: number) {
  const images = optionsOf(editor);
  if (!images) return;
  // the user can keep typing while a file is saved: carry the drop position through those edits
  // (our own insert maps it past the new image, so the next file lands after it)
  const follow = ({ transaction }: { transaction: Transaction }) => {
    if (pos != null) pos = transaction.mapping.map(pos);
  };
  editor.on('transaction', follow);
  for (const f of files) {
    try {
      const node = { type: 'image', attrs: { src: await images.save(f), alt: altOf(f.name) } };
      if (editor.isDestroyed) break;
      if (pos == null) {
        // at the cursor: the image gets its own line, like a pasted screenshot in any notes app
        const { $from, empty } = editor.state.selection;
        const inText = empty && $from.parent.isTextblock && $from.parent.content.size > 0;
        const c = editor.chain().focus();
        if (inText && $from.parentOffset > 0) c.splitBlock();
        c.insertContent(node);
        if (inText && $from.parentOffset < $from.parent.content.size) c.splitBlock();
        c.run();
      }
      else editor.chain().focus().insertContentAt(pos, node).run();
    } catch (e) {
      images.error?.(t('Không chèn được ảnh {name}: {err}', { name: f.name, err: errText(e) }));
    }
  }
  editor.off('transaction', follow);
}

/** File picker → insert at the cursor ("/Ảnh", toolbar button). */
export function pickImages(editor: Editor) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp';
  input.multiple = true;
  input.addEventListener('change', () => void insertImages(editor, [...(input.files ?? [])]));
  input.click();
}

export const hasImages = (editor: Editor) => !!optionsOf(editor);

/** Inline image whose display URL comes from the host; paste / drop an image file to add it. */
export const NoteImage = Image.extend<{ inline: boolean; allowBase64: boolean; HTMLAttributes: Record<string, unknown>; resize: false; images: NoteImages | null }>({
  addOptions() {
    return { inline: true, allowBase64: false, HTMLAttributes: {}, resize: false, images: null };
  },
  addAttributes() {
    const images = this.options.images;
    return {
      ...this.parent?.(),
      // the DOM shows the display URL; data-src keeps the written link so copy / paste round-trips the relative path
      src: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-src') ?? el.getAttribute('src'),
        renderHTML: (attrs: { src?: string | null }) => {
          const { src } = attrs;
          if (!src) return {};
          const display = remoteUrl(src) ? null : images ? images.url(src) : src;
          return { 'data-src': src, ...(display && { src: display }) };
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: 'img[data-src]' }, ...(this.parent?.() ?? [])];
  },
  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      const img = document.createElement('img');
      for (const [key, value] of Object.entries(HTMLAttributes)) {
        if (value != null) img.setAttribute(key, String(value));
      }
      const url = remoteUrl(node.attrs.src ?? '');
      return url ? remoteImage(img, url) : { dom: img };
    };
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    const canStoreImages = !!this.options.images;
    return [
      new Plugin({
        props: {
          transformPastedHTML: deferPastedImages,
          handlePaste: (_view, e) => {
            if (!canStoreImages) return false;
            const files = imageFiles(e.clipboardData);
            if (!files.length) return false;
            void insertImages(editor, files);
            return true;
          },
          handleDrop: (view, e) => {
            if (!canStoreImages) return false;
            const files = imageFiles(e.dataTransfer);
            if (!files.length) return false;
            e.preventDefault();
            void insertImages(editor, files, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
            return true;
          },
        },
      }),
    ];
  },
});
