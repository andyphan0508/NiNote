import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as ipc from '../lib/ipc';
import { getState, setState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import WelcomeView from './WelcomeView';

const ws = { root: '/w', name: 'w' };
const err = (code: string) => ({ code, message: code, diskHash: null });
const view = () => render(<WelcomeView route={{ name: 'welcome' }} />);

beforeEach(() => {
  setState({ workspace: null, route: { name: 'welcome' } });
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('WelcomeView', () => {
  it('confirms the folder, then opens the first blank note ready to name', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    const calls: unknown[] = [];
    const create = vi.fn((a) => (calls.push(a), ws));
    mockCommands({
      workspace_recent: () => [], workspace_preview: () => 0, workspace_create: create,
      doc_create: () => ({ id: 7 }),
    });
    view();
    fireEvent.click(screen.getByText('Tạo sổ ghi chú'));
    const confirm = await screen.findByText('Tạo sổ tại đây');
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(getState().workspace).toEqual(ws));
    expect(calls).toEqual([{ path: '/w' }]);
    expect(getState().route).toEqual({ name: 'doc', id: 7, focusTitle: true });
  });

  it('already_exists offers open', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    mockCommands({
      workspace_recent: () => [],
      workspace_preview: () => 2,
      workspace_create: () => { throw err('already_exists'); },
      workspace_open: () => ws,
    });
    view();
    fireEvent.click(screen.getByText('Tạo sổ ghi chú'));
    fireEvent.click(await screen.findByText('Tạo sổ tại đây'));
    fireEvent.click(await screen.findByText('Mở sổ ghi chú'));
    await waitFor(() => expect(getState().workspace).toEqual(ws));
  });

  it('previews an existing Markdown folder before creating its metadata', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    const create = vi.fn(() => ws);
    mockCommands({
      workspace_recent: () => [],
      workspace_open: () => { throw err('not_found'); },
      workspace_preview: () => 5,
      workspace_create: create,
    });
    view();
    fireEvent.click(screen.getByText('Mở thư mục có sẵn'));
    expect(await screen.findByText(/Tìm thấy 5 tệp Markdown/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Mở thư mục này'));
    await waitFor(() => expect(getState().workspace).toEqual(ws));
    expect(create).toHaveBeenCalledWith({ path: '/w' });
    expect(getState().route).toEqual({ name: 'dashboard' });
  });

  it('locates a missing notebook without reopening its previous path', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/moved');
    const open = vi.fn(() => ({ ...ws, root: '/moved' }));
    mockCommands({
      workspace_recent: () => [
        { root: '/a', name: 'A', lastOpenedMs: 1, exists: true },
        { root: '/b', name: 'B', lastOpenedMs: 0, exists: false },
      ],
      workspace_open: open,
    });
    view();
    expect(((await screen.findByRole('button', { name: 'A' })) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Tìm lại sổ B' }));
    await waitFor(() => expect(getState().workspace?.root).toBe('/moved'));
    expect(open).toHaveBeenCalledExactlyOnceWith({ path: '/moved' });
  });

  it('reopens the latest existing note, skipping a deleted recent entry', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    localStorage.setItem('ninote.recent:/w', '[99,7]');
    mockCommands({ workspace_recent: () => [], workspace_open: () => ws, doc_list: () => [{ id: 7 }] });
    view();
    fireEvent.click(screen.getByText('Mở thư mục có sẵn'));
    await waitFor(() => expect(getState().route).toEqual({ name: 'doc', id: 7 }));
  });

  it('cancelled picker calls nothing', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue(null);
    const create = vi.fn();
    mockCommands({ workspace_recent: () => [], workspace_create: create, workspace_open: create });
    view();
    const button = screen.getByRole('button', { name: 'Tạo sổ ghi chú' }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(create).not.toHaveBeenCalled();
  });
});
