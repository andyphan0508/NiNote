import { api } from './ipc';
import { resolveProjectPath } from './projectMap';
import { headOf, parseRange, readFront } from './props';
import type { DocMeta, DocRow, Project, Task } from './types';

export type ScheduleTone = 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';

export interface ScheduleItem {
  id: string;
  kind: 'task' | 'note';
  sourceId: number;
  title: string;
  icon?: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD (>= startDate)
  status?: string;
  projectName?: string | null;
  tone: ScheduleTone;
  propKey?: string;
  rawTask?: Task;
}

export interface WeekBar {
  item: ScheduleItem;
  colStart: number; // 0..6
  colSpan: number;  // 1..7
  lane: number;     // 0..N
  continuesLeft: boolean;
  continuesRight: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const START_KEY = /^(start|bắt đầu|từ ngày|from)/i; // i18n-ignore: note data
const END_KEY = /^(end|kết thúc|đến ngày|to|hạn|deadline|due)/i; // i18n-ignore: note data

const pad2 = (n: number) => String(n).padStart(2, '0');

export function toIsoDay(y: number, m0: number, d: number): string {
  const dt = new Date(y, m0, d);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

export function parseIsoDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function diffDays(start: string, end: string): number {
  const a = parseIsoDay(start).getTime();
  const b = parseIsoDay(end).getTime();
  return Math.round((b - a) / 86400000);
}

export function daysInMonth(year: number, month0: number): string[] {
  const count = new Date(year, month0 + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => toIsoDay(year, month0, i + 1));
}

/** Monday-first 7-column weeks covering a month (5 or 6 weeks). */
export function monthWeeks(year: number, month0: number): string[][] {
  const first = new Date(year, month0, 1);
  const last = new Date(year, month0 + 1, 0);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  const totalDays = lead + last.getDate();
  const weekCount = Math.ceil(totalDays / 7);
  const weeks: string[][] = [];
  for (let w = 0; w < weekCount; w++) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) {
      row.push(toIsoDay(year, month0, 1 - lead + w * 7 + d));
    }
    weeks.push(row);
  }
  return weeks;
}

export function fmtShortDay(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function statusTone(status: string | undefined, endDate: string, today: string): ScheduleTone {
  const s = (status ?? '').toLowerCase();
  if (s === 'done' || s.includes('hoàn thành')) return 'emerald'; // i18n-ignore: note data
  if (endDate < today) return 'rose';
  if (s === 'doing' || s.includes('đang làm')) return 'blue'; // i18n-ignore: note data
  if (endDate === today) return 'amber';
  return 'indigo';
}

/** Extract all single-day and multi-day schedule items from a note's frontmatter. */
export function extractNoteSchedules(
  doc: DocMeta,
  content: string,
  projectName: string | null,
  today: string,
): ScheduleItem[] {
  const front = readFront(headOf(content));
  if (!front.props.length) return [];
  const statusProp = front.props.find((p) => p.type === 'status')?.value;
  const out: ScheduleItem[] = [];
  const used = new Set<string>();

  // 1. Explicit range properties (YYYY-MM-DD..YYYY-MM-DD)
  for (const p of front.props) {
    if (p.type !== 'range' || !p.value) continue;
    const [s, e] = parseRange(p.value);
    if (!s || !e) continue;
    used.add(p.key);
    out.push({
      id: `note:${doc.id}:${p.key}`,
      kind: 'note',
      sourceId: doc.id,
      title: doc.title,
      icon: front.icon ?? doc.icon,
      startDate: s,
      endDate: e,
      status: statusProp,
      projectName,
      tone: statusTone(statusProp, e, today),
      propKey: p.key,
    });
  }

  // 2. Paired Start + End/Deadline date properties
  const dates = front.props.filter((p) => p.type === 'date' && DATE_RE.test(p.value));
  const startProp = dates.find((p) => START_KEY.test(p.key));
  const endProp = dates.find((p) => END_KEY.test(p.key) && p.key !== startProp?.key);
  if (startProp && endProp) {
    const [s, e] = startProp.value <= endProp.value ? [startProp.value, endProp.value] : [endProp.value, startProp.value];
    used.add(startProp.key);
    used.add(endProp.key);
    out.push({
      id: `note:${doc.id}:pair`,
      kind: 'note',
      sourceId: doc.id,
      title: doc.title,
      icon: front.icon ?? doc.icon,
      startDate: s,
      endDate: e,
      status: statusProp,
      projectName,
      tone: statusTone(statusProp, e, today),
      propKey: `${startProp.key}..${endProp.key}`,
    });
  }

  // 3. Remaining single-day date properties
  for (const p of dates) {
    if (used.has(p.key)) continue;
    out.push({
      id: `note:${doc.id}:${p.key}`,
      kind: 'note',
      sourceId: doc.id,
      title: doc.title,
      icon: front.icon ?? doc.icon,
      startDate: p.value,
      endDate: p.value,
      status: statusProp,
      projectName,
      tone: statusTone(statusProp, p.value, today),
      propKey: p.key,
    });
  }
  return out;
}

/** Pack overlapping items in a 7-day week into non-overlapping horizontal lanes. */
export function layoutWeekBars(weekDays: string[], items: ScheduleItem[]): WeekBar[] {
  const weekStart = weekDays[0];
  const weekEnd = weekDays[6];
  const overlapping = items
    .filter((it) => it.startDate <= weekEnd && it.endDate >= weekStart)
    .sort((a, b) => {
      const aSpan = diffDays(a.startDate, a.endDate);
      const bSpan = diffDays(b.startDate, b.endDate);
      // Multi-day ranges first (longest first), then start date, then title
      return bSpan - aSpan || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title, 'vi');
    });

  const lanes: number[][] = []; // each lane tracks occupied column indices
  const bars: WeekBar[] = [];

  for (const item of overlapping) {
    const clampedStart = item.startDate < weekStart ? weekStart : item.startDate;
    const clampedEnd = item.endDate > weekEnd ? weekEnd : item.endDate;
    const colStart = Math.max(0, Math.min(6, diffDays(weekStart, clampedStart)));
    const colEnd = Math.max(colStart, Math.min(6, diffDays(weekStart, clampedEnd)));
    const colSpan = colEnd - colStart + 1;

    let lane = 0;
    while (true) {
      if (!lanes[lane]) lanes[lane] = [];
      const busy = lanes[lane].some((c) => c >= colStart && c <= colEnd);
      if (!busy) {
        for (let c = colStart; c <= colEnd; c++) lanes[lane].push(c);
        break;
      }
      lane++;
    }

    bars.push({
      item,
      colStart,
      colSpan,
      lane,
      continuesLeft: item.startDate < weekStart,
      continuesRight: item.endDate > weekEnd,
    });
  }
  return bars;
}

/** Aggregate all scheduled tasks and dated/ranged notes across the workspace. */
export async function loadSchedule(today: string): Promise<{
  items: ScheduleItem[];
  projects: Project[];
  docs: DocMeta[];
}> {
  const [tasks, projects, docs, heads] = await Promise.all([
    api.taskList({}).catch(() => [] as Task[]),
    api.projectList().catch(() => [] as Project[]),
    api.docList().catch(() => [] as DocMeta[]),
    api.docHeads().catch(() => [] as DocRow[]),
  ]);

  const projById = new Map(projects.map((p) => [p.id, p.name]));
  const items: ScheduleItem[] = [];

  for (const t of tasks) {
    if (!t.dueDate || !DATE_RE.test(t.dueDate)) continue;
    items.push({
      id: `task:${t.id}`,
      kind: 'task',
      sourceId: t.id,
      title: t.title,
      startDate: t.dueDate,
      endDate: t.dueDate,
      status: t.status,
      projectName: t.projectId != null ? projById.get(t.projectId) ?? null : null,
      tone: statusTone(t.status, t.dueDate, today),
      rawTask: t,
    });
  }

  // frontmatter dates & ranges: one call for every note's frontmatter (was one doc_read per note)
  for (const { meta, head } of heads) {
    const proj = resolveProjectPath(meta.path, projects).project;
    items.push(...extractNoteSchedules(meta, head, proj?.name ?? null, today));
  }

  items.sort((a, b) => a.startDate.localeCompare(b.startDate) || diffDays(b.startDate, b.endDate) - diffDays(a.startDate, a.endDate));
  return { items, projects, docs };
}
