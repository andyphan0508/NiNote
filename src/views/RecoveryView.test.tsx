import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCommands } from '../test/ipc';
import { getState } from '../lib/store';
import RecoveryView from './RecoveryView';

const entry = { id: 'r1', docId: 1, docPath: 'sub/a.md', kind: 'unsaved' as const, createdMs: 123, size: 5 };
const route = { name: 'recovery' as const };

describe('RecoveryView', () => {
  it('open as new note calls doc_create with path/content and navigates', async () => {
    const create = vi.fn(() => ({ id: 9 }));
    mockCommands({ recovery_list: () => [entry], recovery_read: () => 'hello', doc_create: create });
    render(<RecoveryView route={route} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở thành note mới' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ path: 'Khôi phục/a-123.md', content: 'hello' }));
    expect(getState().route).toEqual({ name: 'doc', id: 9 });
    expect(getState().recoveryCount).toBe(1);
  });

  it('discard needs two steps and updates recoveryCount', async () => {
    let list = [entry];
    const discard = vi.fn(() => { list = []; });
    mockCommands({ recovery_list: () => list, recovery_discard: discard });
    render(<RecoveryView route={route} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ' }));
    expect(discard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận bỏ' }));
    await waitFor(() => expect(discard).toHaveBeenCalledWith({ id: 'r1' }));
    await waitFor(() => expect(getState().recoveryCount).toBe(0));
  });
});
