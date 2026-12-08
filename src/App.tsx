import { getCurrentWindow } from '@tauri-apps/api/window';
import { Suspense, useEffect, useRef, useState } from 'react';
import { onWsChanged } from './lib/events';
import { api } from './lib/ipc';
import { bumpDocs, flushAll, getState, navigate, setState, useAppState } from './lib/store';
import { ACCENTS, SIDEBAR_STYLES, getTheme, setTheme, useTheme, type ThemeMode } from './lib/theme';
import { remindDue, synced } from './lib/notify';
import { views } from './routes';
import { Icon } from './ui';
import DashboardView from './views/DashboardView';
import Notices from './views/Notices';
import Sidebar, { createUntitled } from './views/Sidebar';

async function boot() {
  try {
    const cur = await api.workspaceCurrent();
    if (cur) return setState({ workspace: cur });
    const recent = await api.workspaceRecent();
    if (recent[0]?.exists) setState({ workspace: await api.workspaceOpen(recent[0].root) });
  } catch {
    // stay on Welcome
  }
}

const MODES: [ThemeMode, string][] = [
  ['system', 'Hệ thống'],
  ['light', 'Sáng'],
  ['dark', 'Tối'],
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
        aria-label="Tùy chỉnh giao diện"
        aria-expanded={open}
        title="Tùy chỉnh giao diện & màu chủ đạo"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="palette" size={16} />
      </button>
      {open && (
        <div role="dialog" aria-label="Tùy chỉnh giao diện" className="theme-popup">
          <div className="theme-section">
            <span className="theme-label">Chế độ màu</span>
            <div className="theme-segmented" role="group" aria-label="Chế độ màu">
              {MODES.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={theme.mode === id}
                  onClick={() => setTheme({ mode: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="theme-section">
            <span className="theme-label">Màu chủ đạo</span>
            <div className="theme-swatches" role="group" aria-label="Màu chủ đạo">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`theme-swatch${theme.accent === a.id ? ' is-active' : ''}`}
                  style={{ '--swatch': a.swatch } as React.CSSProperties}
                  aria-label={a.label}
                  aria-pressed={theme.accent === a.id}
                  title={a.label}
                  onClick={() => setTheme({ accent: a.id })}
                />
              ))}
            </div>
          </div>

          <div className="theme-section">
            <span className="theme-label">Kiểu Sidebar &amp; Focus</span>
            <div className="theme-style-list" role="group" aria-label="Kiểu Sidebar">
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
                    <strong>{s.label}</strong>
                    <small>{s.desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const workspace = useAppState((s) => s.workspace);
  const route = useAppState((s) => s.route);
  const theme = useTheme();

  useEffect(() => {
    void boot();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (getState().workspace) navigate({ name: 'search' });
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setTheme({ sidebarCollapsed: !getTheme().sidebarCollapsed });
      }
    };
    const onBlur = () => void flushAll();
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
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
      clearTimeout(wsTimer);
      unlisten.forEach((u) => void u.then((f) => f()));
    };
  }, []);

  useEffect(() => {
    if (!workspace) return setState({ recoveryCount: 0 });
    api.recoveryList().then((l) => setState({ recoveryCount: l.length }), () => {});
    // deadline reminders: shortly after opening, then every 30 minutes while the app runs (each item once a day)
    const remind = () => void remindDue().catch(() => {});
    const first = setTimeout(remind, 3000);
    const every = setInterval(remind, 30 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [workspace]);

  if (!workspace) return <views.welcome route={{ name: 'welcome' }} />;
  const View = views[route.name] as React.ComponentType<{ route: typeof route }>;
  return (
    <div className={`shell${theme.sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <button
            type="button"
            className="btn-subtle topbar-icon-btn"
            aria-label={theme.sidebarCollapsed ? 'Mở thanh bên' : 'Thu gọn thanh bên'}
            aria-expanded={!theme.sidebarCollapsed}
            title="Ẩn/hiện thanh bên (⌘\)"
            onClick={() => setTheme({ sidebarCollapsed: !theme.sidebarCollapsed })}
          >
            <Icon name="sidebar" size={16} />
          </button>
          <img src="/logo.svg" alt="" className="brand-logo-img" width={24} height={24} />
          <span className="brand-name">NiNote</span>
          <span className="brand-ver">0.1a</span>
        </div>
        <button type="button" className="topbar-search" onClick={() => navigate({ name: 'search' })}>
          <Icon name="search" />
          <span>Tìm kiếm</span>
          <kbd>⌘K</kbd>
        </button>
        <div className="topbar-spacer" />
        <Notices />
        <ThemeSwitcher />
        <button type="button" className="btn-primary" onClick={() => void createUntitled().catch(() => {})}>
          <Icon name="plus" />
          Tạo
        </button>
      </header>
      <Sidebar />
      <main className="main">
        <div className="view-fade" key={route.name === 'doc' ? `doc-${route.id}` : route.name}>
          <Suspense fallback={<p className="muted view-loading">Đang tải…</p>}>
            {route.name === 'welcome' ? <DashboardView /> : <View route={route} />}
          </Suspense>
        </div>
      </main>
    </div>
  );
}
