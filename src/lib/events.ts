import { listen } from '@tauri-apps/api/event';
import type { ChangeSet } from './types';

export function onWsChanged(cb: (c: ChangeSet) => void): Promise<() => void> {
  return listen<ChangeSet>('ws-changed', (e) => cb(e.payload));
}
