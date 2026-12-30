import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import DbView from './DbView';
import ConflictBanner, { type Banner } from '../doc/ConflictBanner';
import { createAutosaver, type Autosaver, type SaveState } from '../doc/autosave';
import { convertFileSrc } from '@tauri-apps/api/core';
import { createEditor, resolveHref, type EditorHandle } from '../editor';
import { api } from '../lib/ipc';
import { onWsChanged } from '../lib/events';
import { bumpDocs, getState, navigate, registerFlusher, useAppState, type Route } from '../lib/store';
import type { DocMeta, Project } from '../lib/types';
import DocTasksPanel from './DocTasksPanel';
import DocBacklinks from './DocBacklinks';
import DocCode from './DocCode';
import DocAi from './DocAi';
import DocOutline from './DocOutline';
import { setTheme, useTheme } from '../lib/theme';
import { appendText } from '../lib/ai';
import { AddProp, blank, PageIcon, PropList } from './DocProps';
import { freeKey, headOf, parseRange, readFront, setProp, STATUSES, type Prop, type PropValue } from '../lib/props';
import { resolveProjectPath, syncDocProject } from '../lib/projectMap';
import { isFavorite, pushRecent, toggleFavorite, usePins } from '../lib/pins';
import { Icon } from '../ui';
import { fileTitle, retitle } from '../lib/titles';
import { errText, t, tk } from '../lib/i18n';

const LABEL: Record<SaveState, string> = {
  clean: tk('Đã lưu'), dirty: tk('Chưa lưu'), saving: tk('Đang lưu…'), conflict: tk('Xung đột'), error: tk('Lỗi khi lưu'),
};
const msg = errText;

interface Active { saver: Autosaver; editor: EditorHandle; meta: DocMeta; hash: string }
type ToolPanel = 'props' | 'tasks' | 'links' | 'code' | 'ai' | null;

export { fileTitle, retitle } from '../lib/titles';

const OUTLINE_KEY = 'ninote.outline';

/** Anchored popup container that closes cleanly on outside press or Escape without double-toggling its trigger. */
function ToolPopup({
  open, label, wide, onClose, trigger, children,
}: {
  open: boolean;
  label: string;
  wide?: boolean;
  onClose: () => void;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <div ref={wrapRef} className="doc-tool-wrap">
      {trigger}
      {open && (
        <div role="dialog" aria-label={label} className={`doc-popup${wide ? ' doc-popup-wide' : ''}`}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Notion/Obsidian-style inline title: editing it renames the note's file (and its leading H1 when it matches). */
function DocTitle({ meta, onCommit, focus }: { meta: DocMeta; onCommit: (title: string) => Promise<void>; focus?: boolean }) {
  const [value, setValue] = useState(meta.title);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setValue(meta.title), [meta.title]);
  useEffect(() => {
    if (!focus) return;
    input.current?.focus();
    input.current?.select();
  }, [focus]);
  const commit = async () => {
    const t = fileTitle(value);
    if (!t || t === meta.title) return setValue(meta.title);
    await onCommit(t).catch(() => setValue(meta.title));
  };
  return (
    <h1 className="doc-title">
      <input
        ref={input}
        className="doc-title-input" aria-label={t('Tiêu đề ghi chú')} value={value} placeholder={t('Không tiêu đề')} spellCheck={false}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
            document.querySelector<HTMLElement>('.doc-editor .ProseMirror, .doc-editor .cm-content')?.focus();
          } else if (e.key === 'Escape') {
            setValue(meta.title);
            queueMicrotask(() => (e.target as HTMLInputElement).blur());
          }
        }}
      />
    </h1>
  );
}

/** Project = top-level folder, category = sub-folder: changing either moves the note's file. */
function DocLocation({ meta, onMoved, onError }: { meta: DocMeta; onMoved: (m: DocMeta) => void; onError: (e: unknown) => void }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [projects, setProjects] = useState<Project[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  useEffect(() => {
    api.projectList().then(setProjects, () => setProjects([]));
    api.folderList().then(setFolders, () => setFolders([]));
  }, [docsVersion]);

  const parts = meta.path.split('/');
  const name = parts[parts.length - 1];
  const dir = parts.slice(0, -1);
  const project = dir.length ? projects.find((p) => p.folder.toLowerCase() === dir[0].toLowerCase()) : undefined;
  const category = project ? dir.slice(1).join('/') : '';
  const prefix = project ? `${project.folder.toLowerCase()}/` : '';
  const cats = project ? folders.filter((f) => f.toLowerCase().startsWith(prefix)).map((f) => f.slice(prefix.length)) : [];

  const move = async (to: string) => {
    try {
      const m = await api.docRename(meta.id, `${to ? `${to}/` : ''}${name}`);
      await syncDocProject(meta.id, to, projects);
      onMoved(m);
      bumpDocs();
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="doc-location">
      <label>
        <span className="doc-location-head"><Icon name="project" size={12} />{t('Dự án')}</span>
        <select aria-label={t('Dự án')} value={project?.folder ?? ''} onChange={(e) => void move(e.target.value)}>
          <option value="">{t('Không thuộc dự án')}</option>
          {projects.map((p) => <option key={p.id} value={p.folder}>{p.name}</option>)}
        </select>
      </label>
      <label>
        <span className="doc-location-head"><Icon name="folder" size={12} />Category</span>
        <select aria-label="Category" disabled={!project} value={category} onChange={(e) => project && void move(e.target.value ? `${project.folder}/${e.target.value}` : project.folder)}>
          <option value="">{t('Không có category')}</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Compact summary label for a property chip under the title. */
function chipSummary(p: Prop): string {
  if (p.type === 'check') return p.value === 'true' ? t('Đã chọn') : t('Chưa chọn');
  if (p.type === 'tags') return p.items.length ? p.items.join(', ') : t('Trống');
  if (p.type === 'range') {
    const [s, e] = parseRange(p.value);
    if (!s) return t('Trống');
    const fmt = (d: string) => d.split('-').slice(1).reverse().join('/');
    return s === e ? fmt(s) : `${fmt(s)} → ${fmt(e)}`;
  }
  return p.value || t('Trống');
}

/** Open the sidebar at a folder of the current note. */
function revealFolder(path: string) {
  setTheme({ sidebarCollapsed: false });
  requestAnimationFrame(() => {
    const details = document.querySelector<HTMLDetailsElement>(`.sidebar details[data-path="${CSS.escape(path)}"]`);
    if (!details) return;
    for (let d: Element | null | undefined = details; d; d = d.parentElement?.closest('details')) (d as HTMLDetailsElement).open = true;
    details.querySelector('summary')?.focus();
    details.scrollIntoView?.({ block: 'nearest' });
  });
}

export default function DocView({ route, embedded = false }: { route: Extract<Route, { name: 'doc' }>; embedded?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [save, setSave] = useState<SaveState>('clean');
  const [banner, setBanner] = useState<Banner | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [head, setHead] = useState(''); // frontmatter block: page icon + properties
  const [panel, setPanel] = useState<ToolPanel>(null);
  const [outline, setOutline] = useState(() => localStorage.getItem(OUTLINE_KEY) === '1');
  const [projects, setProjects] = useState<Project[]>([]);
  const docsVersion = useAppState((s) => s.docsVersion);
  const front = useMemo(() => readFront(head), [head]);
  const act = useRef<Active | null>(null);

  useEffect(() => {
    api.projectList().then(setProjects, () => setProjects([]));
  }, [docsVersion]);

  const currentProject = useMemo(
    () => (meta ? resolveProjectPath(meta.path, projects).project : null),
    [meta, projects],
  );

  useEffect(() => {
    const id = route.id;
    let cancelled = false;
    let cleanup = () => {};
    setMeta(null); setBanner(null); setError(null); setReady(false); setSave('clean'); setHead(''); setPanel(null);
    (async () => {
      const doc = await api.docRead(id);
      if (cancelled || !host.current) return;
      const a = { meta: doc.meta, hash: doc.hash } as Active;
      a.saver = createAutosaver({
        docId: id,
        baseHash: doc.hash,
        onState: (s, err) => {
          setSave(s);
          if (s === 'conflict') setBanner((b) => b ?? 'changed');
          setError(s === 'error' && err ? err.message : null);
        },
        onSaved: (r) => {
          a.hash = r.hash;
          a.meta = r.meta;
          setMeta(r.meta);
        },
      });
      setHead(headOf(doc.content));
      a.editor = createEditor(host.current, doc.content, (c) => { a.saver.change(c); setHead(headOf(c)); }, {
        links: {
          list: async () => (await api.docList()).map((d) => ({ title: d.title, path: d.path })),
          current: () => a.meta.path,
          open: async (path) => {
            const hit = (await api.docList()).find((d) => d.path.toLowerCase() === path.toLowerCase());
            if (hit) navigate({ name: 'doc', id: hit.id });
            else setError(t('Không tìm thấy ghi chú: {path}', { path }));
          },
        },
        // images: files in `assets/` next to the note, shown through Tauri's asset protocol
        images: {
          url: (src) => {
            const p = resolveHref(a.meta.path, src, false);
            const root = getState().workspace?.root;
            return p && root ? convertFileSrc(`${root}/${p}`) : /^data:image\//i.test(src) ? src : null;
          },
          save: (f) => api.assetSave(a.meta.path, f),
          error: (m) => setError(m),
        },
        // inline databases: a separate React root inside the editor's node view
        database: (dom, attrs, set) => {
          const root = createRoot(dom);
          const render = (x: typeof attrs) => root.render(<DbView attrs={x} set={set} notePath={() => a.meta.path} />);
          render(attrs);
          return { update: render, destroy: () => void setTimeout(() => root.unmount()) };
        },
      });
      act.current = a;
      setMeta(doc.meta);
      setReady(true);
      pushRecent(id);

      const unreg = registerFlusher(() => a.saver.flush());
      const onBlur = () => void a.saver.flush();
      window.addEventListener('blur', onBlur);
      const unlistenP = onWsChanged(async (c) => {
        if (c.removed.includes(id)) return setBanner('removed');
        if (!c.changed.includes(id) && !c.renamed.includes(id)) return;
        try {
          const d = await api.docRead(id);
          if (cancelled) return;
          a.meta = d.meta;
          setMeta(d.meta);
          if (d.hash === a.hash) return; // our own write, or rename only
          if (a.saver.state === 'clean') {
            a.editor.setContent(d.content);
            setHead(headOf(d.content));
            a.saver.rebase(d.hash);
            a.hash = d.hash;
          } else setBanner('changed');
        } catch (e) {
          setError(msg(e));
        }
      });
      cleanup = () => {
        unreg();
        window.removeEventListener('blur', onBlur);
        void unlistenP.then((u) => u());
        // unmount: flush, then destroy
        void a.saver.flush().catch(() => {}).finally(() => {
          a.saver.dispose();
          a.editor.destroy();
        });
        act.current = null;
      };
    })().catch((e) => !cancelled && setError(msg(e)));
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [route.id]);

  const run = async (fn: (a: Active) => Promise<void>) => {
    const a = act.current;
    if (!a) return;
    setBusy(true);
    try {
      await fn(a);
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };

  const useDisk = () =>
    run(async (a) => {
      await api.recoverySave(a.meta.path, a.editor.getContent());
      const d = await api.docRead(route.id);
      a.editor.setContent(d.content);
      setHead(headOf(d.content));
      a.saver.rebase(d.hash);
      a.hash = d.hash;
      a.meta = d.meta;
      setMeta(d.meta);
      setBanner(null);
    });
  const keepMine = () =>
    run(async (a) => {
      await a.saver.keepMine();
      if (a.saver.state === 'clean') setBanner(null);
    });
  const leave = (a: Active) => {
    a.saver.rebase(a.hash); // nothing left to autosave for this note
    bumpDocs();
  };
  const recreate = () =>
    run(async (a) => {
      const m = await api.docCreate(a.meta.path, a.editor.getContent());
      leave(a);
      navigate({ name: 'doc', id: m.id });
    });
  const close = () =>
    run(async (a) => {
      if (a.saver.state !== 'clean') await api.recoverySave(a.meta.path, a.editor.getContent());
      leave(a);
      navigate({ name: 'search' });
    });

  const rename = async (title: string) => {
    const a = act.current;
    if (!a) return;
    try {
      const dir = a.meta.path.includes('/') ? a.meta.path.slice(0, a.meta.path.lastIndexOf('/') + 1) : '';
      const old = a.meta.title;
      const m = await api.docRename(route.id, `${dir}${title}.md`);
      a.meta = m;
      const cur = a.editor.getContent();
      let next = retitle(cur, old, title);
      // frontmatter `title:` wins over file name and H1: keep it in step
      if (/^title:/m.test(headOf(next))) next = setProp(next, 'title', { type: 'text', value: title, items: [] });
      if (next !== cur) {
        a.editor.setContent(next);
        a.saver.change(next);
      }
      setMeta({ ...m, title });
      bumpDocs();
    } catch (e) {
      setError(msg(e));
      throw e;
    }
  };

  /** Rewrite the note's frontmatter through the editor (same autosave path as typing). */
  const editFront = (f: (c: string) => string) => {
    const a = act.current;
    if (!a) return null;
    const cur = a.editor.getContent();
    const next = f(cur);
    if (next === cur) return null;
    a.editor.setContent(next);
    a.saver.change(next);
    setHead(headOf(next));
    return a;
  };
  const setIcon = (icon: string | null) => {
    const a = editFront((c) => setProp(c, 'icon', icon ? { type: 'text', value: icon, items: [] } : null));
    // sidebar / home cards read the icon from the index: save now, then refresh them
    if (a) void a.saver.flush().then(bumpDocs, () => {});
  };
  const setP = (key: string, v: PropValue | null, renameKey?: string) => void editFront((c) => setProp(c, key, v, renameKey));
  const addP = (type: PropValue['type']) => {
    const base = t({ text: 'Văn bản', select: 'Phân loại', date: 'Ngày', range: 'Thời gian', status: 'Trạng thái', tags: 'Tags', check: 'Hộp kiểm' }[type]); // i18n-ignore: keys listed in en/docs
    editFront((c) => setProp(c, freeKey(c, base), blank(type)));
  };

  usePins();
  const fav = isFavorite(route.id);
  const folders = meta ? meta.path.split('/').slice(0, -1) : [];
  const aiOn = useTheme().aiEnabled;
  const togglePanel = (p: Exclude<ToolPanel, null>) => setPanel((cur) => (cur === p ? null : p));

  return (
    <section className={`doc-view${embedded ? ' is-embedded' : ''}`}>
      <div className="doc-topbar">
        <div className="doc-topbar-left">
          <nav className="crumbs" aria-label={t('Vị trí ghi chú')} title={meta?.path}>
            <button type="button" className="crumb" onClick={() => navigate({ name: 'dashboard' })}>{t('Trang')}</button>
            {folders.map((f, i) => (
              <span key={i} style={{ display: 'contents' }}>
                <Icon name="chevron" size={12} />
                <button type="button" className="crumb" onClick={() => revealFolder(folders.slice(0, i + 1).join('/'))}>{f}</button>
              </span>
            ))}
            {meta && (
              <>
                <Icon name="chevron" size={12} />
                <span className="doc-path">{meta.path.split('/').pop()}</span>
              </>
            )}
          </nav>
        </div>

        <div className="doc-topbar-actions">
          <span className={`save-state is-${save}`}>
            <span className={`status-dot status-${save}`} aria-hidden />
            <span role="status" className="doc-save-state">{t(LABEL[save])}</span>
          </span>

          {ready && meta && (
            <ToolPopup
              open={panel === 'props'}
              label={t('Thuộc tính ghi chú')}
              wide
              onClose={() => setPanel(null)}
              trigger={
                <button
                  type="button"
                  className={`doc-tool-btn${panel === 'props' ? ' is-open' : ''}`}
                  aria-expanded={panel === 'props'}
                  onClick={() => togglePanel('props')}
                >
                  <Icon name="sliders" size={14} />
                  <span>{t('Thuộc tính')}</span>
                  {front.props.length > 0 && <span className="badge">{front.props.length}</span>}
                </button>
              }
            >
              <div className="doc-popup-head">
                <h2>{t('Thuộc tính & Vị trí')}</h2>
                <button type="button" className="icon-btn" aria-label={t('Đóng thuộc tính')} onClick={() => setPanel(null)}>
                  <Icon name="close" size={14} />
                </button>
              </div>
              <div className="doc-popup-section">
                <span className="doc-popup-label">{t('Vị trí lưu')}</span>
                <DocLocation
                  meta={meta}
                  onError={(e) => setError(msg(e))}
                  onMoved={(m) => {
                    if (act.current) act.current.meta = m;
                    setMeta(m);
                  }}
                />
              </div>
              <div className="doc-popup-section">
                <span className="doc-popup-label">{t('Thuộc tính trang')}</span>
                {front.props.length > 0 && <PropList props={front.props} onSet={setP} />}
                <AddProp onAdd={addP} />
              </div>
            </ToolPopup>
          )}

          {ready && (
            <ToolPopup
              open={panel === 'tasks'}
              label={t('Công việc của ghi chú')}
              onClose={() => setPanel(null)}
              trigger={
                <button
                  type="button"
                  className={`doc-tool-btn${panel === 'tasks' ? ' is-open' : ''}`}
                  aria-expanded={panel === 'tasks'}
                  onClick={() => togglePanel('tasks')}
                >
                  <Icon name="tasks" size={14} />
                  <span>{t('Công việc')}</span>
                </button>
              }
            >
              <DocTasksPanel docId={route.id} project={currentProject} />
            </ToolPopup>
          )}

          {ready && (
            <ToolPopup
              open={panel === 'links'}
              label={t('Liên kết đến ghi chú')}
              onClose={() => setPanel(null)}
              trigger={
                <button
                  type="button"
                  className={`doc-tool-btn${panel === 'links' ? ' is-open' : ''}`}
                  aria-expanded={panel === 'links'}
                  onClick={() => togglePanel('links')}
                >
                  <Icon name="link" size={14} />
                  <span>{t('Liên kết')}</span>
                </button>
              }
            >
              <DocBacklinks docId={route.id} />
            </ToolPopup>
          )}

          {ready && (
            <ToolPopup
              open={panel === 'code'}
              label={t('Mã nguồn liên quan')}
              wide
              onClose={() => setPanel(null)}
              trigger={
                <button
                  type="button"
                  className={`doc-tool-btn${panel === 'code' ? ' is-open' : ''}`}
                  aria-expanded={panel === 'code'}
                  onClick={() => togglePanel('code')}
                >
                  <Icon name="open" size={14} />
                  <span>{t('Mã nguồn')}</span>
                </button>
              }
            >
              <DocCode
                repo={front.props.find((p) => p.key === 'repo')?.value || null}
                task={() => {
                  const c = act.current?.editor.getContent() ?? '';
                  return `${meta?.title ?? ''}\n${c.slice(headOf(c).length)}`;
                }}
                onRepo={(path) => setP('repo', path ? { type: 'text', value: path, items: [] } : null)}
              />
            </ToolPopup>
          )}

          {ready && aiOn && (
            <ToolPopup
              open={panel === 'ai'}
              label={t('AI cục bộ')}
              wide
              onClose={() => setPanel(null)}
              trigger={
                <button
                  type="button"
                  className={`doc-tool-btn${panel === 'ai' ? ' is-open' : ''}`}
                  aria-expanded={panel === 'ai'}
                  onClick={() => togglePanel('ai')}
                >
                  <Icon name="edit" size={14} />
                  <span>{t('AI')}</span>
                </button>
              }
            >
              <DocAi content={() => act.current?.editor.getContent() ?? ''} onInsert={(text) => void editFront((c) => appendText(c, text))} />
            </ToolPopup>
          )}

          {ready && !embedded && (
            <button
              type="button"
              className={`doc-tool-btn${outline ? ' is-open' : ''}`}
              aria-pressed={outline}
              onClick={() => { localStorage.setItem(OUTLINE_KEY, outline ? '0' : '1'); setOutline(!outline); }}
            >
              <Icon name="outline" size={14} />
              <span>{t('Mục lục')}</span>
            </button>
          )}

          {meta && (
            <button
              type="button"
              className={`btn-subtle doc-fav${fav ? ' is-on' : ''}`}
              aria-pressed={fav}
              onClick={() => toggleFavorite(route.id)}
              title={fav ? t('Bỏ khỏi Yêu thích') : t('Thêm vào Yêu thích')}
            >
              {fav ? '★' : '☆'}
            </button>
          )}
        </div>
      </div>

      <div className="doc-body">
      <div className="doc-main">
        <header className="doc-head">
          {ready && (
            <div className={`doc-adds${front.icon ? ' has-icon' : ''}`}>
              <PageIcon icon={front.icon} onPick={setIcon} />
              {!front.props.length && (
                <button type="button" className="btn-subtle doc-add" onClick={() => setPanel('props')}>
                  <Icon name="plus" size={14} />
                  {t('Thêm thuộc tính')}
                </button>
              )}
            </div>
          )}
          {meta ? <DocTitle meta={meta} onCommit={rename} focus={route.focusTitle} /> : <h1 className="sr-only">{t('Không tiêu đề')}</h1>}
          {ready && front.props.length > 0 && (
            <div className="doc-prop-chips" aria-label={t('Tóm tắt thuộc tính')}>
              {front.props.map((p) => {
                const statusIdx = p.type === 'status' ? STATUSES.indexOf(p.value) : -1;
                return (
                  <button
                    key={p.key}
                    type="button"
                    className={`doc-prop-chip${statusIdx > 0 ? ` s-${statusIdx}` : ''}`}
                    title={t('Bấm để chỉnh sửa thuộc tính')}
                    onClick={() => setPanel('props')}
                  >
                    <span className="chip-k">{p.key}:</span>
                    <span>{chipSummary(p)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {(error || banner) && (
          <div className="doc-alerts">
            {error && <p role="alert">{error}</p>}
            {banner && (
              <ConflictBanner
                kind={banner}
                dirty={save !== 'clean'}
                busy={busy}
                onUseDisk={useDisk}
                onKeepMine={keepMine}
                onRecreate={recreate}
                onClose={close}
              />
            )}
          </div>
        )}
        <div ref={host} className="doc-editor" aria-label={t('Trình soạn thảo')} />
      </div>
      {outline && ready && !embedded && <DocOutline key={route.id} host={host} />}
      </div>
    </section>
  );
}
