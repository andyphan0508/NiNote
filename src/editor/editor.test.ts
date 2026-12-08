import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import { describe, expect, it, vi } from 'vitest';
import { sourceReason } from './block/convert';
import { blockExtensions } from './block/extensions';
import { createEditor } from './index';

const hostile = readFileSync(resolve(process.cwd(), 'fixtures/markdown/hostile.md'), 'utf8');
const mount = (text: string, spy = vi.fn()) => {
  const div = document.createElement('div');
  document.body.append(div);
  const ed = createEditor(div, text, spy);
  return { ed, div, spy };
};
const tick = () => new Promise((r) => setTimeout(r, 30));

const note = '---\ntitle: "x"\nid: 1\n---\n\n# Tiêu đề\n\nĐoạn **đậm** và <span data-color="blue">xanh</span>.\n\n- [ ] việc\n- [x] xong\n';
const variants: Record<string, string> = {
  LF: note,
  CRLF: note.replace(/\n/g, '\r\n'),
  BOM: '﻿' + note,
  'BOM+CRLF, no final newline': ('﻿' + note).replace(/\n/g, '\r\n').trimEnd(),
};

describe('byte hygiene (block mode)', () => {
  for (const [k, v] of Object.entries(variants)) {
    it(`${k}: opens in block mode, no onChange, bytes untouched`, async () => {
      const { ed, spy } = mount(v);
      expect(ed.mode).toBe('block');
      await tick();
      expect(spy).not.toHaveBeenCalled();
      expect(ed.getContent()).toBe(v);
      ed.setContent(v + 'x');
      await tick();
      expect(spy).not.toHaveBeenCalled();
      expect(ed.getContent()).toBe(v + 'x');
      ed.destroy();
    });

    it(`${k}: an edit keeps frontmatter, BOM and EOL; undo restores original bytes`, () => {
      const { ed, spy } = mount(v);
      ed.editor!.commands.insertContentAt(ed.editor!.state.doc.content.size - 1, ' thêm');
      expect(spy).toHaveBeenCalledTimes(1);
      const out = spy.mock.calls[0][0] as string;
      expect(out).toBe(ed.getContent());
      expect(out.startsWith(v.slice(0, v.indexOf('# Tiêu đề')))).toBe(true); // BOM + frontmatter + blank line, byte-exact
      expect(out).toContain('thêm');
      const eol = v.includes('\r\n') ? '\r\n' : '\n';
      expect(out.replace(/\r\n/g, '').includes('\r')).toBe(false);
      expect(out.split(eol).join('').includes('\n')).toBe(false); // no stray other EOL style
      expect(out.endsWith(eol)).toBe(v.endsWith(eol));
      ed.editor!.commands.undo();
      expect(ed.getContent()).toBe(v);
      ed.destroy();
    });
  }

  it('hostile.md falls back to source mode: no onChange, byte-exact', async () => {
    const { ed, spy } = mount(hostile);
    expect(ed.mode).toBe('source');
    expect(ed.view).toBeDefined();
    await tick();
    expect(spy).not.toHaveBeenCalled();
    expect(ed.getContent()).toBe(hostile);
    ed.setContent(hostile.replace(/\n/g, '\r\n'));
    expect(spy).not.toHaveBeenCalled();
    ed.destroy();
  });

  it('mode toggle does not fire onChange and keeps bytes', () => {
    const { ed, spy, div } = mount(note);
    div.querySelector<HTMLButtonElement>('.np-mode-toggle')!.click();
    expect(ed.mode).toBe('source');
    expect(ed.getContent()).toBe(note);
    expect(ed.setMode('block')).toBe(true);
    expect(ed.mode).toBe('block');
    expect(ed.getContent()).toBe(note);
    expect(spy).not.toHaveBeenCalled();
    ed.destroy();
  });

  it('cannot switch a footnote note to block mode', () => {
    const { ed } = mount('a[^1]\n\n[^1]: b');
    expect(ed.mode).toBe('source');
    expect(ed.setMode('block')).toBe(false);
    expect(ed.mode).toBe('source');
    ed.destroy();
  });
});

describe('fallback detection', () => {
  const cases: [string, string][] = [
    ['footnote', 'text[^1]\n\n[^1]: n'],
    ['raw html', '<div>x</div>'],
    ['raw inline html', 'a <kbd>Ctrl</kbd> b'],
    ['unknown colour', 'a <span data-color="teal">x</span>'],
    ['span with style', 'a <span style="color:red">x</span>'],
    ['html comment', '<!-- c -->\n\nx'],
    ['math', '$$\nE=mc^2\n$$'],
    ['wikilink', 'xem [[Trang]]'],
    ['entity', 'a &nbsp; b'],
    ['ref definition', '[a][r]\n\n[r]: https://x.y'],
    ['too large', 'a '.repeat(120_000)],
  ];
  for (const [name, text] of cases) {
    it(`${name} -> source`, () => {
      expect(sourceReason(text)).not.toBeNull();
      const { ed } = mount(text);
      expect(ed.mode).toBe('source');
      ed.destroy();
    });
  }
  it('supported content stays in block mode', () => {
    for (const t of [
      note,
      '| a | b |\n|---|---|\n| 1 | 2 |\n',
      '> [!warning] T\n> body\n',
      '```html\n<div>ok in code</div>\n```\n',
      'inline `<b>` code and <https://x.vn> and <mark data-color="yellow">m</mark>',
    ])
      expect(sourceReason(t)).toBeNull();
  });
});

describe('colours and unknown HTML', () => {
  const mk = (content: string, contentType: 'html' | 'markdown') => {
    const e = new Editor({ extensions: blockExtensions(), content, contentType, element: document.createElement('div') });
    return e;
  };
  it('palette colours are serialised as attribute-only HTML', () => {
    const e = mk('<p><span data-color="blue">a</span> <mark data-color="yellow">b</mark> <mark>c</mark></p>', 'html');
    expect(e.getMarkdown()).toBe('<span data-color="blue">a</span> <mark data-color="yellow">b</mark> ==c==');
    e.destroy();
  });
  it('unknown colour values and arbitrary HTML are dropped to plain text, never rendered', () => {
    const e = mk(
      '<p><span data-color="teal" style="color:red" onclick="x()">a</span><mark data-color="javascript:1">b</mark><img src="x" onerror="alert(1)"><script>alert(1)</script></p>',
      'html',
    );
    const html = e.getHTML();
    expect(html).not.toMatch(/teal|javascript|onclick|onerror|style=|<script/);
    expect(e.getMarkdown()).toContain('a');
    expect(e.getMarkdown()).not.toContain('teal');
    e.destroy();
  });
  it('colour mark round-trips from Markdown and renders data-color for CSS', () => {
    const e = mk('<span data-color="red">x</span> <mark data-color="green">y</mark>', 'markdown');
    expect(e.getHTML()).toContain('<span data-color="red">x</span>');
    expect(e.getHTML()).toContain('<mark data-color="green">y</mark>');
    e.destroy();
  });
});

describe('slash menu', () => {
  it('"/h2" + Enter inserts a heading 2', async () => {
    const { ed } = mount('');
    const tt = ed.editor!;
    tt.commands.focus();
    tt.commands.insertContent('/h2');
    await tick();
    const menu = document.body.querySelector('.np-slash');
    expect(menu).not.toBeNull();
    expect(menu!.textContent).toContain('Tiêu đề 2');
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    tt.view.someProp('handleKeyDown', (f) => f(tt.view, ev));
    expect(tt.getJSON().content![0]).toMatchObject({ type: 'heading', attrs: { level: 2 } });
    ed.destroy();
  });
});
