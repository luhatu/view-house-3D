import type { EquipmentItem, ExtraProp, FurnitureItem, LevelPlan, Opening, Rect } from '../types/app';
import { cut, foot, SOLID } from './plan';

export const DOOR_JAMB_INSET = 0.045;
export const DOOR_LEAF_THICK = 0.045;
export const DOOR_MIN_CLEAR_DEG = 85;
export const DOOR_MIN_PASSAGE_M = 0.6;
export const FOLD_MAX_RAD = 1.52;

export interface DoorMeta {
  hor: boolean;
  /** -1 = x0/z0 (-len/2), +1 = x1/z1 (+len/2) */
  hingeSide: -1 | 1;
  /** +1 = local +Z, -1 = local -Z (for swing/fold perpendicular to wall) */
  localOpensSign: -1 | 1;
  /** pivot.rotation.y sign for single-leaf swing door */
  swingDir: -1 | 1;
  /** +1 = local +X, -1 = local -X (slide travel direction) */
  slideDir: -1 | 1;
  /** +1 = local +Z, -1 = local -Z (wall face where sliding rail/leaf sits) */
  faceSign: -1 | 1;
  /** leaf count (defaults: swing=2 if len>1.25 else 1, slide=1, fold=6) */
  leaves: number;
}

/**
 * Computes consistent hinge, swing/fold side, slide direction, rail face, and leaf count
 * shared by 3D door builders, angle clearance solver, animations, 2D floor plan, and minimap.
 * Priority: `opensTo` > `swing` > legacy default.
 */
export function resolveDoorMeta(o: Opening): DoorMeta {
  const hor = o.x1 - o.x0 >= o.z1 - o.z0;
  const len = hor ? o.x1 - o.x0 : o.z1 - o.z0;

  let hingeSide: -1 | 1;
  if (o.hinge === 'x0' || o.hinge === 'z0') {
    hingeSide = -1;
  } else if (o.hinge === 'x1' || o.hinge === 'z1') {
    hingeSide = 1;
  } else {
    hingeSide = o.type === 'fold' ? -1 : 1;
  }

  let localOpensSign: -1 | 1 = 1;
  if (o.opensTo) {
    if (hor) {
      localOpensSign = o.opensTo === 'z-' ? -1 : 1;
    } else {
      // Vertical wall group rotates -π/2 around Y, so local +Z = world -X
      localOpensSign = o.opensTo === 'x+' ? -1 : 1;
    }
  } else if (o.type === 'door' && typeof o.swing === 'number' && o.swing !== 0) {
    const sw: -1 | 1 = o.swing < 0 ? -1 : 1;
    localOpensSign = (hingeSide * sw) as -1 | 1;
  } else {
    localOpensSign = 1;
  }

  const swingDir: -1 | 1 =
    !o.opensTo && o.type === 'door' && typeof o.swing === 'number' && o.swing !== 0
      ? o.swing < 0
        ? -1
        : 1
      : ((hingeSide * localOpensSign) as -1 | 1);

  let slideDir: -1 | 1 = 1;
  if (o.opensTo) {
    if (hor) {
      slideDir = o.opensTo === 'x-' ? -1 : 1;
    } else {
      // Vertical wall group rotates -π/2 around Y, so local +X = world +Z
      slideDir = o.opensTo === 'z-' ? -1 : 1;
    }
  }

  let faceSign: -1 | 1 = 1;
  if (o.face) {
    if (hor) {
      faceSign = o.face === 'z-' ? -1 : 1;
    } else {
      // Vertical wall group rotates -π/2 around Y, so local +Z = world -X
      faceSign = o.face === 'x+' ? -1 : 1;
    }
  }

  let leaves: number;
  if (typeof o.leaves === 'number' && Number.isInteger(o.leaves) && o.leaves >= 1) {
    leaves = o.leaves;
  } else if (o.type === 'door') {
    leaves = len > 1.25 ? 2 : 1;
  } else if (o.type === 'fold') {
    leaves = 6;
  } else {
    leaves = 1;
  }

  return { hor, hingeSide, localOpensSign, swingDir, slideDir, faceSign, leaves };
}

export interface DoorClearanceWarning {
  openingIndex: number;
  doorLabel: string;
  kind: 'narrow_angle' | 'narrow_passage' | 'override_collision' | 'slide_blocked' | 'fold_blocked';
  message: string;
  rect: Rect;
}

export interface DoorClearanceResult {
  openingIndex: number;
  /** Resting open angle in degrees (0..180) for single leaf or leaf 1 (x1/z1 side on double-leaf) */
  restDeg: number;
  /** Max collision-free angle in degrees (0..180) for single leaf or leaf 1 */
  maxDeg: number;
  /** Label of the first obstacle hit by leaf 1 (if < 180°) */
  blocker: string | null;
  /** Resting open angle in degrees (0..180) for leaf 2 (double-leaf x0/z0 side) */
  restDeg2?: number;
  /** Max collision-free angle in degrees (0..180) for leaf 2 */
  maxDeg2?: number;
  blocker2?: string | null;
  /** Remaining clear passage in meters in front of the doorway (swing doors) */
  passageM?: number;
  warnings: DoorClearanceWarning[];
}

export interface LevelDoorClearance {
  byIndex: Map<number, DoorClearanceResult>;
  warnings: DoorClearanceWarning[];
}

interface Vec2 {
  x: number;
  z: number;
}

interface Obb2D {
  label: string;
  kind: 'wall' | 'column' | 'item' | 'extra' | 'equipment' | 'door';
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  hw: number;
  hd: number;
}

const ITEM_NAMES: Record<string, string> = {
  sofa: 'sofa',
  coffee: 'bàn trà',
  tvunit: 'kệ TV',
  console: 'bàn console',
  desk: 'bàn làm việc',
  dining: 'bàn ăn',
  bed: 'giường',
  nightstand: 'tab đầu giường',
  wardrobe: 'tủ áo',
  shoecab: 'tủ giày',
  bar: 'quầy bar',
  shelf: 'kệ',
  fridge: 'tủ lạnh',
  counter: 'tủ bếp',
  sink: 'bồn rửa',
  stove: 'bếp',
  basin: 'chậu rửa',
  toilet: 'bồn cầu',
  shower: 'vòi sen',
  washer: 'máy giặt',
  acunit: 'cục nóng máy lạnh',
  stair: 'cầu thang',
};

function rectToObb(r: Rect, label: string, kind: Obb2D['kind']): Obb2D {
  return {
    label,
    kind,
    cx: (r.x0 + r.x1) / 2,
    cz: (r.z0 + r.z1) / 2,
    ux: 1,
    uz: 0,
    vx: 0,
    vz: 1,
    hw: Math.max(0.001, (r.x1 - r.x0) / 2),
    hd: Math.max(0.001, (r.z1 - r.z0) / 2),
  };
}

function extraRect(ex: ExtraProp): Rect {
  const s = ((ex.rot % 180) + 180) % 180 !== 0;
  const w = s ? ex.d : ex.w;
  const d = s ? ex.w : ex.d;
  return { x0: ex.x - w / 2, x1: ex.x + w / 2, z0: ex.z - d / 2, z1: ex.z + d / 2 };
}

function doorName(o: Opening, idx: number): string {
  return o.id ? `Cửa ${o.id}` : `Cửa #${idx + 1}`;
}

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
}

/**
 * Exact 2D Separating Axis Theorem overlap check between two oriented boxes.
 * Positive `margin` shrinks the check tolerance so leaves stop right before touching.
 */
function obbOverlaps(a: Obb2D, b: Obb2D, margin = 0): boolean {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const axes: Vec2[] = [
    { x: a.ux, z: a.uz },
    { x: a.vx, z: a.vz },
    { x: b.ux, z: b.uz },
    { x: b.vx, z: b.vz },
  ];
  for (const ax of axes) {
    const dist = Math.abs(dx * ax.x + dz * ax.z);
    const ra =
      a.hw * Math.abs(a.ux * ax.x + a.uz * ax.z) + a.hd * Math.abs(a.vx * ax.x + a.vz * ax.z);
    const rb =
      b.hw * Math.abs(b.ux * ax.x + b.uz * ax.z) + b.hd * Math.abs(b.vx * ax.x + b.vz * ax.z);
    if (dist >= ra + rb + margin) return false;
  }
  return true;
}

function buildLeafObb(
  hx: number,
  hz: number,
  u0x: number,
  u0z: number,
  n0x: number,
  n0z: number,
  leafW: number,
  rad: number,
  label: string,
  sStart = 0.006,
  leafTh = DOOR_LEAF_THICK,
): Obb2D {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const ux = c * u0x + s * n0x;
  const uz = c * u0z + s * n0z;
  const vx = -s * u0x + c * n0x;
  const vz = -s * u0z + c * n0z;
  const span = Math.max(0.05, leafW - sStart);
  const sMid = sStart + span / 2;
  // Leaf thickness lies in [-leafTh, 0] along v(θ) so at 0° it is flush inside the opening
  // and at 180° it is flush outside the opensTo wall face with zero wall clipping.
  const tMid = -leafTh / 2;
  return {
    label,
    kind: 'door',
    cx: hx + ux * sMid + vx * tMid,
    cz: hz + uz * sMid + vz * tMid,
    ux,
    uz,
    vx,
    vz,
    hw: span / 2,
    hd: leafTh / 2,
  };
}

function sweepLeafMaxAngle(
  hx: number,
  hz: number,
  u0x: number,
  u0z: number,
  n0x: number,
  n0z: number,
  leafW: number,
  obstacles: Obb2D[],
  label: string,
  limitDeg = 180,
): { maxDeg: number; blocker: string | null } {
  const margin = 0.002;
  for (let deg = 1; deg <= limitDeg; deg++) {
    const rad = (deg * Math.PI) / 180;
    const obb = buildLeafObb(hx, hz, u0x, u0z, n0x, n0z, leafW, rad, label);
    for (const obs of obstacles) {
      if (obbOverlaps(obb, obs, margin)) {
        return { maxDeg: Math.max(0, deg - 1), blocker: obs.label };
      }
    }
  }
  return { maxDeg: limitDeg, blocker: null };
}

function measureFrontPassage(
  o: Opening,
  meta: DoorMeta,
  obstacles: Obb2D[],
  dh: number,
  lv: LevelPlan,
): { passageM: number; blocker: string | null } {
  const scanDepth = 0.9;
  const padAlong = 0.04;
  let zone: Rect;
  if (meta.hor) {
    const faceZ = meta.localOpensSign > 0 ? o.z1 : o.z0;
    zone =
      meta.localOpensSign > 0
        ? { x0: o.x0 + padAlong, x1: o.x1 - padAlong, z0: faceZ, z1: faceZ + scanDepth }
        : { x0: o.x0 + padAlong, x1: o.x1 - padAlong, z0: faceZ - scanDepth, z1: faceZ };
  } else {
    const worldOpenX = -meta.localOpensSign;
    const faceX = worldOpenX > 0 ? o.x1 : o.x0;
    zone =
      worldOpenX > 0
        ? { x0: faceX, x1: faceX + scanDepth, z0: o.z0 + padAlong, z1: o.z1 - padAlong }
        : { x0: faceX - scanDepth, x1: faceX, z0: o.z0 + padAlong, z1: o.z1 - padAlong };
  }
  if (zone.x1 <= zone.x0 || zone.z1 <= zone.z0) return { passageM: scanDepth, blocker: null };

  let best = scanDepth;
  let blocker: string | null = null;
  const testRect = (r: Rect, label: string) => {
    if (!rectsOverlap(r, zone, -0.005)) return;
    let d: number;
    if (meta.hor) {
      d = meta.localOpensSign > 0 ? r.z0 - o.z1 : o.z0 - r.z1;
    } else {
      const worldOpenX = -meta.localOpensSign;
      d = worldOpenX > 0 ? r.x0 - o.x1 : o.x0 - r.x1;
    }
    if (d < 0) d = 0;
    if (d < best) {
      best = d;
      blocker = label;
    }
  };

  for (const col of lv.columns || []) testRect(col, 'cột');
  for (const it of lv.items) {
    if (!SOLID.has(it.type) || it.type === 'stair') continue;
    testRect(foot(it), ITEM_NAMES[it.type] || it.type);
  }
  for (const eq of lv.equipment || []) {
    if (eq.elevation >= dh) continue;
    testRect(eq, eq.name || (eq.type === 'shaft' ? 'hộp gen' : 'thiết bị'));
  }
  for (const w of cut(lv.walls, lv.openings)) {
    // Only count walls perpendicular / facing the doorway beyond 5 cm past the wall plane
    testRect(w, 'tường');
  }
  // Ignore `obstacles` param warning while keeping signature stable
  void obstacles;
  return { passageM: +best.toFixed(3), blocker };
}

function collectLevelObstacles(lv: LevelPlan, dh: number, selfOpening?: Opening): Obb2D[] {
  const obs: Obb2D[] = [];
  for (const col of lv.columns || []) {
    obs.push(rectToObb(col, 'cột', 'column'));
  }
  for (const it of lv.items as FurnitureItem[]) {
    if (!SOLID.has(it.type) || it.type === 'stair') continue;
    obs.push(rectToObb(foot(it), ITEM_NAMES[it.type] || it.type, 'item'));
  }
  for (const ex of lv.extras || []) {
    if (ex.type === 'car') continue;
    obs.push(rectToObb(extraRect(ex), ex.model || ex.type, 'extra'));
  }
  for (const eq of (lv.equipment || []) as EquipmentItem[]) {
    if (eq.type !== 'shaft' && eq.elevation >= dh) continue;
    const lbl = eq.name || (eq.type === 'shaft' ? 'hộp gen' : 'thiết bị');
    obs.push(rectToObb(eq, lbl, 'equipment'));
  }
  for (const w of cut(lv.walls, lv.openings)) {
    obs.push(rectToObb(w, 'tường', 'wall'));
  }
  void selfOpening;
  return obs;
}

/**
 * Computes geometry-accurate resting swing angles (0..180°), sliding door path checks,
 * bi-fold stack checks, and clearance warnings for every door opening on a level.
 * Sequential order: each resolved swing door leaf acts as an obstacle for subsequent doors.
 */
export function computeLevelDoorClearance(lv: LevelPlan): LevelDoorClearance {
  const byIndex = new Map<number, DoorClearanceResult>();
  const warnings: DoorClearanceWarning[] = [];
  const placedDoorObbs: Obb2D[] = [];
  const H = lv.ceil || 3;

  for (let i = 0; i < lv.openings.length; i++) {
    const o = lv.openings[i];
    if (o.type === 'window' || o.type === 'rail' || o.kind === 'rolling') continue;
    const meta = resolveDoorMeta(o);
    const len = meta.hor ? o.x1 - o.x0 : o.z1 - o.z0;
    const th = meta.hor ? o.z1 - o.z0 : o.x1 - o.x0;
    const dh = Math.min(o.h || (o.type === 'fold' ? H - 0.3 : 2.2), H);
    const lbl = doorName(o, i);
    const doorWarns: DoorClearanceWarning[] = [];

    if (o.type === 'door') {
      const baseObs = [...collectLevelObstacles(lv, dh, o), ...placedDoorObbs];
      const cx = (o.x0 + o.x1) / 2;
      const cz = (o.z0 + o.z1) / 2;
      const { hor, hingeSide, localOpensSign, leaves } = meta;

      const worldOpenX = hor ? 0 : -localOpensSign;
      const worldOpenZ = hor ? localOpensSign : 0;

      if (leaves >= 2) {
        const leafW = Math.max(0.25, (len - 0.11) / 2);
        // Leaf 1: x1 / z1 side (+1)
        const h1x = hor ? cx + (len / 2 - DOOR_JAMB_INSET) : cx + worldOpenX * (th / 2);
        const h1z = hor ? cz + worldOpenZ * (th / 2) : cz + (len / 2 - DOOR_JAMB_INSET);
        const u1x = hor ? -1 : 0;
        const u1z = hor ? 0 : -1;
        const s1 = sweepLeafMaxAngle(h1x, h1z, u1x, u1z, worldOpenX, worldOpenZ, leafW, baseObs, lbl);
        const restDeg1 =
          typeof o.openAngle === 'number'
            ? Math.max(0, Math.min(180, o.openAngle))
            : s1.maxDeg;
        const leaf1Obb = buildLeafObb(
          h1x,
          h1z,
          u1x,
          u1z,
          worldOpenX,
          worldOpenZ,
          leafW,
          (restDeg1 * Math.PI) / 180,
          `${lbl} (cánh 1)`,
        );
        placedDoorObbs.push(leaf1Obb);

        // Leaf 2: x0 / z0 side (-1), treating leaf 1 as obstacle
        const h2x = hor ? cx - (len / 2 - DOOR_JAMB_INSET) : cx + worldOpenX * (th / 2);
        const h2z = hor ? cz + worldOpenZ * (th / 2) : cz - (len / 2 - DOOR_JAMB_INSET);
        const u2x = hor ? 1 : 0;
        const u2z = hor ? 0 : 1;
        const s2 = sweepLeafMaxAngle(
          h2x,
          h2z,
          u2x,
          u2z,
          worldOpenX,
          worldOpenZ,
          leafW,
          [...baseObs, leaf1Obb],
          lbl,
        );
        const restDeg2 =
          typeof o.openAngle === 'number'
            ? Math.max(0, Math.min(180, o.openAngle))
            : s2.maxDeg;
        placedDoorObbs.push(
          buildLeafObb(
            h2x,
            h2z,
            u2x,
            u2z,
            worldOpenX,
            worldOpenZ,
            leafW,
            (restDeg2 * Math.PI) / 180,
            `${lbl} (cánh 2)`,
          ),
        );

        const pass = measureFrontPassage(o, meta, baseObs, dh, lv);
        const minMax = Math.min(s1.maxDeg, s2.maxDeg);
        const hitBlocker = s1.maxDeg <= s2.maxDeg ? s1.blocker : s2.blocker;
        if (typeof o.openAngle === 'number' && o.openAngle > minMax) {
          doorWarns.push({
            openingIndex: i,
            doorLabel: lbl,
            kind: 'override_collision',
            message: `${lbl}: góc đặt sẵn ${o.openAngle}° va chạm ${hitBlocker || 'vật cản'} (tối đa ${minMax}°).`,
            rect: o,
          });
        } else if (minMax < DOOR_MIN_CLEAR_DEG) {
          doorWarns.push({
            openingIndex: i,
            doorLabel: lbl,
            kind: 'narrow_angle',
            message: `${lbl}: chỉ mở được ${minMax}° (< ${DOOR_MIN_CLEAR_DEG}°), vướng ${hitBlocker || 'vật cản'}.`,
            rect: o,
          });
        }
        if (pass.passageM < DOOR_MIN_PASSAGE_M && pass.blocker) {
          doorWarns.push({
            openingIndex: i,
            doorLabel: lbl,
            kind: 'narrow_passage',
            message: `${lbl}: lối đi trước cửa còn ${Math.round(pass.passageM * 1000)} mm (< 600 mm), vướng ${pass.blocker}.`,
            rect: o,
          });
        }

        const res: DoorClearanceResult = {
          openingIndex: i,
          restDeg: restDeg1,
          maxDeg: s1.maxDeg,
          blocker: s1.blocker,
          restDeg2,
          maxDeg2: s2.maxDeg,
          blocker2: s2.blocker,
          passageM: pass.passageM,
          warnings: doorWarns,
        };
        byIndex.set(i, res);
        warnings.push(...doorWarns);
        continue;
      }

      // Single-leaf swing door
      const leafW = Math.max(0.2, len - DOOR_JAMB_INSET * 2);
      const hx = hor
        ? cx + hingeSide * (len / 2 - DOOR_JAMB_INSET)
        : cx + worldOpenX * (th / 2);
      const hz = hor
        ? cz + worldOpenZ * (th / 2)
        : cz + hingeSide * (len / 2 - DOOR_JAMB_INSET);
      const u0x = hor ? -hingeSide : 0;
      const u0z = hor ? 0 : -hingeSide;

      const sweep = sweepLeafMaxAngle(hx, hz, u0x, u0z, worldOpenX, worldOpenZ, leafW, baseObs, lbl);
      const restDeg =
        typeof o.openAngle === 'number'
          ? Math.max(0, Math.min(180, o.openAngle))
          : sweep.maxDeg;
      placedDoorObbs.push(
        buildLeafObb(hx, hz, u0x, u0z, worldOpenX, worldOpenZ, leafW, (restDeg * Math.PI) / 180, lbl),
      );
      const pass = measureFrontPassage(o, meta, baseObs, dh, lv);

      if (typeof o.openAngle === 'number' && o.openAngle > sweep.maxDeg) {
        doorWarns.push({
          openingIndex: i,
          doorLabel: lbl,
          kind: 'override_collision',
          message: `${lbl}: góc đặt sẵn ${o.openAngle}° va chạm ${sweep.blocker || 'vật cản'} (tối đa ${sweep.maxDeg}°).`,
          rect: o,
        });
      } else if (sweep.maxDeg < DOOR_MIN_CLEAR_DEG) {
        doorWarns.push({
          openingIndex: i,
          doorLabel: lbl,
          kind: 'narrow_angle',
          message: `${lbl}: chỉ mở được ${sweep.maxDeg}° (< ${DOOR_MIN_CLEAR_DEG}°), vướng ${sweep.blocker || 'vật cản'}.`,
          rect: o,
        });
      }
      if (pass.passageM < DOOR_MIN_PASSAGE_M && pass.blocker) {
        doorWarns.push({
          openingIndex: i,
          doorLabel: lbl,
          kind: 'narrow_passage',
          message: `${lbl}: lối đi trước cửa còn ${Math.round(pass.passageM * 1000)} mm (< 600 mm), vướng ${pass.blocker}.`,
          rect: o,
        });
      }

      const res: DoorClearanceResult = {
        openingIndex: i,
        restDeg,
        maxDeg: sweep.maxDeg,
        blocker: sweep.blocker,
        passageM: pass.passageM,
        warnings: doorWarns,
      };
      byIndex.set(i, res);
      warnings.push(...doorWarns);
    } else if (o.type === 'slidedoor') {
      const { hor, slideDir, faceSign, leaves } = meta;
      if (leaves === 1) {
        const travel = len * 0.94;
        const leafDepth = 0.055;
        let runZone: Rect;
        let wallBackZone: Rect;
        if (hor) {
          const zStart = faceSign > 0 ? o.z1 : o.z0 - leafDepth;
          const zEnd = faceSign > 0 ? o.z1 + leafDepth : o.z0;
          runZone =
            slideDir > 0
              ? { x0: o.x1, x1: o.x1 + travel, z0: zStart, z1: zEnd }
              : { x0: o.x0 - travel, x1: o.x0, z0: zStart, z1: zEnd };
          wallBackZone =
            slideDir > 0
              ? { x0: o.x1 + 0.02, x1: o.x1 + travel - 0.02, z0: o.z0, z1: o.z1 }
              : { x0: o.x0 - travel + 0.02, x1: o.x0 - 0.02, z0: o.z0, z1: o.z1 };
        } else {
          // Vertical wall: local +X = world +Z, local +Z = world -X
          const worldFaceX = -faceSign;
          const xStart = worldFaceX > 0 ? o.x1 : o.x0 - leafDepth;
          const xEnd = worldFaceX > 0 ? o.x1 + leafDepth : o.x0;
          runZone =
            slideDir > 0
              ? { x0: xStart, x1: xEnd, z0: o.z1, z1: o.z1 + travel }
              : { x0: xStart, x1: xEnd, z0: o.z0 - travel, z1: o.z0 };
          wallBackZone =
            slideDir > 0
              ? { x0: o.x0, x1: o.x1, z0: o.z1 + 0.02, z1: o.z1 + travel - 0.02 }
              : { x0: o.x0, x1: o.x1, z0: o.z0 - travel + 0.02, z1: o.z0 - 0.02 };
        }

        const hasWallSpace = lv.walls.some((w) => {
          if (hor) {
            return w.z0 <= wallBackZone.z1 + 0.05 && w.z1 >= wallBackZone.z0 - 0.05 && w.x0 <= wallBackZone.x0 + 0.08 && w.x1 >= wallBackZone.x1 - 0.08;
          }
          return w.x0 <= wallBackZone.x1 + 0.05 && w.x1 >= wallBackZone.x0 - 0.05 && w.z0 <= wallBackZone.z0 + 0.08 && w.z1 >= wallBackZone.z1 - 0.08;
        });
        if (!hasWallSpace) {
          doorWarns.push({
            openingIndex: i,
            doorLabel: lbl,
            kind: 'slide_blocked',
            message: `${lbl}: phía trượt (${o.opensTo || 'mặc định'}) không đủ mảng tường cho cánh lùa ${Math.round(len * 1000)} mm.`,
            rect: runZone,
          });
        }

        const itemHit = lv.items.find((it) => SOLID.has(it.type) && it.type !== 'stair' && rectsOverlap(foot(it), runZone, -0.005));
        const colHit = (lv.columns || []).find((c) => rectsOverlap(c, runZone, -0.005));
        const eqHit = (lv.equipment || []).find((e) => (e.type === 'shaft' || e.elevation < dh) && rectsOverlap(e, runZone, -0.005));
        const blocker = itemHit ? (ITEM_NAMES[itemHit.type] || itemHit.type) : colHit ? 'cột' : eqHit ? (eqHit.name || 'thiết bị') : null;
        if (blocker) {
          doorWarns.push({
            openingIndex: i,
            doorLabel: lbl,
            kind: 'slide_blocked',
            message: `${lbl}: đường trượt bị vướng ${blocker}.`,
            rect: runZone,
          });
        }
      }
      byIndex.set(i, {
        openingIndex: i,
        restDeg: 0,
        maxDeg: 0,
        blocker: null,
        warnings: doorWarns,
      });
      warnings.push(...doorWarns);
    } else if (o.type === 'fold') {
      const { hor, hingeSide, localOpensSign, leaves } = meta;
      const n = Math.max(2, leaves);
      const pw = len / n;
      const stackW = Math.min(len, n * 0.055);
      const stackDepth = pw;
      let stackZone: Rect;
      if (hor) {
        const xStart = hingeSide < 0 ? o.x0 : o.x1 - stackW;
        const xEnd = hingeSide < 0 ? o.x0 + stackW : o.x1;
        stackZone =
          localOpensSign > 0
            ? { x0: xStart, x1: xEnd, z0: (o.z0 + o.z1) / 2, z1: (o.z0 + o.z1) / 2 + stackDepth }
            : { x0: xStart, x1: xEnd, z0: (o.z0 + o.z1) / 2 - stackDepth, z1: (o.z0 + o.z1) / 2 };
      } else {
        const worldOpenX = -localOpensSign;
        const zStart = hingeSide < 0 ? o.z0 : o.z1 - stackW;
        const zEnd = hingeSide < 0 ? o.z0 + stackW : o.z1;
        stackZone =
          worldOpenX > 0
            ? { x0: (o.x0 + o.x1) / 2, x1: (o.x0 + o.x1) / 2 + stackDepth, z0: zStart, z1: zEnd }
            : { x0: (o.x0 + o.x1) / 2 - stackDepth, x1: (o.x0 + o.x1) / 2, z0: zStart, z1: zEnd };
      }
      const itemHit = lv.items.find((it) => SOLID.has(it.type) && it.type !== 'stair' && rectsOverlap(foot(it), stackZone, -0.005));
      const colHit = (lv.columns || []).find((c) => rectsOverlap(c, stackZone, -0.005));
      const eqHit = (lv.equipment || []).find((e) => (e.type === 'shaft' || e.elevation < dh) && rectsOverlap(e, stackZone, -0.005));
      const blocker = itemHit ? (ITEM_NAMES[itemHit.type] || itemHit.type) : colHit ? 'cột' : eqHit ? (eqHit.name || 'thiết bị') : null;
      if (blocker) {
        doorWarns.push({
          openingIndex: i,
          doorLabel: lbl,
          kind: 'fold_blocked',
          message: `${lbl}: chồng cánh xếp đè vào ${blocker}.`,
          rect: stackZone,
        });
      }
      byIndex.set(i, {
        openingIndex: i,
        restDeg: 0,
        maxDeg: 0,
        blocker,
        warnings: doorWarns,
      });
      warnings.push(...doorWarns);
    }
  }

  return { byIndex, warnings };
}
