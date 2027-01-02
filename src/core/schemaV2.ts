import type {
  EquipmentItem,
  EquipmentType,
  ExtraProp,
  ExtraPropType,
  FurnitureType,
  LevelPlan,
  OpeningDir,
  OpeningHinge,
  OpeningKind,
  OpeningType,
  Plan,
  Rect,
  RoofSlab,
  RoofType,
  RoomFloor,
  RoomUse,
  StairDir,
  StairSpec,
  VoidKind,
  VoidOpening,
} from '../types/app';

export const SCHEMA_V2 = 'canho3d/2' as const;
export const SCHEMA_V1 = 'canho3d/1' as const;
export const DEFAULT_SLAB_THICK = 0.15;
export const MAX_RISER_HEIGHT = 0.19;

const OPENING_TYPES = new Set<OpeningType>(['door', 'slidedoor', 'window', 'rail', 'fold']);
const OPENING_KINDS = new Set<OpeningKind>(['rolling', 'swing', 'slide', 'fold']);
const OPENING_HINGES = new Set<OpeningHinge>(['x0', 'x1', 'z0', 'z1']);
const OPENING_DIRS = new Set<OpeningDir>(['x+', 'x-', 'z+', 'z-']);
const EQUIPMENT_TYPES = new Set<EquipmentType>(['indoor_ac', 'shaft', 'other']);
const ROOM_USES = new Set<RoomUse>(['living', 'bed', 'work', 'entry', 'kitchen', 'wc', 'balcony', 'hall']);
const ROOM_FLOORS = new Set<RoomFloor>(['wood', 'tile', 'out']);
const STAIR_DIRS = new Set<StairDir>(['straight', 'l', 'u']);
const VOID_KINDS = new Set<VoidKind>(['skylight', 'stair', 'atrium']);
const ROOF_TYPES = new Set<RoofType>(['concrete', 'louver', 'glass', 'metal']);
const EXTRA_TYPES = new Set<ExtraPropType>(['car', 'drying_rack', 'chair']);
const FURNITURE_TYPES = new Set<FurnitureType>([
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
  'bar',
  'shelf',
  'fridge',
  'counter',
  'sink',
  'stove',
  'basin',
  'toilet',
  'shower',
  'washer',
  'acunit',
  'stair',
  'rug',
  'plant',
  'pendant',
  'art',
  'curtain',
]);

export type IssueSeverity = 'error' | 'warning';

export interface SchemaIssue {
  path: string;
  message: string;
  severity: IssueSeverity;
  levelId?: string;
}

export interface SchemaValidationResult {
  ok: boolean;
  schema: 'canho3d/2' | 'canho3d/1' | 'unknown';
  errors: SchemaIssue[];
  warnings: SchemaIssue[];
}

export interface PlanV2Summary {
  schema: 'canho3d/2' | 'canho3d/1';
  levelCount: number;
  wallCount: number;
  openingCount: number;
  roomCount: number;
  itemCount: number;
  columnCount: number;
  voidCount: number;
  roofCount: number;
  extraCount: number;
  equipmentCount: number;
  stairCount: number;
  assumptionCount: number;
  conflictCount: number;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPosNum = (v: unknown): v is number => isNum(v) && v > 0;
const isNonEmptyStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function checkRect(
  r: unknown,
  path: string,
  errors: SchemaIssue[],
  requirePositiveSize: boolean,
  levelId?: string,
): boolean {
  if (!isObj(r)) {
    errors.push({ path, message: 'phải là đối tượng hình chữ nhật {x0, z0, x1, z1}', severity: 'error', levelId });
    return false;
  }
  let valid = true;
  for (const key of ['x0', 'z0', 'x1', 'z1'] as const) {
    if (!isNum(r[key])) {
      errors.push({ path: `${path}.${key}`, message: 'phải là số hữu hạn (mét)', severity: 'error', levelId });
      valid = false;
    }
  }
  if (valid && requirePositiveSize) {
    if ((r.x1 as number) <= (r.x0 as number)) {
      errors.push({ path: `${path}.x1`, message: 'phải lớn hơn x0', severity: 'error', levelId });
      valid = false;
    }
    if ((r.z1 as number) <= (r.z0 as number)) {
      errors.push({ path: `${path}.z1`, message: 'phải lớn hơn z0', severity: 'error', levelId });
      valid = false;
    }
  }
  return valid;
}

function checkOpening(
  o: unknown,
  path: string,
  errors: SchemaIssue[],
  isV2: boolean,
  levelId?: string,
): void {
  if (!checkRect(o, path, errors, isV2, levelId)) return;
  const obj = o as Record<string, unknown>;
  if (!isNonEmptyStr(obj.type) || !OPENING_TYPES.has(obj.type as OpeningType)) {
    errors.push({
      path: `${path}.type`,
      message: `loại cửa không hợp lệ (${String(obj.type)}); chấp nhận: ${[...OPENING_TYPES].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (obj.kind !== undefined && (!isNonEmptyStr(obj.kind) || !OPENING_KINDS.has(obj.kind as OpeningKind))) {
    errors.push({
      path: `${path}.kind`,
      message: `kiểu cửa không hợp lệ (${String(obj.kind)}); chấp nhận: ${[...OPENING_KINDS].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (obj.h !== undefined && !isPosNum(obj.h)) {
    errors.push({ path: `${path}.h`, message: 'chiều cao cửa phải > 0', severity: 'error', levelId });
  }
  if (obj.sill !== undefined && (!isNum(obj.sill) || obj.sill < 0)) {
    errors.push({ path: `${path}.sill`, message: 'cao độ bậu cửa (sill) phải >= 0', severity: 'error', levelId });
  }
  if (obj.head !== undefined && !isPosNum(obj.head)) {
    errors.push({ path: `${path}.head`, message: 'cao độ đỉnh cửa (head) phải > 0', severity: 'error', levelId });
  }
  if (isNum(obj.sill) && isNum(obj.head) && obj.head <= obj.sill) {
    errors.push({ path: `${path}.head`, message: 'phải lớn hơn sill', severity: 'error', levelId });
  }
  if (obj.closed !== undefined && typeof obj.closed !== 'boolean') {
    errors.push({ path: `${path}.closed`, message: 'phải là boolean (true/false)', severity: 'error', levelId });
  }
  if (obj.main !== undefined && typeof obj.main !== 'boolean') {
    errors.push({ path: `${path}.main`, message: 'phải là boolean (true/false)', severity: 'error', levelId });
  }
  if (obj.swing !== undefined && !isNum(obj.swing)) {
    errors.push({ path: `${path}.swing`, message: 'phải là số hữu hạn', severity: 'error', levelId });
  }
  if (obj.id !== undefined && typeof obj.id !== 'string') {
    errors.push({ path: `${path}.id`, message: 'phải là chuỗi ký tự', severity: 'error', levelId });
  }
  if (obj.desc !== undefined && typeof obj.desc !== 'string') {
    errors.push({ path: `${path}.desc`, message: 'phải là chuỗi ký tự', severity: 'error', levelId });
  }
  if (obj.leaves !== undefined) {
    if (!isNum(obj.leaves) || !Number.isInteger(obj.leaves) || obj.leaves < 1) {
      errors.push({ path: `${path}.leaves`, message: 'số cánh (leaves) phải là số nguyên >= 1', severity: 'error', levelId });
    }
  }
  const hor = (obj.x1 as number) - (obj.x0 as number) >= (obj.z1 as number) - (obj.z0 as number);
  if (obj.hinge !== undefined) {
    if (!isNonEmptyStr(obj.hinge) || !OPENING_HINGES.has(obj.hinge as OpeningHinge)) {
      errors.push({
        path: `${path}.hinge`,
        message: `giá trị hinge không hợp lệ (${String(obj.hinge)}); chấp nhận: x0, x1, z0, z1`,
        severity: 'error',
        levelId,
      });
    } else {
      const hAxisX = obj.hinge === 'x0' || obj.hinge === 'x1';
      if (hor && !hAxisX) {
        errors.push({
          path: `${path}.hinge`,
          message: `cửa nằm ngang (trục x) nên hinge phải là "x0" hoặc "x1", đang nhận "${obj.hinge}"`,
          severity: 'error',
          levelId,
        });
      } else if (!hor && hAxisX) {
        errors.push({
          path: `${path}.hinge`,
          message: `cửa nằm dọc (trục z) nên hinge phải là "z0" hoặc "z1", đang nhận "${obj.hinge}"`,
          severity: 'error',
          levelId,
        });
      }
    }
  }
  if (obj.opensTo !== undefined) {
    if (!isNonEmptyStr(obj.opensTo) || !OPENING_DIRS.has(obj.opensTo as OpeningDir)) {
      errors.push({
        path: `${path}.opensTo`,
        message: `giá trị opensTo không hợp lệ (${String(obj.opensTo)}); chấp nhận: x+, x-, z+, z-`,
        severity: 'error',
        levelId,
      });
    } else {
      const dAxisX = obj.opensTo === 'x+' || obj.opensTo === 'x-';
      if (obj.type === 'slidedoor') {
        if (hor && !dAxisX) {
          errors.push({
            path: `${path}.opensTo`,
            message: `cửa lùa ngang trượt theo trục x ("x+"/"x-"), đang nhận "${obj.opensTo}"`,
            severity: 'error',
            levelId,
          });
        } else if (!hor && dAxisX) {
          errors.push({
            path: `${path}.opensTo`,
            message: `cửa lùa dọc trượt theo trục z ("z+"/"z-"), đang nhận "${obj.opensTo}"`,
            severity: 'error',
            levelId,
          });
        }
      } else if (obj.type === 'door' || obj.type === 'fold') {
        if (hor && dAxisX) {
          errors.push({
            path: `${path}.opensTo`,
            message: `cửa trên tường ngang phải mở/gập theo trục z ("z+"/"z-"), đang nhận "${obj.opensTo}"`,
            severity: 'error',
            levelId,
          });
        } else if (!hor && !dAxisX) {
          errors.push({
            path: `${path}.opensTo`,
            message: `cửa trên tường dọc phải mở/gập theo trục x ("x+"/"x-"), đang nhận "${obj.opensTo}"`,
            severity: 'error',
            levelId,
          });
        }
      }
    }
  }
  if (obj.face !== undefined) {
    if (!isNonEmptyStr(obj.face) || !OPENING_DIRS.has(obj.face as OpeningDir)) {
      errors.push({
        path: `${path}.face`,
        message: `giá trị face không hợp lệ (${String(obj.face)}); chấp nhận: x+, x-, z+, z-`,
        severity: 'error',
        levelId,
      });
    } else {
      const fAxisX = obj.face === 'x+' || obj.face === 'x-';
      if (hor && fAxisX) {
        errors.push({
          path: `${path}.face`,
          message: `cửa nằm ngang nên face (mặt tường treo ray) phải là "z+" hoặc "z-", đang nhận "${obj.face}"`,
          severity: 'error',
          levelId,
        });
      } else if (!hor && !fAxisX) {
        errors.push({
          path: `${path}.face`,
          message: `cửa nằm dọc nên face (mặt tường treo ray) phải là "x+" hoặc "x-", đang nhận "${obj.face}"`,
          severity: 'error',
          levelId,
        });
      }
    }
  }
  if (obj.openAngle !== undefined) {
    if (!isNum(obj.openAngle) || obj.openAngle < 0 || obj.openAngle > 180) {
      errors.push({
        path: `${path}.openAngle`,
        message: `góc mở cửa (openAngle) phải là số trong khoảng 0..180°, đang nhận ${String(obj.openAngle)}`,
        severity: 'error',
        levelId,
      });
    }
  }
}

function checkRoom(
  r: unknown,
  path: string,
  errors: SchemaIssue[],
  isV2: boolean,
  levelId?: string,
): void {
  if (!checkRect(r, path, errors, isV2, levelId)) return;
  const obj = r as Record<string, unknown>;
  if (isV2 && !isNonEmptyStr(obj.name)) {
    errors.push({ path: `${path}.name`, message: 'thiếu tên phòng', severity: 'error', levelId });
  } else if (obj.name !== undefined && typeof obj.name !== 'string') {
    errors.push({ path: `${path}.name`, message: 'tên phòng phải là chuỗi', severity: 'error', levelId });
  }
  if (obj.use !== undefined && (!isNonEmptyStr(obj.use) || !ROOM_USES.has(obj.use as RoomUse))) {
    errors.push({
      path: `${path}.use`,
      message: `công năng phòng không hợp lệ (${String(obj.use)}); chấp nhận: ${[...ROOM_USES].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (isV2 && (!isNonEmptyStr(obj.floor) || !ROOM_FLOORS.has(obj.floor as RoomFloor))) {
    errors.push({
      path: `${path}.floor`,
      message: `vật liệu sàn không hợp lệ (${String(obj.floor)}); chấp nhận: ${[...ROOM_FLOORS].join(', ')}`,
      severity: 'error',
      levelId,
    });
  } else if (obj.floor !== undefined && (!isNonEmptyStr(obj.floor) || !ROOM_FLOORS.has(obj.floor as RoomFloor))) {
    errors.push({
      path: `${path}.floor`,
      message: `vật liệu sàn không hợp lệ (${String(obj.floor)})`,
      severity: 'error',
      levelId,
    });
  }
  if (obj.view !== undefined) {
    if (!Array.isArray(obj.view) || obj.view.length !== 4 || !obj.view.every(isNum)) {
      errors.push({
        path: `${path}.view`,
        message: 'phải là mảng 4 số [px, pz, lx, lz]',
        severity: 'error',
        levelId,
      });
    }
  }
}

function checkItem(
  it: unknown,
  path: string,
  errors: SchemaIssue[],
  isV2: boolean,
  levelId?: string,
): void {
  if (!isObj(it)) {
    errors.push({ path, message: 'phải là đối tượng vật dụng', severity: 'error', levelId });
    return;
  }
  if (!isNonEmptyStr(it.type) || !FURNITURE_TYPES.has(it.type as FurnitureType)) {
    errors.push({
      path: `${path}.type`,
      message: `loại vật dụng không hợp lệ (${String(it.type)})`,
      severity: 'error',
      levelId,
    });
  }
  for (const key of ['x', 'z', 'w', 'd', 'rot'] as const) {
    if (!isNum(it[key])) {
      errors.push({ path: `${path}.${key}`, message: 'phải là số hữu hạn', severity: 'error', levelId });
    }
  }
  if (isV2) {
    if (isNum(it.w) && it.w <= 0) {
      errors.push({ path: `${path}.w`, message: 'chiều rộng (w) phải > 0', severity: 'error', levelId });
    }
    if (isNum(it.d) && it.d <= 0) {
      errors.push({ path: `${path}.d`, message: 'chiều sâu (d) phải > 0', severity: 'error', levelId });
    }
  }
  if (it.dir !== undefined && (!isNonEmptyStr(it.dir) || !STAIR_DIRS.has(it.dir as StairDir))) {
    errors.push({
      path: `${path}.dir`,
      message: `kiểu thang không hợp lệ (${String(it.dir)}); chấp nhận: straight, l, u`,
      severity: 'error',
      levelId,
    });
  }
  if (it.fixed !== undefined && typeof it.fixed !== 'boolean') {
    errors.push({ path: `${path}.fixed`, message: 'phải là boolean (true/false)', severity: 'error', levelId });
  }
}

function checkVoid(v: unknown, path: string, errors: SchemaIssue[], levelId?: string): void {
  if (!checkRect(v, path, errors, true, levelId)) return;
  const obj = v as Record<string, unknown>;
  if (!isNonEmptyStr(obj.kind) || !VOID_KINDS.has(obj.kind as VoidKind)) {
    errors.push({
      path: `${path}.kind`,
      message: `loại ô khoét không hợp lệ (${String(obj.kind)}); chấp nhận: ${[...VOID_KINDS].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
}

function checkRoof(r: unknown, path: string, errors: SchemaIssue[], levelId?: string): void {
  if (!checkRect(r, path, errors, true, levelId)) return;
  const obj = r as Record<string, unknown>;
  if (!isNonEmptyStr(obj.type) || !ROOF_TYPES.has(obj.type as RoofType)) {
    errors.push({
      path: `${path}.type`,
      message: `loại mái không hợp lệ (${String(obj.type)}); chấp nhận: ${[...ROOF_TYPES].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (!isNum(obj.elevation)) {
    errors.push({ path: `${path}.elevation`, message: 'cao độ mái (elevation) phải là số hữu hạn', severity: 'error', levelId });
  }
}

function checkExtra(e: unknown, path: string, errors: SchemaIssue[], levelId?: string): void {
  if (!isObj(e)) {
    errors.push({ path, message: 'phải là đối tượng vật thể phụ (extras)', severity: 'error', levelId });
    return;
  }
  if (!isNonEmptyStr(e.type) || !EXTRA_TYPES.has(e.type as ExtraPropType)) {
    errors.push({
      path: `${path}.type`,
      message: `loại extras không hợp lệ (${String(e.type)}); chấp nhận: ${[...EXTRA_TYPES].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (e.model !== undefined && typeof e.model !== 'string') {
    errors.push({ path: `${path}.model`, message: 'phải là chuỗi tên mẫu', severity: 'error', levelId });
  }
  for (const key of ['x', 'z', 'w', 'd', 'rot'] as const) {
    if (!isNum(e[key])) {
      errors.push({ path: `${path}.${key}`, message: 'phải là số hữu hạn', severity: 'error', levelId });
    }
  }
  if (isNum(e.w) && e.w <= 0) {
    errors.push({ path: `${path}.w`, message: 'chiều rộng (w) phải > 0', severity: 'error', levelId });
  }
  if (isNum(e.d) && e.d <= 0) {
    errors.push({ path: `${path}.d`, message: 'chiều sâu (d) phải > 0', severity: 'error', levelId });
  }
  if (e.h !== undefined && !isPosNum(e.h)) {
    errors.push({ path: `${path}.h`, message: 'chiều cao (h) phải > 0', severity: 'error', levelId });
  }
}

function checkEquipment(eq: unknown, path: string, errors: SchemaIssue[], levelId?: string): void {
  if (!checkRect(eq, path, errors, true, levelId)) return;
  const obj = eq as Record<string, unknown>;
  if (!isNonEmptyStr(obj.type) || !EQUIPMENT_TYPES.has(obj.type as EquipmentType)) {
    errors.push({
      path: `${path}.type`,
      message: `loại thiết bị không hợp lệ (${String(obj.type)}); chấp nhận: ${[...EQUIPMENT_TYPES].join(', ')}`,
      severity: 'error',
      levelId,
    });
  }
  if (!isNonEmptyStr(obj.name)) {
    errors.push({ path: `${path}.name`, message: 'thiếu tên thiết bị (name)', severity: 'error', levelId });
  }
  if (!isNum(obj.elevation) || obj.elevation < 0) {
    errors.push({ path: `${path}.elevation`, message: 'cao độ đáy thiết bị (elevation) phải là số >= 0', severity: 'error', levelId });
  }
  if (obj.h !== undefined && !isPosNum(obj.h)) {
    errors.push({ path: `${path}.h`, message: 'chiều cao thiết bị (h) phải > 0', severity: 'error', levelId });
  }
}

function checkLevel(
  lv: unknown,
  path: string,
  isV2: boolean,
  errors: SchemaIssue[],
  warnings: SchemaIssue[],
): { id?: string; elevation?: number; floorHeight?: number; ceil?: number } {
  if (!isObj(lv)) {
    errors.push({ path, message: 'phải là đối tượng tầng', severity: 'error' });
    return {};
  }
  const levelId = isNonEmptyStr(lv.id) ? lv.id : undefined;

  if (isV2) {
    if (!levelId) {
      errors.push({ path: `${path}.id`, message: 'thiếu mã tầng (id)', severity: 'error' });
    }
    if (!isNonEmptyStr(lv.name)) {
      errors.push({ path: `${path}.name`, message: 'thiếu tên tầng (name)', severity: 'error', levelId });
    }
    if (!isNum(lv.elevation)) {
      errors.push({ path: `${path}.elevation`, message: 'thiếu hoặc sai cao độ sàn (elevation)', severity: 'error', levelId });
    }
    if (!isPosNum(lv.floorHeight)) {
      errors.push({ path: `${path}.floorHeight`, message: 'chiều cao tầng (floorHeight) phải > 0', severity: 'error', levelId });
    }
  }

  if (!isPosNum(lv.ceil)) {
    errors.push({ path: `${path}.ceil`, message: 'chiều cao trần (ceil) phải > 0', severity: 'error', levelId });
  } else if (isPosNum(lv.floorHeight) && lv.floorHeight < lv.ceil) {
    warnings.push({
      path: `${path}.floorHeight`,
      message: `chiều cao tầng (${lv.floorHeight} m) nhỏ hơn chiều cao trần (${lv.ceil} m)`,
      severity: 'warning',
      levelId,
    });
  }

  if (!Array.isArray(lv.walls)) {
    errors.push({ path: `${path}.walls`, message: 'phải là mảng các tường', severity: 'error', levelId });
  } else {
    lv.walls.forEach((w, i) => checkRect(w, `${path}.walls[${i}]`, errors, isV2, levelId));
  }

  if (!Array.isArray(lv.openings)) {
    errors.push({ path: `${path}.openings`, message: 'phải là mảng cửa/cửa sổ/lan can', severity: 'error', levelId });
  } else {
    lv.openings.forEach((o, i) => checkOpening(o, `${path}.openings[${i}]`, errors, isV2, levelId));
  }

  if (!Array.isArray(lv.rooms)) {
    errors.push({ path: `${path}.rooms`, message: 'phải là mảng các phòng', severity: 'error', levelId });
  } else {
    lv.rooms.forEach((r, i) => checkRoom(r, `${path}.rooms[${i}]`, errors, isV2, levelId));
  }

  if (!Array.isArray(lv.items)) {
    errors.push({ path: `${path}.items`, message: 'phải là mảng vật dụng', severity: 'error', levelId });
  } else {
    lv.items.forEach((it, i) => checkItem(it, `${path}.items[${i}]`, errors, isV2, levelId));
  }

  if (lv.columns !== undefined) {
    if (!Array.isArray(lv.columns)) {
      errors.push({ path: `${path}.columns`, message: 'phải là mảng cột', severity: 'error', levelId });
    } else {
      lv.columns.forEach((c, i) => checkRect(c, `${path}.columns[${i}]`, errors, true, levelId));
    }
  } else if (isV2) {
    warnings.push({ path: `${path}.columns`, message: 'thiếu trường columns (sẽ mặc định là [])', severity: 'warning', levelId });
  }

  if (lv.voids !== undefined) {
    if (!Array.isArray(lv.voids)) {
      errors.push({ path: `${path}.voids`, message: 'phải là mảng ô khoét sàn (voids)', severity: 'error', levelId });
    } else {
      lv.voids.forEach((v, i) => checkVoid(v, `${path}.voids[${i}]`, errors, levelId));
    }
  } else if (isV2) {
    warnings.push({ path: `${path}.voids`, message: 'thiếu trường voids (sẽ mặc định là [])', severity: 'warning', levelId });
  }

  if (lv.roofs !== undefined) {
    if (!Array.isArray(lv.roofs)) {
      errors.push({ path: `${path}.roofs`, message: 'phải là mảng mái (roofs)', severity: 'error', levelId });
    } else {
      lv.roofs.forEach((r, i) => checkRoof(r, `${path}.roofs[${i}]`, errors, levelId));
    }
  } else if (isV2) {
    warnings.push({ path: `${path}.roofs`, message: 'thiếu trường roofs (sẽ mặc định là [])', severity: 'warning', levelId });
  }

  if (lv.extras !== undefined) {
    if (!Array.isArray(lv.extras)) {
      errors.push({ path: `${path}.extras`, message: 'phải là mảng vật thể phụ (extras)', severity: 'error', levelId });
    } else {
      lv.extras.forEach((e, i) => checkExtra(e, `${path}.extras[${i}]`, errors, levelId));
    }
  } else if (isV2) {
    warnings.push({ path: `${path}.extras`, message: 'thiếu trường extras (sẽ mặc định là [])', severity: 'warning', levelId });
  }

  if (lv.equipment !== undefined) {
    if (!Array.isArray(lv.equipment)) {
      errors.push({ path: `${path}.equipment`, message: 'phải là mảng thiết bị kỹ thuật (equipment)', severity: 'error', levelId });
    } else {
      lv.equipment.forEach((eq, i) => checkEquipment(eq, `${path}.equipment[${i}]`, errors, levelId));
    }
  }

  return {
    id: levelId,
    elevation: isNum(lv.elevation) ? lv.elevation : undefined,
    floorHeight: isPosNum(lv.floorHeight) ? lv.floorHeight : undefined,
    ceil: isPosNum(lv.ceil) ? lv.ceil : undefined,
  };
}

function checkStairs(
  stairs: unknown,
  levelMeta: Map<string, { elevation?: number; floorHeight?: number }>,
  errors: SchemaIssue[],
  warnings: SchemaIssue[],
): void {
  if (!Array.isArray(stairs)) {
    errors.push({ path: 'stairs', message: 'phải là mảng các cầu thang (stairs[])', severity: 'error' });
    return;
  }
  const seenIds = new Set<string>();
  stairs.forEach((st, i) => {
    const path = `stairs[${i}]`;
    if (!isObj(st)) {
      errors.push({ path, message: 'phải là đối tượng cầu thang', severity: 'error' });
      return;
    }
    if (!isNonEmptyStr(st.id)) {
      errors.push({ path: `${path}.id`, message: 'thiếu mã cầu thang (id)', severity: 'error' });
    } else if (seenIds.has(st.id)) {
      errors.push({ path: `${path}.id`, message: `mã cầu thang bị trùng: "${st.id}"`, severity: 'error' });
    } else {
      seenIds.add(st.id);
    }

    const from = isNonEmptyStr(st.from) ? st.from : undefined;
    const to = isNonEmptyStr(st.to) ? st.to : undefined;
    if (!from) {
      errors.push({ path: `${path}.from`, message: 'thiếu tầng bắt đầu (from)', severity: 'error' });
    } else if (!levelMeta.has(from)) {
      errors.push({ path: `${path}.from`, message: `không tìm thấy tầng "${from}" trong levels[]`, severity: 'error' });
    }
    if (!to) {
      errors.push({ path: `${path}.to`, message: 'thiếu tầng kết thúc (to)', severity: 'error' });
    } else if (!levelMeta.has(to)) {
      errors.push({ path: `${path}.to`, message: `không tìm thấy tầng "${to}" trong levels[]`, severity: 'error' });
    }
    if (from && to && from === to) {
      errors.push({ path: `${path}.to`, message: 'tầng kết thúc phải khác tầng bắt đầu', severity: 'error' });
    }

    if (!isPosNum(st.rise)) {
      errors.push({ path: `${path}.rise`, message: 'độ chênh cao (rise) phải > 0', severity: 'error' });
    } else if (from && to && levelMeta.has(from) && levelMeta.has(to)) {
      const fMeta = levelMeta.get(from)!;
      const tMeta = levelMeta.get(to)!;
      if (isNum(fMeta.elevation) && isNum(tMeta.elevation)) {
        const diff = tMeta.elevation - fMeta.elevation;
        if (Math.abs(diff - st.rise) > 0.05) {
          warnings.push({
            path: `${path}.rise`,
            message: `rise (${st.rise} m) lệch với chênh cao độ ${from}→${to} (${diff.toFixed(2)} m)`,
            severity: 'warning',
            levelId: from,
          });
        }
      }
    }

    if (!isPosNum(st.width)) {
      errors.push({ path: `${path}.width`, message: 'bề rộng vế thang (width) phải > 0', severity: 'error' });
    }

    if (st.risersOnDrawing !== undefined && st.risersOnDrawing !== null) {
      if (!isNum(st.risersOnDrawing) || !Number.isInteger(st.risersOnDrawing) || st.risersOnDrawing < 2) {
        errors.push({
          path: `${path}.risersOnDrawing`,
          message: 'số bậc trên bản vẽ phải là số nguyên >= 2 hoặc null',
          severity: 'error',
        });
      } else if (isPosNum(st.rise)) {
        const riserH = st.rise / st.risersOnDrawing;
        if (riserH > MAX_RISER_HEIGHT) {
          warnings.push({
            path: `${path}.risersOnDrawing`,
            message: `${st.risersOnDrawing} bậc cho cao độ ${st.rise} m = ${(riserH * 1000).toFixed(0)} mm/bậc (> 190 mm)`,
            severity: 'warning',
            levelId: from,
          });
        }
      }
    }

    if (!Array.isArray(st.path) || st.path.length < 2) {
      errors.push({ path: `${path}.path`, message: 'đường dẫn thang (path) phải có ít nhất 2 điểm [x, z]', severity: 'error' });
    } else {
      const pathArr = st.path;
      pathArr.forEach((pt, pi) => {
        if (!Array.isArray(pt) || pt.length !== 2 || !isNum(pt[0]) || !isNum(pt[1])) {
          errors.push({ path: `${path}.path[${pi}]`, message: 'điểm phải là cặp số [x, z]', severity: 'error' });
        } else if (pi > 0) {
          const prev = pathArr[pi - 1];
          if (Array.isArray(prev) && isNum(prev[0]) && isNum(prev[1])) {
            const segLen = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
            if (segLen < 0.01) {
              warnings.push({
                path: `${path}.path[${pi}]`,
                message: 'điểm trùng với điểm liền trước',
                severity: 'warning',
                levelId: from,
              });
            }
          }
        }
      });
    }

    if (st.winders !== undefined) {
      if (!isNum(st.winders) || !Number.isInteger(st.winders) || st.winders < 1) {
        errors.push({ path: `${path}.winders`, message: 'số bậc xoay (winders) phải là số nguyên >= 1', severity: 'error', levelId: from });
      }
    }
    if (st.tread !== undefined && !isPosNum(st.tread)) {
      errors.push({ path: `${path}.tread`, message: 'mặt bậc (tread) phải > 0', severity: 'error', levelId: from });
    }
    if (st.flights !== undefined) {
      if (!Array.isArray(st.flights) || !st.flights.length || !st.flights.every((n) => isNum(n) && Number.isInteger(n) && n >= 1)) {
        errors.push({ path: `${path}.flights`, message: 'flights phải là mảng số nguyên dương (số bậc thẳng mỗi vế)', severity: 'error', levelId: from });
      } else if (
        isNum(st.winders) &&
        Number.isInteger(st.winders) &&
        isNum(st.risersOnDrawing) &&
        Number.isInteger(st.risersOnDrawing)
      ) {
        const sumSteps = (st.flights as number[]).reduce((a, b) => a + b, 0) + st.winders;
        if (sumSteps !== st.risersOnDrawing) {
          warnings.push({
            path: `${path}.flights`,
            message: `tổng bậc flights (${(st.flights as number[]).join('+')}) + winders (${st.winders}) = ${sumSteps}, khác risersOnDrawing (${st.risersOnDrawing})`,
            severity: 'warning',
            levelId: from,
          });
        }
      }
    }
  });
}

function checkStringList(v: unknown, path: string, errors: SchemaIssue[]): void {
  if (v === undefined) return;
  if (!Array.isArray(v)) {
    errors.push({ path, message: 'phải là mảng chuỗi', severity: 'error' });
    return;
  }
  v.forEach((s, i) => {
    if (typeof s !== 'string') {
      errors.push({ path: `${path}[${i}]`, message: 'phải là chuỗi ký tự', severity: 'error' });
    }
  });
}

/**
 * Validates either a `canho3d/2` plan or a legacy `canho3d/1` plan (single- or multi-level).
 * Returns exact field paths for every error and structural warning.
 */
export function validatePlanSchema(input: unknown): SchemaValidationResult {
  const errors: SchemaIssue[] = [];
  const warnings: SchemaIssue[] = [];

  if (!isObj(input)) {
    return {
      ok: false,
      schema: 'unknown',
      errors: [{ path: '$', message: 'dữ liệu gốc phải là đối tượng JSON', severity: 'error' }],
      warnings: [],
    };
  }

  let schema: SchemaValidationResult['schema'] = SCHEMA_V1;
  if (input.schema !== undefined) {
    if (input.schema === SCHEMA_V2) {
      schema = SCHEMA_V2;
    } else if (input.schema === SCHEMA_V1) {
      schema = SCHEMA_V1;
    } else {
      errors.push({
        path: 'schema',
        message: `phiên bản schema không được hỗ trợ ("${String(input.schema)}"); chấp nhận: "${SCHEMA_V2}" hoặc "${SCHEMA_V1}"`,
        severity: 'error',
      });
      return { ok: false, schema: 'unknown', errors, warnings };
    }
  }

  const isV2 = schema === SCHEMA_V2;

  if (isV2 && input.unit !== undefined && input.unit !== 'm') {
    errors.push({
      path: 'unit',
      message: `đơn vị phải là "m" (đang nhận "${String(input.unit)}")`,
      severity: 'error',
    });
  }

  if (input.name !== undefined && typeof input.name !== 'string') {
    errors.push({ path: 'name', message: 'phải là chuỗi ký tự', severity: 'error' });
  }

  const hasLevels = Array.isArray(input.levels) && input.levels.length > 0;
  if (isV2) {
    if (!Array.isArray(input.levels) || input.levels.length === 0) {
      errors.push({ path: 'levels', message: 'định dạng canho3d/2 yêu cầu mảng levels[] có ít nhất 1 tầng', severity: 'error' });
    }
  }

  const levelMeta = new Map<string, { elevation?: number; floorHeight?: number }>();
  const seenLevelIds = new Set<string>();

  if (hasLevels) {
    const levels = input.levels as unknown[];
    let prevMeta: { id?: string; elevation?: number; floorHeight?: number } | null = null;
    levels.forEach((lv, i) => {
      const meta = checkLevel(lv, `levels[${i}]`, isV2, errors, warnings);
      if (meta.id) {
        if (seenLevelIds.has(meta.id)) {
          errors.push({ path: `levels[${i}].id`, message: `mã tầng bị trùng: "${meta.id}"`, severity: 'error', levelId: meta.id });
        } else {
          seenLevelIds.add(meta.id);
          levelMeta.set(meta.id, { elevation: meta.elevation, floorHeight: meta.floorHeight });
        }
      }
      if (isV2 && prevMeta && isNum(prevMeta.elevation) && isPosNum(prevMeta.floorHeight) && isNum(meta.elevation)) {
        const expected = prevMeta.elevation + prevMeta.floorHeight;
        if (Math.abs(expected - meta.elevation) > 0.02) {
          warnings.push({
            path: `levels[${i}].elevation`,
            message: `cao độ (${meta.elevation} m) khác ${prevMeta.id || `levels[${i - 1}]`} (${prevMeta.elevation} + ${prevMeta.floorHeight} = ${expected.toFixed(2)} m)`,
            severity: 'warning',
            levelId: meta.id,
          });
        }
      }
      prevMeta = meta;
    });

    if (input.activeLevel !== undefined) {
      if (!isNum(input.activeLevel) || !Number.isInteger(input.activeLevel) || input.activeLevel < 0 || input.activeLevel >= levels.length) {
        warnings.push({
          path: 'activeLevel',
          message: `chỉ số tầng đang chọn nằm ngoài phạm vi 0..${levels.length - 1}`,
          severity: 'warning',
        });
      }
    }
  } else if (!isV2) {
    checkLevel(input, '$', false, errors, warnings);
  }

  if (input.stairs !== undefined) {
    checkStairs(input.stairs, levelMeta, errors, warnings);
  } else if (isV2 && hasLevels && (input.levels as unknown[]).length >= 2) {
    warnings.push({
      path: 'stairs',
      message: 'nhà nhiều tầng chưa khai báo stairs[] (mặc định là [])',
      severity: 'warning',
    });
  }

  checkStringList(input.assumptions, 'assumptions', errors);
  checkStringList(input.conflicts, 'conflicts', errors);
  if (input.notes !== undefined && !Array.isArray(input.notes)) {
    errors.push({ path: 'notes', message: 'phải là mảng ghi chú', severity: 'error' });
  }

  return {
    ok: errors.length === 0,
    schema,
    errors,
    warnings,
  };
}

export function formatSchemaIssues(issues: SchemaIssue[], maxItems = 6): string {
  if (!issues.length) return '';
  const shown = issues.slice(0, maxItems).map((it) => `${it.path}: ${it.message}`);
  const more = issues.length > maxItems ? ` (và ${issues.length - maxItems} mục khác)` : '';
  return `${shown.join('; ')}${more}`;
}

/**
 * Converts a valid `canho3d/1` (single- or multi-level) or `canho3d/2` plan into a normalized
 * `canho3d/2` structure without mutating the source object or guessing missing structural items.
 */
export function normalizeToV2(input: Plan): Plan {
  const copy = JSON.parse(JSON.stringify(input)) as Plan;
  const rawLevels: LevelPlan[] =
    Array.isArray(copy.levels) && copy.levels.length > 0
      ? copy.levels
      : [
          {
            id: 't1',
            name: copy.name || 'Tầng 1',
            ceil: copy.ceil || 3,
            walls: copy.walls || [],
            openings: copy.openings || [],
            rooms: copy.rooms || [],
            items: copy.items || [],
            base: copy.base,
            columns: copy.columns,
            voids: copy.voids,
            roofs: copy.roofs,
            extras: copy.extras,
            ...(Array.isArray(copy.equipment) ? { equipment: copy.equipment } : {}),
          },
        ];

  let runningElev = 0;
  const levels: LevelPlan[] = rawLevels.map((lv, idx) => {
    const ceil = isPosNum(lv.ceil) ? lv.ceil : 3;
    const floorHeight = isPosNum(lv.floorHeight) ? lv.floorHeight : +(ceil + DEFAULT_SLAB_THICK).toFixed(3);
    const elevation = isNum(lv.elevation) ? lv.elevation : +runningElev.toFixed(3);
    runningElev = elevation + floorHeight;

    return {
      ...lv,
      id: isNonEmptyStr(lv.id) ? lv.id : `t${idx + 1}`,
      name: isNonEmptyStr(lv.name) ? lv.name : `Tầng ${idx + 1}`,
      elevation,
      floorHeight,
      ceil,
      walls: Array.isArray(lv.walls) ? lv.walls : [],
      openings: Array.isArray(lv.openings) ? lv.openings : [],
      rooms: Array.isArray(lv.rooms) ? lv.rooms : [],
      items: Array.isArray(lv.items) ? lv.items : [],
      columns: Array.isArray(lv.columns) ? lv.columns : ([] as Rect[]),
      voids: Array.isArray(lv.voids) ? lv.voids : ([] as VoidOpening[]),
      roofs: Array.isArray(lv.roofs) ? lv.roofs : ([] as RoofSlab[]),
      extras: Array.isArray(lv.extras) ? lv.extras : ([] as ExtraProp[]),
      ...(Array.isArray(lv.equipment) ? { equipment: lv.equipment as EquipmentItem[] } : {}),
    };
  });

  const activeLevel =
    isNum(copy.activeLevel) && Number.isInteger(copy.activeLevel)
      ? Math.max(0, Math.min(levels.length - 1, copy.activeLevel))
      : 0;

  return {
    schema: SCHEMA_V2,
    name: isNonEmptyStr(copy.name) ? copy.name : 'Nhà',
    unit: 'm',
    ceil: levels[0].ceil,
    walls: [],
    openings: [],
    rooms: [],
    items: [],
    activeLevel,
    levels,
    stairs: Array.isArray(copy.stairs) ? (copy.stairs as StairSpec[]) : [],
    assumptions: Array.isArray(copy.assumptions) ? copy.assumptions : [],
    conflicts: Array.isArray(copy.conflicts) ? copy.conflicts : [],
    ...(Array.isArray(copy.notes) ? { notes: copy.notes } : {}),
    ...(Array.isArray(copy.acknowledgedNotes) ? { acknowledgedNotes: copy.acknowledgedNotes } : {}),
    ...(copy.isImported ? { isImported: true } : {}),
    ...(Array.isArray(copy.routes) ? { routes: copy.routes } : {}),
  };
}

export function summarizePlanV2(plan: Plan): PlanV2Summary {
  const ls = Array.isArray(plan.levels) && plan.levels.length > 0 ? plan.levels : [plan];
  return {
    schema: plan.schema === SCHEMA_V2 ? SCHEMA_V2 : SCHEMA_V1,
    levelCount: ls.length,
    wallCount: ls.reduce((s, l) => s + (l.walls?.length || 0), 0),
    openingCount: ls.reduce((s, l) => s + (l.openings?.length || 0), 0),
    roomCount: ls.reduce((s, l) => s + (l.rooms?.length || 0), 0),
    itemCount: ls.reduce((s, l) => s + (l.items?.length || 0), 0),
    columnCount: ls.reduce((s, l) => s + (l.columns?.length || 0), 0),
    voidCount: ls.reduce((s, l) => s + (l.voids?.length || 0), 0),
    roofCount: ls.reduce((s, l) => s + (l.roofs?.length || 0), 0),
    extraCount: ls.reduce((s, l) => s + (l.extras?.length || 0), 0),
    equipmentCount: ls.reduce((s, l) => s + (l.equipment?.length || 0), 0),
    stairCount: plan.stairs?.length || 0,
    assumptionCount: plan.assumptions?.length || 0,
    conflictCount: plan.conflicts?.length || 0,
  };
}
