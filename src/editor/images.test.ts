import { fireEvent } from '@testing-library/dom';
import { describe, expect, it, vi } from 'vitest';
import { insertImages } from './block/images';
import { createEditor } from './index';

const tick = () => new Promise((r) => setTimeout(r, 30));

describe('images in notes', () => {
  it('shows the host URL but saves the relative link; pasted / picked files are stored then inserted', async () => {
    const div = document.createElement('div');
    document.body.append(div);
    const spy = vi.fn();
    const save = vi.fn(async (f: File) => `assets/${f.name}`);
    const h = createEditor(div, '# T\n\nẢnh ![sơ đồ](assets/a.png) đây.\n', spy, {
      mode: 'block',
      images: { url: (s) => `asset://ws/${s}`, save },
    });
    expect(h.mode).toBe('block');
    expect(div.querySelector('img')?.getAttribute('src')).toBe('asset://ws/assets/a.png');
    expect(h.getContent()).toBe('# T\n\nẢnh ![sơ đồ](assets/a.png) đây.\n');
    expect(div.querySelector('[aria-label^="Chèn ảnh"]')).toBeTruthy();
    // copy / paste goes through the rendered HTML: the saved link must stay relative (no local absolute path)
    h.editor!.commands.insertContent(div.querySelector('.np-prose')!.innerHTML);
    expect(h.getContent()).toContain('](assets/a.png)');
    expect(h.getContent()).not.toContain('asset://');
    h.setContent('# T\n\nẢnh ![sơ đồ](assets/a.png) đây.\n');

    h.editor!.commands.setTextSelection(h.editor!.state.doc.content.size - 1);
    await insertImages(h.editor!, [new File([new Uint8Array([1])], 'chụp [1].png', { type: 'image/png' })]);
    await tick();
    expect(save).toHaveBeenCalledTimes(1);
    expect(h.getContent()).toContain('đây.\n\n![chụp  1](assets/chụp [1].png)') // its own line;
    expect(spy).toHaveBeenCalled();
    h.destroy();
  });

  it('loads one external image at a time without changing or saving the Markdown', () => {
    const div = document.createElement('div');
    const md = '![x](https://example.com/x.png) ![y](//example.com/y.png)\n';
    const save = vi.fn();
    const h = createEditor(div, md, save, { mode: 'block' });
    const [first, second] = div.querySelectorAll<HTMLImageElement>('img[data-src]');
    const [loadFirst, loadSecond] = div.querySelectorAll<HTMLButtonElement>('.np-remote-image button');
    expect(first.hasAttribute('src')).toBe(false);
    expect(second.hasAttribute('src')).toBe(false);
    expect(h.editor!.getHTML()).not.toMatch(/\ssrc=/);
    expect(first.getAttribute('data-src')).toBe('https://example.com/x.png');
    fireEvent.click(loadFirst);
    expect(first.src).toBe('https://example.com/x.png');
    expect(first.referrerPolicy).toBe('no-referrer');
    expect(second.hasAttribute('src')).toBe(false);
    fireEvent.error(first);
    expect(first.hasAttribute('src')).toBe(false);
    expect(loadFirst.hasAttribute('aria-disabled')).toBe(false);
    expect(loadFirst.parentElement?.textContent).toContain('Không tải được ảnh.');
    fireEvent.click(loadFirst);
    fireEvent.load(first);
    expect(first.hidden).toBe(false);
    expect(loadFirst.parentElement?.hidden).toBe(true);
    fireEvent.click(loadSecond);
    expect(second.src).toBe('https://example.com/y.png');
    expect(h.getContent()).toBe(md);
    expect(save).not.toHaveBeenCalled();
    expect(div.querySelector('[aria-label^="Chèn ảnh"]')).toBeNull();
    h.editor!.commands.insertContent(h.editor!.getHTML());
    expect(h.getContent()).toContain('![y](//example.com/y.png)');
    expect(div.querySelectorAll('img[data-src]:not([src])').length).toBeGreaterThan(0);
    h.destroy();
  });

  it('keeps a dropped image where it was dropped while the file is still saving', async () => {
    const div = document.createElement('div');
    let done = (_: string) => {};
    const save = () => new Promise<string>((r) => (done = r));
    const h = createEditor(div, 'abc\n', () => {}, { mode: 'block', images: { url: (s) => s, save } });
    const pending = insertImages(h.editor!, [new File([], 'a.png', { type: 'image/png' })], 4);
    h.editor!.commands.insertContentAt(1, 'xyz ');
    done('assets/a.png');
    await pending;
    expect(h.getContent()).toContain('xyz abc![a](assets/a.png)');
    h.destroy();
  });

  it('lets a stalled remote image be retried', () => {
    vi.useFakeTimers();
    const div = document.createElement('div');
    const h = createEditor(div, '![x](https://example.com/x.png)\n', () => {}, { mode: 'block' });
    try {
      const button = div.querySelector<HTMLButtonElement>('.np-remote-image button')!;
      const img = div.querySelector<HTMLImageElement>('img[data-src]')!;
      fireEvent.click(button);
      vi.advanceTimersByTime(30_000);
      expect(button.hasAttribute('aria-disabled')).toBe(false);
      expect(img.hasAttribute('src')).toBe(false);
      fireEvent.click(button);
      expect(img.getAttribute('src')).toBe('https://example.com/x.png');
    } finally {
      h.destroy();
      vi.useRealTimers();
    }
  });

  it('defers sources in pasted HTML and keeps the original image URL', () => {
    const div = document.createElement('div');
    const h = createEditor(div, '', () => {}, { mode: 'block' });
    const view = h.editor!.view;
    const html = '<picture><source srcset="https://img.test/a.webp"><img alt="ảnh" src="https://img.test/a.png" srcset="//img.test/a2.png 2x"></picture>';
    view.pasteHTML(html, new Event('paste') as ClipboardEvent);
    expect(div.querySelector('img[data-src]')?.hasAttribute('src')).toBe(false);
    expect(h.getContent()).toContain('![ảnh](https://img.test/a.png)');
    h.destroy();
  });
});
