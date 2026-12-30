# Audit UI/UX theo kế hoạch nâng cấp (Phase 1)

Đối chiếu source với `DECKNOTE_UI_UX_UPGRADE_PLAN.md`. "Có" nghĩa là đã có code, không đồng nghĩa mọi tiêu chí chấp nhận đã được đo.

## Mục P0

| ID | Trạng thái | Ghi chú |
|---|---|---|
| NAV-01 cây thư mục | Có | Nay nhớ thư mục đã đóng theo từng sổ. Chưa lazy expand. |
| NAV-02 ghim, gần đây | Có | Gần đây không lặp lại mục đã ghim. |
| NAV-03 ẩn/đổi cỡ sidebar | Có | Kéo mép sidebar (240–420 px); thu gọn còn thanh icon. Độ rộng lưu theo máy, chưa theo từng sổ. |
| NAV-05 menu ngữ cảnh | Một phần | Cho ghi chú: mới, ghim, đổi tên, nhân bản, chuyển, chép liên kết, xoá. Thư mục vẫn dùng nút khi rê chuột. Chưa có Archive. |
| NAV-06 command palette | Có | ⌘K / ⌘P; gõ `>` để chỉ xem lệnh. Tìm theo tag và ưu tiên tiêu đề chưa kiểm tra. |
| NAV-08 breadcrumb | Có | Bấm thư mục để mở đúng chỗ trong sidebar. |
| ED-01, 02, 03, 04, 12 | Có | Block editor, menu `/`, phím tắt Markdown, bubble toolbar, autosave. |
| ED-11 mục lục | Có | Ẩn khi cửa sổ hẹp hơn 1100 px và ở chế độ Markdown nguồn (không có heading để đọc). |
| DATA-01 offline | Có | |
| DATA-02 nhập Markdown | Một phần | Chọn nhiều file `.md`, không ghi đè. Chưa có bước xem trước, chưa nhập cả thư mục hay ảnh đi kèm. |
| DATA-03 thùng rác, khôi phục | Một phần | Xoá chuyển vào `.ninote/trash`; hoàn tác ngay sau khi xoá tạo lại file (ID mới, mất ghim và liên kết task). Chưa có màn hình thùng rác. |
| SYS-01, 02, 03 | Có | Cài đặt, onboarding, trạng thái rỗng/lỗi. |
| SYS-04 bàn phím | Một phần | Nhãn phím theo hệ điều hành; chưa có remap. |

## Thiết kế

- Thanh icon (Trang chủ, Lịch, Đồ thị, Việc, Dự án, Bộ sưu tập, Sao lưu, Khôi phục, Đổi sổ, Cài đặt) tách khỏi cây thư viện.
- Nền sáng trung tính ấm; kiểu sidebar mặc định là "Tối giản"; thêm màu chủ đạo mòng két. Màu mặc định vẫn xanh dương cho khớp logo.

## Chưa làm

- Phase 2–3: tab tài liệu, kéo thả block, đính kèm file, template, lịch sử, database filter/sort nâng cao, Kanban, relation.
- Thanh công cụ soạn thảo vẫn luôn hiện (hai hàng ở bề rộng mặc định).
- Chưa benchmark hiệu năng, chưa kiểm tra tương phản WCAG, chưa thử trên Windows.
