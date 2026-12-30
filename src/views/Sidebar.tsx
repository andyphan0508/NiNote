import { useEffect, useRef, useState } from 'react';
import { getTheme, setTheme, SIDEBAR_WIDTH, useTheme } from '../lib/theme';
import { fileTitle } from '../lib/titles';
import { relHref } from '../editor';
import ContextMenu, { type MenuState } from './ContextMenu';
import { encFolder } from '../editor/block/database';
import { api, isCmdError } from '../lib/ipc';
import { syncDocProject } from '../lib/projectMap';
import { bumpDocs, flushAll, navigate, setState, useAppState } from '../lib/store';
import type { Route } from '../lib/store';
import type { DocMeta, Project, WorkspaceInfo } from '../lib/types';
import { Icon, type IconName } from '../ui';
import { isFavorite, pins, toggleFavorite, usePins } from '../lib/pins';
import { errText, t, tk } from '../lib/i18n';
import { quickOpenShortcut } from './shortcuts';

interface Node { name: string; path: string; dirs: Map<string, Node>; docs: DocMeta[] }

/** Tree from note paths plus folders on disk (so empty projects/categories show too). */
function buildTree(docs: DocMeta[], folders: string[]): Node {
  const root: Node = { name: '', path: '', dirs: new Map(), docs: [] };
  const dir = (parts: string[]) => {
    let n = root;
    for (const p of parts) {
      if (!n.dirs.has(p)) n.dirs.set(p, { name: p, path: n.path ? `${n.path}/${p}` : p, dirs: new Map(), docs: [] });
      n = n.dirs.get(p)!;
    }
    return n;
  };
  for (const f of folders) dir(f.split('/'));
  for (const d of docs) dir(d.path.split('/').slice(0, -1)).docs.push(d);
  return root;
}

const DRAG = 'application/x-ninote-doc';
const COLLAPSED_KEY = 'ninote.sidebar.sections';

function loadCollapsed(): Record<string, boolean> {
  try {
    return { organize: true, ...JSON.parse(globalThis.localStorage?.getItem(COLLAPSED_KEY) || '{}') } as Record<string, boolean>;
  } catch {
    return { organize: true };
  }
}

const base = (p: string) => p.split('/').pop() ?? p;
const closedKey = (root: string) => `ninote.tree.closed:${root}`;
function loadClosed(root: string): Set<string> {
  try {
    return new Set(JSON.parse(globalThis.localStorage?.getItem(closedKey(root)) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
const NAV: [string, IconName, Route][] = [
  [tk('Trang chủ'), 'home', { name: 'dashboard' }],
  [tk('Lịch làm việc'), 'calendar', { name: 'calendar' }],
  [tk('Đồ thị ghi chú'), 'graph', { name: 'graph' }],
  [tk('Việc cần làm'), 'tasks', { name: 'tasks' }],
  [tk('Dự án'), 'project', { name: 'projects' }],
  [tk('Bộ sưu tập'), 'collection', { name: 'collections' }],
];

/** Create a ready-to-use Notion-style Database note with an inline table block. */
export async function createDatabaseNote(dir = '') {
  for (let i = 1; ; i++) {
    const title = i === 1 ? t('Bảng ghi chú') : `${t('Bảng ghi chú')} ${i}`;
    const path = (dir ? `${dir}/` : '') + `${title}.md`;
    const folder = encFolder(title);
    const content = `---\nicon: 🗂️\n---\n<div data-db="${folder}" data-view="table"></div>\n`;
    try {
      const meta = await api.docCreate(path, content);
      await api.folderCreate((dir ? `${dir}/` : '') + title).catch(() => {});
      bumpDocs();
      navigate({ name: 'doc', id: meta.id });
      return meta;
    } catch (e) {
      if (!(isCmdError(e) && e.code === 'already_exists')) throw e;
    }
  }
}

/** Create "Không tiêu đề[ N].md" (inside `dir` if given) with the first free name and open it. */
export async function createUntitled(dir = '', workspace?: WorkspaceInfo) {
  const meta = await newNote(dir);
  const route = { name: 'doc', id: meta.id, focusTitle: true } as const;
  if (workspace) setState({ workspace, route });
  else navigate(route);
}
/** Create "<stem>[ N].md" (untitled by default) in `dir` with the first free name: never overwrites. */
export async function newNote(dir = '', content = '', stem = t('Không tiêu đề')) {
  for (let i = 1; ; i++) {
    const path = (dir ? `${dir}/` : '') + (i === 1 ? `${stem}.md` : `${stem} ${i}.md`);
    try {
      const meta = await api.docCreate(path, content);
      bumpDocs();
      return meta;
    } catch (e) {
      if (!(isCmdError(e) && e.code === 'already_exists')) throw e;
    }
  }
}

export default function Sidebar({ onQuickOpen, hidden }: { onQuickOpen?: () => void; hidden?: boolean }) {
  const workspace = useAppState((s) => s.workspace);
  const docsVersion = useAppState((s) => s.docsVersion);
  const recoveryCount = useAppState((s) => s.recoveryCount);
  const route = useAppState((s) => s.route);
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(loadCollapsed);
  const [renaming, setRenaming] = useState<{ id: number; path: string } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  /** Inline name form: new project (parent ''), new category (parent = folder), or folder rename. */
  const [naming, setNaming] = useState<{ parent: string; rename?: string; value: string } | null>(null);
  const [deletingDir, setDeletingDir] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [undo, setUndo] = useState<{ path: string; content: string } | null>(null);
  const [closed, setClosed] = useState(() => loadClosed(workspace?.root ?? ''));
  const picker = useRef<HTMLInputElement>(null);
  const { sidebarWidth } = useTheme();

  useEffect(() => {
    api.docList().then(setDocs, (e) => setError(errText(e)));
    api.folderList().then(setFolders, () => setFolders([]));
    api.projectList().then(setProjects, () => setProjects([]));
  }, [docsVersion]);

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const flashNotice = (text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3200);
  };

  useEffect(() => setClosed(loadClosed(workspace?.root ?? '')), [workspace?.root]);

  const setFolderOpen = (path: string, open: boolean) =>
    setClosed((prev) => {
      if (prev.has(path) !== open) return prev;
      const next = new Set(prev);
      if (open) next.delete(path);
      else next.add(path);
      try {
        globalThis.localStorage?.setItem(closedKey(workspace?.root ?? ''), JSON.stringify([...next]));
      } catch {
        // ignore
      }
      return next;
    });

  const toggleSection = (key: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        globalThis.localStorage?.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  async function guard(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    }
  }

  const rename = () =>
    guard(async () => {
      if (!renaming) return;
      await api.docRename(renaming.id, renaming.path.trim());
      setRenaming(null);
      bumpDocs();
    });

  const remove = (id: number) =>
    guard(async () => {
      const path = docs.find((d) => d.id === id)?.path;
      // keep the text so the delete can be undone; the file itself also stays in .ninote/trash
      let content: string | null = null;
      try {
        await flushAll();
        content = (await api.docRead(id)).content;
      } catch {
        // unreadable: delete without offering undo
      }
      await api.docDelete(id);
      setDeleting(null);
      setUndo(path && content !== null ? { path, content } : null);
      bumpDocs();
      if (route.name === 'doc' && route.id === id) navigate({ name: 'welcome' });
    });

  const restore = () =>
    guard(async () => {
      if (!undo) return;
      const meta = await api.docCreate(undo.path, undo.content);
      setUndo(null);
      bumpDocs();
      navigate({ name: 'doc', id: meta.id });
    });

  const duplicate = (d: DocMeta) =>
    guard(async () => {
      await flushAll();
      const { content } = await api.docRead(d.id);
      const dir = d.path.includes('/') ? d.path.slice(0, d.path.lastIndexOf('/')) : '';
      const meta = await newNote(dir, content, `${base(d.path).replace(/\.md$/i, '')} ${t('(bản sao)')}`);
      navigate({ name: 'doc', id: meta.id });
    });

  const copyLink = (d: DocMeta) =>
    guard(async () => {
      const current = route.name === 'doc' ? docs.find((x) => x.id === route.id)?.path : undefined;
      await navigator.clipboard.writeText(`[${d.title}](${relHref(current ?? '', d.path)})`);
      flashNotice(t('Đã chép liên kết'));
    });

  const importFiles = (files: File[]) =>
    guard(async () => {
      const failed: string[] = [];
      let done = 0;
      for (const f of files) {
        try {
          const content = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
          await newNote('', content, fileTitle(f.name.replace(/\.(md|markdown)$/i, '')) || t('Không tiêu đề'));
          done++;
        } catch {
          failed.push(f.name);
        }
      }
      if (done) flashNotice(t('Đã nhập {n} ghi chú', { n: done }));
      if (failed.length) setError(t('Không nhập được: {names}', { names: failed.join(', ') }));
    });

  const docMenu = (d: DocMeta, x: number, y: number) => {
    const name = base(d.path);
    const dir = d.path.includes('/') ? d.path.slice(0, d.path.lastIndexOf('/')) : '';
    const targets = [...new Set(['', ...folders, ...docs.map((o) => o.path.split('/').slice(0, -1).join('/'))])].filter((f) => f !== dir).sort();
    setMenu({
      x, y, label: name,
      items: [
        { label: t('Note mới'), icon: 'plus', run: () => void guard(() => createUntitled(dir)) },
        { label: isFavorite(d.id) ? t('Bỏ khỏi Yêu thích') : t('Thêm vào Yêu thích'), icon: 'star', run: () => toggleFavorite(d.id) },
        { label: t('Đổi tên'), icon: 'edit', run: () => setRenaming({ id: d.id, path: d.path }) },
        { label: t('Nhân bản'), icon: 'file', run: () => void duplicate(d) },
        ...(targets.length
          ? [{
              label: t('Chuyển đến…'), icon: 'folder' as const,
              run: () => setMenu({ x, y, label: t('Chuyển đến…'), items: targets.map((f) => ({ label: f || t('Gốc sổ ghi chú'), icon: 'folder' as const, run: () => void moveDoc(d.id, f) })) }),
            }]
          : []),
        { label: t('Chép liên kết'), icon: 'link', run: () => void copyLink(d) },
        { label: t('Xoá'), icon: 'trash', danger: true, run: () => setDeleting(d.id) },
      ],
    });
  };

  const addMenu = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({
      x: r.left, y: r.bottom + 4, label: t('Thêm vào thư mục'),
      items: [
        { label: t('Dự án mới'), icon: 'project', run: () => { if (collapsed.pages) toggleSection('pages'); setNaming({ parent: '', value: '' }); } },
        { label: t('Bảng database'), icon: 'collection', run: () => void guard(() => createDatabaseNote().then(() => {})) },
        { label: t('Nhập file .md'), icon: 'open', run: () => picker.current?.click() },
      ],
    });
  };

  const startResize = (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    const from = e.clientX;
    const width = getTheme().sidebarWidth;
    const move = (ev: PointerEvent) => setTheme({ sidebarWidth: SIDEBAR_WIDTH.clamp(width + ev.clientX - from) });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const submitName = () =>
    guard(async () => {
      if (!naming) return;
      const name = naming.value.trim();
      if (!name) return setNaming(null);
      if (naming.rename) await api.folderRename(naming.rename, `${naming.parent ? `${naming.parent}/` : ''}${name}`);
      else if (!naming.parent) await api.projectCreate(name);
      else await api.folderCreate(`${naming.parent}/${name}`);
      setNaming(null);
      bumpDocs();
    });

  const removeDir = (path: string) =>
    guard(async () => {
      await api.folderDelete(path);
      setDeletingDir(null);
      bumpDocs();
    });

  const moveDoc = (id: number, dir: string) =>
    guard(async () => {
      const d = docs.find((x) => x.id === id);
      if (!d) return;
      const to = `${dir ? `${dir}/` : ''}${base(d.path)}`;
      if (to === d.path) return;
      await api.docRename(id, to);
      const synced = await syncDocProject(id, dir, projects);
      bumpDocs();
      if (synced.project) {
        const taskNote = synced.syncedTasks > 0 ? ` · ${t('đồng bộ {n} công việc', { n: synced.syncedTasks })}` : '';
        flashNotice(t('Đã gán dự án "{name}"', { name: synced.project.name }) + taskNote);
      } else if (dir === '') {
        flashNotice(t('Đã đưa ghi chú ra ngoài dự án'));
      }
    });

  const dropOn = (dir: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG)) return;
      e.preventDefault();
      e.stopPropagation();
      if (dropOver !== dir) setDropOver(dir);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null) && dropOver === dir) {
        setDropOver(null);
      }
    },
    onDrop: (e: React.DragEvent) => {
      const id = Number(e.dataTransfer.getData(DRAG));
      setDropOver(null);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      void moveDoc(id, dir);
    },
  });

  const switchWorkspace = () =>
    guard(async () => {
      await flushAll();
      await api.workspaceClose();
      setState({ workspace: null, route: { name: 'welcome' } });
    });

  function renderDoc(d: DocMeta) {
    if (renaming?.id === d.id)
      return (
        <li key={d.id}>
          <form className="tree-rename" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
            <input
              aria-label={t('Đường dẫn mới')} autoFocus value={renaming.path}
              onChange={(e) => setRenaming({ id: d.id, path: e.target.value })}
              onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
            />
            <div className="btn-group">
              <button type="submit" className="btn-primary">{t('Lưu')}</button>
              <button type="button" className="btn-subtle" onClick={() => setRenaming(null)}>{t('Huỷ')}</button>
            </div>
          </form>
        </li>
      );
    const name = base(d.path);
    const current = route.name === 'doc' && route.id === d.id;
    return (
      <li
        key={d.id}
        draggable
        onDragStart={(e) => e.dataTransfer.setData(DRAG, String(d.id))}
        onDragEnd={() => setDropOver(null)}
      >
        <div className={`tree-row${current ? ' is-current' : ''}`} 
          onContextMenu={(e) => { e.preventDefault(); docMenu(d, e.clientX, e.clientY); }}
          onKeyDown={(e) => {
            if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            docMenu(d, r.left + 24, r.bottom);
          }}
        >
          <button
            className="tree-link" title={d.title} aria-current={current ? 'page' : undefined}
            onClick={() => navigate({ name: 'doc', id: d.id })}
          >
            {d.icon ? <span className="tree-emoji" aria-hidden>{d.icon}</span> : <Icon name="file" />}
            <span>{name}</span>
          </button>
          <div className={`tree-actions${deleting === d.id ? ' is-open' : ''}`}>
            <button className="icon-btn" aria-label={t('Đổi tên {name}', { name })} title={t('Đổi tên')} onClick={() => setRenaming({ id: d.id, path: d.path })}>
              <Icon name="edit" size={14} />
            </button>
            <button className="icon-btn danger" aria-label={t('Xoá {name}', { name })} title={t('Xoá')} onClick={() => setDeleting(d.id)}>
              <Icon name="trash" size={14} />
            </button>
          </div>
        </div>
        {deleting === d.id && (
          <div className="tree-confirm" role="group" aria-label={t('Xác nhận xoá {name}', { name })}>
            <button className="btn-danger" onClick={() => void remove(d.id)}>{t('Xác nhận xoá')}</button>
            <button className="btn-subtle" onClick={() => setDeleting(null)}>{t('Huỷ')}</button>
          </div>
        )}
      </li>
    );
  }

  function nameForm(label: string) {
    if (!naming) return null;
    return (
      <form className="tree-rename" onSubmit={(e) => { e.preventDefault(); void submitName(); }}>
        <input
          aria-label={label} autoFocus value={naming.value}
          onChange={(e) => setNaming({ ...naming, value: e.target.value })}
          onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
        />
        <div className="btn-group">
          <button type="submit" className="btn-primary">{t('Lưu')}</button>
          <button type="button" className="btn-subtle" onClick={() => setNaming(null)}>{t('Huỷ')}</button>
        </div>
      </form>
    );
  }

  const byFolder = new Map(projects.map((p) => [p.folder.toLowerCase(), p]));
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); fn(); };

  function renderDir(n: Node, top: boolean) {
    const project = top ? byFolder.get(n.name.toLowerCase()) : undefined;
    const label = project?.name ?? n.name;
    const parent = n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '';
    const isOver = dropOver === n.path;
    if (naming?.rename === n.path) return <li key={`d:${n.path}`}>{nameForm(t('Tên thư mục mới'))}</li>;
    return (
      <li key={`d:${n.path}`}>
        <details
          data-path={n.path} open={!closed.has(n.path)} onToggle={(e) => setFolderOpen(n.path, e.currentTarget.open)}
          className={isOver ? 'is-drop-over' : undefined} {...dropOn(n.path)}
        >
          <summary title={project ? t('Dự án {name} (kéo ghi chú vào để tự động gán dự án)', { name: label }) : n.path}>
            <span className="chev"><Icon name="chevron" size={12} /></span>
            <Icon name={project ? 'project' : 'folder'} />
            <span className="tree-dir-name">{label}</span>
            <span className={`tree-actions${deletingDir === n.path ? ' is-open' : ''}`}>
              <button className="icon-btn" aria-label={t('Note mới trong {name}', { name: label })} title={t('Note mới')} onClick={stop(() => void guard(() => createUntitled(n.path)))}>
                <Icon name="plus" size={14} />
              </button>
              <button className="icon-btn" aria-label={t('Category mới trong {name}', { name: label })} title={t('Category mới')} onClick={stop(() => setNaming({ parent: n.path, value: '' }))}>
                <Icon name="folder" size={14} />
              </button>
              {!project && (
                <>
                  <button className="icon-btn" aria-label={t('Đổi tên {name}', { name: label })} title={t('Đổi tên')} onClick={stop(() => setNaming({ parent, rename: n.path, value: n.name }))}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button className="icon-btn danger" aria-label={t('Xoá thư mục {name}', { name: label })} title={t('Xoá thư mục')} onClick={stop(() => setDeletingDir(n.path))}>
                    <Icon name="trash" size={14} />
                  </button>
                </>
              )}
            </span>
          </summary>
          {deletingDir === n.path && (
            <div className="tree-confirm" role="group" aria-label={t('Xác nhận xoá thư mục {name}', { name: label })}>
              <button className="btn-danger" onClick={() => void removeDir(n.path)}>{t('Xác nhận xoá')}</button>
              <button className="btn-subtle" onClick={() => setDeletingDir(null)}>{t('Huỷ')}</button>
            </div>
          )}
          {naming && !naming.rename && naming.parent === n.path && nameForm(t('Tên category'))}
          {renderNode(n)}
        </details>
      </li>
    );
  }

  function renderNode(n: Node) {
    const dirs = [...n.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    const files = [...n.docs].sort((a, b) => base(a.path).localeCompare(base(b.path)));
    return (
      <ul className={n.name ? undefined : 'tree'}>
        {dirs.map((d) => renderDir(d, !n.path))}
        {files.map(renderDoc)}
      </ul>
    );
  }

  usePins();
  const byId = new Map(docs.map((d) => [d.id, d]));
  const favorites = pins('fav');
  const quick = (key: string, label: string, ids: number[]) => {
    const list = ids.flatMap((id) => byId.get(id) ?? []);
    const isClosed = !!collapsed[key];
    return list.length > 0 && (
      <div className="nav-section" aria-label={label} role="group">
        <button
          type="button"
          className={`nav-heading nav-heading-btn${isClosed ? ' is-collapsed' : ''}`}
          aria-expanded={!isClosed}
          onClick={() => toggleSection(key)}
        >
          <span>{label}</span>
          <span className="nav-chev"><Icon name="chevron" size={12} /></span>
        </button>
        {!isClosed && list.map((d) => (
          <button
            key={d.id} className="nav-item nav-doc" title={d.path} aria-current={route.name === 'doc' && route.id === d.id ? 'page' : undefined}
            onContextMenu={(e) => { e.preventDefault(); docMenu(d, e.clientX, e.clientY); }}
            onClick={() => navigate({ name: 'doc', id: d.id })}
          >
            {d.icon ? <span className="tree-emoji" aria-hidden>{d.icon}</span> : <Icon name="file" />}
            <span className="nav-doc-title">{d.title}</span>
          </button>
        ))}
      </div>
    );
  };

  const isCur = (r: Route) => route.name === r.name || (r.name === 'dashboard' && route.name === 'welcome');
  const initial = (workspace?.name ?? '?').trim().charAt(0).toUpperCase() || '?';
  const pagesClosed = !!collapsed.pages;

  const railButton = (label: string, icon: IconName, r: Route, extra?: React.ReactNode) => (
    <button key={r.name} type="button" className="nav-item rail-item" aria-label={label} title={label} aria-current={isCur(r) ? 'page' : undefined} onClick={() => navigate(r)}>
      <Icon name={icon} size={18} />
      {extra}
    </button>
  );

  return (
    <nav className="sidebar" aria-label={t('Thanh bên')}>
      <div className="rail nav-section">
        {NAV.map(([label, icon, r]) => railButton(t(label), icon, r))}
        <span className="rail-spacer" />
        {railButton(t('Sao lưu'), 'backup', { name: 'backups' })}
        {railButton(t('Khôi phục bản nháp'), 'recovery', { name: 'recovery' }, recoveryCount > 0 && <span className="badge badge-important" aria-label={t('{n} bản cần khôi phục', { n: recoveryCount })}>{recoveryCount}</span>)}
        <button type="button" className="nav-item rail-item" aria-label={t('Đổi sổ ghi chú')} title={t('Đổi sổ ghi chú')} onClick={() => void switchWorkspace()}>
          <Icon name="swap" size={18} />
        </button>
        {railButton(t('Cài đặt'), 'sliders', { name: 'settings' })}
      </div>

      <div className="explorer" inert={hidden}>
      <div className="sidebar-scroll">
        <div className="space-header">
          <span className="space-avatar" aria-hidden>{initial}</span>
          <div style={{ minWidth: 0 }}>
            <div className="space-name" title={workspace?.root}>{workspace?.name}</div>
            <div className="space-kind">{t('Lưu trên máy')}</div>
          </div>
        </div>

        <div className="nav-section sidebar-actions">
          <button className="btn-primary sidebar-new" onClick={() => void guard(() => createUntitled())}>
            <Icon name="plus" />{t('Ghi chú mới')}
          </button>
          {onQuickOpen && (
            <button className="nav-item sidebar-search" aria-haspopup="dialog" onClick={onQuickOpen}>
              <Icon name="search" />{t('Mở nhanh')}<kbd>{quickOpenShortcut}</kbd>
            </button>
          )}
        </div>
        {notice && <p role="status" className="sidebar-notice">{notice}</p>}
        {undo && (
          <div className="sidebar-undo">
            <span>{t('Đã xoá {name}', { name: base(undo.path) })}</span>
            <button type="button" className="btn-link" onClick={() => void restore()}>{t('Hoàn tác')}</button>
            <button type="button" className="icon-btn" aria-label={t('Đóng')} onClick={() => setUndo(null)}><Icon name="close" size={12} /></button>
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}

        {quick('fav', t('Yêu thích'), favorites)}
        {quick('recent', t('Gần đây'), pins('recent').filter((id) => !favorites.includes(id)))}

        <div className="nav-section">
          <div
            className={`nav-heading-wrap${dropOver === '' ? ' is-drop-over' : ''}`}
            {...dropOn('')}
            title={t('Thả note vào đây để đưa ra ngoài dự án')}
          >
            <button
              type="button"
              className={`nav-heading nav-heading-btn${pagesClosed ? ' is-collapsed' : ''}`}
              aria-expanded={!pagesClosed}
              onClick={() => toggleSection('pages')}
            >
              <span>{t('Thư mục')}</span>
              <span className="nav-chev"><Icon name="chevron" size={12} /></span>
            </button>
            <button type="button" className="icon-btn" aria-label={t('Thêm vào thư mục')} title={t('Thêm vào thư mục')} aria-haspopup="menu" onClick={addMenu}>
              <Icon name="plus" size={14} />
            </button>
          </div>
          {!pagesClosed && (
            <>
              {naming && !naming.rename && naming.parent === '' && nameForm(t('Tên dự án'))}
              {docs.length === 0 && folders.length === 0
                ? <p className="sidebar-empty">{t('Chưa có ghi chú.')}</p>
                : renderNode(buildTree(docs, folders))}
            </>
          )}
        </div>
      </div>
      </div>

      {!hidden && (
        <div
          className="sidebar-resize" role="separator" aria-orientation="vertical" aria-label={t('Độ rộng thanh bên')} tabIndex={0}
          aria-valuenow={sidebarWidth} aria-valuemin={SIDEBAR_WIDTH.min} aria-valuemax={SIDEBAR_WIDTH.max}
          onPointerDown={startResize}
          onDoubleClick={() => setTheme({ sidebarWidth: SIDEBAR_WIDTH.initial })}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0;
            if (!step) return;
            e.preventDefault();
            setTheme({ sidebarWidth: SIDEBAR_WIDTH.clamp(sidebarWidth + step) });
          }}
        />
      )}
      <input
        ref={picker} type="file" accept=".md,.markdown" multiple hidden aria-label={t('Nhập file .md')}
        onChange={(e) => { void importFiles([...(e.target.files ?? [])]); e.target.value = ''; }}
      />
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </nav>
  );
}
