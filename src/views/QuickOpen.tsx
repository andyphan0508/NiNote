import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../lib/ipc';
import { pins } from '../lib/pins';
import { navigate, useAppState } from '../lib/store';
import type { SearchHit } from '../lib/types';
import { Icon, type IconName } from '../ui';
import { getTheme, setTheme } from '../lib/theme';
import { fold } from '../editor/block/blocks';
import { tk } from '../lib/tk';
import { createDatabaseNote, createUntitled } from './Sidebar';
import { t } from '../lib/i18n';
import { openSearchHit, Snippet } from './SearchView';

const LIMIT = 12;

const go = (name: 'dashboard' | 'tasks' | 'calendar' | 'graph' | 'projects' | 'collections' | 'backups' | 'settings') => () => navigate({ name });
const COMMANDS: { id: string; label: string; icon: IconName; run: () => unknown }[] = [
  { id: 'new', label: tk('Ghi chú mới'), icon: 'plus', run: () => createUntitled() },
  { id: 'db', label: tk('Bảng database'), icon: 'collection', run: () => createDatabaseNote() },
  { id: 'home', label: tk('Trang chủ'), icon: 'home', run: go('dashboard') },
  { id: 'tasks', label: tk('Việc cần làm'), icon: 'tasks', run: go('tasks') },
  { id: 'calendar', label: tk('Lịch làm việc'), icon: 'calendar', run: go('calendar') },
  { id: 'graph', label: tk('Đồ thị ghi chú'), icon: 'graph', run: go('graph') },
  { id: 'projects', label: tk('Dự án'), icon: 'project', run: go('projects') },
  { id: 'collections', label: tk('Bộ sưu tập'), icon: 'collection', run: go('collections') },
  { id: 'backups', label: tk('Sao lưu'), icon: 'backup', run: go('backups') },
  { id: 'settings', label: tk('Cài đặt'), icon: 'sliders', run: go('settings') },
  { id: 'sidebar', label: tk('Ẩn/hiện thanh bên'), icon: 'sidebar', run: () => setTheme({ sidebarCollapsed: !getTheme().sidebarCollapsed }) },
  { id: 'theme', label: tk('Đổi chế độ sáng/tối'), icon: 'palette', run: () => setTheme({ mode: document.documentElement.dataset.themeMode === 'dark' || (getTheme().mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'light' : 'dark' }) },
];

type Row = SearchHit | { kind: 'command'; id: string; title: string; icon: IconName; run: () => unknown; path?: undefined; snippet?: undefined };

export default function QuickOpen({ onDismiss }: { onDismiss: () => void }) {
  const docsVersion = useAppState((state) => state.docsVersion);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; version: number; hits: SearchHit[]; failed?: boolean } | null>(null);
  const [active, setActive] = useState(0);
  // ">" lists commands only; otherwise commands whose name matches follow the notes
  const commandMode = query.trimStart().startsWith('>');
  const term = commandMode ? '' : query.trim();
  const needle = fold(query.replace(/^\s*>/, '')).trim();
  const commands: Row[] = commandMode || needle
    ? COMMANDS.filter((c) => fold(t(c.label)).includes(needle)).map((c) => ({ kind: 'command', id: c.id, title: t(c.label), icon: c.icon, run: c.run }))
    : [];
  const current = result?.query === term && result.version === docsVersion ? result : null;
  const hits: Row[] = commandMode ? commands : [...(current?.hits ?? []), ...commands];
  const selected = hits[Math.min(active, hits.length - 1)];
  const optionId = (hit: Row) => `${listId}-${hit.kind}-${hit.id}`;

  useLayoutEffect(() => {
    const node = dialog.current!;
    const previous = document.activeElement;
    node.showModal();
    input.current?.focus();
    return () => {
      node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        let matches: SearchHit[];
        if (term) {
          matches = await api.search(term, LIMIT);
        } else {
          const recent = pins('recent');
          const docs = recent.length ? await api.docList() : [];
          const byId = new Map(docs.map((doc) => [doc.id, doc]));
          let notes = recent.flatMap((id) => {
            const doc = byId.get(id);
            return doc ? [doc] : [];
          });
          if (!notes.length) notes = (await api.docRecent(6)).map(({ meta }) => meta);
          matches = notes.map(({ id, title, path }) => ({ kind: 'doc', id, title, path, snippet: '' }));
        }
        if (!ignore) setResult({ query: term, version: docsVersion, hits: matches });
      } catch {
        if (!ignore) setResult({ query: term, version: docsVersion, hits: [], failed: true });
      }
    }
    const timer = window.setTimeout(() => void load(), term ? 90 : 0);
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [term, docsVersion]);

  const selectedId = selected && optionId(selected);
  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedId]);

  function open(hit: Row) {
    onDismiss();
    if (hit.kind === 'command') void hit.run();
    else openSearchHit(hit);
  }

  function handleInputKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      const offset = e.key === 'ArrowDown' ? 1 : -1;
      setActive((Math.min(active, hits.length - 1) + offset + hits.length) % hits.length);
    } else if (e.key === 'Enter' && selected) {
      e.preventDefault();
      open(selected);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="quick-open"
      aria-label={t('Mở nhanh')}
      onCancel={(e) => { e.preventDefault(); onDismiss(); }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onDismiss(); }}
    >
      <div className="quick-open-panel">
        <div className="quick-open-input">
          <Icon name="search" size={20} />
          <input
            ref={input}
            role="combobox"
            aria-label={t('Tìm ghi chú hoặc công việc')}
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-activedescendant={selectedId}
            aria-autocomplete="list"
            placeholder={t('Tìm ghi chú hoặc công việc…')}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={handleInputKey}
          />
          <button type="button" className="btn-subtle quick-open-close" onClick={onDismiss} aria-label={t('Đóng')}><kbd>Esc</kbd></button>
        </div>
        {hits.length > 0 && <p className="quick-open-label" id={`${listId}-label`}>{commandMode ? t('Lệnh') : term ? t('Kết quả') : t('Gần đây')}</p>}
        <ul id={listId} role="listbox" aria-labelledby={hits.length ? `${listId}-label` : undefined} hidden={!hits.length} className="quick-open-results">
          {hits.map((hit) => (
            <li
              key={`${hit.kind}-${hit.id}`}
              id={optionId(hit)}
              role="option"
              aria-selected={hit === selected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => open(hit)}
            >
              <Icon name={hit.kind === 'command' ? hit.icon : hit.kind === 'doc' ? 'file' : 'tasks'} />
              <span className="quick-open-hit">
                <strong>{hit.title}</strong>
                {hit.path && <small>{hit.path}</small>}
                {hit.kind === 'task' && <small>{t('Công việc')}</small>}
                {hit.kind === 'command' && !commandMode && <small>{t('Lệnh')}</small>}
                {hit.snippet && <small><Snippet text={hit.snippet} /></small>}
              </span>
            </li>
          ))}
        </ul>
        {!commandMode && current?.failed && <p className="quick-open-message error" role="alert">{t('Không tải được kết quả. Hãy thử tìm lại.')}</p>}
        {!commandMode && !current && <p className="quick-open-message" role="status">{t('Đang tải…')}</p>}
        {(commandMode || (current && !current.failed)) && !hits.length && (
          <p className="quick-open-message" role="status">{term ? t('Không tìm thấy kết quả.') : t('Gõ tên hoặc nội dung ghi chú để tìm.')}</p>
        )}
        <footer className="quick-open-footer">
          <span><kbd>↑</kbd> <kbd>↓</kbd> {t('Chọn')} <kbd>↵</kbd> {t('Mở')} · <kbd>&gt;</kbd> {t('Lệnh')}</span>
          <button className="btn-subtle" type="button" onClick={() => { onDismiss(); navigate({ name: 'search', q: term }); }}>{t('Tìm kiếm đầy đủ')}</button>
        </footer>
      </div>
    </dialog>
  );
}
