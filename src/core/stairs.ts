import * as THREE from 'three';
import type { FurnitureItem, Plan, StairSpec } from '../types/app';
import { box, cyl } from './furniture';
import { levelFloorY, levelsOf, SLAB_THICK } from './plan';
import type { MaterialPool } from './textures';

export interface StairSegment {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  len: number;
  s0: number;
  s1: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
}

export interface WinderInfo {
  f1: number;
  winders: number;
  f2: number;
  tread: number;
  f1Len: number;
  f2StartS: number;
  f2Len: number;
  pivotX: number;
  pivotZ: number;
  acrossX: number;
  acrossZ: number;
  t1X: number;
  t1Z: number;
}

export interface CompiledStair {
  id: string;
  fromId: string;
  toId: string;
  fromIdx: number;
  toIdx: number;
  fromY: number;
  toY: number;
  rise: number;
  riserCount: number;
  riserH: number;
  width: number;
  path: [number, number][];
  segs: StairSegment[];
  totalLen: number;
  winders?: number;
  tread?: number;
  flights?: number[];
  winderInfo?: WinderInfo;
  warning?: string;
}

export interface StairStepSample {
  x: number;
  z: number;
  floorY: number;
  walkLevel: number;
  onStairId: string | null;
  progressS: number;
  slopePitch: number;
}

export interface StairNavState {
  activeStairId: string | null;
  progressS: number;
  /** Last direction traveled along the stair (`1` = toward `to`, `-1` = toward `from`). */
  lastDir: 1 | -1;
  /** Tracks which endpoint the walker originally stepped onto (`start` or `end`). */
  enteredEnd?: 'start' | 'end' | null;
  /** True once walker has moved past the entry lip so diagonal entry never bounces off frame 1. */
  enteredDeep?: boolean;
  /** Hysteresis latch preventing immediate re-entry right after exiting a stair endpoint. */
  justExitedStairId?: string | null;
  justExitedEnd?: 'start' | 'end' | null;
}

/**
 * Calculates optimal riser count and step height targeting 0.16–0.19 m per step.
 * Honors `risersOnDrawing` when it falls within the safe ergonomic range.
 */
export function computeRiserCount(
  rise: number,
  risersOnDrawing?: number | null,
): { count: number; riserH: number } {
  const safeRise = Math.max(0.5, Math.abs(rise));
  if (typeof risersOnDrawing === 'number' && Number.isFinite(risersOnDrawing) && risersOnDrawing >= 2) {
    const h = safeRise / risersOnDrawing;
    if (h >= 0.155 && h <= 0.192) {
      return { count: Math.round(risersOnDrawing), riserH: +(safeRise / Math.round(risersOnDrawing)).toFixed(4) };
    }
  }
  const minN = Math.max(2, Math.ceil(safeRise / 0.19));
  const maxN = Math.max(minN, Math.floor(safeRise / 0.16));
  let bestN = minN;
  let bestDiff = Infinity;
  for (let n = minN; n <= maxN; n++) {
    const h = safeRise / n;
    const diff = Math.abs(h - 0.175);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestN = n;
    }
  }
  return { count: bestN, riserH: +(safeRise / bestN).toFixed(4) };
}

/**
 * Converts a legacy `items[type==='stair']` entry into a polyline `StairSpec`
 * when a plan does not declare explicit `plan.stairs[]`.
 */
function legacyItemToStairSpec(item: FurnitureItem, li: number, plan: Plan, idx: number): StairSpec {
  const ls = levelsOf(plan);
  const fromLv = ls[li];
  const toLv = ls[li + 1];
  const rise = levelFloorY(li + 1, plan) - levelFloorY(li, plan);
  const th = (item.rot * Math.PI) / 180;
  const toWorld = (lx: number, lz: number): [number, number] => [
    +(item.x + lx * Math.cos(th) + lz * Math.sin(th)).toFixed(3),
    +(item.z - lx * Math.sin(th) + lz * Math.cos(th)).toFixed(3),
  ];
  const w = Math.max(0.7, item.w);
  const d = Math.max(1.6, item.d);
  let localPts: [number, number][];
  let stairW: number;
  if (item.dir === 'u') {
    stairW = Math.max(0.65, w * 0.45);
    localPts = [
      [-w * 0.26, -d * 0.46],
      [-w * 0.26, d * 0.3],
      [w * 0.26, d * 0.3],
      [w * 0.26, -d * 0.46],
    ];
  } else if (item.dir === 'l') {
    stairW = Math.max(0.7, Math.min(w, d) * 0.48);
    localPts = [
      [-w * 0.25, -d * 0.46],
      [-w * 0.25, d * 0.24],
      [w * 0.46, d * 0.24],
    ];
  } else {
    stairW = Math.max(0.75, w * 0.92);
    localPts = [
      [0, -d * 0.46],
      [0, d * 0.46],
    ];
  }
  return {
    id: `legacy_${li}_${idx}`,
    from: fromLv.id || `t${li + 1}`,
    to: toLv.id || `t${li + 2}`,
    rise: rise > 0.5 ? rise : (fromLv.ceil || 3) + SLAB_THICK,
    risersOnDrawing: null,
    width: +stairW.toFixed(2),
    path: localPts.map(([lx, lz]) => toWorld(lx, lz)),
  };
}

/**
 * Resolves all active `StairSpec` definitions for a plan.
 * Uses explicit `plan.stairs[]` exclusively when present; otherwise converts legacy items.
 */
export function resolvePlanStairs(plan: Plan): CompiledStair[] {
  const ls = levelsOf(plan);
  let rawSpecs: StairSpec[] = [];
  if (plan.stairs?.length) {
    rawSpecs = plan.stairs;
  } else {
    for (let li = 0; li < ls.length - 1; li++) {
      ls[li].items
        .filter((it) => it.type === 'stair')
        .forEach((it, idx) => rawSpecs.push(legacyItemToStairSpec(it, li, plan, idx)));
    }
  }

  const out: CompiledStair[] = [];
  for (const spec of rawSpecs) {
    const compiled = compileStairSpec(spec, plan);
    if (compiled) out.push(compiled);
  }
  return out;
}

export function compileStairSpec(spec: StairSpec, plan: Plan): CompiledStair | null {
  const ls = levelsOf(plan);
  const fromIdx = ls.findIndex((l, i) => (l.id || `t${i + 1}`) === spec.from);
  const toIdx = ls.findIndex((l, i) => (l.id || `t${i + 1}`) === spec.to);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx || !spec.path || spec.path.length < 2) {
    return null;
  }
  const fromY = levelFloorY(fromIdx, plan);
  const toY = levelFloorY(toIdx, plan);
  const rise = Math.abs(toY - fromY) > 0.4 ? Math.abs(toY - fromY) : spec.rise;
  const { count, riserH } = computeRiserCount(rise, spec.risersOnDrawing);

  const segs: StairSegment[] = [];
  let acc = 0;
  for (let i = 0; i < spec.path.length - 1; i++) {
    const [x0, z0] = spec.path[i];
    const [x1, z1] = spec.path[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const tx = dx / len;
    const tz = dz / len;
    segs.push({
      x0,
      z0,
      x1,
      z1,
      len,
      s0: acc,
      s1: acc + len,
      tx,
      tz,
      nx: -tz,
      nz: tx,
    });
    acc += len;
  }
  if (!segs.length || acc < 0.5) return null;

  const width = Math.max(0.55, spec.width || 0.75);
  let winderInfo: WinderInfo | undefined;
  let warning: string | undefined;

  if (spec.winders !== undefined || spec.flights !== undefined) {
    const hasBoth =
      typeof spec.winders === 'number' &&
      Number.isInteger(spec.winders) &&
      spec.winders >= 2 &&
      Array.isArray(spec.flights) &&
      spec.flights.length >= 2 &&
      spec.flights.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 1);

    if (!hasBoth) {
      warning = `Cầu thang "${spec.id}": thiếu hoặc sai winders/flights, dùng cách dựng mặc định.`;
    } else if (spec.flights!.length !== 2 || segs.length !== 3) {
      warning = `Cầu thang "${spec.id}": bậc xoay hiện hỗ trợ thang chữ U 2 vế thẳng (3 đoạn), dùng cách dựng mặc định.`;
    } else {
      const f1 = spec.flights![0];
      const f2 = spec.flights![1];
      const wCount = spec.winders!;
      const expectedTotal = f1 + wCount + f2;
      const targetTotal =
        typeof spec.risersOnDrawing === 'number' && Number.isInteger(spec.risersOnDrawing)
          ? spec.risersOnDrawing
          : count;
      const dotAnti = segs[0].tx * segs[2].tx + segs[0].tz * segs[2].tz;
      const tread =
        typeof spec.tread === 'number' && spec.tread > 0
          ? spec.tread
          : Math.max(0.2, Math.min(segs[0].len - width / 2, segs[2].len - width / 2) / Math.max(f1, f2));
      const f1Len = f1 * tread;
      const f2Len = f2 * tread;
      const expectedLen1 = f1Len + width / 2;
      const expectedLen2 = f2Len + width / 2;

      if (expectedTotal !== targetTotal) {
        warning = `Cầu thang "${spec.id}": tổng bậc (${f1}+${wCount}+${f2}=${expectedTotal}) khác risersOnDrawing (${targetTotal}), dùng cách dựng mặc định.`;
      } else if (dotAnti > -0.85) {
        warning = `Cầu thang "${spec.id}": hai vế thang không đối song dạng chữ U, dùng cách dựng mặc định.`;
      } else if (
        Math.abs(segs[0].len - expectedLen1) > 0.16 ||
        Math.abs(segs[2].len - expectedLen2) > 0.16
      ) {
        warning = `Cầu thang "${spec.id}": chiều dài vế (${segs[0].len.toFixed(2)}m, ${segs[2].len.toFixed(2)}m) lệch với flights×tread+width/2 (${expectedLen1.toFixed(2)}m, ${expectedLen2.toFixed(2)}m), dùng cách dựng mặc định.`;
      } else {
        const midX = (segs[1].x0 + segs[1].x1) / 2;
        const midZ = (segs[1].z0 + segs[1].z1) / 2;
        winderInfo = {
          f1,
          winders: wCount,
          f2,
          tread,
          f1Len,
          f2StartS: acc - f2Len,
          f2Len,
          pivotX: midX - segs[0].tx * (width / 2),
          pivotZ: midZ - segs[0].tz * (width / 2),
          acrossX: segs[1].tx,
          acrossZ: segs[1].tz,
          t1X: segs[0].tx,
          t1Z: segs[0].tz,
        };
      }
    }
    if (warning) {
      console.warn(warning);
    }
  }

  return {
    id: spec.id,
    fromId: spec.from,
    toId: spec.to,
    fromIdx,
    toIdx,
    fromY,
    toY,
    rise,
    riserCount: winderInfo ? winderInfo.f1 + winderInfo.winders + winderInfo.f2 : count,
    riserH: winderInfo ? +(rise / (winderInfo.f1 + winderInfo.winders + winderInfo.f2)).toFixed(4) : riserH,
    width,
    path: spec.path,
    segs,
    totalLen: acc,
    ...(spec.winders !== undefined ? { winders: spec.winders } : {}),
    ...(spec.tread !== undefined ? { tread: spec.tread } : {}),
    ...(spec.flights !== undefined ? { flights: [...spec.flights] } : {}),
    ...(winderInfo ? { winderInfo } : {}),
    ...(warning ? { warning } : {}),
  };
}

/**
 * Returns the exact floor elevation along `st` at arc length `s`, matching
 * piecewise straight flights and winder wedge steps when `winderInfo` is present.
 */
export function stairYAtS(st: CompiledStair, s: number): number {
  const cs = Math.max(0, Math.min(st.totalLen, s));
  const dy = st.toY - st.fromY;
  const wi = st.winderInfo;
  if (!wi) {
    return st.fromY + (st.totalLen > 1e-4 ? (cs / st.totalLen) * dy : 0);
  }
  const N = wi.f1 + wi.winders + wi.f2;
  if (cs <= wi.f1Len) {
    const frac = wi.f1Len > 1e-4 ? cs / wi.f1Len : 0;
    return st.fromY + ((frac * wi.f1) / N) * dy;
  }
  if (cs >= wi.f2StartS) {
    const frac = wi.f2Len > 1e-4 ? (cs - wi.f2StartS) / wi.f2Len : 1;
    return st.fromY + ((wi.f1 + wi.winders + frac * wi.f2) / N) * dy;
  }
  const turnLen = Math.max(1e-4, wi.f2StartS - wi.f1Len);
  const frac = (cs - wi.f1Len) / turnLen;
  return st.fromY + ((wi.f1 + frac * wi.winders) / N) * dy;
}

/**
 * Samples position `(x, z)` and tangent `(tx, tz)` along a compiled stair at arc length `s`.
 */
export function sampleStairAt(
  st: CompiledStair,
  s: number,
): { x: number; z: number; y: number; tx: number; tz: number; nx: number; nz: number } {
  const cs = Math.max(0, Math.min(st.totalLen, s));
  let seg = st.segs[st.segs.length - 1];
  for (const sg of st.segs) {
    if (cs <= sg.s1 + 1e-6) {
      seg = sg;
      break;
    }
  }
  const u = seg.len > 1e-5 ? (cs - seg.s0) / seg.len : 0;
  const x = seg.x0 + (seg.x1 - seg.x0) * u;
  const z = seg.z0 + (seg.z1 - seg.z0) * u;
  const y = stairYAtS(st, cs);
  return { x, z, y, tx: seg.tx, tz: seg.tz, nx: seg.nx, nz: seg.nz };
}

/**
 * Finds the closest arc length `s` to point `(x, z)` restricted to a local window
 * around `refS` so adjacent U-turn flights never steal the projection sideways.
 */
function projectPointOnStairWindow(
  st: CompiledStair,
  x: number,
  z: number,
  refS: number,
  windowHalf = 0.85,
): { s: number; dist: number } {
  const lo = Math.max(0, refS - windowHalf);
  const hi = Math.min(st.totalLen, refS + windowHalf);
  let bestS = refS;
  let bestDist = Infinity;

  for (const sg of st.segs) {
    if (sg.s1 < lo || sg.s0 > hi) continue;
    const minLocal = Math.max(0, lo - sg.s0);
    const maxLocal = Math.min(sg.len, hi - sg.s0);
    const proj = (x - sg.x0) * sg.tx + (z - sg.z0) * sg.tz;
    const clampedLocal = Math.max(minLocal, Math.min(maxLocal, proj));
    const px = sg.x0 + sg.tx * clampedLocal;
    const pz = sg.z0 + sg.tz * clampedLocal;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestS = sg.s0 + clampedLocal;
    }
  }
  return { s: bestS, dist: bestDist };
}

export function createStairNavState(): StairNavState {
  return {
    activeStairId: null,
    progressS: 0,
    lastDir: 1,
    enteredEnd: null,
    enteredDeep: false,
    justExitedStairId: null,
    justExitedEnd: null,
  };
}

/**
 * Strict two-endpoint stair navigation state machine:
 * - Can ONLY enter a stair at `path[0]` (on `fromIdx`) or `path[last]` (on `toIdx`).
 * - Elevation changes continuously with arc length `s` along `path` (never jumps).
 * - Only switches `walkLevel` when reaching the opposite endpoint (`s >= totalLen - 0.12` or `s <= 0.12`).
 * - Backing out the way you entered cleanly leaves you on the starting floor.
 */
export function updateStairNavigation(
  state: StairNavState,
  stairs: CompiledStair[],
  plan: Plan,
  curLevelIdx: number,
  x: number,
  z: number,
): StairStepSample {
  const entryRadiusOf = (st: CompiledStair) => Math.min(0.6, Math.max(0.46, st.width * 0.72));
  const exitMargin = 0.14;
  const corridorPad = 0.44;

  if (state.activeStairId) {
    const st = stairs.find((s) => s.id === state.activeStairId);
    if (!st) {
      state.activeStairId = null;
      state.enteredEnd = null;
      state.enteredDeep = false;
      return {
        x,
        z,
        floorY: levelFloorY(curLevelIdx, plan),
        walkLevel: curLevelIdx,
        onStairId: null,
        progressS: 0,
        slopePitch: 0,
      };
    }

    const rEntry = entryRadiusOf(st);
    const { s, dist } = projectPointOnStairWindow(st, x, z, state.progressS, 0.9);
    if (s > state.progressS + 0.004) state.lastDir = 1;
    else if (s < state.progressS - 0.004) state.lastDir = -1;
    state.progressS = s;

    const deepDist = Math.min(0.85, st.totalLen * 0.25);
    if (state.enteredEnd === 'start' && s > deepDist) state.enteredDeep = true;
    if (state.enteredEnd === 'end' && s < st.totalLen - deepDist) state.enteredDeep = true;

    const cameFromStart = state.enteredEnd === 'start';
    const cameFromEnd = state.enteredEnd === 'end';

    // Exit cleanly to `toIdx` when reaching top end
    if (s >= st.totalLen - exitMargin) {
      const endPt = st.path[st.path.length - 1];
      const outDist = Math.hypot(x - endPt[0], z - endPt[1]);
      const allowExit =
        !cameFromEnd || state.enteredDeep || outDist > rEntry + 0.2 || dist > st.width * 0.56 + 0.16;
      if (allowExit && (s >= st.totalLen - 0.05 || state.lastDir === 1 || outDist > 0.28 || dist > st.width * 0.54)) {
        state.activeStairId = null;
        state.enteredEnd = null;
        state.enteredDeep = false;
        state.justExitedStairId = st.id;
        state.justExitedEnd = 'end';
        return {
          x,
          z,
          floorY: st.toY,
          walkLevel: st.toIdx,
          onStairId: null,
          progressS: st.totalLen,
          slopePitch: 0,
        };
      }
    }

    // Exit cleanly to `fromIdx` when reaching bottom end
    if (s <= exitMargin) {
      const startPt = st.path[0];
      const outDist = Math.hypot(x - startPt[0], z - startPt[1]);
      const allowExit =
        !cameFromStart || state.enteredDeep || outDist > rEntry + 0.2 || dist > st.width * 0.56 + 0.16;
      if (allowExit && (s <= 0.05 || state.lastDir === -1 || outDist > 0.28 || dist > st.width * 0.54)) {
        state.activeStairId = null;
        state.enteredEnd = null;
        state.enteredDeep = false;
        state.justExitedStairId = st.id;
        state.justExitedEnd = 'start';
        return {
          x,
          z,
          floorY: st.fromY,
          walkLevel: st.fromIdx,
          onStairId: null,
          progressS: 0,
          slopePitch: 0,
        };
      }
    }

    // Safety detach if walker somehow stepped far off the stair corridor
    if (dist > st.width * 0.52 + corridorPad + 0.35) {
      const snapToTop = s > st.totalLen * 0.5;
      state.activeStairId = null;
      state.enteredEnd = null;
      state.enteredDeep = false;
      state.justExitedStairId = st.id;
      state.justExitedEnd = snapToTop ? 'end' : 'start';
      return {
        x,
        z,
        floorY: snapToTop ? st.toY : st.fromY,
        walkLevel: snapToTop ? st.toIdx : st.fromIdx,
        onStairId: null,
        progressS: snapToTop ? st.totalLen : 0,
        slopePitch: 0,
      };
    }

    const floorY = stairYAtS(st, s);
    const slopeAngle = Math.atan2(st.toY - st.fromY, st.totalLen) * state.lastDir;
    return {
      x,
      z,
      floorY,
      walkLevel: curLevelIdx,
      onStairId: st.id,
      progressS: s,
      slopePitch: Math.max(-0.22, Math.min(0.22, slopeAngle * 0.35)),
    };
  }

  // Clear exit hysteresis latch once walker steps away from the exited endpoint
  if (state.justExitedStairId) {
    const exited = stairs.find((s) => s.id === state.justExitedStairId);
    if (!exited) {
      state.justExitedStairId = null;
      state.justExitedEnd = null;
    } else {
      const pt = state.justExitedEnd === 'end' ? exited.path[exited.path.length - 1] : exited.path[0];
      if (Math.hypot(x - pt[0], z - pt[1]) > 0.32) {
        state.justExitedStairId = null;
        state.justExitedEnd = null;
      }
    }
  }

  // Not currently on any stair: allow engaging at either endpoint on current floor.
  // Pick the closest valid endpoint so adjacent stairs (e.g., s1 -> s2) chain seamlessly.
  let bestHit: { st: CompiledStair; end: 'start' | 'end'; dist: number } | null = null;
  for (const st of stairs) {
    const rEntry = entryRadiusOf(st);
    if (curLevelIdx === st.fromIdx) {
      const blockedByLatch = state.justExitedStairId === st.id && state.justExitedEnd === 'start';
      if (!blockedByLatch) {
        const [sx, sz] = st.path[0];
        const d = Math.hypot(x - sx, z - sz);
        if (d <= rEntry && (!bestHit || d < bestHit.dist)) {
          bestHit = { st, end: 'start', dist: d };
        }
      }
    }
    if (curLevelIdx === st.toIdx) {
      const blockedByLatch = state.justExitedStairId === st.id && state.justExitedEnd === 'end';
      if (!blockedByLatch) {
        const [ex, ez] = st.path[st.path.length - 1];
        const d = Math.hypot(x - ex, z - ez);
        if (d <= rEntry && (!bestHit || d < bestHit.dist)) {
          bestHit = { st, end: 'end', dist: d };
        }
      }
    }
  }

  if (bestHit) {
    const { st, end } = bestHit;
    const isStart = end === 'start';
    const refS = isStart ? 0 : st.totalLen;
    const proj = projectPointOnStairWindow(st, x, z, refS, 0.55);
    const startS = isStart
      ? Math.max(0.02, Math.min(0.45, proj.s))
      : Math.min(st.totalLen - 0.02, Math.max(st.totalLen - 0.45, proj.s));
    // Clear previous stair's exit latch immediately when engaging another stair (s1 -> s2)
    state.justExitedStairId = null;
    state.justExitedEnd = null;
    state.activeStairId = st.id;
    state.enteredEnd = end;
    state.enteredDeep = false;
    state.progressS = startS;
    state.lastDir = isStart ? 1 : -1;
    return {
      x,
      z,
      floorY: stairYAtS(st, startS),
      walkLevel: curLevelIdx,
      onStairId: st.id,
      progressS: startS,
      slopePitch: 0,
    };
  }

  return {
    x,
    z,
    floorY: levelFloorY(curLevelIdx, plan),
    walkLevel: curLevelIdx,
    onStairId: null,
    progressS: 0,
    slopePitch: 0,
  };
}

/**
 * Checks whether `(x, z)` lies inside an active stair corridor or right at a stair endpoint
 * reachable from `curLevelIdx` (used by `Engine3D.free()` so you can walk onto/along stairs).
 */
export function isWalkableOnStair(
  state: StairNavState,
  stairs: CompiledStair[],
  curLevelIdx: number,
  x: number,
  z: number,
): boolean {
  if (state.activeStairId) {
    const st = stairs.find((s) => s.id === state.activeStairId);
    if (!st) return false;
    const { dist } = projectPointOnStairWindow(st, x, z, state.progressS, 0.9);
    return dist <= st.width * 0.62 + 0.14;
  }
  for (const st of stairs) {
    const rWalk = Math.min(0.62, Math.max(0.48, st.width * 0.76)) + 0.18;
    if (curLevelIdx === st.fromIdx) {
      const [sx, sz] = st.path[0];
      if (Math.hypot(x - sx, z - sz) <= rWalk) return true;
    }
    if (curLevelIdx === st.toIdx) {
      const [ex, ez] = st.path[st.path.length - 1];
      if (Math.hypot(x - ex, z - ez) <= rWalk) return true;
    }
  }
  return false;
}

/**
 * Builds a complete architectural 3D staircase directly from `CompiledStair` (`stairs[].path`):
 * - individual wood treads & plaster risers sized strictly from `riserCount` (0.16–0.19 m)
 * - corner landing platforms / angled winder steps at turns (`> 35°`)
 * - inclined structural stringer beams underneath each flight
 * - continuous elevated tubular handrail + vertical balusters along the inner/outer runs
 */
export function buildCompiledStairMesh(
  parent: THREE.Group,
  st: CompiledStair,
  pool: MaterialPool,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  wallMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `stair_${st.id}`;
  parent.add(g);

  const W = st.width;
  const N = st.riserCount;
  const totalLen = st.totalLen;
  const dY = (st.toY - st.fromY) / N;
  const riserMat = pool.mat('#ebe7df', { roughness: 0.9 });
  const stringerMat = pool.mat('#c9c3b8', { roughness: 0.85 });

  // Exact straight flights + 180° fan winder wedges when `winderInfo` validated cleanly
  if (st.winderInfo) {
    const wi = st.winderInfo;
    const railH = 0.9;
    const offset = W / 2 - 0.015;
    const innerRailPts: THREE.Vector3[] = [];
    const outerRailPts: THREE.Vector3[] = [];

    const addStraightTread = (sStart: number, sEnd: number, stepIdx: number) => {
      const sMid = (sStart + sEnd) / 2;
      const p = sampleStairAt(st, sMid);
      const stepTopY = st.fromY + (stepIdx + 1) * dY;
      const stepBotY = st.fromY + stepIdx * dY;
      const tg = new THREE.Group();
      tg.position.set(p.x, 0, p.z);
      tg.rotation.y = Math.atan2(p.tx, p.tz);
      g.add(tg);
      const dT = Math.max(0.18, sEnd - sStart + 0.025);
      box(tg, W, 0.04, dT, woodMat, 0, stepTopY - 0.04, 0.008);
      box(tg, W - 0.02, Math.abs(dY), 0.03, riserMat, 0, stepBotY, -dT / 2 + 0.02);

      const dotAcross = p.nx * wi.acrossX + p.nz * wi.acrossZ;
      const innerSign = stepIdx < wi.f1 ? (dotAcross >= 0 ? 1 : -1) : dotAcross >= 0 ? -1 : 1;
      innerRailPts.push(new THREE.Vector3(p.x + p.nx * innerSign * offset, stepTopY + railH, p.z + p.nz * innerSign * offset));
      outerRailPts.push(new THREE.Vector3(p.x - p.nx * innerSign * offset, stepTopY + railH, p.z - p.nz * innerSign * offset));
      if (stepIdx === 0 || stepIdx === N - 1 || stepIdx % 4 === 0) {
        cyl(g, 0.009, 0.009, railH, frameMat, p.x + p.nx * offset, stepTopY, p.z + p.nz * offset, 8);
        cyl(g, 0.009, 0.009, railH, frameMat, p.x - p.nx * offset, stepTopY, p.z - p.nz * offset, 8);
      }
    };

    // Flight 1 straight treads
    for (let k = 0; k < wi.f1; k++) {
      addStraightTread(k * wi.tread, (k + 1) * wi.tread, k);
    }

    // 180° fan-shaped winder wedges clipped cleanly to [-W, +W] × [0, +W] around pivot
    const toWorld = (u: number, v: number): [number, number] => [
      wi.pivotX + u * wi.acrossX + v * wi.t1X,
      wi.pivotZ + u * wi.acrossZ + v * wi.t1Z,
    ];
    const rayHitBox = (ang: number): [number, number] => {
      const cu = Math.cos(ang);
      const sv = Math.sin(ang);
      const tU = Math.abs(cu) > 1e-6 ? (cu > 0 ? W / cu : -W / cu) : Infinity;
      const tV = sv > 1e-6 ? W / sv : Infinity;
      const t = Math.min(tU, tV);
      return [t * cu, t * sv];
    };
    const cornerLeftAng = Math.atan2(W, -W); // 3π/4
    const cornerRightAng = Math.atan2(W, W); // π/4

    for (let k = 0; k < wi.winders; k++) {
      const stepIdx = wi.f1 + k;
      const stepTopY = st.fromY + (stepIdx + 1) * dY;
      const stepBotY = st.fromY + stepIdx * dY;
      const ang0 = Math.PI - (k * Math.PI) / wi.winders;
      const ang1 = Math.PI - ((k + 1) * Math.PI) / wi.winders;
      const h0 = rayHitBox(ang0);
      const h1 = rayHitBox(ang1);

      const polyLocal: [number, number][] = [[0, 0], h0];
      if (cornerLeftAng < ang0 - 1e-4 && cornerLeftAng > ang1 + 1e-4) polyLocal.push([-W, W]);
      if (cornerRightAng < ang0 - 1e-4 && cornerRightAng > ang1 + 1e-4) polyLocal.push([W, W]);
      polyLocal.push(h1);

      const worldPts = polyLocal.map(([u, v]) => toWorld(u, v));
      // Build horizontal tread slab extruded upward by 0.042 m
      const treadShape = new THREE.Shape();
      treadShape.moveTo(worldPts[0][0], -worldPts[0][1]);
      for (let i = 1; i < worldPts.length; i++) {
        treadShape.lineTo(worldPts[i][0], -worldPts[i][1]);
      }
      treadShape.closePath();

      const treadGeo = new THREE.ExtrudeGeometry(treadShape, { depth: 0.042, bevelEnabled: false });
      treadGeo.rotateX(-Math.PI / 2);
      const treadMesh = new THREE.Mesh(treadGeo, woodMat);
      treadMesh.position.y = stepTopY - 0.042;
      treadMesh.castShadow = true;
      treadMesh.receiveShadow = true;
      g.add(treadMesh);

      // Solid closed riser mass underneath wedge so no gaps appear from below
      const riserGeo = new THREE.ExtrudeGeometry(treadShape, {
        depth: Math.max(0.04, Math.abs(dY)),
        bevelEnabled: false,
      });
      riserGeo.rotateX(-Math.PI / 2);
      const riserMesh = new THREE.Mesh(riserGeo, riserMat);
      riserMesh.position.y = stepBotY - 0.002;
      riserMesh.receiveShadow = true;
      g.add(riserMesh);

      // Outer handrail point following the winder arc perimeter
      const angMid = (ang0 + ang1) / 2;
      const hm = rayHitBox(angMid);
      const outerPt = toWorld(hm[0] * 0.96, hm[1] * 0.96);
      outerRailPts.push(new THREE.Vector3(outerPt[0], stepTopY + railH, outerPt[1]));
      if (k === 0 || k === wi.winders - 1) {
        cyl(g, 0.009, 0.009, railH, frameMat, outerPt[0], stepTopY, outerPt[1], 8);
      }
    }

    // Flight 2 straight treads
    for (let k = 0; k < wi.f2; k++) {
      addStraightTread(wi.f2StartS + k * wi.tread, wi.f2StartS + (k + 1) * wi.tread, wi.f1 + wi.winders + k);
    }

    // Twin side stringers under each straight flight
    const stringerOffset = Math.max(0.18, W / 2 - 0.032);
    const addFlightStringer = (seg: StairSegment, sA: number, sB: number) => {
      const len = sB - sA;
      if (len < 0.12) return;
      const yA = stairYAtS(st, sA);
      const yB = stairYAtS(st, sB);
      const pA = sampleStairAt(st, sA);
      const pB = sampleStairAt(st, sB);
      const beamLen = Math.hypot(len, yB - yA);
      const midX = (pA.x + pB.x) / 2;
      const midZ = (pA.z + pB.z) / 2;
      const midY = (yA + yB) / 2 - 0.075;
      const pitch = Math.atan2(yB - yA, len);
      const yaw = Math.atan2(seg.tx, seg.tz);
      for (const side of [-1, 1]) {
        const bg = new THREE.Group();
        bg.position.set(midX + seg.nx * stringerOffset * side, midY, midZ + seg.nz * stringerOffset * side);
        bg.rotation.order = 'YXZ';
        bg.rotation.y = yaw;
        bg.rotation.x = -pitch;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.105, beamLen), stringerMat);
        beam.castShadow = true;
        beam.receiveShadow = true;
        bg.add(beam);
        g.add(bg);
      }
    };
    addFlightStringer(st.segs[0], 0, wi.f1Len);
    addFlightStringer(st.segs[2], wi.f2StartS, totalLen);

    // Central newel post for the winder pivot
    const midTurnY = st.fromY + (wi.f1 + wi.winders / 2) * dY;
    cyl(g, 0.018, 0.018, railH + (wi.winders * Math.abs(dY)) + 0.12, frameMat, wi.pivotX, st.fromY + wi.f1 * dY - 0.06, wi.pivotZ, 10);
    if (outerRailPts.length >= 2) {
      const oCurve = new THREE.CatmullRomCurve3(outerRailPts, false, 'catmullrom', 0.12);
      const oTube = new THREE.Mesh(new THREE.TubeGeometry(oCurve, Math.max(24, N * 2), 0.014, 8, false), frameMat);
      oTube.castShadow = true;
      g.add(oTube);
    }
    if (innerRailPts.length >= 2) {
      const iPts = [
        ...innerRailPts.slice(0, wi.f1),
        new THREE.Vector3(wi.pivotX, midTurnY + railH, wi.pivotZ),
        ...innerRailPts.slice(wi.f1),
      ];
      const iCurve = new THREE.CatmullRomCurve3(iPts, false, 'catmullrom', 0.1);
      const iTube = new THREE.Mesh(new THREE.TubeGeometry(iCurve, Math.max(24, N * 2), 0.014, 8, false), frameMat);
      iTube.castShadow = true;
      g.add(iTube);
    }

    return g;
  }

  const treadLen = totalLen / N;

  // Detect sharp corner arc lengths so we can widen landing / winder treads cleanly
  const cornerArcS: number[] = [];
  for (let i = 0; i < st.segs.length - 1; i++) {
    const a = st.segs[i];
    const b = st.segs[i + 1];
    const dot = a.tx * b.tx + a.tz * b.tz;
    if (dot < 0.78) {
      cornerArcS.push(a.s1);
    }
  }

  // Structural treads + closed risers + tidy corner winders along `path`
  const leftRailPts: THREE.Vector3[] = [];
  const rightRailPts: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const sMid = (i + 0.5) * treadLen;
    const p = sampleStairAt(st, sMid);
    const pNext = sampleStairAt(st, Math.min(totalLen, (i + 1) * treadLen));
    const stepTopY = st.fromY + (i + 1) * dY;
    const stepBotY = st.fromY + i * dY;
    const nearCorner = cornerArcS.some((cs) => Math.abs(cs - sMid) < treadLen * 1.1);

    const tg = new THREE.Group();
    tg.position.set(p.x, 0, p.z);
    tg.rotation.y = Math.atan2(p.tx, p.tz);
    g.add(tg);

    if (nearCorner) {
      // Corner landing / angled winder step trimmed flush with flight width
      const wedgeW = W * 1.04;
      const wedgeD = Math.max(treadLen * 1.3, W * 0.56);
      const pPrev = sampleStairAt(st, Math.max(0, i * treadLen));
      const chordAngle = Math.atan2(pNext.x - pPrev.x, pNext.z - pPrev.z);
      tg.rotation.y = chordAngle;
      box(tg, wedgeW, 0.042, wedgeD, woodMat, 0, stepTopY - 0.042, 0);
      box(tg, wedgeW - 0.04, Math.max(0.06, Math.abs(dY) + 0.015), wedgeD - 0.04, riserMat, 0, stepBotY - 0.015, 0);
    } else {
      // Solid oak tread with subtle nosing overhang + clean closed plaster riser
      const dT = Math.max(0.22, treadLen + 0.032);
      box(tg, W, 0.04, dT, woodMat, 0, stepTopY - 0.04, 0.01);
      box(tg, W - 0.02, Math.abs(dY), 0.032, riserMat, 0, stepBotY, -dT / 2 + 0.022);
    }

    // Collect handrail curve control points + slim vertical balusters every 4 steps
    const railH = 0.9;
    const offset = W / 2 - 0.015;
    leftRailPts.push(new THREE.Vector3(p.x + p.nx * offset, stepTopY + railH, p.z + p.nz * offset));
    rightRailPts.push(new THREE.Vector3(p.x - p.nx * offset, stepTopY + railH, p.z - p.nz * offset));

    if (i === 0 || i === N - 1 || i % 4 === 0) {
      cyl(g, 0.009, 0.009, railH, frameMat, p.x + p.nx * offset, stepTopY, p.z + p.nz * offset, 8);
      cyl(g, 0.009, 0.009, railH, frameMat, p.x - p.nx * offset, stepTopY, p.z - p.nz * offset, 8);
    }
  }

  // Clean twin slim side stringer beams hugging the outer edges of each straight flight
  const stringerOffset = Math.max(0.18, W / 2 - 0.032);
  for (const sg of st.segs) {
    if (sg.len < 0.12) continue;
    const y0 = st.fromY + (sg.s0 / totalLen) * (st.toY - st.fromY);
    const y1 = st.fromY + (sg.s1 / totalLen) * (st.toY - st.fromY);
    const beamLen = Math.hypot(sg.len, y1 - y0);
    const midX = (sg.x0 + sg.x1) / 2;
    const midZ = (sg.z0 + sg.z1) / 2;
    const midY = (y0 + y1) / 2 - 0.075;
    const pitch = Math.atan2(y1 - y0, sg.len);
    const yaw = Math.atan2(sg.tx, sg.tz);

    for (const side of [-1, 1]) {
      const beamGroup = new THREE.Group();
      beamGroup.position.set(midX + sg.nx * stringerOffset * side, midY, midZ + sg.nz * stringerOffset * side);
      beamGroup.rotation.order = 'YXZ';
      beamGroup.rotation.y = yaw;
      beamGroup.rotation.x = -pitch;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.105, beamLen), stringerMat);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beamGroup.add(beam);
      g.add(beamGroup);
    }
  }

  // Slimmer, crisper tubular handrails hugging the stair edges cleanly from above
  if (leftRailPts.length >= 2) {
    const lCurve = new THREE.CatmullRomCurve3(leftRailPts, false, 'catmullrom', 0.08);
    const lTube = new THREE.Mesh(new THREE.TubeGeometry(lCurve, Math.max(24, N * 2), 0.014, 8, false), frameMat);
    lTube.castShadow = true;
    g.add(lTube);
  }
  if (rightRailPts.length >= 2) {
    const rCurve = new THREE.CatmullRomCurve3(rightRailPts, false, 'catmullrom', 0.08);
    const rTube = new THREE.Mesh(new THREE.TubeGeometry(rCurve, Math.max(24, N * 2), 0.014, 8, false), frameMat);
    rTube.castShadow = true;
    g.add(rTube);
  }

  return g;
}
