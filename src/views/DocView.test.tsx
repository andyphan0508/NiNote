import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushAll, getState, setState } from '../lib/store';
import type { ChangeSet } from '../lib/types';
import { mockCommands } from '../test/ipc';
import DocView, { fileTitle, retitle } from './DocView';

let emit: (c: Partial<ChangeSet>) => Promise<void>;
vi.mock('../lib/events', () => ({
  onWsChanged: async (cb: (c: ChangeSet) => Promise<void> | void) => {
    emit = async (c) => {
      await act(async () => {
        await cb({ created: [], changed: [], removed: [], renamed: [], ...c });
      });
    };
    return () => {};
  },
}));

const meta = { id: 7, path: 'n.md', title: 'n', size: 1, mtimeMs: 0 };
const route = { name: 'doc' as const, id: 7 };
let calls: Array<[string, any]>;
let disk: { content: string; hash: string };

function mock(extra: Parameters<typeof mockCommands>[0] = {}) {
  mockCommands({
    doc_read: () => (calls.push(['doc_read', null]), { meta, ...disk }),
    doc_save: (a) => (calls.push(['doc_save', a]), { meta, hash: 'h:' + a.content }),
    recovery_save: (a) => (calls.push(['recovery_save', a]), {}),
    doc_create: (a) => (calls.push(['doc_create', a]), { ...meta, id: 8 }),
    task_list: () => [],
    doc_backlinks: () => [],
    ...extra,
  });
}
const names = () => calls.map((c) => c[0]);

async function open() {
  const r = render(<DocView route={route} />);
  await screen.findByText('n.md');
  await waitFor(() => expect(emit).toBeTypeOf('function'));
  const view = EditorView.findFromDOM(r.container.querySelector('.cm-editor') as HTMLElement)!;
  const type = (text: string) => view.dispatch({ changes: { from: view.state.doc.length, insert: text } });
  return { ...r, view, type };
}

beforeEach(() => {
  // These tests drive CodeMirror directly: pin the source (Markdown) mode; block mode is covered in src/editor.
  localStorage.setItem('ninote.editor.mode', 'source');
  calls = [];
  disk = { content: 'hello', hash: 'h0' };
  setState({ route: { name: 'doc', id: 7 } });
});

describe('DocView', () => {
  it('title helpers', () => {
    expect(fileTitle('  a/b:c*  ')).toBe('a-b-c-');
    expect(fileTitle('...')).toBe('');
    expect(retitle('---\nx: 1\n---\n# Cũ\n\nthân', 'Cũ', 'Mới')).toBe('---\nx: 1\n---\n# Mới\n\nthân');
    expect(retitle('# Khác\n', 'Cũ', 'Mới')).toBe('# Khác\n');
    expect(retitle('văn bản', 'Cũ', 'Mới')).toBe('văn bản');
  });

  it('editing the title renames the file and its matching H1', async () => {
    disk = { content: '# n\n\nbody', hash: 'h0' };
    mock({
      folder_list: () => [], project_list: () => [],
      doc_rename: (a) => (calls.push(['doc_rename', a]), { ...meta, path: 'Kế hoạch mới.md', title: 'n' }),
    });
    await open();
    const input = screen.getByLabelText('Tiêu đề ghi chú') as HTMLInputElement;
    expect(input.value).toBe('n');
    input.focus();
    fireEvent.change(input, { target: { value: 'Kế hoạch / mới' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_rename')?.[1]).toEqual({ id: 7, newPath: 'Kế hoạch - mới.md' }));
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_save')?.[1].content).toBe('# Kế hoạch - mới\n\nbody'), { timeout: 2000 });
  });

  it('typing saves after 800ms with baseHash', async () => {
    mock();
    const { type } = await open();
    type('!');
    await new Promise((r) => setTimeout(r, 400));
    expect(names()).not.toContain('doc_save');
    await waitFor(() => expect(names()).toContain('doc_save'), { timeout: 2000 });
    expect(calls.find((c) => c[0] === 'doc_save')![1]).toEqual({ id: 7, content: 'hello!', baseHash: 'h0' });
    await screen.findByText('Đã lưu');
  });

  it('ws-changed on clean doc reloads', async () => {
    mock();
    const { view } = await open();
    disk = { content: 'từ đĩa', hash: 'h1' };
    await emit({ changed: [7] });
    expect(view.state.sliceDoc()).toBe('từ đĩa');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ws-changed on dirty doc shows banner', async () => {
    mock();
    const { view, type } = await open();
    type('!');
    disk = { content: 'từ đĩa', hash: 'h1' };
    await emit({ changed: [7] });
    expect(screen.getByText('Dùng bản trên đĩa')).toBeTruthy();
    expect(view.state.sliceDoc()).toBe('hello!');
  });

  it('use-disk saves mine to recovery then reloads', async () => {
    mock();
    const { view, type } = await open();
    type('!');
    disk = { content: 'từ đĩa', hash: 'h1' };
    await emit({ changed: [7] });
    fireEvent.click(screen.getByText('Dùng bản trên đĩa'));
    await waitFor(() => expect(view.state.sliceDoc()).toBe('từ đĩa'));
    expect(calls.find((c) => c[0] === 'recovery_save')![1]).toEqual({ docPath: 'n.md', content: 'hello!' });
    expect(names().indexOf('recovery_save')).toBeLessThan(names().lastIndexOf('doc_read'));
    await waitFor(() => expect(screen.queryByText('Dùng bản trên đĩa')).toBeNull());
    expect(names()).not.toContain('doc_save');
  });

  it('keep-mine force saves', async () => {
    mock();
    const { type } = await open();
    type('!');
    disk = { content: 'từ đĩa', hash: 'h1' };
    await emit({ changed: [7] });
    fireEvent.click(screen.getByText('Giữ bản của tôi'));
    await waitFor(() => expect(screen.queryByText('Giữ bản của tôi')).toBeNull());
    expect(calls.find((c) => c[0] === 'doc_save')![1]).toEqual({ id: 7, content: 'hello!', baseHash: null });
  });

  it('removed shows deleted banner; recreate calls doc_create', async () => {
    mock();
    const { type } = await open();
    type('!');
    await emit({ removed: [7] });
    expect(screen.getByText('Note đã bị xoá bên ngoài.')).toBeTruthy();
    fireEvent.click(screen.getByText('Tạo lại từ bản của tôi'));
    await waitFor(() => expect(getState().route).toEqual({ name: 'doc', id: 8 }));
    expect(calls.find((c) => c[0] === 'doc_create')![1]).toEqual({ path: 'n.md', content: 'hello!' });
  });

  it('unmount flushes', async () => {
    mock();
    const { type, unmount } = await open();
    type('!');
    unmount();
    await waitFor(() => expect(names()).toContain('doc_save'));
    expect(calls.find((c) => c[0] === 'doc_save')![1].content).toBe('hello!');
  });

  it('flushAll (workspace switch) saves pending edits', async () => {
    mock();
    const { type } = await open();
    type('!');
    await flushAll();
    expect(names()).toContain('doc_save');
  });

  it('self-write (same hash) does not reload', async () => {
    mock();
    const { view, type } = await open();
    type('!');
    await waitFor(() => expect(names()).toContain('doc_save'), { timeout: 2000 });
    await screen.findByText('Đã lưu');
    type('?'); // user keeps typing; watcher echoes our own write
    disk = { content: 'hello!', hash: 'h:hello!' };
    await emit({ changed: [7] });
    expect(view.state.sliceDoc()).toBe('hello!?');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('DocView location', () => {
  it('changing category / project moves the file', async () => {
    const proj = (id: number, folder: string) => ({ id, name: `Dự án ${folder}`, description: '', status: 'active' as const, folder, createdAt: 0, updatedAt: 0 });
    const m2 = { ...meta, path: 'A/c/n.md' };
    const rename = vi.fn((a) => ({ ...m2, path: a.newPath }));
    mockCommands({
      doc_read: () => ({ meta: m2, ...disk }),
      task_list: () => [],
      project_list: () => [proj(1, 'A'), proj(2, 'B')],
      folder_list: () => ['A', 'A/c', 'A/d', 'B'],
      doc_rename: rename,
    });
    render(<DocView route={route} />);
    await screen.findByTitle('A/c/n.md');
    fireEvent.click(screen.getByRole('button', { name: /Thuộc tính/ }));
    const cat = (await screen.findByLabelText('Category')) as HTMLSelectElement;
    await waitFor(() => expect(cat.value).toBe('c'));
    fireEvent.change(cat, { target: { value: 'd' } });
    await waitFor(() => expect(rename).toHaveBeenLastCalledWith({ id: 7, newPath: 'A/d/n.md' }));
    fireEvent.change(screen.getByLabelText('Dự án'), { target: { value: 'B' } });
    await waitFor(() => expect(rename).toHaveBeenLastCalledWith({ id: 7, newPath: 'B/n.md' }));
  });
});

describe('DocView block editor', () => {
  it('opening a note in block mode never saves', async () => {
    localStorage.removeItem('ninote.editor.mode');
    calls = [];
    disk = { content: '# Tiêu đề\n\nĐoạn **đậm** và <span data-color="blue">xanh</span>.\n\n- [ ] việc\n', hash: 'h0' };
    mock();
    const r = render(<DocView route={route} />);
    await screen.findByText('n.md');
    await waitFor(() => expect(r.container.querySelector('.ProseMirror')).toBeTruthy());
    await new Promise((res) => setTimeout(res, 1000));
    await flushAll();
    expect(names()).not.toContain('doc_save');
  });
});

describe('DocView icon + properties', () => {
  it('icon and properties edit the frontmatter in block mode without remounting the editor', async () => {
    localStorage.removeItem('ninote.editor.mode');
    disk = { content: '# n\n\nbody\n', hash: 'h0' };
    mock({ folder_list: () => [], project_list: () => [], doc_list: () => [] });
    const r = render(<DocView route={route} />);
    await screen.findByText('n.md');
    await waitFor(() => expect(r.container.querySelector('.ProseMirror')).toBeTruthy());
    const pm = r.container.querySelector('.ProseMirror');
    const saved = () => calls.filter((c) => c[0] === 'doc_save').map((c) => c[1].content).pop();

    fireEvent.click(screen.getByText('☺ Thêm icon'));
    fireEvent.click(screen.getByLabelText('Icon 🪆'));
    await waitFor(() => expect(saved()).toBe('---\nicon: 🪆\n---\n# n\n\nbody\n'));
    expect(screen.getByLabelText('Đổi icon trang').textContent).toBe('🪆');

    fireEvent.click(screen.getByRole('button', { name: /^Thuộc tính/ }));
    fireEvent.click(screen.getAllByText('Thêm thuộc tính')[0]);
    fireEvent.click(screen.getByText('Trạng thái'));
    const status = (await screen.findByLabelText('Giá trị Trạng thái')) as HTMLSelectElement;
    fireEvent.change(status, { target: { value: 'Đang làm' } });
    fireEvent.click(screen.getAllByText('Thêm thuộc tính')[0]);
    fireEvent.click(screen.getByText('Tags'));
    const tag = screen.getByLabelText('Thêm tag cho Tags');
    fireEvent.change(tag, { target: { value: 'sna' } });
    fireEvent.keyDown(tag, { key: 'Enter' });
    const name = screen.getByLabelText('Tên thuộc tính Tags') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Trạng thái' } }); // taken: reverts
    fireEvent.blur(name);
    expect(name.value).toBe('Tags');
    await flushAll();
    expect(saved()).toBe('---\nicon: 🪆\nTrạng thái: Đang làm\nTags: [sna]\n---\n# n\n\nbody\n');
    expect(r.container.querySelector('.ProseMirror')).toBe(pm);

    fireEvent.click(screen.getByLabelText('Xoá thuộc tính Tags'));
    fireEvent.click(screen.getByLabelText('Xoá thuộc tính Trạng thái'));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByLabelText('Đổi icon trang'));
    fireEvent.click(screen.getByText('Gỡ icon'));
    await flushAll();
    expect(saved()).toBe('# n\n\nbody\n');
  });
});

describe('DocView backlinks', () => {
  it('lists notes linking here with their line; clicking opens one', async () => {
    mock({
      doc_backlinks: (a) => (calls.push(['doc_backlinks', a]), [
        { meta: { id: 9, path: 'p/kế hoạch.md', title: 'Kế hoạch', icon: '📋', size: 1, mtimeMs: 0 }, snippet: 'Xem n để biết thêm' },
      ]),
    });
    await open();
    fireEvent.click(screen.getByRole('button', { name: /Liên kết/ }));
    await waitFor(() => expect(calls.find((c) => c[0] === 'doc_backlinks')?.[1]).toEqual({ id: 7 }));
    const link = await screen.findByRole('button', { name: /Kế hoạch/ });
    expect(link.textContent).toContain('📋');
    expect(link.textContent).toContain('Xem n để biết thêm');
    fireEvent.click(link);
    expect(getState().route).toEqual({ name: 'doc', id: 9 });
  });

  it('empty state explains how to link', async () => {
    mock();
    await open();
    fireEvent.click(screen.getByRole('button', { name: /Liên kết/ }));
    expect(await screen.findByText(/Chưa có ghi chú nào liên kết tới đây/)).toBeTruthy();
  });
});
