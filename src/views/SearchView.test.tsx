import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import SearchView from './SearchView';

const route = (q?: string) => ({ name: 'search' as const, q });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('SearchView', () => {
  it('debounces rapid typing into one call', async () => {
    const search = vi.fn(() => []);
    mockCommands({ search });
    render(<SearchView route={route()} />);
    const input = screen.getByRole('searchbox');
    for (const v of ['a', 'ab', 'abc']) fireEvent.change(input, { target: { value: v } });
    await tick(200);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith({ query: 'abc', limit: 50 });
  });

  it('renders marks, treats html as text, navigates', async () => {
    mockCommands({
      search: () => [
        { kind: 'doc', id: 7, title: 'T', snippet: 'x \u0002hit\u0003 <script>y</script>' },
        { kind: 'task', id: 2, title: 'Việc', snippet: '\u0002a\u0003' },
      ],
    });
    const { container } = render(<SearchView route={route('hit')} />);
    await tick(200);
    expect(container.querySelector('mark')!.textContent).toBe('hit');
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>y</script>');
    fireEvent.click(screen.getByText(/T$/));
    expect(getState().route).toEqual({ name: 'doc', id: 7 });
    fireEvent.click(screen.getByText(/Việc/));
    expect(getState().route).toEqual({ name: 'tasks', taskId: 2 });
  });

  it('empty query makes no call; error is shown', async () => {
    const search = vi.fn(() => { throw { code: 'internal', message: 'boom', diskHash: null }; });
    mockCommands({ search });
    render(<SearchView route={route()} />);
    await tick(300);
    expect(search).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'z' } });
    await tick(200);
    expect(screen.getByRole('alert').textContent).toContain('boom');
  });
});
