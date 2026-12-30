# Định hướng sản phẩm, kinh doanh và UI/UX cho DeckNote

## DeckNote là gì?

**DeckNote là sổ ghi chú local-first cho lập trình viên.** Ghi chú là file Markdown trong thư mục của bạn; viết, tìm, lưu, sao lưu và khôi phục đều chạy khi offline, không cần tài khoản.

Khách hàng là lập trình viên. Mô hình: miễn phí và Pro trả một lần, lõi mở, Pro đóng. Nguồn lực: một người làm ngoài giờ, khoảng 10 giờ/tuần. Nhu cầu, giá và điểm khác biệt là giả thuyết, cần kiểm chứng với người dùng thật.

## Định vị

**"Ghi chú nằm cạnh code của bạn, trên máy của bạn."** Ghi chú bug/task → DeckNote chỉ ra file liên quan → đưa ngữ cảnh cho coding agent.

- Không đua với Obsidian về plugin, không đua với Notion về database.
- Lịch, Dự án, Bộ sưu tập, Đồ thị: giữ nguyên, nằm trong nhóm "Tổ chức", ngừng thêm tính năng.
- Tìm tiếng Việt không dấu là điểm cộng cho cộng đồng Việt, nhóm dùng thử đầu tiên. Thị trường trả tiền là toàn cầu, nên giao diện và README mặc định tiếng Anh theo ngôn ngữ máy.

## Miễn phí và Pro

| Miễn phí (mở, AGPL-3.0) | Pro (đóng, mua một lần) |
| --- | --- |
| Toàn bộ ghi chú, tìm kiếm, sao lưu, xuất | **MCP server**: Claude Code/Codex đọc và ghi ghi chú |
| Gắn 1 thư mục code, gợi ý file theo từ khoá | Nhiều repo (FE + BE tách riêng) |
| AI cục bộ như hiện có | Xếp hạng file theo lịch sử git, ký hiệu (hàm/class) |
| Mọi thứ đã có trong v0.1a | Ghi chú gắn với branch/commit |

Nguyên tắc: không khoá dữ liệu, không lấy lại tính năng đã phát hành miễn phí.

- **Giá giả định:** 29 USD, kèm cập nhật 12 tháng, bản đã mua dùng mãi. Đặt trước 19 USD.
- **Thanh toán:** Polar (làm merchant of record, lo thuế, Việt Nam nằm trong danh sách nhận tiền, có license key). Không dùng Lemon Squeezy vì đã ngừng nhận đăng ký mới. Mã QR ủng hộ giữ nguyên.
- **Kích hoạt:** kiểm tra key online một lần, lưu cục bộ, sau đó chạy offline. Không cần máy chủ riêng.
- **Giấy phép:** AGPL-3.0 cho lõi, yêu cầu CLA với người đóng góp để bạn giữ quyền phát hành bản thương mại. Nên nhờ người am hiểu pháp lý xem lại trước khi bán.

## Lộ trình và cửa kiểm chứng

| Giai đoạn | Việc | Điều kiện đi tiếp |
| --- | --- | --- |
| **0. Phát hành được** (tuần 1–4) | Hoàn tất và commit 0.2; thêm LICENSE; README tiếng Anh; ngôn ngữ theo máy; ký + notarize macOS (Apple Developer 99 USD/năm); ra v0.2 | Cài được mà không cần `xattr`; test xanh |
| **1. Ra mắt** (tháng 2–3) | Trang giới thiệu có nút đặt trước; video 60 giây về luồng ghi chú → file → agent; đăng Show HN, r/rust, r/ClaudeAI, nhóm dev Việt; phỏng vấn 10 dev | **≥ 20 đơn đặt trước, hoặc ≥ 500 lượt tải và ≥ 10 người phản hồi dùng hằng tuần** |
| **2. Pro** (tháng 4–5) | MCP server, nhiều repo, kích hoạt license | Người đặt trước dùng được |
| **3. Lớn dần** (tháng 6–12) | Làm theo phản hồi; mỗi tháng một bản phát hành và một bài viết | Mốc 12 tháng: 100 bản (khoảng 2.600 USD sau phí Polar, xem [thủ tục bán từ Việt Nam](selling-from-vietnam.md)) |

Nếu không đạt cửa ở giai đoạn 1: không xây Pro, phỏng vấn lại rồi đổi điểm khác biệt.

**Con số thực tế:** 100 bản ở tỷ lệ chuyển đổi 2–3% cần khoảng 3.000–5.000 người dùng. Đây là thu nhập phụ trong năm đầu, chưa đủ sống. Giá, tỷ lệ và mốc đều là giả định cần đo. DeckNote không có telemetry, nên đo bằng lượt tải GitHub, đơn đặt trước và phỏng vấn.

**Chưa làm:** đồng bộ đám mây, gói doanh nghiệp. Android để sau Pro desktop (xem mục [Định hướng Android](#định-hướng-android)). Người cần đa thiết bị dùng git hoặc thư mục đồng bộ sẵn có.

**Rủi ro:** các app lớn và chính coding agent có thể làm tính năng tương tự; Windows chưa ký mã sẽ bị SmartScreen cảnh báo (chưa khảo sát chi phí).

## Định hướng Android

### Vai trò

Bản Android là **sổ bỏ túi đi kèm desktop**: ghi nhanh một ý tưởng hay bug, đọc và tìm lại ghi chú. Gắn thư mục code, gợi ý file và MCP chỉ có trên desktop, vì điện thoại không chứa repo.

### Ràng buộc đã biết

| Ràng buộc | Hệ quả |
| --- | --- |
| Plugin dialog của Tauri [không chọn được thư mục trên Android](https://v2.tauri.app/plugin/dialog/), file được trả về dạng content URI. | Luồng "Mở thư mục có sẵn" không dùng được. Lõi Rust đọc ghi bằng đường dẫn thật, nên sổ ghi chú đầu tiên nằm trong bộ nhớ riêng của app. |
| Công cụ đồng bộ bên ngoài không ghi được vào bộ nhớ riêng đó. | Không thể trông vào Syncthing hay Drive. App phải tự nhập/xuất hoặc đồng bộ. |
| Giao diện hiện thiết kế cho cửa sổ desktop, có sidebar, kéo thả và phím tắt. | Cần bố cục một cột, thanh công cụ soạn thảo đặt trên bàn phím, vùng chạm tối thiểu 48 dp, nút Back đúng hành vi. |
| Tài khoản Play cá nhân mới phải [thử kín với 12 người trong 14 ngày liên tục](https://support.google.com/googleplay/android-developer/answer/14151465); phí đăng ký [25 USD một lần](https://support.google.com/googleplay/android-developer/answer/6112435). | Tuyển người thử trước khi muốn phát hành. |
| Mở khoá tính năng trong app trên Play [thuộc diện dùng Play Billing](https://support.google.com/googleplay/android-developer/answer/10281818) và app không được dẫn sang cách trả khác, trừ chương trình theo khu vực. | Bản Android đầu tiên **miễn phí hoàn toàn**: không bán Pro, không nhận license key, không có link mua hay mã QR ủng hộ. |

### Các bước

| Bước | Việc | Điều kiện đi tiếp |
| --- | --- | --- |
| **A0. Thử kỹ thuật** | `pnpm tauri android init`, build APK, chạy lõi Rust + SQLite, gõ tiếng Việt trong trình soạn thảo trên máy thật. | Tạo, sửa, tìm, mở lại được; bộ gõ tiếng Việt không mất chữ. |
| **A1. Ghi và đọc** | Bố cục điện thoại, ghi nhanh, nhận chia sẻ từ app khác, tìm kiếm, nhập/xuất bản sao lưu bằng tay. Phát APK qua GitHub cho người thử. | ≥ 10 người dùng hằng tuần trong 4 tuần. |
| **A2. Đồng bộ** | Đồng bộ qua repo git riêng của người dùng, làm trong app. Ghi chú sửa hai nơi giữ cả hai bản, như cơ chế xung đột hiện có. | Diễn tập sửa hai nơi, đổi tên, xoá, mất mạng giữa chừng mà không mất dữ liệu. |
| **A3. Lên Google Play** | Thử kín 12 người, khai báo dữ liệu, chính sách riêng tư, rồi phát hành. | Được duyệt production. |

**Khi nào bắt đầu:** A0 có thể thử sớm vì rẻ. A1 trở đi chỉ làm khi desktop qua cửa kiểm chứng giai đoạn 1 và người dùng thật hỏi bản điện thoại. Thời gian của A1–A3 ước tính sau khi có kết quả A0.

**Giữ sẵn từ bây giờ:** mã ứng dụng là `app.decknote.notes` (trên Play không đổi được sau khi phát hành); đường dẫn trong ghi chú luôn là tương đối; tính năng mới không giả định có chuột hay phím tắt.

## Nghiên cứu tham chiếu

| Tham chiếu | Áp dụng vào DeckNote |
| --- | --- |
| Ink & Switch đặt quyền kiểm soát, tốc độ, offline và khả năng lưu giữ lâu dài vào trung tâm của local-first. | Dùng khả năng mở ghi chú từ ổ đĩa và diễn tập chuyển máy làm tiêu chí phát hành. Nghiên cứu đồng bộ khi đã hiểu nhu cầu đa thiết bị. [Local-first software](https://www.inkandswitch.com/essay/local-first/) |
| Obsidian lưu ghi chú Markdown dưới dạng tệp trong thư mục vault. | Tiếp tục dùng thư mục thật, đường dẫn tương đối cho ảnh, và cho thấy vị trí lưu ngay trong ứng dụng. [How Obsidian stores data](https://obsidian.md/help/data-storage) |
| Bear có luồng Mở nhanh và hỗ trợ định dạng Markdown qua cả thao tác trực quan lẫn gõ cú pháp. | Cho phép mở ghi chú bằng bàn phím mà vẫn giữ ngữ cảnh đang viết, với hai chế độ soạn thảo được đặt tên rõ ràng. [Tìm kiếm trong Bear](https://bear.app/faq/how-to-search-notes-in-bear/) · [Markdown trong Bear](https://bear.app/faq/how-to-use-markdown-in-bear/) |
| Joplin mô tả ghi chú khả dụng offline và có luồng nhập/xuất theo mục đích. | Dùng nhãn theo nhu cầu, chẳng hạn **Mở thư mục ghi chú**, **Sao lưu workspace**, **Xuất Markdown và ảnh**. Ghi rõ từng thao tác mang theo dữ liệu nào. [Joplin](https://joplinapp.org/help/) · [Nhập và xuất](https://joplinapp.org/help/apps/import_export/) |

## Thiết kế trải nghiệm desktop

### Mở lần đầu và quay lại

- Màn hình đầu chỉ cần hai lựa chọn. **Tạo sổ ghi chú** hiển thị thư mục đích có thể đổi, rồi đưa vào ghi chú trống và đặt con trỏ vào tiêu đề. **Mở thư mục có sẵn** mở workspace cũ hoặc cho xem trước số file Markdown và vị trí dữ liệu DeckNote sẽ tạo trước khi xác nhận.
- Workspace đã dùng sẽ mở lại ghi chú gần nhất nếu còn. Nếu file đã di chuyển hoặc bị xóa, hiển thị danh sách **Gần đây** cùng nút tạo mới. Nếu cả thư mục không còn ở vị trí cũ, cho người dùng chọn lại vị trí.
- Dùng **Ghi chú** nhất quán trong VI thay cho việc trộn Note, Trang và Ghi chú. Dùng **Sao lưu** và **Khôi phục bản nháp** cho hai thao tác khác nhau.

### Bố cục ưu tiên vùng viết

```text
┌──────────────────────┬──────────────────────────────────────────────────┐
│ Sổ ghi chú        ▾  │ Dự án / Ghi chú cuộc họp     Đã lưu trên máy  ⋯  │
│ ＋ Ghi chú mới       │                                                  │
│ Tìm ghi chú…     ⌘K  │       Ghi chú cuộc họp                            │
│                      │                                                  │
│ Ghim                 │       Nội dung ghi chú                            │
│ Gần đây              │                                                  │
│ Thư mục          ▾   │                                                  │
│   Dự án              │                                                  │
│   Học tập            │                                                  │
│ Tổ chức          ▸   │                                                  │
│                      │                                                  │
│ Cài đặt              │                                                  │
└──────────────────────┴──────────────────────────────────────────────────┘
```

- **Thanh bên.** Khoảng 240 px ở desktop, thu gọn được. Ghi chú mới là nút chính. Dự án, Việc cần làm, Lịch, Bộ sưu tập và Đồ thị nằm trong nhóm **Tổ chức**. Lỗi lưu hoặc bản nháp cần xử lý vẫn có đường dẫn trực tiếp từ thông báo.
- **Trình soạn thảo.** Cột chữ khoảng 65–75 ký tự, căn giữa theo vùng khả dụng. Thanh định dạng xuất hiện khi chọn văn bản và có lối mở bằng bàn phím. Thuộc tính và liên kết ngược mở theo nhu cầu. Chuyển giữa **Soạn thảo** và **Markdown** từ menu ghi chú. Khi cú pháp không tương thích với trình soạn thảo khối, cho biết vì sao đang mở bằng Markdown.
- **Mở nhanh.** `Cmd/Ctrl+K` mở hộp tìm trên ghi chú hiện tại. Khi chưa gõ, hiển thị ghi chú gần đây. Khi có từ khóa, ưu tiên tên ghi chú, hiển thị đường dẫn khi trùng tên và tô sáng đoạn khớp trong nội dung. Phím mũi tên chọn, Enter mở, Escape đóng và trả focus. Kết quả công việc cần mở đúng công việc.
- **Lưu và xung đột.** Dùng nhãn nhẹ cho **Đang lưu…** và **Đã lưu trên máy**. Khi lỗi, hiển thị ngay lựa chọn **Thử lưu lại** và cho thấy bản nháp còn ở đâu. Khi file thay đổi từ bên ngoài, cho xem hai phiên bản và lưu bản đang viết thành tệp mới trước khi chọn ghi đè.
- **Giao diện.** Chọn một mặc định sáng và tối cùng cấu trúc. Dùng màu nhấn cho hành động chính, trạng thái chọn và focus. Tận dụng Inter hiện có, dự kiến cỡ 14 px cho điều hướng, 16–17 px với dòng cao 1,6 cho nội dung. Kiểm tra dấu tiếng Việt, tương phản chữ thường 4,5:1, thứ tự Tab, focus nhìn thấy và thao tác không cần chuột. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

### Quyền kiểm soát dữ liệu cần hiện ra ở đâu?

Trong trình soạn thảo, menu ghi chú có **Mở vị trí tệp**. Trong **Cài đặt → Dữ liệu**, hiển thị đường dẫn workspace, lần sao lưu thành công gần nhất và đích lưu. **Xuất Markdown và ảnh** phục vụ đọc ở công cụ khác. **Sao lưu workspace** phục vụ khôi phục DeckNote, có dữ liệu nghiệp vụ trong SQLite. Cần diễn tập khôi phục vào thư mục mới, có ghi chú, ảnh, liên kết, việc, dự án và bộ sưu tập. Nêu rõ phạm vi đối với bản nháp và cài đặt ứng dụng, vì bản sao lưu hiện dùng bộ duyệt bỏ qua mục ẩn và sao chép SQLite riêng.

## Tiêu chí kiểm thử cho mốc 0.2

1. **Bảo toàn dữ liệu.** Lập workspace mẫu có ghi chú tiếng Việt, ảnh, đường dẫn trùng tên, thuộc tính và dữ liệu SQLite. Diễn tập mất mạng, lỗi ghi, xung đột, sao lưu rồi mở lại tại thư mục mới. Ghi rõ trạng thái đạt và lỗi còn lại theo từng hệ điều hành phát hành.
2. **Prototype lần đầu và editor.** Dùng một mẫu sáng, một mẫu tối và trạng thái sidebar thu gọn. Thử hoàn thành một ghi chú trống, mở lại thư mục có sẵn và quay về ghi chú đang viết.
3. **Prototype Mở nhanh.** Tận dụng FTS hiện có. Thiết kế trạng thái ban đầu, đang tìm, trùng tên, rỗng và lỗi. Thử tìm tiếng Việt có dấu, không dấu và cụm từ chỉ xuất hiện trong nội dung.
4. **Dùng thử có quan sát.** Mời 5 lập trình viên. Giao việc tạo ghi chú, tìm lại ghi chú trong workspace ẩn danh và chỉ ra nơi lưu. Thêm bài khôi phục trên dữ liệu mẫu để đánh giá nhãn và hướng dẫn.

Các mốc đo dưới đây là mục tiêu đề xuất. Đo trên máy và hệ điều hành được ghi trong kết quả.

| Chỉ số | Mục tiêu thử ban đầu |
| --- | --- |
| Tạo ghi chú đầu tiên khi mở app lần đầu | Ít nhất 4/5 người hoàn thành trong 60 giây, không cần trợ giúp. |
| Mở đúng ghi chú bằng từ khóa không dấu | Ít nhất 4/5 người hoàn thành trong 15 giây, gồm trường hợp ghi chú cùng tên. |
| Phản hồi của Mở nhanh | p95 ≤ 200 ms từ lần gõ cuối đến lúc thấy kết quả, trên workspace đã lập chỉ mục với 5.000 ghi chú giả lập. Đo UI đầu cuối và dùng [benchmark Rust sẵn có](../crates/ninote_core/tests/perf.rs) để đối chiếu thời gian truy vấn. |
| Dữ liệu qua bài thử chuẩn | Mọi ghi chú đã báo lưu còn nguyên sau khi mở lại. Bản sao lưu khôi phục đủ dữ liệu đúng theo phạm vi đã công bố. |

