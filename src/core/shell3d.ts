import * as THREE from 'three';
import type {
  EquipmentItem,
  ExtraProp,
  LevelPlan,
  Opening,
  Plan,
  Rect,
  RoofSlab,
  StairSpec,
  VoidOpening,
} from '../types/app';
import { addContactShadow, box, cyl } from './furniture';
import { bounds, cut, foot, levelFloorY, levelsOf, SLAB_THICK, stairExitEdges, subtractRects } from './plan';
import type { MaterialPool } from './textures';

export interface ColumnRun {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  y1: number;
  levels: number[];
}

export const SWING_REST_OPEN_AMT = 0.97;
export const SWING_MAX_RAD = Math.PI * 0.94;
export const SLIDE_OPEN_RATIO = 0.97;
export const FOLD_MAX_RAD = 1.52;
export const DOOR_OPEN_REST_AMT = 0.97;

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
  /** leaf count (defaults: swing=2 if len>1.25 else 1, slide=1, fold=6) */
  leaves: number;
}

/**
 * Computes consistent hinge, swing/fold side, slide direction, and leaf count
 * shared by 3D door builders, animations, 2D floor plan, and minimap.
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

  return { hor, hingeSide, localOpensSign, swingDir, slideDir, leaves };
}

export interface DoorAnimEntry {
  kind: 'swing' | 'slide' | 'fold' | 'rolling';
  rect: Rect;
  lvIdx: number;
  worldX: number;
  worldZ: number;
  len: number;
  dh: number;
  openAmt: number;
  targetAmt: number;
  baseOpen: boolean;
  swingDir: number;
  hingeSide: -1 | 1;
  localOpensSign: -1 | 1;
  slideDir: -1 | 1;
  slideBaseX?: number;
  slideTravel?: number;
  pivot?: THREE.Group;
  pivot2?: THREE.Group;
  slideGroup?: THREE.Group;
  foldPanels?: { group: THREE.Group; index: number; pw: number }[];
  rollerCurtain?: THREE.Group;
  rollerMaxH?: number;
}

/**
 * Applies the current `d.openAmt` pose to a door's 3D pivots/panels/curtain.
 * Shared by initial build, walk-mode proximity animation, and tour playback.
 */
export function applyDoorPose(d: DoorAnimEntry): void {
  if (d.kind === 'swing' && d.pivot) {
    if (d.pivot2) {
      const mag = d.openAmt * SWING_MAX_RAD * d.localOpensSign;
      d.pivot.rotation.y = mag;
      d.pivot2.rotation.y = -mag;
    } else {
      d.pivot.rotation.y = d.openAmt * SWING_MAX_RAD * d.swingDir;
    }
  } else if (d.kind === 'slide' && d.slideGroup) {
    const base = d.slideBaseX ?? 0;
    const travel = d.slideTravel ?? d.len * SLIDE_OPEN_RATIO;
    d.slideGroup.position.x = base + d.slideDir * d.openAmt * travel;
  } else if (d.kind === 'fold' && d.foldPanels?.length) {
    const n = d.foldPanels.length;
    const a = d.openAmt * FOLD_MAX_RAD;
    const pw = d.len / n;
    const run = pw * Math.cos(a);
    const dirFromStack = -d.hingeSide;
    const xEdge = d.hingeSide * (d.len / 2);
    const zOff = d.localOpensSign * (pw * 0.5) * Math.sin(a);
    for (const fp of d.foldPanels) {
      fp.group.position.x = xEdge + dirFromStack * run * (fp.index + 0.5);
      fp.group.position.z = zOff;
      fp.group.rotation.y = (fp.index % 2 === 0 ? -1 : 1) * dirFromStack * d.localOpensSign * a;
    }
  } else if (d.kind === 'rolling' && d.rollerCurtain && d.rollerMaxH) {
    d.rollerCurtain.position.y = d.openAmt * (d.rollerMaxH - 0.06);
    d.rollerCurtain.scale.y = Math.max(0.03, 1 - d.openAmt * 0.97);
  }
}

export interface ShellAuditResult {
  ok: boolean;
  columnRuns: number;
  brokenColumnCount: number;
  verticalGapErrors: string[];
  openTopVoidsOk: boolean;
  reachableRooms: string[];
  unreachableRooms: string[];
}

const rCenter = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });

const rectsOverlap = (a: Rect, b: Rect, pad = 0.02): boolean =>
  a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;

/**
 * Computes the slab thickness underneath level `li` so there is zero gap
 * between level `li - 1`'s wall top (`ceil`) and level `li`'s finished floor.
 */
export function levelFloorThickness(li: number, plan: Plan): number {
  if (li <= 0) return SLAB_THICK;
  const prevY = levelFloorY(li - 1, plan);
  const prevCeil = levelsOf(plan)[li - 1]?.ceil || 3;
  const curY = levelFloorY(li, plan);
  const gap = curY - (prevY + prevCeil);
  return gap > 0.04 && gap < 0.8 ? +gap.toFixed(3) : SLAB_THICK;
}

/**
 * Returns floor envelope rects for a level derived from rooms and outer walls.
 * Keeps L-shaped or stepped upper floors (e.g., Tum + Sân thượng) faithful.
 */
export function levelEnvelopeRects(lv: LevelPlan, fallbackBounds: Rect): Rect[] {
  const rs = lv.rooms.length ? lv.rooms : [];
  if (!rs.length) return [fallbackBounds];
  // Compute outer bounding box of walls + rooms; include wall strips along borders
  const x0 = Math.min(...rs.map((r) => r.x0), ...lv.walls.map((w) => w.x0), fallbackBounds.x0);
  const z0 = Math.min(...rs.map((r) => r.z0), ...lv.walls.map((w) => w.z0), fallbackBounds.z0);
  const x1 = Math.max(...rs.map((r) => r.x1), ...lv.walls.map((w) => w.x1), fallbackBounds.x1);
  const z1 = Math.max(...rs.map((r) => r.z1), ...lv.walls.map((w) => w.z1), fallbackBounds.z1);
  return [{ x0, z0, x1, z1 }];
}

/**
 * Returns the exact floor cutout holes for level `li` (`skylight`, `stair`, `atrium`).
 * Combines explicit `lv.voids` with legacy stair items from `li - 1` when no explicit
 * stair void exists on `li`.
 */
export function levelFloorVoidHoles(li: number, plan: Plan): Rect[] {
  const ls = levelsOf(plan);
  const lv = ls[li];
  if (!lv) return [];
  const holes: Rect[] = [];

  for (const v of lv.voids || []) {
    // On ground floor (li === 0), don't cut a hole into the earth under a skylight courtyard;
    // the courtyard still gets a paved ground floor and open sky above.
    if (li === 0 && v.kind === 'skylight') continue;
    holes.push({ x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1 });
  }

  const hasExplicitStairVoid = (lv.voids || []).some((v) => v.kind === 'stair');
  if (li > 0 && !hasExplicitStairVoid) {
    for (const stItem of ls[li - 1].items.filter((i) => i.type === 'stair')) {
      holes.push(foot(stItem));
    }
  }
  return holes;
}

/**
 * Merges columns aligned vertically across adjacent floors into continuous runs
 * spanning seamlessly from foundation (`y0`) up through floor slabs to the roof (`y1`).
 */
export function mergeColumnRuns(plan: Plan): ColumnRun[] {
  const ls = levelsOf(plan);
  interface ColHit {
    li: number;
    r: Rect;
    cx: number;
    cz: number;
    y0: number;
    y1: number;
  }

  const hits: ColHit[] = [];
  ls.forEach((lv, li) => {
    const baseY = levelFloorY(li, plan);
    const slabTh = levelFloorThickness(li, plan);
    const fh =
      typeof lv.floorHeight === 'number' && lv.floorHeight > 0
        ? lv.floorHeight
        : (lv.ceil || 3) + SLAB_THICK;
    // If a roof sits directly over this column on the same level, cap cleanly at roof top;
    // otherwise extend all the way to baseY + fh so it penetrates the upper slab seamlessly.
    for (const c of lv.columns || []) {
      const cx = (c.x0 + c.x1) / 2;
      const cz = (c.z0 + c.z1) / 2;
      let topY = baseY + fh;
      const roofOver = (lv.roofs || []).find(
        (rf) => cx >= rf.x0 - 0.15 && cx <= rf.x1 + 0.15 && cz >= rf.z0 - 0.15 && cz <= rf.z1 + 0.15,
      );
      if (roofOver) {
        topY = Math.max(topY, roofOver.elevation);
      } else if (li === ls.length - 1 && lv.rooms.some((rm) => rm.floor === 'out' && cx >= rm.x0 - 0.15 && cx <= rm.x1 + 0.15 && cz >= rm.z0 - 0.15 && cz <= rm.z1 + 0.15)) {
        // Exposed terrace column ends neatly at floor parapet height if no roof covers it
        topY = baseY + (lv.ceil || fh);
      }
      hits.push({
        li,
        r: c,
        cx,
        cz,
        y0: li === 0 ? baseY - slabTh : baseY - slabTh,
        y1: topY,
      });
    }
  });

  const groups: ColHit[][] = [];
  for (const h of hits) {
    const g = groups.find((grp) =>
      grp.some((e) => Math.hypot(e.cx - h.cx, e.cz - h.cz) <= 0.18),
    );
    if (g) g.push(h);
    else groups.push([h]);
  }

  const runs: ColumnRun[] = [];
  for (const g of groups) {
    g.sort((a, b) => a.li - b.li);
    let cur: ColumnRun = {
      x0: g[0].r.x0,
      z0: g[0].r.z0,
      x1: g[0].r.x1,
      z1: g[0].r.z1,
      y0: g[0].y0,
      y1: g[0].y1,
      levels: [g[0].li],
    };
    for (let i = 1; i < g.length; i++) {
      const h = g[i];
      if (h.li <= cur.levels[cur.levels.length - 1] + 1) {
        cur.y1 = Math.max(cur.y1, h.y1);
        cur.x0 = Math.min(cur.x0, h.r.x0);
        cur.z0 = Math.min(cur.z0, h.r.z0);
        cur.x1 = Math.max(cur.x1, h.r.x1);
        cur.z1 = Math.max(cur.z1, h.r.z1);
        if (!cur.levels.includes(h.li)) cur.levels.push(h.li);
      } else {
        runs.push(cur);
        cur = {
          x0: h.r.x0,
          z0: h.r.z0,
          x1: h.r.x1,
          z1: h.r.z1,
          y0: h.y0,
          y1: h.y1,
          levels: [h.li],
        };
      }
    }
    runs.push(cur);
  }
  return runs;
}

/**
 * Computes exact ceiling slab rectangles for level `li`.
 * Rule: ceiling exists ONLY where there is a floor slab above (minus upper voids)
 * OR a solid roof (`concrete` / `metal`) directly above. Open skylights, atriums,
 * and unroofed terraces remain completely open to the sky.
 */
export function levelCeilingRects(li: number, plan: Plan): Rect[] {
  const ls = levelsOf(plan);
  const lv = ls[li];
  if (!lv) return [];
  const baseY = levelFloorY(li, plan);
  const H = lv.ceil || 3;
  const b = bounds(plan, lv);

  const solidCover: Rect[] = [];

  if (li < ls.length - 1) {
    const up = ls[li + 1];
    const upEnv = levelEnvelopeRects(up, bounds(plan, up));
    const upVoids = levelFloorVoidHoles(li + 1, plan);
    solidCover.push(...subtractRects(upEnv, upVoids));
  }

  // Also cover regions underneath explicit solid roofs declared on this level
  for (const rf of lv.roofs || []) {
    if (rf.type === 'concrete' || rf.type === 'metal') {
      if (rf.elevation >= baseY + H - 0.15) {
        solidCover.push({ x0: rf.x0, z0: rf.z0, x1: rf.x1, z1: rf.z1 });
      }
    }
  }

  if (!solidCover.length) {
    // Legacy single-floor or multi-floor plan without explicit roofs on top floor:
    // cover non-outdoor rooms (unless it's a top-floor plan using explicit `roofs` array on any level).
    const usesExplicitRoofs = ls.some((l) => (l.roofs?.length || 0) > 0);
    if (!usesExplicitRoofs) {
      const indoorRooms = lv.rooms.filter((r) => r.floor !== 'out');
      solidCover.push(...(indoorRooms.length ? indoorRooms : [b]));
    }
  }

  // Subtract open-air voids on this level (skylight/atrium always open upward)
  const myOpenVoids = (lv.voids || [])
    .filter((v) => v.kind === 'skylight' || v.kind === 'atrium')
    .map((v) => ({ x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1 }));
  const legacyUpperStairHoles =
    li < ls.length - 1 && !(ls[li + 1].voids || []).some((v) => v.kind === 'stair')
      ? lv.items.filter((i) => i.type === 'stair').map(foot)
      : [];

  return subtractRects(solidCover, [...myOpenVoids, ...legacyUpperStairHoles]);
}

function segmentCoveredByWalls(edge: Rect, walls: Rect[], openings: Opening[]): boolean {
  const segLen = Math.max(edge.x1 - edge.x0, edge.z1 - edge.z0);
  if (segLen < 0.05) return true;
  const hor = edge.x1 - edge.x0 >= edge.z1 - edge.z0;
  const samples = Math.max(3, Math.ceil(segLen / 0.25));
  let covered = 0;
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples;
    const px = hor ? edge.x0 + (edge.x1 - edge.x0) * t : (edge.x0 + edge.x1) / 2;
    const pz = hor ? (edge.z0 + edge.z1) / 2 : edge.z0 + (edge.z1 - edge.z0) * t;
    const inWall = walls.some((w) => px >= w.x0 - 0.14 && px <= w.x1 + 0.14 && pz >= w.z0 - 0.14 && pz <= w.z1 + 0.14);
    const inOpen = openings.some(
      (o) =>
        (o.type === 'window' || o.type === 'rail') &&
        px >= o.x0 - 0.14 &&
        px <= o.x1 + 0.14 &&
        pz >= o.z0 - 0.14 &&
        pz <= o.z1 + 0.14,
    );
    if (inWall || inOpen) covered++;
  }
  return covered / samples >= 0.72;
}

/**
 * Returns guardrail segments along edges of a void opening on upper floors,
 * skipping edges already enclosed by walls/windows/railings and leaving stair
 * exit gaps open where `stairs[].path` enters or exits this level.
 */
export function voidGuardrailSegments(
  li: number,
  plan: Plan,
  v: VoidOpening,
): Rect[] {
  if (li <= 0) return [];
  const ls = levelsOf(plan);
  const lv = ls[li];
  const lvId = lv.id || `t${li + 1}`;
  const out: Rect[] = [];

  const edges: { side: 't' | 'b' | 'l' | 'r'; r: Rect }[] = [
    { side: 't', r: { x0: v.x0, x1: v.x1, z0: v.z0 - 0.04, z1: v.z0 + 0.04 } },
    { side: 'b', r: { x0: v.x0, x1: v.x1, z0: v.z1 - 0.04, z1: v.z1 + 0.04 } },
    { side: 'l', r: { x0: v.x0 - 0.04, x1: v.x0 + 0.04, z0: v.z0, z1: v.z1 } },
    { side: 'r', r: { x0: v.x1 - 0.04, x1: v.x1 + 0.04, z0: v.z0, z1: v.z1 } },
  ];

  // Collect stair exit openings on this level from `stairs[].path`
  const exitPts: [number, number][] = [];
  if (v.kind === 'stair') {
    const relevant: StairSpec[] = (plan.stairs || []).filter((s) => s.to === lvId || s.from === lvId);
    for (const s of relevant) {
      if (s.to === lvId && s.path.length) exitPts.push(s.path[s.path.length - 1]);
      if (s.from === lvId && s.path.length) exitPts.push(s.path[0]);
    }
  }

  // Fallback legacy stair exit edge when no `stairs[]` path specs match
  const legacyOpen = new Set<'t' | 'b' | 'l' | 'r'>();
  if (v.kind === 'stair' && !exitPts.length) {
    const prevSt = ls[li - 1].items.find((i) => i.type === 'stair' && rectsOverlap(foot(i), v, 0.25));
    if (prevSt) {
      for (const side of stairExitEdges(prevSt)) legacyOpen.add(side);
    }
  }

  for (const { side, r } of edges) {
    if (legacyOpen.has(side)) continue;
    if (segmentCoveredByWalls(r, lv.walls, lv.openings)) continue;
    const hor = side === 't' || side === 'b';
    const hits = exitPts.filter(([px, pz]) =>
      hor
        ? px >= v.x0 - 0.45 && px <= v.x1 + 0.45 && Math.abs(pz - (side === 't' ? v.z0 : v.z1)) < 0.65
        : pz >= v.z0 - 0.45 && pz <= v.z1 + 0.45 && Math.abs(px - (side === 'l' ? v.x0 : v.x1)) < 0.65,
    );
    if (!hits.length) {
      out.push(r);
      continue;
    }
    // Split edge around stair landing gap (~0.85m wide)
    const gapHalf = 0.45;
    let pieces: [number, number][] = hor ? [[v.x0, v.x1]] : [[v.z0, v.z1]];
    for (const [px, pz] of hits) {
      const c = hor ? px : pz;
      pieces = pieces.flatMap(([a, b]) => {
        if (b <= c - gapHalf || a >= c + gapHalf) return [[a, b]];
        const next: [number, number][] = [];
        if (c - gapHalf - a > 0.18) next.push([a, c - gapHalf]);
        if (b - (c + gapHalf) > 0.18) next.push([c + gapHalf, b]);
        return next;
      });
    }
    for (const [a, b] of pieces) {
      out.push(
        hor
          ? { x0: a, x1: b, z0: r.z0, z1: r.z1 }
          : { x0: r.x0, x1: r.x1, z0: a, z1: b },
      );
    }
  }
  return out;
}

/**
 * Builds an architectural roof assembly (concrete + parapet, slatted louver pergola,
 * glass skylight canopy, or ribbed metal sheet roof) at its declared world elevation.
 */
export function buildRoofAssembly(
  parent: THREE.Group,
  pool: MaterialPool,
  roof: RoofSlab,
  levelBaseY: number,
  wallMat: THREE.Material,
  frameMat: THREE.Material,
  woodMat: THREE.Material,
  glassMat: THREE.Material,
): void {
  const w = roof.x1 - roof.x0;
  const d = roof.z1 - roof.z0;
  if (w <= 0.1 || d <= 0.1) return;
  const cx = (roof.x0 + roof.x1) / 2;
  const cz = (roof.z0 + roof.z1) / 2;
  const localY = roof.elevation - levelBaseY;
  const g = new THREE.Group();
  g.position.set(cx, localY, cz);
  parent.add(g);

  if (roof.type === 'concrete') {
    const slabH = 0.15;
    box(g, w, slabH, d, pool.mat('#d7d4cc', { roughness: 0.92 }), 0, -slabH, 0);
    // Parapet walls (tường chắn mái) + stone coping cap
    const pH = 0.36;
    const pT = 0.1;
    const capMat = pool.mat('#9b9890', { roughness: 0.72 });
    const rim: [number, number, number, number][] = [
      [0, -d / 2 + pT / 2, w, pT],
      [0, d / 2 - pT / 2, w, pT],
      [-w / 2 + pT / 2, 0, pT, d - pT * 2],
      [w / 2 - pT / 2, 0, pT, d - pT * 2],
    ];
    for (const [rx, rz, rw, rd] of rim) {
      if (rw <= 0.02 || rd <= 0.02) continue;
      box(g, rw, pH, rd, wallMat, rx, 0, rz);
      box(g, rw + 0.04, 0.045, rd + 0.04, capMat, rx, pH, rz);
    }
  } else if (roof.type === 'louver') {
    // Perimeter steel pergola frame + evenly spaced timber/aluminum slats
    const beamH = 0.12;
    const beamT = 0.07;
    box(g, w, beamH, beamT, frameMat, 0, -beamH / 2, -d / 2 + beamT / 2);
    box(g, w, beamH, beamT, frameMat, 0, -beamH / 2, d / 2 - beamT / 2);
    box(g, beamT, beamH, d, frameMat, -w / 2 + beamT / 2, -beamH / 2, 0);
    box(g, beamT, beamH, d, frameMat, w / 2 - beamT / 2, -beamH / 2, 0);
    const spacing = 0.22;
    const count = Math.max(3, Math.floor((d - beamT * 2) / spacing));
    const step = (d - beamT * 2) / count;
    for (let i = 0; i < count; i++) {
      const sz = -d / 2 + beamT + step * (i + 0.5);
      box(g, w - beamT * 2, 0.085, 0.04, woodMat, 0, -0.042, sz);
    }
    // Clear polycarbonate weather cap subtle pane above slats
    const poly = box(g, w - 0.04, 0.012, d - 0.04, glassMat, 0, beamH / 2, 0);
    poly.castShadow = false;
    poly.userData.pane = true;
  } else if (roof.type === 'glass') {
    const beamH = 0.08;
    box(g, w, beamH, 0.06, frameMat, 0, -beamH, -d / 2 + 0.03);
    box(g, w, beamH, 0.06, frameMat, 0, -beamH, d / 2 - 0.03);
    const ribs = Math.max(2, Math.round(w / 0.9));
    for (let i = 0; i <= ribs; i++) {
      box(g, 0.045, beamH, d, frameMat, -w / 2 + (w * i) / ribs, -beamH, 0);
    }
    const pane = box(g, w - 0.02, 0.02, d - 0.02, glassMat, 0, 0, 0);
    pane.castShadow = false;
    pane.userData.pane = true;
  } else {
    // Corrugated/ribbed metal sheet roof
    const sheetMat = pool.mat('#68707a', { metalness: 0.65, roughness: 0.36 });
    box(g, w, 0.04, d, sheetMat, 0, -0.04, 0);
    const ribs = Math.max(4, Math.floor(w / 0.25));
    for (let i = 0; i < ribs; i++) {
      box(g, 0.035, 0.025, d, frameMat, -w / 2 + (w * (i + 0.5)) / ribs, 0, 0);
    }
  }
}

/**
 * Builds composite procedural 3D models for `extras[]`:
 * - `car` (detailed SUV / Suzuki XL7 proportions, beveled body, wheels, mirrors, lights, roof rails)
 * - `drying_rack` (folding dual-wing stainless steel rack with rods & draped towel accents)
 * - `chair` (outdoor slatted terrace bistro chair)
 */
export function buildExtraProp(
  parent: THREE.Group,
  pool: MaterialPool,
  prop: ExtraProp,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  carColor?: string,
): void {
  const g = new THREE.Group();
  g.position.set(prop.x, 0, prop.z);
  g.rotation.y = (prop.rot * Math.PI) / 180;
  parent.add(g);

  if (prop.type === 'car') {
    const W = prop.w || 1.78;
    const D = prop.d || 4.45;
    const H = prop.h || 1.71;
    const resolvedColor = prop.color || carColor || '#d6dde5';
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: resolvedColor,
      metalness: 0.28,
      roughness: 0.32,
      clearcoat: 0.78,
      clearcoatRoughness: 0.18,
    });
    const trimMat = pool.mat('#262b32', { roughness: 0.76, metalness: 0.12 });
    const chromeMat = pool.mat('#e5e9ee', { metalness: 0.85, roughness: 0.2 });
    const tireMat = pool.mat('#191b1f', { roughness: 0.88, metalness: 0.04 });
    const alloyMat = pool.mat('#c6cdd6', { metalness: 0.75, roughness: 0.24 });
    const glassMat = pool.mat('#283c4c', { metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.84 });
    const headLightMat = pool.mat('#fff8e6', { emissive: '#fff0c8', emissiveIntensity: 0.65, roughness: 0.12 });
    const tailLightMat = pool.mat('#b82828', { emissive: '#8e1818', emissiveIntensity: 0.5, roughness: 0.18 });

    const wheelR = 0.34;
    const wheelW = 0.22;
    const clearance = 0.22;

    // 4 composite wheels + sculpted fender arches
    const wheelZ = [D * 0.31, -D * 0.31];
    const wheelX = [W / 2 - wheelW / 2 - 0.02, -W / 2 + wheelW / 2 + 0.02];
    for (const wz of wheelZ) {
      for (const wx of wheelX) {
        const wg = new THREE.Group();
        wg.position.set(wx, wheelR, wz);
        g.add(wg);
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24), tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        tire.receiveShadow = true;
        wg.add(tire);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, wheelW + 0.015, 16), alloyMat);
        rim.rotation.z = Math.PI / 2;
        wg.add(rim);
        // Subtle 5-spoke accent bar cross
        for (let a = 0; a < 3; a++) {
          const sp = new THREE.Mesh(new THREE.BoxGeometry(wheelW + 0.025, wheelR * 1.12, 0.045), alloyMat);
          sp.rotation.x = (a * Math.PI) / 3;
          wg.add(sp);
        }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.18, wheelR * 0.18, wheelW + 0.03, 12), trimMat);
        hub.rotation.z = Math.PI / 2;
        wg.add(hub);
      }
      // Subtle dark SUV wheel arch flare trim on each side
      for (const sx of [-1, 1]) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(wheelR + 0.055, 0.042, 8, 18, Math.PI),
          trimMat,
        );
        arch.position.set(sx * (W / 2 - 0.055), wheelR, wz);
        arch.rotation.y = Math.PI / 2;
        g.add(arch);
      }
    }

    // Lower SUV cladding skirt & bumpers
    box(g, W - 0.08, 0.14, D - 0.24, trimMat, 0, clearance, 0);
    box(g, W - 0.02, 0.18, 0.24, paintMat, 0, clearance + 0.06, D / 2 - 0.12);
    box(g, W - 0.02, 0.2, 0.24, paintMat, 0, clearance + 0.06, -D / 2 + 0.12);
    // Silver skid plates front & back
    box(g, W * 0.56, 0.07, 0.08, alloyMat, 0, clearance + 0.02, D / 2 - 0.02);
    box(g, W * 0.56, 0.07, 0.08, alloyMat, 0, clearance + 0.02, -D / 2 + 0.02);

    // Lower sculpted beltline body (hood + doors + quarter panels)
    const lowerShape = new THREE.Shape();
    lowerShape.moveTo(-D / 2 + 0.1, clearance + 0.14);
    lowerShape.lineTo(D / 2 - 0.1, clearance + 0.14);
    lowerShape.lineTo(D / 2 - 0.05, clearance + 0.56);
    lowerShape.lineTo(D * 0.44, clearance + 0.66); // grille brow
    lowerShape.lineTo(D * 0.24, clearance + 0.72); // sculpted hood slope
    lowerShape.lineTo(-D * 0.44, clearance + 0.78); // crisp beltline
    lowerShape.lineTo(-D / 2 + 0.06, clearance + 0.62); // rear bumper step
    lowerShape.lineTo(-D / 2 + 0.1, clearance + 0.14);

    const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
      depth: W - 0.18,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    lowerGeo.translate(0, 0, -(W - 0.18) / 2);
    lowerGeo.rotateY(-Math.PI / 2);
    const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    g.add(lowerMesh);

    // Slightly narrower upper cabin greenhouse so shoulders read authentically
    const cabinW = W - 0.28;
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(-D * 0.44, clearance + 0.72);
    cabinShape.lineTo(D * 0.22, clearance + 0.7);
    cabinShape.lineTo(D * 0.06, H - 0.09); // A-pillar slope
    cabinShape.lineTo(-D * 0.37, H - 0.09); // clean SUV roofline
    cabinShape.lineTo(-D * 0.46, clearance + 0.76); // rear hatch angle
    cabinShape.lineTo(-D * 0.44, clearance + 0.72);

    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: cabinW - 0.06,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    cabinGeo.translate(0, 0, -(cabinW - 0.06) / 2);
    cabinGeo.rotateY(-Math.PI / 2);
    const cabinMesh = new THREE.Mesh(cabinGeo, paintMat);
    cabinMesh.castShadow = true;
    g.add(cabinMesh);

    // Inset tinted side glass panels with body-colored pillars
    for (const sx of [-1, 1]) {
      const gx = sx * (cabinW / 2 + 0.012);
      // Front door window
      box(g, 0.02, 0.34, D * 0.16, glassMat, gx, clearance + 0.78, D * 0.01);
      // Middle row window
      box(g, 0.02, 0.34, D * 0.16, glassMat, gx, clearance + 0.79, -D * 0.18);
      // Rear quarter glass
      box(g, 0.02, 0.3, D * 0.1, glassMat, gx, clearance + 0.81, -D * 0.35);
      // Chrome lower window trim line
      box(g, 0.026, 0.018, D * 0.48, chromeMat, gx, clearance + 0.77, -D * 0.15);
      // Door handles
      box(g, 0.035, 0.03, 0.14, chromeMat, sx * (W / 2 - 0.02), clearance + 0.64, D * 0.02);
      box(g, 0.035, 0.03, 0.14, chromeMat, sx * (W / 2 - 0.02), clearance + 0.66, -D * 0.17);
      // Side wing mirrors
      box(g, 0.16, 0.09, 0.11, paintMat, sx * (W / 2 + 0.02), clearance + 0.8, D * 0.15);
      // Roof rails (slim anodized silver)
      box(g, 0.032, 0.04, D * 0.44, chromeMat, sx * (cabinW * 0.38), H - 0.055, -D * 0.16);
    }

    // Sloped front windshield glass & rear hatch glass
    const ws = box(g, cabinW - 0.1, 0.56, 0.028, glassMat, 0, clearance + 0.76, D * 0.145);
    ws.rotation.x = -0.62;
    const rw = box(g, cabinW - 0.12, 0.46, 0.028, glassMat, 0, clearance + 0.83, -D * 0.435);
    rw.rotation.x = 0.36;

    // Front grille + chrome bar + headlights + taillights
    box(g, W * 0.52, 0.2, 0.05, trimMat, 0, clearance + 0.38, D / 2 - 0.04);
    box(g, W * 0.54, 0.038, 0.06, chromeMat, 0, clearance + 0.49, D / 2 - 0.035);
    for (const sx of [-1, 1]) {
      box(g, 0.28, 0.11, 0.06, headLightMat, sx * (W * 0.34), clearance + 0.46, D / 2 - 0.045);
      box(g, 0.26, 0.16, 0.06, tailLightMat, sx * (W * 0.34), clearance + 0.56, -D / 2 + 0.045);
    }

    // Subtle hood crease strip + rear spoiler lip
    box(g, W * 0.42, 0.014, D * 0.16, paintMat, 0, clearance + 0.705, D * 0.31);
    box(g, cabinW - 0.08, 0.04, 0.12, paintMat, 0, H - 0.1, -D * 0.41);

    // License plates
    box(g, 0.36, 0.1, 0.02, pool.mat('#f4f4f2', { roughness: 0.4 }), 0, clearance + 0.18, D / 2 + 0.01);
    box(g, 0.36, 0.1, 0.02, pool.mat('#f4f4f2', { roughness: 0.4 }), 0, clearance + 0.32, -D / 2 - 0.01);
    addContactShadow(g, pool, W * 1.15, D * 1.05, 0.44);
  } else if (prop.type === 'drying_rack') {
    const W = prop.w || 0.7;
    const D = prop.d || 1.8;
    const H = prop.h || 1.1;
    const steel = pool.mat('#c6cdd4', { metalness: 0.78, roughness: 0.26 });
    const towelA = pool.mat('#e9e4da', { roughness: 0.92 });
    const towelB = pool.mat('#8ea4b2', { roughness: 0.9 });

    // Cross X legs
    for (const sx of [-W * 0.38, W * 0.38]) {
      const legA = cyl(g, 0.012, 0.012, H * 1.15, steel, sx, 0, 0, 8);
      legA.rotation.x = 0.48;
      legA.position.y = H * 0.42;
      const legB = cyl(g, 0.012, 0.012, H * 1.15, steel, sx, 0, 0, 8);
      legB.rotation.x = -0.48;
      legB.position.y = H * 0.42;
    }
    // Top horizontal side rails
    for (const sx of [-W * 0.38, W * 0.38]) {
      box(g, 0.02, 0.02, D, steel, sx, H * 0.85, 0);
    }
    // Drying cross rods + subtle draped laundry towels
    const bars = 7;
    for (let i = 0; i < bars; i++) {
      const rz = -D * 0.42 + (D * 0.84 * i) / (bars - 1);
      const bar = cyl(g, 0.007, 0.007, W * 0.76, steel, 0, H * 0.86, rz, 8);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = H * 0.86;
      if (i === 1) box(g, 0.36, 0.34, 0.025, towelA, -0.06, H * 0.54, rz);
      if (i === 4) box(g, 0.42, 0.28, 0.025, towelB, 0.04, H * 0.6, rz);
    }
    addContactShadow(g, pool, W * 1.2, D * 0.95, 0.24);
  } else {
    // Outdoor slatted terrace chair
    const W = prop.w || 0.55;
    const D = prop.d || 0.55;
    const seatY = 0.44;
    const backH = 0.84;
    // 4 steel legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = cyl(g, 0.014, 0.012, seatY, frameMat, sx * (W * 0.4), 0, sz * (D * 0.38), 10);
        leg.rotation.z = sx * -0.04;
      }
      // Side armrests
      box(g, 0.032, 0.025, D * 0.82, woodMat, sx * (W * 0.44), seatY + 0.18, 0);
      box(g, 0.02, 0.19, 0.02, frameMat, sx * (W * 0.44), seatY, D * 0.32);
    }
    // Seat frame + wooden slats
    for (let i = 0; i < 4; i++) {
      box(g, W * 0.84, 0.026, 0.085, woodMat, 0, seatY, -D * 0.3 + i * (D * 0.2));
    }
    // Backrest uprights + 3 curved slats
    for (const sx of [-1, 1]) {
      const up = box(g, 0.024, backH - seatY, 0.024, frameMat, sx * (W * 0.4), seatY, -D * 0.38);
      up.rotation.x = -0.14;
    }
    for (let i = 0; i < 3; i++) {
      const sl = box(g, W * 0.82, 0.07, 0.022, woodMat, 0, seatY + 0.16 + i * 0.11, -D * 0.4 - i * 0.015);
      sl.rotation.x = -0.14;
    }
    addContactShadow(g, pool, W * 1.15, D * 1.15, 0.28);
  }
}

/**
 * Builds a clean flat ground plane beneath the house so shadows stay grounded
 * with zero neighboring blocks or obstacles obstructing doors or sightlines.
 */
export function buildSurroundings(
  root: THREE.Group,
  pool: MaterialPool,
  bAll: Rect,
  night: boolean,
): void {
  const cx = (bAll.x0 + bAll.x1) / 2;
  const cz = (bAll.z0 + bAll.z1) / 2;
  const terrainMat = pool.mat(night ? '#1f232c' : '#d8dbd7', { roughness: 0.96 });
  const terrain = box(root, 120, 0.04, 120, terrainMat, cx, -0.09, cz);
  terrain.castShadow = false;
}

/**
 * Builds complete door assemblies (`swing`, `slide`, `fold`, `rolling`) with proper
 * frames, sills, handles, slats, and tracks. Returns an animatable entry for smooth
 * proximity auto-opening in walk mode.
 */
export function buildDoorAssembly(
  g: THREE.Group,
  pool: MaterialPool,
  o: Opening,
  len: number,
  th: number,
  H: number,
  lvIdx: number,
  wallMat: THREE.Material,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  foldOpen: boolean,
  slideOpen: boolean,
): { entry: DoorAnimEntry; blocksInitially: boolean } {
  const isRolling = o.kind === 'rolling';
  const dh = Math.min(o.h || (o.type === 'fold' ? H - 0.3 : isRolling ? 2.8 : 2.2), H);
  // Lintel wall above door up to ceiling (zero gap)
  if (H - dh > 0.01) {
    box(g, len, H - dh, th, wallMat, 0, dh);
  }

  // Jambs + head frame + subtle threshold strip
  const jambMat = o.type === 'slidedoor' || isRolling ? frameMat : woodMat;
  for (const i of [-1, 1]) {
    box(g, 0.045, dh, th + 0.024, jambMat, i * (len / 2 - 0.022));
  }
  box(g, len, 0.045, th + 0.024, jambMat, 0, dh - 0.045);
  box(g, len, 0.012, th + 0.01, pool.mat('#8b8d90', { metalness: 0.35, roughness: 0.55 }), 0, 0);

  const worldX = (o.x0 + o.x1) / 2;
  const worldZ = (o.z0 + o.z1) / 2;

  if (isRolling) {
    // Overhead shutter housing box
    const boxMat = pool.mat('#4d5259', { metalness: 0.55, roughness: 0.42 });
    const slatMat = pool.mat('#8a9097', { metalness: 0.62, roughness: 0.34 });
    const seamMat = pool.mat('#585e66', { metalness: 0.5, roughness: 0.48 });
    box(g, len + 0.04, 0.32, th + 0.24, boxMat, 0, dh - 0.02, 0.06);

    // Side steel guide rails
    for (const s of [-1, 1]) {
      box(g, 0.055, dh, 0.065, boxMat, s * (len / 2 - 0.028), 0, 0);
    }

    // Animated ribbed curtain group that rolls vertically upward
    const curtain = new THREE.Group();
    const usableH = Math.max(0.4, dh - 0.05);
    const slats = Math.max(10, Math.round(usableH / 0.14));
    const sh = usableH / slats;
    for (let i = 0; i < slats; i++) {
      box(curtain, len - 0.09, sh - 0.012, 0.024, i % 2 ? slatMat : seamMat, 0, i * sh, 0);
    }
    // Bottom locking bar
    box(curtain, len - 0.08, 0.06, 0.04, boxMat, 0, 0, 0.005);
    g.add(curtain);

    const baseOpen = true;
    const initAmt = DOOR_OPEN_REST_AMT;
    curtain.position.y = initAmt * (usableH - 0.06);
    curtain.scale.y = Math.max(0.03, 1 - initAmt * 0.97);

    const entry: DoorAnimEntry = {
      kind: 'rolling',
      rect: o,
      lvIdx,
      worldX,
      worldZ,
      len,
      dh,
      openAmt: initAmt,
      targetAmt: initAmt,
      baseOpen,
      swingDir: 1,
      hingeSide: 1,
      localOpensSign: 1,
      slideDir: 1,
      rollerCurtain: curtain,
      rollerMaxH: usableH,
    };
    applyDoorPose(entry);

    return {
      entry,
      blocksInitially: !baseOpen,
    };
  }

  const meta = resolveDoorMeta(o);

  if (o.type === 'door') {
    const { hingeSide, localOpensSign, swingDir, leaves } = meta;
    // Keep swing doors opened >95% by default so tours glide smoothly without flapping
    const baseOpen = true;
    const initAmt = SWING_REST_OPEN_AMT;
    const accentMat = pool.mat('#7d6956', { roughness: 0.78 });

    if (leaves >= 2) {
      // Double-leaf doorway
      const leafW = Math.max(0.25, (len - 0.11) / 2);
      const pivR = new THREE.Group();
      pivR.position.set(len / 2 - 0.045, 0, 0);
      g.add(pivR);
      box(pivR, leafW, dh - 0.06, 0.045, woodMat, -leafW / 2, 0.01);
      box(pivR, leafW * 0.72, (dh - 0.36) * 0.45, 0.05, accentMat, -leafW / 2, 0.22);
      box(pivR, leafW * 0.72, (dh - 0.36) * 0.38, 0.05, accentMat, -leafW / 2, dh * 0.52);
      box(pivR, 0.12, 0.025, 0.11, frameMat, -leafW + 0.09, 0.98);

      const pivL = new THREE.Group();
      pivL.position.set(-len / 2 + 0.045, 0, 0);
      g.add(pivL);
      box(pivL, leafW, dh - 0.06, 0.045, woodMat, leafW / 2, 0.01);
      box(pivL, leafW * 0.72, (dh - 0.36) * 0.45, 0.05, accentMat, leafW / 2, 0.22);
      box(pivL, leafW * 0.72, (dh - 0.36) * 0.38, 0.05, accentMat, leafW / 2, dh * 0.52);
      box(pivL, 0.12, 0.025, 0.11, frameMat, leafW - 0.09, 0.98);

      const entry: DoorAnimEntry = {
        kind: 'swing',
        rect: o,
        lvIdx,
        worldX,
        worldZ,
        len,
        dh,
        openAmt: initAmt,
        targetAmt: initAmt,
        baseOpen,
        swingDir,
        hingeSide: 1,
        localOpensSign,
        slideDir: 1,
        pivot: pivR,
        pivot2: pivL,
      };
      applyDoorPose(entry);

      return {
        entry,
        blocksInitially: !baseOpen,
      };
    }

    const piv = new THREE.Group();
    piv.position.set(hingeSide * (len / 2 - 0.045), 0, 0);
    g.add(piv);
    const lw = Math.max(0.2, len - 0.09);
    const leafSign = -hingeSide; // extends away from hinge into doorway
    // Solid leaf + recessed panel accent + lever handle on both sides
    box(piv, lw, dh - 0.06, 0.045, woodMat, (leafSign * lw) / 2, 0.01);
    box(piv, lw * 0.72, (dh - 0.36) * 0.45, 0.05, accentMat, (leafSign * lw) / 2, 0.22);
    box(piv, lw * 0.72, (dh - 0.36) * 0.38, 0.05, accentMat, (leafSign * lw) / 2, dh * 0.52);
    box(piv, 0.13, 0.025, 0.11, frameMat, leafSign * (lw - 0.11), 0.98);

    const entry: DoorAnimEntry = {
      kind: 'swing',
      rect: o,
      lvIdx,
      worldX,
      worldZ,
      len,
      dh,
      openAmt: initAmt,
      targetAmt: initAmt,
      baseOpen,
      swingDir,
      hingeSide,
      localOpensSign,
      slideDir: 1,
      pivot: piv,
    };
    applyDoorPose(entry);

    return {
      entry,
      blocksInitially: !baseOpen,
    };
  }

  if (o.type === 'slidedoor') {
    const { slideDir, leaves } = meta;
    // Fixed rail track at top
    box(g, len, 0.03, th + 0.04, frameMat, 0, dh - 0.03);
    const baseOpen = slideOpen;
    const initAmt = baseOpen ? DOOR_OPEN_REST_AMT : 0;

    const buildSlideLeaf = (parent: THREE.Group, w: number) => {
      const pane = box(parent, w, dh - 0.05, 0.012, glassMat, 0, 0.02);
      pane.castShadow = false;
      pane.userData.pane = true;
      for (const i of [-1, 0, 1]) {
        box(parent, 0.038, dh - 0.05, 0.034, frameMat, i * (w / 2 - 0.019), 0.02);
      }
      for (const y of [0.02, dh - 0.07]) {
        box(parent, w, 0.04, 0.034, frameMat, 0, y);
      }
    };

    if (leaves >= 2) {
      // 2-leaf slider: fixed leaf sits at the destination end (`slideDir`),
      // sliding leaf starts at the opposite end and slides over it toward `slideDir`.
      const leafW = len / 2 + 0.02;
      const fixedGrp = new THREE.Group();
      fixedGrp.position.set(slideDir * (len / 2 - leafW / 2), 0, th / 2 - 0.008);
      g.add(fixedGrp);
      buildSlideLeaf(fixedGrp, leafW);

      const slideBaseX = -slideDir * (len / 2 - leafW / 2);
      const slideTravel = Math.max(0.1, len - leafW);
      const p = new THREE.Group();
      p.position.set(slideBaseX, 0, th / 2 + 0.035);
      g.add(p);
      buildSlideLeaf(p, leafW);

      const entry: DoorAnimEntry = {
        kind: 'slide',
        rect: o,
        lvIdx,
        worldX,
        worldZ,
        len,
        dh,
        openAmt: initAmt,
        targetAmt: initAmt,
        baseOpen,
        swingDir: 1,
        hingeSide: slideDir < 0 ? -1 : 1,
        localOpensSign: 1,
        slideDir,
        slideBaseX,
        slideTravel,
        slideGroup: p,
      };
      applyDoorPose(entry);

      return {
        entry,
        blocksInitially: !baseOpen,
      };
    }

    // 1-leaf slider running outside the wall face toward `slideDir`
    const p = new THREE.Group();
    p.position.set(0, 0, th / 2 + 0.035);
    g.add(p);
    buildSlideLeaf(p, len);

    const entry: DoorAnimEntry = {
      kind: 'slide',
      rect: o,
      lvIdx,
      worldX,
      worldZ,
      len,
      dh,
      openAmt: initAmt,
      targetAmt: initAmt,
      baseOpen,
      swingDir: 1,
      hingeSide: slideDir < 0 ? -1 : 1,
      localOpensSign: 1,
      slideDir,
      slideBaseX: 0,
      slideTravel: len * SLIDE_OPEN_RATIO,
      slideGroup: p,
    };
    applyDoorPose(entry);

    return {
      entry,
      blocksInitially: !baseOpen,
    };
  }

  // Bi-fold glass/wood door (`type === 'fold'`)
  const { hingeSide, localOpensSign } = meta;
  const n = Math.max(2, meta.leaves);
  const pw = len / n;
  const baseOpen = foldOpen;
  const initAmt = baseOpen ? DOOR_OPEN_REST_AMT : 0;
  const foldPanels: { group: THREE.Group; index: number; pw: number }[] = [];
  const frostedMat = pool.mat('#edf0ea', { transparent: true, opacity: 0.62, roughness: 0.14, depthWrite: false });
  for (let i = 0; i < n; i++) {
    const pan = new THREE.Group();
    g.add(pan);
    box(pan, pw - 0.012, dh - 0.06, 0.03, frameMat, 0, 0.01);
    const gl = box(pan, pw * 0.72, dh * 0.78, 0.034, frostedMat, 0, dh * 0.12);
    gl.castShadow = false;
    gl.userData.pane = true;
    foldPanels.push({ group: pan, index: i, pw });
  }
  const entry: DoorAnimEntry = {
    kind: 'fold',
    rect: o,
    lvIdx,
    worldX,
    worldZ,
    len,
    dh,
    openAmt: initAmt,
    targetAmt: initAmt,
    baseOpen,
    swingDir: 1,
    hingeSide,
    localOpensSign,
    slideDir: 1,
    foldPanels,
  };
  applyDoorPose(entry);
  return {
    entry,
    blocksInitially: !baseOpen,
  };
}

/**
 * Builds mounted equipment & technical shafts from `levels[].equipment[]`:
 * - `indoor_ac`: wall-mounted split AC indoor unit facing into the room (does NOT block walking).
 * - `shaft`: floor-to-ceiling vertical technical enclosure (blocks walking).
 * - `other`: simple labeled box (blocks walking when elevation < 1.8 m).
 */
export function buildEquipmentAssembly(
  parent: THREE.Group,
  pool: MaterialPool,
  eq: EquipmentItem,
  lv: LevelPlan,
  wallMat: THREE.Material,
  frameMat: THREE.Material,
): { blocksWalk: boolean } {
  const w = Math.max(0.05, eq.x1 - eq.x0);
  const d = Math.max(0.05, eq.z1 - eq.z0);
  const cx = (eq.x0 + eq.x1) / 2;
  const cz = (eq.z0 + eq.z1) / 2;
  const H = lv.ceil || 3;

  if (eq.type === 'shaft') {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    parent.add(g);
    box(g, w, H, d, wallMat, 0, 0, 0);
    // Subtle recessed vertical access trim panel
    const trimMat = pool.mat('#d6d9dc', { roughness: 0.72 });
    const panelW = Math.max(0.12, Math.min(w, d) * 0.62);
    if (w >= d) {
      box(g, panelW, Math.min(1.1, H * 0.45), 0.014, trimMat, 0, 0.85, d / 2 + 0.004);
      box(g, w + 0.012, 0.07, d + 0.012, frameMat, 0, 0.01, 0);
    } else {
      box(g, 0.014, Math.min(1.1, H * 0.45), panelW, trimMat, w / 2 + 0.004, 0.85, 0);
      box(g, w + 0.012, 0.07, d + 0.012, frameMat, 0, 0.01, 0);
    }
    return { blocksWalk: true };
  }

  if (eq.type === 'indoor_ac') {
    const eh = eq.h ?? 0.3;
    const isHor = w >= d;
    const unitW = isHor ? w : d;
    const unitD = isHor ? d : w;

    // Detect which wall side the AC hugs so the airflow louver faces into the room.
    let rotY = 0; // local +Z faces into room
    const tol = 0.14;
    const touchesZ0 = lv.walls.some(
      (wl) => Math.abs(wl.z1 - eq.z0) <= tol && wl.x1 > eq.x0 + 0.05 && wl.x0 < eq.x1 - 0.05,
    );
    const touchesZ1 = lv.walls.some(
      (wl) => Math.abs(wl.z0 - eq.z1) <= tol && wl.x1 > eq.x0 + 0.05 && wl.x0 < eq.x1 - 0.05,
    );
    const touchesX0 = lv.walls.some(
      (wl) => Math.abs(wl.x1 - eq.x0) <= tol && wl.z1 > eq.z0 + 0.05 && wl.z0 < eq.z1 - 0.05,
    );
    const touchesX1 = lv.walls.some(
      (wl) => Math.abs(wl.x0 - eq.x1) <= tol && wl.z1 > eq.z0 + 0.05 && wl.z0 < eq.z1 - 0.05,
    );

    if (isHor) {
      if (touchesZ0 && !touchesZ1) rotY = 0; // +Z into room
      else if (touchesZ1 && !touchesZ0) rotY = Math.PI; // -Z into room
      else {
        const rm = lv.rooms.find((r) => cx >= r.x0 && cx <= r.x1 && cz >= r.z0 && cz <= r.z1);
        rotY = rm && cz > (rm.z0 + rm.z1) / 2 ? Math.PI : 0;
      }
    } else {
      if (touchesX0 && !touchesX1) rotY = Math.PI / 2; // +X into room
      else if (touchesX1 && !touchesX0) rotY = -Math.PI / 2; // -X into room
      else {
        const rm = lv.rooms.find((r) => cx >= r.x0 && cx <= r.x1 && cz >= r.z0 && cz <= r.z1);
        rotY = rm && cx > (rm.x0 + rm.x1) / 2 ? -Math.PI / 2 : Math.PI / 2;
      }
    }

    const g = new THREE.Group();
    g.position.set(cx, eq.elevation, cz);
    g.rotation.y = rotY;
    parent.add(g);

    const bodyMat = pool.mat('#f3f5f7', { roughness: 0.32, metalness: 0.06 });
    const ventMat = pool.mat('#2f363d', { roughness: 0.6 });
    const ledMat = pool.mat('#22c55e', { emissive: '#22c55e', emissiveIntensity: 0.9, roughness: 0.2 });

    // Main split indoor unit housing
    box(g, unitW, eh, unitD, bodyMat, 0, 0, 0);
    // Subtle front chamfer fascia + bottom airflow slot & vane angled downward into room
    box(g, unitW - 0.02, eh * 0.62, 0.018, bodyMat, 0, eh * 0.3, unitD / 2 + 0.006);
    box(g, unitW - 0.06, 0.045, 0.03, ventMat, 0, 0.02, unitD / 2 - 0.004);
    const vane = box(g, unitW - 0.08, 0.008, 0.036, bodyMat, 0, 0.028, unitD / 2 + 0.015);
    vane.rotation.x = 0.42;
    // Top intake grille dark strip
    box(g, unitW - 0.06, 0.008, unitD * 0.45, ventMat, 0, eh, -unitD * 0.14);
    // Tiny power indicator LED on right-front
    box(g, 0.022, 0.01, 0.008, ledMat, unitW * 0.36, eh * 0.24, unitD / 2 + 0.014);
    return { blocksWalk: false };
  }

  // `other`: preserve real thin thickness (e.g. 1 cm glass partitions, 5 cm wall TVs)
  const rawW = Math.max(0.008, eq.x1 - eq.x0);
  const rawD = Math.max(0.008, eq.z1 - eq.z0);
  const eh = eq.h ?? 0.8;
  const g = new THREE.Group();
  g.position.set(cx, eq.elevation, cz);
  parent.add(g);

  const isGlassPart = /kính|glass/i.test(eq.name || '');
  if (isGlassPart) {
    const partGlass = pool.mat('#d9eff7', {
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
    });
    const pane = box(g, rawW, eh, rawD, partGlass, 0, 0, 0);
    pane.castShadow = false;
    pane.userData.pane = true;
    const isHorPart = rawW >= rawD;
    const railW = isHorPart ? rawW : Math.max(0.024, rawW);
    const railD = isHorPart ? Math.max(0.024, rawD) : rawD;
    box(g, railW, 0.028, railD, frameMat, 0, eh - 0.028, 0);
    box(g, railW, 0.022, railD, frameMat, 0, 0, 0);
    return { blocksWalk: eq.elevation < 1.8 };
  }

  const boxMat = pool.mat('#cbd2d9', { roughness: 0.72, metalness: 0.12 });
  box(g, rawW, eh, rawD, boxMat, 0, 0, 0);
  if (typeof document !== 'undefined' && eq.name) {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e6eaee';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = '#6c757d';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, cv.width - 4, cv.height - 4);
      ctx.fillStyle = '#212529';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(eq.name.slice(0, 18), cv.width / 2, cv.height / 2);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      pool.texPool.push(tex);
      const labelMat = new THREE.MeshBasicMaterial({ map: tex });
      const isHor = rawW >= rawD;
      const span = isHor ? rawW : rawD;
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(span, 0.6), Math.min(eh, 0.18)),
        labelMat,
      );
      const tol = 0.14;
      if (isHor) {
        const touchesZ1 = lv.walls.some(
          (wl) => Math.abs(wl.z0 - eq.z1) <= tol && wl.x1 > eq.x0 + 0.05 && wl.x0 < eq.x1 - 0.05,
        );
        const touchesZ0 = lv.walls.some(
          (wl) => Math.abs(wl.z1 - eq.z0) <= tol && wl.x1 > eq.x0 + 0.05 && wl.x0 < eq.x1 - 0.05,
        );
        const faceNegZ = touchesZ1 && !touchesZ0;
        label.position.set(0, eh / 2, faceNegZ ? -(rawD / 2 + 0.004) : rawD / 2 + 0.004);
        if (faceNegZ) label.rotation.y = Math.PI;
      } else {
        const touchesX1 = lv.walls.some(
          (wl) => Math.abs(wl.x0 - eq.x1) <= tol && wl.z1 > eq.z0 + 0.05 && wl.z0 < eq.z1 - 0.05,
        );
        const touchesX0 = lv.walls.some(
          (wl) => Math.abs(wl.x1 - eq.x0) <= tol && wl.z1 > eq.z0 + 0.05 && wl.z0 < eq.z1 - 0.05,
        );
        const faceNegX = touchesX1 && !touchesX0;
        label.position.set(faceNegX ? -(rawW / 2 + 0.004) : rawW / 2 + 0.004, eh / 2, 0);
        label.rotation.y = faceNegX ? -Math.PI / 2 : Math.PI / 2;
      }
      g.add(label);
    }
  }
  return { blocksWalk: eq.elevation < 1.8 };
}

/**
 * Pure audit helper for Giai đoạn 3 verification tests:
 * - verifies continuous column runs across floors
 * - verifies zero vertical gaps between walls, ceiling, and next floor slab
 * - verifies skylights / top open terraces are not capped by solid ceilings
 * - verifies BFS room reachability from the front entrance / rolling door
 */
export function verifyShellIntegrity(plan: Plan): ShellAuditResult {
  const ls = levelsOf(plan);
  const runs = mergeColumnRuns(plan);
  const brokenCols = runs.filter((r) => r.y1 - r.y0 < 1.0).length;
  const verticalGapErrors: string[] = [];

  for (let i = 0; i < ls.length - 1; i++) {
    const curY = levelFloorY(i, plan);
    const ceilTop = curY + (ls[i].ceil || 3);
    const nextY = levelFloorY(i + 1, plan);
    const slabTh = levelFloorThickness(i + 1, plan);
    const slabBottom = nextY - slabTh;
    const gap = Math.abs(slabBottom - ceilTop);
    if (gap > 0.03) {
      verticalGapErrors.push(
        `Khe hở ${gap.toFixed(3)} m giữa đỉnh tường tầng ${ls[i].name || i + 1} (${ceilTop.toFixed(2)}m) và đáy sàn tầng ${ls[i + 1].name || i + 2} (${slabBottom.toFixed(2)}m).`,
      );
    }
  }

  // Check top-level skylight & terrace remain open
  let openTopVoidsOk = true;
  const topIdx = ls.length - 1;
  const topCeil = levelCeilingRects(topIdx, plan);
  for (const v of ls[topIdx].voids || []) {
    if (v.kind === 'skylight' || v.kind === 'atrium') {
      const vc = rCenter(v);
      const covered = topCeil.some(
        (cr) => vc.x > cr.x0 + 0.05 && vc.x < cr.x1 - 0.05 && vc.z > cr.z0 + 0.05 && vc.z < cr.z1 - 0.05,
      );
      if (covered) openTopVoidsOk = false;
    }
  }

  // Multi-floor BFS reachability across rooms through doors/openings/stairs
  const reachable = new Set<string>();
  const adj = new Map<string, Set<string>>();
  const key = (li: number, ri: number) => `${li}:${ri}`;
  const label = (li: number, ri: number) => `${ls[li].name || `T${li + 1}`} / ${ls[li].rooms[ri].name}`;

  const addEdge = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };

  ls.forEach((lv, li) => {
    const wallRects = cut(lv.walls, lv.openings);
    // Connect adjacent rooms sharing a passable opening OR open boundary with no wall
    for (let i = 0; i < lv.rooms.length; i++) {
      for (let j = i + 1; j < lv.rooms.length; j++) {
        const ra = lv.rooms[i];
        const rb = lv.rooms[j];
        const touchX = Math.abs(ra.x1 - rb.x0) < 0.25 || Math.abs(rb.x1 - ra.x0) < 0.25;
        const touchZ = Math.abs(ra.z1 - rb.z0) < 0.25 || Math.abs(rb.z1 - ra.z0) < 0.25;
        const overlapX = Math.min(ra.x1, rb.x1) - Math.max(ra.x0, rb.x0);
        const overlapZ = Math.min(ra.z1, rb.z1) - Math.max(ra.z0, rb.z0);
        if ((touchX && overlapZ > 0.35) || (touchZ && overlapX > 0.35)) {
          const seam: Rect = touchX
            ? {
                x0: Math.min(ra.x1, rb.x1) - 0.16,
                x1: Math.max(ra.x0, rb.x0) + 0.16,
                z0: Math.max(ra.z0, rb.z0),
                z1: Math.min(ra.z1, rb.z1),
              }
            : {
                x0: Math.max(ra.x0, rb.x0),
                x1: Math.min(ra.x1, rb.x1),
                z0: Math.min(ra.z1, rb.z1) - 0.16,
                z1: Math.max(ra.z0, rb.z0) + 0.16,
              };
          const hasDoor = lv.openings.some(
            (o) =>
              (o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold') &&
              rectsOverlap(o, seam, 0.2),
          );
          const blockedByWall = wallRects.some((w) => {
            const ox = Math.min(w.x1, seam.x1) - Math.max(w.x0, seam.x0);
            const oz = Math.min(w.z1, seam.z1) - Math.max(w.z0, seam.z0);
            return ox > 0.04 && oz > 0.04 && Math.max(ox, oz) > Math.max(seam.x1 - seam.x0, seam.z1 - seam.z0) * 0.65;
          });
          if (hasDoor || !blockedByWall) {
            addEdge(key(li, i), key(li, j));
          }
        }
      }
    }
  });

  // Connect rooms across floors via `stairs[]` (or legacy stair items when `stairs[]` is absent)
  if (plan.stairs?.length) {
    for (const st of plan.stairs) {
      const fi = ls.findIndex((l) => l.id === st.from);
      const ti = ls.findIndex((l) => l.id === st.to);
      if (fi < 0 || ti < 0 || !st.path.length) continue;
      const p0 = st.path[0];
      const p1 = st.path[st.path.length - 1];
      const fromIdx = ls[fi].rooms.findIndex(
        (r) => p0[0] >= r.x0 - 0.2 && p0[0] <= r.x1 + 0.2 && p0[1] >= r.z0 - 0.2 && p0[1] <= r.z1 + 0.2,
      );
      const toIdx = ls[ti].rooms.findIndex(
        (r) => p1[0] >= r.x0 - 0.2 && p1[0] <= r.x1 + 0.2 && p1[1] >= r.z0 - 0.2 && p1[1] <= r.z1 + 0.2,
      );
      if (fromIdx >= 0 && toIdx >= 0) {
        addEdge(key(fi, fromIdx), key(ti, toIdx));
      }
    }
  } else {
    for (let li = 0; li < ls.length - 1; li++) {
      for (const stItem of ls[li].items.filter((i) => i.type === 'stair')) {
        const f = foot(stItem);
        const fc = rCenter(f);
        const fromIdx = ls[li].rooms.findIndex((r) => rectsOverlap(r, f, 0.25));
        const toIdx = ls[li + 1].rooms.findIndex(
          (r) => fc.x >= r.x0 - 0.25 && fc.x <= r.x1 + 0.25 && fc.z >= r.z0 - 0.25 && fc.z <= r.z1 + 0.25,
        );
        if (fromIdx >= 0 && toIdx >= 0) addEdge(key(li, fromIdx), key(li + 1, toIdx));
      }
    }
  }

  // Start BFS from ground-level room nearest front door / gate
  const gRooms = ls[0]?.rooms || [];
  let startIdx = 0;
  const frontDoor = ls[0]?.openings.find(
    (o) => o.type === 'door' || o.type === 'fold' || o.type === 'slidedoor',
  );
  if (frontDoor && gRooms.length) {
    const dc = rCenter(frontDoor);
    let bestD = Infinity;
    gRooms.forEach((r, idx) => {
      const rc = rCenter(r);
      const d = Math.hypot(rc.x - dc.x, rc.z - dc.z);
      if (d < bestD) {
        bestD = d;
        startIdx = idx;
      }
    });
  }

  if (gRooms.length) {
    const q = [key(0, startIdx)];
    reachable.add(q[0]);
    while (q.length) {
      const cur = q.shift()!;
      for (const nxt of adj.get(cur) || []) {
        if (!reachable.has(nxt)) {
          reachable.add(nxt);
          q.push(nxt);
        }
      }
    }
  }

  const reachableRooms: string[] = [];
  const unreachableRooms: string[] = [];
  ls.forEach((lv, li) => {
    lv.rooms.forEach((_, ri) => {
      const k = key(li, ri);
      // Skylight wells without doors are vertical light shafts, note separately if unreachable
      if (reachable.has(k)) reachableRooms.push(label(li, ri));
      else unreachableRooms.push(label(li, ri));
    });
  });

  return {
    ok: brokenCols === 0 && verticalGapErrors.length === 0 && openTopVoidsOk,
    columnRuns: runs.length,
    brokenColumnCount: brokenCols,
    verticalGapErrors,
    openTopVoidsOk,
    reachableRooms,
    unreachableRooms,
  };
}
