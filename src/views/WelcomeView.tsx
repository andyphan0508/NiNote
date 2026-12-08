import { useEffect, useState } from 'react';
import { api, isCmdError, pickFolder } from '../lib/ipc';
import { setState } from '../lib/store';
import type { Route } from '../lib/store';
import type { RecentWorkspace } from '../lib/types';
import { Icon } from '../ui';
import { errText, t } from '../lib/i18n';

type Pending = { kind: 'exists' | 'init'; path: string } | null;

export default function WelcomeView(_props: { route: Extract<Route, { name: 'welcome' }> }) {
  const [recent, setRecent] = useState<RecentWorkspace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  useEffect(() => {
    api.workspaceRecent().then(setRecent, () => {});
  }, []);

  async function run(action: 'create' | 'open', path: string) {
    setError(null);
    setPending(null);
    try {
      const ws = action === 'create' ? await api.workspaceCreate(path) : await api.workspaceOpen(path);
      setState({ workspace: ws });
    } catch (e) {
      if (isCmdError(e) && e.code === 'already_exists' && action === 'create') setPending({ kind: 'exists', path });
      else if (isCmdError(e) && e.code === 'not_found' && action === 'open') setPending({ kind: 'init', path });
      else setError(errText(e));
    }
  }

  async function pickAnd(action: 'create' | 'open') {
    const path = await pickFolder();
    if (path) await run(action, path);
  }

  return (
    <main className="welcome">
      <div className="card welcome-card">
        <div className="welcome-brand">
          <img src="/logo.svg" alt="" className="brand-logo-img" width={44} height={44} />
          <div>
            <h1>NiNote <span className="brand-ver">0.1a</span></h1>
            <p className="muted">{t('Ghi chú Markdown ngay trên máy của bạn — riêng tư, không cần mạng.')}</p>
          </div>
        </div>

        <div className="welcome-actions">
          <button className="btn-primary" onClick={() => void pickAnd('create')}><Icon name="plus" />{t('Tạo workspace')}</button>
          <button onClick={() => void pickAnd('open')}><Icon name="folder" />{t('Mở workspace')}</button>
        </div>

        {error && <p role="alert" className="error">{error}</p>}
        {pending?.kind === 'exists' && (
          <div role="alert" className="msg msg-warning">
            <Icon name="warning" />
            <div className="msg-body">
              <span>{t('Thư mục này đã là workspace.')}</span>
              <div className="btn-group"><button className="btn-primary" onClick={() => void run('open', pending.path)}>{t('Mở')}</button></div>
            </div>
          </div>
        )}
        {pending?.kind === 'init' && (
          <div role="alert" className="msg">
            <Icon name="info" />
            <div className="msg-body">
              <span>{t('Thư mục này chưa phải workspace. Các file .md hiện có sẽ không bị sửa.')}</span>
              <div className="btn-group"><button className="btn-primary" onClick={() => void run('create', pending.path)}>{t('Khởi tạo ở đây')}</button></div>
            </div>
          </div>
        )}

        {recent.length > 0 && (
          <section className="section">
            <h2>{t('Gần đây')}</h2>
            <ul className="recent">
              {recent.map((r) => (
                <li key={r.root}>
                  <button disabled={!r.exists} onClick={() => void run('open', r.root)} title={r.root}>
                    {r.name}
                  </button>
                  <span className="path">{r.exists ? r.root : `${r.root} (${t('không còn tồn tại')})`}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
