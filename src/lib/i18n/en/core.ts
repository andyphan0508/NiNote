/** Shared words and the core's error messages (Rust sends "<kind>: <detail>"). */
const core: Record<string, string> = {
  '{n} việc': '{n} task|{n} tasks',
  'chưa mở workspace': 'no workspace is open',
  'không tìm thấy': 'not found',
  'đã tồn tại': 'already exists',
  'đường dẫn không hợp lệ': 'invalid path',
  'dữ liệu không hợp lệ': 'invalid data',
  'file đã thay đổi trên đĩa': 'the file changed on disk',
  'file không phải UTF-8': 'the file is not UTF-8',
  'không tương thích': 'incompatible',
  'backup hỏng': 'corrupt backup',
  'lỗi DB': 'database error',
  'thiếu dữ liệu ảnh': 'missing image data',
  // notices (lib/notify)
  'quá hạn': 'overdue',
  'đến hạn hôm nay': 'due today',
  'đến hạn ngày mai': 'due tomorrow',
  'sắp đến hạn': 'due soon',
  'Nhắc hạn': 'Reminders',
  'Thông báo thử: NiNote sẽ nhắc hạn như thế này.': 'Test notification: this is how NiNote will remind you of deadlines.',
  '{n} ghi chú mới': '{n} new note|{n} new notes',
  '{n} ghi chú thay đổi': '{n} note changed|{n} notes changed',
  '{n} ghi chú đổi tên': '{n} note renamed|{n} notes renamed',
  '{n} ghi chú bị xoá': '{n} note deleted|{n} notes deleted',
  'Đồng bộ từ ổ đĩa: {list}': 'Synced from disk: {list}',
};
export default core;
