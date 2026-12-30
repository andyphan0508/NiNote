# Chuẩn bị DeckLabs để kinh doanh ứng dụng (một người làm)

Tra cứu ngày 23/12/2026. Không phải tư vấn pháp lý. Nguồn trong nước phần lớn là trang tư vấn; kiểm tra lại với cơ quan đăng ký kinh doanh và cơ quan thuế.

## Chọn hình thức

| | A. Cá nhân, DeckLabs chỉ là thương hiệu | B. Hộ kinh doanh DeckLabs | C. Công ty TNHH một thành viên |
| --- | --- | --- | --- |
| Đăng ký | Không | UBND cấp xã | Đăng ký doanh nghiệp |
| Tài khoản Apple | Cá nhân, hiện tên thật | Vẫn là cá nhân, hiện tên thật | Tổ chức, hiện tên công ty |
| Sổ sách | Nhẹ nhất | Nhẹ | Kế toán, báo cáo định kỳ |
| Trách nhiệm | Toàn bộ tài sản cá nhân | Toàn bộ tài sản cá nhân | Trong phạm vi vốn góp |
| Khi nào hợp | Đang kiểm chứng nhu cầu | Đã bán đều | Cần tên công ty trên kho ứng dụng, hợp tác hoặc doanh thu lớn |

**Khuyến nghị:** bắt đầu bằng A. Chuyển sang B khi bán thường xuyên (hoặc ngay nếu cơ quan thuế yêu cầu). Chỉ lập công ty khi có lý do cụ thể ở cột C.

Apple [không cho hộ kinh doanh hay người làm một mình đăng ký dạng tổ chức](https://developer.apple.com/support/enrollment/) và không nhận tên thương mại thay tên pháp nhân. Chuyển từ tài khoản cá nhân sang tổ chức phải liên hệ Apple.

## Việc làm ngay (hình thức nào cũng cần)

- [ ] **Dùng một cách viết "DeckLabs"** cho tên miền, email, GitHub, mã ứng dụng.
- [ ] **Kiểm tra trùng tên:** tra cơ sở dữ liệu nhãn hiệu Việt Nam, USPTO, App Store, Google Play. Tìm trên web chưa thấy DeckLabs, nhưng chưa tra trực tiếp các cơ sở dữ liệu này.
- [ ] **Tên miền và email:** ví dụ `support@<tên miền>`. Polar yêu cầu email hỗ trợ đã xác minh.
- [ ] **Trang web:** giới thiệu sản phẩm, giá, chính sách quyền riêng tư, điều khoản, hoàn tiền, thông tin liên hệ.
- [ ] **Quyền sở hữu mã nguồn:** đọc hợp đồng lao động hiện tại (sở hữu trí tuệ, làm ngoài), dùng email cá nhân cho commit.
- [ ] **Tài khoản nhận tiền và mã số thuế cá nhân.** Nên dùng một tài khoản ngân hàng riêng cho DeckLabs để dễ đối chiếu.

## Nếu đăng ký hộ kinh doanh

- **Tên:** "Hộ kinh doanh" + tên riêng; được dùng F, J, Z, W, [phải phát âm được](https://xcyber.vn/dat-ten-ho-kinh-doanh/). Cơ quan cấp xã quyết định cuối cùng.
- **Hồ sơ:** [giấy đề nghị đăng ký](https://ltvlaw.com/tin-tuc/ho-so-dang-ky-ho-kinh-doanh) (Thông tư 68/2025/TT-BTC) và bản sao căn cước công dân.
- **Nơi nộp:** cơ quan đăng ký kinh doanh cấp xã, trực tiếp hoặc qua mạng.
- **Thời gian:** [3 ngày làm việc](https://sme.misa.vn/342881/huong-dan-dang-ky-ho-kinh-doanh-tu-a-z-cap-nhat-2026/). Lệ phí do tỉnh quy định, thường được ước khoảng 100.000–300.000 đồng.
- **Ngành nghề:** xuất bản phần mềm, lập trình máy tính. Mã ngành chính xác cần hỏi khi nộp.
- **Địa chỉ:** nếu ở chung cư, hỏi trước; căn hộ chung cư bị hạn chế dùng vào mục đích không phải để ở (chưa tra lại văn bản).
- Mỗi người chỉ được đăng ký một hộ kinh doanh trên cả nước.

## Bán qua web

Web là kênh bán chính cho bản desktop; kho ứng dụng là kênh phụ. Bán trên web thì tên DeckLabs đứng trên trang và thương hiệu do bạn quyết định, không phụ thuộc quy định tổ chức của Apple.

| Cách bán trên web | Người bán trên hoá đơn | Việc phải tự làm | Thông báo website |
| --- | --- | --- | --- |
| Nút mua dẫn sang Polar | Polar | Trang giới thiệu, hỗ trợ khách, kê khai thuế thu nhập | [Chưa rõ](selling-from-vietnam.md), cần hỏi |
| Thanh toán ngay trên trang (SePay) | Bạn | Thêm: cấp license key, hoàn tiền, máy chủ nhận đơn | Nhiều khả năng phải làm trước khi bán |

- **Một trang cho DeckLabs, mỗi app một trang con:** tên miền chung, chính sách chung, email hỗ trợ chung. Mỗi app một sản phẩm riêng trên Polar.
- **File cài đặt:** phát hành qua GitHub Releases hoặc lưu trữ riêng cho bản Pro đóng nguồn.
- **macOS tải từ web** vẫn phải ký và notarize bằng Developer ID (99 USD/năm). Tài khoản cá nhân thì chứng chỉ mang tên thật của bạn.
- **Windows** chưa ký sẽ bị SmartScreen cảnh báo; chi phí ký chưa khảo sát.
- **Android tải APK từ web** không phải dùng Play Billing. Google đang triển khai yêu cầu xác minh nhà phát triển cho cả app cài ngoài Play; phạm vi và thời điểm chưa tra.

## Nhãn hiệu

Đăng ký ở Cục Sở hữu trí tuệ, cá nhân đứng tên được. Phần mềm thường thuộc nhóm 9 (phần mềm tải về) và nhóm 42 (dịch vụ phần mềm).

- Ước tính cho một nhãn hiệu, hai nhóm: [khoảng 1,9 triệu đồng phí nhà nước](https://thuvienphapluat.vn/phap-luat-doanh-nghiep/bai-viet/le-phi-dang-ky-nhan-hieu-2026-la-bao-nhieu-20957.html), chưa gồm phí dịch vụ. Mức giảm 50% một số khoản được cho là hết sau ngày 31/12/2026.
- Thời gian thường 12–18 tháng; ngày nộp đơn là mốc ưu tiên.
- DeckLabs và tên từng ứng dụng (DeckNote) là các nhãn hiệu riêng. Nộp tên nào sắp bán trước.

## Kho ứng dụng và thanh toán

| Kênh | Cần gì | Công khai gì |
| --- | --- | --- |
| Apple Developer (cá nhân) | 99 USD/năm, tên pháp lý | Tên thật là tên người bán |
| Google Play (cá nhân) | 25 USD một lần, thử kín 12 người trong 14 ngày | [Tên thật, quốc gia, email; nếu thu tiền thì cả địa chỉ đầy đủ](https://support.google.com/googleplay/android-developer/answer/13628312). Tên nhà phát triển có thể là DeckLabs |
| Google Play (tổ chức) | D-U-N-S, website, điện thoại | Tên pháp nhân, địa chỉ, D-U-N-S, điện thoại |
| Polar | Xác minh danh tính, website, email hỗ trợ | Xem [thủ tục bán từ Việt Nam](selling-from-vietnam.md) |

DeckNote bản Android được dự định miễn phí, nên tài khoản cá nhân không phải công khai địa chỉ đầy đủ.

## Thứ tự và chi phí ước tính

1. Kiểm tra tên, mua tên miền, lập email (vài trăm nghìn đồng/năm).
2. Rà hợp đồng lao động.
3. Nộp đơn nhãn hiệu (khoảng 2 triệu đồng).
4. Apple Developer để ký bản macOS (99 USD/năm).
5. Trang web và Polar (không phí cố định).
6. Hộ kinh doanh khi bắt đầu bán đều (vài trăm nghìn đồng).
