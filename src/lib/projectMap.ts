import { api } from './ipc';
import { setProp } from './props';
import type { DocId, Project } from './types';

export interface ProjectLocation {
  project: Project | null;
  category: string;
}

/** Resolve the project (top-level folder) and optional category (sub-folder) from a directory path. */
export function resolveProjectDir(dir: string, projects: Project[]): ProjectLocation {
  const parts = dir.split('/').filter(Boolean);
  if (!parts.length) return { project: null, category: '' };
  const project = projects.find((p) => p.folder.toLowerCase() === parts[0].toLowerCase()) ?? null;
  const category = project ? parts.slice(1).join('/') : '';
  return { project, category };
}

/** Resolve project & category from a note's full relative path (e.g. "Alpha/Design/note.md"). */
export function resolveProjectPath(path: string, projects: Project[]): ProjectLocation {
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  return resolveProjectDir(dir, projects);
}

export interface SyncProjectResult {
  project: Project | null;
  category: string;
  syncedTasks: number;
}

/**
 * Automatically maps a note's linked tasks and frontmatter properties to the project
 * corresponding to its target directory (e.g. after drag-and-drop into a project folder).
 * Failures in secondary sync steps are caught so moving the file itself never breaks.
 */
export async function syncDocProject(docId: DocId, dir: string, projects: Project[]): Promise<SyncProjectResult> {
  const { project, category } = resolveProjectDir(dir, projects);
  const targetProjectId = project?.id ?? null;
  let syncedTasks = 0;

  // 1. Auto-map all tasks linked to this note to the target project
  try {
    const tasks = await api.taskList({ docId });
    for (const t of tasks) {
      if (t.projectId !== targetProjectId) {
        await api.taskUpdate(t.id, {
          title: t.title,
          notes: t.notes,
          status: t.status,
          priority: t.priority,
          projectId: targetProjectId,
          docId: t.docId,
          dueDate: t.dueDate,
        });
        syncedTasks += 1;
      }
    }
  } catch {
    // Non-fatal: e.g. task commands unavailable or empty
  }

  // 2. Sync frontmatter "Dự án" (and "Category") properties on the note itself
  try {
    const doc = await api.docRead(docId);
    let next = setProp(
      doc.content,
      'Dự án', // i18n-ignore: property name in notes
      project ? { type: 'text', value: project.name, items: [] } : null,
    );
    next = setProp(
      next,
      'Category',
      category ? { type: 'text', value: category, items: [] } : null,
    );
    if (next !== doc.content) {
      await api.docSave(docId, next, doc.hash);
    }
  } catch {
    // Non-fatal: e.g. conflict or unmocked in isolated tests
  }

  return { project, category, syncedTasks };
}
