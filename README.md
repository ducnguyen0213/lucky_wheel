# Lucky Draw

Màn hình quay thưởng cho sự kiện (Angular 20).

## Chạy

```bash
npm install
npm start        # mở http://localhost:4200
npm test         # unit test (cần Chrome, hoặc đặt CHROME_BIN trỏ tới Edge)
npm run build    # bản phát hành ở dist/lucky-wheel/browser, cần phục vụ qua web server
```

Phím tắt: `Space` quay, `F` toàn màn hình, `M` bật/tắt âm thanh.

## Sửa dữ liệu

Sửa xong thì tải lại trang.

- Người tham gia: `public/data/participants.json`. Mỗi người có `id` riêng và `name`; thêm `"active": false` để tạm loại. Có thể thêm, sửa, xoá người ngay ở màn `/config`.
- Quà: `public/data/prizes.json` (`tier` 1 = Nhất, 2 = Nhì, 3 = Ba). Ảnh đặt trong `public/prizes/`; `cutout` (tuỳ chọn) là ảnh nền trong suốt cho màn tổng kết.

Đã bắt đầu quay thì không đổi `id` của người cũ: kết quả đã lưu nhận diện người trúng theo `id`.

## Cách hoạt động

- Thứ tự quay mặc định: Giải Ba → Giải Nhì → Giải Nhất; đổi được ở màn `/config`.
- Giải Nhất xét theo thứ tự danh sách; Giải Nhì quay ngẫu nhiên trong danh sách của giải (để trống thì quay cả danh sách, trừ người ở Giải Nhất và hai người 50/50 của Giải Ba); Giải Ba chia 50/50 cho hai người được xét trước.
- Khách mời (`GUEST_NAMES` trong `src/app/domain/draw.ts`) không trúng Giải Nhì và Giải Ba; những người trong `SECOND_EXCLUDED_NAMES` không trúng Giải Nhì.
- Những người trong `WHEEL_ONLY_NAMES` chỉ hiển thị trên vòng quay, không trúng giải nào.
- Người trúng được chọn bằng `crypto.getRandomValues` và lưu trước khi vòng quay chạy.
- "Vắng mặt, quay lại": không trừ quà, người đó không được quay tiếp.
- Kết quả lưu trong trình duyệt (localStorage), nên tổng duyệt và quay thật trên cùng trình duyệt sẽ dùng chung kết quả.
  Trước giờ sự kiện hãy bấm **Quay lại từ đầu**.

Màu và hình trang trí lấy từ banner sự kiện: logo và dải thành phố ở `public/theme/`, bảng màu ở đầu `src/styles.scss`.

Xác nhận giải cuối cùng xong, màn **Tổng kết giải thưởng** tự hiện. Mở lại bằng nút "Xem tổng kết".
