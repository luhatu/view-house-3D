# Prompt sửa app view-house-3D (đợt 2)

Dán cho AI đang sửa repo `luhatu/view-house-3D`, đính kèm `prompt-ban-ve-sang-json.md`.

---

Sửa theo thứ tự. Xong mỗi mục thì gửi ảnh chụp ở 1280 px và 390 px, kèm kết quả test. Không làm hỏng phần đang chạy tốt.

## 1. "Tạo phương án bố trí" đang làm hỏng nhà (`layoutGen.ts`)
Thử với mẫu nhà phố 5x10: đặt máy giặt vào giếng trời, tầng tum thành 5 máy giặt, mất bàn ăn, bàn học, kệ TV.
- Không đặt gì vào giếng trời, ô thang, khoảng trống (theo `voids`).
- Chỉ đặt máy giặt ở phòng giặt hoặc sân phơi, tối đa 1 cái cả nhà nếu chưa có.
- Giữ nguyên đồ có `fixed: true`; phòng `autoFurnish: false` không thay đổi.
- Phương án mới không được mất món chính của phòng. Không xếp được thì giữ nguyên phòng đó và báo lý do.
- Test: chạy 50 seed trên mọi tầng, không có đồ chồng đồ, chồng tường, chắn cửa, nằm trong void.

## 2. Cây xanh và đồ trang trí tự thêm (`engine3d.ts`)
- Đồ tự thêm phải cách cửa 0,9 m, không nằm trên lối đi hay trong void.
- Không tự thêm vào dự án nhập từ JSON; thêm công tắc "Trang trí tự động" (mặc định tắt).

## 3. Hiển thị ghi chú
- Đọc `notes[]`, `conflicts[]`, `assumptions[]` và giữ nguyên khi lưu, xuất.
- Nút "Lưu ý (n)" màu theo mức cao nhất, có ở mọi chế độ. Danh sách nhóm theo tầng; bấm thì tới đúng tầng và vị trí, có ghim đánh dấu trên mặt bằng.
- Sau khi nhập mà có `error` thì tự mở danh sách. Cho đánh dấu "Đã xác nhận".

## 4. Sắp lại nút (mỗi chức năng chỉ có MỘT chỗ)
- Thanh giữa chỉ có chế độ: Đi bộ · Lộ trình · Toàn cảnh · Sửa.
- Bên trái, cạnh tên app: "Dự án ▾" (Nhập bản vẽ/JSON, Mẫu, Thư viện, Lưu, Xuất).
- Bên phải: "Lưu ý (n)", "Chụp ảnh", "Cài đặt ▾" (Ánh sáng: Ngày|Đêm; Đồ họa: Nhẹ|Cao), nút ẩn/hiện bảng.
- Bỏ nút "Toàn cảnh" cạnh phím mũi tên; bỏ mục "Ẩn/hiện phong cách" trong menu.
- Bảng Sửa: bỏ Mẫu, Xuất JSON, Nạp/Chép JSON (đã có trong Dự án); chia 3 nhóm thu gọn được: Bản vẽ nền, Vẽ cấu kiện, Đặt đồ.
- Bảng phong cách: đổi "Nạp JSON" thành "Nạp phong cách".
- Góc trái: gộp chọn tầng và chọn phòng thành một khối thu gọn được.
- Ở 390 px: thẻ tầng và "Chạm điểm/Vẽ tay" đang đè nhau ở Lộ trình, xếp thành 2 hàng.

## 5. Cầu thang đi liên tục
Mô phỏng: đi từng thang thì đúng, nhưng vừa lên tới lầu 1 rồi đi sang chân thang kế thì có lúc không lên tiếp được (vùng `justExited` và hai đầu thang gần nhau). Sửa và thêm test đi liền trệt → tum → trệt với nhiều góc tiếp cận.

## 6. Nút "Sao chép prompt đọc bản vẽ"
Thay nội dung bằng file `prompt-ban-ve-sang-json.md` đính kèm (lưu ở `public/prompts/`), dùng chung cho cách B1.

## 7. Việc nhỏ
Ô tô đang là khối đen thô, làm lại hình dáng và cho đổi màu. Gọn tay vịn thang khi nhìn từ trên.
