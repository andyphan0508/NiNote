import { useEffect, useState } from 'react';
import { api, isCmdError, pickFolder } from '../lib/ipc';
import type { Route } from '../lib/store';
import type { RecentWorkspace } from '../lib/types';
import { Icon } from '../ui';
import { errText, t } from '../lib/i18n';
import { notice } from '../lib/notify';
import { enterWorkspace } from '../lib/workspace';
import { createUntitled } from './Sidebar';

type Pending = { kind: 'create' | 'init'; path: string; count: number } | { kind: 'exists'; path: string };

export default function WelcomeView(_props: { route: Extract<Route, { name: 'welcome' }> }) {
  const [recent, setRecent] = useState<RecentWorkspace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.workspaceRecent().then(setRecent, () => {});
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function open(path: string, allowInit: boolean) {
    try {
      await enterWorkspace(await api.workspaceOpen(path));
    } catch (e) {
      if (!(allowInit && isCmdError(e) && e.code === 'not_found')) throw e;
      setPending({ kind: 'init', path, count: await api.workspacePreview(path) });
    }
  }

  async function create(selection: Extract<Pending, { count: number }>) {
    try {
      const workspace = await api.workspaceCreate(selection.path);
      if (selection.kind === 'create' && selection.count === 0) {
        // Keep Welcome visible until the first note is ready so the user lands in the editor.
        try {
          await createUntitled('', workspace);
        } catch (e) {
          await enterWorkspace(workspace);
          notice({ kind: 'error', text: t('Không tạo được: {err}', { err: errText(e) }) });
        }
      } else {
        await enterWorkspace(workspace);
      }
    } catch (e) {
      if (!(isCmdError(e) && e.code === 'already_exists')) throw e;
      setPending({ kind: 'exists', path: selection.path });
    }
  }

  function pick(kind: 'create' | 'open') {
    void run(async () => {
      const path = await pickFolder();
      if (!path) return;
      setPending(null);
      if (kind === 'open') await open(path, true);
      else setPending({ kind, path, count: await api.workspacePreview(path) });
    });
  }

  return (
    <main className="welcome">
      <div className="card welcome-card" aria-busy={busy}>
        <div className="welcome-brand">
          <img src="/logo.svg" alt="" className="brand-logo-img" width={48} height={48} />
          <div>
            <h1>DeckNote</h1>
            <p>{t('Ghi chú ngay trên máy, kể cả khi mất mạng.')}</p>
          </div>
        </div>

        {!pending && (
          <div className="welcome-actions">
            <button className="btn-primary" disabled={busy} onClick={() => pick('create')}>
              <Icon name="plus" />{t('Tạo sổ ghi chú')}
            </button>
            <button disabled={busy} onClick={() => pick('open')}>
              <Icon name="folder" />{t('Mở thư mục có sẵn')}
            </button>
          </div>
        )}

        {pending && (
          <div className="welcome-selection">
            <h2>{pending.kind === 'exists' ? t('Thư mục này đã có sổ ghi chú.') : t('Vị trí lưu sổ ghi chú')}</h2>
            <p className="welcome-path">{pending.path}</p>
            {pending.kind !== 'exists' && (
              <p>{t('Tìm thấy {n} tệp Markdown. DeckNote tạo thư mục .ninote để lưu dữ liệu ứng dụng và giữ nguyên các tệp hiện có.', { n: pending.count })}</p>
            )}
            <div className="btn-group">
              {pending.kind === 'exists' ? (
                <button className="btn-primary" disabled={busy} onClick={() => void run(() => open(pending.path, false))}>{t('Mở sổ ghi chú')}</button>
              ) : (
                <button className="btn-primary" disabled={busy} onClick={() => void run(() => create(pending))}>
                  {pending.kind === 'create' ? t('Tạo sổ tại đây') : t('Khởi tạo ở đây')}
                </button>
              )}
              <button disabled={busy} onClick={() => pick(pending.kind === 'create' ? 'create' : 'open')}>{t('Chọn thư mục khác')}</button>
              <button className="btn-subtle" disabled={busy} onClick={() => { setPending(null); setError(null); }}>{t('Hủy')}</button>
            </div>
          </div>
        )}

        {busy && <p role="status">{t('Đang mở thư mục…')}</p>}
        {error && <p className="error" role="alert">{error}</p>}

        {!pending && recent.length > 0 && (
          <section className="welcome-recent">
            <h2>{t('Sổ ghi chú gần đây')}</h2>
            <ul className="recent">
              {recent.map((r) => (
                <li key={r.root}>
                  <Icon name="folder" />
                  <div>
                    {r.exists
                      ? <button disabled={busy} onClick={() => void run(() => open(r.root, false))}>{r.name}</button>
                      : <strong>{r.name}</strong>}
                    <p className="path">{r.root}</p>
                    {!r.exists && <p className="path">{t('Không tìm thấy ở vị trí cũ.')}</p>}
                  </div>
                  {!r.exists && <button className="btn-subtle recent-relocate" disabled={busy} onClick={() => pick('open')} aria-label={t('Tìm lại sổ {name}', { name: r.name })}>{t('Tìm lại')}</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
