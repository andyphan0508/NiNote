import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/ipc';
import type { Task } from '../lib/types';
import { Lozenge } from '../ui';
import { errText, t } from '../lib/i18n';

const msg = errText;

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
    <aside className="doc-side" aria-label={t('Công việc của note')}>
      <div className="section-title">
        <h2>{t('Công việc')}</h2>
        {tasks.length > 0 && <span className="badge">{open}/{tasks.length}</span>}
      </div>
      {project && (
        <div className="task-scope-tabs" role="tablist" aria-label={t('Phạm vi công việc')}>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'doc'}
            onClick={() => setScope('doc')}
          >
            {t('Ghi chú này')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'project'}
            onClick={() => setScope('project')}
          >
            {t('Dự án: {name}', { name: project.name })}
          </button>
        </div>
      )}
      <ul className="list">
        {tasks.map((task) => (
          <li key={task.id}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={task.status === 'done'}
                onChange={() => void run(() => api.taskUpdate(task.id, { ...task, status: task.status === 'done' ? 'todo' : 'done' }))}
              />
              <span className={task.status === 'done' ? 'done-title' : undefined}>{task.title}</span>
            </label>
            {task.status === 'doing' && <Lozenge appearance="inprogress">{t('Đang làm')}</Lozenge>}
          </li>
        ))}
        {tasks.length === 0 && (
          <li className="list-empty">
            {scope === 'project' && project
              ? t('Chưa có công việc trong dự án {name}.', { name: project.name })
              : t('Chưa có công việc cho note này.')}
          </li>
        )}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <input
          aria-label={t('Công việc mới cho note')}
          placeholder={scope === 'project' && project ? t('Thêm việc vào {name}…', { name: project.name }) : t('Thêm công việc…')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit">{t('Thêm')}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
