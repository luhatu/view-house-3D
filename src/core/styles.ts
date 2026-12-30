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
export const STYLES_SCHEMA_VERSION = 3;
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
    desc: 'Trắng phấn ấm, sồi sáng, xanh fjord và vàng mật ong.',
    colors: {
      wall: '#F2EFE9',
      floor: '#D9BE96',
      wood: '#C9A878',
      sofa: '#5F82A6',
      accent: '#DFAB3B',
      metal: '#525A62',
      counter: '#EAE7E1',
      tile: '#DDE3E6',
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
      propColors: ['#DFAB3B', '#F2EFE9', '#C9A878', '#3B5E82'],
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
    desc: 'Be vải lanh ấm, óc chó mật ong, xanh rêu và than chì.',
    colors: {
      wall: '#EDE6D8',
      floor: '#B4895D',
      wood: '#8C623B',
      sofa: '#C7B8A1',
      accent: '#5D7342',
      metal: '#2E2D2A',
      counter: '#DDD3C1',
      tile: '#CFC4B0',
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
      propColors: ['#5D7342', '#EDE6D8', '#2E2D2A', '#8C623B'],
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
    desc: 'Tường phòng tranh ấm, bê tông đá, espresso và nhấn đỏ son.',
    colors: {
      wall: '#EFECE6',
      floor: '#ABAFA9',
      wood: '#3E3A37',
      sofa: '#C5C4BE',
      accent: '#C84332',
      metal: '#1C1E21',
      counter: '#2A2C30',
      tile: '#C8C9C6',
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
      propColors: ['#C84332', '#1C1E21', '#EFECE6', '#7A7E80'],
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
    desc: 'Kem ngà cổ điển, nhung xanh ngọc, gỗ tếch đậm và đồng thau.',
    colors: {
      wall: '#EFE5CA',
      floor: '#6E4326',
      wood: '#522E18',
      sofa: '#1C6B57',
      accent: '#D49A2A',
      metal: '#A8833D',
      counter: '#E4D7BE',
      tile: '#8EB29B',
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
      propColors: ['#D49A2A', '#1C6B57', '#EFE5CA', '#A8833D'],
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
    desc: 'Vữa đất sét nắng, đá taupe, óc chó thô và cam nung.',
    colors: {
      wall: '#E2D4C0',
      floor: '#9E8870',
      wood: '#7D5B40',
      sofa: '#C9B59E',
      accent: '#BE5A36',
      metal: '#4A3F35',
      counter: '#C5B7A3',
      tile: '#B5A38C',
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
      propColors: ['#BE5A36', '#E2D4C0', '#7D5B40', '#F0E7D8'],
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
    desc: 'Vôi trắng nắng, xanh Aegean, đất nung và thép xám biển.',
    colors: {
      wall: '#F2EDE2',
      floor: '#BA6C4A',
      wood: '#D5C2A1',
      sofa: '#245399',
      accent: '#E6833A',
      metal: '#3F4B56',
      counter: '#ECE5D8',
      tile: '#4278A8',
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
      propColors: ['#245399', '#E6833A', '#F2EDE2', '#BA6C4A'],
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
    desc: 'Trắng ngà nắng, xanh lá nhiệt đới, gỗ tếch và san hô đất.',
    colors: {
      wall: '#EFEFE6',
      floor: '#B2844F',
      wood: '#996B3A',
      sofa: '#246B43',
      accent: '#E06249',
      metal: '#5E4D36',
      counter: '#E8E1D0',
      tile: '#6FA686',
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
      propColors: ['#E06249', '#246B43', '#EFEFE6', '#996B3A'],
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
    desc: 'Giấy da ấm, óc chó Mỹ, vàng mù tạt và xanh cổ vịt.',
    colors: {
      wall: '#F0E8D8',
      floor: '#865532',
      wood: '#6B3F22',
      sofa: '#CF8F1B',
      accent: '#17757A',
      metal: '#BA913A',
      counter: '#E5DEC9',
      tile: '#5B9A94',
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
      propColors: ['#17757A', '#CF8F1B', '#BE5332', '#F0E8D8'],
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
    desc: 'Gạch nung mộc, bê tông ấm, da cognac và thép rèn đen.',
    colors: {
      wall: '#A6523A',
      floor: '#8E908E',
      wood: '#704A2E',
      sofa: '#A85B2D',
      accent: '#E5A931',
      metal: '#1E2023',
      counter: '#34363A',
      tile: '#93979A',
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
      propColors: ['#E5A931', '#1E2023', '#A6523A', '#D8D3CA'],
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
    desc: 'Trắng phấn hồng, nhung hồng tro, xanh khuynh diệp và đồng champagne.',
    colors: {
      wall: '#F4EAE6',
      floor: '#DFC9AE',
      wood: '#D6B896',
      sofa: '#D98C9F',
      accent: '#52B097',
      metal: '#9E7F6B',
      counter: '#EFECE6',
      tile: '#B8DCD1',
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
      propColors: ['#52B097', '#D98C9F', '#E6B85C', '#EFECE6'],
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
    desc: 'Lam sóng greige lụa, óc chó hun khói, đá đen và đồng champagne.',
    colors: {
      wall: '#E6DDD0',
      floor: '#68452F',
      wood: '#472C1D',
      sofa: '#8F7A68',
      accent: '#CC9B43',
      metal: '#1B1B1E',
      counter: '#252427',
      tile: '#AFA190',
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
      propColors: ['#CC9B43', '#E6DDD0', '#252427', '#472C1D'],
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
