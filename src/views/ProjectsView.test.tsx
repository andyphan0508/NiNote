import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import ProjectsView from './ProjectsView';

const p = { id: 2, name: 'Alpha', description: 'd', status: 'active', createdAt: 1, updatedAt: 1 };

describe('ProjectsView', () => {
  it('tạo, archive (đủ ProjectUpdate), xoá 2 bước, click ⇒ tasks theo project', async () => {
    const calls: any[] = [];
    mockCommands({
      project_list: () => (calls.push(['list']), [p]),
      project_create: (a) => (calls.push(['create', a]), p),
      project_update: (a) => (calls.push(['update', a]), p),
      project_delete: (a) => (calls.push(['delete', a]), undefined),
    });
    render(<ProjectsView route={{ name: 'projects' }} />);
    await screen.findByText('Alpha');

    fireEvent.change(screen.getByLabelText('Tên dự án mới'), { target: { value: 'Beta' } });
    fireEvent.click(screen.getByText('Tạo'));
    await waitFor(() => expect(calls.some((c) => c[0] === 'create')).toBe(true));
    expect(calls.find((c) => c[0] === 'create')[1]).toEqual({ name: 'Beta' });

    fireEvent.click(screen.getByLabelText('Lưu trữ Alpha'));
    await waitFor(() => expect(calls.some((c) => c[0] === 'update')).toBe(true));
    expect(calls.find((c) => c[0] === 'update')[1]).toEqual({ id: 2, update: { name: 'Alpha', description: 'd', status: 'archived' } });

    fireEvent.click(screen.getByLabelText('Xoá Alpha'));
    expect(calls.some((c) => c[0] === 'delete')).toBe(false);
    fireEvent.click(screen.getByText('Xác nhận xoá Alpha'));
    await waitFor(() => expect(calls.some((c) => c[0] === 'delete')).toBe(true));

    fireEvent.click(screen.getByLabelText('Xem công việc Alpha'));
    expect(getState().route).toEqual({ name: 'tasks', projectId: 2 });
  });

  it('hiện lỗi invalid_input', async () => {
    mockCommands({
      project_list: () => [],
      project_create: () => {
        throw { code: 'invalid_input', message: 'Tên trống', diskHash: null };
      },
    });
    render(<ProjectsView route={{ name: 'projects' }} />);
    fireEvent.click(screen.getByText('Tạo'));
    expect((await screen.findByRole('alert')).textContent).toBe('Tên trống');
  });
});
