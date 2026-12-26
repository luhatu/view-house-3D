import * as THREE from 'three';
import type {
  ColorOverride,
  DecorProp,
  Density,
  EffectivePalette,
  InteriorStyle,
  StyleColors,
  StyleDecor,
  StyleFurniture,
  StyleMaterials,
  UiPrefs,
} from '../types/app';

export const STYLE_KEY = 'canho3d.styles.v1';
export const STATE_KEY = 'canho3d.v1';
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const ENUMS = {
  floor: ['go_thang', 'go_xuong_ca', 'gach_lon', 'da', 'be_tong'] as const,
  wall: ['son_phang', 'son_hieu_ung', 'op_go', 'giay_dan'] as const,
  fabric: ['vai_tron', 'vai_tho', 'nhung', 'da'] as const,
  counter: ['da_tron', 'da_van', 'go', 'be_tong'] as const,
  sofa: ['vuong', 'bo_tron', 'chan_go', 'module_thap'] as const,
  coffeeTable: ['tron', 'vuong', 'doi_long_nhau'] as const,
  tvUnit: ['thap_chan_go', 'treo_tuong', 'kin_cham_san'] as const,
  diningTable: ['chu_nhat', 'tron', 'oval'] as const,
  chair: ['go', 'nhua_cong', 'may', 'boc_nem'] as const,
  bed: ['bet_thap', 'dau_boc_nem', 'khung_go', 'dau_may'] as const,
  wardrobe: ['canh_phang', 'canh_kinh', 'canh_may', 'nan_go'] as const,
  kitchenCabinet: ['phang', 'vien_khung', 'nan_go'] as const,
  lamp: ['cau', 'chup_non', 'thanh_ngang', 'may_dan'] as const,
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

export const BUILTIN_STYLES: InteriorStyle[] = [
  {
    id: 'japandi',
    name: 'Japandi',
    desc: 'Gỗ sáng, be và trắng ấm, đồ thấp, ít chi tiết, điểm cây xanh tinh giản.',
    colors: {
      wall: '#eee8dd',
      floor: '#c9a87e',
      wood: '#b98f62',
      sofa: '#d8cdbb',
      accent: '#7d8468',
      metal: '#3a3a36',
      counter: '#e6e0d4',
      tile: '#d8d2c6',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'vai_tho', counter: 'da_tron' },
    furniture: {
      sofa: 'chan_go',
      coffeeTable: 'tron',
      tvUnit: 'thap_chan_go',
      diningTable: 'chu_nhat',
      chair: 'go',
      bed: 'bet_thap',
      wardrobe: 'nan_go',
      kitchenCabinet: 'phang',
      lamp: 'cau',
    },
    decor: {
      rug: 'tron_mau',
      curtain: 'voan',
      plants: 'vua',
      art: 'truu_tuong',
      props: ['binh_gom', 'sach', 'bat_trang_tri', 'nen_thom'],
      propColors: ['#7d8468', '#e8e0d2', '#b98f62', '#3a3a36'],
    },
    layout: {
      density: 'it',
      notes: [
        'Ưu tiên khoảng trống thoáng, đồ nội thất dáng thấp.',
        'Hạn chế chi tiết rườm rà, giữ bảng màu ấm trung tính.',
        'Điểm thêm chậu cây lá thưa và góc mảng xanh tối giản gần cửa sổ hoặc ban công.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'scandi',
    name: 'Scandinavian',
    desc: 'Trắng và xám nhạt, gỗ sồi, điểm xanh pastel và cây xanh trong nhà.',
    colors: {
      wall: '#f5f5f2',
      floor: '#dcc29c',
      wood: '#d4b183',
      sofa: '#b9bec4',
      accent: '#7fa7bd',
      metal: '#d5d7d8',
      counter: '#fafafa',
      tile: '#e7e9ea',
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
      lamp: 'chup_non',
    },
    decor: {
      rug: 'hoa_van',
      curtain: 'voan',
      plants: 'nhieu',
      art: 'anh_khung',
      props: ['binh_gom', 'sach', 'nen_thom', 'khung_nho', 'dong_ho'],
      propColors: ['#7fa7bd', '#f4f1ea', '#d4b183', '#5f6870'],
    },
    layout: {
      density: 'vua',
      notes: [
        'Tận dụng ánh sáng tự nhiên với rèm voan mỏng.',
        'Phối gỗ sồi sáng cùng các điểm nhấn xanh pastel nhẹ.',
        'Bố trí chậu cây xanh và kệ cây nhỏ đón sáng tự nhiên tạo mảng xanh tươi mát.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'modern',
    name: 'Hiện đại tối giản',
    desc: 'Trắng, ghi, đen. Mảng phẳng, tủ kín và mảng xanh gọn gàng.',
    colors: {
      wall: '#ececec',
      floor: '#8d857c',
      wood: '#4a4542',
      sofa: '#5d6167',
      accent: '#c9a24b',
      metal: '#1c1d1f',
      counter: '#2c2e31',
      tile: '#b8babd',
    },
    materials: { floor: 'gach_lon', wall: 'op_go', fabric: 'da', counter: 'da_van' },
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
      plants: 'vua',
      art: 'truu_tuong',
      props: ['sach', 'khay_da', 'qua_cau', 'dong_ho', 'lo_thuy_tinh'],
      propColors: ['#c9a24b', '#222427', '#e5e3de', '#686b70'],
    },
    layout: {
      density: 'it',
      notes: [
        'Tủ kịch trần phẳng, cất đồ gọn gàng phía sau cánh kín.',
        'Nhấn mạnh đường nét vuông vức và tương phản trắng - ghi - đen.',
        'Tạo mảng xanh điểm nhấn gọn gàng bằng chậu cây dáng đứng hoặc khung cây tường.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'indochine',
    name: 'Indochine',
    desc: 'Gỗ nâu đậm, mây đan, xanh rêu, vàng nghệ và mảng xanh nhiệt đới.',
    colors: {
      wall: '#efe3c6',
      floor: '#7a4a2b',
      wood: '#5e351f',
      sofa: '#2f5a4a',
      accent: '#d39a2c',
      metal: '#9a7a3c',
      counter: '#ded0ae',
      tile: '#a9b7a2',
    },
    materials: { floor: 'go_xuong_ca', wall: 'giay_dan', fabric: 'nhung', counter: 'da_van' },
    furniture: {
      sofa: 'bo_tron',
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
      props: ['binh_gom', 'bat_trang_tri', 'nen_thom', 'lo_thuy_tinh', 'khay_da', 'qua_cau'],
      propColors: ['#d39a2c', '#2f5a4a', '#e8dec5', '#9a7a3c'],
    },
    layout: {
      density: 'nhieu',
      notes: [
        'Kết hợp gỗ tối màu với cánh mây đan và gạch bông cổ điển.',
        'Bố trí nhiều cây xanh nhiệt đới và mảng xanh lá bản lớn ở phòng khách và lô gia.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'wabi',
    name: 'Wabi-sabi',
    desc: 'Màu đất, sơn hiệu ứng, vải thô, gỗ mộc và mảng xanh gốm tự nhiên.',
    colors: {
      wall: '#d9cbb8',
      floor: '#9c8266',
      wood: '#7b5e45',
      sofa: '#b5a08a',
      accent: '#a5603f',
      metal: '#4b4138',
      counter: '#b9ac9a',
      tile: '#bfb3a2',
    },
    materials: { floor: 'be_tong', wall: 'son_hieu_ung', fabric: 'vai_tho', counter: 'be_tong' },
    furniture: {
      sofa: 'module_thap',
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
      plants: 'vua',
      art: 'truu_tuong',
      props: ['binh_gom', 'co_lau', 'bat_trang_tri', 'qua_cau', 'nen_thom'],
      propColors: ['#a5603f', '#cbbba6', '#6e5846', '#e6dfd3'],
    },
    layout: {
      density: 'it',
      notes: [
        'Ưu tiên bề mặt thô mộc, hạn chế kim loại bóng.',
        'Sử dụng đồ dáng thấp, góc bo mềm tự nhiên.',
        'Kết hợp cây cảnh mộc và mảng xanh chậu gốm thô gần góc đón nắng.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'hien-dai-go-sang-da-nang',
    name: 'Hiện đại gỗ sáng đa năng',
    desc: 'Trắng ấm, gỗ sồi sáng, vải xám nâu, điểm đen; đồ âm tường tiết kiệm diện tích kèm cây xanh.',
    colors: {
      wall: '#f1ede8',
      floor: '#e4d8c8',
      wood: '#cfa87c',
      sofa: '#8b827b',
      accent: '#2b2a2c',
      metal: '#3b3a39',
      counter: '#222123',
      tile: '#dde3dc',
    },
    materials: { floor: 'go_thang', wall: 'son_phang', fabric: 'vai_tron', counter: 'da_tron' },
    furniture: {
      sofa: 'chan_go',
      coffeeTable: 'vuong',
      tvUnit: 'treo_tuong',
      diningTable: 'chu_nhat',
      chair: 'go',
      bed: 'khung_go',
      wardrobe: 'canh_phang',
      kitchenCabinet: 'phang',
      lamp: 'thanh_ngang',
    },
    decor: {
      rug: 'tron_mau',
      curtain: 'vai_day',
      plants: 'vua',
      art: 'anh_khung',
      props: ['sach', 'binh_gom', 'nen_thom', 'khung_nho', 'dong_ho'],
      propColors: ['#2b2a2c', '#cfa87c', '#ece7df', '#7d8a7e'],
    },
    layout: {
      density: 'vua',
      notes: [
        'Dùng giường gấp âm tủ để ban ngày phòng ngủ thành phòng khách.',
        'Tủ kịch trần, xen kệ mở có đèn hắt để vừa cất đồ vừa trang trí.',
        'Bếp một dãy thẳng, tủ lạnh đặt trong khung gỗ ở cuối dãy.',
        'Bổ sung cây xanh nhỏ trên kệ mở LED và mảng xanh gọn ở ban công.',
      ],
    },
    suy_doan: [],
    can_bo_sung: [],
  },
  {
    id: 'hien-dai-am-lam-song',
    name: 'Hiện đại ấm lam sóng',
    desc: 'Gỗ óc chó nâu trầm, vách lam sóng trắng kem, đèn LED hắt khe, đá vân mây và điểm cam đất kèm mảng xanh trong nhà.',
    colors: {
      wall: '#ebe5dc',
      floor: '#8f6b4e',
      wood: '#694a34',
      sofa: '#a2968b',
      accent: '#b86743',
      metal: '#1f1e20',
      counter: '#272524',
      tile: '#bdb5a9',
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
      propColors: ['#b86743', '#dfd6ca', '#262425', '#7f8c74'],
    },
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
      layout: { density, notes },
      suy_doan,
      can_bo_sung,
    },
  };
}

export function loadSavedUserStyles(): Map<string, InteriorStyle> {
  const map = new Map<string, InteriorStyle>();
  try {
    const arr = JSON.parse(localStorage.getItem(STYLE_KEY) || '[]');
    if (Array.isArray(arr)) {
      arr.forEach((raw, i) => {
        const r = validateStyle(raw, i);
        if (r.ok) map.set(r.style.id, r.style);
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
  for (const [k, v] of fetched) map.set(k, v);
  for (const [k, v] of user) map.set(k, v);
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
