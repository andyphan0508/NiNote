import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSourceEditor as createEditor } from './source';
import { livePreview } from './livePreview';

// jsdom has no layout, so CM renders only the first ~600 chars: reach widgets via the decoration set
const checkboxes = (ed: ReturnType<typeof createEditor>) => {
  const out: HTMLInputElement[] = [];
  ed.view.plugin(livePreview)!.decorations.between(0, ed.view.state.doc.length, (_f, _t, d) => {
    const w = d.spec.widget;
    if (w) out.push(w.toDOM(ed.view) as HTMLInputElement);
  });
  return out;
};

const lf = readFileSync(resolve(process.cwd(), 'fixtures/markdown/hostile.md'), 'utf8');
const mount = (v = lf) => {
  const div = document.createElement('div');
  document.body.append(div);
  const ed = createEditor(div, v, () => {});
  return { ed, div };
};

describe('livePreview', () => {
  it('heading class; # hidden off-line, shown on-line', () => {
    const { ed, div } = mount();
    const h1 = () => div.querySelector('.cm-np-h1')!;
    expect(h1()).not.toBeNull();
    ed.view.dispatch({ selection: { anchor: 0 } });
    expect(h1().textContent).not.toContain('#');
    ed.view.dispatch({ selection: { anchor: lf.indexOf('# Tiêu') + 3 } });
    expect(h1().textContent).toContain('# ');
  });

  it('3 checkbox widgets', () => {
    const { ed } = mount();
    expect(checkboxes(ed)).toHaveLength(3);
  });

  it('frontmatter lines have cm-np-frontmatter and no heading class', () => {
    const { div } = mount();
    const lines = [...div.querySelectorAll('.cm-line')].slice(0, 5);
    for (const l of lines) {
      expect(l.classList.contains('cm-np-frontmatter')).toBe(true);
      expect(l.className).not.toMatch(/cm-np-h\d/);
    }
  });

  it('Mod-b wraps selection with **', () => {
    const { ed } = mount('hello');
    ed.view.dispatch({ selection: { anchor: 0, head: 5 } });
    ed.view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, keyCode: 66, bubbles: true }));
    expect(ed.getContent()).toBe('**hello**');
  });
});
