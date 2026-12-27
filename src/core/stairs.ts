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

  return {
    id: spec.id,
    fromId: spec.from,
    toId: spec.to,
    fromIdx,
    toIdx,
    fromY,
    toY,
    rise,
    riserCount: count,
    riserH,
    width: Math.max(0.55, spec.width || 0.75),
    path: spec.path,
    segs,
    totalLen: acc,
  };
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
  const y = st.fromY + (cs / st.totalLen) * (st.toY - st.fromY);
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

    const t = st.totalLen > 1e-4 ? s / st.totalLen : 0;
    const floorY = st.fromY + t * (st.toY - st.fromY);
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
      floorY: st.fromY + (startS / st.totalLen) * (st.toY - st.fromY),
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
  const treadLen = totalLen / N;
  const dY = (st.toY - st.fromY) / N;
  const riserMat = pool.mat('#ebe7df', { roughness: 0.9 });
  const stringerMat = pool.mat('#2e3136', { metalness: 0.52, roughness: 0.38 });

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

  // Structural treads + risers + corner winders/landings along `path`
  const leftRailPts: THREE.Vector3[] = [];
  const rightRailPts: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const sMid = (i + 0.5) * treadLen;
    const p = sampleStairAt(st, sMid);
    const pNext = sampleStairAt(st, Math.min(totalLen, (i + 1) * treadLen));
    const stepTopY = st.fromY + (i + 1) * dY;
    const stepBotY = st.fromY + i * dY;
    const nearCorner = cornerArcS.some((cs) => Math.abs(cs - sMid) < treadLen * 1.15);

    const tg = new THREE.Group();
    tg.position.set(p.x, 0, p.z);
    tg.rotation.y = Math.atan2(p.tx, p.tz);
    g.add(tg);

    if (nearCorner) {
      // Corner landing / angled winder step bridging the turn with zero gaps
      const wedgeW = W * 1.12;
      const wedgeD = Math.max(treadLen * 1.45, W * 0.65);
      // Slight bevel angle pointing along averaged chord vector across the corner
      const pPrev = sampleStairAt(st, Math.max(0, i * treadLen));
      const chordAngle = Math.atan2(pNext.x - pPrev.x, pNext.z - pPrev.z);
      tg.rotation.y = chordAngle;
      box(tg, wedgeW, 0.045, wedgeD, woodMat, 0, stepTopY - 0.045, 0);
      box(tg, wedgeW - 0.04, Math.max(0.06, Math.abs(dY) + 0.08), wedgeD - 0.04, wallMat, 0, stepBotY - 0.08, 0);
    } else {
      // Solid oak tread with subtle nosing overhang + plaster riser
      const dT = Math.max(0.22, treadLen + 0.035);
      box(tg, W, 0.042, dT, woodMat, 0, stepTopY - 0.042, 0.01);
      box(tg, W - 0.02, Math.abs(dY), 0.035, riserMat, 0, stepBotY, -dT / 2 + 0.025);
      // Under-step concrete/steel waist slab block to avoid floating treads
      box(tg, W - 0.08, 0.085, dT * 1.05, stringerMat, 0, stepBotY - 0.075, 0);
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

  // Smooth continuous inclined stringer beams along each straight segment
  for (const sg of st.segs) {
    const y0 = st.fromY + (sg.s0 / totalLen) * (st.toY - st.fromY);
    const y1 = st.fromY + (sg.s1 / totalLen) * (st.toY - st.fromY);
    const beamLen = Math.hypot(sg.len, y1 - y0);
    const midX = (sg.x0 + sg.x1) / 2;
    const midZ = (sg.z0 + sg.z1) / 2;
    const midY = (y0 + y1) / 2 - 0.11;
    const pitch = Math.atan2(y1 - y0, sg.len);
    const yaw = Math.atan2(sg.tx, sg.tz);

    const beamGroup = new THREE.Group();
    beamGroup.position.set(midX, midY, midZ);
    beamGroup.rotation.order = 'YXZ';
    beamGroup.rotation.y = yaw;
    beamGroup.rotation.x = -pitch;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, beamLen), stringerMat);
    beam.castShadow = true;
    beam.receiveShadow = true;
    beamGroup.add(beam);
    g.add(beamGroup);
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
