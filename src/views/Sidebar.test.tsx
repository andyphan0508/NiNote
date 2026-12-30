import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpDocs, getState, registerFlusher, setState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import Sidebar from './Sidebar';

const m = (id: number, path: string) => ({ id, path, title: path, size: 0, mtimeMs: 0 });

beforeEach(() => {
  localStorage.clear();
  setState({ workspace: { root: '/w', name: 'w' }, route: { name: 'welcome' }, recoveryCount: 0 });
});

describe('Sidebar', () => {
  it('nests tree from paths', async () => {
    mockCommands({ doc_list: () => [m(1, 'a/b/c.md'), m(2, 'top.md')] });
    render(<Sidebar />);
    await screen.findByText('c.md');
    const li = screen.getByText('a').closest('li')!;
    expect(li.querySelector('ul')!.textContent).toContain('b');
    expect(li.querySelector('ul ul')!.textContent).toContain('c.md');
    expect(screen.getByText('top.md')).toBeTruthy();
  });

  it('refetches on docsVersion', async () => {
    const list = vi.fn(() => []);
    mockCommands({ doc_list: list });
    render(<Sidebar />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    act(() => bumpDocs());
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('new note retries name on already_exists', async () => {
    const paths: string[] = [];
    mockCommands({
      doc_list: () => [],
      doc_create: (a) => {
        paths.push(a.path);
        if (a.path === 'Không tiêu đề.md') throw { code: 'already_exists', message: 'x', diskHash: null };
        return m(7, a.path);
      },
    });
    render(<Sidebar />);
    fireEvent.click(screen.getByText('Ghi chú mới'));
    await waitFor(() => expect(getState().route).toEqual({ name: 'doc', id: 7, focusTitle: true }));
    expect(paths).toEqual(['Không tiêu đề.md', 'Không tiêu đề 2.md']);
  });

  it('rename calls doc_rename', async () => {
    const rename = vi.fn((a) => m(a.id, a.newPath));
    mockCommands({ doc_list: () => [m(1, 'a.md')], doc_rename: rename });
    render(<Sidebar />);
    fireEvent.click(await screen.findByLabelText('Đổi tên a.md'));
    fireEvent.change(screen.getByLabelText('Đường dẫn mới'), { target: { value: 'b.md' } });
    fireEvent.click(screen.getByText('Lưu'));
    await waitFor(() => expect(rename).toHaveBeenCalledWith({ id: 1, newPath: 'b.md' }));
  });

  it('delete needs two steps', async () => {
    const del = vi.fn();
    mockCommands({ doc_list: () => [m(1, 'a.md')], doc_delete: del });
    render(<Sidebar />);
    fireEvent.click(await screen.findByLabelText('Xoá a.md'));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Xác nhận xoá'));
    await waitFor(() => expect(del).toHaveBeenCalledWith({ id: 1 }));
  });

  it('switch workspace flushes then closes', async () => {
    const order: string[] = [];
    const unregister = registerFlusher(async () => void order.push('flush'));
    mockCommands({ doc_list: () => [], workspace_close: () => void order.push('close') });
    render(<Sidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi sổ ghi chú' }));
    await waitFor(() => expect(getState().workspace).toBeNull());
    unregister();
    expect(order).toEqual(['flush', 'close']);
  });

  it('shows recovery badge', async () => {
    setState({ recoveryCount: 3 });
    mockCommands({ doc_list: () => [] });
    render(<Sidebar />);
    expect(await screen.findByLabelText('3 bản cần khôi phục')).toBeTruthy();
  });
});

describe('Sidebar projects & folders', () => {
  const proj = { id: 5, name: 'Dự án Alpha', description: '', status: 'active' as const, folder: 'Alpha', createdAt: 0, updatedAt: 0 };

  it('shows project name for its folder and empty categories', async () => {
    mockCommands({ doc_list: () => [m(1, 'Alpha/n.md')], folder_list: () => ['Alpha', 'Alpha/Họp'], project_list: () => [proj] });
    render(<Sidebar />);
    expect(await screen.findByText('Dự án Alpha')).toBeTruthy();
    expect(await screen.findByText('Họp')).toBeTruthy();
  });

  it('creates a project and a category', async () => {
    const create = vi.fn(() => proj);
    const folder = vi.fn();
    mockCommands({ doc_list: () => [], folder_list: () => ['Alpha'], project_list: () => [proj], project_create: create, folder_create: folder });
    render(<Sidebar />);
    expect(screen.queryByText('Dự án mới')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào thư mục' }));
    fireEvent.click(screen.getByText('Dự án mới'));
    fireEvent.change(screen.getByLabelText('Tên dự án'), { target: { value: 'Beta' } });
    fireEvent.click(screen.getByText('Lưu'));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Beta' }));
    fireEvent.click(await screen.findByLabelText('Category mới trong Dự án Alpha'));
    fireEvent.change(screen.getByLabelText('Tên category'), { target: { value: 'Họp' } });
    fireEvent.click(screen.getByText('Lưu'));
    await waitFor(() => expect(folder).toHaveBeenCalledWith({ path: 'Alpha/Họp' }));
  });

  it('dropping a note on a folder moves it and auto-maps its project tasks + frontmatter', async () => {
    const rename = vi.fn((a) => m(a.id, a.newPath));
    const taskUpdate = vi.fn();
    const docSave = vi.fn();
    mockCommands({
      doc_list: () => [m(1, 'n.md')],
      folder_list: () => ['Alpha'],
      project_list: () => [proj],
      doc_rename: rename,
      task_list: () => [{ id: 10, projectId: null, docId: 1, title: 'Việc A', notes: '', status: 'todo', priority: 1, dueDate: null, completedAt: null, createdAt: 0, updatedAt: 0 }],
      task_update: taskUpdate,
      doc_read: () => ({ meta: m(1, 'Alpha/n.md'), content: '# n\n\nhello\n', hash: 'h0' }),
      doc_save: docSave,
    });
    render(<Sidebar />);
    const target = (await screen.findByText('Dự án Alpha')).closest('details')!;
    const data = new Map<string, string>([['application/x-ninote-doc', '1']]);
    const dataTransfer = { types: [...data.keys()], getData: (k: string) => data.get(k) ?? '', setData: () => {} };
    fireEvent.drop(target, { dataTransfer });
    await waitFor(() => expect(rename).toHaveBeenCalledWith({ id: 1, newPath: 'Alpha/n.md' }));
    await waitFor(() => expect(taskUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 10, update: expect.objectContaining({ projectId: 5 }) })));
    await waitFor(() => expect(docSave).toHaveBeenCalledWith(expect.objectContaining({ id: 1, content: expect.stringContaining('Dự án: Dự án Alpha') })));
  });
});

describe('Sidebar favourites + recents', () => {
  it('per workspace, newest first, deleted notes skipped, live updates', async () => {
    const { pushRecent, toggleFavorite, pins } = await import('../lib/pins');
    localStorage.clear();
    mockCommands({ doc_list: () => [{ ...m(1, 'a.md'), title: 'Alpha', icon: '📋' }, { ...m(2, 'b.md'), title: 'Beta' }], folder_list: () => [], project_list: () => [] });
    for (const id of [1, 2, 1, 99]) pushRecent(id);
    expect(pins('recent')).toEqual([99, 1, 2]);
    render(<Sidebar />);
    const recent = await screen.findByRole('group', { name: 'Gần đây' });
    expect([...recent.querySelectorAll('.nav-doc-title')].map((e) => e.textContent)).toEqual(['Alpha', 'Beta']); // 99 is gone
    expect(recent.textContent).toContain('📋');
    expect(screen.queryByRole('group', { name: 'Yêu thích' })).toBeNull();
    act(() => toggleFavorite(2));
    const fav = screen.getByRole('group', { name: 'Yêu thích' });
    fireEvent.click(fav.querySelector('.nav-doc')!);
    expect(getState().route).toEqual({ name: 'doc', id: 2 });
    act(() => toggleFavorite(2));
    expect(screen.queryByRole('group', { name: 'Yêu thích' })).toBeNull();
    act(() => setState({ workspace: { root: '/other', name: 'o' } }));
    expect(pins('recent')).toEqual([]);
  });
});

describe('Sidebar note menu, undo, import', () => {
  it('right click offers actions; a delete can be undone', async () => {
    const create = vi.fn((a) => m(9, a.path));
    mockCommands({ doc_list: () => [m(1, 'a.md')], doc_read: () => ({ meta: m(1, 'a.md'), content: '# a\n', hash: 'h' }), doc_delete: () => {}, doc_create: create });
    render(<Sidebar />);
    fireEvent.contextMenu((await screen.findByText('a.md')).closest('.tree-row')!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xoá' }));
    fireEvent.click(screen.getByText('Xác nhận xoá'));
    fireEvent.click(await screen.findByText('Hoàn tác'));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ path: 'a.md', content: '# a\n' }));
  });

  it('import never overwrites and reports unreadable files', async () => {
    const paths: string[] = [];
    mockCommands({
      doc_list: () => [],
      doc_create: (a) => {
        if (a.path === 'n.md') throw { code: 'already_exists', message: 'x', diskHash: null };
        paths.push(a.path);
        return m(2, a.path);
      },
    });
    render(<Sidebar />);
    const file = (name: string, bytes: number[]) => ({ name, arrayBuffer: async () => new Uint8Array(bytes).buffer }) as unknown as File;
    fireEvent.change(screen.getByLabelText('Nhập file .md'), { target: { files: [file('n.md', [104]), file('bad.md', [255, 254])] } });
    expect(await screen.findByText('Không nhập được: bad.md')).toBeTruthy();
    expect(paths).toEqual(['n 2.md']);
  });
});
