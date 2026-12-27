# Prompt đọc bản vẽ mặt bằng sang JSON (`canho3d/2`)

Đọc ảnh mặt bằng đính kèm và trả về **DUY NHẤT một khối JSON hợp lệ** (không kèm giải thích ngoài JSON) cho tầng này theo cấu trúc một phần tử `levels[]` của schema `canho3d/2`, kèm `stairs[]` bắt đầu từ tầng này, `notes[]`, `assumptions[]` và `conflicts[]`.

## Hệ tọa độ & đơn vị
- Đơn vị: **mét (`m`)**.
- Trục `x`: từ **trái sang phải** (`0` là mép trái tường bao).
- Trục `z`: từ **phía sau (`0`) ra mặt tiền**.
- Lấy kích thước theo **con số ghi trên bản vẽ**, không ước lượng theo pixel.
- Cộng kiểm tra mọi chuỗi kích thước dọc/ngang; nếu tổng lệch với kích thước phủ bì thì ghi rõ vào `conflicts[]`.
- Không bịa phần không nhìn thấy; mọi giả định chiều cao hoặc chi tiết mờ ghi vào `assumptions[]`.

## Cấu trúc JSON đầu ra
```json
{
  "id": "tret",
  "name": "Tầng trệt",
  "elevation": 0,
  "floorHeight": 3.55,
  "ceil": 3.4,
  "walls": [{ "x0": 0, "z0": 0, "x1": 5, "z1": 0.1 }],
  "openings": [
    { "type": "door", "x0": 0.2, "z0": 9.9, "x1": 3.4, "z1": 10, "kind": "rolling", "h": 2.8, "closed": true },
    { "type": "window", "x0": 3.4, "z0": 0.5, "x1": 3.5, "z1": 1.4, "sill": 0.9, "head": 2.4 }
  ],
  "rooms": [
    { "name": "Bếp + ăn", "use": "kitchen", "floor": "tile", "x0": 0.1, "z0": 0.1, "x1": 3.4, "z1": 4.9, "autoFurnish": true }
  ],
  "items": [
    { "type": "dining", "x": 2.05, "z": 2.4, "w": 1.3, "d": 1.4, "rot": 90, "fixed": true }
  ],
  "columns": [{ "x0": 0, "z0": 0, "x1": 0.2, "z1": 0.2 }],
  "voids": [{ "kind": "skylight", "x0": 3.5, "z0": 0.1, "x1": 4.9, "z1": 1.6 }],
  "roofs": [{ "type": "concrete", "elevation": 9.85, "x0": 0, "z0": 0, "x1": 3.5, "z1": 3.6 }],
  "extras": [{ "type": "car", "model": "Suzuki XL7", "x": 1.71, "z": 7.4, "w": 1.78, "d": 4.45, "h": 1.71, "rot": 0 }],
  "stairs": [
    { "id": "s1", "from": "tret", "to": "lau1", "rise": 3.55, "risersOnDrawing": 21, "width": 0.75, "path": [[3.2, 4.55], [4.5, 4.55], [4.5, 2.1], [3.85, 2.1], [3.85, 3.55], [3.2, 3.9]] }
  ],
  "notes": [
    { "severity": "warning", "level": "tret", "message": "Mô tả điểm cần kiểm tra", "x": 2.5, "z": 5.0 }
  ],
  "assumptions": [],
  "conflicts": []
}
```
