import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/ipc';
import { useAppState, type Route } from '../lib/store';
import type { DocMeta, Project, Task, TaskStatus, TaskUpdate } from '../lib/types';
import { Icon, Lozenge, PageHeader, PRIORITY, type Appearance } from '../ui';
import { errText, t, tk } from '../lib/i18n';

const NEXT: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };
const LABEL: Record<TaskStatus, string> = { todo: tk('Cần làm'), doing: tk('Đang làm'), done: tk('Xong') };
const TONE: Record<TaskStatus, Appearance> = { todo: 'default', doing: 'inprogress', done: 'success' };
const msg = errText;

export default function TasksView({ route }: { route: Extract<Route, { name: 'tasks' }> }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [projectId, setProjectId] = useState<number | undefined>(route.projectId);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const requestedTask = useRef(route.taskId);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setProjectId(route.projectId), [route.projectId]);

  const reload = useCallback(async () => {
    try {
      setTasks(await api.taskList({ ...(projectId != null && { projectId }), ...(status && { status }) }));
    } catch (e) {
      setError(msg(e));
    }
  }, [projectId, status]);

  useEffect(() => {
    void reload();
  }, [reload, docsVersion]);
  useEffect(() => {
    const task = tasks.find((item) => item.id === requestedTask.current);
    if (task) {
      requestedTask.current = undefined;
      setEditing(task);
    }
  }, [tasks]);
  useEffect(() => {
    api.projectList().then(setProjects, (e) => setError(msg(e)));
    api.docList().then(setDocs, (e) => setError(msg(e)));
  }, [docsVersion]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(msg(e));
      return false;
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.taskCreate({ title, projectId: projectId ?? null });
      setTitle('');
    });
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { title, notes, status, priority, projectId, docId, dueDate } = editing;
    const u: TaskUpdate = { title, notes, status, priority, projectId, docId, dueDate };
    if (await run(() => api.taskUpdate(editing.id, u))) setEditing(null);
  };
  const patch = (p: Partial<Task>) => setEditing((t) => (t ? { ...t, ...p } : t));
  const numOrNull = (v: string) => (v === '' ? null : Number(v));

  const projectName = (id: number | null) => projects.find((p) => p.id === id)?.name;
  const current = projectId != null ? projectName(projectId) : undefined;

  return (
    <section aria-label={t('Công việc')} className="page">
      <PageHeader title={t('Công việc')} crumbs={current ? <><span>{t('Dự án')}</span><Icon name="chevron" size={12} /><span>{current}</span></> : undefined} />
      <div className="filters">
        <label>
          {t('Dự án')}{' '}
          <select value={projectId ?? ''} onChange={(e) => setProjectId(numOrNull(e.target.value) ?? undefined)}>
            <option value="">{t('Tất cả')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>{' '}
        <label>
          {t('Trạng thái')}{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus | '')}>
            <option value="">{t('Tất cả')}</option>
            {(Object.keys(LABEL) as TaskStatus[]).map((s) => (
              <option key={s} value={s}>{t(LABEL[s])}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="card">
        <div className="list-head" aria-hidden>
          <span className="w-status">{t('Trạng thái')}</span>
          <span className="cell-grow">{t('Tiêu đề')}</span>
          <span className="w-priority">{t('Ưu tiên')}</span>
          <span className="w-due">{t('Hạn')}</span>
          <span className="w-actions" />
        </div>
        <ul className="list">
          {tasks.map((task) => {
            const pr = PRIORITY[task.priority] ?? PRIORITY[0];
            return (
              <li key={task.id}>
                <span className="w-status">
                  <button
                    type="button"
                    className="lozenge-btn"
                    title={t('Bấm để chuyển trạng thái')}
                    aria-label={t('Đổi trạng thái {title}', { title: task.title })}
                    onClick={() => void run(() => api.taskUpdate(task.id, { ...task, status: NEXT[task.status] }))}
                  >
                    <Lozenge appearance={TONE[task.status]}>{t(LABEL[task.status])}</Lozenge>
                  </button>
                </span>
                <span className="cell-grow">
                  <span className={task.status === 'done' ? 'done-title' : undefined}>{task.title}</span>
                  {task.projectId != null && projectId == null && <small>{projectName(task.projectId)}</small>}
                </span>
                <span className={`w-priority prio prio-${pr.tone}`}><Icon name={pr.icon} size={14} />{t(pr.label)}</span>
                <span className="w-due cell-meta">{task.dueDate && <><Icon name="calendar" size={12} />{task.dueDate}</>}</span>
                <span className="w-actions">
                  <button type="button" className="icon-btn" aria-label={t('Sửa {title}', { title: task.title })} title={t('Sửa')} onClick={() => setEditing(task)}>
                    <Icon name="edit" size={14} />
                  </button>
                </span>
              </li>
            );
          })}
          {tasks.length === 0 && <li className="list-empty">{t('Chưa có công việc.')}</li>}
        </ul>
        <form className="inline-form" style={{ padding: 12, borderTop: '1px solid var(--ds-border)' }} onSubmit={add}>
          <input aria-label={t('Công việc mới')} placeholder={t('Thêm công việc…')} value={title} onChange={(e) => setTitle(e.target.value)} />
          <button type="submit" className="btn-primary">{t('Thêm')}</button>
        </form>
      </div>
      {editing && (
        <>
          <div className="modal-backdrop" onClick={() => setEditing(null)} />
          <form onSubmit={save} role="dialog" aria-modal="true" aria-label={t('Sửa công việc')} className="modal" onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}>
            <div className="modal-head">
              <h2>{t('Sửa công việc')}</h2>
              <button type="button" className="icon-btn" aria-label={t('Đóng')} onClick={() => setEditing(null)}><Icon name="close" /></button>
            </div>
            <div className="modal-body">
              <label className="field">{t('Tiêu đề')} <input autoFocus value={editing.title} onChange={(e) => patch({ title: e.target.value })} /></label>
              <label className="field">{t('Ghi chú')} <textarea value={editing.notes} onChange={(e) => patch({ notes: e.target.value })} /></label>
              <div className="grid-2">
                <label className="field">
                  {t('Trạng thái')}
                  <select value={editing.status} onChange={(e) => patch({ status: e.target.value as TaskStatus })}>
                    {(Object.keys(LABEL) as TaskStatus[]).map((s) => (
                      <option key={s} value={s}>{t(LABEL[s])}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t('Ưu tiên')}
                  <select value={editing.priority} onChange={(e) => patch({ priority: Number(e.target.value) })}>
                    {PRIORITY.map((p, n) => (
                      <option key={n} value={n}>{t(p.label)}</option>
                    ))}
                  </select>
                </label>
                <label className="field">{t('Hạn')} <input type="date" value={editing.dueDate ?? ''} onChange={(e) => patch({ dueDate: e.target.value || null })} /></label>
                <label className="field">
                  {t('Dự án của task')}
                  <select value={editing.projectId ?? ''} onChange={(e) => patch({ projectId: numOrNull(e.target.value) })}>
                    <option value="">{t('Không có')}</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                Note
                <select value={editing.docId ?? ''} onChange={(e) => patch({ docId: numOrNull(e.target.value) })}>
                  <option value="">{t('Không có')}</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>{d.title}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-subtle" onClick={() => setEditing(null)}>{t('Huỷ')}</button>
              <button type="submit" className="btn-primary">{t('Lưu')}</button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
