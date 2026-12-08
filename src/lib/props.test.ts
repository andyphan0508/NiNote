import { describe, expect, it } from 'vitest';
import { freeKey, headOf, readFront, setProp } from './props';

const T = (value: string) => ({ type: 'text' as const, value, items: [] });

describe('page properties in frontmatter', () => {
  it('reads icon and typed properties; title/icon are not properties', () => {
    const doc = [
      '---', 'title: X', 'icon: 🪆', 'Trạng thái: Đang làm', 'Hạn: 2026-12-31', 'Deadline:', 'Xong: true',
      'tags: [sna, "a, b"]', 'aliases:', '  - một', '  - hai', 'nested:', '  a: 1', '# comment', 'Người: "An: PM"', '---', '# Body', '',
    ].join('\n');
    const f = readFront(doc);
    expect(f.icon).toBe('🪆');
    expect(f.props.map((p) => [p.key, p.type, p.value, p.items, p.readonly])).toEqual([
      ['Trạng thái', 'status', 'Đang làm', [], false],
      ['Hạn', 'date', '2026-12-31', [], false],
      ['Deadline', 'date', '', [], false],
      ['Xong', 'check', 'true', [], false],
      ['tags', 'tags', '', ['sna', 'a, b'], false],
      ['aliases', 'tags', '', ['một', 'hai'], false],
      ['nested', 'text', 'a: 1', [], true],
      ['Người', 'text', 'An: PM', [], false],
    ]);
    expect(readFront('# no frontmatter\n')).toEqual({ icon: null, props: [] });
    expect(headOf('﻿---\nicon: x\n---\nbody')).toBe('﻿---\nicon: x\n---');
  });

  it('edits only the touched lines, keeps everything else byte-for-byte', () => {
    const doc = '---\r\n# keep me\r\nicon: 📋\r\nnested:\r\n  a: 1\r\nStatus: Doing\r\n---\r\n\r\nbody\r\n';
    expect(setProp(doc, 'Status', { type: 'status', value: 'Đang làm', items: [] })).toBe(doc.replace('Status: Doing', 'Status: Đang làm'));
    expect(setProp(doc, 'icon', null)).toBe(doc.replace('icon: 📋\r\n', ''));
    expect(setProp(doc, 'Status', T('x'), 'Ghi chú')).toBe(doc.replace('Status: Doing', 'Ghi chú: x'));
    const added = setProp(doc, 'tags', { type: 'tags', value: '', items: ['a', 'b c', 'x,y', '1'] });
    expect(added).toBe(doc.replace('Status: Doing\r\n', 'Status: Doing\r\ntags: [a, b c, "x,y", "1"]\r\n'));
    expect(readFront(added).props.find((p) => p.key === 'tags')!.items).toEqual(['a', 'b c', 'x,y', '1']);
    expect(setProp(doc, 'missing', null)).toBe(doc);
  });

  it('creates frontmatter when missing and removes it with its last key', () => {
    const doc = '﻿# T\n\nbody\n';
    const a = setProp(doc, 'icon', T('🪆'));
    expect(a).toBe('﻿---\nicon: 🪆\n---\n# T\n\nbody\n');
    expect(setProp(a, 'icon', null)).toBe(doc);
    expect(setProp('', 'Hạn', { type: 'date', value: '2026-01-02', items: [] })).toBe('---\nHạn: 2026-01-02\n---\n');
  });

  it('quotes values YAML would read as something else', () => {
    for (const v of ['true', '12', 'a: b', '#x', ' lead', 'say "hi"', '[x]'])
      expect(readFront(setProp('', 'k', T(v))).props[0]).toMatchObject({ value: v, type: 'text' });
    expect(readFront(setProp('', 'k', T('2026-01-02'))).props[0].type).toBe('text');
    expect(setProp('', 'k', T('Đang làm'))).toBe('---\nk: Đang làm\n---\n');
    expect(setProp('', 'k', { type: 'check', value: 'true', items: [] })).toBe('---\nk: true\n---\n');
  });

  it('freeKey never collides', () => {
    expect(freeKey('---\nNgày: 2026-01-01\nngày 2: x\n---\n', 'Ngày')).toBe('Ngày 3');
    expect(freeKey('', 'icon')).toBe('icon 2');
  });
});
