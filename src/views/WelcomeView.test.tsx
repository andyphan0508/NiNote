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
  setState({ workspace: null });
  vi.restoreAllMocks();
});

describe('WelcomeView', () => {
  it('create sets workspace', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    const calls: unknown[] = [];
    mockCommands({ workspace_recent: () => [], workspace_create: (a) => (calls.push(a), ws) });
    view();
    fireEvent.click(screen.getByText('Tạo workspace'));
    await waitFor(() => expect(getState().workspace).toEqual(ws));
    expect(calls).toEqual([{ path: '/w' }]);
  });

  it('already_exists offers open', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    mockCommands({
      workspace_recent: () => [],
      workspace_create: () => { throw err('already_exists'); },
      workspace_open: () => ws,
    });
    view();
    fireEvent.click(screen.getByText('Tạo workspace'));
    fireEvent.click(await screen.findByText('Mở'));
    await waitFor(() => expect(getState().workspace).toEqual(ws));
  });

  it('open not_found offers init', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue('/w');
    const create = vi.fn(() => ws);
    mockCommands({
      workspace_recent: () => [],
      workspace_open: () => { throw err('not_found'); },
      workspace_create: create,
    });
    view();
    fireEvent.click(screen.getByText('Mở workspace'));
    fireEvent.click(await screen.findByText('Khởi tạo ở đây'));
    await waitFor(() => expect(getState().workspace).toEqual(ws));
    expect(create).toHaveBeenCalledWith({ path: '/w' });
  });

  it('missing recent is disabled', async () => {
    mockCommands({
      workspace_recent: () => [
        { root: '/a', name: 'A', lastOpenedMs: 1, exists: true },
        { root: '/b', name: 'B', lastOpenedMs: 0, exists: false },
      ],
    });
    view();
    expect(((await screen.findByRole('button', { name: 'B' })) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'A' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('cancelled picker calls nothing', async () => {
    vi.spyOn(ipc, 'pickFolder').mockResolvedValue(null);
    const create = vi.fn();
    mockCommands({ workspace_recent: () => [], workspace_create: create, workspace_open: create });
    view();
    fireEvent.click(screen.getByText('Tạo workspace'));
    fireEvent.click(screen.getByText('Mở workspace'));
    await new Promise((r) => setTimeout(r, 20));
    expect(create).not.toHaveBeenCalled();
  });
});
