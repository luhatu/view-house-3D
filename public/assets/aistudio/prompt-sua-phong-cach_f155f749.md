# Prompt sửa hệ thống phong cách (view-house-3D)

Dán cho AI viết code, đính kèm file `styles.json` mới (11 phong cách).

---

Sửa phần phong cách của repo `luhatu/view-house-3D` để mỗi phong cách nhìn là nhận ra ngay, màu tươi và rõ. Làm lần lượt 5 bước, xong mỗi bước gửi ảnh và chờ tôi duyệt. Không đụng vào mặt bằng, cầu thang, lộ trình.

## Bước 1 – Hiển thị đúng màu (`engine3d.ts`)
Hiện tường khai báo #F5F5F2 hiện ra khoảng #94918A (phơi sáng 0.8, ACES).
- Thử `NeutralToneMapping` và `AgXToneMapping` so với ACES, phơi sáng 1.0–1.15; chọn cách giữ màu tốt nhất.
- Tăng ánh sáng môi trường vừa đủ; giảm GTAO nếu làm xỉn. Không để cháy trắng.
- Ảnh chân thực và ban đêm chỉnh riêng, không bị ảnh hưởng.
- Test: chụp tường sáng ở 3 phòng, độ sáng hiển thị đạt 85–100% màu khai báo, sai lệch sắc độ nhỏ.

## Bước 2 – Thay `public/styles.json` bằng file đính kèm
- Dùng đúng mã màu trong file, không tự chỉnh.
- Cập nhật `BUILTIN_STYLES` trong `styles.ts` cho khớp.
- Bỏ phong cách "Hiện đại gỗ sáng đa năng". Các nét của nó (giường gấp âm tủ, kệ đèn LED, sofa giường) thành công tắc "Tiết kiệm diện tích", dùng được với mọi phong cách. Dự án cũ đang chọn nó thì chuyển sang Scandinavian và bật công tắc.
- Bản lưu cũ trong trình duyệt không được đè màu mới.

## Bước 3 – Bỏ viết cứng theo `id`
Chuyển mọi điều kiện `st.id === ...` thành trường `features[]` trong `styles.json`. Bổ sung `validateStyle` để đọc trường này và các giá trị vật liệu, dáng đồ mới ở bước 4.

## Bước 4 – Mỗi phong cách một dấu hiệu riêng

| id | Sofa | Tường, sàn | Chi tiết bắt buộc (`features`) |
|---|---|---|---|
| scandi | Vuông mềm, chân gỗ thon | Sơn trắng, sồi nhạt | Gối vàng, đèn chụp vải |
| japandi | Thấp, khung gỗ, thẳng | Sơn be, sồi | Nan gỗ mảnh, đèn giấy |
| modern | Khối vuông, chân thấp | Trắng, gạch khổ lớn | Kệ treo, một mảng đỏ |
| indochine | Khung gỗ, lưng mây | Vàng kem, gạch bông | Mây đan, quạt trần, khung cửa chớp |
| wabi | Module thấp, bo không đều | Vữa thô, bê tông | Bình gốm, cành khô |
| dia-trung-hai | Xây bệ, nệm xanh | Vôi trắng, gạch đất nung | Vòm cong, gạch men xanh |
| nhiet-doi | Khung mây, nệm xanh lá | Giấy dán lá, gỗ | Nhiều cây lá lớn |
| mid-century | Chân côn xiên, mù tạt | Kem, gỗ óc chó | Đèn tỏa tia, tủ chân xiên |
| industrial | Da bò, khung thép | Gạch trần, bê tông | Ống lộ, đèn ray đen |
| pastel | Bo tròn, hồng | Hồng phấn, gỗ sáng | Gương cong, đèn cầu |
| hien-dai-am-lam-song | Module nâu xám | Lam sóng, óc chó | LED hắt, viền đồng |

- Thêm vật liệu: `gach_tran` (tường gạch), `gach_bong`, `dat_nung` (sàn). Áp đúng cho industrial, indochine, dia-trung-hai.
- Không dùng model sofa cổ điển chạm trổ hoặc chần nút cho bất kỳ phong cách nào. Dựng khối theo mô tả, hoặc dùng model GLB CC0 đúng dáng và ghi vào `LICENSES.md`.
- Model phải nhận màu của phong cách.

## Bước 5 – Bảng chọn phong cách
- Mỗi ô là ảnh thu nhỏ chụp cùng một góc phòng, kèm tên và một câu mô tả.
- Chia 3 nhóm: Tươi sáng (scandi, dia-trung-hai, nhiet-doi, pastel) · Nhẹ nhàng (japandi, wabi, modern) · Cá tính và trầm (indochine, mid-century, industrial, lam sóng).
- Nút "So sánh" đặt 2 phong cách cạnh nhau cùng góc nhìn.

## Kiểm thử
Chụp 11 phong cách cùng một góc phòng khách và một góc bếp. Đặt cạnh nhau, không có hai ảnh nào chỉ khác nhau về màu tranh hay gối.
