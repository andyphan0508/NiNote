import { useCallback, useEffect, useState } from 'react';
import { api, isCmdError } from '../lib/ipc';
import { bumpDocs, navigate, useAppState } from '../lib/store';
import { isoDay, loadDue, reportMarkdown, type DueItem } from '../lib/deadlines';
import type { DocCard, Project, Task, TaskStatus } from '../lib/types';
import { Empty, Icon, Lozenge, PRIORITY, type Appearance } from '../ui';
import { createUntitled } from './Sidebar';

const NEXT: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };
const LABEL: Record<TaskStatus, string> = { todo: 'Cần làm', doing: 'Đang làm', done: 'Xong' };
const TONE: Record<TaskStatus, Appearance> = { todo: 'default', doing: 'inprogress', done: 'success' };
const msg = (e: unknown) => (isCmdError(e) ? e.message : String(e));
const RECENT = 8;

/** YYYY-MM-DD in the local time zone (toISOString would be UTC: a day off before 07:00 in UTC+7). */
export const localDay = isoDay;

type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'none';
const BUCKETS: [Bucket, string][] = [
  ['overdue', 'Quá hạn'],
  ['today', 'Hôm nay'],
  ['week', '7 ngày tới'],
  ['later', 'Sau này'],
  ['none', 'Chưa có hạn'],
];

export function bucketOf(due: string | null, today: string, weekEnd: string): Bucket {
  if (!due) return 'none';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return due <= weekEnd ? 'week' : 'later';
}

const fmtDay = (d: string) => d.split('-').reverse().join('/');
const rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
/** "3 phút trước", "hôm qua", or the date for anything older than a week. */
export function ago(ms: number, now = Date.now()): string {
  const s = (ms - now) / 1000;
  if (Math.abs(s) < 60) return 'vừa xong';
  for (const [unit, size, max] of [['minute', 60, 60], ['hour', 3600, 24], ['day', 86400, 7]] as const) {
    const v = Math.round(s / size);
    if (Math.abs(v) < max) return rtf.format(v, unit);
  }
  return new Date(ms).toLocaleDateString('vi-VN');
}
const greeting = (h: number) => (h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối');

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
    ['Đang làm', tasks.filter((t) => t.status === 'doing').length, 'info', 'Việc bạn đang xử lý'],
    ['Còn tồn đọng', items.length, 'neutral', 'Việc + ghi chú chưa xong'],
    ['Quá hạn', groups.get('overdue')!.length, 'danger', 'Việc + ghi chú có hạn'],
    ['Hôm nay', groups.get('today')!.length, 'warning', 'Đến hạn hôm nay'],
    ['7 ngày tới', groups.get('week')!.length, 'info', 'Sắp đến hạn'],
  ];

  const report = async () => {
    try {
      const taken = new Set((await api.docList()).map((d) => d.path.toLowerCase()));
      const base = `Báo cáo công việc ${today}`;
      let path = `${base}.md`;
      for (let n = 2; taken.has(path.toLowerCase()); n++) path = `${base} ${n}.md`;
      const meta = await api.docCreate(path, reportMarkdown(BUCKETS.map(([b, l]) => [l, groups.get(b)!]), new Date()));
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
        <p className="home-greet">{greeting(now.getHours())} · {now.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 id="dash-h">Trang chủ</h1>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {soon.length > 0 && (
        <aside className="home-remind" aria-label="Nhắc hạn">
          <Icon name="warning" />
          <span className="home-remind-text">
            <strong>{[groups.get('overdue')!.length && `${groups.get('overdue')!.length} quá hạn`, groups.get('today')!.length && `${groups.get('today')!.length} đến hạn hôm nay`].filter(Boolean).join(' · ')}</strong>
            {soon.slice(0, 3).map((i) => (
              <button key={i.key} className="btn-link" onClick={() => (i.task ? open(i.task) : navigate({ name: 'doc', id: i.id }))}>{i.title}</button>
            ))}
            {soon.length > 3 && <span className="muted">+{soon.length - 3}</span>}
          </span>
        </aside>
      )}

      <section aria-labelledby="recent-h" className="home-section">
        <div className="home-section-head">
          <h2 id="recent-h">Ghi chú gần đây</h2>
          <button className="btn-subtle" onClick={() => navigate({ name: 'graph' })}><Icon name="graph" />Đồ thị ghi chú</button>
        </div>
        <ul className="note-cards" aria-label="Ghi chú gần đây">
          <li>
            <button className="note-card note-card-new" onClick={() => void createUntitled().catch((e) => setError(msg(e)))}>
              <span className="note-card-plus"><Icon name="plus" size={20} /></span>
              <span>Ghi chú mới</span>
            </button>
          </li>
          {recent.map(({ meta, snippet }) => {
            const proj = projectOfPath(meta.path);
            return (
              <li key={meta.id}>
                <button className="note-card" onClick={() => navigate({ name: 'doc', id: meta.id })} title={meta.path}>
                  <span className="note-card-title">{meta.icon && <span className="note-card-icon" aria-hidden>{meta.icon}</span>}{meta.title}</span>
                  <span className="note-card-snippet">{snippet || 'Chưa có nội dung'}</span>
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
          <h2 id="stats-h">Công việc của tôi</h2>
          <button className="btn-subtle" onClick={() => void report()} disabled={items.length === 0} title="Lưu danh sách việc chưa xong thành một ghi chú">
            <Icon name="file" />Tạo báo cáo
          </button>
        </div>
        <ul className="kpis" aria-label="Thống kê">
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
        <div className="card"><Empty icon="success">Không còn việc tồn đọng.</Empty></div>
      ) : (
        <div className="dash-grid">
          <div className="card">
            {BUCKETS.filter(([b]) => groups.get(b)!.length > 0).map(([b, label]) => (
              <section key={b} aria-label={label} className={`dash-bucket dash-${b}`}>
                <h2 className="list-head">{label} <span className="badge">{groups.get(b)!.length}</span></h2>
                <ul className="list">
                  {groups.get(b)!.map((i) => i.task ? ((t) => (
                    <li key={i.key}>
                      <span className="w-status">
                        <button className="lozenge-btn" onClick={() => void advance(t)} aria-label={`Chuyển trạng thái ${t.title}`} title="Bấm để chuyển trạng thái">
                          <Lozenge appearance={TONE[t.status]}>{LABEL[t.status]}</Lozenge>
                        </button>
                      </span>
                      <button className="cell-grow btn-link dash-title" onClick={() => open(t)}>
                        <span>{t.title}</span>
                        <small>{i.project ?? 'Không thuộc dự án'}</small>
                      </button>
                      <span className={`w-priority prio-${PRIORITY[t.priority].tone}`} title={`Ưu tiên ${PRIORITY[t.priority].label}`}>
                        <Icon name={PRIORITY[t.priority].icon} label={`Ưu tiên ${PRIORITY[t.priority].label}`} />
                      </span>
                      <span className="w-due cell-meta">{t.dueDate ? <><Icon name="calendar" size={12} />{fmtDay(t.dueDate)}</> : ''}</span>
                    </li>
                  ))(i.task) : (
                    <li key={i.key}>
                      <span className="w-status"><Lozenge appearance={/đang làm/i.test(i.status) ? 'inprogress' : 'default'}>{i.status || 'Ghi chú'}</Lozenge></span>
                      <button className="cell-grow btn-link dash-title" onClick={() => navigate({ name: 'doc', id: i.id })}>
                        <span>{i.icon && <span aria-hidden>{i.icon} </span>}{i.title}</span>
                        <small>Ghi chú · {i.project ?? 'Không thuộc dự án'}</small>
                      </button>
                      <span className="w-priority" />
                      <span className="w-due cell-meta">{i.due && <><Icon name="calendar" size={12} />{fmtDay(i.due)}</>}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="card">
            <h2 className="list-head">Theo dự án</h2>
            <ul className="list" aria-label="Tồn đọng theo dự án">
              {perProject.map(({ p, open: n, doing, overdue }) => (
                <li key={p?.id ?? 'none'}>
                  <button className="cell-grow btn-link dash-title" onClick={() => navigate({ name: 'tasks', ...(p && { projectId: p.id }) })}>
                    <span>{p?.name ?? 'Không thuộc dự án'}</span>
                    <small>{n} việc · {doing} đang làm{overdue ? ` · ${overdue} quá hạn` : ''}</small>
                  </button>
                  {overdue > 0 && <Lozenge appearance="removed">{overdue} quá hạn</Lozenge>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
