import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/ipc';
import { bumpDocs, navigate, useAppState } from '../lib/store';
import { isoDay, loadDue, reportMarkdown, type DueItem } from '../lib/deadlines';
import type { DocCard, Project, Task, TaskStatus } from '../lib/types';
import { Empty, Icon, Lozenge, PRIORITY, type Appearance } from '../ui';
import { createUntitled } from './Sidebar';
import { errText, locale, t, tk } from '../lib/i18n';

const NEXT: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };
const LABEL: Record<TaskStatus, string> = { todo: tk('Cần làm'), doing: tk('Đang làm'), done: tk('Xong') };
const TONE: Record<TaskStatus, Appearance> = { todo: 'default', doing: 'inprogress', done: 'success' };
const msg = errText;
const RECENT = 8;

/** YYYY-MM-DD in the local time zone (toISOString would be UTC: a day off before 07:00 in UTC+7). */
export const localDay = isoDay;

type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'none';
const BUCKETS: [Bucket, string][] = [
  ['overdue', tk('Quá hạn')],
  ['today', tk('Hôm nay')],
  ['week', tk('7 ngày tới')],
  ['later', tk('Sau này')],
  ['none', tk('Chưa có hạn')],
];

export function bucketOf(due: string | null, today: string, weekEnd: string): Bucket {
  if (!due) return 'none';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return due <= weekEnd ? 'week' : 'later';
}

const fmtDay = (d: string) => d.split('-').reverse().join('/');
/** "3 phút trước", "hôm qua", or the date for anything older than a week. */
export function ago(ms: number, now = Date.now()): string {
  const s = (ms - now) / 1000;
  if (Math.abs(s) < 60) return t('vừa xong');
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  for (const [unit, size, max] of [['minute', 60, 60], ['hour', 3600, 24], ['day', 86400, 7]] as const) {
    const v = Math.round(s / size);
    if (Math.abs(v) < max) return rtf.format(v, unit);
  }
  return new Date(ms).toLocaleDateString(locale());
}
const GREETINGS = [tk('Chào buổi sáng'), tk('Chào buổi trưa'), tk('Chào buổi chiều'), tk('Chào buổi tối')];
const greeting = (h: number) => t(GREETINGS[h < 11 ? 0 : h < 14 ? 1 : h < 18 ? 2 : 3]);

export default function DashboardView() {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [items, setItems] = useState<DueItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [recent, setRecent] = useState<DocCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const { items: i, projects: p } = await loadDue(localDay(new Date()));
      setItems(i);
      setProjects(p);
    } catch (e) {
      setError(msg(e));
    }
  }, []);
  useEffect(() => void reload(), [reload, docsVersion]);
  useEffect(() => void api.docRecent(RECENT).then(setRecent, (e) => setError(msg(e))), [docsVersion]);

  const advance = async (t: Task) => {
    try {
      await api.taskUpdate(t.id, {
        title: t.title, notes: t.notes, status: NEXT[t.status], priority: t.priority,
        projectId: t.projectId, docId: t.docId, dueDate: t.dueDate,
      });
      await reload();
    } catch (e) {
      setError(msg(e));
    }
  };

  const now = new Date();
  const today = localDay(now);
  const weekEnd = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const tasks = items.flatMap((i) => (i.task ? [i.task] : []));
  const groups = new Map<Bucket, DueItem[]>(BUCKETS.map(([b]) => [b, []]));
  for (const i of items) groups.get(bucketOf(i.due, today, weekEnd))!.push(i);
  for (const list of groups.values()) list.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || (b.task?.priority ?? 0) - (a.task?.priority ?? 0));
  const projectOfPath = (path: string) => {
    const top = path.includes('/') ? path.split('/')[0].toLowerCase() : null;
    return top ? projects.find((p) => p.folder.toLowerCase() === top)?.name ?? path.split('/')[0] : null;
  };

  const perProject = [...projects, null].map((p) => {
    const mine = tasks.filter((t) => t.projectId === (p?.id ?? null));
    return {
      p,
      open: mine.length,
      doing: mine.filter((t) => t.status === 'doing').length,
      overdue: mine.filter((t) => t.dueDate && t.dueDate < today).length,
    };
  }).filter((r) => r.open > 0);

  const tiles: [string, number, string, string][] = [
    [t('Đang làm'), tasks.filter((x) => x.status === 'doing').length, 'info', t('Việc bạn đang xử lý')],
    [t('Còn tồn đọng'), items.length, 'neutral', t('Việc + ghi chú chưa xong')],
    [t('Quá hạn'), groups.get('overdue')!.length, 'danger', t('Việc + ghi chú có hạn')],
    [t('Hôm nay'), groups.get('today')!.length, 'warning', t('Đến hạn hôm nay')],
    [t('7 ngày tới'), groups.get('week')!.length, 'info', t('Sắp đến hạn')],
  ];

  const report = async () => {
    try {
      const taken = new Set((await api.docList()).map((d) => d.path.toLowerCase()));
      const base = t('Báo cáo công việc {day}', { day: today });
      let path = `${base}.md`;
      for (let n = 2; taken.has(path.toLowerCase()); n++) path = `${base} ${n}.md`;
      const meta = await api.docCreate(path, reportMarkdown(BUCKETS.map(([b, l]) => [t(l), groups.get(b)!]), new Date()));
      bumpDocs();
      navigate({ name: 'doc', id: meta.id });
    } catch (e) {
      setError(msg(e));
    }
  };
  const soon = [...groups.get('overdue')!, ...groups.get('today')!];

  const open = (t: Task) => (t.docId != null ? navigate({ name: 'doc', id: t.docId }) : navigate({ name: 'tasks', ...(t.projectId != null && { projectId: t.projectId }) }));

  return (
    <section aria-labelledby="dash-h" className="page page-home">
      <header className="home-head">
        <p className="home-greet">{greeting(now.getHours())} · {now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 id="dash-h">{t('Trang chủ')}</h1>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {soon.length > 0 && (
        <aside className="home-remind" aria-label={t('Nhắc hạn')}>
          <Icon name="warning" />
          <span className="home-remind-text">
            <strong>{[groups.get('overdue')!.length && `${groups.get('overdue')!.length} ${t('quá hạn')}`, groups.get('today')!.length && `${groups.get('today')!.length} ${t('đến hạn hôm nay')}`].filter(Boolean).join(' · ')}</strong>
            {soon.slice(0, 3).map((i) => (
              <button key={i.key} className="btn-link" onClick={() => (i.task ? open(i.task) : navigate({ name: 'doc', id: i.id }))}>{i.title}</button>
            ))}
            {soon.length > 3 && <span className="muted">+{soon.length - 3}</span>}
          </span>
        </aside>
      )}

      <section aria-labelledby="recent-h" className="home-section">
        <div className="home-section-head">
          <h2 id="recent-h">{t('Ghi chú gần đây')}</h2>
          <button className="btn-subtle" onClick={() => navigate({ name: 'graph' })}><Icon name="graph" />{t('Đồ thị ghi chú')}</button>
        </div>
        <ul className="note-cards" aria-label={t('Ghi chú gần đây')}>
          <li>
            <button className="note-card note-card-new" onClick={() => void createUntitled().catch((e) => setError(msg(e)))}>
              <span className="note-card-plus"><Icon name="plus" size={20} /></span>
              <span>{t('Ghi chú mới')}</span>
            </button>
          </li>
          {recent.map(({ meta, snippet }) => {
            const proj = projectOfPath(meta.path);
            return (
              <li key={meta.id}>
                <button className="note-card" onClick={() => navigate({ name: 'doc', id: meta.id })} title={meta.path}>
                  <span className="note-card-title">{meta.icon && <span className="note-card-icon" aria-hidden>{meta.icon}</span>}{meta.title}</span>
                  <span className="note-card-snippet">{snippet || t('Chưa có nội dung')}</span>
                  <span className="note-card-foot">
                    <span>{ago(meta.mtimeMs)}</span>
                    {proj && <span className="note-card-chip">{proj}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="stats-h" className="home-section">
        <div className="home-section-head">
          <h2 id="stats-h">{t('Công việc của tôi')}</h2>
          <button className="btn-subtle" onClick={() => void report()} disabled={items.length === 0} title={t('Lưu danh sách việc chưa xong thành một ghi chú')}>
            <Icon name="file" />{t('Tạo báo cáo')}
          </button>
        </div>
        <ul className="kpis" aria-label={t('Thống kê')}>
          {tiles.map(([label, n, tone, hint]) => (
            <li key={label} className={`kpi kpi-${tone}`}>
              <span className="kpi-label"><span className="kpi-dot" />{label}</span>
              <span className="kpi-value">{n}</span>
              <span className="kpi-hint">{hint}</span>
            </li>
          ))}
        </ul>
      </section>

      {items.length === 0 ? (
        <div className="card"><Empty icon="success">{t('Không còn việc tồn đọng.')}</Empty></div>
      ) : (
        <div className="dash-grid">
          <div className="card">
            {BUCKETS.filter(([b]) => groups.get(b)!.length > 0).map(([b, l]) => ((label) => (
              <section key={b} aria-label={label} className={`dash-bucket dash-${b}`}>
                <h2 className="list-head">{label} <span className="badge">{groups.get(b)!.length}</span></h2>
                <ul className="list">
                  {groups.get(b)!.map((i) => i.task ? ((task) => (
                    <li key={i.key}>
                      <span className="w-status">
                        <button className="lozenge-btn" onClick={() => void advance(task)} aria-label={t('Chuyển trạng thái {title}', { title: task.title })} title={t('Bấm để chuyển trạng thái')}>
                          <Lozenge appearance={TONE[task.status]}>{t(LABEL[task.status])}</Lozenge>
                        </button>
                      </span>
                      <button className="cell-grow btn-link dash-title" title={task.title} onClick={() => open(task)}>
                        <span>{task.title}</span>
                        <small>{i.project ?? t('Không thuộc dự án')}</small>
                      </button>
                      <span className={`w-priority prio-${PRIORITY[task.priority].tone}`} title={t('Ưu tiên {p}', { p: t(PRIORITY[task.priority].label) })}>
                        <Icon name={PRIORITY[task.priority].icon} label={t('Ưu tiên {p}', { p: t(PRIORITY[task.priority].label) })} />
                      </span>
                      <span className="w-due cell-meta">{task.dueDate ? <><Icon name="calendar" size={12} />{fmtDay(task.dueDate)}</> : ''}</span>
                    </li>
                  ))(i.task) : (
                    <li key={i.key}>
                      <span className="w-status"><Lozenge appearance={/đang làm|in progress/i.test(i.status) ? 'inprogress' : 'default'}>{i.status || t('Ghi chú')}</Lozenge> {/* i18n-ignore: status is note data */}</span>
                      <button className="cell-grow btn-link dash-title" title={i.title} onClick={() => navigate({ name: 'doc', id: i.id })}>
                        <span>{i.icon && <span aria-hidden>{i.icon} </span>}{i.title}</span>
                        <small>{t('Ghi chú')} · {i.project ?? t('Không thuộc dự án')}</small>
                      </button>
                      <span className="w-priority" />
                      <span className="w-due cell-meta">{i.due && <><Icon name="calendar" size={12} />{fmtDay(i.due)}</>}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))(t(l)))}
          </div>

          <div className="card">
            <h2 className="list-head">{t('Theo dự án')}</h2>
            <ul className="list" aria-label={t('Tồn đọng theo dự án')}>
              {perProject.map(({ p, open: n, doing, overdue }) => (
                <li key={p?.id ?? 'none'}>
                  <button className="cell-grow btn-link dash-title" onClick={() => navigate({ name: 'tasks', ...(p && { projectId: p.id }) })}>
                    <span>{p?.name ?? t('Không thuộc dự án')}</span>
                    <small>{t('{n} việc', { n })} · {t('{n} đang làm', { n: doing })}{overdue ? ` · ${overdue} ${t('quá hạn')}` : ''}</small>
                  </button>
                  {overdue > 0 && <Lozenge appearance="removed">{overdue} {t('quá hạn')}</Lozenge>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
