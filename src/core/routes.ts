import type { Plan, Rect, RoutePoint, SavedRoute } from '../types/app';
import { bounds, cut, foot, levelFloorY, levelsOf, SOLID } from './plan';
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
  for (const ex of lv.extras || []) obs.push(foot(ex));
  return obs;
}

function getLevelPassableDoorRects(lvIdx: number, plan: Plan): Rect[] {
  const lv = levelsOf(plan)[lvIdx];
  if (!lv) return [];
  return lv.openings.filter(
    (o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold',
  );
}

const DOOR_PAD = 0.14;
const OBSTACLE_CLR = 0.12;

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
export function buildWalkGrid(lvIdx: number, plan: Plan, res = GRID_RES): WalkGrid {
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
  const obstacles = getLevelObstacles(lvIdx, plan);
  const doors = getLevelPassableDoorRects(lvIdx, plan);

  for (let r = 0; r < rows; r++) {
    const z = z0 + (r + 0.5) * res;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c + 0.5) * res;
      if (pointBlocked(obstacles, doors, x, z, OBSTACLE_CLR)) {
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
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.04) return false;
  const obstacles = getLevelObstacles(lvIdx, plan);
  const doors = getLevelPassableDoorRects(lvIdx, plan);
  const steps = Math.max(2, Math.ceil(len / 0.05));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (pointBlocked(obstacles, doors, ax + (bx - ax) * t, az + (bz - az) * t, OBSTACLE_CLR)) return true;
  }
  return false;
}

function simplifyPath(
  lvIdx: number,
  plan: Plan,
  pts: [number, number][],
): [number, number][] {
  if (pts.length <= 2) return pts;
  const out: [number, number][] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let best = i + 1;
    for (let j = pts.length - 1; j > i + 1; j--) {
      if (!segmentBlocked(lvIdx, plan, pts[i][0], pts[i][1], pts[j][0], pts[j][1])) {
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
): [number, number][] | null {
  const g = cachedGrid || buildWalkGrid(lvIdx, plan, GRID_RES);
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
      const tentative = gScore[cur] + cost;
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
    if (!segmentBlocked(lvIdx, plan, ax, az, raw[1][0], raw[1][1])) {
      raw[0] = [ax, az];
    }
    const last = raw.length - 1;
    if (!segmentBlocked(lvIdx, plan, raw[last - 1][0], raw[last - 1][1], bx, bz)) {
      raw[last] = [bx, bz];
    }
  }
  return simplifyPath(lvIdx, plan, raw);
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
    const blk = segmentBlocked(a.lvIdx, plan, a.x, a.z, b.x, b.z);
    const detour = blk ? findDetourAStar(a.lvIdx, plan, a.x, a.z, b.x, b.z, gridFor(a.lvIdx)) : null;
    out.push({ from: a, to: b, lvIdx: a.lvIdx, isStair: false, blocked: blk, detour });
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

  const samples: PlaybackSample[] = [];
  let acc = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const cur = rawPts[i];
    if (i > 0) {
      const prev = rawPts[i - 1];
      acc += Math.hypot(cur.x - prev.x, cur.z - prev.z, cur.floorY - prev.floorY);
    }
    // Look ahead slightly for smoother tangent turning
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const prev = rawPts[Math.max(0, i - 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const l = Math.hypot(dx, dz) || 1;
    samples.push({
      ...cur,
      s: acc,
      tx: dx / l,
      tz: dz / l,
    });
  }

  return { name: route.name, samples, totalLen: acc };
}

/**
 * Samples position, eye elevation (`1.55 m`), heading yaw, and stair slope pitch
 * along a `CompiledPlayback` at arc distance `dist`.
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
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const yaw = Math.atan2(-tx, -tz);
  const slopePitch = a.slopePitch + (b.slopePitch - a.slopePitch) * t;
  return {
    x,
    z,
    floorY,
    eyeY: floorY + PLAYBACK_EYE_Y,
    yaw,
    slopePitch,
    lvIdx: t < 0.5 ? a.lvIdx : b.lvIdx,
    progress: pb.totalLen > 1e-4 ? s / pb.totalLen : 0,
  };
}
