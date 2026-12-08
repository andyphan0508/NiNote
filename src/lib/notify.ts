import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { useSyncExternalStore } from 'react';
import { isoDay, loadDue } from './deadlines';
import { getState, type Route } from './store';
import type { ChangeSet } from './types';

/**
 * In-app notices (the bell in the top bar) plus OS notifications for deadlines. Notices live in memory only;
 * which deadlines were already announced today is kept per workspace in localStorage, so a restart does not repeat them.
 */
export interface Notice { id: number; at: number; kind: 'remind' | 'sync' | 'error'; text: string; go?: Route }
interface NoticeState { list: Notice[]; unread: number; lastSync: number | null }

const MAX = 30;
let st: NoticeState = { list: [], unread: 0, lastSync: null };
let seq = 0;
const subs = new Set<() => void>();
const set = (p: Partial<NoticeState>) => {
  st = { ...st, ...p };
  subs.forEach((f) => f());
};
export const useNotices = () => useSyncExternalStore((l) => (subs.add(l), () => void subs.delete(l)), () => st);
export const getNotices = () => st;

export function notice(n: Omit<Notice, 'id' | 'at'>) {
  set({ list: [{ ...n, id: ++seq, at: Date.now() }, ...st.list].slice(0, MAX), unread: st.unread + 1 });
}
export const markRead = () => st.unread && set({ unread: 0 });
export const clearNotices = () => set({ list: [], unread: 0 });

/** The workspace was re-read from disk (watcher or "Đồng bộ lại"): remember when, and say what came in. */
export function synced(cs?: ChangeSet) {
  set({ lastSync: Date.now() });
  const parts = cs && [[cs.created.length, 'mới'], [cs.changed.length, 'thay đổi'], [cs.renamed.length, 'đổi tên'], [cs.removed.length, 'đã xoá']]
    .filter(([n]) => n).map(([n, l]) => `${n} ${l}`);
  if (parts?.length) notice({ kind: 'sync', text: `Đồng bộ từ ổ đĩa: ${parts.join(', ')} ghi chú` });
}

const seenKey = () => `ninote.reminded:${getState().workspace?.root ?? ''}`;
function seen(today: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(seenKey()) ?? '{}');
    return v.day === today && Array.isArray(v.keys) ? v.keys : [];
  } catch {
    return [];
  }
}

/** Announce, once per day each, work that is overdue or due today/tomorrow. Returns the notice text (or null). */
export async function remindDue(now = new Date()): Promise<string | null> {
  const today = isoDay(now);
  const tomorrow = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const { items } = await loadDue(today);
  const known = seen(today);
  const fresh = items.filter((i) => i.due && i.due <= tomorrow && !known.includes(i.key));
  if (!fresh.length) return null;
  localStorage.setItem(seenKey(), JSON.stringify({ day: today, keys: [...known, ...fresh.map((i) => i.key)] }));
  const count = (f: (d: string) => boolean) => fresh.filter((i) => f(i.due!)).length;
  const head = [[count((d) => d < today), 'quá hạn'], [count((d) => d === today), 'đến hạn hôm nay'], [count((d) => d === tomorrow), 'đến hạn ngày mai']]
    .filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(' · ');
  const names = fresh.slice(0, 3).map((i) => i.title).join(', ') + (fresh.length > 3 ? '…' : '');
  const text = `${head}: ${names}`;
  notice({ kind: 'remind', text, go: { name: 'dashboard' } });
  await osNotify('NiNote · Nhắc hạn', text);
  return text;
}

async function osNotify(title: string, body: string) {
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === 'granted';
    if (ok) sendNotification({ title, body });
  } catch {
    // not running inside Tauri (tests, browser preview): the in-app notice is enough
  }
}
