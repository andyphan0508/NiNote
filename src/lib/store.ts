import { useSyncExternalStore } from 'react';
import type { WorkspaceInfo } from './types';

export type Route =
  | { name: 'welcome' }
  | { name: 'doc'; id: number; focusTitle?: boolean }
  | { name: 'search'; q?: string }
  | { name: 'tasks'; projectId?: number; taskId?: number }
  | { name: 'projects' }
  | { name: 'collections'; id?: number }
  | { name: 'backups' }
  | { name: 'recovery' }
  | { name: 'dashboard' }
  | { name: 'calendar' }
  | { name: 'graph' }
  | { name: 'settings' };

export interface AppState {
  workspace: WorkspaceInfo | null;
  route: Route;
  docsVersion: number;
  recoveryCount: number;
}

let state: AppState = { workspace: null, route: { name: 'welcome' }, docsVersion: 0, recoveryCount: 0 };
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}
export function setState(p: Partial<AppState>): void {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export function useAppState<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}
export function navigate(r: Route): void {
  setState({ route: r });
}
export function bumpDocs(): void {
  setState({ docsVersion: state.docsVersion + 1 });
}

const flushers = new Set<() => Promise<void>>();
export function registerFlusher(fn: () => Promise<void>): () => void {
  flushers.add(fn);
  return () => flushers.delete(fn);
}
export async function flushAll(): Promise<void> {
  await Promise.all([...flushers].map((f) => f()));
}
