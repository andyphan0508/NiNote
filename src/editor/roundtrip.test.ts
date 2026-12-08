import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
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
const variants: Record<string, string> = {
  LF: lf,
  CRLF: lf.replace(/\n/g, '\r\n') + '\r\n',
  mixed: lf.replace(/\n/g, (_m, i: number) => (i > 200 && i < 400 ? '\r\n' : '\n')) + '\r',
  BOM: '﻿' + lf,
};
const mount = (v: string, spy = vi.fn()) => {
  const div = document.createElement('div');
  document.body.append(div);
  const ed = createEditor(div, v, spy);
  return { ed, div, spy };
};

describe('roundtrip', () => {
  it('fixture invariants', () => {
    expect(lf).toContain('{++critic++}.  \n');
    expect(lf).toContain('đây:   \n');
    expect(lf).toContain('= 1;   \n');
    expect(lf).toContain('.\\\n');
    expect(lf.startsWith('---\n')).toBe(true);
    expect(lf.endsWith('\n')).toBe(false);
  });

  it('load→serialize is byte-exact (LF/CRLF/mixed/BOM)', () => {
    for (const v of Object.values(variants)) {
      const { ed } = mount(v);
      expect(ed.getContent()).toBe(v);
      ed.destroy();
    }
  });

  it('cursor sweep with live preview keeps bytes', () => {
    for (const v of Object.values(variants)) {
      const { ed, spy } = mount(v);
      for (let p = 0; p <= ed.view.state.doc.length; p += 97) {
        ed.view.dispatch({ selection: { anchor: p } });
        expect(ed.getContent()).toBe(v);
      }
      expect(spy).not.toHaveBeenCalled();
      ed.destroy();
    }
  });

  it('toggle task checkbox changes only marker char', () => {
    for (const v of Object.values(variants)) {
      const { ed, spy } = mount(v);
      const box = checkboxes(ed)[0];
      box.click();
      const after = ed.getContent();
      expect(after.length).toBe(v.length);
      const diffs = Array.from({ length: v.length }, (_, i) => v[i] !== after[i]).filter(Boolean);
      expect(diffs).toHaveLength(1);
      expect(after.replace('- [x] task chưa xong', '- [ ] task chưa xong')).toBe(v);
      checkboxes(ed)[0].click();
      expect(ed.getContent()).toBe(v);
      expect(spy).toHaveBeenCalledTimes(2);
      ed.destroy();
    }
  });

  it('setContent does not fire onChange', () => {
    const { ed, spy } = mount('a');
    ed.setContent(variants.CRLF);
    expect(ed.getContent()).toBe(variants.CRLF);
    expect(spy).not.toHaveBeenCalled();
    ed.destroy();
  });
});
