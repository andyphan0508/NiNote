<p align="center">
  <img src="public/logo.png" alt="NiNote Logo" width="112" height="112" />
</p>

<h1 align="center">NiNote</h1>

<p align="center">
  <strong>Ứng dụng ghi chú Markdown, quản lý Database kiểu Notion và Lịch làm việc — lưu trữ hoàn toàn trên máy của bạn.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1a-2563eb?style=flat-square" alt="Version 0.1a" />
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Rust-Core-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/Local--First-Markdown-15803d?style=flat-square" alt="Local-first Markdown" />
</p>

---

## Giới thiệu

**NiNote** là ứng dụng ghi chú và tổ chức công việc cá nhân dành cho desktop, kết hợp trải nghiệm trực quan mượt mà của **Notion** với sự tự do, bền vững của **Markdown thuần (`.md`)** lưu trực tiếp trên ổ đĩa của bạn.

- **100% Local-First & Riêng tư**: Toàn bộ ghi chú là file `.md` tiêu chuẩn nằm ngay trong thư mục Workspace bạn chọn — không phụ thuộc đám mây, không khóa dữ liệu, mở được bằng bất kỳ trình soạn thảo nào.
- **Nhanh & Nhẹ**: Nhân xử lý viết bằng **Rust + SQLite (FTS5)** cho tìm kiếm tiếng Việt không dấu tức thì, đóng gói gọn nhẹ bằng **Tauri v2**.
- **Giao diện tinh gọn chuẩn Desktop**: Bố cục thẻ nổi tách biệt, font Inter Variable hiển thị mịn, hiệu ứng chuyển cảnh nhẹ nhàng và hệ thống popup chỉnh thuộc tính gọn gàng.

---

## Tính năng nổi bật

### 1. Trình soạn thảo khối trực quan & Markdown hai chiều
- Soạn thảo trực quan theo từng khối (TipTap) hoặc chuyển đổi linh hoạt sang **Markdown thô** (CodeMirror 6) mà không làm mất định dạng.
- Hỗ trợ menu lệnh nhanh `/`, liên kết giữa các ghi chú bằng `[[`, **Checklist**, **Toggle thu gọn**, **Callout**, bảng biểu, tô màu chữ/nền và thanh định dạng nổi.
- Quản lý **Thuộc tính trang (Properties)**, **Công việc** và **Liên kết ngược (Backlinks)** ngay qua popup trên thanh công cụ đầu trang, giữ không gian viết rộng thoáng.

### 2. Database kiểu Notion ngay trong ghi chú
- Tạo nhanh bảng chứa nhiều ghi chú bằng nút **Bảng database** ở thanh bên hoặc gõ `/database`.
- Hỗ trợ chuyển đổi giữa **Bảng (Table)** và **Board (Kanban)**, lọc nhanh, sắp xếp đa cột và bộ đếm `COUNT`.
- **Phân loại (Select) & Tags màu pastel**: Chọn nhanh các giá trị đã có hoặc tạo mới ngay trong ô; hỗ trợ **Nhóm theo thuộc tính (`Nhóm: ...`)** thu gọn được giống Notion.
- **Mở ghi chú ngay trong bảng (Center Peek)**: Bấm **`MỞ`** trên từng hàng/thẻ để xem và chỉnh sửa toàn bộ nội dung ghi chú ngay trên bảng mà không rời ngữ cảnh.

### 3. Lịch làm việc & Timeline tự động
- **Tự động map toàn bộ deadline**: Tổng hợp mọi công việc có hạn (`dueDate`) và mọi ghi chú có thuộc tính ngày / khoảng thời gian vào một màn hình **Lịch làm việc** duy nhất.
- **Hỗ trợ khoảng thời gian (`Từ ngày → Đến ngày`)**: Hiển thị trực quan dưới dạng thanh kéo dài liên tục trên **Lịch tháng** và biểu đồ ngang **Timeline (Gantt)** kèm đường đánh dấu **Hôm nay**.
- Đặt lịch mới trực tiếp trên lịch (tạo ghi chú có range time hoặc công việc có deadline) và bấm trực tiếp vào bất kỳ thanh lịch nào để chỉnh sửa.

### 4. Quản lý Dự án & Tự động hoá
- Tổ chức ghi chú theo cây **Dự án / Category**; hỗ trợ **kéo thả ghi chú vào thư mục dự án** để tự động gán `projectId` cho toàn bộ công việc liên quan và đồng bộ frontmatter.
- **Trang chủ (Dashboard)** tổng hợp ghi chú gần đây, thống kê công việc (Đang làm, Tồn đọng, Quá hạn, Hôm nay, 7 ngày tới) và **Đồ thị ghi chú (Graph View)** trực quan hoá các liên kết.

### 5. Tùy biến giao diện & An toàn dữ liệu
- **Đổi theme linh hoạt**: Hỗ trợ chế độ **Hệ thống / Sáng / Tối**, **6 màu chủ đạo**, và **3 phong cách Sidebar** (*Tối giản*, *Focus màu chủ đạo*, *Sidebar chủ đạo + kính mờ Blur*).
- Thu gọn thanh bên bằng nút trên topbar hoặc phím tắt `⌘\` (`Ctrl+\`), thu gọn từng nhóm mục riêng lẻ.
- Tự động lưu (autosave), phát hiện xung đột khi file thay đổi bên ngoài, **Khôi phục bản nháp (Recovery)** và **Sao lưu / Phục hồi (Backup)**.

---

## Phím tắt nhanh

| Phím tắt | Chức năng |
| --- | --- |
| `⌘K` / `Ctrl+K` | Mở tìm kiếm nhanh (hỗ trợ tiếng Việt không dấu) |
| `⌘\` / `Ctrl+\` | Ẩn / hiện thanh bên (Sidebar) |
| `/` | Mở menu chèn khối trong trình soạn thảo |
| `[[` | Liên kết nhanh đến một ghi chú khác |
| `Esc` | Đóng popup, modal hoặc hủy thao tác đang sửa |

---

## Cài đặt & Phát triển

### Yêu cầu môi trường
- **Node.js** `>= 20` và **pnpm**
- **Rust** toolchain (`rustup`, `cargo`) cho Tauri v2

### Chạy phát triển & Kiểm thử
```bash
# Cài đặt dependencies
pnpm install

# Chạy ứng dụng desktop ở chế độ phát triển
pnpm tauri dev

# Chạy toàn bộ unit & UI tests (Vitest)
pnpm test

# Kiểm tra TypeScript và build frontend
pnpm build

# Đóng gói bản cài đặt (.app / .dmg trên macOS)
pnpm tauri build
```

---

## Kiến trúc dự án

```text
NiNote/
├── src/                # Frontend React + TypeScript + TipTap / CodeMirror
│   ├── editor/         # Trình soạn thảo khối, Markdown round-trip & inline Database
│   ├── lib/            # IPC, store, props/frontmatter, theme, schedule, project auto-map
│   └── views/          # DocView, DbView, CalendarView, Dashboard, Tasks, Graph, Sidebar
├── src-tauri/          # Tauri v2 shell & command bindings
├── crates/ninote_core/ # Nhân Rust: quản lý file .md, SQLite index, FTS5, backup/recovery
└── public/             # Logo & tài nguyên tĩnh
```

---

## Ủng hộ phát triển NiNote

**NiNote** được xây dựng với mong muốn mang lại một công cụ ghi chú nhẹ, đẹp, riêng tư và hoàn toàn thuộc quyền sở hữu của người dùng.

Nếu NiNote giúp công việc hàng ngày của bạn gọn gàng và hiệu quả hơn, bạn có thể **mời mình một ly cà phê** qua mã QR bên dưới. Mọi sự ủng hộ đều là động lực trực tiếp giúp mình duy trì thời gian phát triển các tính năng mới, tối ưu hiệu năng và phát hành các bản cài đặt ổn định hơn cho macOS, Windows và Linux.

<p align="center">
  <img src="public/support-qr.jpg" alt="VietQR MB Bank ủng hộ phát triển NiNote" width="260" />
</p>

<p align="center">
  <em>Quét mã VietQR (MB Bank) để mời mình một ly cà phê ☕ — Cảm ơn bạn rất nhiều vì đã đồng hành cùng NiNote!</em>
</p>

---

## Giấy phép

Phát triển bởi tác giả **NiNote**. Mọi góp ý, báo lỗi hoặc đề xuất tính năng đều luôn được chào đón.
