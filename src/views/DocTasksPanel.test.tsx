import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockCommands } from '../test/ipc';
import DocTasksPanel from './DocTasksPanel';

describe('DocTasksPanel', () => {
  it('liệt kê task theo docId, thêm task với docId rồi refetch', async () => {
    const calls: any[] = [];
    mockCommands({
      task_list: (a) => (calls.push(['list', a]), []),
      task_create: (a) => (calls.push(['create', a]), {}),
    });
    render(<DocTasksPanel docId={9} />);
    await waitFor(() => expect(calls[0]).toEqual(['list', { filter: { docId: 9 } }]));
    fireEvent.change(screen.getByLabelText('Công việc mới cho note'), { target: { value: 'Việc A' } });
    fireEvent.click(screen.getByText('Thêm'));
    await waitFor(() => expect(calls.filter((c) => c[0] === 'list').length).toBe(2));
    expect(calls.find((c) => c[0] === 'create')[1]).toEqual({ input: { title: 'Việc A', docId: 9 } });
  });

  it('hiện lỗi invalid_input', async () => {
    mockCommands({
      task_list: () => [],
      task_create: () => {
        throw { code: 'invalid_input', message: 'Tiêu đề trống', diskHash: null };
      },
    });
    render(<DocTasksPanel docId={9} />);
    fireEvent.click(screen.getByText('Thêm'));
    expect((await screen.findByRole('alert')).textContent).toBe('Tiêu đề trống');
  });
});
