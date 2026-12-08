import { Editor } from '@tiptap/core';
import { describe, expect, it, vi } from 'vitest';
import { sourceReason } from './block/convert';
import { blockExtensions } from './block/extensions';
import { createEditor } from './index';

const mk = (content: string, contentType: 'html' | 'markdown' = 'markdown') =>
  new Editor({ extensions: blockExtensions(), content, contentType, element: document.createElement('div') });
const rt = (md: string) => {
  const e = mk(md);
  const out = e.getMarkdown();
  e.destroy();
  return out;
};
const tick = () => new Promise((r) => setTimeout(r, 30));

const samples: Record<string, string> = {
  'font + size + colour span': 'a <span data-color="blue" data-font="serif" data-size="lg">chữ **đậm**</span> b',
  'font only / size only': '<span data-font="mono">m</span> <span data-size="xl">x</span> <span data-font="rounded" data-size="sm">r</span>',
  underline: 'một <u>gạch chân</u> và **<u>đậm</u>**',
  'aligned paragraph': '<div data-align="center">\n\nĐoạn giữa **đậm**\n\n</div>\n\nthường\n',
  'aligned heading': '<div data-align="right">\n\n## Tiêu đề phải\n\n</div>\n\nx\n',
  justify: '<div data-align="justify">\n\nvăn bản đều\n\n</div>\n',
  'toggle with nested checklist': '<details>\n<summary>Việc cần làm</summary>\n\n- [ ] một\n  - [x] con\n- [x] hai\n\nđoạn sau\n\n</details>\n\nngoài\n',
  'nested toggles': '<details>\n<summary>A</summary>\n\n<details>\n<summary>B</summary>\n\nbên trong\n\n</details>\n\n</details>\n',
  'checklist in callout': '> [!tip] Mẹo\n> - [ ] việc\n> - [x] xong\n',
  'toggle in callout + aligned': '> [!note] N\n> <details>\n> <summary>T</summary>\n>\n> - [ ] a\n>\n> </details>\n>\n> <div data-align="center">\n>\n> giữa\n>\n> </div>\n',
  'empty toggle': '<details>\n<summary>Trống</summary>\n\n</details>\n',
  'toggle title with < and &': '<details>\n<summary>a &lt; b &amp; c</summary>\n\nx\n\n</details>\n',
  'coloured block': '<div data-bg="blue">\n\nĐoạn **xanh**\n\n- một\n- hai\n\n</div>\n\nngoài\n',
  'coloured block holding aligned text + toggle': '<div data-bg="yellow">\n\n<div data-align="center">\n\ngiữa\n\n</div>\n\n<details>\n<summary>T</summary>\n\n- [ ] việc\n\n</details>\n\n</div>\n',
  'inline database': 'trên\n\n<div data-db="Checklist công việc" data-view="board"></div>\n\n<div data-db="a%26b%22c" data-view="table"></div>\n\ndưới\n',
  'database inside coloured block': '<div data-bg="blue">\n\n<div data-db="X" data-view="table"></div>\n\nsau\n\n</div>\n',
  'coloured block in callout': '> [!note] N\n> <div data-bg="red">\n>\n> đỏ\n>\n> </div>\n',
};

describe('formatting round-trip', () => {
  for (const [k, v] of Object.entries(samples)) {
    it(`${k}: stable, idempotent, whitelisted`, () => {
      expect(sourceReason(v)).toBeNull();
      const a = rt(v);
      expect(rt(a)).toBe(a);
      expect(a.replace(/\n+$/, '')).toBe(v.replace(/\n+$/, ''));
    });
  }

  it('toggle title escapes decode to plain text; other entities still force source mode', () => {
    const e = mk(samples['toggle title with < and &']);
    expect(e.state.doc.firstChild!.firstChild!.textContent).toBe('a < b & c');
    e.destroy();
    expect(sourceReason('<details>\n<summary>&quot;x</summary>\n\nb\n\n</details>')).not.toBeNull();
  });

  it('coloured block is a real container; unknown colours are not', () => {
    const e = mk(samples['coloured block']);
    const top = e.getJSON().content!;
    expect(top[0]).toMatchObject({ type: 'colorBlock', attrs: { color: 'blue' } });
    expect(top[0].content!.map((c) => c.type)).toEqual(['paragraph', 'bulletList']);
    e.destroy();
    expect(sourceReason('<div data-bg="neon">\n\nx\n\n</div>')).not.toBeNull();
    expect(sourceReason('<div data-bg="blue">\n\nunclosed')).not.toBeNull();
    const h = mk('<div data-bg="neon" onclick="x()"><p>z</p></div>', 'html');
    expect(h.getHTML()).not.toMatch(/neon|onclick/);
    h.destroy();
  });

  it('database block: atom with decoded folder; only the exact line is accepted', () => {
    const e = mk(samples['inline database']);
    const dbs = e.getJSON().content!.filter((n) => n.type === 'database');
    expect(dbs.map((n) => n.attrs)).toEqual([{ folder: 'Checklist công việc', view: 'board' }, { folder: 'a&b"c', view: 'table' }]);
    e.destroy();
    for (const bad of ['<div data-db="x"></div>', '<div data-db="x" data-view="grid"></div>', '<div data-db="x" data-view="table" onclick="y"></div>', '<div data-db="x" data-view="table">z</div>'])
      expect(sourceReason(bad), bad).not.toBeNull();
  });

  it('stores attribute-only HTML', () => {
    const e = mk('<span data-size="lg" data-color="blue" data-font="serif">t</span>');
    expect(e.getMarkdown()).toBe('<span data-color="blue" data-font="serif" data-size="lg">t</span>'); // canonical order
    e.destroy();
  });

  it('toggle holds a nested checklist as real nodes', () => {
    const e = mk(samples['toggle with nested checklist']);
    const top = e.getJSON().content!;
    expect(top[0].type).toBe('toggle');
    expect(top[0].content![0].type).toBe('toggleSummary');
    expect(top[0].content![1].type).toBe('taskList');
    expect(JSON.stringify(top[0])).toContain('"checked":true');
    e.destroy();
  });

  it('unknown values are dropped to plain text and never rendered as HTML', () => {
    const e = mk('<span data-color="red" data-font="comic" data-size="9000" onclick="x()">a</span> <span data-font="comic">b</span> <span style="color:red">c</span>');
    const html = e.getHTML();
    expect(html).not.toMatch(/comic|9000|onclick|style=|<script/);
    expect(html).toContain('data-color="red"');
    expect(e.getMarkdown()).toContain('b');
    expect(e.getMarkdown()).not.toContain('comic');
    e.destroy();
    const h = mk('<p><span data-font="comic" onclick="x()">a</span><u onclick="y()">u</u></p><div data-align="evil"><p data-align="bogus">z</p></div><details open onclick="q()"><summary onclick="w()">s</summary><p>t</p></details>', 'html');
    expect(h.getHTML()).not.toMatch(/comic|bogus|evil|onclick/);
    h.destroy();
  });
});

describe('sourceReason with formatting constructs', () => {
  it('accepts whitelisted constructs', () => {
    for (const t of [
      '<span data-color="blue" data-font="serif" data-size="lg">x</span>',
      '<span data-size="sm">x</span> <u>y</u> <mark data-color="red">z</mark>',
      '<div data-align="center">\n\ntext\n\n</div>',
      '<details>\n<summary>T</summary>\n\nbody\n\n</details>',
      '<details open><summary>T</summary>\n\nbody\n\n</details>',
      '> <details>\n> <summary>T</summary>\n>\n> x\n>\n> </details>',
      '---\nrel: "[[A]]"\nx: "<b>y</b> &amp; $$"\n---\nbody\n', // frontmatter is never parsed
    ])
      expect(sourceReason(t), t).toBeNull();
  });
  it('still rejects everything else', () => {
    for (const t of [
      '<div onclick="x">a</div>',
      '<div data-align="center" onclick="x">\n\na\n\n</div>',
      '<div data-align="left">\n\na\n\n</div>',
      '<div>x</div>',
      '<script>alert(1)</script>',
      '<span data-font="comic">x</span>',
      '<span data-color="blue" onclick="x">x</span>',
      '<span>x</span>',
      '<details onclick="x"><summary>T</summary>\n\nb\n\n</details>',
      '<details>\n<summary>T</summary>\n\nunclosed',
      '<summary onclick="x">T</summary>',
      '<u class="a">x</u>',
      'inline <details>x</details> here',
    ])
      expect(sourceReason(t), t).not.toBeNull();
  });
});

describe('editor integration', () => {
  const all = Object.values(samples).filter((s) => !s.startsWith('>')).join('\n') + '\n';
  const mount = (text: string, spy = vi.fn()) => {
    const div = document.createElement('div');
    document.body.append(div);
    return { ed: createEditor(div, text, spy), div, spy };
  };

  it('a doc with every construct opens in block mode, no onChange, bytes untouched', async () => {
    const doc = Object.values(samples).join('\n');
    const { ed, spy } = mount(doc);
    expect(ed.mode).toBe('block');
    await tick();
    expect(spy).not.toHaveBeenCalled();
    expect(ed.getContent()).toBe(doc);
    ed.setContent(all);
    await tick();
    expect(spy).not.toHaveBeenCalled();
    ed.destroy();
  });

  it('toolbar is present in block mode only', () => {
    const { ed, div } = mount('xin chào\n');
    expect(div.querySelector('[role="toolbar"]')).not.toBeNull();
    ed.setMode('source');
    expect(div.querySelector('[role="toolbar"]')).toBeNull();
    ed.destroy();
  });

  it('align-center button wraps the paragraph; left unwraps it', () => {
    const { ed, div, spy } = mount('xin chào\n');
    const btn = (label: string) => div.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    btn('Căn giữa').click();
    expect(ed.getContent()).toBe('<div data-align="center">\n\nxin chào\n\n</div>\n');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(btn('Căn giữa').getAttribute('aria-pressed')).toBe('true');
    btn('Căn trái').click();
    expect(ed.getContent()).toBe('xin chào\n');
    ed.destroy();
  });

  it('heading alignment via toolbar', () => {
    const { ed, div } = mount('## Tiêu đề\n');
    div.querySelector<HTMLButtonElement>('button[aria-label="Căn phải"]')!.click();
    expect(ed.getContent()).toBe('<div data-align="right">\n\n## Tiêu đề\n\n</div>\n');
    ed.destroy();
  });

  it('font, size, colour and underline merge on one span', () => {
    const { ed, div } = mount('xin chào\n');
    ed.editor!.commands.selectAll();
    const set = (label: string, value: string) => {
      const s = div.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
      s.value = value;
      s.dispatchEvent(new Event('change'));
    };
    set('Phông chữ', 'serif');
    set('Cỡ chữ', 'lg');
    div.querySelector<HTMLButtonElement>('button[aria-label="Màu chữ"]')!.click();
    div.querySelector<HTMLButtonElement>('.np-tb-pop .np-swatch[data-color="blue"]')!.click();
    div.querySelector<HTMLButtonElement>('button[aria-label="Gạch chân"]')!.click();
    expect(ed.getContent()).toBe('<u><span data-color="blue" data-font="serif" data-size="lg">xin chào</span></u>\n');
    set('Phông chữ', '');
    expect(ed.getContent()).not.toContain('data-font');
    ed.destroy();
  });

  it('toggle + checklist toolbar buttons / slash blocks; toggle inside callout keeps a task list', () => {
    const { ed, div } = mount('Tiêu đề\n');
    div.querySelector<HTMLButtonElement>('button[aria-label^="Toggle"]')!.click();
    expect(ed.getContent()).toBe('<details>\n<summary>Tiêu đề</summary>\n\n</details>\n');
    ed.destroy();
    const c = mount('> [!note] N\n> việc\n');
    c.ed.editor!.commands.setTextSelection(c.ed.editor!.state.doc.content.size - 2);
    c.div.querySelector<HTMLButtonElement>('button[aria-label^="Checklist"]')!.click();
    expect(c.ed.getContent()).toBe('> [!note] N\n> - [ ] việc\n');
    c.ed.destroy();
  });

  it('frontmatter-only setContent keeps the block editor (no remount, no onChange, body bytes kept)', () => {
    const raw = '---\r\na: 1\r\n---\r\n\r\n* lỏng   lẻo\r\n\r\n\r\nx\r\n';
    const { ed, spy } = mount(raw);
    const tiptap = ed.editor;
    ed.setContent(raw.replace('a: 1', 'icon: 🪆\r\na: 1'));
    expect(ed.editor).toBe(tiptap);
    expect(ed.getContent()).toBe(raw.replace('a: 1', 'icon: 🪆\r\na: 1')); // unedited body: exact bytes
    ed.editor!.commands.insertContentAt(ed.editor!.state.doc.content.size - 1, ' thêm');
    const edited = ed.getContent();
    expect(edited).toContain('thêm');
    spy.mockClear();
    ed.setContent(edited.replace(/^---\r\n/, '---\r\nTrạng thái: Đang làm\r\n'));
    expect(ed.editor).toBe(tiptap);
    expect(ed.getContent()).toBe(edited.replace(/^---\r\n/, '---\r\nTrạng thái: Đang làm\r\n'));
    expect(spy).not.toHaveBeenCalled();
    ed.setContent('# Khác\n'); // body change: remount as before
    expect(ed.editor).not.toBe(tiptap);
    expect(ed.getContent()).toBe('# Khác\n');
    ed.destroy();
  });

  it('collapsing a toggle is view state only: no onChange, no bytes', () => {
    const doc = '<details>\n<summary>T</summary>\n\nbody\n\n</details>\n';
    const { ed, div, spy } = mount(doc);
    div.querySelector<HTMLButtonElement>('.np-toggle-caret')!.click();
    expect(div.querySelector<HTMLElement>('.np-toggle')!.dataset.open).toBe('false');
    expect(spy).not.toHaveBeenCalled();
    expect(ed.getContent()).toBe(doc);
    ed.destroy();
  });
});

describe('block catalogue', () => {
  it('slash menu finds Toggle and both task-list entries; toggle is offered in "Chuyển thành…"', async () => {
    const { filterBlocks, BLOCKS } = await import('./block/blocks');
    expect(filterBlocks('thu gon').map((b) => b.id)).toContain('toggle');
    expect(filterBlocks('anh')[0].id).toBe('image'); // label match before 'Danh sách'
    expect(filterBlocks('danh sách thu gọn').map((b) => b.id)).toEqual(['toggle']);
    expect(filterBlocks('checklist').map((b) => b.id)).toContain('checklist');
    expect(filterBlocks('việc cần làm').map((b) => b.id)).toEqual(expect.arrayContaining(['task', 'checklist']));
    expect(BLOCKS.find((b) => b.id === 'toggle')!.turn).toBe(true);
  });
});
