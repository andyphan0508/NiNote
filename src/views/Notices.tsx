import { useEffect, useRef, useState } from 'react';
import { api, isCmdError } from '../lib/ipc';
import { clearNotices, markRead, notice, synced, useNotices } from '../lib/notify';
import { bumpDocs, navigate } from '../lib/store';
import { Icon } from '../ui';
import { ago } from './DashboardView';

const ICON = { remind: 'calendar', sync: 'swap', error: 'error' } as const;

/** Top-bar bell: deadline reminders and disk-sync events, plus "Đồng bộ lại" (re-read the workspace folder). */
export default function Notices() {
  const { list, unread, lastSync } = useNotices();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    markRead();
    const down = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, list.length]);

  const resync = async () => {
    setBusy(true);
    try {
      const cs = await api.docReindex();
      synced(cs);
      bumpDocs();
    } catch (e) {
      notice({ kind: 'error', text: `Không đồng bộ được: ${isCmdError(e) ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={wrap} className="theme-wrap">
      <button
        type="button" className={`btn-subtle topbar-icon-btn notice-bell${open ? ' is-open' : ''}`}
        aria-label={unread ? `Thông báo (${unread} mới)` : 'Thông báo'} aria-expanded={open} title="Thông báo & đồng bộ"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bell" size={16} />
        {unread > 0 && <span className="notice-dot" aria-hidden>{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Thông báo" className="theme-popup notice-pop">
          <div className="notice-head">
            <span className="muted">{lastSync ? `Đồng bộ với ổ đĩa ${ago(lastSync)}` : 'Chưa đồng bộ trong phiên này'}</span>
            <button type="button" className="btn-subtle" disabled={busy} onClick={() => void resync()}>
              <Icon name="recovery" size={14} />{busy ? 'Đang đồng bộ…' : 'Đồng bộ lại'}
            </button>
          </div>
          {list.length === 0 ? (
            <p className="muted notice-empty">Không có thông báo.</p>
          ) : (
            <>
              <ul className="notice-list">
                {list.map((n) => (
                  <li key={n.id} className={`notice notice-${n.kind}`}>
                    <Icon name={ICON[n.kind]} size={14} />
                    <button type="button" className="btn-link notice-text" disabled={!n.go} onClick={() => { if (n.go) { navigate(n.go); setOpen(false); } }}>
                      {n.text}
                      <small className="muted">{ago(n.at)}</small>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn-subtle notice-clear" onClick={clearNotices}>Xoá tất cả</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
