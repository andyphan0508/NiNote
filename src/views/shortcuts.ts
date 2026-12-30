import { tk } from '../lib/tk';

const mac = /Mac|iPad|iPhone/.test(navigator.platform);
/** Key hint with this system's modifier names. */
export const keys = (hint: string) => (mac ? hint : hint.replace('⇧⌘', 'Ctrl+Shift+').replace('⌘', 'Ctrl+'));
export const quickOpenShortcut = keys('⌘K');

/** Keyboard shortcuts, listed in the "Tạo" menu and in Settings so they can be discovered (handled in App). */
export const SHORTCUTS: [string, string][] = [
  [keys('⌘N'), tk('Ghi chú mới (cùng thư mục)')],
  [keys('⇧⌘N'), tk('Bảng database mới')],
  [keys('⌘S'), tk('Lưu ngay')],
  [quickOpenShortcut, tk('Mở nhanh')],
  [keys('⌘1 / 2 / 3'), tk('Trang chủ / Việc cần làm / Lịch')],
  [keys('⌘,'), tk('Cài đặt')],
  [keys('⌘\\'), tk('Ẩn / hiện thanh bên')],
];
