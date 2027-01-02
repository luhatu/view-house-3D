# Prompt D: Sửa lộ trình tự động

**Cách dùng:** đưa cho AI đang làm việc trên repo `luhatu/view-house-3D`, đính kèm `nha-c16.json`, `nha.json` và phần dưới.

---

Sửa 3 điểm của lộ trình tự động. Đọc `src/core/routes.ts` (`findFrontDoorInfo`, `buildAutoTourRoute`, `buildExteriorSpiralPoints`, `compileRoutePlayback`) và phần phát lộ trình trong `src/core/engine3d.ts` trước khi sửa. Không đổi giao diện và tốc độ đi trong nhà.

## 1. Chọn đúng cửa chính
Lỗi hiện tại: với căn C-16, vách xếp D5 (giữa phòng khách và phòng ngủ) bị chọn làm cửa chính vì cách mép nhà 200 mm và rộng 2,7 m.
- Cửa chính chỉ chọn trong các cửa tầng trệt có **một bên là ngoài nhà** (bên đó không thuộc phòng nào).
- Ưu tiên cửa quay và cửa cuốn. Chỉ dùng cửa lùa, vách xếp khi không còn cửa nào khác.
- Nếu một cửa trong JSON có `main: true` thì dùng cửa đó. Giữ trường này khi lưu và xuất.

## 2. Giới hạn thời gian quay ngoài nhà (tốc độ 1×)
- Thời gian tính từ lúc bắt đầu đến khi bước qua cửa chính, đo bằng thời gian phát thật: nhà 3 tầng trở lên tối đa 60 giây, 2 tầng tối đa 40 giây, 1 tầng tối đa 20 giây.
- Đây là mức tối đa. Đang ngắn hơn thì giữ nguyên. Vượt thì tăng tốc đoạn bay ngoài, vẫn giảm tốc êm khi vào cửa.

## 3. Xem phòng nhỏ và WC
Thay chuỗi hiện tại (nhìn giữa, trái, phải, giữa) bằng một lượt:
1. Đi qua cửa vào trong một đoạn nông, đứng **lệch về bên phải cửa** khoảng 10–20 cm (trái phải tính theo hướng đi vào), mắt đã hướng sẵn về **góc trong bên trái**.
2. Lia liên tục, đều, một lần từ góc trái sang góc phải.
3. Lùi ra cửa rồi đi tiếp. Không dừng nhìn lại giữa phòng.
- Không đủ chỗ để lệch (vướng cánh cửa, khuôn cửa, đồ đạc) thì lệch ít hơn hoặc đứng giữa, không được xuyên vật.
- Kiểm tra bước làm mượt góc nhìn không làm cụt cung lia.

## Nghiệm thu
Chạy build, nạp từng file, bấm tự động chạy. Báo đạt / chưa đạt từng dòng:
1. C-16 vào nhà qua D1 (cửa vào phía sau), không bay qua tường.
2. Nhà phố vẫn vào qua cổng cuốn mặt tiền.
3. Ghi số giây đo được của phần ngoài nhà cho từng file: C-16 ≤ 20, nhà phố ≤ 60.
4. WC thấy góc trái ngay khi vào, lia sang phải một lần rồi ra.
5. Vẫn đi đủ các phòng và các tầng như trước, không xuyên tường, cửa, đồ.
Không ghi "đạt" cho mục chưa chạy thử.
