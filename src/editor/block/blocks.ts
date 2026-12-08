import type { ChainedCommands } from '@tiptap/core';
import { setBlockType } from '@tiptap/pm/commands';
import { setToggle } from './extensions';
import { pickImages } from './images';
import { t, tk } from '../../lib/i18n';

export interface BlockDef {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  /** offered in "Chuyển thành…" (needs an existing text block) */
  turn: boolean;
  run(c: ChainedCommands): ChainedCommands;
}

// clearNodes() lifts a block out of callouts/toggles; inside them only reset the textblock type in place
const text = (c: ChainedCommands) =>
  c.command(({ editor, commands, state, dispatch }) =>
    editor.isActive('callout') || editor.isActive('toggle')
      ? state.selection.$from.parent.type.name === 'paragraph' || setBlockType(state.schema.nodes.paragraph)(state, dispatch)
      : commands.clearNodes(),
  );
const callout = (kind: string, label: string, hint: string, keywords: string): BlockDef => ({
  id: `callout-${kind}`,
  label,
  hint,
  keywords: `callout ${keywords}`,
  turn: true,
  run: (c) => text(c).wrapIn('callout', { kind }),
});

export const BLOCKS: BlockDef[] = [
  { id: 'paragraph', label: tk('Văn bản'), hint: tk('Đoạn văn thường'), keywords: 'text paragraph van ban doan', turn: true, run: (c) => text(c) },
  { id: 'h1', label: tk('Tiêu đề 1'), hint: tk('Tiêu đề lớn'), keywords: 'h1 heading tieu de', turn: true, run: (c) => text(c).setHeading({ level: 1 }) },
  { id: 'h2', label: tk('Tiêu đề 2'), hint: tk('Tiêu đề vừa'), keywords: 'h2 heading tieu de', turn: true, run: (c) => text(c).setHeading({ level: 2 }) },
  { id: 'h3', label: tk('Tiêu đề 3'), hint: tk('Tiêu đề nhỏ'), keywords: 'h3 heading tieu de', turn: true, run: (c) => text(c).setHeading({ level: 3 }) },
  { id: 'bullet', label: tk('Danh sách'), hint: tk('Danh sách dấu chấm'), keywords: 'bullet list ul danh sach', turn: true, run: (c) => text(c).toggleBulletList() },
  { id: 'ordered', label: tk('Danh sách số'), hint: tk('Danh sách đánh số'), keywords: 'ordered number list ol danh sach so', turn: true, run: (c) => text(c).toggleOrderedList() },
  { id: 'checklist', label: 'Checklist', hint: tk('Danh sách có ô đánh dấu'), keywords: 'checklist todo task checkbox viec can lam', turn: false, run: (c) => text(c).toggleTaskList() },
  { id: 'toggle', label: 'Toggle', hint: tk('Danh sách thu gọn'), keywords: 'toggle details collapse danh sach thu gon', turn: true, run: (c) => c.command(setToggle) },
  { id: 'task', label: tk('Việc cần làm'), hint: tk('Danh sách có ô đánh dấu'), keywords: 'todo task checkbox viec can lam', turn: true, run: (c) => text(c).toggleTaskList() },
  { id: 'quote', label: tk('Trích dẫn'), hint: tk('Đoạn trích dẫn'), keywords: 'quote blockquote trich dan', turn: true, run: (c) => text(c).setBlockquote() },
  { id: 'code', label: tk('Khối mã'), hint: tk('Mã nguồn'), keywords: 'code block khoi ma', turn: true, run: (c) => text(c).setCodeBlock() },
  callout('note', tk('Callout: Ghi chú'), tk('Hộp nổi bật [!note]'), 'note ghi chu'),
  callout('info', tk('Callout: Thông tin'), tk('Hộp nổi bật [!info]'), 'info thong tin'),
  callout('tip', tk('Callout: Mẹo'), tk('Hộp nổi bật [!tip]'), 'tip meo'),
  callout('warning', tk('Callout: Cảnh báo'), tk('Hộp nổi bật [!warning]'), 'warning canh bao'),
  callout('danger', tk('Callout: Nguy hiểm'), tk('Hộp nổi bật [!danger]'), 'danger nguy hiem'),
  { id: 'notelink', label: tk('Liên kết tới ghi chú'), hint: tk('Gõ [[ để chọn ghi chú'), keywords: 'link note page lien ket ghi chu trang [[', turn: false, run: (c) => c.insertContent('[[') },
  { id: 'database', label: 'Database', hint: tk('Bảng / board các ghi chú con'), keywords: 'database table board co so du lieu bang ghi chu con', turn: false, run: (c) => c.insertContent({ type: 'database', attrs: { folder: '', view: 'table' } }) },
  { id: 'image', label: tk('Ảnh'), hint: tk('Chèn ảnh từ máy (hoặc dán / kéo thả)'), keywords: 'image picture photo anh hinh', turn: false, run: (c) => c.command(({ editor }) => (pickImages(editor), true)) },
  { id: 'hr', label: tk('Đường kẻ'), hint: tk('Đường phân cách'), keywords: 'divider hr duong ke phan cach', turn: false, run: (c) => c.setHorizontalRule() },
  { id: 'table', label: tk('Bảng'), hint: tk('Bảng 3×3'), keywords: 'table bang', turn: false, run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
];

/** lower-case, no diacritics, so "tieu de" finds "Tiêu đề" */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').toLowerCase(); // i18n-ignore

export const filterBlocks = (query: string, list: BlockDef[] = BLOCKS) => {
  const q = fold(query).trim();
  if (!q) return list;
  // a label that starts with the query first ("/anh" → Ảnh before Danh sách), then any match
  // the label is matched as written and as shown (English UI), so both "/anh" and "/image" work
  const label = (b: BlockDef) => fold(t(b.label));
  const rank = (b: BlockDef) => (label(b).startsWith(q) ? 0 : label(b).split(' ').some((w) => w.startsWith(q)) ? 1 : 2);
  return list.filter((b) => fold(`${b.label} ${t(b.label)} ${b.keywords}`).includes(q)).sort((a, b) => rank(a) - rank(b));
};
