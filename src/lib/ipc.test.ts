import { mockIPC } from '@tauri-apps/api/mocks';
import { describe, expect, it } from 'vitest';
import { api } from './ipc';
import type { CommandName } from './types';

const filter = { projectId: 1 };
const update = { name: 'n', description: 'd', status: 'active' as const };
const tUpdate = { title: 't', notes: '', status: 'todo' as const, priority: 0, projectId: null, docId: null, dueDate: null };

// [wrapper call, expected command, expected args (camelCase keys)]
const cases: [() => Promise<unknown>, CommandName, Record<string, unknown> | undefined][] = [
  [() => api.workspaceCreate('/p'), 'workspace_create', { path: '/p' }],
  [() => api.workspaceOpen('/p'), 'workspace_open', { path: '/p' }],
  [() => api.workspaceClose(), 'workspace_close', undefined],
  [() => api.workspaceCurrent(), 'workspace_current', undefined],
  [() => api.workspaceRecent(), 'workspace_recent', undefined],
  [() => api.docList(), 'doc_list', undefined],
  [() => api.docRead(1), 'doc_read', { id: 1 }],
  [() => api.docCreate('a.md', 'x'), 'doc_create', { path: 'a.md', content: 'x' }],
  [() => api.docSave(1, 'x', 'h'), 'doc_save', { id: 1, content: 'x', baseHash: 'h' }],
  [() => api.docRename(1, 'b.md'), 'doc_rename', { id: 1, newPath: 'b.md' }],
  [() => api.docDelete(1), 'doc_delete', { id: 1 }],
  [() => api.docReindex(), 'doc_reindex', undefined],
  [() => api.search('q', 50), 'search', { query: 'q', limit: 50 }],
  [() => api.projectList(), 'project_list', undefined],
  [() => api.projectCreate('n', 'd'), 'project_create', { name: 'n', description: 'd' }],
  [() => api.projectUpdate(1, update), 'project_update', { id: 1, update }],
  [() => api.projectDelete(1), 'project_delete', { id: 1 }],
  [() => api.taskList(filter), 'task_list', { filter }],
  [() => api.taskCreate({ title: 't' }), 'task_create', { input: { title: 't' } }],
  [() => api.taskUpdate(1, tUpdate), 'task_update', { id: 1, update: tUpdate }],
  [() => api.taskDelete(1), 'task_delete', { id: 1 }],
  [() => api.collectionList(), 'collection_list', undefined],
  [() => api.collectionCreate('c'), 'collection_create', { name: 'c' }],
  [() => api.collectionRename(1, 'c'), 'collection_rename', { id: 1, name: 'c' }],
  [() => api.collectionDelete(1), 'collection_delete', { id: 1 }],
  [() => api.collectionAddDoc(1, 2), 'collection_add_doc', { collectionId: 1, docId: 2 }],
  [() => api.collectionRemoveDoc(1, 2), 'collection_remove_doc', { collectionId: 1, docId: 2 }],
  [() => api.collectionDocs(1), 'collection_docs', { collectionId: 1 }],
  [() => api.recoveryList(), 'recovery_list', undefined],
  [() => api.recoveryRead('i'), 'recovery_read', { id: 'i' }],
  [() => api.recoveryDiscard('i'), 'recovery_discard', { id: 'i' }],
  [() => api.recoverySave('a.md', 'x'), 'recovery_save', { docPath: 'a.md', content: 'x' }],
  [() => api.backupCreate(null), 'backup_create', { destDir: null }],
  [() => api.backupList(), 'backup_list', undefined],
  [() => api.backupRestore('/b'), 'backup_restore', { backupPath: '/b' }],
  [() => api.docRecent(8), 'doc_recent', { limit: 8 }],
  [() => api.docGraph(), 'doc_graph', undefined],
  [() => api.docBacklinks(3), 'doc_backlinks', { id: 3 }],
  [() => api.docFolder('a/b'), 'doc_folder', { folder: 'a/b' }],
  [() => api.docHeads(), 'doc_heads', undefined],
  [() => api.assetSave('a.md', new File([new Uint8Array([1, 2])], 'x.png')), 'asset_save', new Uint8Array([1, 2]) as unknown as Record<string, unknown>],
  [() => api.folderList(), 'folder_list', undefined],
  [() => api.folderCreate('P/c'), 'folder_create', { path: 'P/c' }],
  [() => api.folderRename('P/c', 'P/d'), 'folder_rename', { from: 'P/c', to: 'P/d' }],
  [() => api.folderDelete('P/c'), 'folder_delete', { path: 'P/c' }],
  [() => api.projectScan(), 'project_scan', undefined],
];

describe('ipc wrappers', () => {
  it('covers all 46 commands', () => {
    expect(new Set(cases.map((c) => c[1])).size).toBe(46);
  });

  it.each(cases)('%#: calls the right command with camelCase keys', async (call, cmd, args) => {
    const seen: [string, unknown][] = [];
    mockIPC((c, a) => {
      seen.push([c, a]);
      return null;
    });
    await call();
    expect(seen).toHaveLength(1);
    expect(seen[0][0]).toBe(cmd);
    if (args) expect(seen[0][1]).toEqual(args);
    else expect(seen[0][1] ?? {}).toEqual({});
  });
});
