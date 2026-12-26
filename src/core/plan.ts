import type {
  FurnitureItem,
  FurnitureType,
  LevelPlan,
  Opening,
  Plan,
  Rect,
  Room,
  RoomFloor,
  RoomUse,
} from '../types/app';

export { sampleTownhouse3F } from './townhouse3f';

export const SLAB_THICK = 0.15;

export const USES: Record<RoomUse, [string, RoomFloor]> = {
  living: ['Phòng khách + ăn', 'wood'],
  bed: ['Phòng ngủ', 'wood'],
  work: ['Phòng làm việc', 'wood'],
  entry: ['Sảnh cửa vào', 'wood'],
  kitchen: ['Bếp', 'tile'],
  wc: ['WC', 'tile'],
  balcony: ['Ban công / lô gia', 'out'],
  hall: ['Hành lang / sảnh tầng', 'wood'],
};

export const FNAMES: Record<FurnitureType, [string, number, number]> = {
  sofa: ['Sofa', 2.1, 0.9],
  coffee: ['Bàn trà', 0.8, 0.8],
  tvunit: ['Kệ TV + TV', 1.5, 0.35],
  console: ['Bàn trang điểm / kệ', 1.6, 0.45],
  desk: ['Bàn làm việc', 1.2, 0.6],
  dining: ['Bàn ăn 4 ghế', 1.3, 1.4],
  bed: ['Giường', 1.7, 2.05],
  nightstand: ['Tab đầu giường', 0.35, 0.35],
  wardrobe: ['Tủ áo', 1.2, 0.55],
  shoecab: ['Tủ giày cao', 1.8, 0.45],
  bar: ['Bàn ăn sát tường 2 ghế', 1.2, 1.05],
  shelf: ['Kệ sách / tủ trang trí', 1, 0.35],
  fridge: ['Tủ lạnh', 0.8, 0.6],
  counter: ['Tủ bếp trên + dưới', 2.4, 0.6],
  sink: ['Chậu rửa bếp', 0.9, 0.46],
  stove: ['Bếp nấu', 0.6, 0.46],
  basin: ['Lavabo + gương', 0.7, 0.5],
  toilet: ['Bồn cầu', 0.45, 0.75],
  shower: ['Góc tắm kính', 0.9, 1.5],
  washer: ['Máy giặt', 0.6, 0.6],
  acunit: ['Cục nóng điều hòa', 0.8, 0.3],
  stair: ['Cầu thang lên tầng', 1.2, 2.8],
  rug: ['Thảm', 2, 1.6],
  plant: ['Cây xanh', 0.4, 0.4],
  pendant: ['Đèn thả', 0.6, 0.6],
  art: ['Tranh tường', 1.2, 0.05],
  curtain: ['Rèm cửa', 2.4, 0.12],
};

export const SOLID = new Set<FurnitureType>([
  'bar',
  'shelf',
  'sofa',
  'coffee',
  'tvunit',
  'console',
  'desk',
  'dining',
  'bed',
  'nightstand',
  'wardrobe',
  'shoecab',
  'fridge',
  'counter',
  'basin',
  'toilet',
  'washer',
  'acunit',
]);

export const FIXED = new Set<FurnitureType>([
  'counter',
  'fridge',
  'sink',
  'stove',
  'basin',
  'toilet',
  'shower',
  'washer',
  'acunit',
]);

export function useOf(r: Partial<Room>): RoomUse {
  if (r.use) return r.use;
  const n = (r.name || '').toLowerCase();
  if (/ngủ/.test(n)) return 'bed';
  if (/bếp/.test(n)) return 'kitchen';
  if (/wc|tắm|vệ sinh/.test(n)) return 'wc';
  if (/lô gia|ban công/.test(n)) return 'balcony';
  if (/cửa|sảnh/.test(n)) return 'entry';
  if (/làm việc|học/.test(n)) return 'work';
  if (/hành lang|thang/.test(n)) return 'hall';
  return 'living';
}

export function sampleC16(): Plan {
  const K = 0.005125;
  const X = (v: number) => +((v - 66) * K).toFixed(3);
  const Z = (v: number) => +((v - 39) * K).toFixed(3);
  const R = (a: number, b: number, c: number, d: number): Rect => ({
    x0: X(a),
    z0: Z(b),
    x1: X(c),
    z1: Z(d),
  });
  const O = (
    type: Opening['type'],
    a: number,
    b: number,
    c: number,
    d: number,
    extra?: Partial<Opening>,
  ): Opening => ({ type, ...R(a, b, c, d), ...extra });
  const F = (
    type: FurnitureType,
    a: number,
    b: number,
    c: number,
    d: number,
    rot = 0,
  ): FurnitureItem => {
    const w = (c - a) * K;
    const h = (d - b) * K;
    const s = rot % 180 !== 0;
    return {
      type,
      x: X((a + c) / 2),
      z: Z((b + d) / 2),
      w: +(s ? h : w).toFixed(3),
      d: +(s ? w : h).toFixed(3),
      rot,
    };
  };
  const Rm = (
    name: string,
    floor: RoomFloor,
    a: number,
    b: number,
    c: number,
    d: number,
    px: number,
    pz: number,
    lx: number,
    lz: number,
  ): Room => ({
    name,
    floor,
    use: useOf({ name }),
    ...R(a, b, c, d),
    view: [X(px), Z(pz), X(lx), Z(lz)],
  });

  return {
    name: 'C-16',
    ceil: 3,
    walls: [
      R(66, 39, 1170, 79),
      R(66, 39, 155, 390),
      R(66, 390, 105, 1600),
      R(66, 1600, 135, 1873),
      R(750, 79, 770, 1424),
      R(750, 1424, 789, 1834),
      R(770, 79, 954, 166),
      R(1130, 39, 1170, 1482),
      R(1130, 1482, 1173, 1873),
      R(770, 566, 1130, 585),
      R(105, 1210, 135, 1230),
      R(643, 1210, 750, 1230),
      R(770, 1424, 1130, 1464),
      R(135, 1834, 789, 1873),
    ],
    openings: [
      O('door', 545, 39, 740, 79, { closed: true }),
      O('slidedoor', 750, 660, 770, 878, { h: 2.55 }),
      O('door', 790, 566, 940, 585),
      O('fold', 135, 1210, 643, 1230),
      O('door', 808, 1424, 964, 1464),
      O('window', 200, 1834, 655, 1873),
      O('rail', 789, 1834, 1130, 1873),
    ],
    rooms: [
      Rm('Cửa vào', 'wood', 155, 79, 750, 330, 640, 200, 330, 900),
      Rm('Khách + ăn', 'wood', 105, 330, 750, 1210, 690, 620, 200, 1000),
      Rm('Phòng ngủ', 'wood', 105, 1230, 750, 1834, 610, 1265, 250, 1620),
      Rm('Bếp', 'tile', 770, 585, 1130, 1424, 850, 620, 1060, 1200),
      Rm('WC', 'tile', 770, 166, 1130, 566, 835, 500, 1060, 230),
      Rm('Lô gia', 'out', 789, 1464, 1130, 1834, 840, 1500, 1060, 1700),
    ],
    items: [
      F('shoecab', 157, 81, 520, 175),
      F('dining', 180, 332, 385, 605),
      F('sofa', 110, 712, 309, 1122, 90),
      F('rug', 260, 740, 640, 1100, 90),
      F('coffee', 368, 838, 523, 995),
      F('tvunit', 682, 915, 750, 1208, 270),
      F('pendant', 220, 408, 345, 528),
      F('art', 106, 760, 118, 1070, 90),
      F('plant', 120, 1135, 200, 1205),
      F('curtain', 190, 1808, 665, 1833, 180),
      F('bed', 137, 1374, 545, 1707, 90),
      F('nightstand', 137, 1303, 201, 1369, 90),
      F('nightstand', 137, 1712, 201, 1777, 90),
      F('art', 106, 1420, 118, 1660, 90),
      F('console', 665, 1232, 750, 1615, 270),
      F('wardrobe', 643, 1620, 750, 1832, 270),
      F('fridge', 1010, 590, 1130, 752, 270),
      F('counter', 1013, 754, 1130, 1423, 270),
      F('sink', 1028, 887, 1120, 1083, 270),
      F('stove', 1030, 1142, 1120, 1259, 270),
      F('basin', 797, 168, 927, 265),
      F('toilet', 978, 425, 1129, 530, 270),
      F('shower', 954, 80, 1129, 390),
      F('washer', 1000, 1527, 1120, 1634, 270),
      F('acunit', 1064, 1655, 1125, 1815, 270),
    ],
  };
}

export function clonePlan(p: Plan): Plan {
  return JSON.parse(JSON.stringify(p)) as Plan;
}

export const isMulti = (p?: Plan | null): boolean => Array.isArray(p?.levels) && (p?.levels?.length || 0) > 0;

export const levelsOf = (p: Plan): LevelPlan[] => (isMulti(p) ? p.levels! : [p]);

export const activeIdx = (p: Plan): number =>
  isMulti(p) ? Math.max(0, Math.min(p.levels!.length - 1, p.activeLevel || 0)) : 0;

export const curLevel = (p: Plan): LevelPlan => levelsOf(p)[activeIdx(p)];

export function levelFloorY(i: number, p: Plan): number {
  const ls = levelsOf(p);
  let y = 0;
  for (let k = 0; k < i; k++) y += (ls[k].ceil || 3) + SLAB_THICK;
  return y;
}

export function toMultiPlan(p: Plan): Plan {
  if (isMulti(p)) return p;
  return {
    name: p.name || 'Nhà',
    ceil: p.ceil || 3,
    walls: [],
    openings: [],
    rooms: [],
    items: [],
    activeLevel: 0,
    levels: [
      {
        id: 't1',
        name: 'Tầng 1',
        ceil: p.ceil || 3,
        walls: p.walls,
        openings: p.openings,
        rooms: p.rooms,
        items: p.items,
        base: p.base,
      },
    ],
  };
}

export const hit = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 - 0.005 && a.x1 > b.x0 + 0.005 && a.z0 < b.z1 - 0.005 && a.z1 > b.z0 + 0.005;

export const grow = (r: Rect, x: number, z = x): Rect => ({
  x0: r.x0 - x,
  x1: r.x1 + x,
  z0: r.z0 - z,
  z1: r.z1 + z,
});

export function foot(it: Pick<FurnitureItem, 'x' | 'z' | 'w' | 'd' | 'rot'>): Rect {
  const s = ((it.rot % 180) + 180) % 180 !== 0;
  const w = s ? it.d : it.w;
  const d = s ? it.w : it.d;
  return { x0: it.x - w / 2, x1: it.x + w / 2, z0: it.z - d / 2, z1: it.z + d / 2 };
}

export const rectOf = foot;

export const front = (it: Pick<FurnitureItem, 'rot'>): [number, number] => [
  Math.round(Math.sin((it.rot * Math.PI) / 180)),
  Math.round(Math.cos((it.rot * Math.PI) / 180)),
];

export const shift = (
  it: Pick<FurnitureItem, 'x' | 'z' | 'rot'>,
  f: number,
  t = 0,
): [number, number] => {
  const [fx, fz] = front(it);
  return [it.x + fx * f + fz * t, it.z + fz * f - fx * t];
};

export const inside = (r: Rect, x: number, z: number, p = 0.04): boolean =>
  x >= r.x0 - p && x <= r.x1 + p && z >= r.z0 - p && z <= r.z1 + p;

export function cut(walls: Rect[], openings: Opening[]): Rect[] {
  let out = walls.map((w) => ({ ...w }));
  for (const o of openings) {
    const next: Rect[] = [];
    for (const w of out) {
      const ix = Math.min(w.x1, o.x1) - Math.max(w.x0, o.x0);
      const iz = Math.min(w.z1, o.z1) - Math.max(w.z0, o.z0);
      if (ix <= 0.005 || iz <= 0.005) {
        next.push(w);
        continue;
      }
      if (o.x1 - o.x0 >= o.z1 - o.z0) {
        if (o.x0 - w.x0 > 0.01) next.push({ ...w, x1: o.x0 });
        if (w.x1 - o.x1 > 0.01) next.push({ ...w, x0: o.x1 });
      } else {
        if (o.z0 - w.z0 > 0.01) next.push({ ...w, z1: o.z0 });
        if (w.z1 - o.z1 > 0.01) next.push({ ...w, z0: o.z1 });
      }
    }
    out = next;
  }
  return out;
}

export function subtractRects(rects: Rect[], holes: Rect[]): Rect[] {
  let out = rects.map((r) => ({ ...r }));
  for (const h of holes) {
    const next: Rect[] = [];
    for (const r of out) {
      const ix0 = Math.max(r.x0, h.x0);
      const ix1 = Math.min(r.x1, h.x1);
      const iz0 = Math.max(r.z0, h.z0);
      const iz1 = Math.min(r.z1, h.z1);
      if (ix1 - ix0 <= 0.01 || iz1 - iz0 <= 0.01) {
        next.push(r);
        continue;
      }
      if (ix0 - r.x0 > 0.01) next.push({ x0: r.x0, z0: r.z0, x1: ix0, z1: r.z1 });
      if (r.x1 - ix1 > 0.01) next.push({ x0: ix1, z0: r.z0, x1: r.x1, z1: r.z1 });
      if (iz0 - r.z0 > 0.01) next.push({ x0: ix0, z0: r.z0, x1: ix1, z1: iz0 });
      if (r.z1 - iz1 > 0.01) next.push({ x0: ix0, z0: iz1, x1: ix1, z1: r.z1 });
    }
    out = next;
  }
  return out;
}

export function bounds(p: Plan, lv?: LevelPlan): Rect {
  const a = lv
    ? [...lv.walls, ...lv.openings, ...lv.rooms]
    : levelsOf(p).flatMap((l) => [...l.walls, ...l.openings, ...l.rooms]);
  if (!a.length) return { x0: 0, z0: 0, x1: 6, z1: 8 };
  return {
    x0: Math.min(...a.map((r) => r.x0)),
    z0: Math.min(...a.map((r) => r.z0)),
    x1: Math.max(...a.map((r) => r.x1)),
    z1: Math.max(...a.map((r) => r.z1)),
  };
}

/**
 * Returns the upper-floor exit edge ('t' | 'b' | 'l' | 'r') matching stair geometry
 * so the safety guardrail leaves an open landing for walking on/off the stair.
 */
export function stairExitEdges(it: FurnitureItem): Set<'t' | 'b' | 'l' | 'r'> {
  const dir = it.dir || 'straight';
  const rot = ((it.rot % 360) + 360) % 360;
  // Local exit side: straight exits +Z (b), L exits +X (r), U exits -Z (t)
  const localEdge = dir === 'u' ? 't' : dir === 'l' ? 'r' : 'b';
  const order: ('b' | 'r' | 't' | 'l')[] = ['b', 'r', 't', 'l'];
  const steps = Math.round(rot / 90) % 4;
  const idx = order.indexOf(localEdge);
  const open = new Set<'t' | 'b' | 'l' | 'r'>();
  open.add(order[(idx + steps) % 4]);
  return open;
}

export function stairProgress(it: FurnitureItem, x: number, z: number): number | null {
  const dx = x - it.x;
  const dz = z - it.z;
  const th = (-it.rot * Math.PI) / 180;
  const lx = dx * Math.cos(th) - dz * Math.sin(th);
  const lz = dx * Math.sin(th) + dz * Math.cos(th);
  if (Math.abs(lx) > it.w / 2 || Math.abs(lz) > it.d / 2) return null;
  const u = lx / (it.w / 2); // -1 .. +1
  const v = lz / (it.d / 2); // -1 .. +1
  if (it.dir === 'u') {
    // First flight goes down -X side from -Z (0) to +Z (0.45), landing at +Z (0.5), return flight goes up +X side to -Z (1)
    if (lz > it.d * 0.22) return 0.5;
    if (lx < 0) return Math.max(0, Math.min(1, ((lz + it.d / 2) / (it.d * 0.72)) * 0.48));
    return Math.max(0, Math.min(1, 0.52 + ((it.d * 0.22 - lz) / (it.d * 0.72)) * 0.48));
  }
  if (it.dir === 'l') {
    // First flight along -Z..0 on left half, landing at corner (-X, +Z), second flight along 0..+X on bottom half
    if (lz < 0) return Math.max(0, Math.min(1, ((lz + it.d / 2) / (it.d / 2)) * 0.45));
    if (lx < 0) return 0.5;
    return Math.max(0, Math.min(1, 0.55 + (lx / (it.w / 2)) * 0.45));
  }
  return Math.max(0, Math.min(1, (v + 1) / 2));
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRect = (r: unknown): r is Rect =>
  !!r &&
  typeof r === 'object' &&
  isNum((r as Rect).x0) &&
  isNum((r as Rect).z0) &&
  isNum((r as Rect).x1) &&
  isNum((r as Rect).z1);

const validLevel = (l: unknown): l is LevelPlan => {
  if (!l || typeof l !== 'object') return false;
  const lv = l as LevelPlan;
  return (
    isNum(lv.ceil) &&
    Array.isArray(lv.walls) &&
    lv.walls.every(isRect) &&
    Array.isArray(lv.openings) &&
    lv.openings.every(isRect) &&
    Array.isArray(lv.rooms) &&
    lv.rooms.every(isRect) &&
    Array.isArray(lv.items) &&
    lv.items.every(
      (i) =>
        i &&
        Object.prototype.hasOwnProperty.call(FNAMES, i.type) &&
        [i.x, i.z, i.w, i.d, i.rot].every(isNum),
    )
  );
};

export function validPlan(p: unknown): p is Plan {
  if (!p || typeof p !== 'object') return false;
  const pl = p as Plan;
  if (Array.isArray(pl.levels) && pl.levels.length > 0) {
    return pl.levels.every(validLevel);
  }
  return validLevel(pl);
}
