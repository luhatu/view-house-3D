import { foot, inside, SOLID } from './plan';
import type { LevelPlan, Opening, Rect, Room } from '../types/app';

function rectBounds(rects: Rect[]): Rect {
  return {
    x0: Math.min(...rects.map((r) => r.x0)),
    z0: Math.min(...rects.map((r) => r.z0)),
    x1: Math.max(...rects.map((r) => r.x1)),
    z1: Math.max(...rects.map((r) => r.z1)),
  };
}

function isPassableDoor(o: Opening): boolean {
  return o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold';
}

function openingScore(o: Opening, room: Rect): number {
  const cx = (o.x0 + o.x1) / 2;
  const cz = (o.z0 + o.z1) / 2;
  const w = Math.max(o.x1 - o.x0, o.z1 - o.z0);
  // Prefer interior swing/slide doors over exterior rolling/garage doors
  let score = o.type === 'door' ? 40 : o.type === 'slidedoor' ? 30 : 12;
  // Slightly prefer doors closer to standard walking width
  score += Math.min(18, w * 8);
  // Penalize openings whose center is far from the room's main span
  const rcx = (room.x0 + room.x1) / 2;
  const rcz = (room.z0 + room.z1) / 2;
  score -= Math.hypot(cx - rcx, cz - rcz) * 0.5;
  return score;
}

function wallCoverageOnEdge(
  lv: LevelPlan,
  edge: 't' | 'b' | 'l' | 'r',
  rb: Rect,
): number {
  const tol = 0.24;
  let solidLen = 0;
  const span = edge === 't' || edge === 'b' ? rb.x1 - rb.x0 : rb.z1 - rb.z0;
  if (span < 0.05) return 1;

  for (const w of lv.walls) {
    if (edge === 't' && Math.abs((w.z0 + w.z1) / 2 - rb.z0) <= tol) {
      solidLen += Math.max(0, Math.min(w.x1, rb.x1) - Math.max(w.x0, rb.x0));
    } else if (edge === 'b' && Math.abs((w.z0 + w.z1) / 2 - rb.z1) <= tol) {
      solidLen += Math.max(0, Math.min(w.x1, rb.x1) - Math.max(w.x0, rb.x0));
    } else if (edge === 'l' && Math.abs((w.x0 + w.x1) / 2 - rb.x0) <= tol) {
      solidLen += Math.max(0, Math.min(w.z1, rb.z1) - Math.max(w.z0, rb.z0));
    } else if (edge === 'r' && Math.abs((w.x0 + w.x1) / 2 - rb.x1) <= tol) {
      solidLen += Math.max(0, Math.min(w.z1, rb.z1) - Math.max(w.z0, rb.z0));
    }
  }
  return Math.min(1, solidLen / span);
}

function getLevelSolids(lv: LevelPlan): Rect[] {
  const out: Rect[] = [...lv.walls];
  for (const col of lv.columns || []) out.push(col);
  for (const it of lv.items) {
    if (SOLID.has(it.type) && it.type !== 'stair') out.push(foot(it));
  }
  for (const ex of lv.extras || []) out.push(foot(ex));
  return out;
}

function clearanceToObstacles(x: number, z: number, solids: Rect[]): number {
  let minD = Infinity;
  for (const s of solids) {
    const dx = x - Math.max(s.x0, Math.min(x, s.x1));
    const dz = z - Math.max(s.z0, Math.min(z, s.z1));
    const d = Math.hypot(dx, dz);
    if (d < minD) minD = d;
  }
  return minD;
}

function isInsideUnion(x: number, z: number, rects: Rect[], pad = -0.1): boolean {
  return rects.some((r) => inside(r, x, z, pad));
}

/**
 * Computes a comfortable eye-level viewpoint `[camX, camZ, lookX, lookZ]` standing
 * at the room's doorway (never hugging a wall or trapped inside furniture) and looking
 * across into the center of the room. Supports L-shaped rooms sharing the same name.
 */
export function computeRoomDoorView(
  lv: LevelPlan,
  room: Room,
): [number, number, number, number] {
  const parts = lv.rooms.filter((r) => r.name === room.name);
  const rects = parts.length ? parts : [room];
  const rb = rectBounds(rects);
  const cx = (rb.x0 + rb.x1) / 2;
  const cz = (rb.z0 + rb.z1) / 2;
  const solids = getLevelSolids(lv);

  // Pick the largest part rect for the main focal look target if room is L-shaped
  const mainRect = rects.reduce((best, cur) =>
    (cur.x1 - cur.x0) * (cur.z1 - cur.z0) > (best.x1 - best.x0) * (best.z1 - best.z0) ? cur : best,
  );
  const lookBaseX = (mainRect.x0 + mainRect.x1) / 2;
  const lookBaseZ = (mainRect.z0 + mainRect.z1) / 2;

  interface DoorCandidate {
    x: number;
    z: number;
    nx: number;
    nz: number;
    score: number;
  }
  const candidates: DoorCandidate[] = [];
  const edgeTol = 0.34;

  for (const op of lv.openings) {
    if (!isPassableDoor(op)) continue;
    const ocx = (op.x0 + op.x1) / 2;
    const ocz = (op.z0 + op.z1) / 2;
    const horiz = op.x1 - op.x0 >= op.z1 - op.z0;

    for (const part of rects) {
      if (horiz) {
        const overlapsX = op.x1 > part.x0 + 0.12 && op.x0 < part.x1 - 0.12;
        if (!overlapsX) continue;
        if (Math.abs(ocz - part.z0) <= edgeTol) {
          candidates.push({ x: ocx, z: part.z0, nx: 0, nz: 1, score: openingScore(op, rb) });
        } else if (Math.abs(ocz - part.z1) <= edgeTol) {
          candidates.push({ x: ocx, z: part.z1, nx: 0, nz: -1, score: openingScore(op, rb) });
        }
      } else {
        const overlapsZ = op.z1 > part.z0 + 0.12 && op.z0 < part.z1 - 0.12;
        if (!overlapsZ) continue;
        if (Math.abs(ocx - part.x0) <= edgeTol) {
          candidates.push({ x: part.x0, z: ocz, nx: 1, nz: 0, score: openingScore(op, rb) });
        } else if (Math.abs(ocx - part.x1) <= edgeTol) {
          candidates.push({ x: part.x1, z: ocz, nx: -1, nz: 0, score: openingScore(op, rb) });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  // Try each doorway candidate, stepping slightly inside the room away from door jambs & walls
  for (const cand of candidates) {
    const tx = -cand.nz;
    const tz = cand.nx;
    let bestPt: { x: number; z: number; clr: number } | null = null;
    for (const stepIn of [0.55, 0.72, 0.42, 0.9, 1.1]) {
      for (const side of [0, -0.18, 0.18, -0.32, 0.32]) {
        const px = cand.x + cand.nx * stepIn + tx * side;
        const pz = cand.z + cand.nz * stepIn + tz * side;
        if (!isInsideUnion(px, pz, rects, -0.18)) continue;
        const clr = clearanceToObstacles(px, pz, solids);
        if (clr >= 0.32) {
          return [+px.toFixed(3), +pz.toFixed(3), +lookBaseX.toFixed(3), +lookBaseZ.toFixed(3)];
        }
        if (!bestPt || clr > bestPt.clr) bestPt = { x: px, z: pz, clr };
      }
    }
    if (bestPt && bestPt.clr >= 0.2) {
      return [+bestPt.x.toFixed(3), +bestPt.z.toFixed(3), +lookBaseX.toFixed(3), +lookBaseZ.toFixed(3)];
    }
  }

  // Fallback for open rooms / balconies without explicit door openings: stand at least-walled edge looking in
  const edges: ('t' | 'b' | 'l' | 'r')[] = ['b', 't', 'r', 'l'];
  edges.sort((a, b) => wallCoverageOnEdge(lv, a, rb) - wallCoverageOnEdge(lv, b, rb));

  const openEdge = edges[0];
  let ex = cx;
  let ez = cz;
  let nx = 0;
  let nz = 0;
  if (openEdge === 'b') {
    ez = rb.z1;
    nz = -1;
  } else if (openEdge === 't') {
    ez = rb.z0;
    nz = 1;
  } else if (openEdge === 'r') {
    ex = rb.x1;
    nx = -1;
  } else {
    ex = rb.x0;
    nx = 1;
  }

  let fallbackBest = { x: lookBaseX, z: lookBaseZ, clr: clearanceToObstacles(lookBaseX, lookBaseZ, solids) };
  for (const stepIn of [0.6, 0.85, 1.15, 0.45]) {
    const px = ex + nx * stepIn;
    const pz = ez + nz * stepIn;
    if (!isInsideUnion(px, pz, rects, -0.18)) continue;
    const clr = clearanceToObstacles(px, pz, solids);
    if (clr >= 0.34) {
      return [+px.toFixed(3), +pz.toFixed(3), +lookBaseX.toFixed(3), +lookBaseZ.toFixed(3)];
    }
    if (clr > fallbackBest.clr) fallbackBest = { x: px, z: pz, clr };
  }

  // Last resort: sample interior grid inside mainRect to guarantee clear air away from walls
  for (let iy = 1; iy <= 5; iy++) {
    for (let ix = 1; ix <= 5; ix++) {
      const px = mainRect.x0 + ((mainRect.x1 - mainRect.x0) * ix) / 6;
      const pz = mainRect.z0 + ((mainRect.z1 - mainRect.z0) * iy) / 6;
      const clr = clearanceToObstacles(px, pz, solids);
      if (clr > fallbackBest.clr) fallbackBest = { x: px, z: pz, clr };
    }
  }

  return [
    +fallbackBest.x.toFixed(3),
    +fallbackBest.z.toFixed(3),
    +lookBaseX.toFixed(3),
    +lookBaseZ.toFixed(3),
  ];
}
