import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, isCmdError } from '../lib/ipc';
import type { Task } from '../lib/types';
import { Lozenge } from '../ui';

const msg = (e: unknown) => (isCmdError(e) ? e.message : String(e));

export default function DocTasksPanel({
  docId,
  project = null,
}: {
  docId: number;
  project?: { id: number; name: string } | null;
}) {
  const [scope, setScope] = useState<'doc' | 'project'>('doc');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!project && scope === 'project') setScope('doc');
  }, [project, scope]);

  const reload = useCallback(async () => {
    try {
      const filter = scope === 'project' && project ? { projectId: project.id } : { docId };
      setTasks(await api.taskList(filter));
    } catch (e) {
      setError(msg(e));
    }
  }, [docId, project, scope]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(msg(e));
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const input =
        scope === 'project' && project
          ? { title, projectId: project.id }
          : project
            ? { title, docId, projectId: project.id }
            : { title, docId };
      await api.taskCreate(input);
      setTitle('');
    });
  };

  const open = tasks.filter((t) => t.status !== 'done').length;
  return (
    <aside className="doc-side" aria-label="Công việc của note">
      <div className="section-title">
        <h2>Công việc</h2>
        {tasks.length > 0 && <span className="badge">{open}/{tasks.length}</span>}
      </div>
      {project && (
        <div className="task-scope-tabs" role="tablist" aria-label="Phạm vi công việc">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'doc'}
            onClick={() => setScope('doc')}
          >
            Ghi chú này
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'project'}
            onClick={() => setScope('project')}
          >
            Dự án: {project.name}
          </button>
        </div>
      )}
      <ul className="list">
        {tasks.map((t) => (
          <li key={t.id}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={t.status === 'done'}
                onChange={() => void run(() => api.taskUpdate(t.id, { ...t, status: t.status === 'done' ? 'todo' : 'done' }))}
              />
              <span className={t.status === 'done' ? 'done-title' : undefined}>{t.title}</span>
            </label>
            {t.status === 'doing' && <Lozenge appearance="inprogress">Đang làm</Lozenge>}
          </li>
        ))}
        {tasks.length === 0 && (
          <li className="list-empty">
            {scope === 'project' && project
              ? `Chưa có công việc trong dự án ${project.name}.`
              : 'Chưa có công việc cho note này.'}
          </li>
        )}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <input
          aria-label="Công việc mới cho note"
          placeholder={scope === 'project' && project ? `Thêm việc vào ${project.name}…` : 'Thêm công việc…'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit">Thêm</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
