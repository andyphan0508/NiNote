import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, isCmdError } from '../lib/ipc';
import { setProp } from '../lib/props';
import {
  daysInMonth,
  diffDays,
  fmtShortDay,
  layoutWeekBars,
  loadSchedule,
  monthWeeks,
  type ScheduleItem,
} from '../lib/schedule';
import { bumpDocs, useAppState, type Route } from '../lib/store';
import { fileTitle } from '../lib/titles';
import type { Project, Task, TaskStatus } from '../lib/types';
import { Icon, PRIORITY } from '../ui';
import { localDay } from './DashboardView';
import DbNoteModal from './DbNoteModal';
import { errText, locale, t, tk } from '../lib/i18n';

type ViewMode = 'month' | 'timeline';
type FilterKind = 'all' | 'range' | 'task' | 'note';

const WEEKDAYS = [tk('T2'), tk('T3'), tk('T4'), tk('T5'), tk('T6'), tk('T7'), tk('CN')];
const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: tk('Cần làm'), doing: tk('Đang làm'), done: tk('Xong') };
const msg = errText;

export default function CalendarView(_props: { route: Extract<Route, { name: 'calendar' }> }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const now = useMemo(() => new Date(), []);
  const today = useMemo(() => localDay(now), [now]);

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0..11
  const [view, setView] = useState<ViewMode>('month');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Peek modal for notes & quick edit modal for tasks
  const [peekDocId, setPeekDocId] = useState<number | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);

  // Quick-create schedule modal
  const [creating, setCreating] = useState<{
    kind: 'note' | 'task';
    title: string;
    startDate: string;
    endDate: string;
    projectId: string;
    priority: number;
  } | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await loadSchedule(today);
      setItems(data.items);
      setProjects(data.projects);
      setError(null);
    } catch (e) {
      setError(msg(e));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    void reload();
  }, [reload, docsVersion]);

  const stepMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const goToday = () => {
    setYear(now.getFullYear());
    setMonth(now.getMonth());
  };

  const openCreate = (day = today) => {
    setCreating({
      kind: 'note',
      title: '',
      startDate: day,
      endDate: day,
      projectId: '',
      priority: 1,
    });
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!creating) return;
    const title = creating.title.trim();
    if (!title) return setError(t('Vui lòng nhập tiêu đề lịch.'));
    setError(null);
    try {
      const proj = creating.projectId ? projects.find((p) => p.id === Number(creating.projectId)) ?? null : null;
      if (creating.kind === 'task') {
        await api.taskCreate({
          title,
          dueDate: creating.startDate || today,
          projectId: proj?.id ?? null,
          priority: creating.priority,
        });
      } else {
        const start = creating.startDate || today;
        const end = creating.endDate && creating.endDate >= start ? creating.endDate : start;
        const safe = fileTitle(title) || t('Lịch mới');
        const dir = proj ? `${proj.folder}/` : '';
        let content = `# ${title}\n\n`;
        content = setProp(content, 'Thời gian', { type: 'range', value: `${start}..${end}`, items: [] }); // i18n-ignore: property names/values are note data
        content = setProp(content, 'Trạng thái', { type: 'status', value: 'Chưa bắt đầu', items: [] }); // i18n-ignore
        if (proj) content = setProp(content, 'Dự án', { type: 'text', value: proj.name, items: [] }); // i18n-ignore
        let created = false;
        for (let i = 1; !created; i++) {
          const path = `${dir}${i === 1 ? safe : `${safe} ${i}`}.md`;
          try {
            await api.docCreate(path, content);
            created = true;
          } catch (err) {
            if (!(isCmdError(err) && err.code === 'already_exists')) throw err;
          }
        }
      }
      setCreating(null);
      bumpDocs();
      await reload();
    } catch (err) {
      setError(msg(err));
    }
  };

  const saveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setError(null);
    try {
      await api.taskUpdate(editTask.id, {
        title: editTask.title,
        notes: editTask.notes,
        status: editTask.status,
        priority: editTask.priority,
        projectId: editTask.projectId,
        docId: editTask.docId,
        dueDate: editTask.dueDate,
      });
      setEditTask(null);
      bumpDocs();
      await reload();
    } catch (err) {
      setError(msg(err));
    }
  };

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'range') return items.filter((it) => it.startDate !== it.endDate);
    return items.filter((it) => it.kind === filter);
  }, [items, filter]);

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const weeks = useMemo(() => monthWeeks(year, month), [year, month]);
  const monthDays = useMemo(() => daysInMonth(year, month), [year, month]);
  const monthStart = monthDays[0];
  const monthEnd = monthDays[monthDays.length - 1];

  const monthItems = useMemo(
    () => filtered.filter((it) => it.startDate <= monthEnd && it.endDate >= monthStart),
    [filtered, monthStart, monthEnd],
  );

  const openItem = (it: ScheduleItem) => {
    if (it.kind === 'note') setPeekDocId(it.sourceId);
    else if (it.rawTask) setEditTask(it.rawTask);
  };

  const monthTitle = locale() === 'vi-VN' ? `Tháng ${month + 1}, ${year}` : new Date(year, month, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }); // i18n-ignore

  return (
    <section aria-labelledby="cal-h" className="page cal-page">
      <header className="cal-header">
        <div className="cal-header-left">
          <h1 id="cal-h">{t('Lịch làm việc')}</h1>
          <span className="badge">{t('{n} mục', { n: monthItems.length })}</span>
        </div>

        <div className="cal-header-center">
          <div className="cal-nav">
            <button type="button" className="icon-btn" aria-label={t('Tháng trước')} onClick={() => stepMonth(-1)}>
              <span style={{ transform: 'rotate(180deg)', display: 'inline-flex' }}><Icon name="chevron" size={14} /></span>
            </button>
            <span className="cal-month-label">{monthTitle}</span>
            <button type="button" className="icon-btn" aria-label={t('Tháng sau')} onClick={() => stepMonth(1)}>
              <Icon name="chevron" size={14} />
            </button>
            <button type="button" className="btn-subtle cal-today-btn" onClick={goToday}>{t('Hôm nay')}</button>
          </div>
        </div>

        <div className="cal-header-right">
          <div className="db-views" role="tablist" aria-label={t('Chế độ xem lịch')}>
            <button type="button" role="tab" aria-selected={view === 'month'} onClick={() => setView('month')}>
              {t('Lịch tháng')}
            </button>
            <button type="button" role="tab" aria-selected={view === 'timeline'} onClick={() => setView('timeline')}>
              Timeline
            </button>
          </div>
          <button type="button" className="btn-primary" onClick={() => openCreate()}>
            <Icon name="plus" size={14} />
            {t('Đặt lịch')}
          </button>
        </div>
      </header>

      <div className="cal-filters" role="group" aria-label={t('Lọc lịch')}>
        {([
          ['all', t('Tất cả')],
          ['range', t('Khoảng thời gian')],
          ['task', t('Công việc')],
          ['note', t('Ghi chú')],
        ] as [FilterKind, string][]).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`cal-chip${filter === id ? ' is-active' : ''}`}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="error">{error}</p>}

      {loading ? (
        <div className="card cal-empty muted">{t('Đang tải lịch làm việc…')}</div>
      ) : view === 'month' ? (
        <div className="card cal-grid-card" aria-label={t('Lịch tháng')}>
          <div className="cal-weekdays" aria-hidden>
            {WEEKDAYS.map((w, i) => (
              <span key={w} className={i >= 5 ? 'is-weekend' : undefined}>{t(w)}</span>
            ))}
          </div>
          <div className="cal-weeks">
            {weeks.map((week, wi) => {
              const bars = layoutWeekBars(week, filtered);
              const maxLane = bars.reduce((m, b) => Math.max(m, b.lane), -1);
              return (
                <div key={wi} className="cal-week">
                  <div className="cal-week-cells">
                    {week.map((day, di) => {
                      const inMonth = day.startsWith(monthPrefix);
                      const isToday = day === today;
                      const dayNum = Number(day.slice(8));
                      return (
                        <div
                          key={day}
                          className={`cal-cell${!inMonth ? ' is-out' : ''}${isToday ? ' is-today' : ''}${di >= 5 ? ' is-weekend' : ''}`}
                        >
                          <div className="cal-cell-head">
                            <span className={`cal-day-num${isToday ? ' is-today' : ''}`}>{dayNum}</span>
                            <button
                              type="button"
                              className="icon-btn cal-day-add"
                              aria-label={t('Đặt lịch ngày {day}', { day })}
                              title={t('Đặt lịch ngày này')}
                              onClick={() => openCreate(day)}
                            >
                              <Icon name="plus" size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {maxLane >= 0 && (
                    <div className="cal-week-bars" style={{ '--lanes': maxLane + 1 } as React.CSSProperties}>
                      {bars.map((b) => {
                        const isRange = b.item.startDate !== b.item.endDate;
                        const spanDays = diffDays(b.item.startDate, b.item.endDate) + 1;
                        return (
                          <button
                            key={`${b.item.id}-${wi}`}
                            type="button"
                            className={`cal-bar tone-${b.item.tone}${isRange ? ' is-range' : ''}${b.continuesLeft ? ' cont-l' : ''}${b.continuesRight ? ' cont-r' : ''}`}
                            style={{
                              gridColumn: `${b.colStart + 1} / span ${b.colSpan}`,
                              gridRow: b.lane + 1,
                            }}
                            title={`${b.item.title} (${isRange ? `${fmtShortDay(b.item.startDate)} → ${fmtShortDay(b.item.endDate)} · ${t('{n} ngày', { n: spanDays })}` : fmtShortDay(b.item.startDate)})`}
                            onClick={() => openItem(b.item)}
                          >
                            <span className="cal-bar-icon" aria-hidden>
                              {b.item.kind === 'task' ? '☑' : b.item.icon || '📄'}
                            </span>
                            <span className="cal-bar-title">{b.item.title}</span>
                            {isRange && b.colSpan >= 2 && (
                              <span className="cal-bar-dur">{spanDays}d</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card tl-card" aria-label={t('Dòng thời gian')}>
          <div className="tl-scroll">
            <div className="tl-grid" style={{ '--days': monthDays.length } as React.CSSProperties}>
              <div className="tl-head-row">
                <div className="tl-label-col tl-head-label">{t('Công việc / Ghi chú')}</div>
                <div className="tl-days-head">
                  {monthDays.map((d) => {
                    const dt = new Date(year, month, Number(d.slice(8)));
                    const isWknd = dt.getDay() === 0 || dt.getDay() === 6;
                    const isToday = d === today;
                    return (
                      <div key={d} className={`tl-day-col${isWknd ? ' is-weekend' : ''}${isToday ? ' is-today' : ''}`}>
                        <span>{Number(d.slice(8))}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {monthItems.length === 0 ? (
                <div className="cal-empty muted">
                  {t('Chưa có mục nào có hạn hoặc khoảng thời gian trong {month}.', { month: monthTitle.toLowerCase() })} {t('Bấm')} <strong>{t('Đặt lịch')}</strong> {t('để thêm mới.')}
                </div>
              ) : (
                monthItems.map((it) => {
                  const total = monthDays.length;
                  const cStart = it.startDate < monthStart ? monthStart : it.startDate;
                  const cEnd = it.endDate > monthEnd ? monthEnd : it.endDate;
                  const startIdx = Math.max(0, diffDays(monthStart, cStart));
                  const endIdx = Math.min(total - 1, diffDays(monthStart, cEnd));
                  const leftPct = (startIdx / total) * 100;
                  const widthPct = ((endIdx - startIdx + 1) / total) * 100;
                  const isRange = it.startDate !== it.endDate;
                  const dur = diffDays(it.startDate, it.endDate) + 1;
                  const todayIdx = today >= monthStart && today <= monthEnd ? diffDays(monthStart, today) : -1;

                  return (
                    <div key={it.id} className="tl-row">
                      <button type="button" className="tl-label-col tl-row-btn" onClick={() => openItem(it)}>
                        <span className="tl-row-title">
                          <span aria-hidden>{it.kind === 'task' ? '☑' : it.icon || '📄'}</span>
                          <span>{it.title}</span>
                        </span>
                        <span className="tl-row-meta">
                          <span>{isRange ? `${fmtShortDay(it.startDate)} → ${fmtShortDay(it.endDate)}` : fmtShortDay(it.startDate)}</span>
                          {it.projectName && <span className="note-card-chip">{it.projectName}</span>}
                        </span>
                      </button>

                      <div className="tl-track">
                        {todayIdx >= 0 && (
                          <span
                            className="tl-today-line"
                            style={{ left: `${((todayIdx + 0.5) / total) * 100}%` }}
                            aria-hidden
                          />
                        )}
                        <button
                          type="button"
                          className={`tl-bar tone-${it.tone}${isRange ? ' is-range' : ''}${it.startDate < monthStart ? ' cont-l' : ''}${it.endDate > monthEnd ? ' cont-r' : ''}`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          title={`${it.title} (${fmtShortDay(it.startDate)}${isRange ? ` → ${fmtShortDay(it.endDate)} · ${t('{n} ngày', { n: dur })}` : ''})`}
                          onClick={() => openItem(it)}
                        >
                          <span className="tl-bar-text">{it.title}</span>
                          {isRange && <span className="tl-bar-dur">{dur}d</span>}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick-create schedule modal */}
      {creating && (
        <>
          <div className="modal-backdrop" onClick={() => setCreating(null)} />
          <form
            onSubmit={submitCreate}
            role="dialog"
            aria-modal="true"
            aria-label={t('Đặt lịch mới')}
            className="modal"
            onKeyDown={(e) => e.key === 'Escape' && setCreating(null)}
          >
            <div className="modal-head">
              <h2>{t('Đặt lịch mới')}</h2>
              <button type="button" className="icon-btn" aria-label={t('Đóng')} onClick={() => setCreating(null)}>
                <Icon name="close" />
              </button>
            </div>
            <div className="modal-body">
              <div className="task-scope-tabs" role="tablist" aria-label={t('Loại lịch')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={creating.kind === 'note'}
                  onClick={() => setCreating({ ...creating, kind: 'note' })}
                >
                  {t('Khoảng thời gian (Ghi chú)')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={creating.kind === 'task'}
                  onClick={() => setCreating({ ...creating, kind: 'task' })}
                >
                  {t('Deadline (Công việc)')}
                </button>
              </div>

              <label className="field">
                {t('Tiêu đề')}
                <input
                  autoFocus
                  placeholder={creating.kind === 'note' ? t('VD: Sprint giao diện v0.2') : t('VD: Nộp báo cáo tuần')}
                  value={creating.title}
                  onChange={(e) => setCreating({ ...creating, title: e.target.value })}
                />
              </label>

              {creating.kind === 'note' ? (
                <div className="grid-2">
                  <label className="field">
                    {t('Ngày bắt đầu')}
                    <input
                      type="date"
                      value={creating.startDate}
                      onChange={(e) => {
                        const s = e.target.value;
                        setCreating({ ...creating, startDate: s, endDate: creating.endDate < s ? s : creating.endDate });
                      }}
                    />
                  </label>
                  <label className="field">
                    {t('Ngày kết thúc')}
                    <input
                      type="date"
                      min={creating.startDate}
                      value={creating.endDate}
                      onChange={(e) => setCreating({ ...creating, endDate: e.target.value })}
                    />
                  </label>
                </div>
              ) : (
                <div className="grid-2">
                  <label className="field">
                    {t('Hạn hoàn thành')}
                    <input
                      type="date"
                      value={creating.startDate}
                      onChange={(e) => setCreating({ ...creating, startDate: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    {t('Ưu tiên')}
                    <select
                      value={creating.priority}
                      onChange={(e) => setCreating({ ...creating, priority: Number(e.target.value) })}
                    >
                      {PRIORITY.map((p, n) => <option key={n} value={n}>{t(p.label)}</option>)}
                    </select>
                  </label>
                </div>
              )}

              <label className="field">
                {t('Dự án')}
                <select
                  value={creating.projectId}
                  onChange={(e) => setCreating({ ...creating, projectId: e.target.value })}
                >
                  <option value="">{t('Không thuộc dự án')}</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-subtle" onClick={() => setCreating(null)}>{t('Huỷ')}</button>
              <button type="submit" className="btn-primary">{t('Lưu vào lịch')}</button>
            </div>
          </form>
        </>
      )}

      {/* Task edit modal when clicking a task on the calendar */}
      {editTask && (
        <>
          <div className="modal-backdrop" onClick={() => setEditTask(null)} />
          <form
            onSubmit={saveTask}
            role="dialog"
            aria-modal="true"
            aria-label={t('Sửa công việc trên lịch')}
            className="modal"
            onKeyDown={(e) => e.key === 'Escape' && setEditTask(null)}
          >
            <div className="modal-head">
              <h2>{t('Sửa công việc')}</h2>
              <button type="button" className="icon-btn" aria-label={t('Đóng')} onClick={() => setEditTask(null)}>
                <Icon name="close" />
              </button>
            </div>
            <div className="modal-body">
              <label className="field">
                {t('Tiêu đề')}
                <input autoFocus value={editTask.title} onChange={(e) => setEditTask({ ...editTask, title: e.target.value })} />
              </label>
              <div className="grid-2">
                <label className="field">
                  {t('Trạng thái')}
                  <select
                    value={editTask.status}
                    onChange={(e) => setEditTask({ ...editTask, status: e.target.value as TaskStatus })}
                  >
                    {(Object.keys(TASK_STATUS_LABEL) as TaskStatus[]).map((s) => (
                      <option key={s} value={s}>{t(TASK_STATUS_LABEL[s])}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t('Hạn hoàn thành')}
                  <input
                    type="date"
                    value={editTask.dueDate ?? ''}
                    onChange={(e) => setEditTask({ ...editTask, dueDate: e.target.value || null })}
                  />
                </label>
              </div>
              <label className="field">
                {t('Ghi chú')}
                <textarea value={editTask.notes} onChange={(e) => setEditTask({ ...editTask, notes: e.target.value })} />
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn-subtle" onClick={() => setEditTask(null)}>{t('Huỷ')}</button>
              <button type="submit" className="btn-primary">{t('Lưu')}</button>
            </div>
          </form>
        </>
      )}

      {/* Note peek modal when clicking a note bar on the calendar */}
      {peekDocId !== null && (
        <DbNoteModal
          docId={peekDocId}
          contextLabel={t('Lịch làm việc')}
          onClose={() => {
            setPeekDocId(null);
            void reload();
          }}
        />
      )}
    </section>
  );
}
