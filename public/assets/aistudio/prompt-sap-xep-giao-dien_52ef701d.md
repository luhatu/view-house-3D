# Yêu cầu: sắp xếp lại giao diện view-house-3D

Chỉ tổ chức lại UX/UI. Giữ nguyên mọi tính năng, schema `canho3d/2`, styles.json và dữ liệu người dùng đã lưu.

## 1. Thanh trên cùng
- Trái: tên dự án. Giữa: 5 bước "1 Dự án · 2 Xem · 3 Phong cách · 4 Chỉnh sửa · 5 Xuất". Phải: Hoàn tác, Lưu, nút bánh răng.
- Bước đang chọn phải được tô đậm, kể cả khi đang sửa mặt bằng hoặc vẽ lộ trình.
- Lưu và Hoàn tác luôn hiện ở mọi bước; báo "Đã lưu" sau khi lưu.

## 2. Một bảng duy nhất bên phải, nội dung đổi theo bước
- Dự án: danh sách dự án đã lưu trong Thư viện (mở, đổi tên, xóa), dự án mẫu, Nạp bản vẽ, Nạp JSON, Tạo bản trống.
- Xem: ngày/đêm, đóng/mở cửa, chụp ảnh, Lưu ý của bản vẽ, vẽ và phát lộ trình.
- Phong cách: lưới ảnh xem trước (mọi phong cách đều có ảnh), tinh chỉnh màu đặt ngay dưới phong cách đang chọn, nạp/đọc lại/khôi phục thư viện phong cách.
- Chỉnh sửa: gộp "Bố trí đồ", đặt/xoay/xóa đồ và "Sửa mặt bằng" thành 3 mục trong cùng bảng. Có nút "Xong, về 3D" luôn hiện ở đầu bảng.
- Xuất: ảnh chụp, JSON dự án, file phong cách.
- Bánh răng: chất lượng đồ họa, ẩn/hiện phím di chuyển.

## 3. Đóng/mở bảng phải
- Nút mũi tên ở mép bảng. Khi đóng, khung 3D giãn hết chiều rộng (nhớ resize renderer và camera).
- Bấm một bước ở thanh trên thì bảng tự mở lại. Nhớ trạng thái đóng/mở cho lần sau.

## 4. Bố trí trên khung 3D
- **Góc trên trái: nút chọn tầng**, một hàng ngang gọn: `Trệt | 1 | 2 | ST | Cả nhà`. Cao khoảng 32 px (máy tính), mỗi nút rộng 36–52 px, rê chuột hiện tên đầy đủ. Lấy tên và số tầng từ `levels[]`, không viết cứng. Nhà một tầng thì ẩn.
  - Đang đi bộ: bấm tầng thì nhảy tới vị trí an toàn cạnh cầu thang tầng đó. Tự đi lên cầu thang thì nút sáng đổi theo.
  - Đang xem toàn cảnh: bấm tầng thì ẩn các tầng phía trên. "Cả nhà" hiện đủ mái.
- **Góc trên phải:** chuyển chế độ `Đi bộ | Toàn cảnh | Lộ trình`. Bỏ nút Toàn cảnh trong ô chọn tầng cũ.
- **Góc dưới trái: bản đồ nhỏ** của tầng hiện tại, đủ lớn để bấm chọn điểm:
  - Máy tính: cạnh dài 240 px. Điện thoại: 160 px.
  - Giữ đúng tỉ lệ mặt bằng; nhà dài và hẹp có thể xoay ngang cho dễ bấm.
  - Có nút phóng to (gấp đôi) và thu gọn.
  - Bấm vào một điểm thì di chuyển tới đó. Nếu trúng tường hoặc đồ đạc, chuyển tới điểm đi được gần nhất. Không chuyển tới khoảng trống không có sàn.
  - Có chấm vị trí và mũi tên hướng nhìn. Bấm, kéo trên bản đồ không làm xoay camera 3D.
- **Góc dưới phải:** phím di chuyển.
- Không còn nút nào khác nổi trên khung 3D. Không nút nào che nhau.

## 5. Luồng
- Chọn hoặc nạp dự án xong: tự chuyển sang bước Xem ở chế độ 3D, kể cả khi trước đó đang ở màn sửa hoặc lộ trình.
- Chỉ hiện bản vẽ 2D khi người dùng chọn sửa mặt bằng.

## 6. Điện thoại (rộng 390 px)
- 5 bước thành thanh dưới đáy. Bảng thành tấm trượt cao tối đa 50% màn hình, kéo xuống để đóng.
- Hàng nút tầng ở góc trên trái; chế độ xem nằm ở hàng ngay dưới để không chen nhau. Nút cảm ứng cao tối thiểu 40 px.
- Bản đồ nhỏ và phím di chuyển nằm trên thanh đáy, không chồng nhau; khi mở tấm trượt thì ẩn hai thành phần này.

## 7. Nghiệm thu
Thử ở 1280×720 và 390×760, với căn hộ C-16 và nhà phố nhiều tầng:
1. Đi trọn luồng 5 bước, không kẹt ở màn nào.
2. Đóng/mở bảng: khung 3D không méo, không bị kéo giãn.
3. Không có hai thành phần nào chồng lên nhau.
4. Bấm 5 điểm khác nhau trên bản đồ ở mỗi tầng: không xuyên tường, không rơi.
5. Chụp ảnh màn hình từng bước gửi lại để kiểm tra.
