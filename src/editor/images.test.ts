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

  it('without the host option images still render as written and no image UI is offered', () => {
    const div = document.createElement('div');
    const h = createEditor(div, '![x](https://example.com/x.png)\n', () => {}, { mode: 'block' });
    expect(div.querySelector('img')?.getAttribute('src')).toBe('https://example.com/x.png');
    expect(div.querySelector('[aria-label^="Chèn ảnh"]')).toBeNull();
    h.destroy();
  });
});
