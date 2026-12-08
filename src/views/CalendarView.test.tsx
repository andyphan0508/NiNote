import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractNoteSchedules, layoutWeekBars, monthWeeks } from '../lib/schedule';
import { mockCommands } from '../test/ipc';
import CalendarView from './CalendarView';

describe('schedule helpers', () => {
  const doc = { id: 3, path: 'Alpha/Sprint.md', title: 'Sprint 1', icon: '🚀', size: 1, mtimeMs: 0 };

  it('extracts range properties and paired start/end dates from frontmatter', () => {
    const ranged = extractNoteSchedules(
      doc,
      '---\nThời gian: 2026-12-08..2026-12-12\nTrạng thái: Đang làm\n---\n# Sprint 1\n',
      'Alpha',
      '2026-12-08',
    );
    expect(ranged).toHaveLength(1);
    expect(ranged[0]).toMatchObject({ startDate: '2026-12-08', endDate: '2026-12-12', tone: 'blue', projectName: 'Alpha' });

    const paired = extractNoteSchedules(
      doc,
      '---\nBắt đầu: 2026-12-10\nKết thúc: 2026-12-15\n---\nbody\n',
      null,
      '2026-12-08',
    );
    expect(paired).toHaveLength(1);
    expect(paired[0]).toMatchObject({ startDate: '2026-12-10', endDate: '2026-12-15' });
  });

  it('packs overlapping multi-day bars into separate non-colliding lanes', () => {
    const week = monthWeeks(2026, 11)[1]; // 2026-12-07 .. 2026-12-13
    const bars = layoutWeekBars(week, [
      { id: 'a', kind: 'note', sourceId: 1, title: 'A', startDate: '2026-12-08', endDate: '2026-12-11', tone: 'blue' },
      { id: 'b', kind: 'task', sourceId: 2, title: 'B', startDate: '2026-12-09', endDate: '2026-12-09', tone: 'indigo' },
    ]);
    expect(bars).toHaveLength(2);
    expect(bars[0]).toMatchObject({ colStart: 1, colSpan: 4, lane: 0 });
    expect(bars[1]).toMatchObject({ colStart: 2, colSpan: 1, lane: 1 });
  });
});

describe('CalendarView', () => {
  beforeEach(() => {
    localStorage.setItem('ninote.editor.mode', 'source');
  });

  it('maps tasks with deadlines and ranged notes onto both Month and Timeline views, and creates new range schedules', async () => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const docCreate = vi.fn(() => ({ id: 9, path: 'Họp quý.md', title: 'Họp quý', size: 1, mtimeMs: 0 }));

    mockCommands({
      project_list: () => [{ id: 1, name: 'Alpha', description: '', status: 'active', folder: 'Alpha', createdAt: 0, updatedAt: 0 }],
      task_list: () => [
        { id: 10, projectId: 1, docId: null, title: 'Nộp báo cáo', notes: '', status: 'doing', priority: 2, dueDate: `${ym}-10`, completedAt: null, createdAt: 0, updatedAt: 0 },
      ],
      doc_list: () => [
        { id: 5, path: 'Alpha/Kế hoạch.md', title: 'Kế hoạch ra mắt', icon: '📅', size: 1, mtimeMs: 0 },
      ],
      doc_read: () => ({
        meta: { id: 5, path: 'Alpha/Kế hoạch.md', title: 'Kế hoạch ra mắt', icon: '📅', size: 1, mtimeMs: 0 },
        content: `---\nThời gian: ${ym}-05..${ym}-09\n---\n# Kế hoạch ra mắt\n`,
        hash: 'h1',
      }),
      doc_create: docCreate,
    });

    render(<CalendarView route={{ name: 'calendar' }} />);
    expect(await screen.findByText('Nộp báo cáo')).toBeTruthy();
    expect((await screen.findAllByText('Kế hoạch ra mắt')).length).toBeGreaterThan(0);

    // Switch to Timeline view
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
    expect(screen.getByLabelText('Dòng thời gian')).toBeTruthy();
    expect(screen.getAllByText('Kế hoạch ra mắt').length).toBeGreaterThan(0);

    // Quick-create a ranged schedule
    fireEvent.click(screen.getByRole('button', { name: /Đặt lịch/ }));
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Họp quý' } });
    fireEvent.change(screen.getByLabelText('Ngày bắt đầu'), { target: { value: `${ym}-12` } });
    fireEvent.change(screen.getByLabelText('Ngày kết thúc'), { target: { value: `${ym}-15` } });
    fireEvent.click(screen.getByText('Lưu vào lịch'));
    await waitFor(() => expect(docCreate).toHaveBeenCalledWith(expect.objectContaining({
      path: 'Họp quý.md',
      content: expect.stringContaining(`Thời gian: ${ym}-12..${ym}-15`),
    })));
  });
});
