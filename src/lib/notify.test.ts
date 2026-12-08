import { beforeEach, describe, expect, it } from 'vitest';
import { mockCommands } from '../test/ipc';
import { clearNotices, getNotices, markRead, remindDue, synced } from './notify';
import { setState } from './store';

const task = (id: number, title: string, dueDate: string | null) => ({
  id, title, dueDate, projectId: null, docId: null, notes: '', status: 'todo', priority: 0, completedAt: null, createdAt: 0, updatedAt: 0,
});

beforeEach(() => {
  localStorage.clear();
  clearNotices();
  setState({ workspace: { root: '/ws', name: 'ws' } as never });
});

describe('notices', () => {
  it('announces overdue / today / tomorrow work once per day, not later work', async () => {
    mockCommands({
      task_list: () => [task(1, 'Trễ', '2026-03-09'), task(2, 'Nay', '2026-03-10'), task(3, 'Mai', '2026-03-11'), task(4, 'Sau', '2026-03-20')],
      project_list: () => [],
      doc_heads: () => [{ meta: { id: 5, path: 'n.md', title: 'Hợp đồng', icon: null, size: 1, mtimeMs: 0 }, head: '---\nHạn: 2026-03-10\n---' }],
    });
    const now = new Date(2026, 2, 10, 9);
    expect(await remindDue(now)).toBe('1 quá hạn · 2 đến hạn hôm nay · 1 đến hạn ngày mai: Trễ, Nay, Mai…');
    expect(getNotices().unread).toBe(1);
    expect(await remindDue(now)).toBeNull(); // already announced today
    expect(await remindDue(new Date(2026, 2, 11, 9))).toContain('3 quá hạn · 1 đến hạn hôm nay'); // a new day announces again
    markRead();
    expect(getNotices().unread).toBe(0);
  });

  it('disk sync: records the time, a notice only when something came in', () => {
    synced({ created: [], changed: [], removed: [], renamed: [] });
    expect(getNotices().lastSync).not.toBeNull();
    expect(getNotices().list).toHaveLength(0);
    synced({ created: [1], changed: [2, 3], removed: [], renamed: [] });
    expect(getNotices().list[0].text).toBe('Đồng bộ từ ổ đĩa: 1 ghi chú mới, 2 ghi chú thay đổi');
  });
});
