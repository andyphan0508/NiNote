import { locale, t, tk } from './i18n';
import { api } from './ipc';
import { resolveProjectPath } from './projectMap';
import { extractNoteSchedules, type ScheduleItem } from './schedule';
import type { DocMeta, DocRow, Project, Task } from './types';

/**
 * Open work with a deadline, from both sources: DeckNote tasks (`dueDate`) and notes whose frontmatter has a deadline
 * (`Hạn: 2026-12-31`, `Deadline:`, an end date or a `a..b` range). Notes marked done are left out.
 */
export interface DueItem {
  key: string; // stable per item (dedupe of reminders)
  kind: 'task' | 'note';
  id: number; // task id or doc id
  title: string;
  icon?: string | null;
  due: string | null; // YYYY-MM-DD
  status: string;
  project: string | null;
  task?: Task;
}


const DEADLINE_KEY = /(^|\.\.)(end|kết thúc|đến ngày|to|hạn|deadline|due)/i; // i18n-ignore: matches property names in notes
const DONE = /^(done|hoàn thành|xong)$/i; // i18n-ignore

/** Note deadlines only: a plain "Ngày tạo: …" is a date, not something due. */
export function noteDeadlines(heads: DocRow[], projects: Project[], today: string): DueItem[] {
  const out: DueItem[] = [];
  for (const { meta, head } of heads) {
    const project = resolveProjectPath(meta.path, projects).project?.name ?? null;
    const items = extractNoteSchedules(meta, head, project, today)
      .filter((s) => !DONE.test((s.status ?? '').trim()) && (s.startDate !== s.endDate || DEADLINE_KEY.test(s.propKey ?? '')));
    for (const s of items) out.push(fromNote(s, meta));
  }
  return out;
}

const fromNote = (s: ScheduleItem, meta: DocMeta): DueItem => ({
  key: s.id, kind: 'note', id: meta.id, title: s.title, icon: s.icon, due: s.endDate,
  status: s.status ?? '', project: s.projectName ?? null,
});

export function taskItems(tasks: Task[], projects: Project[]): DueItem[] {
  const name = new Map(projects.map((p) => [p.id, p.name]));
  return tasks.filter((t) => t.status !== 'done').map((t) => ({
    key: `task:${t.id}`, kind: 'task', id: t.id, title: t.title, due: t.dueDate, status: t.status,
    project: t.projectId != null ? name.get(t.projectId) ?? null : null, task: t,
  }));
}

/** Every open task and note deadline. Three IPC calls, whatever the number of notes. */
export async function loadDue(today: string): Promise<{ items: DueItem[]; projects: Project[] }> {
  const [tasks, projects, heads] = await Promise.all([api.taskList({}), api.projectList(), api.docHeads().catch(() => [] as DocRow[])]);
  return { items: [...taskItems(tasks, projects), ...noteDeadlines(heads, projects, today)], projects };
}

const fmt = (d: string) => d.split('-').reverse().join('/');
const LABEL: Record<string, string> = { todo: tk('Cần làm'), doing: tk('Đang làm') };

/** A Markdown report of unfinished work, grouped like the dashboard; saved as an ordinary note. */
export function reportMarkdown(groups: [string, DueItem[]][], now: Date): string {
  const all = groups.flatMap(([, l]) => l);
  const lines = [
    `# ${t('Báo cáo công việc {day}', { day: fmt(isoDay(now)) })}`, '',
    t('Tạo lúc {time} · {n} việc chưa xong.', { time: now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }), n: all.length }), '',
  ];
  for (const [label, list] of groups) {
    if (!list.length) continue;
    lines.push(`## ${label} (${list.length})`, '');
    for (const i of list) {
      const meta = [i.project ?? t('Không thuộc dự án'), i.due && t('hạn {day}', { day: fmt(i.due) }), LABEL[i.status] ? t(LABEL[i.status]) : (i.status || null), i.kind === 'note' && t('ghi chú')]
        .filter(Boolean).join(' · ');
      lines.push(`- [ ] ${i.title.replace(/[[\]]/g, '\\$&')} — ${meta}`);
    }
    lines.push('');
  }
  const per = new Map<string, DueItem[]>();
  const none = t('Không thuộc dự án');
  for (const i of all) per.set(i.project ?? none, [...(per.get(i.project ?? none) ?? []), i]);
  if (per.size) {
    const today = isoDay(now);
    lines.push(`## ${t('Theo dự án')}`, '', `| ${t('Dự án')} | ${t('Chưa xong')} | ${t('Đang làm')} | ${t('Quá hạn')} |`, '| --- | --- | --- | --- |');
    for (const [p, l] of per) lines.push(`| ${p.replace(/\|/g, '\\|')} | ${l.length} | ${l.filter((i) => i.status === 'doing' || /đang làm|in progress/i.test(i.status)).length} | ${l.filter((i) => i.due && i.due < today).length} |`); // i18n-ignore: status is note data
    lines.push('');
  }
  return lines.join('\n');
}

export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
