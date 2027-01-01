# Prompt C: Sửa app để đọc, ghi và dựng đủ dữ liệu trong JSON

**Cách dùng:** đưa cho AI đang làm việc trên repo `luhatu/view-house-3D`, đính kèm `nha.json` (bản mới nhất), `ban-ve-vN.png` (AI Studio không đọc SVG) và phần dưới.

---

Bổ sung cho app khả năng đọc, giữ, sửa và dựng 3D các trường mới trong JSON `canho3d/2`. Đọc mã trước khi sửa: `src/types/app.ts`, `src/core/schemaV2.ts`, `src/core/plan.ts`, `src/core/shell3d.ts`, `src/core/stairs.ts`, `src/core/engine3d.ts`, `src/components/EditPanel.tsx`, `src/components/FloorPlanEditor.tsx`.

## Ràng buộc
- File cũ không có trường mới phải hiển thị **y như trước**. Các nhà mẫu không đổi.
- Không đổi tên trường, không đổi hệ tọa độ (x trái sang phải, z từ sau ra mặt tiền, đơn vị mét).
- Không thêm ô tô hay vật lớn vào cảnh. Không sửa giao diện ngoài những gì nêu dưới.

## 1. Giữ dữ liệu
Các trường sau phải còn nguyên qua nạp, sửa, lưu, mở lại, xuất JSON:
- `openings[]`: `id`, `hinge` (`x0|x1|z0|z1`), `opensTo` (`x+|x-|z+|z-`), `leaves`, `desc`.
- `levels[].equipment[]`: `{type, name, x0, z0, x1, z1, elevation, h}`.
- `stairs[]`: `winders`, `tread`, `flights` (mảng số bậc thẳng mỗi vế).
- `columns[]`, `items[].fixed`, `assumptions`, `conflicts`.

Bổ sung kiểu dữ liệu và kiểm tra trong `schemaV2.ts`: giá trị sai thì báo lỗi rõ tên trường; `hinge` phải nằm trên trục dài của cửa.

## 2. Cửa
Thứ tự ưu tiên: `opensTo` trước, `swing` sau, cuối cùng là mặc định hiện tại.

Lưu ý mã hiện tại: tường dọc xoay nhóm cửa `rotation.y = -π/2`, nên trục x cục bộ trùng +z thế giới; cửa một cánh luôn đặt bản lề ở `+len/2` (tức `x1` hoặc `z1`).

- **Cửa quay:** đặt bản lề đúng đầu theo `hinge` (`x0`/`z0` là đầu `-len/2`, khi đó lật cánh, tay nắm và đảo dấu góc quay). Cánh mở về đúng `opensTo`. `leaves: 2` là hai cánh; không có `leaves` thì giữ quy tắc theo bề rộng. Hoạt ảnh đóng mở và kiểm tra va chạm khi đi bộ phải theo cùng chiều.
- **Cửa lùa:** `opensTo` là hướng cánh trượt. `leaves: 1` một cánh chạy ngoài mặt tường; `leaves: 2` một cánh cố định, một cánh trượt.
- **Vách xếp:** `hinge` là đầu dồn cánh, `opensTo` là phía gập, `leaves` là số cánh.
- **Mặt bằng 2D và bản đồ nhỏ:** vẽ cung mở, chấm bản lề, mũi tên hướng trượt.
- **Bảng Sửa:** khi chọn một cửa có nút "Đổi đầu bản lề" và "Đổi hướng mở".

## 3. Đồ treo và hộp kỹ thuật (`equipment`)
- `indoor_ac`: khối máy lạnh trong nhà treo tường, đáy cao `elevation`, cao `h` (mặc định 0,3), mặt gió quay vào phòng. Không chặn đường đi.
- `shaft`: hộp kín từ sàn đến trần theo hình chữ nhật, chặn đường đi.
- `other`: khối đơn giản có tên.
Hiện trên mặt bằng 2D, ẩn hiện theo tầng như đồ khác.

## 4. Thang bậc xoay
Khi thang có `winders` và `flights`:
- Vế thẳng: đúng số bậc trong `flights`, mặt bậc `tread`.
- Chỗ quay đầu: `winders` bậc xoay hình quạt chia đều 180 độ, lấp kín hai vế, không có chiếu nghỉ phẳng.
- Tổng bậc bằng `risersOnDrawing`, cao bậc bằng nhau.
- Đi bộ trên thang: độ cao tăng khớp với bậc nhìn thấy.
Không có hai trường này thì giữ cách dựng hiện tại. Số liệu không khớp (tổng bậc hoặc chiều dài) thì báo cảnh báo và dùng cách cũ.

## 5. Đường bao tầng
Bộ kiểm tra mặt bằng đang tính phủ bì tầng theo tường, nên sân thượng chỉ có lan can bị báo lệch ("Tổng kích thước phòng lệch phủ bì tường"). Tính phủ bì gồm cả tường, cột và lan can (`openings` loại `rail`).

## 6. Nghiệm thu với `nha.json`
Chạy build và nạp file. Báo **đạt / chưa đạt** từng dòng, kèm ảnh chụp:
1. D5 bản lề đầu `z0`, mở về `x-`. D10 bản lề đầu `x0`, mở về `z+`.
2. D4, D6, D8, D9 bản lề và hướng mở đúng như bản vẽ.
3. D3 trượt về `z+`; D7 trượt về `x-`; D2 dồn về `x0`, gập về `z+`.
4. Lầu 1 có 3 máy lạnh ở cao 2,4 m và 1 hộp gen.
5. Thang trệt 8 + 4 + 8 bậc; thang lầu 1 là 8 + 4 + 7 bậc; đi bộ từ trệt lên sân thượng được.
6. Đủ 29 cột.
7. Xuất JSON rồi so với file gốc: không mất trường nào.
8. Không còn cảnh báo lệch phủ bì ở tầng tum.
9. Ba nhà mẫu có sẵn hiển thị như trước.

Cuối cùng liệt kê các file đã sửa và chỗ nào chưa làm được. Không ghi "đạt" cho mục chưa chạy thử.
