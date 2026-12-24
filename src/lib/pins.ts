import { useSyncExternalStore } from 'react';
import { getState } from './store';
import type { DocId } from './types';

/**
 * Favourites + recently opened notes, per workspace, in localStorage (personal view state, like Notion's sidebar;
 * not part of the notes or their backups). ponytail: ids, not paths — they survive renames; deleted ids are filtered by the caller.
 */
type Kind = 'fav' | 'recent';
const RECENT_MAX = 6;
const key = (k: Kind, root = getState().workspace?.root ?? '') => `ninote.${k}:${root}`;

export function pins(k: Kind, root?: string): DocId[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(k, root)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is DocId => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}

const subs = new Set<() => void>();
let version = 0;
function save(k: Kind, ids: DocId[]) {
  localStorage.setItem(key(k), JSON.stringify(ids));
  version++;
  subs.forEach((f) => f());
}
/** Re-render when favourites / recents change. */
export const usePins = () => useSyncExternalStore((l) => (subs.add(l), () => void subs.delete(l)), () => version);

export const isFavorite = (id: DocId) => pins('fav').includes(id);
export function toggleFavorite(id: DocId) {
  const f = pins('fav');
  save('fav', f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);
}
export function pushRecent(id: DocId) {
  const r = pins('recent');
  if (r[0] !== id) save('recent', [id, ...r.filter((x) => x !== id)].slice(0, RECENT_MAX));
}
