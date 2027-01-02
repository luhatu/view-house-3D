import type { ExtraProp, FurnitureItem, LevelPlan, Opening, Plan, Rect } from '../types/app';
import { computeLevelDoorClearance } from './doorAngle';
import { foot, grow, hit, levelsOf, MAX_RISER_HEIGHT, SOLID } from './plan';

export type PlanCheckKind =
  | 'bounds'
  | 'align_column'
  | 'align_void'
  | 'riser'
  | 'no_access'
  | 'orphan_opening'
  | 'blocked_door'
  | 'door_clearance';

export interface PlanCheckIssue {
  id: string;
  kind: PlanCheckKind;
  severity: 'error' | 'warning';
  levelIdx: number;
  levelName: string;
  message: string;
  rect: Rect;
}

const centerOf = (r: Rect): [number, number] => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];

const dist = (a: Rect, b: Rect): number => {
  const [ax, az] = centerOf(a);
  const [bx, bz] = centerOf(b);
  return Math.hypot(ax - bx, az - bz);
};

function outerEnvelope(lv: LevelPlan): Rect | null {
  const rails = lv.openings.filter((o) => o.type === 'rail');
  const all: Rect[] = [...lv.walls, ...(lv.columns || []), ...rails];
  if (!all.length) return null;
  return {
    x0: Math.min(...all.map((w) => w.x0)),
    z0: Math.min(...all.map((w) => w.z0)),
    x1: Math.max(...all.map((w) => w.x1)),
    z1: Math.max(...all.map((w) => w.z1)),
  };
}

function extraRect(ex: ExtraProp): Rect {
  const s = ((ex.rot % 180) + 180) % 180 !== 0;
  const w = s ? ex.d : ex.w;
  const d = s ? ex.w : ex.d;
  return { x0: ex.x - w / 2, x1: ex.x + w / 2, z0: ex.z - d / 2, z1: ex.z + d / 2 };
}

function openingClearRect(o: Opening): Rect {
  if (o.kind === 'rolling') return grow(o, 0.08);
  const hor = o.x1 - o.x0 >= o.z1 - o.z0;
  const k = o.type === 'fold' ? 0.25 : 0.45;
  return grow(o, hor ? -0.02 : k, hor ? k : -0.02);
}

/**
 * Runs all Phase 2 geometric & structural checks for the 2D review screen:
 * - Room dimension span vs outer wall envelope
 * - Column, skylight, and stair-void alignment between adjacent levels
 * - Stair riser height > 0.19 m
 * - Rooms without any doorway access
 * - Openings not sitting on a wall
 * - Furniture / extras blocking doorways
 */
export function runPlanChecks(plan: Plan): PlanCheckIssue[] {
  const ls: LevelPlan[] = levelsOf(plan);
  const issues: PlanCheckIssue[] = [];
  let seq = 1;

  for (let li = 0; li < ls.length; li++) {
    const lv = ls[li];
    const lvName = lv.name || `Tầng ${li + 1}`;
    const env = outerEnvelope(lv);

    // 1. Total component (rooms) span vs outer wall envelope
    if (env && lv.rooms.length > 0) {
      const rx0 = Math.min(...lv.rooms.map((r) => r.x0));
      const rz0 = Math.min(...lv.rooms.map((r) => r.z0));
      const rx1 = Math.max(...lv.rooms.map((r) => r.x1));
      const rz1 = Math.max(...lv.rooms.map((r) => r.z1));
      const tol = 0.28;
      if (Math.abs(rx0 - env.x0) > tol || Math.abs(rx1 - env.x1) > tol || Math.abs(rz0 - env.z0) > tol || Math.abs(rz1 - env.z1) > tol) {
        issues.push({
          id: `chk_${seq++}`,
          kind: 'bounds',
          severity: 'warning',
          levelIdx: li,
          levelName: lvName,
          message: `Tổng kích thước phòng (${(rx1 - rx0).toFixed(2)}×${(rz1 - rz0).toFixed(2)} m) lệch phủ bì tường/cột/lan can (${(env.x1 - env.x0).toFixed(2)}×${(env.z1 - env.z0).toFixed(2)} m).`,
          rect: { x0: rx0, z0: rz0, x1: rx1, z1: rz1 },
        });
      }
    }

    // 2. Column alignment against floor below
    if (li > 0 && lv.columns?.length && ls[li - 1].columns?.length) {
      const belowCols = ls[li - 1].columns!;
      for (const col of lv.columns) {
        const aligned = belowCols.some((bc) => dist(col, bc) <= 0.16);
        if (!aligned) {
          issues.push({
            id: `chk_${seq++}`,
            kind: 'align_column',
            severity: 'error',
            levelIdx: li,
            levelName: lvName,
            message: `Cột tại (${col.x0.toFixed(2)}, ${col.z0.toFixed(2)}) lệch trục so với ${ls[li - 1].name || `Tầng ${li}`}.`,
            rect: col,
          });
        }
      }
    }

    // 3. Void alignment (skylight & stair) against floor below
    if (li > 0 && lv.voids?.length) {
      const belowVoids = ls[li - 1].voids || [];
      for (const v of lv.voids) {
        if (v.kind === 'skylight' && belowVoids.some((bv) => bv.kind === 'skylight')) {
          const ok = belowVoids.some((bv) => bv.kind === 'skylight' && dist(v, bv) <= 0.18);
          if (!ok) {
            issues.push({
              id: `chk_${seq++}`,
              kind: 'align_void',
              severity: 'error',
              levelIdx: li,
              levelName: lvName,
              message: `Giếng trời (${v.x0.toFixed(2)}, ${v.z0.toFixed(2)}) lệch so với tầng dưới.`,
              rect: v,
            });
          }
        }
        if (v.kind === 'stair' && li > 1 && belowVoids.some((bv) => bv.kind === 'stair')) {
          const ok = belowVoids.some((bv) => bv.kind === 'stair' && dist(v, bv) <= 0.25);
          if (!ok) {
            issues.push({
              id: `chk_${seq++}`,
              kind: 'align_void',
              severity: 'warning',
              levelIdx: li,
              levelName: lvName,
              message: `Ô thang (${v.x0.toFixed(2)}, ${v.z0.toFixed(2)}) lệch so với tầng dưới.`,
              rect: v,
            });
          }
        }
      }
    }

    // 4. Openings not placed on any wall (skip railings which span open edges)
    for (const o of lv.openings) {
      if (o.type === 'rail') continue;
      const onWall = lv.walls.some((w) => hit(grow(o, 0.12), w));
      if (!onWall) {
        issues.push({
          id: `chk_${seq++}`,
          kind: 'orphan_opening',
          severity: 'error',
          levelIdx: li,
          levelName: lvName,
          message: `Cửa (${o.type}) tại (${o.x0.toFixed(2)}, ${o.z0.toFixed(2)}) không nằm trên tường.`,
          rect: o,
        });
      }
    }

    // 5. Rooms without doorway access (skip open balconies/skylights and pure stair halls)
    const entryOpenings = lv.openings.filter((o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold');
    for (const r of lv.rooms) {
      if (r.floor === 'out' || r.use === 'balcony') continue;
      const isStairShaft = r.use === 'hall' && /thang/i.test(r.name);
      if (isStairShaft) continue;
      const hasDoor = entryOpenings.some((o) => hit(grow(r, 0.18), o));
      if (!hasDoor) {
        issues.push({
          id: `chk_${seq++}`,
          kind: 'no_access',
          severity: 'warning',
          levelIdx: li,
          levelName: lvName,
          message: `Phòng "${r.name}" chưa có cửa đi/lùa kết nối.`,
          rect: r,
        });
      }
    }

    // 6. Solid furniture / extras blocking doors + exact door angle / passage / slide / fold checks
    const doorClearance = computeLevelDoorClearance(lv);
    for (const w of doorClearance.warnings) {
      issues.push({
        id: `chk_${seq++}`,
        kind: 'door_clearance',
        severity: w.kind === 'override_collision' ? 'error' : 'warning',
        levelIdx: li,
        levelName: lvName,
        message: w.message,
        rect: w.rect,
      });
    }
    const flaggedDoorIndices = new Set(doorClearance.warnings.map((w) => w.openingIndex));
    for (let oi = 0; oi < lv.openings.length; oi++) {
      const o = lv.openings[oi];
      if (o.type !== 'door' && o.type !== 'slidedoor' && o.type !== 'fold') continue;
      if (flaggedDoorIndices.has(oi)) continue;
      const clr = openingClearRect(o);
      const blocker = lv.items.find((it: FurnitureItem) => SOLID.has(it.type) && hit(foot(it), clr));
      if (blocker) {
        issues.push({
          id: `chk_${seq++}`,
          kind: 'blocked_door',
          severity: 'error',
          levelIdx: li,
          levelName: lvName,
          message: `Vật dụng "${blocker.type}" chắn cửa tại (${o.x0.toFixed(2)}, ${o.z0.toFixed(2)}).`,
          rect: foot(blocker),
        });
      }
      if (lv.extras?.length) {
        const exBlock = lv.extras.find((ex) => hit(extraRect(ex), clr));
        if (exBlock) {
          issues.push({
            id: `chk_${seq++}`,
            kind: 'blocked_door',
            severity: 'error',
            levelIdx: li,
            levelName: lvName,
            message: `Vật thể "${exBlock.model || exBlock.type}" chắn cửa tại (${o.x0.toFixed(2)}, ${o.z0.toFixed(2)}).`,
            rect: extraRect(exBlock),
          });
        }
      }
    }
  }

  // 7. Stair riser height > 0.19 m
  if (plan.stairs?.length) {
    for (const st of plan.stairs) {
      if (st.risersOnDrawing != null && st.risersOnDrawing > 0) {
        const riserH = st.rise / st.risersOnDrawing;
        if (riserH > MAX_RISER_HEIGHT) {
          const fromIdx = Math.max(0, ls.findIndex((l) => l.id === st.from));
          const pt = st.path[0] || [0, 0];
          issues.push({
            id: `chk_${seq++}`,
            kind: 'riser',
            severity: 'error',
            levelIdx: fromIdx,
            levelName: ls[fromIdx]?.name || st.from,
            message: `Cầu thang "${st.id}": ${st.risersOnDrawing} bậc cho ${st.rise} m = ${(riserH * 1000).toFixed(0)} mm/bậc (> 190 mm).`,
            rect: { x0: pt[0] - 0.4, z0: pt[1] - 0.4, x1: pt[0] + 0.4, z1: pt[1] + 0.4 },
          });
        }
      }
    }
  }

  return issues;
}
