# Prompt viết lại app view-house-3D

Dán toàn bộ nội dung dưới đây cho AI viết code. Đính kèm `nha-pho-5x10-phuong-an-A.json` (dữ liệu mẫu để kiểm thử) và các ảnh bản vẽ.

---

Bạn viết lại app trong repo `luhatu/view-house-3D` (React, TypeScript, Vite, Three.js, chạy trên GitHub Pages, không có máy chủ). Giữ 7 phong cách và `public/styles.json`. Giao diện tiếng Việt, dùng được trên máy tính và điện thoại (rộng 390 px).

## Mục tiêu
Người dùng đưa vào bản vẽ hoặc JSON của một ngôi nhà nhiều tầng. App dựng nhà 3D khép kín, đủ nội thất theo phong cách. Người dùng đi trong nhà bằng phím mũi tên hoặc cho camera tự đi theo lộ trình vẽ tay, qua cả cầu thang.

## Cách làm việc
Làm lần lượt 6 giai đoạn. Xong mỗi giai đoạn thì dừng, gửi ảnh chụp và kết quả test, chờ tôi duyệt. Không báo "thành công" khi chưa kiểm tra. Dữ liệu thiếu hoặc mâu thuẫn thì hỏi, không tự đoán.

## Giai đoạn 1 – Định dạng dữ liệu `canho3d/2`
- Theo đúng cấu trúc file JSON mẫu: `levels[]` (elevation, floorHeight, ceil, walls, openings, rooms, items, columns, voids, roofs, extras), `stairs[]` (from, to, rise, width, path), `assumptions[]`, `conflicts[]`.
- Đơn vị mét; x từ trái sang phải; z từ phía sau (0) ra mặt tiền.
- Có schema kiểm tra, báo lỗi chỉ rõ trường nào. Vẫn đọc được mặt bằng cũ.

## Giai đoạn 2 – Hai cách nhập, chọn ở màn hình đầu
Cả hai đều ra cùng một JSON và đi qua cùng màn hình kiểm tra.

**Cách A – Từ JSON:** kéo thả hoặc dán JSON của cả nhà hay từng tầng.

**Cách B – Từ bản vẽ (ảnh/PDF):** thêm lần lượt từng tầng, tầng sau không ghi đè tầng trước. Bỏ bộ dò nét ảnh hiện tại (`floorplanTrace.ts`). Cho chọn:
- B1. AI tự đọc: người dùng nhập API key của riêng họ (lưu trong trình duyệt, không đưa vào mã nguồn). Gửi ảnh cùng schema, nhận JSON. Báo rõ có thể tốn phí và kết quả phải kiểm tra lại.
- B2. Không cần key: nút "Sao chép prompt đọc bản vẽ" để dùng ở AI bên ngoài rồi dán JSON về.
- B3. Tự tô: đặt ảnh làm nền, đặt tỷ lệ bằng 2 điểm, vẽ tường, cửa, cột, phòng, thang.

Mỗi tầng nhập thêm: chiều cao tầng, chiều cao trần.

**Màn hình kiểm tra:** mặt bằng 2D đè lên ảnh gốc, sửa được bằng kéo thả, bóng mờ tầng dưới để căn. Liệt kê lỗi, bấm thì nhảy đến chỗ lỗi:
- tổng kích thước thành phần khác phủ bì;
- cột, giếng trời, ô thang lệch giữa các tầng;
- bậc thang cao hơn 0,19 m;
- phòng không có lối vào; cửa không nằm trên tường; đồ chắn cửa.
Người dùng xác nhận xong mới dựng 3D, và xuất được JSON.

## Giai đoạn 3 – Vỏ nhà hoàn chỉnh
- Cột liền từ nền tới mái, không đứt ở sàn.
- Sàn phủ kín, chỉ khoét ô thang và giếng trời; mép khoét có lan can.
- Trần chỉ ở nơi có sàn hoặc mái phía trên; sân thượng và giếng trời hở.
- Đủ cửa có khung và cánh: cửa đi, cửa lùa, kính xếp, cửa cuốn, cửa sổ. Cửa tự mở khi tới gần.
- Mái bê tông, mái lam, tường chắn mái, ban công, mặt tiền, mặt đất quanh nhà.
- Đọc `extras`: ô tô, giàn phơi, ghế.
- Test: không có khe giữa tường, sàn, trần; mọi phòng đi tới được từ cổng.

## Giai đoạn 4 – Cầu thang
Lỗi ở bản cũ: đi lên từ trệt nhảy thẳng tầng 3; từ lầu 1 không đi xuống được. Không giữ cách xét thang cũ.
- Dựng bậc theo `stairs[].path`, có chiếu nghỉ, bậc chéo, tay vịn.
- Số bậc tính từ `rise`, mỗi bậc 0,16–0,19 m.
- Chỉ vào thang ở hai đầu; độ cao đổi dần theo quãng đường trên `path`; chỉ đổi tầng khi tới đầu bên kia.
- Test: trệt → lầu 1 → tum → lầu 1 → trệt, độ cao mắt không nhảy quá 0,25 m mỗi bước.

## Giai đoạn 5 – Di chuyển và lộ trình
- Đi tay: giữ mũi tên lên/xuống để đi, trái/phải để xoay, WASD đi ngang; điện thoại có nút giữ. Kéo để nhìn quanh.
- "Vẽ lộ trình": mặt bằng nhìn từ trên, vẽ bằng tay hoặc chạm từng điểm. Chạm vào thang thì chuyển sang tầng kia để vẽ tiếp.
- Đoạn xuyên tường hoặc đồ đạc được tô đỏ, app tìm đường vòng (A*, lưới 0,1 m).
- Phát, Tạm dừng, Đi lại, tốc độ 0,5×/1×/2×, thanh tiến độ. Mắt cao 1,55 m, rẽ mượt, ngước nhẹ khi lên thang. Đang phát vẫn xoay nhìn được.
- Lưu, đặt tên, xóa lộ trình; xuất và nhập cùng JSON.

## Giai đoạn 6 – Giao diện
- Bỏ "Góc đẹp". Thanh chính: Dự án · Đi bộ · Lộ trình · Toàn cảnh · Sửa. "Ảnh chân thực" vào menu phụ.
- Bảng phong cách đóng khi đang đi.
- Chọn phòng thì camera đứng ở cửa nhìn vào, không dí sát tường.
- Model 3D nhận màu và chất liệu của phong cách (không còn sofa da đen trong Japandi).

## Phụ lục – Prompt đọc một bản vẽ (dùng cho B1, B2)
Đọc ảnh mặt bằng đính kèm, trả về DUY NHẤT một JSON cho tầng này theo cấu trúc một phần tử `levels[]` của schema `canho3d/2` (xem file mẫu), kèm `stairs` bắt đầu từ tầng này, `assumptions` và `conflicts`. Lấy kích thước từ số ghi trên bản vẽ, không đo theo pixel. Cộng kiểm tra các chuỗi kích thước và ghi mọi chỗ lệch vào `conflicts`. Không bịa phần không nhìn thấy.
