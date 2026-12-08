import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCommands } from '../test/ipc';
import type { Task } from '../lib/types';
import { getState } from '../lib/store';
import DashboardView, { ago, bucketOf, localDay } from './DashboardView';

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return localDay(d); };
const task = (id: number, title: string, dueDate: string | null, extra: Partial<Task> = {}): Task => ({
  id, title, dueDate, projectId: 1, docId: null, notes: '', status: 'todo', priority: 0, completedAt: null, createdAt: 0, updatedAt: 0, ...extra,
});
const project = { id: 1, name: 'Alpha', description: '', status: 'active' as const, folder: 'Alpha', createdAt: 0, updatedAt: 0 };

describe('DashboardView', () => {
  it('localDay uses local calendar date', () => {
    expect(localDay(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });

  it('buckets by due date', () => {
    expect(bucketOf(null, '2026-01-10', '2026-01-17')).toBe('none');
    expect(bucketOf('2026-01-09', '2026-01-10', '2026-01-17')).toBe('overdue');
    expect(bucketOf('2026-01-10', '2026-01-10', '2026-01-17')).toBe('today');
    expect(bucketOf('2026-01-17', '2026-01-10', '2026-01-17')).toBe('week');
    expect(bucketOf('2026-01-18', '2026-01-10', '2026-01-17')).toBe('later');
  });

  it('groups open tasks, hides done, counts per project, advances status', async () => {
    const update = vi.fn(() => ({}));
    mockCommands({
      task_list: () => [
        task(1, 'Trễ hạn', day(-2)),
        task(2, 'Làm hôm nay', day(0), { status: 'doing' }),
        task(3, 'Không hạn', null, { projectId: null }),
        task(4, 'Đã xong', day(-1), { status: 'done' }),
      ],
      project_list: () => [project],
      task_update: update,
      doc_recent: () => [],
    });
    render(<DashboardView />);
    expect((await screen.findAllByText('Trễ hạn')).length).toBe(2); // bucket + reminder strip
    expect(screen.queryByText('Đã xong')).toBeNull();
    expect(screen.getByRole('region', { name: 'Quá hạn' }).textContent).toContain('Trễ hạn');
    expect(screen.getByRole('region', { name: 'Hôm nay' }).textContent).toContain('Làm hôm nay');
    expect(screen.getByRole('region', { name: 'Chưa có hạn' }).textContent).toContain('Không hạn');
    expect(screen.getByRole('list', { name: 'Tồn đọng theo dự án' }).textContent).toContain('2 việc · 1 đang làm · 1 quá hạn');
    fireEvent.click(screen.getByLabelText('Chuyển trạng thái Trễ hạn'));
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: 1, update: expect.objectContaining({ status: 'doing' }) })));
  });

  it('note deadlines join the buckets and the reminder strip; "Tạo báo cáo" saves a report note', async () => {
    const create = vi.fn((a: { path: string }) => ({ id: 9, path: a.path, title: 'r', size: 1, mtimeMs: 0 }));
    const meta = (id: number, title: string) => ({ id, path: `Alpha/${title}.md`, title, icon: null, size: 1, mtimeMs: 0 });
    mockCommands({
      task_list: () => [task(1, 'Trễ hạn', day(-2))],
      project_list: () => [project],
      doc_recent: () => [],
      doc_heads: () => [
        { meta: meta(5, 'Hợp đồng'), head: `---\nHạn: ${day(0)}\nTrạng thái: Đang làm\n---` },
        { meta: meta(6, 'Đã ký'), head: `---\nHạn: ${day(0)}\nTrạng thái: Hoàn thành\n---` },
        { meta: meta(7, 'Nhật ký'), head: `---\nNgày tạo: ${day(-3)}\n---` },
      ],
      doc_list: () => [{ ...meta(8, 'x'), path: `Báo cáo công việc ${day(0)}.md` }],
      doc_create: create,
    });
    render(<DashboardView />);
    const today = await screen.findByRole('region', { name: 'Hôm nay' });
    expect(today.textContent).toContain('Hợp đồng');
    expect(document.body.textContent).not.toContain('Đã ký');
    expect(document.body.textContent).not.toContain('Nhật ký');
    expect(screen.getByRole('complementary', { name: 'Nhắc hạn' }).textContent).toContain('1 quá hạn · 1 đến hạn hôm nay');
    fireEvent.click(screen.getByText('Tạo báo cáo'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const arg = (create.mock.calls[0] as unknown as [{ path: string; content: string }])[0];
    expect(arg.path).toBe(`Báo cáo công việc ${day(0)} 2.md`);
    expect(arg.content).toContain('## Quá hạn (1)\n\n- [ ] Trễ hạn — Alpha · hạn');
    expect(arg.content).toContain('| Alpha | 2 | 1 | 1 |');
    expect(getState().route).toEqual({ name: 'doc', id: 9 });
  });

  it('empty state', async () => {
    mockCommands({ task_list: () => [], project_list: () => [], doc_recent: () => [] });
    render(<DashboardView />);
    expect(await screen.findByText('Không còn việc tồn đọng.')).toBeTruthy();
  });

  it('relative time', () => {
    const now = Date.UTC(2026, 0, 10, 12);
    expect(ago(now - 20_000, now)).toBe('vừa xong');
    expect(ago(now - 5 * 60_000, now)).toBe('5 phút trước');
    expect(ago(now - 3 * 3600_000, now)).toBe('3 giờ trước');
  });

  it('recent note cards show snippet + project and open the note', async () => {
    mockCommands({
      task_list: () => [],
      project_list: () => [project],
      doc_recent: ({ limit }: { limit: number }) => (limit === 8 ? [
        { meta: { id: 7, path: 'Alpha/Kế hoạch.md', title: 'Kế hoạch', size: 1, mtimeMs: Date.now() }, snippet: 'Nội dung xem trước' },
      ] : []),
    });
    render(<DashboardView />);
    const card = await screen.findByRole('button', { name: /Kế hoạch/ });
    expect(card.textContent).toContain('Nội dung xem trước');
    expect(card.textContent).toContain('Alpha');
    fireEvent.click(card);
    expect(getState().route).toEqual({ name: 'doc', id: 7 });
  });
});
