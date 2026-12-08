import { describe, expect, it, vi } from 'vitest';
import { matchNotes, relHref, resolveHref } from './block/noteLinks';
import { createEditor } from './index';

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe('note links', () => {
  it('relative hrefs round-trip through resolveHref', () => {
    const cases: [string, string, string][] = [
      ['a.md', 'b.md', 'b.md'],
      ['Dự án/x.md', 'Dự án/Kế hoạch quý 1.md', 'Kế%20hoạch%20quý%201.md'],
      ['Dự án/sub/x.md', 'Khác/y (z).md', '../../Khác/y%20%28z%29.md'],
      ['x.md', 'Dự án/a b.md', 'Dự%20án/a%20b.md'],
    ];
    for (const [from, to, href] of cases) {
      expect(relHref(from, to)).toBe(href);
      expect(resolveHref(from, href)).toBe(to);
    }
    expect(resolveHref('a.md', 'https://x.y/z.md')).toBeNull();
    expect(resolveHref('a.md', 'img.png')).toBeNull();
    expect(resolveHref('a.md', '../out.md')).toBeNull();
    expect(resolveHref('A/a.md', 'b.md#heading')).toBe('A/b.md');
  });

  it('matches without diacritics, skips the current note', () => {
    const notes = [{ title: 'Kế hoạch', path: 'k.md' }, { title: 'Nhật ký', path: 'n.md' }, { title: 'Hôm nay', path: 'cur.md' }];
    expect(matchNotes(notes, 'ke hoach', 'cur.md').map((n) => n.path)).toEqual(['k.md']);
    expect(matchNotes(notes, '', 'cur.md').map((n) => n.path)).toEqual(['k.md', 'n.md']);
  });

  it('an encoded note link survives save + reload as a link', () => {
    const md = 'xem [Kế hoạch](Kế%20hoạch%20quý%201.md) nhé';
    const host = document.createElement('div');
    const ed = createEditor(host, md, () => {});
    expect(ed.mode).toBe('block');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('Kế%20hoạch%20quý%201.md');
    expect(ed.getContent()).toBe(md);
    ed.destroy();
  });

  it('[[ opens the picker; choosing inserts a relative link; clicking it opens the note', async () => {
    const open = vi.fn();
    const changes: string[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    const ed = createEditor(host, 'a', (c) => changes.push(c), {
      links: { list: async () => [{ title: 'Kế hoạch quý 1', path: 'Dự án/Kế hoạch quý 1.md' }], current: () => 'Dự án/x.md', open },
    });
    const tt = ed.editor!;
    tt.commands.focus('end');
    tt.commands.insertContent(' [[ke');
    await tick();
    const item = document.querySelector<HTMLButtonElement>('.np-notes .np-menu-item');
    expect(item?.textContent).toContain('Kế hoạch quý 1');
    item!.click();
    await tick();
    expect(changes[changes.length - 1]).toBe('a [Kế hoạch quý 1](Kế%20hoạch%20quý%201.md) ');
    host.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(open).toHaveBeenCalledWith('Dự án/Kế hoạch quý 1.md');
    ed.destroy();
    host.remove();
  });

  it('slash item and toolbar button only exist when links are wired', () => {
    const host = document.createElement('div');
    const plain = createEditor(host, 'a', () => {});
    expect(host.querySelector('.np-ins-notelink')).toBeNull();
    plain.destroy();
    const linked = createEditor(host, 'a', () => {}, { links: { list: async () => [], current: () => 'a.md', open: () => {} } });
    expect(host.querySelector('.np-ins-notelink')).not.toBeNull();
    linked.destroy();
  });
});
