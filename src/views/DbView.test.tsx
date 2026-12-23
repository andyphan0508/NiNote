import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpDocs, getState, setState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import DbView, { dbFolder } from './DbView';

const m = (id: number, title: string) => ({ id, path: `p/Việc/${title}.md`, title, icon: null, size: 1, mtimeMs: 0 });
let files: Record<number, string>;
let calls: Array<[string, any]>;

function mock() {
  mockCommands({
    doc_folder: (a) => (calls.push(['doc_folder', a]), Object.entries(files).map(([id, c]) => ({
      meta: m(Number(id), id === '1' ? 'Gửi báo cáo' : id === '2' ? 'Họp khách' : 'Không tiêu đề'),
      head: /^---\n[\s\S]*?\n---/.exec(c)?.[0] ?? '',
    }))),
    doc_read: (a) => ({ meta: m(a.id, 'x'), content: files[a.id], hash: 'h' + a.id }),
    doc_save: (a) => (calls.push(['doc_save', a]), (files[a.id] = a.content), { meta: m(a.id, 'x'), hash: 'h' }),
    doc_create: (a) => (calls.push(['doc_create', a]), (files[3] = a.content), m(3, 'Không tiêu đề')),
    doc_rename: (a) => (calls.push(['doc_rename', a]), m(a.id, 'y')),
  });
}

beforeEach(() => {
  calls = [];
  files = {
    1: '---\nTrạng thái: Đang làm\nHạn: 2026-12-31\n---\nthân 1\n',
    2: '---\nTrạng thái: Chưa bắt đầu\nTags: [khách]\n---\n# Họp khách\n',
  };
  setState({ route: { name: 'welcome' } });
});

describe('DbView', () => {
  it('filters by a specific property and switches to a list view', async () => {
    mock();
    const set = vi.fn();
    const view = render(<DbView attrs={{ folder: 'Việc', view: 'table' }} set={set} notePath={() => 'p/K.md'} />);
    await screen.findByLabelText('Tên Gửi báo cáo');
    fireEvent.change(screen.getByLabelText('Thuộc tính cần lọc'), { target: { value: 'Trạng thái' } });
    fireEvent.change(screen.getByLabelText('Giá trị cần lọc'), { target: { value: 'dang lam' } });
    expect(screen.getByLabelText('Tên Gửi báo cáo')).toBeTruthy();
    expect(screen.queryByLabelText('Tên Họp khách')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Danh sách' }));
    expect(set).toHaveBeenCalledWith({ view: 'list' });
    view.rerender(<DbView attrs={{ folder: 'Việc', view: 'list' }} set={set} notePath={() => 'p/K.md'} />);
    expect(screen.getByLabelText('Tên Gửi báo cáo')).toBeTruthy();
    expect(screen.queryByLabelText('Tên Họp khách')).toBeNull();
  });

  it('clears the typed value when the filtered column changes', async () => {
    mock();
    render(<DbView attrs={{ folder: 'Việc', view: 'table' }} set={vi.fn()} notePath={() => 'p/K.md'} />);
    await screen.findByLabelText('Tên Gửi báo cáo');
    fireEvent.change(screen.getByLabelText('Thuộc tính cần lọc'), { target: { value: 'Trạng thái' } });
    fireEvent.change(screen.getByLabelText('Giá trị cần lọc'), { target: { value: 'dang lam' } });
    fireEvent.change(screen.getByLabelText('Thuộc tính cần lọc'), { target: { value: 'Tags' } });
    expect((screen.getByLabelText('Giá trị cần lọc') as HTMLInputElement).value).toBe('');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('drops the property filter when its column disappears', async () => {
    mock();
    const view = render(<DbView attrs={{ folder: 'Việc', view: 'table' }} set={vi.fn()} notePath={() => 'p/K.md'} />);
    await screen.findByLabelText('Tên Gửi báo cáo');
    fireEvent.change(screen.getByLabelText('Thuộc tính cần lọc'), { target: { value: 'Tags' } });
    fireEvent.change(screen.getByLabelText('Giá trị cần lọc'), { target: { value: 'khach' } });
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    files[2] = '---\nTrạng thái: Chưa bắt đầu\n---\n';
    act(() => bumpDocs());
    await waitFor(() => expect(document.querySelectorAll('tbody tr')).toHaveLength(2));
    view.unmount();
  });

  it('folder is relative to the note, never escapes it', () => {
    expect(dbFolder('p/Kế hoạch.md', 'Việc')).toBe('p/Việc');
    expect(dbFolder('root.md', '../a/b:c')).toBe('a/b-c');
  });

  it('table: columns from properties, cell edits write the row note, filter + sort, new row, rename', async () => {
    mock();
    const set = vi.fn();
    render(<DbView attrs={{ folder: 'Việc', view: 'table' }} set={set} notePath={() => 'p/Kế hoạch.md'} />);
    await screen.findByLabelText('Tên Gửi báo cáo');
    expect(calls[0]).toEqual(['doc_folder', { folder: 'p/Việc' }]);
    expect([...document.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['AaTên', '◔Trạng thái', '▦Hạn', '#Tags', expect.any(String)]);

    fireEvent.change(screen.getByLabelText('Giá trị Trạng thái của Họp khách'), { target: { value: 'Hoàn thành' } });
    await waitFor(() => expect(files[2]).toBe('---\nTrạng thái: Hoàn thành\nTags: [khách]\n---\n# Họp khách\n'));
    // a column a row lacks: editing adds the key to that note only
    fireEvent.change(screen.getByLabelText('Giá trị Hạn của Họp khách'), { target: { value: '2027-01-05' } });
    await waitFor(() => expect(files[2]).toContain('Hạn: 2027-01-05'));
    expect(files[1]).toContain('Hạn: 2026-12-31');

    fireEvent.change(screen.getByLabelText('Lọc database'), { target: { value: 'khach' } });
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Lọc database'), { target: { value: '' } });
    const names = () => [...document.querySelectorAll<HTMLInputElement>('.db-title-input')].map((i) => i.value);
    fireEvent.click(screen.getByLabelText('Sắp xếp theo Tên'));
    expect(names()).toEqual(['Gửi báo cáo', 'Họp khách']);
    fireEvent.click(screen.getByLabelText('Sắp xếp theo Tên'));
    expect(names()).toEqual(['Họp khách', 'Gửi báo cáo']);

    fireEvent.click(screen.getByText('Mới'));
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_create')?.[1]).toEqual({
      path: 'p/Việc/Không tiêu đề.md', content: '---\nTrạng thái: Chưa bắt đầu\nHạn:\nTags: []\n---\n',
    }));

    const t = screen.getByLabelText('Tên Gửi báo cáo');
    fireEvent.change(t, { target: { value: 'Gửi báo cáo / quý' } });
    fireEvent.blur(t);
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_rename')?.[1]).toEqual({ id: 1, newPath: 'p/Việc/Gửi báo cáo - quý.md' }));

    fireEvent.click(screen.getByLabelText('Mở Họp khách'));
    const peek = await screen.findByRole('dialog', { name: 'Xem ghi chú trong bảng' });
    expect(peek).toBeTruthy();
    fireEvent.click(within(peek).getByText('Mở toàn trang'));
    await waitFor(() => expect(getState().route).toEqual({ name: 'doc', id: 2 }));
  });

  it('board: groups by status, drop moves a card, column "Mới" presets the status', async () => {
    mock();
    render(<DbView attrs={{ folder: 'Việc', view: 'board' }} set={() => {}} notePath={() => 'p/K.md'} />);
    const doing = await screen.findByRole('region', { name: 'Đang làm' });
    expect(within(doing).getByLabelText('Tên Gửi báo cáo')).toBeTruthy();
    const done = screen.getByRole('region', { name: 'Hoàn thành' });
    const card = within(screen.getByRole('region', { name: 'Chưa bắt đầu' })).getByLabelText('Tên Họp khách').closest('article')!;
    const data = new Map<string, string>();
    const dt = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? '' };
    fireEvent(card, Object.assign(createEvent.dragStart(card), { dataTransfer: dt }));
    fireEvent(done, Object.assign(createEvent.drop(done), { dataTransfer: dt }));
    await waitFor(() => expect(files[2]).toContain('Trạng thái: Hoàn thành'));
    fireEvent.click(within(done).getByText('Mới'));
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_create')?.[1].content).toContain('Trạng thái: Hoàn thành'));
  });

  it('setup: a new block asks for its folder (default: the note name)', async () => {
    mock();
    const set = vi.fn();
    render(<DbView attrs={{ folder: '', view: 'table' }} set={set} notePath={() => 'p/Kế hoạch.md'} />);
    const input = screen.getByLabelText('Thư mục của database') as HTMLInputElement;
    expect(input.value).toBe('Kế hoạch');
    fireEvent.change(input, { target: { value: 'Việc/../con' } });
    fireEvent.click(screen.getByText('Tạo database'));
    expect(set).toHaveBeenCalledWith({ folder: 'Việc/con' });
  });

  it('Notion-style Select classification + grouping works and Sidebar database note stays in block mode', async () => {
    const { encFolder } = await import('../editor/block/database');
    const { sourceReason } = await import('../editor/block/convert');
    const md = `---\nicon: 🗂️\n---\n<div data-db="${encFolder('Bảng ghi chú 2')}" data-view="table"></div>\n`;
    expect(sourceReason(md)).toBeNull();

    files = {
      1: '---\nDiễn giả: MS. Lê An Khương\nTrạng thái: Đang làm\n---\n# Bài 1\n',
      2: '---\nDiễn giả: Thầy Thái Phú Lâm\nTrạng thái: Hoàn thành\n---\n# Bài 2\n',
    };
    mock();
    render(<DbView attrs={{ folder: 'Việc', view: 'table' }} set={() => {}} notePath={() => 'p/K.md'} />);
    expect(await screen.findByText('MS. Lê An Khương')).toBeTruthy();
    expect(screen.getByText('COUNT 2')).toBeTruthy();

    // Group by Diễn giả (Select column)
    fireEvent.change(screen.getByLabelText('Nhóm theo thuộc tính'), { target: { value: 'Diễn giả' } });
    expect(screen.getAllByText('MS. Lê An Khương').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Thầy Thái Phú Lâm').length).toBeGreaterThan(0);
  });
});
