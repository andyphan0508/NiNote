import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  BackupInfo, ChangeSet, CmdError, CodeHit, Collection, DocCard, DocContent, DocRow, DocGraph, DocId, DocMeta, Project, ProjectUpdate,
  RecentWorkspace, RecoveryEntry, RestoreReport, SaveResult, SearchHit, Task, TaskFilter, TaskInput,
  TaskUpdate, WorkspaceInfo,
} from './types';

export const api = {
  workspaceCreate: (path: string) => invoke<WorkspaceInfo>('workspace_create', { path }),
  workspaceOpen: (path: string) => invoke<WorkspaceInfo>('workspace_open', { path }),
  workspaceClose: () => invoke<void>('workspace_close'),
  workspaceCurrent: () => invoke<WorkspaceInfo | null>('workspace_current'),
  workspaceRecent: () => invoke<RecentWorkspace[]>('workspace_recent'),
  workspacePreview: (path: string) => invoke<number>('workspace_preview', { path }),

  docList: () => invoke<DocMeta[]>('doc_list'),
  docRecent: (limit: number) => invoke<DocCard[]>('doc_recent', { limit }),
  docGraph: () => invoke<DocGraph>('doc_graph'),
  docBacklinks: (id: DocId) => invoke<DocCard[]>('doc_backlinks', { id }),
  docFolder: (folder: string) => invoke<DocRow[]>('doc_folder', { folder }),
  /** Every note with frontmatter, and that frontmatter (calendar, deadlines). */
  docHeads: () => invoke<DocRow[]>('doc_heads'),
  /** Store an image next to the note (in `assets/`); returns the src to write, relative to the note. Bytes go as a raw body. */
  assetSave: async (notePath: string, file: File) =>
    invoke<string>('asset_save', new Uint8Array(await file.arrayBuffer()), {
      headers: { 'x-note': encodeURIComponent(notePath), 'x-name': encodeURIComponent(file.name || 'anh.png') },
    }),
  docRead: (id: DocId) => invoke<DocContent>('doc_read', { id }),
  docCreate: (path: string, content: string) => invoke<DocMeta>('doc_create', { path, content }),
  docSave: (id: DocId, content: string, baseHash: string | null) =>
    invoke<SaveResult>('doc_save', { id, content, baseHash }),
  docRename: (id: DocId, newPath: string) => invoke<DocMeta>('doc_rename', { id, newPath }),
  docDelete: (id: DocId) => invoke<void>('doc_delete', { id }),
  docReindex: () => invoke<ChangeSet>('doc_reindex'),

  search: (query: string, limit: number) => invoke<SearchHit[]>('search', { query, limit }),

  projectList: () => invoke<Project[]>('project_list'),
  projectCreate: (name: string, description?: string) => invoke<Project>('project_create', { name, description }),
  projectUpdate: (id: number, update: ProjectUpdate) => invoke<Project>('project_update', { id, update }),
  projectDelete: (id: number) => invoke<void>('project_delete', { id }),

  taskList: (filter: TaskFilter) => invoke<Task[]>('task_list', { filter }),
  taskCreate: (input: TaskInput) => invoke<Task>('task_create', { input }),
  taskUpdate: (id: number, update: TaskUpdate) => invoke<Task>('task_update', { id, update }),
  taskDelete: (id: number) => invoke<void>('task_delete', { id }),

  collectionList: () => invoke<Collection[]>('collection_list'),
  collectionCreate: (name: string) => invoke<Collection>('collection_create', { name }),
  collectionRename: (id: number, name: string) => invoke<Collection>('collection_rename', { id, name }),
  collectionDelete: (id: number) => invoke<void>('collection_delete', { id }),
  collectionAddDoc: (collectionId: number, docId: DocId) => invoke<void>('collection_add_doc', { collectionId, docId }),
  collectionRemoveDoc: (collectionId: number, docId: DocId) =>
    invoke<void>('collection_remove_doc', { collectionId, docId }),
  collectionDocs: (collectionId: number) => invoke<DocMeta[]>('collection_docs', { collectionId }),

  recoveryList: () => invoke<RecoveryEntry[]>('recovery_list'),
  recoveryRead: (id: string) => invoke<string>('recovery_read', { id }),
  recoveryDiscard: (id: string) => invoke<void>('recovery_discard', { id }),
  recoverySave: (docPath: string, content: string) => invoke<RecoveryEntry>('recovery_save', { docPath, content }),

  backupCreate: (destDir: string | null) => invoke<BackupInfo>('backup_create', { destDir }),
  backupList: () => invoke<BackupInfo[]>('backup_list'),
  backupRestore: (backupPath: string) => invoke<RestoreReport>('backup_restore', { backupPath }),

  folderList: () => invoke<string[]>('folder_list'),
  folderCreate: (path: string) => invoke<void>('folder_create', { path }),
  folderRename: (from: string, to: string) => invoke<void>('folder_rename', { from, to }),
  folderDelete: (path: string) => invoke<void>('folder_delete', { path }),
  projectScan: () => invoke<number>('project_scan'),
  codeSuggest: (repo: string, query: string) => invoke<CodeHit[]>('code_suggest', { repo, query }),
  aiModels: (url: string) => invoke<string[]>('ai_models', { url }),
  aiChat: (url: string, model: string, system: string, prompt: string) => invoke<string>('ai_chat', { url, model, system, prompt }),
};

export async function pickFolder(): Promise<string | null> {
  const r = await open({ directory: true, multiple: false });
  return typeof r === 'string' ? r : null;
}

export function isCmdError(e: unknown): e is CmdError {
  return typeof e === 'object' && e !== null && 'code' in e && 'message' in e;
}
