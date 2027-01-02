import { buildWalkGrid, segmentBlocked, type WalkGrid } from './routes';
import { levelsOf, useOf } from './plan';
import type { Plan, Rect, Room, RoomUse } from '../types/app';

export const SPRINT_MULT = 1.8;
export const JOY_RADIUS = 46;
export const JOY_DEADZONE = 0.12;
export const JOY_SPRINT_Y = 1.15;
export const AUTOWALK_HOLD_MS = 500;

export interface WalkQuickRoom {
  slot: number; // 1..4
  roomIndex: number;
  name: string;
  use: RoomUse;
  area: number;
  x: number;
  z: number;
  yaw: number;
  rect: Rect;
}

export interface JoystickOutput {
  /** Strafe right (+1) / left (-1), analog magnitude inside 0..1 */
  x: number;
  /** Forward (+1) / backward (-1), analog magnitude inside 0..1 */
  z: number;
  /** True when pushed past the top edge of the ring */
  sprint: boolean;
  /** True when held past the top edge long enough to lock auto-walk */
  inAutoZone: boolean;
  /** Clamped knob offset in CSS px relative to joystick center */
  clampedX: number;
  clampedY: number;
  /** Normalized displacement magnitude (0..1+) */
  mag: number;
}

/**
 * Pure joystick response curve:
 * - Dead zone near center (<= 12% radius) produces 0 movement
 * - Linear analog speed from dead zone edge to outer ring (1.0× speed)
 * - Pushing above the outer ring vertically engages sprint (1.8×) and arms auto-walk
 */
export function computeJoystickInput(
  dx: number,
  dy: number,
  radius = JOY_RADIUS,
): JoystickOutput {
  const safeR = Math.max(20, radius);
  const dist = Math.hypot(dx, dy);
  const rawMag = dist / safeR;

  const visualDist = Math.min(dist, safeR * 1.32);
  const clampedX = dist > 1e-4 ? (dx / dist) * visualDist : 0;
  const clampedY = dist > 1e-4 ? (dy / dist) * visualDist : 0;

  if (rawMag <= JOY_DEADZONE) {
    return {
      x: 0,
      z: 0,
      sprint: false,
      inAutoZone: false,
      clampedX,
      clampedY,
      mag: 0,
    };
  }

  const scaledMag = Math.min(1, (rawMag - JOY_DEADZONE) / (1 - JOY_DEADZONE));
  const nx = dx / dist;
  const ny = dy / dist; // screen Y down: up is negative
  const inAutoZone = dy < -safeR * JOY_SPRINT_Y && Math.abs(dx) <= safeR * 0.95;

  return {
    x: nx * scaledMag,
    z: -ny * scaledMag,
    sprint: inAutoZone,
    inAutoZone,
    clampedX,
    clampedY,
    mag: scaledMag,
  };
}

function isExcludedRoom(r: Room): boolean {
  const n = (r.name || '').toLowerCase();
  // Always exclude stairs, shafts, skylights, voids, balconies, loggias
  if (/(cầu\s*thang|tum\s*thang|buồng\s*thang|lồng\s*thang|\bstair\b)/.test(n)) return true;
  if (/(giếng\s*trời|thông\s*tầng|skylight|\bvoid\b)/.test(n)) return true;
  if (/(ban\s*công|lô\s*gia|balcony|loggia)/.test(n)) return true;
  // Laundry room tagged as `use: 'balcony'` (e.g. Tum level of townhouse) should stay selectable
  if (useOf(r) === 'balcony' && !/(giặt|laundry)/.test(n)) return true;
  return false;
}

function roomPriority(r: Room): number {
  const n = (r.name || '').toLowerCase();
  const u = useOf(r);
  if (u === 'living' || /khách|living/.test(n)) return 0;
  if (u === 'bed' || /ngủ|\bbed\b/.test(n)) return 1;
  // Prefer explicit kitchen rooms (`Bếp`) over entry/dining spaces tagged `use: 'kitchen'`
  if (/bếp|kitchen/.test(n)) return 2;
  if (u === 'wc' || /\bwc\b|tắm|vệ\s*sinh|bath|toilet/.test(n)) return 3;
  return 4;
}

function minClearanceDist(g: WalkGrid, col: number, row: number, maxR = 10): number {
  let bestSq = maxR * maxR;
  for (let dr = -maxR; dr <= maxR; dr++) {
    const rr = row + dr;
    if (rr < 0 || rr >= g.rows) continue;
    for (let dc = -maxR; dc <= maxR; dc++) {
      const cc = col + dc;
      if (cc < 0 || cc >= g.cols) continue;
      if (g.blocked[rr * g.cols + cc]) {
        const dSq = dr * dr + dc * dc;
        if (dSq < bestSq) bestSq = dSq;
      }
    }
  }
  return Math.sqrt(bestSq) * g.res;
}

function findBestStandingSpot(
  r: Room,
  grid: WalkGrid,
): { x: number; z: number } | null {
  const rw = Math.max(0.1, r.x1 - r.x0);
  const rd = Math.max(0.1, r.z1 - r.z0);
  const padX = Math.min(0.24, rw * 0.2);
  const padZ = Math.min(0.24, rd * 0.2);
  const minX = r.x0 + padX;
  const maxX = r.x1 - padX;
  const minZ = r.z0 + padZ;
  const maxZ = r.z1 - padZ;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;

  const c0 = Math.max(0, Math.floor((minX - grid.x0) / grid.res));
  const c1 = Math.min(grid.cols - 1, Math.ceil((maxX - grid.x0) / grid.res));
  const r0 = Math.max(0, Math.floor((minZ - grid.z0) / grid.res));
  const r1 = Math.min(grid.rows - 1, Math.ceil((maxZ - grid.z0) / grid.res));

  let bestScore = -Infinity;
  let bestPos: { x: number; z: number } | null = null;

  for (let row = r0; row <= r1; row++) {
    const z = grid.z0 + (row + 0.5) * grid.res;
    if (z < minZ || z > maxZ) continue;
    for (let col = c0; col <= c1; col++) {
      const x = grid.x0 + (col + 0.5) * grid.res;
      if (x < minX || x > maxX) continue;
      if (grid.blocked[row * grid.cols + col]) continue;

      const clr = minClearanceDist(grid, col, row, 10);
      const distCenter = Math.hypot(x - cx, z - cz);
      // Prefer generous wall/furniture clearance first, then near center of the room
      const score = clr * 3.0 - distCenter * 0.45;
      if (score > bestScore) {
        bestScore = score;
        bestPos = { x: +x.toFixed(3), z: +z.toFixed(3) };
      }
    }
  }
  return bestPos;
}

function castRayDistance(
  lvIdx: number,
  plan: Plan,
  x: number,
  z: number,
  ang: number,
  maxDist = 8.0,
  step = 0.16,
  clr = 0.14,
): number {
  const fx = Math.cos(ang);
  const fz = Math.sin(ang);
  let prevX = x;
  let prevZ = z;
  for (let d = step; d <= maxDist; d += step) {
    const nx = x + fx * d;
    const nz = z + fz * d;
    if (segmentBlocked(lvIdx, plan, prevX, prevZ, nx, nz, clr)) {
      return d - step * 0.5;
    }
    prevX = nx;
    prevZ = nz;
  }
  return maxDist;
}

function findWidestSightlineYaw(lvIdx: number, plan: Plan, x: number, z: number): number {
  const N = 24;
  const dists = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const ang = (i / N) * Math.PI * 2;
    dists[i] = castRayDistance(lvIdx, plan, x, z, ang, 8.0, 0.2, 0.14);
  }
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < N; i++) {
    const prev = dists[(i - 1 + N) % N];
    const curr = dists[i];
    const next = dists[(i + 1) % N];
    // Smooth with neighbors so camera aims down the open middle of the room
    const score = curr * 0.5 + prev * 0.25 + next * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  const bestAng = (bestIdx / N) * Math.PI * 2;
  const fx = Math.cos(bestAng);
  const fz = Math.sin(bestAng);
  // Three.js YXZ camera looks along (-sin(yaw), 0, -cos(yaw))
  return Math.atan2(-fx, -fz);
}

/**
 * Returns up to 4 quick-jump room slots for the given floor (`lvIdx`),
 * prioritized living -> bed -> kitchen -> WC -> others (descending area within each tier).
 */
export function getWalkQuickRooms(plan: Plan, lvIdx: number, limit = 4): WalkQuickRoom[] {
  const levels = levelsOf(plan);
  const safeLv = Math.max(0, Math.min(levels.length - 1, lvIdx));
  const lv = levels[safeLv];
  if (!lv || !lv.rooms || lv.rooms.length === 0) return [];

  const candidates = lv.rooms
    .map((r, roomIndex) => ({
      r,
      roomIndex,
      area: Math.max(0, (r.x1 - r.x0) * (r.z1 - r.z0)),
      prio: roomPriority(r),
      excluded: isExcludedRoom(r),
    }))
    .filter((c) => !c.excluded && c.area > 0.35);

  candidates.sort((a, b) => {
    if (a.prio !== b.prio) return a.prio - b.prio;
    return b.area - a.area;
  });

  const picked = candidates.slice(0, limit);
  if (picked.length === 0) return [];

  // Build walk grids lazily with progressive clearance fallback so compact WCs always resolve
  const gridTiers = [0.26, 0.2, 0.16];
  const grids: WalkGrid[] = [];
  const getGrid = (tier: number): WalkGrid => {
    if (!grids[tier]) {
      grids[tier] = buildWalkGrid(safeLv, plan, 0.1, gridTiers[tier]);
    }
    return grids[tier];
  };

  return picked.map((c, idx) => {
    let pos: { x: number; z: number } | null = null;
    for (let t = 0; t < gridTiers.length && !pos; t++) {
      pos = findBestStandingSpot(c.r, getGrid(t));
    }
    if (!pos) {
      pos = {
        x: +((c.r.x0 + c.r.x1) / 2).toFixed(3),
        z: +((c.r.z0 + c.r.z1) / 2).toFixed(3),
      };
    }
    const yaw = findWidestSightlineYaw(safeLv, plan, pos.x, pos.z);
    return {
      slot: idx + 1,
      roomIndex: c.roomIndex,
      name: c.r.name || `Phòng ${idx + 1}`,
      use: useOf(c.r),
      area: c.area,
      x: pos.x,
      z: pos.z,
      yaw,
      rect: { x0: c.r.x0, z0: c.r.z0, x1: c.r.x1, z1: c.r.z1 },
    };
  });
}

/**
 * Pure yaw/pitch delta helper matching The Strongest Battlegrounds style:
 * - Moving mouse / swiping RIGHT (dx > 0) turns RIGHT (decreases Three.js YXZ yaw)
 * - Moving mouse / swiping UP (dy < 0) looks UP (increases pitch)
 */
export function applyLookDelta(
  yaw: number,
  pitch: number,
  dx: number,
  dy: number,
  yawSens = 0.005,
  pitchSens = 0.004,
  maxPitch = 1.2,
): { yaw: number; pitch: number } {
  return {
    yaw: yaw - dx * yawSens,
    pitch: Math.max(-maxPitch, Math.min(maxPitch, pitch - dy * pitchSens)),
  };
}
