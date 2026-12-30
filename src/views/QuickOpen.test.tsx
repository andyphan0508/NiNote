import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpDocs, getState, setState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import QuickOpen from './QuickOpen';

beforeAll(() => {
  // jsdom omits the native dialog methods. Focus and native modal behavior are also checked in Chromium.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

beforeEach(() => {
  localStorage.clear();
  setState({ workspace: { root: '/w', name: 'w' }, route: { name: 'doc', id: 1 } });
});

function Harness() {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)}>Open</button>
    {open && <QuickOpen onDismiss={() => setOpen(false)} />}
  </>;
}

function showQuickOpen() {
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Open' });
  trigger.focus();
  fireEvent.click(trigger);
  return { trigger, input: screen.getByRole('combobox') };
}

describe('Quick Open', () => {
  it('shows locally opened notes and restores focus on Escape without navigating', async () => {
    localStorage.setItem('ninote.recent:/w', '[9,2]');
    mockCommands({ doc_list: () => [{ id: 2, title: 'Tổng hợp', path: 'Dự án/Tổng hợp.md' }] });
    const { trigger, input } = showQuickOpen();
    expect(document.activeElement).toBe(input);
    expect((await screen.findByRole('option')).textContent).toContain('Dự án/Tổng hợp.md');
    expect(getState().route).toEqual({ name: 'doc', id: 1 });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('opens the selected note by keyboard and disambiguates matching titles by path', async () => {
    const search = vi.fn(() => [
      { kind: 'doc', id: 2, title: 'Cuộc họp', path: 'A/Họp.md', snippet: '' },
      { kind: 'doc', id: 3, title: 'Cuộc họp', path: 'B/Họp.md', snippet: '\u0002họp\u0003 nhóm' },
    ]);
    mockCommands({ doc_recent: () => [], search });
    const { input } = showQuickOpen();
    fireEvent.change(input, { target: { value: 'cuoc hop' } });
    const options = await screen.findAllByRole('option');
    expect(search).toHaveBeenCalledWith({ query: 'cuoc hop', limit: 12 });
    expect(options[0].textContent).toContain('A/Họp.md');
    expect(options[1].textContent).toContain('B/Họp.md');
    expect(options[1].querySelector('mark')?.textContent).toBe('họp');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1].id);
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(getState().route).toEqual({ name: 'doc', id: 1 });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getState().route).toEqual({ name: 'doc', id: 3 });
  });

  it('never opens a result from before the notes changed', async () => {
    mockCommands({ doc_recent: () => [], search: () => [{ kind: 'doc', id: 2, title: 'Gone', snippet: '' }] });
    const { input } = showQuickOpen();
    fireEvent.change(input, { target: { value: 'gone' } });
    await screen.findByRole('option');
    act(() => bumpDocs());
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getState().route).toEqual({ name: 'doc', id: 1 });
  });

  it('never opens a stale result while a new query is loading', async () => {
    mockCommands({ doc_recent: () => [], search: ({ query }) =>
      query === 'first' ? [{ kind: 'doc', id: 2, title: 'Old result', snippet: '' }] : [] });
    const { input } = showQuickOpen();
    fireEvent.change(input, { target: { value: 'first' } });
    await screen.findByRole('option');
    fireEvent.change(input, { target: { value: 'second' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getState().route).toEqual({ name: 'doc', id: 1 });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Không tìm thấy kết quả.'));
  });
});
