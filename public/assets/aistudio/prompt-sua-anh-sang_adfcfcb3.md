# Prompt sửa lỗi lóa và màu sàn (view-house-3D)

Dán cho AI viết code. Chỉ sửa 3 mục dưới, không đổi phần khác.

## 1. Giảm lóa (`src/core/engine3d.ts`, chế độ ban ngày)
- `HemisphereLight`: cường độ 2.45 → 1.6, màu dưới `#eeebe5` → `#cfc6b8`.
- `toneMappingExposure` ban ngày: 1.08 → 1.0 (mọi chỗ đặt giá trị này).
- Sửa cả đoạn chụp ảnh thu nhỏ phong cách (cũng đang dùng 2.45 và 1.08) cho giống cảnh chính. Tốt nhất là gom các số này vào một hằng số dùng chung.
- Giữ nguyên ban đêm và Ảnh chân thực.
- Bỏ tiêu chí cũ "tường hiển thị 85–100% màu khai báo". Tiêu chí mới: dưới 0,5% điểm ảnh bị cháy trắng; nhìn rõ ranh giới giữa tường, tủ, mặt bếp và sàn trắng ở phong cách Scandinavian.
- Test trên máy có card đồ họa thật, vì bóng đổ từ mặt trời bị tắt khi chạy giả lập.

## 2. Sàn phòng lát gạch đang lấy nhầm màu
Phòng có `floor: "tile"` đang dùng `colors.tile` (màu gạch ốp nhấn), nên Địa Trung Hải ra sàn xanh coban, Indochine ra sàn xanh bạc hà.
- Sàn chính (bếp, khách, gara) dùng `colors.floor` và `materials.floor` của phong cách, kể cả `dat_nung`, `gach_bong`.
- Với phong cách sàn gỗ, phòng `tile` dùng gạch trung tính sáng pha theo `colors.floor`.
- `colors.tile` chỉ dùng cho tường ốp bếp và phòng tắm. Sàn WC dùng bản nhạt của màu này.

## 3. Ghế ăn chần nút
Scandinavian vẫn dùng ghế bọc chần nút kiểu cổ điển. Thay bằng ghế vỏ nhựa cong, chân gỗ thon, nhận màu nhấn của phong cách.

Gửi ảnh cùng một góc bếp và phòng khách của cả 11 phong cách, trước và sau khi sửa.
