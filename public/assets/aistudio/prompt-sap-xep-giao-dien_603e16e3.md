# Yêu cầu: sắp xếp lại giao diện view-house-3D

Chỉ tổ chức lại UX/UI. Giữ nguyên mọi tính năng, schema `canho3d/2`, styles.json và dữ liệu người dùng đã lưu.

## 1. Thanh trên cùng
- Trái: tên dự án (dài thì cắt ngắn bằng "…"). Giữa: 5 bước "Dự án · Xem · Phong cách · Sửa · Xuất", không đánh số, bấm bước nào cũng được. Phải: Hoàn tác, "Lưu vào Thư viện", nút bánh răng.
- Bước đang chọn phải được tô đậm, kể cả khi đang sửa mặt bằng hoặc vẽ lộ trình.
- "Lưu vào Thư viện" luôn hiện (khác với Xuất JSON; vẫn giữ tự lưu cục bộ hiện có). Báo "Đã lưu vào Thư viện" sau khi lưu.
- Hoàn tác chỉ hiện khi đang sửa và có thao tác để hoàn tác.
- Trên điện thoại, các nút bên phải thu thành biểu tượng.

## 2. Một bảng duy nhất bên phải, nội dung đổi theo bước
- Dự án: danh sách dự án đã lưu trong Thư viện (mở, đổi tên, xóa), dự án mẫu, Nạp bản vẽ, Nạp JSON, Tạo bản trống.
- Xem: Lưu ý của bản vẽ, vẽ và phát lộ trình.
- Phong cách: danh sách 1 cột với ảnh xem trước lớn (giữ cách xếp hiện tại, mọi phong cách đều có ảnh), tinh chỉnh màu đặt ngay dưới phong cách đang chọn, nạp/đọc lại/khôi phục thư viện phong cách.
- Sửa: gộp "Bố trí đồ", đặt/xoay/xóa đồ và "Sửa mặt bằng" thành 3 mục trong cùng bảng. Có nút "Xong, về 3D" luôn hiện ở đầu bảng.
- Xuất: ảnh chụp, JSON dự án, file phong cách.
- Bánh răng: chất lượng đồ họa, ẩn/hiện phím di chuyển.

## 3. Đóng/mở bảng phải
- Nút mũi tên ở mép bảng. Khi đóng, khung 3D giãn hết chiều rộng (nhớ resize renderer và camera).
- Bấm một bước ở thanh trên thì bảng tự mở lại. Nhớ trạng thái đóng/mở cho lần sau.

## 4. Bố trí trên khung 3D
- **Góc trên trái: giữ nguyên cách xếp hiện tại** trong `Viewport3D.tsx`, không chuyển thành hàng ngang:
  - Cột dọc gọn gồm `Toàn cảnh` và các tầng lấy từ `levels[]`. Chữ nhỏ, rộng vừa đủ nội dung. Đây là nơi duy nhất có nút Toàn cảnh.
  - Khi đang xem Toàn cảnh hoặc xem từng tầng từ ngoài (chế độ orbit), giữ cột thứ hai bên cạnh với đủ 4 góc nhìn: `Góc chéo`, `Từ trên`, `Mặt trước`, `Mặt bên`. Không được bỏ.
- **Góc trên phải:** chuyển chế độ `Đi bộ | Lộ trình`, cạnh đó là 3 biểu tượng bấm một chạm: Ngày/Đêm, Chụp ảnh (khi đi bộ), Cửa. Vẫn hiện khi bảng phải đóng; khi bảng mở thì lùi sang trái, không bị che. Không thêm nút Toàn cảnh hay "Cả nhà" ở đây.
- **Góc dưới trái: bản đồ nhỏ** của tầng hiện tại, đủ lớn để bấm chọn điểm:
  - Máy tính: giữ kích thước hiện tại (tối đa 224×280 px). Điện thoại: tăng nhẹ từ 112×140 lên khoảng 140×175 px.
  - Luôn hiện, không có nút ẩn/hiện, thu gọn hay phóng to.
  - Giữ đúng tỉ lệ, không xoay: cùng hướng với bản vẽ 2D.
  - Bấm vào một điểm thì di chuyển tới đó. Nếu trúng tường hoặc đồ đạc, chuyển tới điểm đi được gần nhất. Không chuyển tới khoảng trống không có sàn.
  - Có chấm vị trí và mũi tên hướng nhìn. Bấm, kéo trên bản đồ không làm xoay camera 3D.
- **Góc dưới phải:** phím di chuyển.
- "Sửa mặt bằng" chuyển vào bước Sửa. Các điều khiển phát lộ trình và thông báo hiện có giữ nguyên. Không nút nào che nhau.
- Không xóa tính năng nào khi sắp xếp lại.

## 5. Luồng
- Chọn hoặc nạp dự án xong: tự chuyển sang bước Xem ở chế độ 3D, kể cả khi trước đó đang ở màn sửa hoặc lộ trình.
- Chỉ hiện bản vẽ 2D khi người dùng chọn sửa mặt bằng.

## 6. Điện thoại (rộng 390 px)
- 5 bước (không số) thành thanh dưới đáy, chữ không tràn hay xuống dòng. Bảng thành tấm trượt cao tối đa 50% màn hình, kéo xuống để đóng.
- Cột tầng (và cột góc nhìn) ở góc trên trái, nút chuyển chế độ và 3 biểu tượng ở góc trên phải (xếp thành hai hàng nếu thiếu chỗ), không chồng nhau. Tên tầng ghi theo `levels[]`, không viết tắt. Nút cảm ứng cao tối thiểu 40 px.
- Bản đồ nhỏ và phím di chuyển nằm trên thanh đáy, không chồng nhau; khi mở tấm trượt thì ẩn hai thành phần này.

## 7. Nghiệm thu
Thử ở 1280×720 và 390×760, với căn hộ C-16 và nhà phố nhiều tầng:
1. Đi trọn luồng 5 bước, không kẹt ở màn nào.
2. Đóng/mở bảng: khung 3D không méo, không bị kéo giãn.
3. Không có hai thành phần nào chồng lên nhau.
4. Bấm 5 điểm khác nhau trên bản đồ ở mỗi tầng: không xuyên tường, không rơi.
5. Nếu chụp được màn hình thì gửi ảnh từng bước; nếu không thì nói rõ để người dùng tự kiểm tra.
