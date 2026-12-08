import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/ipc';
import { navigate, type Route } from '../lib/store';
import type { Project } from '../lib/types';
import { Icon, Lozenge, PageHeader } from '../ui';
import { errText, t } from '../lib/i18n';

export default function ProjectsView(_props: { route: Extract<Route, { name: 'projects' }> }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setProjects(await api.projectList());
    } catch (e) {
      setError(errText(e));
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(errText(e));
      return false;
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.projectCreate(name);
      setName('');
    });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { name, description, status } = editing;
    if (await run(() => api.projectUpdate(editing.id, { name, description, status }))) setEditing(null);
  };
  const patch = (p: Partial<Project>) => setEditing((x) => (x ? { ...x, ...p } : x));

  return (
    <section aria-label={t('Dự án')} className="page">
      <PageHeader title={t('Dự án')} />
      <form className="inline-form" onSubmit={add}>
        <input aria-label={t('Tên dự án mới')} placeholder={t('Dự án mới…')} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn-primary">{t('Tạo')}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="card">
        <div className="list-head" aria-hidden>
          <span className="cell-grow">{t('Tên dự án')}</span>
          <span className="w-status">{t('Trạng thái')}</span>
          <span style={{ width: 200 }} />
        </div>
        <ul className="list">
          {projects.map((p) => (
            <li key={p.id}>
              <span className="space-avatar" aria-hidden style={{ width: 24, height: 24, fontSize: 12 }}>{p.name.charAt(0).toUpperCase()}</span>
              <span className="cell-grow">
                <button type="button" className="row-title" aria-label={t('Xem công việc {name}', { name: p.name })} onClick={() => navigate({ name: 'tasks', projectId: p.id })}>
                  {p.name}
                </button>
                {p.description && <small>{p.description}</small>}
              </span>
              <span className="w-status">
                {p.status === 'archived' ? <Lozenge>{t('Đã lưu trữ')}</Lozenge> : <Lozenge appearance="success">{t('Đang chạy')}</Lozenge>}
              </span>
              <span className="row-actions" style={{ width: 200, justifyContent: 'flex-end' }}>
                {deleting === p.id ? (
                  <>
                    <button type="button" className="btn-danger" onClick={() => void run(() => api.projectDelete(p.id)).then(() => setDeleting(null))}>
                      {t('Xác nhận xoá {name}', { name: p.name })}
                    </button>
                    <button type="button" className="btn-subtle" onClick={() => setDeleting(null)}>{t('Huỷ')}</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="icon-btn" aria-label={t('Sửa {title}', { title: p.name })} title={t('Sửa')} onClick={() => setEditing(p)}><Icon name="edit" size={14} /></button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={p.status === 'active' ? t('Lưu trữ') : t('Bỏ lưu trữ')}
                      aria-label={`${p.status === 'active' ? t('Lưu trữ') : t('Bỏ lưu trữ')} ${p.name}`}
                      onClick={() =>
                        void run(() => api.projectUpdate(p.id, { name: p.name, description: p.description, status: p.status === 'active' ? 'archived' : 'active' }))
                      }
                    >
                      <Icon name={p.status === 'active' ? 'archive' : 'recovery'} size={14} />
                    </button>
                    <button type="button" className="icon-btn danger" aria-label={t('Xoá {name}', { name: p.name })} title={t('Xoá')} onClick={() => setDeleting(p.id)}><Icon name="trash" size={14} /></button>
                  </>
                )}
              </span>
            </li>
          ))}
          {projects.length === 0 && <li className="list-empty">{t('Chưa có dự án.')}</li>}
        </ul>
      </div>
      {editing && (
        <>
          <div className="drawer-backdrop" onClick={() => setEditing(null)} />
          <form onSubmit={save} aria-label={t('Sửa dự án')} className="drawer" onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}>
            <div className="drawer-head">
              <h2>{t('Sửa dự án')}</h2>
              <button type="button" className="icon-btn" aria-label={t('Đóng')} onClick={() => setEditing(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <label className="field">{t('Tên')} <input autoFocus value={editing.name} onChange={(e) => patch({ name: e.target.value })} /></label>
              <label className="field">{t('Mô tả')} <textarea value={editing.description} onChange={(e) => patch({ description: e.target.value })} /></label>
            </div>
            <div className="drawer-foot">
              <button type="button" className="btn-subtle" onClick={() => setEditing(null)}>{t('Huỷ')}</button>
              <button type="submit" className="btn-primary">{t('Lưu')}</button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
