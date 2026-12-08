import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockCommands } from '../test/ipc';
import { createAutosaver, type SaveState } from './autosave';

const meta = { id: 1, path: 'a.md', title: 'a', size: 0, mtimeMs: 0 };
const conflict = { code: 'conflict', message: 'x', diskHash: 'd' };

function setup(save: (a: any) => unknown) {
  const calls: any[] = [];
  const states: SaveState[] = [];
  mockCommands({ doc_save: (a) => (calls.push(a), save(a)) });
  const s = createAutosaver({ docId: 1, baseHash: 'h0', onState: (st) => states.push(st) });
  return { calls, states, s };
}
const ok = (a: any) => ({ meta, hash: 'h:' + a.content });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('autosave', () => {
  it('debounce coalesces to one save', async () => {
    const { calls, s } = setup(ok);
    s.change('a');
    await vi.advanceTimersByTimeAsync(500);
    s.change('ab');
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(calls).toEqual([{ id: 1, content: 'ab', baseHash: 'h0' }]);
    expect(s.state).toBe('clean');
  });

  it('flush saves immediately', async () => {
    const { calls, s } = setup(ok);
    s.change('a');
    await s.flush();
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
  });

  it('no change no save', async () => {
    const { calls, s } = setup(ok);
    await s.flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(0);
  });

  it('single in-flight, follow-up uses new base hash', async () => {
    let release!: () => void;
    let first = true;
    const { calls, s } = setup((a) => {
      if (first) {
        first = false;
        return new Promise((r) => (release = () => r(ok(a))));
      }
      return ok(a);
    });
    s.change('a');
    await vi.advanceTimersByTimeAsync(800);
    s.change('ab');
    await vi.advanceTimersByTimeAsync(800); // timer fires while the first save is in flight
    expect(calls).toHaveLength(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
    await s.flush();
    expect(calls.map((c) => [c.content, c.baseHash])).toEqual([['a', 'h0'], ['ab', 'h:a']]);
    expect(s.state).toBe('clean');
  });

  it('conflict stops autosave', async () => {
    const { calls, s } = setup(() => {
      throw conflict;
    });
    s.change('a');
    await vi.advanceTimersByTimeAsync(800);
    expect(s.state).toBe('conflict');
    s.change('ab');
    await vi.advanceTimersByTimeAsync(2000);
    await s.flush();
    expect(calls).toHaveLength(1);
    expect(s.state).toBe('conflict');
  });

  it('keepMine sends baseHash null', async () => {
    let n = 0;
    const { calls, s } = setup((a) => {
      if (n++ === 0) throw conflict;
      return ok(a);
    });
    s.change('a');
    await vi.advanceTimersByTimeAsync(800);
    await s.keepMine();
    expect(calls[1]).toEqual({ id: 1, content: 'a', baseHash: null });
    expect(s.state).toBe('clean');
  });

  it('rebase returns to clean', async () => {
    const { calls, s } = setup((a) => {
      if (calls.length === 1) throw conflict;
      return ok(a);
    });
    s.change('a');
    await vi.advanceTimersByTimeAsync(800);
    s.rebase('h9');
    expect(s.state).toBe('clean');
    s.change('b');
    await vi.advanceTimersByTimeAsync(800);
    expect(calls[1]).toEqual({ id: 1, content: 'b', baseHash: 'h9' });
  });

  it('error then retry on next change', async () => {
    let n = 0;
    const { calls, s } = setup((a) => {
      if (n++ === 0) throw { code: 'io', message: 'disk', diskHash: null };
      return ok(a);
    });
    s.change('a');
    await vi.advanceTimersByTimeAsync(800);
    expect(s.state).toBe('error');
    s.change('ab');
    await vi.advanceTimersByTimeAsync(800);
    expect(calls).toHaveLength(2);
    expect(calls[1].content).toBe('ab');
    expect(s.state).toBe('clean');
  });
});
