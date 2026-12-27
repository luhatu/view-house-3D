import * as THREE from 'three';
import type {
  ColorOverride,
  DecorProp,
  Density,
  EffectivePalette,
  InteriorStyle,
  StyleColors,
  StyleDecor,
  StyleFeature,
  StyleFurniture,
  StyleMaterials,
  UiPrefs,
} from '../types/app';

export const STYLE_KEY = 'canho3d.styles.v2';
const LEGACY_STYLE_KEY = 'canho3d.styles.v1';
export const STATE_KEY = 'canho3d.v1';
export const STYLES_SCHEMA_VERSION = 2;
export const LEGACY_REMOVED_STYLE_ID = 'hien-dai-go-sang-da-nang';
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const ENUMS = {
  floor: ['go_thang', 'go_xuong_ca', 'gach_lon', 'da', 'be_tong', 'gach_bong', 'dat_nung'] as const,
  wall: ['son_phang', 'son_hieu_ung', 'op_go', 'giay_dan', 'gach_tran'] as const,
  fabric: ['vai_tron', 'vai_tho', 'nhung', 'da'] as const,
  counter: ['da_tron', 'da_van', 'go', 'be_tong'] as const,
  sofa: [
    'vuong',
    'bo_tron',
    'chan_go',
    'module_thap',
    'khung_go_thap',
    'khung_go_may',
    'module_huu_co',
    'xay_be',
    'khung_may',
    'chan_xien',
    'da_khung_thep',
  ] as const,
  coffeeTable: ['tron', 'vuong', 'doi_long_nhau'] as const,
  tvUnit: ['thap_chan_go', 'treo_tuong', 'kin_cham_san'] as const,
  diningTable: ['chu_nhat', 'tron', 'oval'] as const,
  chair: ['go', 'nhua_cong', 'may', 'boc_nem'] as const,
  bed: ['bet_thap', 'dau_boc_nem', 'khung_go', 'dau_may'] as const,
  wardrobe: ['canh_phang', 'canh_kinh', 'canh_may', 'nan_go'] as const,
  kitchenCabinet: ['phang', 'vien_khung', 'nan_go'] as const,
  lamp: [
    'cau',
    'chup_non',
    'thanh_ngang',
    'may_dan',
    'chup_vai',
    'den_giay',
    'den_tia',
    'den_ray',
  ] as const,
  features: [
    'goi_vang',
    'den_chup_vai',
    'nan_go_manh',
    'den_giay',
    'ke_treo',
    'mang_do',
    'may_dan',
    'quat_tran',
    'khung_cua_chop',
    'binh_gom',
    'canh_kho',
    'vom_cong',
    'gach_men_xanh',
    'nhieu_cay_la_lon',
    'den_toa_tia',
    'tu_chan_xien',
    'ong_lo',
    'den_ray_den',
    'guong_cong',
    'den_cau',
    'led_hat',
    'vien_dong',
    'lam_song_tram',
    'chau_go_tram',
  ] as const,
  rug: ['tron_mau', 'vien', 'hoa_van', 'khong'] as const,
  curtain: ['voan', 'vai_day', 'rem_cuon', 'khong'] as const,
  plants: ['it', 'vua', 'nhieu'] as const,
  art: ['truu_tuong', 'phong_canh', 'anh_khung', 'khong'] as const,
  props: [
    'binh_gom',
    'sach',
    'nen_thom',
    'co_lau',
    'khay_da',
    'bat_trang_tri',
    'lo_thuy_tinh',
    'qua_cau',
    'dong_ho',
    'khung_nho',
  ] as const,
  density: ['it', 'vua', 'nhieu'] as const,
};

export function hasFeature(st: InteriorStyle, feat: StyleFeature): boolean {
  return Boolean(st.features?.includes(feat));
}

export const BUILTIN_STYLES: InteriorStyle[] = [
  {
    id: 'scandi',
    name: 'Scandinavian',
    desc: 'Trắng tinh, sồi nhạt, xanh dương nhạt và vàng tươi.',
    colors: {
      wall: '#FAFAF7',
      floor: '#E3C99F',
      wood: '#D9B98A',
      sofa: '#7FAEDB',
      accent: '#F2C233',
      metal: '#E4E6E8',
      counter: '#FFFFFF',
      tile: '#F1F3F4',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'vai_tron', counter: 'go' },
    furniture: {
      sofa: 'chan_go',
      coffeeTable: 'doi_long_nhau',
      tvUnit: 'thap_chan_go',
      diningTable: 'oval',
      chair: 'nhua_cong',
      bed: 'khung_go',
      wardrobe: 'canh_phang',
      kitchenCabinet: 'vien_khung',
      lamp: 'chup_vai',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'voan',
      plants: 'nhieu',
      art: 'anh_khung',
      props: ['sach', 'binh_gom', 'khung_nho', 'dong_ho'],
      propColors: ['#F2C233', '#FFFFFF', '#D9B98A', '#3F6E9E'],
    },
    features: ['goi_vang', 'den_chup_vai'],
    layout: {
      density: 'vua',
      notes: ['Nhiều ánh sáng, chân đồ mảnh.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'japandi',
    name: 'Japandi',
    desc: 'Be ấm, xanh ô liu, nét đen mảnh, đồ thấp.',
    colors: {
      wall: '#F0E7D6',
      floor: '#C89F70',
      wood: '#A97B4F',
      sofa: '#CDBB9B',
      accent: '#6F7F3F',
      metal: '#2B2A27',
      counter: '#E8E0CF',
      tile: '#DDD4C2',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'vai_tho', counter: 'da_tron' },
    furniture: {
      sofa: 'khung_go_thap',
      coffeeTable: 'tron',
      tvUnit: 'thap_chan_go',
      diningTable: 'chu_nhat',
      chair: 'go',
      bed: 'bet_thap',
      wardrobe: 'nan_go',
      kitchenCabinet: 'phang',
      lamp: 'den_giay',
    },
    decor: {
      rug: 'tron_mau',
      curtain: 'voan',
      plants: 'it',
      art: 'truu_tuong',
      props: ['binh_gom', 'bat_trang_tri', 'nen_thom'],
      propColors: ['#6F7F3F', '#EDE5D5', '#2B2A27', '#A97B4F'],
    },
    features: ['nan_go_manh', 'den_giay'],
    layout: {
      density: 'it',
      notes: ['Ít đồ, đường thẳng, khoảng trống rộng.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'modern',
    name: 'Hiện đại tối giản',
    desc: 'Trắng, xám, đen và điểm đỏ tươi.',
    colors: {
      wall: '#F6F6F6',
      floor: '#B9BCC0',
      wood: '#3A3D42',
      sofa: '#D9DBDE',
      accent: '#D6332B',
      metal: '#141518',
      counter: '#1F2023',
      tile: '#CDD0D4',
    },
    materials: { floor: 'gach_lon', wall: 'son_phang', fabric: 'da', counter: 'da_van' },
    furniture: {
      sofa: 'vuong',
      coffeeTable: 'vuong',
      tvUnit: 'treo_tuong',
      diningTable: 'chu_nhat',
      chair: 'boc_nem',
      bed: 'dau_boc_nem',
      wardrobe: 'canh_kinh',
      kitchenCabinet: 'phang',
      lamp: 'thanh_ngang',
    },
    decor: {
      rug: 'vien',
      curtain: 'rem_cuon',
      plants: 'it',
      art: 'truu_tuong',
      props: ['sach', 'qua_cau', 'lo_thuy_tinh'],
      propColors: ['#D6332B', '#141518', '#FFFFFF', '#8A8F96'],
    },
    features: ['ke_treo', 'mang_do'],
    layout: {
      density: 'it',
      notes: ['Khối vuông, bề mặt liền, không hoa văn.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'indochine',
    name: 'Indochine',
    desc: 'Vàng kem, xanh ngọc, gỗ nâu đỏ, mây đan.',
    colors: {
      wall: '#F7E3AE',
      floor: '#8A4A26',
      wood: '#6B3018',
      sofa: '#1F7A63',
      accent: '#E0A526',
      metal: '#A8843C',
      counter: '#E9D8AE',
      tile: '#9DBFA8',
    },
    materials: { floor: 'gach_bong', wall: 'son_phang', fabric: 'nhung', counter: 'da_van' },
    furniture: {
      sofa: 'khung_go_may',
      coffeeTable: 'tron',
      tvUnit: 'kin_cham_san',
      diningTable: 'tron',
      chair: 'may',
      bed: 'dau_may',
      wardrobe: 'canh_may',
      kitchenCabinet: 'vien_khung',
      lamp: 'may_dan',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'vai_day',
      plants: 'nhieu',
      art: 'phong_canh',
      props: ['binh_gom', 'bat_trang_tri', 'nen_thom'],
      propColors: ['#E0A526', '#1F7A63', '#F1E4C0', '#A8843C'],
    },
    features: ['may_dan', 'quat_tran', 'khung_cua_chop'],
    layout: {
      density: 'vua',
      notes: ['Gạch bông, mây, đường cong.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'wabi',
    name: 'Wabi-sabi',
    desc: 'Đất sét, cam đất, vữa thô.',
    colors: {
      wall: '#DCC6A8',
      floor: '#A98B6D',
      wood: '#8A6445',
      sofa: '#C9A98A',
      accent: '#B65A34',
      metal: '#5A4A3C',
      counter: '#B9A890',
      tile: '#C7B69E',
    },
    materials: { floor: 'be_tong', wall: 'son_hieu_ung', fabric: 'vai_tho', counter: 'be_tong' },
    furniture: {
      sofa: 'module_huu_co',
      coffeeTable: 'tron',
      tvUnit: 'kin_cham_san',
      diningTable: 'oval',
      chair: 'go',
      bed: 'bet_thap',
      wardrobe: 'canh_phang',
      kitchenCabinet: 'nan_go',
      lamp: 'cau',
    },
    decor: {
      rug: 'tron_mau',
      curtain: 'vai_day',
      plants: 'it',
      art: 'truu_tuong',
      props: ['binh_gom', 'co_lau', 'bat_trang_tri'],
      propColors: ['#B65A34', '#DCC6A8', '#7A5A40', '#EFE5D6'],
    },
    features: ['binh_gom', 'canh_kho'],
    layout: {
      density: 'it',
      notes: ['Bề mặt thô, hình khối không đều.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'dia-trung-hai',
    name: 'Địa Trung Hải',
    desc: 'Trắng vôi, xanh coban, đất nung.',
    colors: {
      wall: '#FDFCF7',
      floor: '#C8714A',
      wood: '#E8D9BC',
      sofa: '#1F55B5',
      accent: '#F08A3C',
      metal: '#2E5E8C',
      counter: '#F4F0E6',
      tile: '#3D7BC4',
    },
    materials: { floor: 'dat_nung', wall: 'son_hieu_ung', fabric: 'vai_tho', counter: 'da_tron' },
    furniture: {
      sofa: 'xay_be',
      coffeeTable: 'tron',
      tvUnit: 'kin_cham_san',
      diningTable: 'tron',
      chair: 'go',
      bed: 'khung_go',
      wardrobe: 'canh_may',
      kitchenCabinet: 'vien_khung',
      lamp: 'may_dan',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'voan',
      plants: 'nhieu',
      art: 'phong_canh',
      props: ['binh_gom', 'bat_trang_tri', 'lo_thuy_tinh'],
      propColors: ['#1F55B5', '#F08A3C', '#FDFCF7', '#C8714A'],
    },
    features: ['vom_cong', 'gach_men_xanh'],
    layout: {
      density: 'vua',
      notes: ['Vòm cong, tường vôi, gạch đất nung.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'nhiet-doi',
    name: 'Nhiệt đới xanh',
    desc: 'Xanh lá đậm, san hô, mây và thật nhiều cây.',
    colors: {
      wall: '#EEF5E4',
      floor: '#B98C55',
      wood: '#A9743F',
      sofa: '#2E8B3E',
      accent: '#FF6F59',
      metal: '#7C6237',
      counter: '#EFE7D2',
      tile: '#7FBF9A',
    },
    materials: { floor: 'go_xuong_ca', wall: 'giay_dan', fabric: 'vai_tron', counter: 'go' },
    furniture: {
      sofa: 'khung_may',
      coffeeTable: 'tron',
      tvUnit: 'thap_chan_go',
      diningTable: 'tron',
      chair: 'may',
      bed: 'dau_may',
      wardrobe: 'nan_go',
      kitchenCabinet: 'nan_go',
      lamp: 'may_dan',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'voan',
      plants: 'nhieu',
      art: 'phong_canh',
      props: ['binh_gom', 'co_lau', 'bat_trang_tri'],
      propColors: ['#FF6F59', '#2E8B3E', '#F3E9CF', '#A9743F'],
    },
    features: ['nhieu_cay_la_lon'],
    layout: {
      density: 'nhieu',
      notes: ['Cây lá lớn, mây tre, cửa mở thoáng.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'mid-century',
    name: 'Retro Mid-century',
    desc: 'Óc chó, vàng mù tạt, xanh cổ vịt.',
    colors: {
      wall: '#F3EBD8',
      floor: '#8B5A33',
      wood: '#6E3F22',
      sofa: '#D99A12',
      accent: '#0F7C80',
      metal: '#B8903F',
      counter: '#EDE6D4',
      tile: '#5FA8A0',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'vai_tron', counter: 'go' },
    furniture: {
      sofa: 'chan_xien',
      coffeeTable: 'doi_long_nhau',
      tvUnit: 'thap_chan_go',
      diningTable: 'oval',
      chair: 'nhua_cong',
      bed: 'khung_go',
      wardrobe: 'canh_phang',
      kitchenCabinet: 'phang',
      lamp: 'den_tia',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'vai_day',
      plants: 'vua',
      art: 'truu_tuong',
      props: ['sach', 'dong_ho', 'qua_cau', 'khung_nho'],
      propColors: ['#0F7C80', '#D99A12', '#C4572E', '#F3EBD8'],
    },
    features: ['den_toa_tia', 'tu_chan_xien'],
    layout: {
      density: 'vua',
      notes: ['Chân xiên côn, hình học thập niên 1950-60.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'industrial',
    name: 'Industrial',
    desc: 'Gạch đỏ, bê tông, thép đen, da bò.',
    colors: {
      wall: '#B5553A',
      floor: '#9A9A97',
      wood: '#7A5233',
      sofa: '#9C5B2E',
      accent: '#F2B134',
      metal: '#17181A',
      counter: '#3A3B3D',
      tile: '#A4A6A8',
    },
    materials: { floor: 'be_tong', wall: 'gach_tran', fabric: 'da', counter: 'be_tong' },
    furniture: {
      sofa: 'da_khung_thep',
      coffeeTable: 'vuong',
      tvUnit: 'treo_tuong',
      diningTable: 'chu_nhat',
      chair: 'go',
      bed: 'khung_go',
      wardrobe: 'canh_kinh',
      kitchenCabinet: 'phang',
      lamp: 'den_ray',
    },
    decor: {
      rug: 'vien',
      curtain: 'khong',
      plants: 'it',
      art: 'anh_khung',
      props: ['sach', 'dong_ho', 'lo_thuy_tinh'],
      propColors: ['#F2B134', '#17181A', '#B5553A', '#D9D6D0'],
    },
    features: ['ong_lo', 'den_ray_den'],
    layout: {
      density: 'vua',
      notes: ['Khung thép lộ, vật liệu thô, đèn đen.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'pastel',
    name: 'Pastel ngọt ngào',
    desc: 'Hồng phấn, xanh bạc hà, kem.',
    colors: {
      wall: '#FFF3F1',
      floor: '#EBD6BC',
      wood: '#F3E3CC',
      sofa: '#F4A9BC',
      accent: '#6FD1B5',
      metal: '#E7C9A0',
      counter: '#FFFDF9',
      tile: '#CDEDE3',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'nhung', counter: 'da_tron' },
    furniture: {
      sofa: 'bo_tron',
      coffeeTable: 'tron',
      tvUnit: 'treo_tuong',
      diningTable: 'tron',
      chair: 'boc_nem',
      bed: 'dau_boc_nem',
      wardrobe: 'canh_phang',
      kitchenCabinet: 'vien_khung',
      lamp: 'cau',
    },
    decor: {
      rug: 'tron_mau',
      curtain: 'voan',
      plants: 'vua',
      art: 'anh_khung',
      props: ['binh_gom', 'nen_thom', 'khung_nho'],
      propColors: ['#6FD1B5', '#F4A9BC', '#FFD97D', '#FFFDF9'],
    },
    features: ['guong_cong', 'den_cau'],
    layout: {
      density: 'vua',
      notes: ['Góc bo tròn, màu kẹo nhạt.'],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'hien-dai-am-lam-song',
    name: 'Trầm sang lam sóng',
    desc: 'Óc chó trầm, lam sóng, nhấn đồng.',
    colors: {
      wall: '#E9E0D2',
      floor: '#6E4A32',
      wood: '#4A2F20',
      sofa: '#8C7B6B',
      accent: '#C69A4A',
      metal: '#1C1B1D',
      counter: '#222123',
      tile: '#B3A696',
    },
    materials: { floor: 'go_thang', wall: 'op_go', fabric: 'vai_tho', counter: 'da_van' },
    furniture: {
      sofa: 'module_thap',
      coffeeTable: 'tron',
      tvUnit: 'treo_tuong',
      diningTable: 'oval',
      chair: 'boc_nem',
      bed: 'dau_boc_nem',
      wardrobe: 'nan_go',
      kitchenCabinet: 'nan_go',
      lamp: 'thanh_ngang',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'vai_day',
      plants: 'nhieu',
      art: 'anh_khung',
      props: ['binh_gom', 'co_lau', 'sach', 'nen_thom', 'khay_da', 'bat_trang_tri', 'lo_thuy_tinh', 'khung_nho'],
      propColors: ['#C69A4A', '#E9E0D2', '#222123', '#4A2F20'],
    },
    features: ['led_hat', 'vien_dong', 'lam_song_tram', 'chau_go_tram', 'den_ray_den'],
    layout: {
      density: 'nhieu',
      notes: [
        'Phối vách lam sóng trắng kem với gỗ óc chó nâu trầm, nhấn đèn LED hắt khe dọc và đèn ray nam châm đen trên trần.',
        'Sofa module thấp màu be xám kết hợp gối cam đất, bàn trà tròn đá đen và thảm loang hiện đại.',
        'Bếp hai tầng trên be nhạt lam sóng - dưới gỗ óc chó, kính/đá ốp trắng vân mây, lò nướng âm tủ và tủ lạnh màu champagne.',
        'Phòng tắm dùng gương tròn hắt LED, tủ lavabo gỗ óc chó bo cong mặt đá trắng và vách tắm kính viền đen.',
        'Bố trí kệ gỗ LED tích hợp cây rủ xanh tươi, chậu cây nhiệt đới góc phòng khách và mảng xanh ban công.',
      ],
    },
    suy_doan: ['furniture.tvUnit'],
    can_bo_sung: [],
  },
];

export const DEF_STYLE: InteriorStyle = BUILTIN_STYLES[0];

export function validateStyle(
  raw: unknown,
  idx: number,
): { ok: true; style: InteriorStyle; warns: string[] } | { ok: false; warn: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, warn: `Mục #${idx + 1} không phải đối tượng hợp lệ.` };
  }
  const obj = raw as Record<string, unknown>;
  const warns: string[] = [];
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  if (!id) return { ok: false, warn: `Mục #${idx + 1} thiếu id.` };

  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : id;
  const desc = typeof obj.desc === 'string' ? obj.desc : '';

  const rawColors = (obj.colors && typeof obj.colors === 'object' ? obj.colors : {}) as Record<string, unknown>;
  const colors = {} as StyleColors;
  for (const k of Object.keys(DEF_STYLE.colors) as (keyof StyleColors)[]) {
    const v = rawColors[k];
    if (typeof v === 'string' && HEX_RE.test(v)) {
      colors[k] = v.toLowerCase();
    } else {
      colors[k] = DEF_STYLE.colors[k];
      if (v !== undefined) warns.push(`${id}: màu ${k} không hợp lệ`);
    }
  }

  function pick<T extends string>(grp: 'materials' | 'furniture' | 'decor', k: string, allowed: readonly T[], fallback: T): T {
    const g = (obj[grp] && typeof obj[grp] === 'object' ? obj[grp] : {}) as Record<string, unknown>;
    const v = g[k];
    if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
    if (v !== undefined) warns.push(`${id}: ${grp}.${k}="${String(v)}" lạ`);
    return fallback;
  }

  const materials: StyleMaterials = {
    floor: pick('materials', 'floor', ENUMS.floor, DEF_STYLE.materials.floor),
    wall: pick('materials', 'wall', ENUMS.wall, DEF_STYLE.materials.wall),
    fabric: pick('materials', 'fabric', ENUMS.fabric, DEF_STYLE.materials.fabric),
    counter: pick('materials', 'counter', ENUMS.counter, DEF_STYLE.materials.counter),
  };

  const furniture: StyleFurniture = {
    sofa: pick('furniture', 'sofa', ENUMS.sofa, DEF_STYLE.furniture.sofa),
    coffeeTable: pick('furniture', 'coffeeTable', ENUMS.coffeeTable, DEF_STYLE.furniture.coffeeTable),
    tvUnit: pick('furniture', 'tvUnit', ENUMS.tvUnit, DEF_STYLE.furniture.tvUnit),
    diningTable: pick('furniture', 'diningTable', ENUMS.diningTable, DEF_STYLE.furniture.diningTable),
    chair: pick('furniture', 'chair', ENUMS.chair, DEF_STYLE.furniture.chair),
    bed: pick('furniture', 'bed', ENUMS.bed, DEF_STYLE.furniture.bed),
    wardrobe: pick('furniture', 'wardrobe', ENUMS.wardrobe, DEF_STYLE.furniture.wardrobe),
    kitchenCabinet: pick('furniture', 'kitchenCabinet', ENUMS.kitchenCabinet, DEF_STYLE.furniture.kitchenCabinet),
    lamp: pick('furniture', 'lamp', ENUMS.lamp, DEF_STYLE.furniture.lamp),
  };

  const rawDecor = (obj.decor && typeof obj.decor === 'object' ? obj.decor : {}) as Record<string, unknown>;
  const props: DecorProp[] | undefined = Array.isArray(rawDecor.props)
    ? rawDecor.props.filter(
        (x): x is DecorProp => typeof x === 'string' && (ENUMS.props as readonly string[]).includes(x),
      )
    : undefined;
  const propColors: string[] | undefined = Array.isArray(rawDecor.propColors)
    ? rawDecor.propColors.filter((x): x is string => typeof x === 'string' && HEX_RE.test(x)).map((x) => x.toLowerCase())
    : undefined;

  const decor: StyleDecor = {
    rug: pick('decor', 'rug', ENUMS.rug, DEF_STYLE.decor.rug),
    curtain: pick('decor', 'curtain', ENUMS.curtain, DEF_STYLE.decor.curtain),
    plants: pick('decor', 'plants', ENUMS.plants, DEF_STYLE.decor.plants),
    art: pick('decor', 'art', ENUMS.art, DEF_STYLE.decor.art),
    ...(props && props.length ? { props } : {}),
    ...(propColors && propColors.length ? { propColors } : {}),
  };

  const rawLayout = (obj.layout && typeof obj.layout === 'object' ? obj.layout : {}) as Record<string, unknown>;
  const density: Density =
    typeof rawLayout.density === 'string' && (ENUMS.density as readonly string[]).includes(rawLayout.density)
      ? (rawLayout.density as Density)
      : DEF_STYLE.layout.density;
  const notes = Array.isArray(rawLayout.notes)
    ? rawLayout.notes.filter((x): x is string => typeof x === 'string')
    : [];
  const suy_doan = Array.isArray(obj.suy_doan)
    ? obj.suy_doan.filter((x): x is string => typeof x === 'string')
    : [];
  const can_bo_sung = Array.isArray(obj.can_bo_sung)
    ? obj.can_bo_sung.filter((x): x is string => typeof x === 'string')
    : [];

  const rawFeatures = obj.features;
  const features: StyleFeature[] | undefined = Array.isArray(rawFeatures)
    ? rawFeatures.filter((x): x is StyleFeature => {
        const ok = typeof x === 'string' && (ENUMS.features as readonly string[]).includes(x);
        if (!ok && x !== undefined) warns.push(`${id}: features="${String(x)}" lạ`);
        return ok;
      })
    : undefined;

  return {
    ok: true,
    warns,
    style: {
      id,
      name,
      desc,
      colors,
      materials,
      furniture,
      decor,
      ...(features && features.length ? { features } : {}),
      layout: { density, notes },
      suy_doan,
      can_bo_sung,
    },
  };
}

export function loadSavedUserStyles(): Map<string, InteriorStyle> {
  const map = new Map<string, InteriorStyle>();
  try {
    localStorage.removeItem(LEGACY_STYLE_KEY);
    const arr = JSON.parse(localStorage.getItem(STYLE_KEY) || '[]');
    if (Array.isArray(arr)) {
      arr.forEach((raw, i) => {
        const r = validateStyle(raw, i);
        if (r.ok && r.style.id !== LEGACY_REMOVED_STYLE_ID) map.set(r.style.id, r.style);
      });
    }
  } catch {
    // ignore corrupted storage
  }
  return map;
}

export function saveUserStyles(map: Map<string, InteriorStyle>): void {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify([...map.values()]));
  } catch {
    // ignore storage quota errors
  }
}

export function mergeStyles(
  fetched: Map<string, InteriorStyle>,
  user: Map<string, InteriorStyle>,
): InteriorStyle[] {
  const map = new Map<string, InteriorStyle>();
  for (const s of BUILTIN_STYLES) map.set(s.id, s);
  for (const [k, v] of fetched) {
    if (k !== LEGACY_REMOVED_STYLE_ID) map.set(k, v);
  }
  for (const [k, v] of user) {
    if (k !== LEGACY_REMOVED_STYLE_ID) map.set(k, v);
  }
  return [...map.values()];
}

export function shiftHex(hex: string, dl: number, ds = 0): string {
  const c = new THREE.Color(hex);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  c.setHSL(
    h.h,
    Math.max(0, Math.min(1, h.s + ds)),
    Math.max(0.07, Math.min(0.95, h.l + dl)),
  );
  return '#' + c.getHexString();
}

export function accentPresets(hex: string): [string, string, string] {
  const c = new THREE.Color(hex);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  const b = new THREE.Color().setHSL(
    h.h,
    Math.max(0.1, h.s - 0.06),
    h.l > 0.65 ? h.l - 0.18 : h.l + 0.16,
  );
  const d = new THREE.Color().setHSL(
    (h.h + 0.08) % 1,
    Math.min(1, h.s + 0.08),
    Math.max(0.16, Math.min(0.75, h.l < 0.35 ? h.l + 0.22 : h.l - 0.14)),
  );
  return [hex, '#' + b.getHexString(), '#' + d.getHexString()];
}

export function computeEffectivePalette(
  st: InteriorStyle,
  ui: UiPrefs,
  override?: ColorOverride,
): EffectivePalette {
  const c: StyleColors = { ...st.colors };
  if (ui.tone === 'light') {
    c.wall = shiftHex(c.wall, 0.06, -0.04);
    c.floor = shiftHex(c.floor, 0.08, -0.03);
    c.wood = shiftHex(c.wood, 0.07, -0.02);
    c.sofa = shiftHex(c.sofa, 0.06, -0.03);
  } else if (ui.tone === 'dark') {
    c.wall = shiftHex(c.wall, -0.11, 0.02);
    c.floor = shiftHex(c.floor, -0.11, 0.02);
    c.wood = shiftHex(c.wood, -0.09, 0.02);
    c.sofa = shiftHex(c.sofa, -0.09, 0.02);
  }
  const presets = accentPresets(st.colors.accent);
  c.accent = presets[ui.accentIdx] || st.colors.accent;
  const merged = { ...c, ...(override || {}) };
  return {
    ...merged,
    acc: override?.accent || c.accent,
    st,
  };
}

export async function fetchBuiltInStyles(): Promise<{
  map?: Map<string, InteriorStyle>;
  warns: string[];
  error?: string;
  count: number;
}> {
  try {
    const res = await fetch('./styles.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data?.styles) ? data.styles : [];
    if (!list.length) throw new Error('Không có mục styles[]');
    const next = new Map<string, InteriorStyle>();
    const warns: string[] = [];
    let okCount = 0;
    list.forEach((raw: unknown, i: number) => {
      const r = validateStyle(raw, i);
      if (r.ok) {
        next.set(r.style.id, r.style);
        okCount++;
        warns.push(...r.warns);
      } else {
        warns.push(r.warn);
      }
    });
    if (!okCount) throw new Error('Không có phong cách hợp lệ trong styles.json');
    return { map: next, warns, count: okCount };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Lỗi không xác định';
    return { warns: [], error: msg, count: 0 };
  }
}

export async function parseStyleFiles(fileList: FileList | File[]): Promise<{
  added: InteriorStyle[];
  warns: string[];
  error?: string;
}> {
  const files = [...fileList].filter(
    (f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json',
  );
  if (!files.length) {
    return { added: [], warns: [], error: 'Vui lòng chọn hoặc thả file .json.' };
  }
  const added: InteriorStyle[] = [];
  const warns: string[] = [];
  for (const f of files) {
    try {
      const txt = await f.text();
      const data = JSON.parse(txt);
      const arr = Array.isArray(data?.styles)
        ? data.styles
        : Array.isArray(data)
          ? data
          : data?.id
            ? [data]
            : [];
      if (!arr.length) {
        warns.push(`${f.name}: không thấy styles[]`);
        continue;
      }
      arr.forEach((raw: unknown, i: number) => {
        const r = validateStyle(raw, i);
        if (r.ok) {
          added.push(r.style);
          warns.push(...r.warns);
        } else {
          warns.push(`${f.name}: ${r.warn}`);
        }
      });
    } catch {
      warns.push(`${f.name}: JSON hỏng`);
    }
  }
  if (!added.length) {
    return { added, warns, error: warns.slice(0, 3).join('; ') || 'Không có phong cách hợp lệ.' };
  }
  return { added, warns };
}
