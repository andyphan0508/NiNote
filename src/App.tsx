import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Suspense, useEffect, useRef, useState } from 'react';
import { onWsChanged } from './lib/events';
import { api } from './lib/ipc';
import { bumpDocs, flushAll, getState, navigate, setState, useAppState, type Route } from './lib/store';
import { ACCENTS, SIDEBAR_STYLES, getTheme, setTheme, useTheme, type ThemeMode } from './lib/theme';
import { errText, t, tk } from './lib/i18n';
import { notice, remindDue, synced } from './lib/notify';
import { latestRelease } from './lib/updates';
import { enterWorkspace } from './lib/workspace';
import { views } from './routes';
import { Icon } from './ui';
import DashboardView from './views/DashboardView';
import Notices from './views/Notices';
import QuickOpen from './views/QuickOpen';
import Sidebar, { createDatabaseNote, createUntitled } from './views/Sidebar';
import { keys, quickOpenShortcut, SHORTCUTS } from './views/shortcuts';

async function boot() {
  try {
    const cur = await api.workspaceCurrent();
    if (cur) return await enterWorkspace(cur);
    if (!getTheme().reopenLast) return;
    const recent = await api.workspaceRecent();
    if (recent[0]?.exists) await enterWorkspace(await api.workspaceOpen(recent[0].root));
  } catch {
    // stay on Welcome
  }
}

/** Folder of the note being viewed ('' elsewhere): ⌘N creates the new note next to it. */
async function currentDir(): Promise<string> {
  const r = getState().route;
  if (r.name !== 'doc') return '';
  const p = (await api.docList()).find((d) => d.id === r.id)?.path ?? '';
  return p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
}
const report = (e: unknown) => notice({ kind: 'error', text: t('Không tạo được: {err}', { err: errText(e) }) });
export const newNoteHere = () => void currentDir().then(createUntitled).catch(report);
export const newDatabaseHere = () => void currentDir().then(createDatabaseNote).catch(report);


export function CreateMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const pick = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    <div ref={wrap} className="theme-wrap">
      <button type="button" className="btn-primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="plus" />
        {t('Tạo')}
      </button>
      {open && (
        <div role="menu" aria-label={t('Tạo mới')} className="theme-popup create-menu">
          <button role="menuitem" type="button" onClick={pick(newNoteHere)}><Icon name="file" />{t('Ghi chú mới')}<kbd>{keys('⌘N')}</kbd></button>
          <button role="menuitem" type="button" onClick={pick(newDatabaseHere)}><Icon name="project" />{t('Bảng database')}<kbd>{keys('⇧⌘N')}</kbd></button>
          <button role="menuitem" type="button" onClick={pick(() => navigate({ name: 'calendar' }))}><Icon name="calendar" />{t('Đặt lịch / deadline')}</button>
          <div className="create-keys" aria-label={t('Phím tắt')}>
            {SHORTCUTS.map(([k, l]) => <div key={k}><kbd>{k}</kbd><span>{t(l)}</span></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

const MODES: [ThemeMode, string][] = [
  ['system', tk('Hệ thống')],
  ['light', tk('Sáng')],
  ['dark', tk('Tối')],
];

function ThemeSwitcher() {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="theme-wrap">
      <button
        type="button"
        className={`btn-subtle topbar-icon-btn${open ? ' is-open' : ''}`}
        aria-label={t('Tùy chỉnh giao diện')}
        aria-expanded={open}
        title={t('Tùy chỉnh giao diện & màu chủ đạo')}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="palette" size={16} />
      </button>
      {open && (
        <div role="dialog" aria-label={t('Tùy chỉnh giao diện')} className="theme-popup">
          <div className="theme-section">
            <span className="theme-label">{t('Chế độ màu')}</span>
            <div className="theme-segmented" role="group" aria-label={t('Chế độ màu')}>
              {MODES.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={theme.mode === id}
                  onClick={() => setTheme({ mode: id })}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </div>

          <div className="theme-section">
            <span className="theme-label">{t('Màu chủ đạo')}</span>
            <div className="theme-swatches" role="group" aria-label={t('Màu chủ đạo')}>
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`theme-swatch${theme.accent === a.id ? ' is-active' : ''}`}
                  style={{ '--swatch': a.swatch } as React.CSSProperties}
                  aria-label={t(a.label)}
                  aria-pressed={theme.accent === a.id}
                  title={t(a.label)}
                  onClick={() => setTheme({ accent: a.id })}
                />
              ))}
            </div>
          </div>

          <div className="theme-section">
            <span className="theme-label">{t('Kiểu Sidebar & Focus')}</span>
            <div className="theme-style-list" role="group" aria-label={t('Kiểu Sidebar')}>
              {SIDEBAR_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`theme-style-opt${theme.sidebarStyle === s.id ? ' is-active' : ''}`}
                  aria-pressed={theme.sidebarStyle === s.id}
                  onClick={() => setTheme({ sidebarStyle: s.id })}
                >
                  <span className={`theme-style-preview preview-${s.id}`} aria-hidden />
                  <span className="theme-style-copy">
                    <strong>{t(s.label)}</strong>
                    <small>{t(s.desc)}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn-subtle theme-more" onClick={() => { setOpen(false); navigate({ name: 'settings' }); }}>
            <Icon name="sliders" />{t('Tất cả cài đặt…')}<kbd>{keys('⌘,')}</kbd>
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const workspace = useAppState((s) => s.workspace);
  const route = useAppState((s) => s.route);
  const theme = useTheme();
  const [booting, setBooting] = useState(!workspace);
  const bootRequest = useRef<Promise<void> | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);

  useEffect(() => {
    bootRequest.current ??= boot();
    let mounted = true;
    void bootRequest.current.then(() => { if (mounted) setBooting(false); });
    const GO: Record<string, Route> = { '1': { name: 'dashboard' }, '2': { name: 'tasks' }, '3': { name: 'calendar' } };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const ws = !!getState().workspace;
      if (ws && (k === 'k' || k === 'p') && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) setQuickOpen((open) => !open);
        return;
      }
      if (document.querySelector('dialog.quick-open[open]')) return;
      if (k === '\\') setTheme({ sidebarCollapsed: !getTheme().sidebarCollapsed });
      else if (k === 's') void flushAll();
      else if (!ws) return;
      else if (k === ',') navigate({ name: 'settings' });
      else if (k === 'n') (e.shiftKey ? newDatabaseHere : newNoteHere)();
      else if (GO[k] && !e.shiftKey) navigate(GO[k]);
      else return;
      e.preventDefault();
    };
    const onBlur = () => void flushAll();
    if (getTheme().updateCheck) {
      latestRelease().then((r) => r?.newer && notice({ kind: 'sync', text: t('Có bản DeckNote mới: {name}', { name: r.name }), go: { name: 'settings' } }), () => {});
    }
    let wsTimer: ReturnType<typeof setTimeout> | undefined;
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    const unlisten = [
      // a burst of file events (git checkout, sync client) refreshes the views once, not per file
      onWsChanged((cs) => {
        synced(cs);
        clearTimeout(wsTimer);
        wsTimer = setTimeout(bumpDocs, 250);
      }),
      getCurrentWindow().onCloseRequested(async (e) => {
        e.preventDefault();
        await flushAll().catch(() => {});
        await getCurrentWindow().destroy();
      }),
    ];
    return () => {
      mounted = false;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
      clearTimeout(wsTimer);
      unlisten.forEach((u) => void u.then((f) => f()));
    };
  }, []);

  useEffect(() => {
    // "Cỡ giao diện" is the webview's own zoom, so fixed-position menus keep lining up with the text
    try {
      void getCurrentWebview().setZoom({ sm: 0.9, md: 1, lg: 1.12 }[theme.zoom]).catch(() => {});
    } catch {
      // not inside Tauri
    }
  }, [theme.zoom]);

  useEffect(() => {
    if (!workspace) return setState({ recoveryCount: 0 });
    api.recoveryList().then((l) => setState({ recoveryCount: l.length }), () => {});
  }, [workspace]);

  useEffect(() => {
    if (!workspace || !theme.remind) return;
    // deadline reminders: shortly after opening, then every N minutes while the app runs (each item once a day)
    const remind = () => void remindDue().catch(() => {});
    const first = setTimeout(remind, 3000);
    const every = setInterval(remind, theme.remindEveryMin * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [workspace, theme.remind, theme.remindEveryMin, theme.remindAhead]);

  // a language switch (only from Settings, where no editor is open) re-mounts the tree so every t() renders again
  if (!workspace && booting) return <main className="welcome"><p role="status">{t('Đang tải…')}</p></main>;
  if (!workspace) return <views.welcome key={theme.lang} route={{ name: 'welcome' }} />;
  const View = views[route.name] as React.ComponentType<{ route: typeof route }>;
  const viewKey = route.name === 'doc' ? `doc-${route.id}` : route.name === 'tasks' ? `tasks-${route.taskId ?? ''}` : route.name;
  return (
    <div key={theme.lang} className={`shell${theme.sidebarCollapsed ? ' is-collapsed' : ''}`} style={{ '--sidebar-w': `${theme.sidebarWidth}px` } as React.CSSProperties}>
      <header className="topbar">
        <div className="brand">
          <button
            type="button"
            className="btn-subtle topbar-icon-btn"
            aria-label={theme.sidebarCollapsed ? t('Mở thanh bên') : t('Thu gọn thanh bên')}
            aria-expanded={!theme.sidebarCollapsed}
            title={`${t('Ẩn/hiện thanh bên')} (⌘\\)`}
            onClick={() => setTheme({ sidebarCollapsed: !theme.sidebarCollapsed })}
          >
            <Icon name="sidebar" size={16} />
          </button>
          <img src="/logo.svg" alt="" className="brand-logo-img" width={24} height={24} />
          <span className="brand-name">DeckNote</span>
        </div>
        {theme.sidebarCollapsed && (
          <button type="button" className="topbar-search" aria-haspopup="dialog" onClick={() => setQuickOpen(true)}>
            <Icon name="search" /><span>{t('Mở nhanh')}</span><kbd>{quickOpenShortcut}</kbd>
          </button>
        )}
        <div className="topbar-spacer" />
        <Notices />
        <ThemeSwitcher />
        <CreateMenu />
      </header>
      <Sidebar onQuickOpen={() => setQuickOpen(true)} hidden={theme.sidebarCollapsed} />
      <main className="main">
        <div className="view-fade" key={viewKey}>
          <Suspense fallback={<p className="muted view-loading">{t('Đang tải…')}</p>}>
            {route.name === 'welcome' ? <DashboardView /> : <View route={route} />}
          </Suspense>
        </div>
      </main>
      {quickOpen && <QuickOpen onDismiss={() => setQuickOpen(false)} />}
    </div>
  );
}
