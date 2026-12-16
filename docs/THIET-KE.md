# Lucky Draw: Phân tích và thiết kế

Bản phác thảo giao diện: [../design/mockup.html](../design/mockup.html) (mở bằng trình duyệt).

## Đã chốt cho bản đầu tiên

- Chỉ làm màn quay. Các màn quản trị để sau.
- Giải Nhì và Ba mỗi giải 1 chiếc AirPods.
- Không có check-in.
- Thứ tự quay: **Nhất → Nhì → Ba**.
- Dữ liệu nằm trong `public/data/*.json`, kết quả lưu ở localStorage (chưa cần IndexedDB, Angular Material).

Các phần dưới là thiết kế cho toàn bộ hệ thống, viết trước khi chốt các điểm trên. Cách chạy bản hiện tại: xem [README](../README.md).

## 1. Dữ liệu đã nhận

| Nguồn | Nội dung |
|---|---|
| Danh sách file checkin | 31 người, cùng trạng thái "Tham gia" và "Chưa check-in". Không có mã nhân viên, đơn vị. |
| Lucky Draw | Samsung Galaxy Z Fold 8 (Giải Nhất). Apple AirPods 5 (2 tai nghe) cho Giải Nhì và Ba. |

Số lượng mặc định đề xuất: Ba 1 AirPods, Nhì 1 AirPods, Nhất 1 Z Fold 8 (tổng 3 lượt quay). Sửa được trong phần Quà tặng.

## 2. Điểm cần chốt

| # | Câu hỏi | Mặc định nếu không có ý kiến |
|---|---|---|
| 1 | "2 tai nghe cho giải Nhì và Ba" là mỗi giải 1 chiếc hay mỗi giải 2 chiếc? | Mỗi giải 1 chiếc |
| 2 | Chỉ người đã check-in mới được quay? | Có tuỳ chọn, mặc định tắt (cả 31 người được quay) |
| 3 | Người được gọi tên nhưng vắng mặt thì sao? | Nút "Vắng mặt, quay lại": huỷ kết quả, ghi nhật ký, loại người đó khỏi các lượt sau |
| 4 | Thứ tự Ba, Nhì, Nhất có bắt buộc? | Khoá theo thứ tự, mở khoá được trong Cấu hình |

## 3. Quy tắc nghiệp vụ

**Đủ điều kiện quay** khi: đang bật tham gia, không bị đánh dấu vắng mặt, số lần trúng < giới hạn, và (nếu bật) đã check-in.

Hai cấu hình "số lần trúng tối đa" và "loại người đã trúng" chồng nhau, nên hiểu như sau:
- Bật loại người đã trúng: giới hạn là 1.
- Tắt: dùng giới hạn tối đa do người tổ chức nhập.

**Số quà còn lại** = số lượng quà − số kết quả còn hiệu lực. Không lưu thành một cột riêng, nên hoàn tác không thể làm lệch số.

**Hoàn tác** không xoá bản ghi mà chuyển sang `revoked` kèm thời gian và lý do.

**Chống trùng khi import:** trùng mã nhân viên là trùng chắc chắn. Không có mã thì so họ tên đã chuẩn hoá (Unicode, khoảng trắng, hoa thường) cùng đơn vị, hiện danh sách để người dùng chọn bỏ qua hay vẫn thêm (hai người có thể trùng tên thật).

**Không cho quay** khi: không có người đủ điều kiện, hạng giải hết quà, hoặc quà chưa có tên, hạng, số lượng hợp lệ.

## 4. Luồng quay

```
idle → (bấm quay) → chọn người + LƯU kết quả → spinning → revealed → (xác nhận) → idle
                                                              └→ vắng mặt → revoked → idle
```

1. `DrawEngine` chọn người bằng `crypto.getRandomValues` (rejection sampling, không lệch xác suất).
2. Kết quả được ghi xuống bộ nhớ **trước** khi chạy animation.
3. Vòng quay chỉ nhận chỉ số người trúng và tính góc dừng: `n vòng × 360° − (index + 0,5) × góc ô ± độ lệch trong ô`.

Nhờ vậy animation không quyết định kết quả, và tải lại trang giữa chừng không làm mất hay đổi người trúng. Nút quay bị khoá trong lúc đang quay.

## 5. Công nghệ

| Phần | Chọn | Lý do |
|---|---|---|
| Framework | Angular 20 (standalone, signals) | Đáp ứng "19+", chạy được với Node 20.19.1 trên máy này |
| UI | Angular Material (M3) + SCSS riêng | Đổi màu chủ đạo bằng CSS variables |
| Vòng quay | Canvas 2D + requestAnimationFrame | Mượt với hàng trăm ô, kiểm soát được góc dừng |
| Hiệu ứng | canvas-confetti | Nhẹ |
| Âm thanh | Web Audio API | Tiếng tích theo từng ô, không cần file âm thanh |
| Excel | SheetJS (bản phát hành từ trang chính thức, không dùng bản cũ trên npm) | Đọc .xlsx, .xls, .csv |
| Lưu trữ | **IndexedDB** (Dexie) thay cho LocalStorage | Ảnh quà và banner dễ vượt hạn mức khoảng 5 MB của LocalStorage |

Truy cập dữ liệu đi qua interface repository, sau này thay bằng REST API mà không sửa phần nghiệp vụ.

Danh sách checkin là file Word: import file chỉ nhận Excel/CSV, nên dùng "Dán nhanh" (copy cột Họ và Tên từ Word rồi dán).

## 6. Cấu trúc dự án

```
src/app/
  core/
    models/        participant, prize, draw-result, event-config, audit-entry
    repositories/  interface + bản cài đặt Dexie
    services/      audit-log, backup, sound, excel
  domain/          TypeScript thuần, có unit test
    draw/          draw-engine, eligibility, random
    prize/         tier, stock
    participant/   normalize, dedupe
  features/
    dashboard/  participants/  prizes/  history/  settings/
    stage/         màn hình quay: wheel, prize-card, winner-overlay, draw.store
  shared/          confirm-dialog, page-header, stat-card
  layout/          khung quản trị (sidebar)
```

## 7. Mô hình dữ liệu

```ts
Participant { id; code?; fullName; department?; active; checkedIn; absent }
Prize       { id; name; imageBlob?; description?; quantity; tier: 1 | 2 | 3 }
DrawResult  { id; tier; participantId; prizeId; drawnAt; delivered;
              status: 'valid' | 'revoked'; revokedReason?; snapshot }
EventConfig { name; logo?; banner?; primaryColor; maxWins; removeWinners;
              requireCheckIn; lockOrder; sound; effects; spinSeconds }
AuditEntry  { id; at; action; detail }
```

`snapshot` giữ tên người, đơn vị, tên quà tại lúc quay, để lịch sử không đổi khi sửa hoặc xoá dữ liệu gốc. "Trạng thái trúng thưởng" và "Đã trao" được tính từ `DrawResult`.

## 8. Thiết kế giao diện

- Nền tím đêm, vàng kim làm điểm nhấn, chữ trắng ngà. Font Be Vietnam Pro (đủ dấu tiếng Việt, nhúng kèm để chạy không cần mạng).
- Màn quay 16:9: trái là quà đang quay, giữa là vòng quay, phải là người đã trúng.
- Phím tắt: `Space` quay, `F` toàn màn hình, `M` tắt tiếng, `Esc` thoát.
- Ảnh quà có nền trắng nên đặt trong thẻ trắng.
- Trên khoảng 100 người, vòng quay ẩn chữ trên ô và hiện tên chạy ở kim chỉ.
- Tablet: hai cột bên xuống dưới vòng quay.

## 9. Lộ trình

1. Khung dự án, model, lưu trữ, draw engine và unit test.
2. **Màn hình quay** hoàn chỉnh (vòng quay, công bố, confetti, âm thanh) với dữ liệu mẫu.
3. Người tham gia và Quà tặng (CRUD, import, dán nhanh).
4. Lịch sử (xuất Excel, in, hoàn tác), Dashboard, Cấu hình.
5. Rà responsive, thử trên màn chiếu, sao lưu/khôi phục dữ liệu.

Phiên bản đầu chạy trên một máy, một cửa sổ. Điều khiển từ máy thứ hai cần backend, để giai đoạn sau.
