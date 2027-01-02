# Prompt E: Điều khiển đi bộ kiểu The Strongest Battlegrounds

**Cách dùng:** đưa cho AI đang làm việc trên repo `luhatu/view-house-3D`, đính kèm `nha-c16.json`, `nha.json` và phần dưới.

---

Đổi cách điều khiển ở chế độ đi bộ. Đọc `src/components/Viewport3D.tsx` (keyMap, bàn phím ảo `bindPad`/`padOpen`) và `src/core/engine3d.ts` (`moveWalk`, các hàm pointer) trước khi sửa. Không đổi chế độ xem toàn cảnh, sửa mặt bằng và vẽ lộ trình.

## 1. Bàn phím và chuột (máy tính)
- W A S D: đi tới, ngang trái, lùi, ngang phải. Mũi tên ↑ ↓: đi tới, lùi. Mũi tên ← →: xoay.
- Bấm vào khung 3D: khóa chuột (Pointer Lock), rê chuột để nhìn. Rê phải thì nhìn phải, rê lên thì nhìn lên.
- Shift: bật, tắt khóa chuột (chỉ nhấn nhả Shift). Esc: nhả chuột. Trình duyệt không cho khóa bằng phím thì hiện "Bấm vào hình để nhìn quanh".
- Khi chưa khóa vẫn giữ chuột kéo để nhìn.
- Giữ Q: đi nhanh (1,8 lần). Bỏ Q, E dùng để xoay như hiện nay.
- Phím 1–4: nhảy tới phòng. G: chạy hoặc dừng lộ trình tự động.
- Dùng `e.code`. Đang gõ trong ô nhập thì không nhận phím.

## 2. Cảm ứng (điện thoại, máy tính bảng)
- Bỏ 6 nút di chuyển và nút "Di chuyển / Ẩn phím".
- Cần ảo: chạm ở nửa trái phía dưới thì hiện tại điểm chạm; chưa chạm chỉ còn vòng mờ. Nhấc tay là dừng.
- Kéo lên: tới; xuống: lùi; trái, phải: đi ngang; chéo: đi chéo. Có vùng chết nhỏ ở tâm. Kéo càng xa đi càng nhanh, đến mép vòng là tốc độ thường.
- Kéo vượt lên trên vòng: đi nhanh 1,8 lần. Giữ 0,5 giây thì tự đi, nhấc tay vẫn đi, chạm lại để dừng. Tự đi cũng dừng khi đụng tường, nhảy phòng, chạy lộ trình hoặc rời chế độ đi bộ.
- Vuốt ngoài vùng cần ảo để nhìn: vuốt phải thì nhìn phải. Đi và nhìn cùng lúc bằng hai ngón không được ảnh hưởng nhau.
- Không cần nút khóa góc nhìn.

## 3. Nhảy tới phòng
- Hàng tối đa 4 ô ở đáy màn hình, ghi số và tên phòng của **tầng đang đứng**, ưu tiên: khách, ngủ, bếp, WC, rồi phòng khác theo diện tích. Không lấy ban công, cầu thang, giếng trời. Nhiều phòng cùng loại thì lấy phòng lớn trước.
- Bấm ô hoặc phím số: đứng ở chỗ trống trong phòng, quay mặt về phía rộng nhất, không đứng trong tường hay đồ.
- Đổi tầng vẫn dùng nút chọn tầng hiện có.

## 4. Lộ trình tự động
- Một nút ▶ (phím G) để chạy. Đang chạy thì giữ thanh điều khiển hiện có, ẩn cần ảo và ô phòng, vẫn vuốt hoặc rê để nhìn (cùng chiều như trên).

## 5. Bố cục
- Không nút nào đè lên bản đồ nhỏ, nút Thoát, nút Quay, kể cả màn hình dọc rộng 360 px và màn hình ngang. Ô bấm tối thiểu 44 px.
- Lần đầu vào đi bộ hiện một dòng nhắc, tự ẩn sau vài giây: máy tính "WASD để đi · bấm vào hình để nhìn · Esc để thoát"; điện thoại "Trái để đi · phải để nhìn".
- Không thêm nhảy, đánh, đỡ đòn, nút mở cửa.

## Nghiệm thu
Chạy build, thử trên cả hai file, khung máy tính và khung điện thoại. Báo đạt / chưa đạt từng dòng:
1. Rê chuột hoặc vuốt sang phải thì nhìn sang phải.
2. WASD, mũi tên, Q, Shift, Esc, 1–4, G đúng như trên.
3. Cần ảo đi đủ hướng, tốc độ theo độ kéo, tự đi và dừng được.
4. Hai ngón đi và nhìn cùng lúc.
5. C-16 có 4 ô: Phòng khách, Phòng ngủ, Bếp, WC; bấm ô nào cũng đứng đúng phòng, không kẹt.
6. Không còn 6 nút cũ; không nút nào đè nhau.
7. Không đi xuyên tường, đồ; lên cầu thang của nhà phố vẫn được.
Không ghi "đạt" cho mục chưa chạy thử.
