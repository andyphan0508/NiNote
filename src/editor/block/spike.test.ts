import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { lostWords, sourceReason, splitDoc } from './convert';
import { blockExtensions } from './extensions';

/** parse(md) -> serialize, via @tiptap/markdown + our extensions. */
const rt = (md: string) => {
  const e = new Editor({ extensions: blockExtensions(), content: md, contentType: 'markdown', element: document.createElement('div') });
  const out = e.getMarkdown();
  e.destroy();
  return out;
};

const hostileFull = readFileSync(resolve(process.cwd(), 'fixtures/markdown/hostile.md'), 'utf8');
const hostile = splitDoc(hostileFull).body;
// The part of hostile.md the block editor is supposed to handle: drop every paragraph that triggers
// source-mode fallback, plus the two constructs @tiptap/markdown cannot round-trip (see KNOWN LOSSES).
const hostileSafe = hostile
  .split('\n\n')
  .filter((p) => sourceReason(p) === null && !p.includes('[collapsed') && !p.startsWith('Term\n'))
  .join('\n\n')
  .replace(/^\+ .*\n/m, '');

const color = 'Chữ <span data-color="blue">xanh **đậm**</span> và <mark data-color="yellow">nền vàng</mark> và ==thường== xong.\n';
const tasks = '- [ ] chưa xong\n- [x] xong\n  - [ ] con\n';
const samples: Record<string, string> = {
  'hostile.md (block-safe part)': hostileSafe,
  'colour span + highlight': color,
  'tasks': tasks,
  'table': '| a | b |\n|---|---|\n| 1 | 2 |\n',
  'callout': '> [!warning] Tiêu đề\n> nội dung\n>\n> thêm\n',
};

describe('@tiptap/markdown spike', () => {
  it('round-trips the list database view', () => {
    const markdown = '<div data-db="Công việc" data-view="list"></div>';
    expect(sourceReason(markdown)).toBeNull();
    expect(rt(markdown)).toContain(markdown);
  });
  it('hostile.md safe subset is non-trivial', () => {
    expect(hostileSafe).toContain('**đậm**');
    expect(hostileSafe).toContain('- [ ] task chưa xong');
    expect(hostileSafe).toContain('```ts {1,3} title="a.ts"');
  });

  for (const [k, v] of Object.entries(samples)) {
    it(`${k}: idempotent`, () => {
      const a = rt(v);
      expect(rt(a)).toBe(a);
    });
    it(`${k}: no word lost`, () => {
      expect(lostWords(v, rt(v))).toEqual([]);
    });
  }

  it('colours survive as whitelisted HTML; tasks keep state', () => {
    const out = rt(color);
    expect(out).toContain('<span data-color="blue">xanh **đậm**</span>');
    expect(out).toContain('<mark data-color="yellow">nền vàng</mark>');
    expect(out).toContain('==thường==');
    expect(rt(tasks) + "\n").toBe(tasks);
  });

  // KNOWN LOSSES of raw @tiptap/markdown on hostile.md: this is why the whole file goes to source mode.
  it('whole hostile.md is lossy in the lib, and detected as source-only', () => {
    expect(lostWords(hostile, rt(hostile)).length).toBeGreaterThan(0);
    expect(sourceReason(hostile)).not.toBeNull();
    expect(rt(hostile)).not.toBe(rt(rt(hostile)));
  });
});
