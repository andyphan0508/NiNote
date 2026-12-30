import { api } from './ipc';
import { pins } from './pins';
import { setState, type Route } from './store';
import type { WorkspaceInfo } from './types';

export async function enterWorkspace(workspace: WorkspaceInfo) {
  const recent = pins('recent', workspace.root);
  let route: Route = { name: 'dashboard' };
  if (recent.length) {
    const ids = new Set((await api.docList().catch(() => [])).map((doc) => doc.id));
    const id = recent.find((id) => ids.has(id));
    if (id !== undefined) route = { name: 'doc', id };
  }
  setState({ workspace, route });
}
