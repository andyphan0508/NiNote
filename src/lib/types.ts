// Mirror of crates/ninote_core/src/types.rs (camelCase over the wire).
export type DocId = number;
export interface WorkspaceInfo { root: string; name: string }
export interface RecentWorkspace { root: string; name: string; lastOpenedMs: number; exists: boolean }
export interface DocMeta { id: DocId; path: string; title: string; icon?: string | null; size: number; mtimeMs: number }
export interface DocContent { meta: DocMeta; content: string; hash: string }
export interface SaveResult { meta: DocMeta; hash: string }
export interface DocCard { meta: DocMeta; snippet: string }
/** inline database row: a note in the folder + its frontmatter block */
export interface DocRow { meta: DocMeta; head: string }
/** edges: undirected [minId, maxId] links between notes */
export interface DocGraph { nodes: DocMeta[]; edges: [DocId, DocId][] }
export interface ChangeSet { created: DocId[]; changed: DocId[]; removed: DocId[]; renamed: DocId[] }
export type HitKind = 'doc' | 'task';
export interface SearchHit { kind: HitKind; id: number; title: string; snippet: string; path?: string | null } // snippet markers \u0002..\u0003
export type ProjectStatus = 'active' | 'archived';
export interface Project { id: number; name: string; description: string; status: ProjectStatus; folder: string; createdAt: number; updatedAt: number }
export interface ProjectUpdate { name: string; description: string; status: ProjectStatus }
export type TaskStatus = 'todo' | 'doing' | 'done';
export interface Task {
  id: number; projectId: number | null; docId: DocId | null; title: string; notes: string;
  status: TaskStatus; priority: number; dueDate: string | null; completedAt: number | null;
  createdAt: number; updatedAt: number;
}
export interface TaskInput { title: string; notes?: string; projectId?: number | null; docId?: DocId | null; priority?: number; dueDate?: string | null }
export interface TaskUpdate {
  title: string; notes: string; status: TaskStatus; priority: number;
  projectId: number | null; docId: DocId | null; dueDate: string | null;
}
export interface TaskFilter { projectId?: number; status?: TaskStatus; docId?: DocId }
export interface Collection { id: number; name: string; docCount: number; createdAt: number; updatedAt: number }
export type RecoveryKind = 'unsaved' | 'external';
export interface RecoveryEntry { id: string; docId: DocId | null; docPath: string; kind: RecoveryKind; createdMs: number; size: number }
export interface BackupInfo { id: string; path: string; createdMs: number; fileCount: number; totalBytes: number; schemaVersion: number }
export interface RestoreReport { restoredFiles: number; displacedFiles: number; safetyBackup: BackupInfo }

export type ErrorCode =
  | 'no_workspace' | 'not_found' | 'already_exists' | 'invalid_path' | 'invalid_input' | 'conflict'
  | 'not_utf8' | 'incompatible' | 'backup_corrupt' | 'io' | 'db'
  | 'reauth_required' | 'bad_request' | 'forbidden' | 'insecure_url' | 'network' | 'server' | 'storage' | 'error';
export type CmdError = { code: ErrorCode; message: string; diskHash: string | null };

export type CommandName =
  | 'workspace_create' | 'workspace_open' | 'workspace_close' | 'workspace_current' | 'workspace_recent' | 'workspace_preview'
  | 'doc_list' | 'doc_read' | 'doc_create' | 'doc_save' | 'doc_rename' | 'doc_delete' | 'doc_reindex' | 'doc_recent' | 'doc_graph' | 'doc_backlinks' | 'doc_folder' | 'doc_heads' | 'asset_save'
  | 'search'
  | 'project_list' | 'project_create' | 'project_update' | 'project_delete'
  | 'task_list' | 'task_create' | 'task_update' | 'task_delete'
  | 'collection_list' | 'collection_create' | 'collection_rename' | 'collection_delete'
  | 'collection_add_doc' | 'collection_remove_doc' | 'collection_docs'
  | 'recovery_list' | 'recovery_read' | 'recovery_discard' | 'recovery_save'
  | 'backup_create' | 'backup_list' | 'backup_restore'
  | 'folder_list' | 'folder_create' | 'folder_rename' | 'folder_delete' | 'project_scan';
/** a file of a linked code folder that matches a note; side: frontend / backend / other */
export interface CodeHit { path: string; side: 'fe' | 'be' | 'other'; score: number; line: number | null; snippet: string | null }
