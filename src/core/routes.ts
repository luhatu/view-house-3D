import type { LevelPlan, Opening, Plan, Rect, RoutePoint, SavedRoute } from '../types/app';
import { computeLevelDoorClearance, DOOR_JAMB_INSET, resolveDoorMeta } from './doorAngle';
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

export interface FrontDoorInfo {
  found: boolean;
  frontTh: number;
  outwardX: number;
  outwardZ: number;
  doorCenterX: number;
  doorCenterZ: number;
}

export interface BuildingEnvelope {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  totalH: number;
  levelsCount: number;
}

/**
 * Finds the ground-floor exterior main door so default Toàn cảnh / Góc chéo and
 * walk-in views always reveal the front entrance regardless of plan orientation.
 */
export function findFrontDoorInfo(plan: Plan): FrontDoorInfo {
  const ls = levelsOf(plan);
  const lv0 = ls[0];
  if (!lv0) {
    return { found: false, frontTh: 0, outwardX: 0, outwardZ: 1, doorCenterX: 0, doorCenterZ: 0 };
  }
  const b = bounds(plan, lv0);
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;

  const isDoorType = (t: string) => t === 'door' || t === 'fold' || t === 'slidedoor';
  const isSwingOrRolling = (o: Opening) =>
    o.type === 'door' && (o.kind === 'rolling' || o.kind === 'swing' || !o.kind);
  const insideAnyRoom = (px: number, pz: number) =>
    lv0.rooms.some((r) => px > r.x0 + 0.01 && px < r.x1 - 0.01 && pz > r.z0 + 0.01 && pz < r.z1 - 0.01);

  const probeSides = (o: Opening) => {
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const ocx = (o.x0 + o.x1) / 2;
    const ocz = (o.z0 + o.z1) / 2;
    const probe = 0.28;
    if (hor) {
      const negIn = insideAnyRoom(ocx, o.z0 - probe);
      const posIn = insideAnyRoom(ocx, o.z1 + probe);
      const oneSideOut = negIn !== posIn;
      const nx = 0;
      const nz = oneSideOut ? (negIn ? 1 : -1) : Math.abs(o.z1 - b.z1) <= Math.abs(o.z0 - b.z0) ? 1 : -1;
      return { oneSideOut, nx, nz, ocx, ocz, len: o.x1 - o.x0 };
    }
    const negIn = insideAnyRoom(o.x0 - probe, ocz);
    const posIn = insideAnyRoom(o.x1 + probe, ocz);
    const oneSideOut = negIn !== posIn;
    const nx = oneSideOut ? (negIn ? 1 : -1) : Math.abs(o.x1 - b.x1) <= Math.abs(o.x0 - b.x0) ? 1 : -1;
    const nz = 0;
    return { oneSideOut, nx, nz, ocx, ocz, len: o.z1 - o.z0 };
  };

  // Explicit `main: true` override in JSON always wins.
  const explicitMain = lv0.openings.find((o) => isDoorType(o.type) && o.main === true);
  if (explicitMain) {
    const p = probeSides(explicitMain);
    return {
      found: true,
      frontTh: Math.atan2(p.nx, p.nz),
      outwardX: p.nx,
      outwardZ: p.nz,
      doorCenterX: p.ocx,
      doorCenterZ: p.ocz,
    };
  }

  const pickBest = (candidates: { o: Opening; p: ReturnType<typeof probeSides>; minDist: number }[]) => {
    let bestScore = -Infinity;
    let best: FrontDoorInfo | null = null;
    for (const { o, p, minDist } of candidates) {
      const touchesEntry = lv0.rooms.some((r) => {
        if (useOf(r) !== 'entry') return false;
        const dx = p.ocx - Math.max(r.x0, Math.min(p.ocx, r.x1));
        const dz = p.ocz - Math.max(r.z0, Math.min(p.ocz, r.z1));
        return Math.hypot(dx, dz) < 0.45;
      });
      const score =
        p.len * 2 +
        (o.kind === 'rolling' ? 3 : 0) +
        (touchesEntry ? 2.5 : 0) +
        (o.type === 'door' ? 1 : 0) -
        minDist * 4;
      if (score > bestScore) {
        bestScore = score;
        best = {
          found: true,
          frontTh: Math.atan2(p.nx, p.nz),
          outwardX: p.nx,
          outwardZ: p.nz,
          doorCenterX: p.ocx,
          doorCenterZ: p.ocz,
        };
      }
    }
    return best;
  };

  const doorList = lv0.openings.filter((o) => isDoorType(o.type));
  const distToOuter = (o: Opening) =>
    Math.min(
      Math.abs(o.z0 - b.z0),
      Math.abs(o.z1 - b.z1),
      Math.abs(o.x0 - b.x0),
      Math.abs(o.x1 - b.x1),
    );

  // Strictly select ground-floor doors where EXACTLY ONE side lies outside all rooms.
  const exteriorCandidates = doorList
    .map((o) => ({ o, p: probeSides(o), minDist: distToOuter(o) }))
    .filter((c) => c.p.oneSideOut);

  if (exteriorCandidates.length > 0) {
    const primary = exteriorCandidates.filter((c) => isSwingOrRolling(c.o));
    const chosen = pickBest(primary.length > 0 ? primary : exteriorCandidates);
    if (chosen) return chosen;
  }

  // Fallback for legacy plans without room rectangles covering the entrance: near outer bounds.
  const edgeCandidates = doorList
    .map((o) => ({ o, p: probeSides(o), minDist: distToOuter(o) }))
    .filter((c) => c.minDist <= 0.35);
  if (edgeCandidates.length > 0) {
    const primary = edgeCandidates.filter((c) => isSwingOrRolling(c.o));
    const chosen = pickBest(primary.length > 0 ? primary : edgeCandidates);
    if (chosen) return chosen;
  }

  const entryRoom = lv0.rooms.find((r) => useOf(r) === 'entry');
  if (entryRoom) {
    const dZ0 = Math.abs(entryRoom.z0 - b.z0);
    const dZ1 = Math.abs(entryRoom.z1 - b.z1);
    const dX0 = Math.abs(entryRoom.x0 - b.x0);
    const dX1 = Math.abs(entryRoom.x1 - b.x1);
    const minDist = Math.min(dZ0, dZ1, dX0, dX1);
    let nx = 0;
    let nz = 1;
    if (minDist === dZ1) { nx = 0; nz = 1; }
    else if (minDist === dZ0) { nx = 0; nz = -1; }
    else if (minDist === dX0) { nx = -1; nz = 0; }
    else { nx = 1; nz = 0; }
    return {
      found: false,
      frontTh: Math.atan2(nx, nz),
      outwardX: nx,
      outwardZ: nz,
      doorCenterX: (entryRoom.x0 + entryRoom.x1) / 2,
      doorCenterZ: (entryRoom.z0 + entryRoom.z1) / 2,
    };
  }

  return {
    found: false,
    frontTh: 0,
    outwardX: 0,
    outwardZ: 1,
    doorCenterX: cx,
    doorCenterZ: cz,
  };
}

/**
 * Returns the overall XZ footprint and approximate top elevation across all levels of a plan.
 */
export function getBuildingEnvelope(plan: Plan): BuildingEnvelope {
  const ls = levelsOf(plan);
  const b = bounds(plan);
  const topLv = ls[ls.length - 1];
  const topY = ls.length
    ? levelFloorY(ls.length - 1, plan) + (topLv?.ceil || 3) + 0.55
    : 3.55;
  return {
    x0: b.x0,
    z0: b.z0,
    x1: b.x1,
    z1: b.z1,
    cx: (b.x0 + b.x1) / 2,
    cz: (b.z0 + b.z1) / 2,
    halfW: Math.max(1.5, (b.x1 - b.x0) / 2),
    halfD: Math.max(1.5, (b.z1 - b.z0) / 2),
    totalH: Math.max(3.2, topY),
    levelsCount: Math.max(1, ls.length),
  };
}

/**
 * Returns true when `(x, z)` lies outside the bounding box of level `lvIdx` (exterior point).
 */
export function isPointExteriorToPlan(
  plan: Plan,
  lvIdx: number,
  x: number,
  z: number,
  margin = 0.08,
): boolean {
  const ls = levelsOf(plan);
  const lv = ls[lvIdx] || ls[0];
  if (!lv) return false;
  const b = bounds(plan, lv);
  return x < b.x0 - margin || x > b.x1 + margin || z < b.z0 - margin || z > b.z1 + margin;
}

export interface PlaybackSample {
  x: number;
  z: number;
  floorY: number;
  eyeY: number;
  lvIdx: number;
  s: number;
  tx: number;
  tz: number;
  yaw: number;
  fov: number;
  onStair: boolean;
  slopePitch: number;
  exterior: boolean;
  speedScale: number;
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
  for (const eq of lv.equipment || []) {
    if (eq.type === 'shaft') obs.push(eq);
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

function segIntersectsRect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  r: { x0: number; z0: number; x1: number; z1: number },
): boolean {
  const steps = Math.max(4, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true;
  }
  return false;
}

/**
 * Routes between two exterior points around the outside of the building box
 * (always picking the shorter perimeter side) when a straight line would pierce the walls.
 */
function routeAroundExteriorRect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  env: BuildingEnvelope,
  pad = 1.4,
): [number, number][] {
  const box = { x0: env.x0 - pad, z0: env.z0 - pad, x1: env.x1 + pad, z1: env.z1 + pad };
  if (!segIntersectsRect(ax, az, bx, bz, { x0: env.x0 - 0.15, z0: env.z0 - 0.15, x1: env.x1 + 0.15, z1: env.z1 + 0.15 })) {
    return [[ax, az], [bx, bz]];
  }
  const corners: [number, number][] = [
    [box.x0, box.z0],
    [box.x1, box.z0],
    [box.x1, box.z1],
    [box.x0, box.z1],
  ];
  // Simple shortest 0/1/2-corner path around the padded rectangle using BFS/Dijkstra on 6 nodes
  const nodes: [number, number][] = [[ax, az], [bx, bz], ...corners];
  const n = nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const used = new Array<boolean>(n).fill(false);
  dist[0] = 0;
  for (let step = 0; step < n; step++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!used[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === 1) break;
    used[u] = true;
    for (let v = 0; v < n; v++) {
      if (used[v] || u === v) continue;
      if (segIntersectsRect(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1], { x0: env.x0 - 0.1, z0: env.z0 - 0.1, x1: env.x1 + 0.1, z1: env.z1 + 0.1 })) {
        continue;
      }
      const nd = dist[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]);
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
      }
    }
  }
  if (!Number.isFinite(dist[1])) return [[ax, az], [bx, bz]];
  const out: [number, number][] = [];
  for (let cur = 1; cur !== -1; cur = prev[cur]) out.push(nodes[cur]);
  out.reverse();
  return out;
}

function nearestWalkableInsideDoor(
  plan: Plan,
  door: FrontDoorInfo,
  primaryGrid?: WalkGrid,
): [number, number] {
  const g = primaryGrid || buildWalkGrid(0, plan, GRID_RES);
  const offsets = [0.65, 0.9, 0.45, 1.2, 1.5];
  for (const off of offsets) {
    const tx = door.doorCenterX - door.outwardX * off;
    const tz = door.doorCenterZ - door.outwardZ * off;
    const c = Math.floor((tx - g.x0) / g.res);
    const r = Math.floor((tz - g.z0) / g.res);
    if (c >= 0 && r >= 0 && c < g.cols && r < g.rows && !g.blocked[r * g.cols + c]) {
      return [+(g.x0 + (c + 0.5) * g.res).toFixed(2), +(g.z0 + (r + 0.5) * g.res).toFixed(2)];
    }
  }
  const fallbackC = Math.floor((door.doorCenterX - door.outwardX * 0.7 - g.x0) / g.res);
  const fallbackR = Math.floor((door.doorCenterZ - door.outwardZ * 0.7 - g.z0) / g.res);
  const cell = nearestFreeCell(g, fallbackC, fallbackR, 12);
  if (cell) {
    return [+(g.x0 + (cell[0] + 0.5) * g.res).toFixed(2), +(g.z0 + (cell[1] + 0.5) * g.res).toFixed(2)];
  }
  return [+(door.doorCenterX - door.outwardX * 0.7).toFixed(2), +(door.doorCenterZ - door.outwardZ * 0.7).toFixed(2)];
}

/**
 * Builds a clean multi-point transition between an exterior waypoint and an indoor waypoint
 * on level 0 (or any floor via front door) by skirting the building exterior to the main door.
 */
function buildExteriorDoorBridge(
  extPt: RoutePoint,
  inPt: RoutePoint,
  plan: Plan,
  extToIn: boolean,
  primaryGrid?: WalkGrid,
): RoutePoint[] {
  const env = getBuildingEnvelope(plan);
  const door = findFrontDoorInfo(plan);
  const approachDist = 2.6;
  const ax = +(door.doorCenterX + door.outwardX * approachDist).toFixed(2);
  const az = +(door.doorCenterZ + door.outwardZ * approachDist).toFixed(2);
  const ox = +(door.doorCenterX + door.outwardX * 0.75).toFixed(2);
  const oz = +(door.doorCenterZ + door.outwardZ * 0.75).toFixed(2);
  const doorIn = nearestWalkableInsideDoor(plan, door, primaryGrid);
  const inFloorLv = inPt.lvIdx;
  const extY = extPt.eyeY ?? levelFloorY(extPt.lvIdx, plan) + PLAYBACK_EYE_Y;

  const extToDoorDist = Math.hypot(extPt.x - door.doorCenterX, extPt.z - door.doorCenterZ);
  const perim =
    extToDoorDist < 2.8
      ? [[extPt.x, extPt.z] as [number, number]]
      : routeAroundExteriorRect(extPt.x, extPt.z, ax, az, env, 1.45);
  const extChain: RoutePoint[] = perim.map(([px, pz], idx) => {
    const t = perim.length > 1 ? idx / (perim.length - 1) : 1;
    return {
      lvIdx: 0,
      x: +px.toFixed(2),
      z: +pz.toFixed(2),
      exterior: true,
      eyeY: +(extY + (PLAYBACK_EYE_Y - extY) * t).toFixed(2),
      speedScale: idx === perim.length - 1 ? 1.8 : 2.65,
      fov: idx === perim.length - 1 ? 82 : 70,
    };
  });

  const doorChain: RoutePoint[] = [
    ...(extToDoorDist > 1.05
      ? [
          {
            lvIdx: 0,
            x: ox,
            z: oz,
            exterior: true,
            eyeY: PLAYBACK_EYE_Y,
            lookAt: [doorIn[0], PLAYBACK_EYE_Y, doorIn[1]] as [number, number, number],
            speedScale: 1.38,
            fov: 92,
          },
        ]
      : []),
    {
      lvIdx: 0,
      x: +door.doorCenterX.toFixed(2),
      z: +door.doorCenterZ.toFixed(2),
      exterior: true,
      eyeY: PLAYBACK_EYE_Y,
      lookAt: [doorIn[0], PLAYBACK_EYE_Y, doorIn[1]],
      speedScale: 1.2,
      fov: 97,
    },
    { lvIdx: 0, x: doorIn[0], z: doorIn[1], fov: 99 },
  ];

  // Connect inside from doorIn -> inPt if on ground floor
  let insideSeg: RoutePoint[] = [];
  if (inFloorLv === 0) {
    const safe = findSafeDetour(0, plan, doorIn[0], doorIn[1], inPt.x, inPt.z, primaryGrid);
    if (safe && safe.path.length >= 2) {
      insideSeg = safe.path.slice(1).map(([px, pz]) => ({ lvIdx: 0, x: +px.toFixed(2), z: +pz.toFixed(2) }));
    } else {
      insideSeg = [{ lvIdx: 0, x: inPt.x, z: inPt.z }];
    }
  } else {
    insideSeg = [{ lvIdx: inFloorLv, x: inPt.x, z: inPt.z }];
  }
  if (insideSeg.length && inPt.stairId) {
    insideSeg[insideSeg.length - 1].stairId = inPt.stairId;
  }

  const full = [...extChain, ...doorChain, ...insideSeg];
  if (extToIn) return full;
  // Reverse cleanly for interior → exterior
  const rev = [...full].reverse().map((pt) => {
    const copy: RoutePoint = { ...pt };
    delete copy.lookAt;
    return copy;
  });
  return rev;
}

/**
 * Analyzes every consecutive pair of points in a route, flagging segments that cross
 * walls or furniture and computing A* detours (`0.1 m` grid) for those segments.
 * Exterior-to-exterior segments skip indoor wall checks; exterior↔interior transitions bridge through the main door.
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
    if (a.exterior && b.exterior) {
      out.push({ from: a, to: b, lvIdx: a.lvIdx, isStair: false, blocked: false, detour: null });
      continue;
    }
    if (a.exterior !== b.exterior) {
      const segDist = Math.hypot(b.x - a.x, b.z - a.z);
      if (segDist < 1.85 && (a.lookAt || b.lookAt)) {
        out.push({ from: a, to: b, lvIdx: a.lvIdx, isStair: false, blocked: false, detour: null });
        continue;
      }
      const bridge = a.exterior
        ? buildExteriorDoorBridge(a, b, plan, true, gridFor(0))
        : buildExteriorDoorBridge(b, a, plan, false, gridFor(0));
      out.push({
        from: a,
        to: b,
        lvIdx: a.lvIdx,
        isStair: false,
        blocked: false,
        detour: bridge.map((p) => [p.x, p.z]),
      });
      continue;
    }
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
 * Applies computed A* detours and exterior-to-door bridges to produce a clean obstacle-free route,
 * preserving exterior elevation, look-at, speed, and FOV metadata.
 */
export function applyDetoursToRoute(points: RoutePoint[], plan: Plan): RoutePoint[] {
  if (points.length < 2) return points;
  const grids = new Map<number, WalkGrid>();
  const gridFor = (lvIdx: number) => {
    let gr = grids.get(lvIdx);
    if (!gr) {
      gr = buildWalkGrid(lvIdx, plan, GRID_RES);
      grids.set(lvIdx, gr);
    }
    return gr;
  };
  const env = getBuildingEnvelope(plan);
  const out: RoutePoint[] = [{ ...points[0] }];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];

    if (a.exterior && b.exterior) {
      const ay = a.eyeY ?? levelFloorY(a.lvIdx, plan) + PLAYBACK_EYE_Y;
      const by = b.eyeY ?? levelFloorY(b.lvIdx, plan) + PLAYBACK_EYE_Y;
      // Only skirt around the building box when both endpoints stay below roofline AND have no explicit spiral lookAt
      const needSkirt = !a.lookAt && !b.lookAt && Math.min(ay, by) < env.totalH - 0.1;
      if (needSkirt) {
        const perim = routeAroundExteriorRect(a.x, a.z, b.x, b.z, env, 1.45);
        for (let k = 1; k < perim.length; k++) {
          const isLast = k === perim.length - 1;
          const t = perim.length > 1 ? k / (perim.length - 1) : 1;
          if (isLast) {
            out.push({ ...b });
          } else {
            out.push({
              lvIdx: a.lvIdx,
              x: +perim[k][0].toFixed(2),
              z: +perim[k][1].toFixed(2),
              exterior: true,
              eyeY: +(ay + (by - ay) * t).toFixed(2),
              speedScale: a.speedScale ?? 2.65,
              fov: a.fov ?? 70,
            });
          }
        }
      } else {
        out.push({ ...b });
      }
      continue;
    }

    if (a.exterior !== b.exterior) {
      const segDist = Math.hypot(b.x - a.x, b.z - a.z);
      // Direct doorway crossing (e.g. spiral entry already lined up straight through open main door) — never bounce back out!
      if (segDist < 1.85 && (a.lookAt || b.lookAt)) {
        out.push({ ...b });
        continue;
      }
      const bridge = a.exterior
        ? buildExteriorDoorBridge(a, b, plan, true, gridFor(0))
        : buildExteriorDoorBridge(b, a, plan, false, gridFor(0));
      for (let k = 1; k < bridge.length; k++) {
        out.push(bridge[k]);
      }
      continue;
    }

    if (a.lvIdx !== b.lvIdx) {
      out.push({ ...b });
      continue;
    }

    // Preserve indoor establishing-peek / shallow-pan / backward pull-out segments when clear
    if ((a.lookAt || b.lookAt) && !segmentBlocked(a.lvIdx, plan, a.x, a.z, b.x, b.z, 0.08)) {
      out.push({ ...b });
      continue;
    }

    const blk = segmentBlocked(a.lvIdx, plan, a.x, a.z, b.x, b.z, OBSTACLE_CLR);
    if (blk) {
      const safe = findSafeDetour(a.lvIdx, plan, a.x, a.z, b.x, b.z, gridFor(a.lvIdx));
      if (safe && safe.path.length >= 2) {
        for (let k = 1; k < safe.path.length; k++) {
          const pt: RoutePoint = {
            lvIdx: a.lvIdx,
            x: safe.path[k][0],
            z: safe.path[k][1],
          };
          if (k === safe.path.length - 1 && b.stairId) pt.stairId = b.stairId;
          out.push(pt);
        }
        continue;
      }
    }
    out.push({ ...b });
  }
  return out;
}

/**
 * Compiles a `SavedRoute` into dense arc-length parameterized 3D playback samples,
 * supporting both exterior aerial/spiral fly-ins (custom eyeY, lookAt, FOV, speedScale)
 * and smooth indoor multi-level traversal along `stairs[].path`.
 */
export function compileRoutePlayback(route: SavedRoute, plan: Plan): CompiledPlayback | null {
  if (!route.points || route.points.length < 2) return null;
  const stairs = resolvePlanStairs(plan);
  const env = getBuildingEnvelope(plan);
  const cleaned = applyDetoursToRoute(route.points, plan);

  interface RawSample {
    x: number;
    z: number;
    floorY: number;
    eyeY: number;
    lvIdx: number;
    onStair: boolean;
    slopePitch: number;
    exterior: boolean;
    lookAt?: [number, number, number];
    speedScale: number;
    explicitFov?: number;
  }

  const rawPts: RawSample[] = [];
  const pushPt = (pt: RawSample) => {
    const prev = rawPts[rawPts.length - 1];
    if (prev) {
      const moved = Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 0.01 || Math.abs(pt.eyeY - prev.eyeY) >= 0.01;
      const lookChanged =
        pt.lookAt && prev.lookAt
          ? Math.hypot(pt.lookAt[0] - prev.lookAt[0], pt.lookAt[1] - prev.lookAt[1], pt.lookAt[2] - prev.lookAt[2]) >= 0.04
          : Boolean(pt.lookAt) !== Boolean(prev.lookAt);
      if (!moved && !lookChanged) return;
    }
    rawPts.push(pt);
  };

  for (let i = 0; i < cleaned.length - 1; i++) {
    const a = cleaned[i];
    const b = cleaned[i + 1];

    if (a.exterior || b.exterior) {
      const aFy = levelFloorY(a.lvIdx, plan);
      const bFy = levelFloorY(b.lvIdx, plan);
      const aEy = a.eyeY ?? aFy + PLAYBACK_EYE_Y;
      const bEy = b.eyeY ?? bFy + PLAYBACK_EYE_Y;
      const len3 = Math.hypot(b.x - a.x, b.z - a.z, bEy - aEy);
      const n = Math.max(1, Math.ceil(len3 / 0.35));
      const aSp = a.speedScale ?? (a.exterior ? 2.65 : 1.0);
      const bSp = b.speedScale ?? (b.exterior ? 2.65 : 1.0);
      const aFov = a.fov;
      const bFov = b.fov;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        let lookAt: [number, number, number] | undefined;
        if (a.lookAt && b.lookAt) {
          lookAt = [
            a.lookAt[0] + (b.lookAt[0] - a.lookAt[0]) * t,
            a.lookAt[1] + (b.lookAt[1] - a.lookAt[1]) * t,
            a.lookAt[2] + (b.lookAt[2] - a.lookAt[2]) * t,
          ];
        } else if (a.lookAt || b.lookAt) {
          lookAt = a.lookAt || b.lookAt;
        }
        const explicitFov =
          aFov !== undefined && bFov !== undefined
            ? aFov + (bFov - aFov) * t
            : aFov !== undefined
              ? aFov + (99 - aFov) * t
              : bFov !== undefined
                ? 99 + (bFov - 99) * t
                : undefined;
        const isExt = k < n ? Boolean(a.exterior) : Boolean(b.exterior);
        pushPt({
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          floorY: aFy + (bFy - aFy) * t,
          eyeY: aEy + (bEy - aEy) * t,
          lvIdx: k < n ? a.lvIdx : b.lvIdx,
          onStair: false,
          slopePitch: 0,
          exterior: isExt,
          lookAt,
          speedScale: aSp + (bSp - aSp) * t,
          explicitFov,
        });
      }
      continue;
    }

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
          pushPt({
            x: sp.x,
            z: sp.z,
            floorY: sp.y,
            eyeY: sp.y + PLAYBACK_EYE_Y,
            lvIdx: k < steps ? a.lvIdx : b.lvIdx,
            onStair: k > 0 && k < steps,
            slopePitch,
            exterior: false,
            speedScale: 1,
          });
        }
        continue;
      }
    }
    const fy = levelFloorY(a.lvIdx, plan);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    let aLookEff = a.lookAt;
    if (!aLookEff && b.lookAt && len < 0.05 && rawPts.length >= 2) {
      const pPrev = rawPts[rawPts.length - 2];
      const pLast = rawPts[rawPts.length - 1];
      let hdx = pLast.x - pPrev.x;
      let hdz = pLast.z - pPrev.z;
      const hLen = Math.hypot(hdx, hdz);
      if (hLen < 0.04 && pPrev.lookAt) {
        hdx = pPrev.lookAt[0] - pLast.x;
        hdz = pPrev.lookAt[2] - pLast.z;
      }
      const nLen = Math.hypot(hdx, hdz);
      if (nLen > 0.04) {
        aLookEff = [
          a.x + (hdx / nLen) * 2.2,
          b.lookAt[1],
          a.z + (hdz / nLen) * 2.2,
        ];
      }
    }
    const isStationaryPan = len < 0.05 && Boolean(aLookEff && b.lookAt);
    const aSp = a.speedScale ?? 1;
    const bSp = b.speedScale ?? 1;
    const panY0 =
      isStationaryPan && aLookEff
        ? Math.atan2(-(aLookEff[0] - a.x), -(aLookEff[2] - a.z))
        : 0;
    const panY1 =
      isStationaryPan && b.lookAt
        ? Math.atan2(-(b.lookAt[0] - a.x), -(b.lookAt[2] - a.z))
        : 0;
    const panDy = isStationaryPan
      ? Math.atan2(Math.sin(panY1 - panY0), Math.cos(panY1 - panY0))
      : 0;
    const n = isStationaryPan
      ? Math.max(16, Math.ceil(Math.abs(panDy) / 0.06))
      : Math.max(1, Math.ceil(len / 0.18));
    const panR0 =
      isStationaryPan && aLookEff ? Math.hypot(aLookEff[0] - a.x, aLookEff[2] - a.z) : 0;
    const panR1 =
      isStationaryPan && b.lookAt ? Math.hypot(b.lookAt[0] - a.x, b.lookAt[2] - a.z) : 0;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // Uniform linear sweep for stationary room pans so left→right motion feels continuous and even.
      const eT = t;
      let lookAt: [number, number, number] | undefined;
      if (isStationaryPan && aLookEff && b.lookAt) {
        const y = panY0 + panDy * eT;
        const rad = Math.max(0.5, panR0 + (panR1 - panR0) * eT);
        lookAt = [
          a.x - Math.sin(y) * rad,
          aLookEff[1] + (b.lookAt[1] - aLookEff[1]) * eT,
          a.z - Math.cos(y) * rad,
        ];
      } else if (aLookEff && b.lookAt) {
        lookAt = [
          aLookEff[0] + (b.lookAt[0] - aLookEff[0]) * eT,
          aLookEff[1] + (b.lookAt[1] - aLookEff[1]) * eT,
          aLookEff[2] + (b.lookAt[2] - aLookEff[2]) * eT,
        ];
      } else if (aLookEff && k < n) {
        lookAt = aLookEff;
      } else if (b.lookAt && k > 0) {
        lookAt = b.lookAt;
      }
      pushPt({
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        floorY: fy,
        eyeY: fy + PLAYBACK_EYE_Y,
        lvIdx: a.lvIdx,
        onStair: false,
        slopePitch: 0,
        exterior: false,
        lookAt,
        speedScale: aSp + (bSp - aSp) * t,
        explicitFov:
          a.fov !== undefined && b.fov !== undefined
            ? a.fov + (b.fov - a.fov) * t
            : a.fov ?? b.fov,
      });
    }
  }

  if (rawPts.length < 2) return null;

  // Build cumulative arc length first (3D distance + virtual arc for stationary indoor turns/pans)
  const arcS: number[] = [0];
  for (let i = 1; i < rawPts.length; i++) {
    const cur = rawPts[i];
    const prev = rawPts[i - 1];
    let ds = Math.hypot(cur.x - prev.x, cur.z - prev.z, cur.eyeY - prev.eyeY);
    if (ds < 0.04 && cur.lookAt && !cur.exterior) {
      const y1 = Math.atan2(-(cur.lookAt[0] - cur.x), -(cur.lookAt[2] - cur.z));
      let y0 = y1;
      if (prev.lookAt) {
        y0 = Math.atan2(-(prev.lookAt[0] - prev.x), -(prev.lookAt[2] - prev.z));
      } else if (i >= 2) {
        const p2 = rawPts[i - 2];
        if (Math.hypot(prev.x - p2.x, prev.z - p2.z) > 0.05) {
          y0 = Math.atan2(-(prev.x - p2.x), -(prev.z - p2.z));
        }
      }
      const dAng = Math.abs(Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)));
      // Slightly generous virtual arc so engine3d maxYawRate (0.42 rad/s) tracks the full sweep cleanly.
      ds = Math.max(ds, dAng * 1.45);
    }
    arcS.push(arcS[i - 1] + ds);
  }
  const totalLen = arcS[arcS.length - 1];

  // Raw yaw & pitch: explicit lookAt for exterior fly-in AND indoor peek/pan/back-out,
  // smooth center-facing for manual exterior, and wide look-ahead tangents for normal indoor corridors.
  const rawYaws: number[] = [];
  const rawPitches: number[] = [];
  let lastValidYaw = 0;
  if (rawPts.length >= 2) {
    const first = rawPts[0];
    if (first.lookAt) {
      lastValidYaw = Math.atan2(-(first.lookAt[0] - first.x), -(first.lookAt[2] - first.z));
    } else {
      const k0 = Math.min(rawPts.length - 1, 3);
      lastValidYaw = Math.atan2(-(rawPts[k0].x - first.x), -(rawPts[k0].z - first.z));
    }
  }

  const defaultExtTargetY = env.totalH * 0.36;
  for (let i = 0; i < rawPts.length; i++) {
    const cur = rawPts[i];
    if (cur.lookAt) {
      const dx = cur.lookAt[0] - cur.x;
      const dy = cur.lookAt[1] - cur.eyeY;
      const dz = cur.lookAt[2] - cur.z;
      const horiz = Math.hypot(dx, dz);
      if (horiz > 0.15) {
        lastValidYaw = Math.atan2(-dx, -dz);
      }
      rawYaws.push(lastValidYaw);
      rawPitches.push(horiz > 0.15 ? Math.max(-0.85, Math.min(0.45, Math.atan2(dy, horiz))) : 0);
      continue;
    }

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

    if (cur.exterior) {
      // Manual exterior points gently face the building center so user orbits look cinematic automatically
      const cxDx = env.cx - cur.x;
      const cxDz = env.cz - cur.z;
      const horiz = Math.hypot(cxDx, cxDz);
      if (horiz > 0.5) {
        const lookYaw = Math.atan2(-cxDx, -cxDz);
        lastValidYaw = lookYaw;
        rawYaws.push(lookYaw);
        rawPitches.push(Math.max(-0.75, Math.min(0.35, Math.atan2(defaultExtTargetY - cur.eyeY, horiz))));
        continue;
      }
    }

    rawYaws.push(lastValidYaw);
    rawPitches.push(cur.slopePitch);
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

  // Symmetric Gaussian smoothing restricted to contiguous matching segments so hallway headings
  // never bleed into or truncate explicit indoor room-peek pans.
  const smoothLookAtByArc = (vals: number[], sigma: number): number[] => {
    const out: number[] = new Array(vals.length);
    const inv2s2 = 1 / (2 * sigma * sigma);
    const maxW = sigma * 3.0;
    for (let i = 0; i < vals.length; i++) {
      if (!rawPts[i].lookAt || rawPts[i].exterior) {
        out[i] = vals[i];
        continue;
      }
      const si = arcS[i];
      let wSum = 0;
      let vSum = 0;
      for (let j = i; j >= 0 && si - arcS[j] <= maxW; j--) {
        if (!rawPts[j].lookAt || rawPts[j].exterior) break;
        const d = si - arcS[j];
        const w = Math.exp(-d * d * inv2s2);
        wSum += w;
        vSum += vals[j] * w;
      }
      for (let j = i + 1; j < vals.length && arcS[j] - si <= maxW; j++) {
        if (!rawPts[j].lookAt || rawPts[j].exterior) break;
        const d = arcS[j] - si;
        const w = Math.exp(-d * d * inv2s2);
        wSum += w;
        vSum += vals[j] * w;
      }
      out[i] = wSum > 0 ? vSum / wSum : vals[i];
    }
    return out;
  };

  const yawWide = smoothByArc(unwrappedYaw, 1.55);
  const yawTight = smoothByArc(unwrappedYaw, 0.14);
  const yawIndoorLook = smoothLookAtByArc(unwrappedYaw, 0.08);
  let yawProfile = yawWide.map((v, i) =>
    rawPts[i].lookAt ? (rawPts[i].exterior ? yawTight[i] : yawIndoorLook[i]) : v,
  );
  // Forward-backward curvature limiter so indoor corners stay calm while explicit lookAt peeks/pans stay crisp
  const maxRadPerM = 0.46;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < yawProfile.length; i++) {
      if (rawPts[i].lookAt && !rawPts[i].exterior) continue;
      const ds = Math.max(1e-3, arcS[i] - arcS[i - 1]);
      const lim = maxRadPerM * ds;
      const d = yawProfile[i] - yawProfile[i - 1];
      if (Math.abs(d) > lim) yawProfile[i] = yawProfile[i - 1] + Math.sign(d) * lim;
    }
    for (let i = yawProfile.length - 2; i >= 0; i--) {
      if (rawPts[i].lookAt && !rawPts[i].exterior) continue;
      const ds = Math.max(1e-3, arcS[i + 1] - arcS[i]);
      const lim = maxRadPerM * ds;
      const d = yawProfile[i] - yawProfile[i + 1];
      if (Math.abs(d) > lim) yawProfile[i] = yawProfile[i + 1] + Math.sign(d) * lim;
    }
  }
  const yawWideFinal = smoothByArc(yawProfile, 0.85);
  const yawTightFinal = smoothByArc(yawProfile, 0.1);
  const yawIndoorLookFinal = smoothLookAtByArc(yawProfile, 0.06);
  yawProfile = yawWideFinal.map((v, i) =>
    rawPts[i].lookAt ? (rawPts[i].exterior ? yawTightFinal[i] : yawIndoorLookFinal[i]) : v,
  );
  const pitchProfile = smoothByArc(rawPitches, 1.05);
  const speedProfile = smoothByArc(
    rawPts.map((p) => p.speedScale),
    1.5,
  );

  const rawFovs = rawPts.map((cur, i) => {
    if (cur.explicitFov !== undefined) return cur.explicitFov;
    const s = arcS[i];
    const curRate =
      i > 0
        ? Math.abs(yawProfile[i] - yawProfile[i - 1]) / Math.max(0.05, s - arcS[i - 1])
        : 0;
    const turnWiden = Math.min(1, curRate / maxRadPerM) * 2.0;
    const breath = 99.0 + Math.sin(s * 0.45) * 1.8 + turnWiden;
    return Math.max(96, Math.min(102, breath));
  });
  const fovSmooth = smoothByArc(rawFovs, 1.6);

  const samples: PlaybackSample[] = rawPts.map((cur, i) => {
    const s = arcS[i];
    const yaw = yawProfile[i];
    return {
      x: cur.x,
      z: cur.z,
      floorY: cur.floorY,
      eyeY: cur.eyeY,
      lvIdx: cur.lvIdx,
      s,
      tx: -Math.sin(yaw),
      tz: -Math.cos(yaw),
      yaw,
      fov: fovSmooth[i],
      onStair: cur.onStair,
      slopePitch: pitchProfile[i],
      exterior: cur.exterior,
      speedScale: Math.max(0.8, speedProfile[i]),
    };
  });

  const compiled: CompiledPlayback = { name: route.name, samples, totalLen };

  // Cap exterior fly-in time (at 1× speed) without altering shorter tours or door-entry deceleration.
  const entryIdx = samples.findIndex((sp) => !sp.exterior);
  if (samples[0]?.exterior && entryIdx > 0) {
    const maxSec = maxExteriorTourSeconds(env.levelsCount);
    const baseSec = measureExteriorTourSeconds(compiled);
    if (baseSec > maxSec) {
      const targetSec = Math.max(2, maxSec - 0.25);
      const baseSpeeds = samples.map((sp) => sp.speedScale);
      const entryDist = samples[entryIdx].s;
      const applyBoost = (boost: number) => {
        for (let i = 0; i < entryIdx; i++) {
          const u = entryDist > 1e-4 ? samples[i].s / entryDist : 1;
          let w = 1;
          if (u > 0.72) {
            const t = Math.min(1, (u - 0.72) / 0.24);
            w = 1 - t * t * (3 - 2 * t);
          }
          samples[i].speedScale = baseSpeeds[i] * (1 + (boost - 1) * w);
        }
      };
      let lo = 1.0;
      let hi = 4.5;
      for (let it = 0; it < 20; it++) {
        const mid = (lo + hi) * 0.5;
        applyBoost(mid);
        if (measureExteriorTourSeconds(compiled) > targetSec) lo = mid;
        else hi = mid;
      }
      applyBoost(hi);
    }
  }

  return compiled;
}

/**
 * Maximum allowed real-time exterior fly-in duration (at 1× speed) before crossing the main door.
 */
export function maxExteriorTourSeconds(levelsCount: number): number {
  if (levelsCount >= 3) return 60;
  if (levelsCount === 2) return 40;
  return 20;
}

/**
 * Deterministically simulates `engine3d.ts` playback at 1× speed to measure exact elapsed
 * seconds from tour start until stepping from exterior into the building.
 */
export function measureExteriorTourSeconds(pb: CompiledPlayback, dt = 1 / 60): number {
  let dist = 0;
  let elapsed = 0;
  const start = samplePlaybackAt(pb, 0);
  if (!start.exterior) return 0;
  let smoothYaw = start.yaw;
  while (dist < pb.totalLen - 0.01 && elapsed < 600) {
    const previewSp = samplePlaybackAt(pb, dist);
    if (!previewSp.exterior) return elapsed;
    const turnDelta = Math.atan2(
      Math.sin(previewSp.yaw - smoothYaw),
      Math.cos(previewSp.yaw - smoothYaw),
    );
    elapsed += dt;
    const u = Math.min(1, elapsed / 1.2);
    const ramp = u * u * (3 - 2 * u);
    const turnEase = previewSp.exterior
      ? 1 - 0.15 * Math.min(1, Math.abs(turnDelta) / 0.85)
      : 1 - 0.5 * Math.min(1, Math.abs(turnDelta) / 0.65);
    const moveSpeed = 0.54 * ramp * turnEase * previewSp.speedScale;
    dist = Math.min(pb.totalLen, dist + moveSpeed * dt);
    const sp = samplePlaybackAt(pb, dist);
    const dYaw = Math.atan2(Math.sin(sp.yaw - smoothYaw), Math.cos(sp.yaw - smoothYaw));
    const maxYawRate = sp.exterior ? 1.05 : 0.42;
    const yawGain = sp.exterior ? 2.6 : 1.35;
    const yawStep = Math.min(Math.abs(dYaw) * yawGain, maxYawRate) * dt;
    smoothYaw += Math.sign(dYaw) * Math.min(Math.abs(dYaw), yawStep);
  }
  return elapsed;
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
  exterior: boolean;
  speedScale: number;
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
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    floorY: a.floorY + (b.floorY - a.floorY) * t,
    eyeY: a.eyeY + (b.eyeY - a.eyeY) * t,
    yaw: a.yaw + (b.yaw - a.yaw) * t,
    slopePitch: a.slopePitch + (b.slopePitch - a.slopePitch) * t,
    fov: a.fov + (b.fov - a.fov) * t,
    lvIdx: t < 0.5 ? a.lvIdx : b.lvIdx,
    progress: pb.totalLen > 1e-4 ? s / pb.totalLen : 0,
    exterior: t < 0.5 ? a.exterior : b.exterior,
    speedScale: a.speedScale + (b.speedScale - a.speedScale) * t,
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
 * Builds the descending counter-clockwise (when viewed from above +Y) exterior spiral fly-in
 * wrapping around the entire building envelope before entering straight through the open front door.
 * In Three.js (+X right, +Z south/front), `x = cx + rx*sin(θ), z = cz + rz*cos(θ)` with increasing θ
 * orbits strictly counter-clockwise: Front(+Z) → Right(+X) → Back(-Z) → Left(-X) → Front(+Z).
 */
export function buildExteriorSpiralPoints(
  plan: Plan,
  door: FrontDoorInfo,
  doorInside: [number, number],
): RoutePoint[] {
  const env = getBuildingEnvelope(plan);
  // 1F: 1.0 turn, 2F: 1.5 turns, 3F: 2.0 turns, 4+F: up to 2.6 turns
  const turns = Math.min(2.6, 1.0 + Math.max(0, env.levelsCount - 1) * 0.5);
  const baseClear = Math.max(4.5, Math.min(8.5, Math.max(env.halfW, env.halfD) * 0.72 + 2.8));
  const rx = env.halfW + baseClear;
  const rz = env.halfD + baseClear;
  const approachDist = Math.min(3.5, Math.max(2.5, baseClear * 0.55));
  const approachX = door.doorCenterX + door.outwardX * approachDist;
  const approachZ = door.doorCenterZ + door.outwardZ * approachDist;

  // Finish the CCW spiral aligned right in front of the main door axis
  const endAngle = Math.atan2(approachX - env.cx, approachZ - env.cz);
  const startAngle = endAngle - turns * Math.PI * 2;
  const steps = Math.max(36, Math.round(turns * 36));
  const startY = Math.max(env.totalH * 1.28, 6.0);
  const endY = PLAYBACK_EYE_Y;
  const outerSpeedScale = Math.min(6.3, Math.max(4.1, Math.max(rx, rz) * 0.42 * 1.2));

  const out: RoutePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = startAngle + (endAngle - startAngle) * t;
    // Slight wide pull-out near the top that curves smoothly into the front walkway at t ∈ [0.80, 1.0]
    const topExpand = 1 + 0.16 * Math.pow(1 - t, 1.3);
    let px = env.cx + rx * topExpand * Math.sin(theta);
    let pz = env.cz + rz * topExpand * Math.cos(theta);
    if (t > 0.8) {
      const u = (t - 0.8) / 0.2;
      const s = u * u * (3 - 2 * u);
      px = px + (approachX - px) * s;
      pz = pz + (approachZ - pz) * s;
    }

    // Smooth monotonic descent from above roofline down to human eye level (1.55 m)
    const descT = Math.pow(t, 0.92);
    const eyeY = startY + (endY - startY) * descT;

    // Look at building center while orbiting, blending smoothly toward the open front door on final approach
    const centerTargetY = env.totalH * (0.48 - 0.18 * t);
    let lx = env.cx;
    let ly = centerTargetY;
    let lz = env.cz;
    if (t > 0.72) {
      const u = (t - 0.72) / 0.28;
      const s = u * u * (3 - 2 * u);
      lx = lx + (door.doorCenterX - lx) * s;
      ly = ly + (PLAYBACK_EYE_Y - ly) * s;
      lz = lz + (door.doorCenterZ - lz) * s;
    }

    // Higher speed on outer aerial arc (+20% brisk orbit, HUD stays 1×), easing smoothly into the front door
    let speedScale = outerSpeedScale;
    if (t > 0.78) {
      const u = (t - 0.78) / 0.22;
      const s = u * u * (3 - 2 * u);
      speedScale = outerSpeedScale + (1.86 - outerSpeedScale) * s;
    }

    // Crisp architectural exterior lens (~68°), easing gently wider as we line up with the doorway
    let fov = 68;
    if (t > 0.82) {
      const u = (t - 0.82) / 0.18;
      fov = 68 + (80 - 68) * (u * u * (3 - 2 * u));
    }

    out.push({
      lvIdx: 0,
      x: +px.toFixed(2),
      z: +pz.toFixed(2),
      exterior: true,
      eyeY: +eyeY.toFixed(2),
      lookAt: [+lx.toFixed(2), +ly.toFixed(2), +lz.toFixed(2)],
      speedScale: +speedScale.toFixed(2),
      fov: +fov.toFixed(1),
    });
  }

  // Straight smooth single-pass entry right through the open main door (doors rest >95% open)
  const ox = door.doorCenterX + door.outwardX * 0.85;
  const oz = door.doorCenterZ + door.outwardZ * 0.85;
  out.push(
    {
      lvIdx: 0,
      x: +ox.toFixed(2),
      z: +oz.toFixed(2),
      exterior: true,
      eyeY: PLAYBACK_EYE_Y,
      lookAt: [doorInside[0], PLAYBACK_EYE_Y, doorInside[1]],
      speedScale: 1.44,
      fov: 90,
    },
    {
      lvIdx: 0,
      x: +door.doorCenterX.toFixed(2),
      z: +door.doorCenterZ.toFixed(2),
      exterior: true,
      eyeY: PLAYBACK_EYE_Y,
      lookAt: [doorInside[0], PLAYBACK_EYE_Y, doorInside[1]],
      speedScale: 1.2,
      fov: 96,
    },
    {
      lvIdx: 0,
      x: doorInside[0],
      z: doorInside[1],
      fov: 99,
    },
  );

  return out;
}

/**
 * Generates a universal, deterministic, smooth multi-level tour route for ANY floorplan:
 * - Starts outside with a descending counter-clockwise orbital spiral (1+ turns for tall buildings).
 * - Flies down straight in front of the main door and enters through the open doorway.
 * - Visits the cleanest walkable center point of every reachable room across all floors via A* & stairs.
 */
export function buildAutoTourRoute(plan: Plan): RoutePoint[] {
  const ls = levelsOf(plan);
  if (!ls.length) return [];
  const stairs = resolvePlanStairs(plan);
  const grids = ls.map((_, i) => buildWalkGrid(i, plan, GRID_RES));
  const door = findFrontDoorInfo(plan);
  const doorInside = nearestWalkableInsideDoor(plan, door, grids[0]);

  interface RoomWp {
    x: number;
    z: number;
    isEntry: boolean;
    area: number;
    peek?: {
      outside: [number, number];
      door: [number, number];
      shallow: [number, number];
      lookLeft: [number, number, number];
      lookRight: [number, number, number];
    };
  }

  const distPointToSeg = (
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
  ): number => {
    const vx = bx - ax;
    const vz = bz - az;
    const l2 = vx * vx + vz * vz;
    if (l2 < 1e-8) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
    return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
  };

  const getDoorLeafSegments = (
    lv: LevelPlan,
    opening: Opening,
    openingIndex: number,
    doorClearanceMap: Map<number, { restDeg: number; restDeg2?: number }>,
  ): [number, number, number, number][] => {
    if (opening.type !== 'door' || opening.kind === 'rolling') return [];
    const meta = resolveDoorMeta(opening);
    const len = meta.hor ? opening.x1 - opening.x0 : opening.z1 - opening.z0;
    const info = doorClearanceMap.get(openingIndex);
    const segs: [number, number, number, number][] = [];

    const addLeaf = (side: -1 | 1, restDeg: number, leafLen: number) => {
      const th = (restDeg * Math.PI) / 180;
      if (meta.hor) {
        const hx = side < 0 ? opening.x0 + DOOR_JAMB_INSET : opening.x1 - DOOR_JAMB_INSET;
        const hz = meta.localOpensSign > 0 ? opening.z1 : opening.z0;
        const tx = hx + -side * leafLen * Math.cos(th);
        const tz = hz + meta.localOpensSign * leafLen * Math.sin(th);
        segs.push([hx, hz, tx, tz]);
      } else {
        const wNormX = -meta.localOpensSign;
        const hx = wNormX > 0 ? opening.x1 : opening.x0;
        const hz = side < 0 ? opening.z0 + DOOR_JAMB_INSET : opening.z1 - DOOR_JAMB_INSET;
        const tx = hx + wNormX * leafLen * Math.sin(th);
        const tz = hz + -side * leafLen * Math.cos(th);
        segs.push([hx, hz, tx, tz]);
      }
    };

    const usable = Math.max(0.2, len - DOOR_JAMB_INSET * 2);
    if (meta.leaves === 2) {
      addLeaf(1, info?.restDeg ?? 110, usable / 2);
      addLeaf(-1, info?.restDeg2 ?? 110, usable / 2);
    } else {
      addLeaf(meta.hingeSide, info?.restDeg ?? 110, usable);
    }
    return segs;
  };

  const levelDoorClearanceCache = new Map<number, Map<number, { restDeg: number; restDeg2?: number }>>();
  const getDoorClearanceMap = (lvIdx: number) => {
    let m = levelDoorClearanceCache.get(lvIdx);
    if (!m) {
      m = new Map();
      const res = computeLevelDoorClearance(ls[lvIdx]);
      for (const r of res.byIndex.values()) m.set(r.openingIndex, { restDeg: r.restDeg, restDeg2: r.restDeg2 });
      levelDoorClearanceCache.set(lvIdx, m);
    }
    return m;
  };

  const findCompactRoomPeek = (
    lvIdx: number,
    room: Plan['rooms'][number],
    area: number,
  ): RoomWp['peek'] | undefined => {
    const lv = ls[lvIdx];
    const w = room.x1 - room.x0;
    const d = room.z1 - room.z0;
    const rUse = useOf(room);
    const isWc = rUse === 'wc' || /\b(wc|toilet|vệ sinh|nhà tắm|phòng tắm)\b/i.test(room.name);
    // Never treat hallways, stair landings, stairwells, balconies, or open-plan living/dining/kitchen as enclosed compact rooms to peek into
    const isTransitOrOpen =
      room.floor === 'out' ||
      rUse === 'hall' ||
      rUse === 'entry' ||
      rUse === 'balcony' ||
      /\b(hành lang|sảnh|cầu thang|thang|tum|phòng ăn|ăn|khách|bếp)\b/i.test(room.name);
    const isCompact = isWc || (!isTransitOrOpen && area <= 5.5);
    if (!isCompact) return undefined;

    const passable = lv.openings
      .map((o, idx) => ({ o, idx }))
      .filter(({ o }) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold');
    const primaryGrid = grids[lvIdx];
    const isFree = (x: number, z: number, clr = OBSTACLE_CLR): boolean => {
      const g = clr === OBSTACLE_CLR ? primaryGrid : buildWalkGrid(lvIdx, plan, GRID_RES, clr);
      const c = Math.floor((x - g.x0) / g.res);
      const r = Math.floor((z - g.z0) / g.res);
      return c >= 0 && r >= 0 && c < g.cols && r < g.rows && !g.blocked[r * g.cols + c];
    };
    const roomAt = (x: number, z: number) =>
      lv.rooms.find(
        (rm) => rm !== room && x >= rm.x0 && x <= rm.x1 && z >= rm.z0 && z <= rm.z1,
      );

    let bestDoor: {
      opening: Opening;
      openingIndex: number;
      ox: number;
      oz: number;
      ix: number;
      iz: number;
      depth: number;
      outside: [number, number];
      score: number;
    } | null = null;

    for (const { o, idx } of passable) {
      const ox = (o.x0 + o.x1) / 2;
      const oz = (o.z0 + o.z1) / 2;
      const dx = ox - Math.max(room.x0, Math.min(ox, room.x1));
      const dz = oz - Math.max(room.z0, Math.min(oz, room.z1));
      const dist = Math.hypot(dx, dz);
      if (dist > 0.42) continue;
      // Inward normal pointing from door edge into the room
      const dLeft = Math.abs(ox - room.x0);
      const dRight = Math.abs(ox - room.x1);
      const dTop = Math.abs(oz - room.z0);
      const dBot = Math.abs(oz - room.z1);
      const m = Math.min(dLeft, dRight, dTop, dBot);
      let ix = 0;
      let iz = 0;
      let depth = d;
      if (m === dLeft) { ix = 1; depth = w; }
      else if (m === dRight) { ix = -1; depth = w; }
      else if (m === dTop) { iz = 1; depth = d; }
      else { iz = -1; depth = d; }

      // Probe immediately outside the door to verify we are stepping into a larger/circulation space, never into another WC or smaller room
      const adj = roomAt(ox - ix * 0.45, oz - iz * 0.45);
      if (adj) {
        const adjUse = useOf(adj);
        const adjArea = (adj.x1 - adj.x0) * (adj.z1 - adj.z0);
        const adjIsWc = adjUse === 'wc' || /\b(wc|toilet|vệ sinh|nhà tắm|phòng tắm)\b/i.test(adj.name);
        if (adjIsWc) continue;
        if (adjUse !== 'hall' && adjUse !== 'entry' && adjArea < area * 0.85) continue;
      }

      // Compute safe outside establishing viewpoint ~0.9–1.4 m back from the doorway, staying inside the adjacent room
      let outside: [number, number] | null = null;
      const tryOffsets = (offs: number[], clr: number) => {
        for (const off of offs) {
          const tx = ox - ix * off;
          const tz = oz - iz * off;
          if (adj) {
            const margin = 0.22;
            if (
              tx < adj.x0 + margin ||
              tx > adj.x1 - margin ||
              tz < adj.z0 + margin ||
              tz > adj.z1 - margin
            ) {
              continue;
            }
          }
          if (isFree(tx, tz, clr) && !segmentBlocked(lvIdx, plan, tx, tz, ox, oz, clr)) {
            outside = [+tx.toFixed(2), +tz.toFixed(2)];
            return;
          }
        }
      };
      tryOffsets([1.35, 1.12, 0.92, 0.74, 0.58], OBSTACLE_CLR);
      if (!outside) tryOffsets([1.05, 0.85, 0.65, 0.5], 0.14);
      if (!outside) continue;

      const adjBonus =
        adj && (useOf(adj) === 'hall' || useOf(adj) === 'entry')
          ? 2
          : adj
            ? 1
            : 0;
      const score = adjBonus * 10 - dist * 4;
      if (!bestDoor || score > bestDoor.score) {
        bestDoor = { opening: o, openingIndex: idx, ox, oz, ix, iz, depth, outside, score };
      }
    }
    if (!bestDoor) return undefined;

    const { opening, openingIndex, ox, oz, ix, iz, depth, outside } = bestDoor;
    // Right-hand unit vector when walking inward along (ix, iz) in Three.js (+Y up): forward × up = (-iz, ix).
    const rx = -iz;
    const rz = ix;

    const obs = getLevelObstacles(lvIdx, plan);
    const doorClearMap = getDoorClearanceMap(lvIdx);
    const leafSegs = getDoorLeafSegments(lv, opening, openingIndex, doorClearMap);
    const doorHalfSpan =
      Math.abs(rx) > 0.5
        ? (opening.x1 - opening.x0) * 0.5
        : (opening.z1 - opening.z0) * 0.5;
    const maxJambShift = Math.max(0, doorHalfSpan - 0.16);

    const pointClearRaw = (px: number, pz: number, clr: number): boolean => {
      for (const rect of obs) {
        const dx = px - Math.max(rect.x0, Math.min(px, rect.x1));
        const dz = pz - Math.max(rect.z0, Math.min(pz, rect.z1));
        if (dx * dx + dz * dz < clr * clr) return false;
      }
      for (const [ax, az, bx, bz] of leafSegs) {
        if (distPointToSeg(px, pz, ax, az, bx, bz) < Math.min(clr, 0.14)) return false;
      }
      return true;
    };

    const maxShallow = Math.min(0.58, Math.max(0.32, depth * 0.34));
    const shallowOffsets = [maxShallow, Math.max(0.3, maxShallow * 0.78), 0.28];
    const rightOffsets = [0.18, 0.15, 0.12, 0.1, 0.06, 0.03, 0];

    let shallow: [number, number] | null = null;
    let chosenShift = 0;
    for (const clr of [0.18, 0.14, 0.1]) {
      for (const off of shallowOffsets) {
        for (const ro of rightOffsets) {
          // Keep shift inside the doorway frame clearance if standing near the doorway wall
          if (ro > 0 && off < 0.45 && ro > maxJambShift + 0.04) continue;
          const tx = ox + ix * off + rx * ro;
          const tz = oz + iz * off + rz * ro;
          if (
            tx < room.x0 + 0.18 ||
            tx > room.x1 - 0.18 ||
            tz < room.z0 + 0.18 ||
            tz > room.z1 - 0.18
          ) {
            continue;
          }
          const doorPx = ox + rx * Math.min(ro, maxJambShift);
          const doorPz = oz + rz * Math.min(ro, maxJambShift);
          if (
            pointClearRaw(tx, tz, clr) &&
            !segmentBlocked(lvIdx, plan, outside[0], outside[1], doorPx, doorPz, 0.08) &&
            !segmentBlocked(lvIdx, plan, doorPx, doorPz, tx, tz, 0.08)
          ) {
            shallow = [+tx.toFixed(2), +tz.toFixed(2)];
            chosenShift = Math.min(ro, maxJambShift);
            break;
          }
        }
        if (shallow) break;
      }
      if (shallow) break;
    }

    if (!shallow) {
      shallow = [+(ox + ix * 0.32).toFixed(2), +(oz + iz * 0.32).toFixed(2)];
      chosenShift = 0;
    }

    const doorPt: [number, number] = [
      +(ox + rx * chosenShift).toFixed(2),
      +(oz + rz * chosenShift).toFixed(2),
    ];

    const eyeY = levelFloorY(lvIdx, plan) + PLAYBACK_EYE_Y;
    // Aim straight at the real far-left and far-right inner corners of the room (inset 0.18 m from walls).
    const mInset = 0.18;
    let farLeft: [number, number];
    let farRight: [number, number];
    if (ix === 1) {
      farLeft = [room.x1 - mInset, room.z0 + mInset];
      farRight = [room.x1 - mInset, room.z1 - mInset];
    } else if (ix === -1) {
      farLeft = [room.x0 + mInset, room.z1 - mInset];
      farRight = [room.x0 + mInset, room.z0 + mInset];
    } else if (iz === 1) {
      farLeft = [room.x1 - mInset, room.z1 - mInset];
      farRight = [room.x0 + mInset, room.z1 - mInset];
    } else {
      farLeft = [room.x0 + mInset, room.z0 + mInset];
      farRight = [room.x1 - mInset, room.z0 + mInset];
    }

    return {
      outside,
      door: doorPt,
      shallow,
      lookLeft: [+farLeft[0].toFixed(2), +eyeY.toFixed(2), +farLeft[1].toFixed(2)],
      lookRight: [+farRight[0].toFixed(2), +eyeY.toFixed(2), +farRight[1].toFixed(2)],
    };
  };

  const collectRoomWaypoints = (lvIdx: number): RoomWp[] => {
    const lv = ls[lvIdx];
    const primaryGrid = grids[lvIdx];
    const out: RoomWp[] = [];

    const doorOpenings = lv.openings.filter(
      (o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold',
    );
    const b = bounds(plan, lv);

    for (const r of lv.rooms) {
      if (shouldSkipRoomForTour(r.name, r)) continue;
      const area = (r.x1 - r.x0) * (r.z1 - r.z0);

      // For compact/narrow rooms (WCs, tiny rooms), anchor the tour waypoint at the outside establishing spot
      // so the camera views from afar first → steps shallowly inside → pans left/right → backs out!
      const peek = findCompactRoomPeek(lvIdx, r, area);
      if (peek) {
        if (
          !out.some(
            (w) =>
              w.peek &&
              Math.hypot(w.peek.door[0] - peek.door[0], w.peek.door[1] - peek.door[1]) < 0.45,
          )
        ) {
          out.push({
            x: peek.outside[0],
            z: peek.outside[1],
            isEntry: false,
            area,
            peek,
          });
        }
        continue;
      }

      const cx = (r.x0 + r.x1) / 2;
      const cz = (r.z0 + r.z1) / 2;
      // Try generous safe clearance first; fall back to tighter clearance for compact rooms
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

  // Phase 1: Exterior descending CCW spiral around the whole building → straight into front door
  const spiralPts = buildExteriorSpiralPoints(plan, door, doorInside);
  const indoorResult: RoutePoint[] = [];
  const visitedLevels = new Set<number>();
  let curLv = 0;
  let arrivalPt: [number, number] | null = doorInside;
  let arrivalStairId: string | undefined;

  // Verify doorInside actually connects to at least one room on floor 0; otherwise fall back to entry room center
  const lv0Cache = new Map<string, [number, number][] | null>();
  const lv0Wps = collectRoomWaypoints(0);
  if (
    lv0Wps.length &&
    !lv0Wps.some((w) => Number.isFinite(pairDist(0, doorInside, [w.x, w.z], lv0Cache).dist))
  ) {
    const entry = lv0Wps.find((w) => w.isEntry) || lv0Wps[0];
    if (entry) arrivalPt = [entry.x, entry.z];
  }

  const pushWalkSegment = (
    lvIdx: number,
    segRaw: [number, number][],
    mustVisit: [number, number][],
    firstStairId?: string,
    lastStairId?: string,
  ) => {
    if (!segRaw.length) return;
    const smoothPts = smoothAndResampleFlat(lvIdx, plan, segRaw, 0.72, mustVisit);
    smoothPts.forEach((p, idx) => {
      const prev = indoorResult[indoorResult.length - 1];
      if (
        prev &&
        prev.lvIdx === lvIdx &&
        !prev.lookAt &&
        Math.hypot(p[0] - prev.x, p[1] - prev.z) < 0.08
      ) {
        if (idx === smoothPts.length - 1 && lastStairId) prev.stairId = lastStairId;
        return;
      }
      const rp: RoutePoint = { lvIdx, x: p[0], z: p[1] };
      if (idx === 0 && firstStairId) rp.stairId = firstStairId;
      if (idx === smoothPts.length - 1 && lastStairId) rp.stairId = lastStairId;
      indoorResult.push(rp);
    });
  };

  while (curLv >= 0 && curLv < ls.length && !visitedLevels.has(curLv)) {
    visitedLevels.add(curLv);
    const cache = curLv === 0 ? lv0Cache : new Map<string, [number, number][] | null>();
    const wps = curLv === 0 ? lv0Wps : collectRoomWaypoints(curLv);

    let startPt: [number, number] | null = arrivalPt;
    if (!startPt) {
      const entry = wps.find((w) => w.isEntry) || wps[0];
      if (entry) startPt = [entry.x, entry.z];
    }

    if (startPt) {
      const targets: [number, number][] = wps.map((w) => [w.x, w.z]);
      const ordered = orderFloorPoints(curLv, startPt, targets, cache);
      const peekByKey = new Map<string, NonNullable<RoomWp['peek']>>();
      for (const w of wps) {
        if (w.peek) peekByKey.set(`${w.x},${w.z}`, w.peek);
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
      }

      // Walk through ordered waypoints, inserting the cinematic
      // "look from afar → step shallowly in → gentle partial pan → back out looking in" sequence
      // whenever a waypoint is a compact/narrow room (WC, small room)!
      let curRaw: [number, number][] = [ordered[0]];
      let firstChunk = true;
      for (let i = 0; i < ordered.length - 1; i++) {
        const dst = ordered[i + 1];
        const seg = pairDist(curLv, ordered[i], dst, cache).path;
        if (seg && seg.length >= 2) {
          curRaw.push(...seg.slice(1));
        }
        const peek = peekByKey.get(`${dst[0]},${dst[1]}`);
        if (peek) {
          pushWalkSegment(curLv, curRaw, ordered, firstChunk ? arrivalStairId : undefined);
          firstChunk = false;
          // Single-pass compact/WC sweep: enter slightly right of door already facing far-left corner →
          // smooth even pan once from left corner to right corner → back straight out (no pause back at center).
          indoorResult.push(
            { lvIdx: curLv, x: peek.outside[0], z: peek.outside[1], speedScale: 0.9 },
            { lvIdx: curLv, x: peek.outside[0], z: peek.outside[1], lookAt: peek.lookLeft, speedScale: 0.88 },
            { lvIdx: curLv, x: peek.door[0], z: peek.door[1], lookAt: peek.lookLeft, speedScale: 0.84 },
            { lvIdx: curLv, x: peek.shallow[0], z: peek.shallow[1], lookAt: peek.lookLeft, speedScale: 0.78 },
            { lvIdx: curLv, x: peek.shallow[0], z: peek.shallow[1], lookAt: peek.lookRight, speedScale: 0.72 },
            { lvIdx: curLv, x: peek.door[0], z: peek.door[1], lookAt: peek.lookRight, speedScale: 0.82 },
            { lvIdx: curLv, x: peek.outside[0], z: peek.outside[1], lookAt: peek.lookRight, speedScale: 0.9 },
          );
          curRaw = [peek.outside];
        }
      }

      if (stairExitPt) {
        const lastFlat = curRaw[curRaw.length - 1];
        const toStair = pairDist(curLv, lastFlat, stairExitPt, cache).path;
        if (toStair && toStair.length >= 2) {
          curRaw.push(...toStair.slice(1));
        } else if (Math.hypot(lastFlat[0] - stairExitPt[0], lastFlat[1] - stairExitPt[1]) > 0.15) {
          curRaw.push(stairExitPt);
        }
      }

      pushWalkSegment(
        curLv,
        curRaw,
        ordered,
        firstChunk ? arrivalStairId : undefined,
        nextStair?.id,
      );

      if (nextStair && nextArrival && nextLv >= 0) {
        curLv = nextLv;
        arrivalPt = nextArrival;
        arrivalStairId = nextStair.id;
        continue;
      }
    }
    break;
  }

  if (!indoorResult.length) return spiralPts;
  // Avoid duplicating the exact doorInside junction vertex
  const skipFirst =
    spiralPts.length > 0 &&
    Math.hypot(
      indoorResult[0].x - spiralPts[spiralPts.length - 1].x,
      indoorResult[0].z - spiralPts[spiralPts.length - 1].z,
    ) < 0.08;
  return [...spiralPts, ...(skipFirst ? indoorResult.slice(1) : indoorResult)];
}
