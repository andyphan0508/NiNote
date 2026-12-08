import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockCommands } from '../test/ipc';
import CollectionsView from './CollectionsView';

const col = { id: 3, name: 'Đọc', docCount: 1, createdAt: 1, updatedAt: 1 };
const d1 = { id: 1, path: 'a.md', title: 'Note A', size: 1, mtimeMs: 1 };
const d2 = { id: 2, path: 'b.md', title: 'Note B', size: 1, mtimeMs: 1 };

describe('CollectionsView', () => {
  it('liệt kê docs, thêm và bỏ doc đúng payload, refetch', async () => {
    const calls: any[] = [];
    mockCommands({
      collection_list: () => [col],
      doc_list: () => [d1, d2],
      collection_docs: (a) => (calls.push(['docs', a]), [d1]),
      collection_add_doc: (a) => (calls.push(['add', a]), undefined),
      collection_remove_doc: (a) => (calls.push(['remove', a]), undefined),
    });
    render(<CollectionsView route={{ name: 'collections', id: 3 }} />);
    await screen.findByText('Note A');
    expect(calls[0]).toEqual(['docs', { collectionId: 3 }]);

    await waitFor(() => expect(screen.getByText('Note B')).toBeTruthy()); // option sau khi doc_list về
    fireEvent.change(screen.getByLabelText('Chọn note để thêm'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('Thêm note'));
    await waitFor(() => expect(calls.some((c) => c[0] === 'add')).toBe(true));
    expect(calls.find((c) => c[0] === 'add')[1]).toEqual({ collectionId: 3, docId: 2 });
    await waitFor(() => expect(calls.filter((c) => c[0] === 'docs').length).toBe(2));

    fireEvent.click(screen.getByLabelText('Bỏ Note A'));
    await waitFor(() => expect(calls.find((c) => c[0] === 'remove')?.[1]).toEqual({ collectionId: 3, docId: 1 }));
  });

  it('hiện lỗi already_exists khi tạo trùng tên', async () => {
    mockCommands({
      collection_list: () => [],
      doc_list: () => [],
      collection_create: () => {
        throw { code: 'already_exists', message: 'Đã tồn tại', diskHash: null };
      },
    });
    render(<CollectionsView route={{ name: 'collections' }} />);
    fireEvent.click(screen.getByText('Tạo'));
    expect((await screen.findByRole('alert')).textContent).toBe('Đã tồn tại');
  });
});
