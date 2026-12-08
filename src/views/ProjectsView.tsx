import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, isCmdError } from '../lib/ipc';
import { navigate, type Route } from '../lib/store';
import type { Project } from '../lib/types';
import { Icon, Lozenge, PageHeader } from '../ui';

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
      setError(isCmdError(e) ? e.message : String(e));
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
      setError(isCmdError(e) ? e.message : String(e));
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
    <section aria-label="Dự án" className="page">
      <PageHeader title="Dự án" />
      <form className="inline-form" onSubmit={add}>
        <input aria-label="Tên dự án mới" placeholder="Dự án mới…" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn-primary">Tạo</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="card">
        <div className="list-head" aria-hidden>
          <span className="cell-grow">Tên dự án</span>
          <span className="w-status">Trạng thái</span>
          <span style={{ width: 200 }} />
        </div>
        <ul className="list">
          {projects.map((p) => (
            <li key={p.id}>
              <span className="space-avatar" aria-hidden style={{ width: 24, height: 24, fontSize: 12 }}>{p.name.charAt(0).toUpperCase()}</span>
              <span className="cell-grow">
                <button type="button" className="row-title" aria-label={`Xem công việc ${p.name}`} onClick={() => navigate({ name: 'tasks', projectId: p.id })}>
                  {p.name}
                </button>
                {p.description && <small>{p.description}</small>}
              </span>
              <span className="w-status">
                {p.status === 'archived' ? <Lozenge>Đã lưu trữ</Lozenge> : <Lozenge appearance="success">Đang chạy</Lozenge>}
              </span>
              <span className="row-actions" style={{ width: 200, justifyContent: 'flex-end' }}>
                {deleting === p.id ? (
                  <>
                    <button type="button" className="btn-danger" onClick={() => void run(() => api.projectDelete(p.id)).then(() => setDeleting(null))}>
                      Xác nhận xoá {p.name}
                    </button>
                    <button type="button" className="btn-subtle" onClick={() => setDeleting(null)}>Huỷ</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="icon-btn" aria-label={`Sửa ${p.name}`} title="Sửa" onClick={() => setEditing(p)}><Icon name="edit" size={14} /></button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={p.status === 'active' ? 'Lưu trữ' : 'Khôi phục'}
                      aria-label={`${p.status === 'active' ? 'Lưu trữ' : 'Khôi phục'} ${p.name}`}
                      onClick={() =>
                        void run(() => api.projectUpdate(p.id, { name: p.name, description: p.description, status: p.status === 'active' ? 'archived' : 'active' }))
                      }
                    >
                      <Icon name={p.status === 'active' ? 'archive' : 'recovery'} size={14} />
                    </button>
                    <button type="button" className="icon-btn danger" aria-label={`Xoá ${p.name}`} title="Xoá" onClick={() => setDeleting(p.id)}><Icon name="trash" size={14} /></button>
                  </>
                )}
              </span>
            </li>
          ))}
          {projects.length === 0 && <li className="list-empty">Chưa có dự án.</li>}
        </ul>
      </div>
      {editing && (
        <>
          <div className="drawer-backdrop" onClick={() => setEditing(null)} />
          <form onSubmit={save} aria-label="Sửa dự án" className="drawer" onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}>
            <div className="drawer-head">
              <h2>Sửa dự án</h2>
              <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => setEditing(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <label className="field">Tên <input autoFocus value={editing.name} onChange={(e) => patch({ name: e.target.value })} /></label>
              <label className="field">Mô tả <textarea value={editing.description} onChange={(e) => patch({ description: e.target.value })} /></label>
            </div>
            <div className="drawer-foot">
              <button type="button" className="btn-subtle" onClick={() => setEditing(null)}>Huỷ</button>
              <button type="submit" className="btn-primary">Lưu</button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
