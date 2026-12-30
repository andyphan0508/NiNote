import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getState, setState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import { CreateMenu, newNoteHere } from '../App';

describe('quick create', () => {
  it('⌘N / "Ghi chú mới" creates the note next to the one being viewed', async () => {
    const create = vi.fn((a: { path: string }) => ({ id: 7, path: a.path, title: 'Không tiêu đề', icon: null, size: 0, mtimeMs: 0 }));
    mockCommands({ doc_list: () => [{ id: 3, path: 'Dự án/Kế hoạch.md', title: 'Kế hoạch', icon: null, size: 1, mtimeMs: 0 }], doc_create: create });
    setState({ workspace: { root: '/ws', name: 'ws' } as never, route: { name: 'doc', id: 3 } });
    newNoteHere();
    await waitFor(() => expect(getState().route).toEqual({ name: 'doc', id: 7, focusTitle: true }));
    expect(create).toHaveBeenCalledWith({ path: 'Dự án/Không tiêu đề.md', content: '' });

    render(<CreateMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(screen.getByRole('menu', { name: 'Tạo mới' }).textContent).toContain('Bảng databaseCtrl+Shift+N');
  });
});
