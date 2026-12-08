import type { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { Plugin } from '@tiptap/pm/state';
import { errText, t } from '../../lib/i18n';

/**
 * What the host app gives the editor for images. The note keeps a plain relative link (`![alt](assets/x.png)`);
 * `url` only changes what is displayed, never what is saved.
 */
export interface NoteImages {
  /** display URL for an image `src` as written in the note */
  url(src: string): string;
  /** store an image file for this note; resolves to the `src` to write (relative to the note) */
  save(file: File): Promise<string>;
  error?(message: string): void;
}

const imageFiles = (dt: DataTransfer | null) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith('image/'));
const altOf = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[[\]\\]/g, ' ').trim();
const optionsOf = (editor: Editor) => editor.extensionManager.extensions.find((e) => e.name === 'image')?.options.images as NoteImages | null | undefined;

/** Save each file and insert it (at `pos`, or at the cursor). */
export async function insertImages(editor: Editor, files: File[], pos?: number) {
  const images = optionsOf(editor);
  if (!images) return;
  for (const f of files) {
    try {
      const node = { type: 'image', attrs: { src: await images.save(f), alt: altOf(f.name) } };
      if (editor.isDestroyed) return;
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
      else editor.chain().focus().insertContentAt(pos++, node).run();
    } catch (e) {
      images.error?.(t('Không chèn được ảnh {name}: {err}', { name: f.name, err: errText(e) }));
    }
  }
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
        renderHTML: (a: { src?: string | null }) => (a.src && images ? { src: images.url(a.src), 'data-src': a.src } : { src: a.src }),
      },
    };
  },
  addProseMirrorPlugins() {
    if (!this.options.images) return [];
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handlePaste: (_view, e) => {
            const files = imageFiles(e.clipboardData);
            if (!files.length) return false;
            void insertImages(editor, files);
            return true;
          },
          handleDrop: (view, e) => {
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
