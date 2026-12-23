import { tk } from '../lib/tk';

export const quickOpenShortcut = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘K' : 'Ctrl+K';

/** Keyboard shortcuts, listed in the "Tạo" menu and in Settings so they can be discovered (handled in App). */
export const SHORTCUTS: [string, string][] = [
  ['⌘N', tk('Ghi chú mới (cùng thư mục)')],
  ['⇧⌘N', tk('Bảng database mới')],
  ['⌘S', tk('Lưu ngay')],
  [quickOpenShortcut, tk('Mở nhanh')],
  ['⌘1 / 2 / 3', tk('Trang chủ / Việc cần làm / Lịch')],
  ['⌘,', tk('Cài đặt')],
  ['⌘\\', tk('Ẩn / hiện thanh bên')],
];
