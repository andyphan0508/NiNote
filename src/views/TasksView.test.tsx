import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockCommands } from '../test/ipc';
import type { Task } from '../lib/types';
import TasksView from './TasksView';

const task: Task = {
  id: 7, projectId: 2, docId: null, title: 'Viết báo cáo', notes: 'n', status: 'todo', priority: 1,
  dueDate: null, completedAt: null, createdAt: 1, updatedAt: 1,
};
const projects = [{ id: 2, name: 'Alpha', description: '', status: 'active', createdAt: 1, updatedAt: 1 }];
const docs = [{ id: 5, path: 'a.md', title: 'Ghi chú A', size: 1, mtimeMs: 1 }];

describe('TasksView', () => {
  it('lọc theo projectId và gửi đủ TaskUpdate khi sửa', async () => {
    const calls: any[] = [];
    mockCommands({
      project_list: () => projects,
      doc_list: () => docs,
      task_list: (a) => (calls.push(['list', a]), [task]),
      task_update: (a) => (calls.push(['update', a]), { ...task, ...a.update }),
    });
    render(<TasksView route={{ name: 'tasks', projectId: 2 }} />);
    await screen.findByText('Viết báo cáo');
    expect(calls[0][1]).toEqual({ filter: { projectId: 2 } });

    fireEvent.click(screen.getByLabelText('Sửa Viết báo cáo'));
    fireEvent.change(screen.getByLabelText('Hạn'), { target: { value: '2026-05-01' } });
    fireEvent.change(screen.getByLabelText('Ưu tiên'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: '5' } });
    fireEvent.click(screen.getByText('Lưu'));
    await waitFor(() => expect(calls.some((c) => c[0] === 'update')).toBe(true));
    expect(calls.find((c) => c[0] === 'update')[1]).toEqual({
      id: 7,
      update: { title: 'Viết báo cáo', notes: 'n', status: 'todo', priority: 3, projectId: 2, docId: 5, dueDate: '2026-05-01' },
    });
    await waitFor(() => expect(calls.filter((c) => c[0] === 'list').length).toBeGreaterThan(1));
  });

  it('đổi status một click và hiện lỗi invalid_input khi thêm', async () => {
    const updates: any[] = [];
    mockCommands({
      project_list: () => [],
      doc_list: () => [],
      task_list: () => [task],
      task_update: (a) => (updates.push(a), task),
      task_create: () => {
        throw { code: 'invalid_input', message: 'Tiêu đề trống', diskHash: null };
      },
    });
    render(<TasksView route={{ name: 'tasks' }} />);
    fireEvent.click(await screen.findByLabelText('Đổi trạng thái Viết báo cáo'));
    await waitFor(() => expect(updates[0].update.status).toBe('doing'));
    fireEvent.click(screen.getByText('Thêm'));
    expect((await screen.findByRole('alert')).textContent).toBe('Tiêu đề trống');
  });
});
