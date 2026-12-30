# Bán DeckNote Pro qua Polar từ Việt Nam

Tra cứu ngày 23/12/2026. Đây không phải tư vấn pháp lý hay thuế. Phần lớn nguồn là báo và trang tư vấn; chưa đọc được văn bản gốc của Luật Thương mại điện tử và Nghị định 248/2026. Xác nhận lại với cơ quan thuế hoặc kế toán trước khi bán.

## Tóm tắt

| Việc | Có cần không | Độ chắc chắn |
| --- | --- | --- |
| Xác minh danh tính và tài khoản nhận tiền trên Polar | Cần | Theo tài liệu Polar |
| Tự kê khai doanh thu với thuế Việt Nam | Cần, Polar không khấu trừ thay | Trả lời của cơ quan thuế địa phương |
| Nộp thuế GTGT, TNCN | Chưa phải nộp nếu doanh thu cả năm không quá 1 tỷ đồng | Báo đưa tin về Nghị định 141/2026 |
| Thông báo website với cơ quan quản lý thương mại điện tử | **Chưa rõ** khi trang chỉ dẫn link sang Polar | Cần hỏi |
| Đăng ký hộ kinh doanh | **Nên làm** nếu bán thường xuyên | Các nguồn nói khác nhau |

## Thông báo với Bộ Công Thương

- Luật Thương mại điện tử 122/2025/QH15 và [Nghị định 248/2026](https://luatnguyen.vn/van-ban-moi/nghi-dinh-248-2026-nd-cp-2502.html) có hiệu lực từ 01/07/2026. Thủ tục cũ "thông báo website bán hàng" nay là **thông báo nền tảng kinh doanh trực tiếp có chức năng đặt hàng trực tuyến**.
- Website tự nhận đơn thì phải được xác nhận thông báo **trước khi vận hành**, kể cả chủ là cá nhân. Trang chỉ giới thiệu, không có nút đặt hàng, thì [không phải thông báo](https://mayytech.com/blog/thong-bao-website-voi-bo-cong-thuong-2026).
- **Điểm chưa rõ:** trang DeckNote có nút "Mua" dẫn sang trang thanh toán của Polar có bị coi là có chức năng đặt hàng không. Không nguồn nào trả lời.
- Nếu phải làm: nộp online (Cổng dịch vụ công quốc gia hoặc online.gov.vn, các nguồn nói khác nhau), tờ khai Mẫu số 01 Phụ lục II của Nghị định 248/2026, cần mã số thuế cá nhân. Một nguồn nói xác nhận trong 3 ngày làm việc, không mất lệ phí. Trang web phải hiện thông tin chủ sở hữu, giá, chính sách và cách khiếu nại.

## Thuế

- **GTGT:** phần mềm bán cho khách trong và ngoài nước [thuộc đối tượng không chịu thuế GTGT](https://baochinhphu.vn/thue-doi-voi-ca-nhan-co-doanh-thu-tu-san-pham-va-dich-vu-phan-mem-102261119164252804.htm) nếu đúng định nghĩa sản phẩm phần mềm. Nếu không đúng, 5% trên doanh thu.
- **TNCN:** ngưỡng là [1 tỷ đồng doanh thu/năm](https://luatvietnam.vn/tin-van-ban-moi/chinh-thuc-nang-nguong-doanh-thu-len-1-ty-dong-doi-voi-ho-kinh-doanh-tu-2026-186-108719-article.html). Từ trên 1 đến 3 tỷ: chọn 5% doanh thu hoặc 15% lợi nhuận.
- **Kê khai:** [trả lời ngày 21/11/2026 của Thuế cơ sở 4 Hưng Yên](https://baochinhphu.vn/thue-doi-voi-ca-nhan-co-doanh-thu-tu-san-pham-va-dich-vu-phan-mem-102261119164252804.htm) cho một người bán phần mềm qua Patreon và Polar: cá nhân tự kê khai, nộp thuế. Dưới ngưỡng vẫn phải thông báo doanh thu. Hạn và mẫu tờ khai chưa tra được.
- **Lưu chứng từ:** lịch sử giao dịch trên Polar (người mua, quốc gia) và sao kê tiền về ngân hàng Việt Nam.

Mốc 100 bản giá 29 USD là khoảng 75 triệu đồng (tỷ giá giả định 26.000), thấp xa ngưỡng 1 tỷ. Ngưỡng tính trên tổng doanh thu kinh doanh của bạn, không riêng DeckNote.

## Polar

- Việt Nam [nằm trong danh sách nhận tiền](https://polar.sh/docs/merchant-of-record/supported-countries), qua tài khoản Stripe Connect Express.
- Polar là bên bán đứng tên (merchant of record) và lo thuế bán hàng ở nước người mua. Thuế thu nhập tại Việt Nam vẫn là việc của bạn.
- Trước khi [được duyệt](https://polar.sh/docs/merchant-of-record/account-reviews): có sản phẩm, trang checkout, website truy cập được, mô tả sản phẩm, email hỗ trợ đã xác minh, xác minh danh tính, tài khoản nhận tiền. Không tự mua thử bằng thẻ thật.
- [Phí gói miễn phí](https://polar.sh/docs/merchant-of-record/fees): 5% + 0,50 USD mỗi giao dịch, thêm 1,5% với thẻ phát hành ngoài Mỹ, 15 USD mỗi khiếu nại thẻ. Bán 29 USD cho thẻ ngoài Mỹ còn khoảng 26,6 USD trước phí rút tiền.
- [Rút tiền](https://polar.sh/docs/features/finance/payouts): 0,25% + 0,25 USD mỗi lần, có thể thêm tối đa 1,25% phí chuyển xuyên biên giới và 2 USD nếu 30 ngày trước không rút. Tiền giao dịch mới bị giữ 7 ngày.

## Nếu dùng SePay

SePay **không phải** merchant of record: bạn là người bán trực tiếp, tiền vào thẳng tài khoản ngân hàng của bạn. [Cổng thanh toán](https://sepay.vn/cong-thanh-toan-truc-tuyen.html) nhận đơn và báo về máy chủ của bạn khi khách đã trả.

| | Polar | SePay |
| --- | --- | --- |
| Cá nhân dùng được | Có, sau khi xác minh danh tính | Chuyển khoản VietQR. Thẻ quốc tế và NAPAS [đòi giấy phép kinh doanh](https://sepay.vn/cong-thanh-toan-the-quoc-te.html) |
| Khách nước ngoài | Có | Thực tế là không, nếu chỉ có VietQR |
| Thuế ở nước người mua | Polar lo | Không lo |
| License key | Có sẵn | Tài liệu không nhắc tới: tự sinh key và gửi cho khách bằng máy chủ riêng (ví dụ Cloudflare Worker nhận IPN) |
| Hoàn tiền, khiếu nại | Qua Polar | Tự xử lý |
| Phí | 5% + 0,50 USD, thêm 1,5% thẻ ngoài Mỹ | [Gói miễn phí 50 giao dịch/tháng](https://sepay.vn/bang-gia.html); VietQR 200–500 đ/giao dịch (bảng giá lại ghi không thu phí theo giao dịch) |

**Thủ tục khác đi ở điểm nào:** khách đặt mua và quét QR ngay trên trang của bạn, nên trang đó nhiều khả năng là nền tảng có chức năng đặt hàng trực tuyến và phải thông báo trước khi bán. Đây là suy luận từ quy định ở trên. Thuế vẫn như cũ: tự kê khai, ngưỡng 1 tỷ tính trên tổng doanh thu từ mọi kênh. Trang của SePay không nói về thuế hay hoá đơn cho người mua.

**Khuyến nghị:** bắt đầu bằng Polar, vì khách mục tiêu là lập trình viên toàn cầu. Thêm SePay làm kênh VND cho khách Việt khi có người Việt hỏi mua mà không có thẻ quốc tế.

## Thứ tự làm

1. Tra mã số thuế cá nhân.
2. Gửi câu hỏi cho Sở Công Thương: "Trang giới thiệu phần mềm, nút mua dẫn sang Polar, có phải thông báo theo Nghị định 248/2026 không?"
3. Hỏi cơ quan thuế nơi cư trú: có cần đăng ký hộ kinh doanh, mẫu và hạn thông báo doanh thu.
4. Trong lúc chờ, trang giới thiệu chưa đặt nút mua (chỉ thu email đăng ký quan tâm).
5. Mở tài khoản Polar, hỏi Polar có cho nhận **đặt trước** sản phẩm chưa phát hành không (chưa kiểm tra; kế hoạch giai đoạn 1 phụ thuộc vào điều này).
6. Sau khi có câu trả lời, bật nút mua.

Trang thu email có lưu dữ liệu cá nhân, nên cần chính sách quyền riêng tư. Quy định bảo vệ dữ liệu cá nhân chưa được tra trong tài liệu này.
