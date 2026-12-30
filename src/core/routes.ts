import type { Plan, Rect, RoutePoint, SavedRoute } from '../types/app';
import { bounds, cut, foot, levelFloorY, levelsOf, SOLID, useOf } from './plan';
import { resolvePlanStairs, sampleStairAt } from './stairs';

export const PLAYBACK_EYE_Y = 1.55;
export const GRID_RES = 0.1;

export interface WalkGrid {
  lvIdx: number;
  x0: number;
  z0: number;
  cols: number;
  rows: number;
  res: number;
  blocked: Uint8Array;
}

export interface RouteSegmentAnalysis {
  from: RoutePoint;
  to: RoutePoint;
  lvIdx: number;
  isStair: boolean;
  blocked: boolean;
  detour: [number, number][] | null;
}

export interface PlaybackSample {
  x: number;
  z: number;
  floorY: number;
  lvIdx: number;
  s: number;
  tx: number;
  tz: number;
  yaw: number;
  fov: number;
  onStair: boolean;
  slopePitch: number;
}

export interface CompiledPlayback {
  name: string;
  samples: PlaybackSample[];
  totalLen: number;
}

function getLevelObstacles(lvIdx: number, plan: Plan): Rect[] {
  const lv = levelsOf(plan)[lvIdx];
  if (!lv) return [];
  // Walls minus ALL passable doors (doors auto-open in walk/playback mode)
  const passableOpenings = lv.openings.filter(
    (o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold',
  );
  const obs: Rect[] = [...cut(lv.walls, passableOpenings)];
  // Windows & railings remain solid barriers
  for (const o of lv.openings) {
    if (o.type === 'window' || o.type === 'rail') obs.push(o);
  }
  for (const c of lv.columns || []) obs.push(c);
  for (const it of lv.items) {
    if (SOLID.has(it.type)) obs.push(foot(it));
  }
  for (const ex of lv.extras || []) {
    if (ex.type === 'car') continue;
    obs.push(foot(ex));
  }
  return obs;
}

function getLevelPassableDoorRects(lvIdx: number, plan: Plan): Rect[] {
  const lv = levelsOf(plan)[lvIdx];
  if (!lv) return [];
  return lv.openings.filter(
    (o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold',
  );
}

const DOOR_PAD = 0.16;
const OBSTACLE_CLR = 0.26;
const CLEARANCE_TIERS = [0.26, 0.19, 0.13, 0.08] as const;

function getLevelVoidsAndLowStairs(lvIdx: number, plan: Plan): Rect[] {
  const ls = levelsOf(plan);
  const lv = ls[lvIdx];
  if (!lv) return [];
  const extra: Rect[] = [];
  if (lvIdx > 0) {
    // Do not walk out over open voids/skylights/atrium holes on upper floors
    for (const v of lv.voids || []) {
      extra.push({ x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1 });
    }
  }
  return extra;
}

function pointBlocked(obstacles: Rect[], doors: Rect[], x: number, z: number, clr = OBSTACLE_CLR): boolean {
  const inDoor = doors.some(
    (d) => x >= d.x0 - DOOR_PAD && x <= d.x1 + DOOR_PAD && z >= d.z0 - DOOR_PAD && z <= d.z1 + DOOR_PAD,
  );
  if (inDoor) return false;
  return obstacles.some((o) => {
    const dx = x - Math.max(o.x0, Math.min(x, o.x1));
    const dz = z - Math.max(o.z0, Math.min(z, o.z1));
    return dx * dx + dz * dz < clr * clr;
  });
}

/**
 * Builds a `0.1 m` occupancy grid for level `lvIdx` using the exact same obstacle & doorway
 * clearance check as `segmentBlocked` so A* detours never disagree with collision checks.
 */
export function buildWalkGrid(lvIdx: number, plan: Plan, res = GRID_RES, clr = OBSTACLE_CLR): WalkGrid {
  const lv = levelsOf(plan)[lvIdx];
  const b = bounds(plan, lv);
  const pad = 0.25;
  const x0 = b.x0 - pad;
  const z0 = b.z0 - pad;
  const x1 = b.x1 + pad;
  const z1 = b.z1 + pad;
  const cols = Math.max(4, Math.ceil((x1 - x0) / res));
  const rows = Math.max(4, Math.ceil((z1 - z0) / res));
  const blocked = new Uint8Array(cols * rows);
  const obstacles = [...getLevelObstacles(lvIdx, plan), ...getLevelVoidsAndLowStairs(lvIdx, plan)];
  const doors = getLevelPassableDoorRects(lvIdx, plan);

  for (let r = 0; r < rows; r++) {
    const z = z0 + (r + 0.5) * res;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c + 0.5) * res;
      if (pointBlocked(obstacles, doors, x, z, clr)) {
        blocked[r * cols + c] = 1;
      }
    }
  }
  return { lvIdx, x0, z0, cols, rows, res, blocked };
}

/**
 * Checks whether a straight line segment crosses any wall, column, or solid furniture/extra.
 */
export function segmentBlocked(
  lvIdx: number,
  plan: Plan,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  clr = OBSTACLE_CLR,
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.04) return false;
  const obstacles = [...getLevelObstacles(lvIdx, plan), ...getLevelVoidsAndLowStairs(lvIdx, plan)];
  const doors = getLevelPassableDoorRects(lvIdx, plan);
  const steps = Math.max(2, Math.ceil(len / 0.05));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (pointBlocked(obstacles, doors, ax + (bx - ax) * t, az + (bz - az) * t, clr)) return true;
  }
  return false;
}

function simplifyPath(
  lvIdx: number,
  plan: Plan,
  pts: [number, number][],
  clr = OBSTACLE_CLR,
): [number, number][] {
  if (pts.length <= 2) return pts;
  const out: [number, number][] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let best = i + 1;
    for (let j = pts.length - 1; j > i + 1; j--) {
      if (!segmentBlocked(lvIdx, plan, pts[i][0], pts[i][1], pts[j][0], pts[j][1], clr)) {
        best = j;
        break;
      }
    }
    out.push(pts[best]);
    i = best;
  }
  return out;
}

/**
 * Finds the nearest free grid cell around `(col, row)` within `maxR` cells.
 */
function nearestFreeCell(g: WalkGrid, col: number, row: number, maxR = 8): [number, number] | null {
  const clampC = Math.max(0, Math.min(g.cols - 1, col));
  const clampR = Math.max(0, Math.min(g.rows - 1, row));
  if (!g.blocked[clampR * g.cols + clampC]) return [clampC, clampR];
  for (let rad = 1; rad <= maxR; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = clampC + dc;
        const nr = clampR + dr;
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
        if (!g.blocked[nr * g.cols + nc]) return [nc, nr];
      }
    }
  }
  return null;
}

/**
 * A* pathfinder on a `0.1 m` occupancy grid returning a smoothed detour polyline
 * around walls and furniture, or `null` if completely enclosed/unreachable.
 */
export function findDetourAStar(
  lvIdx: number,
  plan: Plan,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cachedGrid?: WalkGrid,
  clr = OBSTACLE_CLR,
): [number, number][] | null {
  const g = cachedGrid || buildWalkGrid(lvIdx, plan, GRID_RES, clr);
  const s0 = nearestFreeCell(g, Math.floor((ax - g.x0) / g.res), Math.floor((az - g.z0) / g.res), 10);
  const t0 = nearestFreeCell(g, Math.floor((bx - g.x0) / g.res), Math.floor((bz - g.z0) / g.res), 10);
  if (!s0 || !t0) return null;

  const total = g.cols * g.rows;
  const startIdx = s0[1] * g.cols + s0[0];
  const goalIdx = t0[1] * g.cols + t0[0];
  if (startIdx === goalIdx) return [[ax, az], [bx, bz]];

  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  // Simple binary min-heap on fScore for fast sub-10ms 0.1m grid queries
  const heap: number[] = [];
  const push = (idx: number) => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]] <= fScore[heap[i]]) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let m = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && fScore[heap[l]] < fScore[heap[m]]) m = l;
        if (r < n && fScore[heap[r]] < fScore[heap[m]]) m = r;
        if (m === i) break;
        const tmp = heap[m];
        heap[m] = heap[i];
        heap[i] = tmp;
        i = m;
      }
    }
    return top;
  };

  const h = (idx: number) => {
    const c = idx % g.cols;
    const r = (idx - c) / g.cols;
    return Math.hypot(c - t0[0], r - t0[1]);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = h(startIdx);
  push(startIdx);
  inOpen[startIdx] = 1;

  const dirs: [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.4142],
    [1, -1, 1.4142],
    [-1, 1, 1.4142],
    [-1, -1, 1.4142],
  ];

  let found = false;
  let guard = 0;
  while (heap.length && guard++ < total * 2) {
    const cur = pop();
    if (cur === goalIdx) {
      found = true;
      break;
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cc = cur % g.cols;
    const cr = (cur - cc) / g.cols;

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
      const nIdx = nr * g.cols + nc;
      if (closed[nIdx] || g.blocked[nIdx]) continue;
      // Prevent cutting diagonally through tight wall corners
      if (dc !== 0 && dr !== 0) {
        if (g.blocked[cr * g.cols + nc] || g.blocked[nr * g.cols + cc]) continue;
      }
      // Mild centering penalty near walls/obstacles so paths naturally glide through open centers
      let nearWall = 0;
      for (const [ac, ar] of dirs) {
        const xc = nc + ac;
        const xr = nr + ar;
        if (xc >= 0 && xr >= 0 && xc < g.cols && xr < g.rows && g.blocked[xr * g.cols + xc]) {
          nearWall = 0.45;
          break;
        }
      }
      const tentative = gScore[cur] + cost + nearWall;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + h(nIdx);
        if (!inOpen[nIdx]) {
          inOpen[nIdx] = 1;
          push(nIdx);
        }
      }
    }
  }

  if (!found) return null;

  const raw: [number, number][] = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const c = cur % g.cols;
    const r = (cur - c) / g.cols;
    raw.push([+(g.x0 + (c + 0.5) * g.res).toFixed(3), +(g.z0 + (r + 0.5) * g.res).toFixed(3)]);
    cur = cameFrom[cur];
  }
  raw.reverse();
  if (raw.length >= 2) {
    if (!segmentBlocked(lvIdx, plan, ax, az, raw[1][0], raw[1][1], clr)) {
      raw[0] = [ax, az];
    }
    const last = raw.length - 1;
    if (!segmentBlocked(lvIdx, plan, raw[last - 1][0], raw[last - 1][1], bx, bz, clr)) {
      raw[last] = [bx, bz];
    }
  }
  return simplifyPath(lvIdx, plan, raw, clr);
}

/**
 * Adaptive safe A* detour: tries generous wall/furniture clearance first (0.28 m),
 * relaxing only if a narrow doorway or corridor physically requires tighter clearance.
 */
function findSafeDetour(
  lvIdx: number,
  plan: Plan,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  primaryGrid?: WalkGrid,
): { path: [number, number][]; clr: number } | null {
  for (let i = 0; i < CLEARANCE_TIERS.length; i++) {
    const clr = CLEARANCE_TIERS[i];
    if (!segmentBlocked(lvIdx, plan, ax, az, bx, bz, clr)) {
      return { path: [[ax, az], [bx, bz]], clr };
    }
    const g = i === 0 && primaryGrid ? primaryGrid : buildWalkGrid(lvIdx, plan, GRID_RES, clr);
    const p = findDetourAStar(lvIdx, plan, ax, az, bx, bz, g, clr);
    if (p && p.length >= 2) return { path: p, clr };
  }
  return null;
}

/**
 * Analyzes every consecutive pair of points in a route, flagging segments that cross
 * walls or furniture and computing A* detours (`0.1 m` grid) for those segments.
 */
export function analyzeRoute(points: RoutePoint[], plan: Plan): RouteSegmentAnalysis[] {
  const out: RouteSegmentAnalysis[] = [];
  const grids = new Map<number, WalkGrid>();
  const gridFor = (lvIdx: number) => {
    let gr = grids.get(lvIdx);
    if (!gr) {
      gr = buildWalkGrid(lvIdx, plan, GRID_RES);
      grids.set(lvIdx, gr);
    }
    return gr;
  };

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.lvIdx !== b.lvIdx) {
      out.push({ from: a, to: b, lvIdx: a.lvIdx, isStair: true, blocked: false, detour: null });
      continue;
    }
    const blk = segmentBlocked(a.lvIdx, plan, a.x, a.z, b.x, b.z, OBSTACLE_CLR);
    const safe = blk ? findSafeDetour(a.lvIdx, plan, a.x, a.z, b.x, b.z, gridFor(a.lvIdx)) : null;
    out.push({ from: a, to: b, lvIdx: a.lvIdx, isStair: false, blocked: blk, detour: safe ? safe.path : null });
  }
  return out;
}

/**
 * Applies computed A* detours to produce a clean obstacle-free route.
 */
export function applyDetoursToRoute(points: RoutePoint[], plan: Plan): RoutePoint[] {
  if (points.length < 2) return points;
  const segs = analyzeRoute(points, plan);
  const out: RoutePoint[] = [points[0]];
  for (const seg of segs) {
    if (seg.detour && seg.detour.length >= 2) {
      for (let i = 1; i < seg.detour.length; i++) {
        const pt: RoutePoint = {
          lvIdx: seg.lvIdx,
          x: seg.detour[i][0],
          z: seg.detour[i][1],
        };
        if (i === seg.detour.length - 1 && seg.to.stairId) pt.stairId = seg.to.stairId;
        out.push(pt);
      }
    } else {
      out.push(seg.to);
    }
  }
  return out;
}

/**
 * Compiles a `SavedRoute` into dense arc-length parameterized 3D playback samples,
 * automatically interpolating smoothly along `stairs[].path` across floor transitions.
 */
export function compileRoutePlayback(route: SavedRoute, plan: Plan): CompiledPlayback | null {
  if (!route.points || route.points.length < 2) return null;
  const stairs = resolvePlanStairs(plan);
  const cleaned = applyDetoursToRoute(route.points, plan);
  const rawPts: { x: number; z: number; floorY: number; lvIdx: number; onStair: boolean; slopePitch: number }[] = [];

  const pushPt = (x: number, z: number, floorY: number, lvIdx: number, onStair: boolean, slopePitch: number) => {
    const prev = rawPts[rawPts.length - 1];
    if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.01 && Math.abs(floorY - prev.floorY) < 0.01) return;
    rawPts.push({ x, z, floorY, lvIdx, onStair, slopePitch });
  };

  for (let i = 0; i < cleaned.length - 1; i++) {
    const a = cleaned[i];
    const b = cleaned[i + 1];
    if (a.lvIdx !== b.lvIdx) {
      const st = stairs.find(
        (s) =>
          (s.id === a.stairId || s.id === b.stairId) ||
          (s.fromIdx === a.lvIdx && s.toIdx === b.lvIdx) ||
          (s.fromIdx === b.lvIdx && s.toIdx === a.lvIdx),
      );
      if (st) {
        const up = st.fromIdx === a.lvIdx;
        const slopePitch = up ? 0.14 : -0.1;
        const steps = Math.max(18, Math.ceil(st.totalLen / 0.12));
        for (let k = 0; k <= steps; k++) {
          const s = up ? (st.totalLen * k) / steps : st.totalLen * (1 - k / steps);
          const sp = sampleStairAt(st, s);
          pushPt(sp.x, sp.z, sp.y, k < steps ? a.lvIdx : b.lvIdx, k > 0 && k < steps, slopePitch);
        }
        continue;
      }
    }
    const fy = levelFloorY(a.lvIdx, plan);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / 0.18));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      pushPt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, fy, a.lvIdx, false, 0);
    }
  }

  if (rawPts.length < 2) return null;

  // Build cumulative arc length first
  const arcS: number[] = [0];
  for (let i = 1; i < rawPts.length; i++) {
    const cur = rawPts[i];
    const prev = rawPts[i - 1];
    arcS.push(arcS[i - 1] + Math.hypot(cur.x - prev.x, cur.z - prev.z, cur.floorY - prev.floorY));
  }
  const totalLen = arcS[arcS.length - 1];

  // Wide arc-length look-ahead tangents (ignores tiny A* zigzags & hairpin reversals)
  const rawYaws: number[] = [];
  const rawPitches: number[] = [];
  let lastValidYaw = 0;
  if (rawPts.length >= 2) {
    const k0 = Math.min(rawPts.length - 1, 3);
    lastValidYaw = Math.atan2(-(rawPts[k0].x - rawPts[0].x), -(rawPts[k0].z - rawPts[0].z));
  }
  for (let i = 0; i < rawPts.length; i++) {
    const si = arcS[i];
    let back = i;
    while (back > 0 && si - arcS[back] < 0.95) back--;
    let fwd = i;
    while (fwd < rawPts.length - 1 && arcS[fwd] - si < 1.65) fwd++;
    if (fwd === back) {
      back = Math.max(0, i - 1);
      fwd = Math.min(rawPts.length - 1, i + 1);
    }
    const dx = rawPts[fwd].x - rawPts[back].x;
    const dz = rawPts[fwd].z - rawPts[back].z;
    const segLen = Math.hypot(dx, dz);
    if (segLen >= 0.35) {
      lastValidYaw = Math.atan2(-dx, -dz);
    }
    rawYaws.push(lastValidYaw);
    rawPitches.push(rawPts[i].slopePitch);
  }

  // Unwrap angles continuously so ±π never causes a sudden spin jump
  const unwrappedYaw: number[] = [rawYaws[0]];
  for (let i = 1; i < rawYaws.length; i++) {
    const diff = Math.atan2(
      Math.sin(rawYaws[i] - unwrappedYaw[i - 1]),
      Math.cos(rawYaws[i] - unwrappedYaw[i - 1]),
    );
    unwrappedYaw.push(unwrappedYaw[i - 1] + diff);
  }

  // Symmetric Gaussian smoothing over arc length (zero lag, super silky turns)
  const smoothByArc = (vals: number[], sigma: number): number[] => {
    const out: number[] = new Array(vals.length);
    const inv2s2 = 1 / (2 * sigma * sigma);
    const maxW = sigma * 3.0;
    for (let i = 0; i < vals.length; i++) {
      const si = arcS[i];
      let wSum = 0;
      let vSum = 0;
      for (let j = i; j >= 0 && si - arcS[j] <= maxW; j--) {
        const d = si - arcS[j];
        const w = Math.exp(-d * d * inv2s2);
        wSum += w;
        vSum += vals[j] * w;
      }
      for (let j = i + 1; j < vals.length && arcS[j] - si <= maxW; j++) {
        const d = arcS[j] - si;
        const w = Math.exp(-d * d * inv2s2);
        wSum += w;
        vSum += vals[j] * w;
      }
      out[i] = wSum > 0 ? vSum / wSum : vals[i];
    }
    return out;
  };

  let yawProfile = smoothByArc(unwrappedYaw, 1.75);
  // Forward-backward curvature limiter so no corner ever exceeds ~0.46 rad/m (~14°/s @ 0.54 m/s)
  const maxRadPerM = 0.46;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < yawProfile.length; i++) {
      const ds = Math.max(1e-3, arcS[i] - arcS[i - 1]);
      const lim = maxRadPerM * ds;
      const d = yawProfile[i] - yawProfile[i - 1];
      if (Math.abs(d) > lim) yawProfile[i] = yawProfile[i - 1] + Math.sign(d) * lim;
    }
    for (let i = yawProfile.length - 2; i >= 0; i--) {
      const ds = Math.max(1e-3, arcS[i + 1] - arcS[i]);
      const lim = maxRadPerM * ds;
      const d = yawProfile[i] - yawProfile[i + 1];
      if (Math.abs(d) > lim) yawProfile[i] = yawProfile[i + 1] + Math.sign(d) * lim;
    }
  }
  yawProfile = smoothByArc(yawProfile, 0.9);
  const pitchProfile = smoothByArc(rawPitches, 1.15);

  const samples: PlaybackSample[] = rawPts.map((cur, i) => {
    const s = arcS[i];
    const yaw = yawProfile[i];
    const tx = -Math.sin(yaw);
    const tz = -Math.cos(yaw);
    // Ultra-wide architectural breathing FOV centered around 100° (96° → 102°),
    // gently widening slightly around turns while keeping perspective smooth and steady
    const curRate =
      i > 0
        ? Math.abs(yawProfile[i] - yawProfile[i - 1]) / Math.max(0.05, s - arcS[i - 1])
        : 0;
    const turnWiden = Math.min(1, curRate / maxRadPerM) * 2.0;
    const breath = 99.0 + Math.sin(s * 0.45) * 1.8 + turnWiden;
    const fov = Math.max(96, Math.min(102, breath));
    return {
      ...cur,
      s,
      tx,
      tz,
      yaw,
      fov,
      slopePitch: pitchProfile[i],
    };
  });

  // Final gentle pass on FOV so zoom transitions are always silky smooth
  const fovSmooth = smoothByArc(
    samples.map((sp) => sp.fov),
    1.4,
  );
  samples.forEach((sp, i) => {
    sp.fov = fovSmooth[i];
  });

  return { name: route.name, samples, totalLen };
}

/**
 * Samples position, eye elevation (`1.55 m`), smoothed unwrapped heading yaw,
 * stair slope pitch, and gentle zoom FOV along a `CompiledPlayback` at arc distance `dist`.
 */
export function samplePlaybackAt(
  pb: CompiledPlayback,
  dist: number,
): {
  x: number;
  z: number;
  floorY: number;
  eyeY: number;
  yaw: number;
  slopePitch: number;
  fov: number;
  lvIdx: number;
  progress: number;
} {
  const s = Math.max(0, Math.min(pb.totalLen, dist));
  const arr = pb.samples;
  let lo = 0;
  let hi = arr.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = arr[lo];
  const b = arr[hi];
  const span = Math.max(1e-5, b.s - a.s);
  const t = Math.max(0, Math.min(1, (s - a.s) / span));
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const floorY = a.floorY + (b.floorY - a.floorY) * t;
  // yaw is already unwrapped continuously along arc length
  const yaw = a.yaw + (b.yaw - a.yaw) * t;
  const slopePitch = a.slopePitch + (b.slopePitch - a.slopePitch) * t;
  const fov = a.fov + (b.fov - a.fov) * t;
  return {
    x,
    z,
    floorY,
    eyeY: floorY + PLAYBACK_EYE_Y,
    yaw,
    slopePitch,
    fov,
    lvIdx: t < 0.5 ? a.lvIdx : b.lvIdx,
    progress: pb.totalLen > 1e-4 ? s / pb.totalLen : 0,
  };
}

function shouldSkipRoomForTour(name: string, rect: Rect): boolean {
  const area = (rect.x1 - rect.x0) * (rect.z1 - rect.z0);
  if (area < 0.45) return true;
  const low = name.toLowerCase();
  return /giếng trời|khoảng trống|chưa rõ|hố thang|thông tầng|cầu thang|tum thang|skylight|void/.test(low);
}

function pickBestWalkableInRect(
  grid: WalkGrid,
  rect: Rect,
  targetX: number,
  targetZ: number,
): [number, number] | null {
  const pad = 0.22;
  const xMin = rect.x0 + pad < rect.x1 - pad ? rect.x0 + pad : rect.x0;
  const xMax = rect.x0 + pad < rect.x1 - pad ? rect.x1 - pad : rect.x1;
  const zMin = rect.z0 + pad < rect.z1 - pad ? rect.z0 + pad : rect.z0;
  const zMax = rect.z0 + pad < rect.z1 - pad ? rect.z1 - pad : rect.z1;

  const c0 = Math.max(0, Math.floor((xMin - grid.x0) / grid.res));
  const c1 = Math.min(grid.cols - 1, Math.ceil((xMax - grid.x0) / grid.res));
  const r0 = Math.max(0, Math.floor((zMin - grid.z0) / grid.res));
  const r1 = Math.min(grid.rows - 1, Math.ceil((zMax - grid.z0) / grid.res));

  const clearanceScore = (c: number, r: number): number => {
    let score = 0;
    for (let rad = 1; rad <= 3; rad++) {
      let ok = true;
      for (let dr = -rad; dr <= rad && ok; dr++) {
        for (let dc = -rad; dc <= rad && ok; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nc < 0 || nr >= grid.rows || nc >= grid.cols || grid.blocked[nr * grid.cols + nc]) {
            ok = false;
          }
        }
      }
      if (ok) score += 1;
      else break;
    }
    return score;
  };

  let best: [number, number] | null = null;
  let bestCost = Infinity;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (grid.blocked[r * grid.cols + c]) continue;
      const wx = grid.x0 + (c + 0.5) * grid.res;
      const wz = grid.z0 + (r + 0.5) * grid.res;
      const dist = Math.hypot(wx - targetX, wz - targetZ);
      const clr = clearanceScore(c, r);
      // Prefer points near room center that also have comfortable clearance from walls/furniture
      const cost = dist - clr * 0.28;
      if (cost < bestCost) {
        bestCost = cost;
        best = [+wx.toFixed(2), +wz.toFixed(2)];
      }
    }
  }
  return best;
}

function pathLength(pts: [number, number][]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

function smoothAndResampleFlat(
  lvIdx: number,
  plan: Plan,
  raw: [number, number][],
  step = 0.72,
  mustVisit: [number, number][] = [],
): [number, number][] {
  if (raw.length < 2) return raw;
  const isMustVisit = (p: [number, number]) =>
    mustVisit.some((m) => Math.hypot(m[0] - p[0], m[1] - p[1]) < 0.14);
  // Remove near-duplicate vertices first (keep must-visit room centers)
  const dedup: [number, number][] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = dedup[dedup.length - 1];
    if (isMustVisit(raw[i]) || Math.hypot(raw[i][0] - prev[0], raw[i][1] - prev[1]) >= 0.08) {
      dedup.push(raw[i]);
    }
  }
  if (dedup.length < 2) return dedup;

  // One gentle safe Chaikin corner-rounding pass (preserves room-center dead-end stops)
  let work = dedup;
  if (work.length >= 3) {
    const smoothed: [number, number][] = [work[0]];
    for (let i = 0; i < work.length - 1; i++) {
      const a = work[i];
      const b = work[i + 1];
      const q: [number, number] = [+(a[0] * 0.75 + b[0] * 0.25).toFixed(3), +(a[1] * 0.75 + b[1] * 0.25).toFixed(3)];
      const r: [number, number] = [+(a[0] * 0.25 + b[0] * 0.75).toFixed(3), +(a[1] * 0.25 + b[1] * 0.75).toFixed(3)];
      if (i > 0 && !isMustVisit(a) && !segmentBlocked(lvIdx, plan, smoothed[smoothed.length - 1][0], smoothed[smoothed.length - 1][1], q[0], q[1])) {
        smoothed.push(q);
      }
      if (i < work.length - 2 && isMustVisit(b)) {
        smoothed.push(b);
      } else if (i < work.length - 2 && !segmentBlocked(lvIdx, plan, smoothed[smoothed.length - 1][0], smoothed[smoothed.length - 1][1], r[0], r[1])) {
        smoothed.push(r);
      }
    }
    const last = work[work.length - 1];
    if (!segmentBlocked(lvIdx, plan, smoothed[smoothed.length - 1][0], smoothed[smoothed.length - 1][1], last[0], last[1])) {
      smoothed.push(last);
      work = smoothed;
    }
  }

  // Uniform arc-length resampling along each valid segment, preserving corners so we never cut walls/furniture
  const out: [number, number][] = [work[0]];
  for (let i = 1; i < work.length; i++) {
    const a = work[i - 1];
    const b = work[i];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.08) continue;
    const prev = out[out.length - 1];
    if (segLen <= step * 1.15) {
      if (Math.hypot(b[0] - prev[0], b[1] - prev[1]) >= 0.2 || i === work.length - 1) {
        out.push([+b[0].toFixed(2), +b[1].toFixed(2)]);
      }
      continue;
    }
    const n = Math.ceil(segLen / step);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const px = +(a[0] + (b[0] - a[0]) * t).toFixed(2);
      const pz = +(a[1] + (b[1] - a[1]) * t).toFixed(2);
      const curPrev = out[out.length - 1];
      if (!segmentBlocked(lvIdx, plan, curPrev[0], curPrev[1], px, pz)) {
        out.push([px, pz]);
      } else {
        // Fall back to unrounded coordinate if 2-decimal rounding grazes an obstacle
        out.push([+(a[0] + (b[0] - a[0]) * t).toFixed(3), +(a[1] + (b[1] - a[1]) * t).toFixed(3)]);
      }
    }
  }

  // Ensure the exact start/end vertices match raw[0]/raw[last] cleanly
  const finalOut: [number, number][] = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = finalOut[finalOut.length - 1];
    const b = out[i];
    if (segmentBlocked(lvIdx, plan, a[0], a[1], b[0], b[1], OBSTACLE_CLR)) {
      const fix = findSafeDetour(lvIdx, plan, a[0], a[1], b[0], b[1]);
      if (fix && fix.path.length >= 2) {
        for (let k = 1; k < fix.path.length; k++) finalOut.push(fix.path[k]);
        continue;
      }
    }
    finalOut.push(b);
  }
  return finalOut;
}

/**
 * Generates a universal, deterministic, smooth multi-level tour route for ANY floorplan:
 * - Collects the cleanest walkable center point of each reachable room (skipping voids/skylights/shafts).
 * - Orders waypoints on each floor by real A* walking distance (nearest-neighbor + 2-opt refinement).
 * - Connects multiple floors seamlessly along the nearest compiled staircase endpoints.
 * - Smooths turns safely without clipping walls and resamples evenly for steady playback speed.
 */
export function buildAutoTourRoute(plan: Plan): RoutePoint[] {
  const ls = levelsOf(plan);
  if (!ls.length) return [];
  const stairs = resolvePlanStairs(plan);
  const grids = ls.map((_, i) => buildWalkGrid(i, plan, GRID_RES));

  const collectRoomWaypoints = (lvIdx: number): { x: number; z: number; isEntry: boolean; area: number }[] => {
    const lv = ls[lvIdx];
    const primaryGrid = grids[lvIdx];
    const out: { x: number; z: number; isEntry: boolean; area: number }[] = [];

    const doorOpenings = lv.openings.filter(
      (o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold',
    );
    const b = bounds(plan, lv);

    for (const r of lv.rooms) {
      if (shouldSkipRoomForTour(r.name, r)) continue;
      const area = (r.x1 - r.x0) * (r.z1 - r.z0);

      const cx = (r.x0 + r.x1) / 2;
      const cz = (r.z0 + r.z1) / 2;
      // Try generous safe clearance first; fall back to tighter clearance for compact WCs/balconies
      let pt = pickBestWalkableInRect(primaryGrid, r, cx, cz);
      if (!pt) {
        for (let i = 1; i < CLEARANCE_TIERS.length && !pt; i++) {
          const tightGrid = buildWalkGrid(lvIdx, plan, GRID_RES, CLEARANCE_TIERS[i]);
          pt = pickBestWalkableInRect(tightGrid, r, cx, cz);
        }
      }
      if (!pt) continue;
      // Skip duplicate waypoints at virtually the same spot (overlapping room polygons)
      if (out.some((w) => Math.hypot(w.x - pt![0], w.z - pt![1]) < 0.45)) continue;

      const rUse = useOf(r);
      const nearExteriorDoor = doorOpenings.some((o) => {
        const ox = (o.x0 + o.x1) / 2;
        const oz = (o.z0 + o.z1) / 2;
        const onOuter = Math.abs(ox - b.x0) < 0.45 || Math.abs(ox - b.x1) < 0.45 || Math.abs(oz - b.z0) < 0.45 || Math.abs(oz - b.z1) < 0.45;
        return onOuter && ox >= r.x0 - 0.35 && ox <= r.x1 + 0.35 && oz >= r.z0 - 0.35 && oz <= r.z1 + 0.35;
      });
      out.push({
        x: pt[0],
        z: pt[1],
        isEntry: rUse === 'entry' || nearExteriorDoor,
        area,
      });
    }
    return out;
  };

  const pairDist = (
    lvIdx: number,
    a: [number, number],
    b: [number, number],
    cache: Map<string, [number, number][] | null>,
  ): { dist: number; path: [number, number][] | null } => {
    const k = `${a[0]},${a[1]}->${b[0]},${b[1]}`;
    const kr = `${b[0]},${b[1]}->${a[0]},${a[1]}`;
    let p: [number, number][] | null | undefined = cache.get(k);
    if (p === undefined) {
      const rev = cache.get(kr);
      if (rev !== undefined) {
        p = rev ? [...rev].reverse() : null;
      } else {
        const safe = findSafeDetour(lvIdx, plan, a[0], a[1], b[0], b[1], grids[lvIdx]);
        p = safe ? safe.path : null;
      }
      cache.set(k, p);
    }
    return { dist: p ? pathLength(p) : Infinity, path: p };
  };

  const orderFloorPoints = (
    lvIdx: number,
    startPt: [number, number],
    targets: [number, number][],
    cache: Map<string, [number, number][] | null>,
  ): [number, number][] => {
    // Keep only targets reachable from startPt
    const reachable = targets.filter((t) => {
      if (Math.hypot(t[0] - startPt[0], t[1] - startPt[1]) < 0.35) return false;
      return Number.isFinite(pairDist(lvIdx, startPt, t, cache).dist);
    });
    if (!reachable.length) return [startPt];

    // Nearest-neighbor greedy open path
    const route: [number, number][] = [startPt];
    const used = new Array(reachable.length).fill(false);
    let cur = startPt;
    for (let step = 0; step < reachable.length; step++) {
      let bestIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < reachable.length; i++) {
        if (used[i]) continue;
        const d = pairDist(lvIdx, cur, reachable[i], cache).dist;
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      used[bestIdx] = true;
      cur = reachable[bestIdx];
      route.push(cur);
    }

    // 2-opt local optimization for shortest open tour (never crosses back unnecessarily)
    if (route.length >= 4) {
      let improved = true;
      let guard = 0;
      while (improved && guard++ < 16) {
        improved = false;
        for (let i = 1; i < route.length - 1; i++) {
          for (let j = i + 1; j < route.length; j++) {
            const dBefore =
              pairDist(lvIdx, route[i - 1], route[i], cache).dist +
              (j + 1 < route.length ? pairDist(lvIdx, route[j], route[j + 1], cache).dist : 0);
            const dAfter =
              pairDist(lvIdx, route[i - 1], route[j], cache).dist +
              (j + 1 < route.length ? pairDist(lvIdx, route[i], route[j + 1], cache).dist : 0);
            if (dAfter + 0.05 < dBefore) {
              const rev = route.slice(i, j + 1).reverse();
              route.splice(i, rev.length, ...rev);
              improved = true;
            }
          }
        }
      }
    }
    return route;
  };

  const result: RoutePoint[] = [];
  const visitedLevels = new Set<number>();
  let curLv = 0;
  let arrivalPt: [number, number] | null = null;
  let arrivalStairId: string | undefined;

  while (curLv >= 0 && curLv < ls.length && !visitedLevels.has(curLv)) {
    visitedLevels.add(curLv);
    const cache = new Map<string, [number, number][] | null>();
    const wps = collectRoomWaypoints(curLv);

    let startPt: [number, number] | null = arrivalPt;
    if (!startPt) {
      const entry = wps.find((w) => w.isEntry) || wps[0];
      if (entry) startPt = [entry.x, entry.z];
    }

    if (startPt) {
      const targets: [number, number][] = wps.map((w) => [w.x, w.z]);
      const ordered = orderFloorPoints(curLv, startPt, targets, cache);

      // Build flat path across all ordered waypoints on this floor
      let flatRaw: [number, number][] = [ordered[0]];
      for (let i = 0; i < ordered.length - 1; i++) {
        const seg = pairDist(curLv, ordered[i], ordered[i + 1], cache).path;
        if (seg && seg.length >= 2) {
          flatRaw.push(...seg.slice(1));
        }
      }

      // Check for a stair leading to an unvisited floor
      const nextStair = stairs.find(
        (st) =>
          (st.fromIdx === curLv && !visitedLevels.has(st.toIdx)) ||
          (st.toIdx === curLv && !visitedLevels.has(st.fromIdx)),
      );

      let stairExitPt: [number, number] | null = null;
      let nextLv = -1;
      let nextArrival: [number, number] | null = null;
      if (nextStair) {
        const goingUp = nextStair.fromIdx === curLv;
        stairExitPt = goingUp ? nextStair.path[0] : nextStair.path[nextStair.path.length - 1];
        nextArrival = goingUp ? nextStair.path[nextStair.path.length - 1] : nextStair.path[0];
        nextLv = goingUp ? nextStair.toIdx : nextStair.fromIdx;

        // Walk cleanly from last room waypoint to stair entry
        const lastFlat = flatRaw[flatRaw.length - 1];
        const toStair = pairDist(curLv, lastFlat, stairExitPt, cache).path;
        if (toStair && toStair.length >= 2) {
          flatRaw.push(...toStair.slice(1));
        } else if (Math.hypot(lastFlat[0] - stairExitPt[0], lastFlat[1] - stairExitPt[1]) > 0.15) {
          flatRaw.push(stairExitPt);
        }
      }

      const smoothPts = smoothAndResampleFlat(curLv, plan, flatRaw, 0.72, ordered);
      smoothPts.forEach((p, idx) => {
        const rp: RoutePoint = { lvIdx: curLv, x: p[0], z: p[1] };
        if (idx === 0 && arrivalStairId) rp.stairId = arrivalStairId;
        if (idx === smoothPts.length - 1 && nextStair) rp.stairId = nextStair.id;
        result.push(rp);
      });

      if (nextStair && nextArrival && nextLv >= 0) {
        curLv = nextLv;
        arrivalPt = nextArrival;
        arrivalStairId = nextStair.id;
        continue;
      }
    }
    break;
  }

  return result;
}
