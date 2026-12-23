import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../lib/ipc';
import { pins } from '../lib/pins';
import { navigate, useAppState } from '../lib/store';
import type { SearchHit } from '../lib/types';
import { Icon } from '../ui';
import { t } from '../lib/i18n';
import { openSearchHit, Snippet } from './SearchView';

const LIMIT = 12;

export default function QuickOpen({ onDismiss }: { onDismiss: () => void }) {
  const docsVersion = useAppState((state) => state.docsVersion);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; version: number; hits: SearchHit[]; failed?: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const term = query.trim();
  const current = result?.query === term && result.version === docsVersion ? result : null;
  const hits = current?.hits ?? [];
  const selected = hits[Math.min(active, hits.length - 1)];
  const optionId = (hit: SearchHit) => `${listId}-${hit.kind}-${hit.id}`;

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

  function open(hit: SearchHit) {
    onDismiss();
    openSearchHit(hit);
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
        {hits.length > 0 && <p className="quick-open-label" id={`${listId}-label`}>{term ? t('Kết quả') : t('Gần đây')}</p>}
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
              <Icon name={hit.kind === 'doc' ? 'file' : 'tasks'} />
              <span className="quick-open-hit">
                <strong>{hit.title}</strong>
                {hit.path && <small>{hit.path}</small>}
                {hit.kind === 'task' && <small>{t('Công việc')}</small>}
                {hit.snippet && <small><Snippet text={hit.snippet} /></small>}
              </span>
            </li>
          ))}
        </ul>
        {current?.failed && <p className="quick-open-message error" role="alert">{t('Không tải được kết quả. Hãy thử tìm lại.')}</p>}
        {!current && <p className="quick-open-message" role="status">{t('Đang tải…')}</p>}
        {current && !current.failed && !hits.length && (
          <p className="quick-open-message" role="status">{term ? t('Không tìm thấy kết quả.') : t('Gõ tên hoặc nội dung ghi chú để tìm.')}</p>
        )}
        <footer className="quick-open-footer">
          <span><kbd>↑</kbd> <kbd>↓</kbd> {t('Chọn')} <kbd>↵</kbd> {t('Mở')}</span>
          <button className="btn-subtle" type="button" onClick={() => { onDismiss(); navigate({ name: 'search', q: term }); }}>{t('Tìm kiếm đầy đủ')}</button>
        </footer>
      </div>
    </dialog>
  );
}
