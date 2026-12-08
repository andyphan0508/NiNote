import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCommands } from '../test/ipc';
import { registerFlusher } from '../lib/store';
import BackupView from './BackupView';

const info = { id: 'b1', path: '/b/b1', createdMs: 1700000000000, fileCount: 2, totalBytes: 10, schemaVersion: 1 };
const route = { name: 'backups' as const };

describe('BackupView', () => {
  it('flushAll runs before backup_restore, after two-step confirm', async () => {
    const calls: string[] = [];
    const off = registerFlusher(async () => { calls.push('flush'); });
    mockCommands({
      backup_list: () => [info],
      backup_restore: (a) => { calls.push('restore:' + a.backupPath); return { restoredFiles: 2, displacedFiles: 0, safetyBackup: info }; },
    });
    render(<BackupView route={route} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Restore \d/ }));
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận restore' }));
    await screen.findByText(/Đã khôi phục 2 tệp/);
    expect(calls).toEqual(['flush', 'restore:/b/b1']);
    off();
  });

  it('shows backup_corrupt error', async () => {
    mockCommands({
      backup_list: () => [info],
      backup_restore: () => { throw { code: 'backup_corrupt', message: 'hỏng', diskHash: null }; },
    });
    render(<BackupView route={route} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Restore \d/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận restore' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('backup_corrupt'));
  });

  it('Backup ngay calls backup_create(null)', async () => {
    const create = vi.fn(() => info);
    mockCommands({ backup_list: () => [], backup_create: create });
    render(<BackupView route={route} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Backup ngay' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ destDir: null }));
  });
});
