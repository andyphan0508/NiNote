import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import type { DbAttrs } from '../editor';
import { fold } from '../editor/block/blocks';
import { api } from '../lib/ipc';
import { parseRange, pillTone, readFront, setProp, STATUSES, type Prop, type PropType, type PropValue } from '../lib/props';
import { bumpDocs, useAppState } from '../lib/store';
import { fileTitle, retitle } from '../lib/titles';
import type { DocMeta, DocRow } from '../lib/types';
import { Icon } from '../ui';
import DbNoteModal from './DbNoteModal';
import { AddProp, TYPES, Value } from './DocProps';
import { newNote } from './Sidebar';
import { errText, t } from '../lib/i18n';

interface Row { meta: DocMeta; props: Map<string, Prop> }
interface Col { key: string; type: PropType }
type Sort = { key: string; dir: 1 | -1 } | null;

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const stem = (p: string) => p.split('/').pop()!.replace(/\.md$/i, '');
/** `folder` (relative to the note's folder, '/'-separated) → workspace path; '..' and empty segments dropped. */
export const dbFolder = (notePath: string, folder: string) =>
  [...dirOf(notePath).split('/'), ...folder.split('/').map(fileTitle)].filter((s) => s && s !== '..').join('/');
const empty = (type: PropType): PropValue => ({ type, value: type === 'status' ? STATUSES[0] : type === 'check' ? 'false' : '', items: [] });
const cell = (r: Row, c: Col): Prop => {
  const existing = r.props.get(c.key);
  if (!existing) return { key: c.key, type: c.type, value: '', items: [], readonly: false };
  return existing.type === c.type ? existing : { ...existing, type: c.type };
};
const sortVal = (r: Row, key: string) => {
  if (key === '') return r.meta.title;
  const p = r.props.get(key);
  if (!p) return '';
  return p.type === 'status' ? String(STATUSES.indexOf(p.value) + 1 || 9) + p.value : p.type === 'tags' ? p.items.join(', ') : p.value;
};
const msg = errText;

const COL_TYPES_KEY = (folder: string) => `ninote.db.coltypes.${folder}`;
function loadColTypes(folder: string): Record<string, PropType> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(COL_TYPES_KEY(folder)) || '{}') as Record<string, PropType>;
  } catch {
    return {};
  }
}

/** Read-modify-write another note (it is not open in an editor), guarded by its hash. */
async function write(id: number, f: (c: string) => string) {
  const d = await api.docRead(id);
  const next = f(d.content);
  if (next !== d.content) await api.docSave(id, next, d.hash);
}

/** Notion-style inline database over a folder of notes: table, grouped table, or board, with Select pills & Center Peek. */
export default function DbView({ attrs, set, notePath }: { attrs: DbAttrs; set: (a: Partial<DbAttrs>) => void; notePath: () => string }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const folder = attrs.folder ? dbFolder(notePath(), attrs.folder) : '';
  const [rows, setRows] = useState<DocRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filterKey, setFilterKey] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [sort, setSort] = useState<Sort>(null);
  const [groupBy, setGroupBy] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [colTypes, setColTypes] = useState<Record<string, PropType>>(() => (folder ? loadColTypes(folder) : {}));
  const [setup, setSetup] = useState(!attrs.folder);
  const [draft, setDraft] = useState(attrs.folder || fileTitle(stem(notePath())) || 'Database');
  const [fresh, setFresh] = useState<number | null>(null);
  const [peekId, setPeekId] = useState<number | null>(null);

  useEffect(() => {
    if (!folder) return;
    setColTypes(loadColTypes(folder));
    api.docFolder(folder).then(setRows, (e) => setError(msg(e)));
  }, [folder, docsVersion]);

  const all = useMemo<Row[]>(() => (rows ?? []).map((r) => ({ meta: r.meta, props: new Map(readFront(r.head).props.map((p) => [p.key, p])) })), [rows]);
  const cols = useMemo(() => {
    const out: Col[] = [];
    for (const r of all) {
      for (const p of r.props.values()) {
        if (!out.some((c) => c.key === p.key)) {
          out.push({ key: p.key, type: colTypes[p.key] ?? p.type });
        }
      }
    }
    return out;
  }, [all, colTypes]);

  /** Distinct option values per column (used by Notion-style Select cells). */
  const optionsByCol = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const c of cols) {
      if (c.type !== 'select') continue;
      const vals = new Set<string>();
      for (const r of all) {
        const v = r.props.get(c.key)?.value?.trim();
        if (v) vals.add(v);
      }
      map.set(c.key, [...vals].sort((a, b) => a.localeCompare(b, 'vi')));
    }
    return map;
  }, [all, cols]);

  const groupableCols = useMemo(
    () => cols.filter((c) => c.type === 'select' || c.type === 'status' || c.type === 'tags'),
    [cols],
  );

  // a filtered column can disappear (last value removed): then there is no filter, not zero rows
  const activeFilter = cols.some((c) => c.key === filterKey) ? filterKey : '';

  const shown = useMemo(() => {
    const f = fold(q).trim();
    const list = all.filter((r) => {
      const searchMatch = !f || fold([r.meta.title, ...[...r.props.values()].flatMap((p) => [p.value, ...p.items])].join(' ')).includes(f);
      const p = r.props.get(activeFilter);
      const propertyMatch = !activeFilter || !filterValue.trim() || fold([p?.value ?? '', ...(p?.items ?? [])].join(' ')).includes(fold(filterValue.trim()));
      return searchMatch && propertyMatch;
    });
    if (sort) list.sort((a, b) => sort.dir * sortVal(a, sort.key).localeCompare(sortVal(b, sort.key), 'vi', { numeric: true }));
    return list;
  }, [all, q, sort, activeFilter, filterValue]);

  const emptyNote = rows && shown.length === 0 && <p className="db-empty">{all.length ? t('Không có hàng nào khớp bộ lọc.') : t('Chưa có hàng nào. Bấm "Mới" để thêm ghi chú đầu tiên.')}</p>;

  const setColType = (key: string, type: PropType) => {
    const next = { ...colTypes, [key]: type };
    setColTypes(next);
    try {
      if (folder) globalThis.localStorage?.setItem(COL_TYPES_KEY(folder), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      bumpDocs();
    } catch (e) {
      setError(msg(e));
    }
  };
  const setCell = (r: Row, key: string, v: PropValue | null) => void run(() => write(r.meta.id, (c) => setProp(c, key, v)));
  const rename = (r: Row, title: string) =>
    void run(async () => {
      const t = fileTitle(title);
      if (!t || t === r.meta.title) return;
      await api.docRename(r.meta.id, `${dirOf(r.meta.path)}/${t}.md`);
      await write(r.meta.id, (c) => retitle(c, r.meta.title, t));
    });
  const add = (extra?: [string, PropValue]) =>
    void run(async () => {
      let content = '';
      for (const c of cols) content = setProp(content, c.key, empty(c.type));
      if (extra) content = setProp(content, ...extra);
      setFresh((await newNote(folder, content)).id);
    });
  const addCol = (type: PropType) =>
    void run(async () => {
      const base = t(TYPES.find(([ty]) => ty === type)![1]);
      let key = base;
      for (let i = 2; cols.some((c) => c.key.toLowerCase() === key.toLowerCase()); i++) key = `${base} ${i}`;
      setColType(key, type);
      for (const r of all) await write(r.meta.id, (c) => setProp(c, key, empty(type)));
    });

  if (setup || !folder)
    return (
      <form
        className="db db-setup"
        onSubmit={(e) => {
          e.preventDefault();
          const f = draft.split('/').map(fileTitle).filter((s) => s && s !== '..').join('/');
          if (!f) return;
          setSetup(false);
          set({ folder: f });
        }}
      >
        <span className="db-setup-title"><Icon name="collection" /> Database</span>
        <label>
          {t('Thư mục chứa các hàng (tính từ thư mục của note này)')}
          <input aria-label={t('Thư mục của database')} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <div className="btn-group">
          <button type="submit" className="btn-primary">{attrs.folder ? t('Lưu') : t('Tạo database')}</button>
          {attrs.folder && <button type="button" className="btn-subtle" onClick={() => setSetup(false)}>{t('Huỷ')}</button>}
        </div>
        <p className="muted">{t('Mỗi hàng là một ghi chú trong thư mục này, mỗi cột là một thuộc tính của ghi chú.')}</p>
      </form>
    );

  const boardCol = (groupBy && cols.find((c) => c.key === groupBy)) || cols.find((c) => c.type === 'status') || cols.find((c) => c.type === 'select');
  const boardKey = boardCol?.key ?? 'Trạng thái'; // i18n-ignore: property name written to notes
  const boardType: PropType = boardCol?.type === 'select' ? 'select' : 'status';

  const sortBtn = (key: string, label: string, glyph?: string) => (
    <button
      type="button"
      className="db-th" aria-label={t('Sắp xếp theo {label}', { label })}
      onClick={() => setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null))}
    >
      {glyph && <span className="prop-glyph" aria-hidden>{glyph}</span>}
      <span>{label}</span>
      {sort?.key === key && <span aria-hidden>{sort.dir === 1 ? '▲' : '▼'}</span>}
    </button>
  );

  const title = (r: Row) => (
    <span className="db-title">
      {r.meta.icon ? <span className="db-row-icon" aria-hidden>{r.meta.icon}</span> : <Icon name="file" size={14} />}
      <TitleInput key={r.meta.title} value={r.meta.title} autoFocus={fresh === r.meta.id} onCommit={(t) => rename(r, t)} />
      <button
        type="button"
        className="db-open-pill"
        aria-label={t('Mở {title}', { title: r.meta.title })}
        title={t('Mở ghi chú trong bảng')}
        onClick={() => setPeekId(r.meta.id)}
      >
        <Icon name="open" size={12} />
        <span>{t('MỞ')}</span>
      </button>
    </span>
  );

  const renderRow = (r: Row) => (
    <tr key={r.meta.id}>
      <td>{title(r)}</td>
      {cols.map((c) => (
        <td key={c.key} className="db-cell">
          <Value
            p={{ ...cell(r, c), key: t('{key} của {title}', { key: c.key, title: r.meta.title }) }}
            options={optionsByCol.get(c.key) ?? []}
            onSet={(v) => setCell(r, c.key, v)}
          />
        </td>
      ))}
      <td />
    </tr>
  );

  const activeGroupCol = groupBy ? cols.find((c) => c.key === groupBy) ?? null : null;
  const groupedSections = useMemo(() => {
    if (!activeGroupCol) return null;
    const buckets = new Map<string, Row[]>();
    const addTo = (k: string, r: Row) => {
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(r);
    };
    if (activeGroupCol.type === 'status') {
      for (const s of STATUSES) buckets.set(s, []);
    }
    for (const r of shown) {
      const p = r.props.get(activeGroupCol.key);
      if (activeGroupCol.type === 'tags') {
        if (!p || !p.items.length) addTo('', r);
        else for (const t of p.items) addTo(t, r);
      } else {
        addTo(p?.value?.trim() || '', r);
      }
    }
    return [...buckets.entries()].filter(([, list]) => list.length > 0 || activeGroupCol.type === 'status');
  }, [activeGroupCol, shown]);

  return (
    <div className="db" aria-label={`Database ${folder}`} role="group">
      <div className="db-bar">
        <button type="button" className="db-name" title={t('Đổi thư mục nguồn')} onClick={() => { setDraft(attrs.folder); setSetup(true); }}>
          <Icon name="collection" size={15} />
          <span>{folder.split('/').pop()}</span>
        </button>

        <div className="db-views" role="tablist" aria-label={t('Kiểu xem')}>
          {(['table', 'board', 'list'] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={attrs.view === v} onClick={() => set({ view: v })}>
              {v === 'table' ? t('Bảng') : v === 'board' ? t('Board') : t('Danh sách')}
            </button>
          ))}
        </div>

        {groupableCols.length > 0 && (
          <select
            className="db-groupby"
            aria-label={t('Nhóm theo thuộc tính')}
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value)}
          >
            <option value="">{t('Nhóm: Không')}</option>
            {groupableCols.map((c) => (
              <option key={c.key} value={c.key}>{t('Nhóm: {key}', { key: c.key })}</option>
            ))}
          </select>
        )}

        <input className="db-filter" type="search" aria-label={t('Lọc database')} placeholder={t('Lọc…')} value={q} onChange={(e) => setQ(e.target.value)} />
        {cols.length > 0 && (
          <>
            <select className="db-groupby" aria-label={t('Thuộc tính cần lọc')} value={activeFilter} onChange={(e) => { setFilterKey(e.target.value); setFilterValue(''); }}>
              <option value="">{t('Tất cả thuộc tính')}</option>
              {cols.map((c) => <option key={c.key} value={c.key}>{c.key}</option>)}
            </select>
            {activeFilter && <input className="db-filter" type="search" aria-label={t('Giá trị cần lọc')} placeholder={t('Giá trị…')} value={filterValue} onChange={(e) => setFilterValue(e.target.value)} />}
          </>
        )}
        <button type="button" className="btn-primary db-new" onClick={() => add()}>
          <Icon name="plus" size={14} />{t('Mới')}
        </button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}

      {attrs.view === 'table' ? (
        <div className="db-scroll">
          {groupedSections && activeGroupCol ? (
            <div className="db-groups">
              {groupedSections.map(([gKey, list]) => {
                const isClosed = !!collapsedGroups[gKey];
                return (
                  <section key={gKey || '_empty'} className="db-group">
                    <div className="db-group-head">
                      <button
                        type="button"
                        className="db-group-toggle"
                        aria-expanded={!isClosed}
                        onClick={() => setCollapsedGroups((prev) => ({ ...prev, [gKey]: !prev[gKey] }))}
                      >
                        <span className={`db-group-chev${isClosed ? ' is-closed' : ''}`}><Icon name="chevron" size={12} /></span>
                        {gKey ? (
                          <span className={`prop-pill pill-${pillTone(gKey)}`}>{gKey}</span>
                        ) : (
                          <span className="muted">{t('Chưa phân loại')}</span>
                        )}
                        <span className="badge">{list.length}</span>
                      </button>
                    </div>
                    {!isClosed && (
                      <table className="db-table">
                        <thead>
                          <tr>
                            <th>{sortBtn('', t('Tên'), 'Aa')}</th>
                            {cols.map((c) => <th key={c.key}>{sortBtn(c.key, c.key, TYPES.find(([t]) => t === c.type)![2])}</th>)}
                            <th className="db-addcol">{all.length > 0 && <AddProp onAdd={addCol} />}</th>
                          </tr>
                        </thead>
                        <tbody>{list.map(renderRow)}</tbody>
                      </table>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <table className="db-table">
              <thead>
                <tr>
                  <th>{sortBtn('', t('Tên'), 'Aa')}</th>
                  {cols.map((c) => <th key={c.key}>{sortBtn(c.key, c.key, TYPES.find(([t]) => t === c.type)![2])}</th>)}
                  <th className="db-addcol">{all.length > 0 && <AddProp onAdd={addCol} />}</th>
                </tr>
              </thead>
              <tbody>{shown.map(renderRow)}</tbody>
              {all.length > 0 && (
                <tfoot>
                  <tr className="db-foot-row">
                    <td colSpan={cols.length + 2}>
                      <div className="db-foot">
                        <button type="button" className="btn-subtle db-foot-add" onClick={() => add()}>
                          <Icon name="plus" size={13} />
                          <span>{t('Thêm trang mới')}</span>
                        </button>
                        <span className="db-count">COUNT {shown.length}</span>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
          {emptyNote}
        </div>
      ) : attrs.view === 'board' ? (
        <Board
          rows={shown}
          statusKey={boardKey}
          boardType={boardType}
          cols={cols}
          title={title}
          onMove={(r, v) => setCell(r, boardKey, { type: boardType, value: v, items: [] })}
          onAdd={(v) => add([boardKey, { type: boardType, value: v, items: [] }])}
        />
      ) : (
        <div className="db-scroll">
          <ul className="db-list">
            {shown.map((r) => <li key={r.meta.id}>{title(r)}</li>)}
          </ul>
          {emptyNote}
        </div>
      )}

      {peekId !== null && (
        <DbNoteModal
          docId={peekId}
          contextLabel={folder.split('/').pop() || 'Database'}
          onClose={() => setPeekId(null)}
        />
      )}
    </div>
  );
}

function TitleInput({ value, autoFocus, onCommit }: { value: string; autoFocus: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input
      className="db-title-input" aria-label={t('Tên {name}', { name: value })} value={v} autoFocus={autoFocus} spellCheck={false}
      onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') setV(value);
      }}
    />
  );
}

function Board({ rows, statusKey, boardType, cols, title, onMove, onAdd }: {
  rows: Row[]; statusKey: string; boardType: PropType; cols: Col[]; title: (r: Row) => ReactNode;
  onMove: (r: Row, value: string) => void; onAdd: (value: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const val = (r: Row) => r.props.get(statusKey)?.value ?? '';
  const baseGroups = boardType === 'status' ? STATUSES : [];
  const groups = [...baseGroups, ...new Set(rows.map(val).filter((v) => v && !baseGroups.includes(v)))];
  if (rows.some((r) => !val(r)) || groups.length === 0) groups.push('');
  const byId = new Map(rows.map((r) => [String(r.meta.id), r]));
  const drop = (g: string) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const r = byId.get(e.dataTransfer.getData('text/x-ninote-row'));
    if (r && val(r) !== g && g) onMove(r, g);
  };
  const extra = cols.filter((c) => c.key !== statusKey && (c.type === 'select' || c.type === 'date' || c.type === 'range' || c.type === 'tags'));
  return (
    <div className="db-board">
      {groups.map((g) => {
        const list = rows.filter((r) => val(r) === g);
        return (
          <section
            key={g || '-'} className={`db-col${over === g ? ' is-over' : ''}`} aria-label={g || t('Chưa phân loại')}
            onDragOver={(e) => { e.preventDefault(); setOver(g); }} onDragLeave={() => setOver(null)} onDrop={drop(g)}
          >
            <h4 className={`db-col-head s-${STATUSES.indexOf(g)}`}>
              {g ? <span className={`prop-pill pill-${pillTone(g)}`}>{g}</span> : <span>{t('Chưa phân loại')}</span>}
              <span className="badge">{list.length}</span>
            </h4>
            {list.map((r) => (
              <article key={r.meta.id} className="db-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-ninote-row', String(r.meta.id))}>
                {title(r)}
                {extra.map((c) => {
                  const p = r.props.get(c.key);
                  if (!p || (!p.value && !p.items.length)) return null;
                  if (c.type === 'select') {
                    return <span key={c.key} className="db-card-meta"><span className={`prop-pill pill-${pillTone(p.value)}`}>{p.value}</span></span>;
                  }
                  if (c.type === 'range') {
                    const [s, e] = parseRange(p.value);
                    const fmt = (d: string) => d.split('-').slice(1).reverse().join('/');
                    return s ? (
                      <span key={c.key} className="db-card-meta">
                        <Icon name="calendar" size={12} />{s === e ? fmt(s) : `${fmt(s)} → ${fmt(e)}`}
                      </span>
                    ) : null;
                  }
                  return (
                    <span key={c.key} className="db-card-meta">
                      {c.type === 'date'
                        ? <><Icon name="calendar" size={12} />{p.value.split('-').reverse().join('/')}</>
                        : p.items.map((tag) => <span key={tag} className={`prop-tag pill-${pillTone(tag)}`}>{tag}</span>)}
                    </span>
                  );
                })}
              </article>
            ))}
            {g && <button type="button" className="btn-subtle db-col-add" onClick={() => onAdd(g)}><Icon name="plus" size={14} />{t('Mới')}</button>}
          </section>
        );
      })}
    </div>
  );
}
