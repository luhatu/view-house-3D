import type { FurnitureItem, FurnitureType, LevelPlan, Opening, Plan, Rect, Room, RoomFloor, RoomUse } from '../types/app';
import { generate } from './layoutGen';

export interface TraceOptions {
  /** Standard structural wall thickness in meters (0.10, 0.15, 0.20). */
  wallThicknessM?: number;
  /** Optional explicit total building length (X axis, meters) to calibrate scale. */
  targetWidthM?: number;
  /** Optional explicit total building depth (Z axis, meters) to calibrate scale. */
  targetDepthM?: number;
  /** Wall luminance cutoff (0..255). Default 168 handles both black and grey CAD walls. */
  threshold?: number;
  /** Order bottom-to-top (typical architectural sheet: roof on top, ground on bottom). */
  bottomToTop?: boolean;
}

export interface DetectedBand {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  wallsPx: { x0: number; y0: number; x1: number; y1: number; dir: 'h' | 'v' }[];
  suggestedName: string;
}

export interface TraceResult {
  imgW: number;
  imgH: number;
  analyzeScale: number;
  wallThickPx: number;
  metersPerPx: number;
  scaleSource: 'user_width' | 'user_depth' | 'wall_thickness' | 'heuristic_clamped';
  bands: DetectedBand[];
  widthM: number;
  depthM: number;
  levelCount: number;
  wallCount: number;
  openingCount: number;
  roomCount: number;
  itemCount: number;
}

interface RawRun {
  a: number;
  b: number;
  c0: number;
  c1: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round5(v: number): number {
  return +(Math.round(v * 20) / 20).toFixed(2);
}

/**
 * Pure grayscale pixel buffer analyzer — decoupled from DOM so it can also run in tests/Node.
 */
export function analyzeFloorplanPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  imgW: number,
  imgH: number,
  opts: TraceOptions = {},
): TraceResult {
  const threshold = opts.threshold ?? 168;
  const wallThicknessM = opts.wallThicknessM ?? 0.1;
  const bottomToTop = opts.bottomToTop ?? true;

  // 1. Threshold to binary dark mask (ignoring extreme outer 3% border frame/titlelines)
  const raw = new Uint8Array(imgW * imgH);
  const padX = Math.floor(imgW * 0.03);
  const padY = Math.floor(imgH * 0.03);
  for (let y = padY; y < imgH - padY; y++) {
    const rowOff = y * imgW;
    for (let x = padX; x < imgW - padX; x++) {
      const i = (rowOff + x) * 4;
      const lum = rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114;
      raw[rowOff + x] = lum < threshold ? 1 : 0;
    }
  }

  // Mask out any full-span sheet border lines (>70% dark across row or column)
  for (let y = padY; y < imgH - padY; y++) {
    let cnt = 0;
    const rowOff = y * imgW;
    for (let x = padX; x < imgW - padX; x++) cnt += raw[rowOff + x];
    if (cnt > (imgW - 2 * padX) * 0.7) {
      for (let x = padX; x < imgW - padX; x++) raw[rowOff + x] = 0;
    }
  }
  for (let x = padX; x < imgW - padX; x++) {
    let cnt = 0;
    for (let y = padY; y < imgH - padY; y++) cnt += raw[y * imgW + x];
    if (cnt > (imgH - 2 * padY) * 0.7) {
      for (let y = padY; y < imgH - padY; y++) raw[y * imgW + x] = 0;
    }
  }

  // 2. 1-pass morphological opening (keeps solid thick structural walls, drops thin text/furniture/hatching)
  const eroded = new Uint8Array(imgW * imgH);
  for (let y = 1; y < imgH - 1; y++) {
    const r0 = (y - 1) * imgW;
    const r1 = y * imgW;
    const r2 = (y + 1) * imgW;
    for (let x = 1; x < imgW - 1; x++) {
      const sum =
        raw[r0 + x - 1] + raw[r0 + x] + raw[r0 + x + 1] +
        raw[r1 + x - 1] + raw[r1 + x] + raw[r1 + x + 1] +
        raw[r2 + x - 1] + raw[r2 + x] + raw[r2 + x + 1];
      if (sum >= 7) eroded[r1 + x] = 1;
    }
  }

  const mask = new Uint8Array(imgW * imgH);
  for (let y = 1; y < imgH - 1; y++) {
    const r0 = (y - 1) * imgW;
    const r1 = y * imgW;
    const r2 = (y + 1) * imgW;
    for (let x = 1; x < imgW - 1; x++) {
      const hit =
        eroded[r0 + x - 1] | eroded[r0 + x] | eroded[r0 + x + 1] |
        eroded[r1 + x - 1] | eroded[r1 + x] | eroded[r1 + x + 1] |
        eroded[r2 + x - 1] | eroded[r2 + x] | eroded[r2 + x + 1];
      mask[r1 + x] = hit;
    }
  }

  // 3. Split vertically stacked floor plans by horizontal projection of cleaned wall pixels
  const rowCounts = new Int32Array(imgH);
  for (let y = 0; y < imgH; y++) {
    let s = 0;
    const off = y * imgW;
    for (let x = 0; x < imgW; x++) s += mask[off + x];
    rowCounts[y] = s;
  }

  const minRowInk = Math.max(12, Math.floor(imgW * 0.025));
  const rawBands: [number, number][] = [];
  let inBand = false;
  let bStart = 0;
  let gap = 0;
  const maxGap = Math.max(20, Math.floor(imgH * 0.025));
  for (let y = 0; y < imgH; y++) {
    if (rowCounts[y] >= minRowInk) {
      if (!inBand) {
        inBand = true;
        bStart = y;
      }
      gap = 0;
    } else if (inBand) {
      gap++;
      if (gap > maxGap) {
        rawBands.push([bStart, y - gap]);
        inBand = false;
      }
    }
  }
  if (inBand) rawBands.push([bStart, imgH - 1]);

  // Filter out thin title/text strips
  const minBandH = Math.max(60, Math.floor(imgH * 0.09));
  let validBands = rawBands.filter(([y0, y1]) => y1 - y0 >= minBandH);
  if (!validBands.length) {
    validBands = [[padY, imgH - padY]];
  }
  if (bottomToTop && validBands.length > 1) {
    validBands = [...validBands].reverse();
  }

  // 4. Extract thick horizontal & vertical wall segments in each band and collect thickness samples
  const thicknessSamples: number[] = [];
  const bands: DetectedBand[] = [];

  for (let bi = 0; bi < validBands.length; bi++) {
    const [by0, by1] = validBands[bi];
    const minRunH = Math.max(18, Math.floor(imgW * 0.025));
    const minRunV = Math.max(18, Math.floor((by1 - by0) * 0.1));
    const maxThick = Math.max(18, Math.floor(Math.min(imgW, imgH) * 0.032));

    // Horizontal solid runs
    const hRuns: RawRun[] = [];
    for (let y = by0; y <= by1; y++) {
      const off = y * imgW;
      let x = 0;
      while (x < imgW) {
        if (!mask[off + x]) {
          x++;
          continue;
        }
        const sx = x;
        while (x < imgW && mask[off + x]) x++;
        if (x - sx >= minRunH) {
          hRuns.push({ a: sx, b: x - 1, c0: y, c1: y });
        }
      }
    }

    // Group adjacent horizontal scanlines with overlapping X intervals into thick wall rects
    const hWalls = mergeParallelRuns(hRuns, maxThick);
    for (const w of hWalls) {
      const th = w.c1 - w.c0 + 1;
      if (th >= 3 && th <= maxThick) thicknessSamples.push(th);
    }

    // Vertical solid runs
    const vRuns: RawRun[] = [];
    for (let x = 0; x < imgW; x++) {
      let y = by0;
      while (y <= by1) {
        if (!mask[y * imgW + x]) {
          y++;
          continue;
        }
        const sy = y;
        while (y <= by1 && mask[y * imgW + x]) y++;
        if (y - sy >= minRunV) {
          vRuns.push({ a: sy, b: y - 1, c0: x, c1: x });
        }
      }
    }
    const vWalls = mergeParallelRuns(vRuns, maxThick);
    for (const w of vWalls) {
      const th = w.c1 - w.c0 + 1;
      if (th >= 3 && th <= maxThick) thicknessSamples.push(th);
    }

    // Keep only crisp wall-like segments (skip giant filled boxes)
    const wallList: DetectedBand['wallsPx'] = [];
    for (const w of hWalls) {
      const th = w.c1 - w.c0 + 1;
      if (th >= 3 && th <= maxThick) {
        wallList.push({ x0: w.a, x1: w.b + 1, y0: w.c0, y1: w.c1 + 1, dir: 'h' });
      }
    }
    for (const w of vWalls) {
      const th = w.c1 - w.c0 + 1;
      if (th >= 3 && th <= maxThick) {
        wallList.push({ x0: w.c0, x1: w.c1 + 1, y0: w.a, y1: w.b + 1, dir: 'v' });
      }
    }

    const xs = wallList.flatMap((w) => [w.x0, w.x1]);
    const ys = wallList.flatMap((w) => [w.y0, w.y1]);
    const x0 = xs.length ? Math.min(...xs) : padX;
    const x1 = xs.length ? Math.max(...xs) : imgW - padX;
    const y0 = ys.length ? Math.min(...ys) : by0;
    const y1 = ys.length ? Math.max(...ys) : by1;

    const total = validBands.length;
    let suggestedName = `Tầng ${bi + 1}`;
    if (total === 1) suggestedName = 'Tầng trệt';
    else if (total === 2) suggestedName = bi === 0 ? 'Tầng trệt' : 'Lầu 1';
    else if (total === 3) suggestedName = bi === 0 ? 'Tầng trệt' : bi === 1 ? 'Lầu 1' : 'Sân thượng';

    bands.push({ y0, y1, x0, x1, wallsPx: wallList, suggestedName });
  }

  // 5. Estimate dominant wall thickness (median) & calculate accurate meters/px scale
  thicknessSamples.sort((a, b) => a - b);
  const wallThickPx = thicknessSamples.length
    ? thicknessSamples[Math.floor(thicknessSamples.length * 0.5)]
    : 8;

  const spanX = Math.max(1, Math.max(...bands.map((b) => b.x1)) - Math.min(...bands.map((b) => b.x0)));
  const spanZ = Math.max(1, Math.max(...bands.map((b) => b.y1 - b.y0)));

  let metersPerPx = wallThicknessM / Math.max(2, wallThickPx);
  let scaleSource: TraceResult['scaleSource'] = 'wall_thickness';

  if (opts.targetWidthM && opts.targetWidthM > 1.5) {
    metersPerPx = opts.targetWidthM / spanX;
    scaleSource = 'user_width';
  } else if (opts.targetDepthM && opts.targetDepthM > 1.5) {
    metersPerPx = opts.targetDepthM / spanZ;
    scaleSource = 'user_depth';
  } else {
    // Rendered architectural illustrations often thicken 100mm lines visually for legibility.
    // Guard against tiny unreal houses (e.g. 4.5m x 2.6m) by fitting depth to realistic Vietnamese scale.
    const rawW = spanX * metersPerPx;
    const rawD = spanZ * metersPerPx;
    if (rawD < 4.4 || rawW < 6.5) {
      const targetD = 5.4;
      metersPerPx = Math.max(metersPerPx, targetD / spanZ);
      scaleSource = 'heuristic_clamped';
    }
  }

  const widthM = +(spanX * metersPerPx).toFixed(2);
  const depthM = +(spanZ * metersPerPx).toFixed(2);

  // Quick preview counts via buildPlanFromTrace
  const previewPlan = buildPlanFromTraceInternal(bands, metersPerPx, wallThicknessM, 'Xem trước');
  const ls = previewPlan.levels || [previewPlan];
  const wallCount = ls.reduce((s, l) => s + l.walls.length, 0);
  const openingCount = ls.reduce((s, l) => s + l.openings.length, 0);
  const roomCount = ls.reduce((s, l) => s + l.rooms.length, 0);
  const itemCount = ls.reduce((s, l) => s + l.items.length, 0);

  return {
    imgW,
    imgH,
    analyzeScale: 1,
    wallThickPx,
    metersPerPx,
    scaleSource,
    bands,
    widthM,
    depthM,
    levelCount: ls.length,
    wallCount,
    openingCount,
    roomCount,
    itemCount,
  };
}

function mergeParallelRuns(runs: RawRun[], maxThick: number): RawRun[] {
  if (!runs.length) return [];
  const out: RawRun[] = [];
  const used = new Uint8Array(runs.length);

  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    let cur = { ...runs[i] };
    used[i] = 1;
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = i + 1; j < runs.length; j++) {
        if (used[j]) continue;
        const r = runs[j];
        if (r.c0 > cur.c1 + 2 || r.c1 < cur.c0 - 2) continue;
        if (Math.min(cur.b, r.b) - Math.max(cur.a, r.a) < 8) continue;
        if (Math.max(cur.c1, r.c1) - Math.min(cur.c0, r.c0) + 1 > maxThick + 4) continue;
        cur = {
          a: Math.min(cur.a, r.a),
          b: Math.max(cur.b, r.b),
          c0: Math.min(cur.c0, r.c0),
          c1: Math.max(cur.c1, r.c1),
        };
        used[j] = 1;
        changed = true;
      }
    }
    out.push(cur);
  }
  return out;
}

function buildPlanFromTraceInternal(
  bands: DetectedBand[],
  mPerPx: number,
  wallT: number,
  planName: string,
): Plan {
  if (!bands.length) {
    return { name: planName, ceil: 3, walls: [], openings: [], rooms: [], items: [] };
  }

  // Align bands flush to their common right (rear) outer wall, matching townhouse sheets
  const minGlobalX = Math.min(...bands.map((b) => b.x0));
  const maxGlobalX = Math.max(...bands.map((b) => b.x1));
  const refRightX = maxGlobalX;
  const maxHpx = Math.max(...bands.map((b) => b.y1 - b.y0));

  const levels: LevelPlan[] = bands.map((band, idx) => {
    const rightShift = refRightX - band.x1;
    const ox = minGlobalX;
    const oy = band.y0;
    const zPad = ((maxHpx - (band.y1 - band.y0)) / 2) * mPerPx;

    const walls: Rect[] = [];
    for (const wp of band.wallsPx) {
      if (wp.dir === 'h') {
        const x0 = round5((wp.x0 + rightShift - ox) * mPerPx);
        const x1 = round5((wp.x1 + rightShift - ox) * mPerPx);
        if (x1 - x0 < 0.45) continue;
        const zc = round5((wp.y0 + wp.y1) * 0.5 - oy) * mPerPx + zPad;
        const z0 = round5(zc - wallT / 2);
        walls.push({ x0, z0, x1, z1: round5(z0 + wallT) });
      } else {
        const z0 = round5((wp.y0 - oy) * mPerPx + zPad);
        const z1 = round5((wp.y1 - oy) * mPerPx + zPad);
        if (z1 - z0 < 0.45) continue;
        const xc = round5(((wp.x0 + wp.x1) * 0.5 + rightShift - ox) * mPerPx);
        const x0 = round5(xc - wallT / 2);
        walls.push({ x0, z0, x1: round5(x0 + wallT), z1 });
      }
    }

    const cleanWalls = dedupeWalls(walls);
    const openings = inferOpenings(cleanWalls, wallT);
    const rooms = inferRooms(cleanWalls, idx, bands.length);

    const level: LevelPlan = {
      id: `t${idx + 1}`,
      name: band.suggestedName,
      ceil: idx === 0 ? 3.2 : idx === bands.length - 1 && bands.length >= 3 ? 2.8 : 3.0,
      walls: cleanWalls,
      openings,
      rooms,
      items: [],
    };
    level.items = populateLevelFurniture(level, idx);
    return level;
  });

  if (levels.length === 1) {
    const l = levels[0];
    return {
      name: planName,
      ceil: l.ceil,
      walls: l.walls,
      openings: l.openings,
      rooms: l.rooms,
      items: l.items,
    };
  }

  return {
    name: planName,
    ceil: levels[0].ceil,
    walls: [],
    openings: [],
    rooms: [],
    items: [],
    activeLevel: 0,
    levels,
  };
}

function dedupeWalls(walls: Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const w of walls) {
    const dup = out.some(
      (o) =>
        Math.abs(o.x0 - w.x0) < 0.12 &&
        Math.abs(o.x1 - w.x1) < 0.12 &&
        Math.abs(o.z0 - w.z0) < 0.12 &&
        Math.abs(o.z1 - w.z1) < 0.12,
    );
    if (!dup) out.push(w);
  }
  return out;
}

/**
 * Infers candidate doors/windows from clean collinear gaps between wall segments (0.70m .. 2.40m).
 */
function inferOpenings(walls: Rect[], wallT: number): Opening[] {
  const out: Opening[] = [];
  const horiz = walls.filter((w) => w.x1 - w.x0 > w.z1 - w.z0);
  const vert = walls.filter((w) => w.z1 - w.z0 >= w.x1 - w.x0);

  for (let i = 0; i < horiz.length; i++) {
    for (let j = i + 1; j < horiz.length; j++) {
      const a = horiz[i];
      const b = horiz[j];
      if (Math.abs((a.z0 + a.z1) / 2 - (b.z0 + b.z1) / 2) > wallT * 1.4) continue;
      const left = a.x1 <= b.x0 ? a : b;
      const right = left === a ? b : a;
      const gap = right.x0 - left.x1;
      if (gap >= 0.55 && gap <= 2.6) {
        const z0 = round5((a.z0 + b.z0) / 2);
        out.push({
          type: gap >= 1.45 ? 'slidedoor' : 'door',
          x0: round5(left.x1),
          z0,
          x1: round5(right.x0),
          z1: round5(z0 + wallT),
        });
      }
    }
  }

  for (let i = 0; i < vert.length; i++) {
    for (let j = i + 1; j < vert.length; j++) {
      const a = vert[i];
      const b = vert[j];
      if (Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) > wallT * 1.4) continue;
      const top = a.z1 <= b.z0 ? a : b;
      const bot = top === a ? b : a;
      const gap = bot.z0 - top.z1;
      if (gap >= 0.55 && gap <= 2.6) {
        const x0 = round5((a.x0 + b.x0) / 2);
        out.push({
          type: gap >= 1.45 ? 'window' : 'door',
          x0,
          z0: round5(top.z1),
          x1: round5(x0 + wallT),
          z1: round5(bot.z0),
        });
      }
    }
  }

  // Avoid duplicate/overlapping openings
  const unique: Opening[] = [];
  for (const o of out) {
    const cx = (o.x0 + o.x1) / 2;
    const cz = (o.z0 + o.z1) / 2;
    if (!unique.some((u) => Math.hypot((u.x0 + u.x1) / 2 - cx, (u.z0 + u.z1) / 2 - cz) < 0.45)) {
      unique.push(o);
    }
  }
  return unique.slice(0, 14);
}

/**
 * Coarse wall-grid flood fill splitting each floor envelope into walkable Room rectangles
 * so users immediately get room tabs, beauty shots, and auto-layout zones.
 */
function inferRooms(walls: Rect[], lvIdx: number, totalLevels: number): Room[] {
  if (!walls.length) return [];
  const x0 = Math.min(...walls.map((w) => w.x0));
  const z0 = Math.min(...walls.map((w) => w.z0));
  const x1 = Math.max(...walls.map((w) => w.x1));
  const z1 = Math.max(...walls.map((w) => w.z1));
  const W = x1 - x0;
  const D = z1 - z0;
  if (W < 1.5 || D < 1.5) return [];

  // Split along dominant internal vertical lines (x positions with tall wall coverage)
  const xCuts = [x0];
  const vWalls = walls.filter((w) => w.z1 - w.z0 >= D * 0.28);
  const xs = vWalls.map((w) => round5((w.x0 + w.x1) / 2)).sort((a, b) => a - b);
  for (const cx of xs) {
    if (cx - xCuts[xCuts.length - 1] >= 1.15 && x1 - cx >= 1.0) {
      xCuts.push(cx);
    }
  }
  xCuts.push(x1);

  const zCuts = [z0];
  const hWalls = walls.filter((w) => w.x1 - w.x0 >= W * 0.25);
  const zs = hWalls.map((w) => round5((w.z0 + w.z1) / 2)).sort((a, b) => a - b);
  for (const cz of zs) {
    if (cz - zCuts[zCuts.length - 1] >= 1.15 && z1 - cz >= 1.0) {
      zCuts.push(cz);
    }
  }
  zCuts.push(z1);

  const rooms: Room[] = [];
  let idx = 1;
  for (let zi = 0; zi < zCuts.length - 1; zi++) {
    for (let xi = 0; xi < xCuts.length - 1; xi++) {
      const rx0 = round5(xCuts[xi] + 0.05);
      const rz0 = round5(zCuts[zi] + 0.05);
      const rx1 = round5(xCuts[xi + 1] - 0.05);
      const rz1 = round5(zCuts[zi + 1] - 0.05);
      const rw = rx1 - rx0;
      const rd = rz1 - rz0;
      if (rw * rd < 2.2) continue;

      let use: RoomUse = 'living';
      let floor: RoomFloor = 'wood';
      let name = `Phòng ${idx++}`;
      const isTopFloor = totalLevels >= 3 && lvIdx === totalLevels - 1;
      if (isTopFloor && rw * rd >= 10) {
        use = 'balcony';
        floor = 'out';
        name = 'Sân thượng';
      } else if (xi === xCuts.length - 2 && rw <= 2.1) {
        use = 'balcony';
        floor = 'out';
        name = 'Giếng trời / Sân sau';
      } else if (rw * rd < 4.8) {
        use = 'wc';
        floor = 'tile';
        name = `WC ${idx - 1}`;
      } else if (zi === 0 && xi >= 1 && lvIdx <= 1) {
        use = 'kitchen';
        floor = 'tile';
        name = 'Bếp / Ăn';
      } else if (lvIdx === 0 && xi === 0) {
        use = 'living';
        floor = 'wood';
        name = 'Phòng khách';
      } else if (lvIdx === 1 && rw * rd >= 6) {
        use = 'bed';
        floor = 'wood';
        name = `Phòng ngủ ${idx - 1}`;
      }

      rooms.push({
        name,
        use,
        floor,
        x0: rx0,
        z0: rz0,
        x1: rx1,
        z1: rz1,
        view: [round5(rx0 + 0.35), round5(rz0 + 0.35), round5(rx1 - 0.35), round5(rz1 - 0.35)],
      });
    }
  }

  // Fallback: single bounding room if wall layout had no full dividers
  if (!rooms.length) {
    rooms.push({
      name: lvIdx === 0 ? 'Phòng chính' : `Không gian T${lvIdx + 1}`,
      use: lvIdx === 0 ? 'living' : 'bed',
      floor: 'wood',
      x0: round5(x0 + 0.1),
      z0: round5(z0 + 0.1),
      x1: round5(x1 - 0.1),
      z1: round5(z1 - 0.1),
      view: [round5(x0 + 0.5), round5(z0 + 0.5), round5(x1 - 0.5), round5(z1 - 0.5)],
    });
  }

  // Ensure unique room names on the same floor so room tabs & beauty-shot keys never collide
  const used = new Map<string, number>();
  for (const r of rooms) {
    const count = (used.get(r.name) || 0) + 1;
    used.set(r.name, count);
    if (count > 1) r.name = `${r.name} ${count}`;
  }

  return rooms.slice(0, 8);
}

function mkItem(
  type: FurnitureType,
  x: number,
  z: number,
  w: number,
  d: number,
  rot = 0,
): FurnitureItem {
  return {
    type,
    x: +x.toFixed(3),
    z: +z.toFixed(3),
    w: +w.toFixed(3),
    d: +d.toFixed(3),
    rot,
  };
}

/**
 * Automatically populates fixed room fixtures (kitchen, WC, balcony greenery, terrace plants/washer)
 * and runs layoutGen.generate() so every room in an auto-traced plan is fully furnished and readable.
 */
export function populateLevelFurniture(level: LevelPlan, lvIdx: number): FurnitureItem[] {
  const fixed: FurnitureItem[] = level.items.filter((i) => i.type === 'stair');
  const extras: FurnitureItem[] = [];
  let hasKitchen = false;
  const hasTypeInRoom = (list: FurnitureItem[], r: Rect, types: FurnitureType[]) =>
    list.some(
      (it) =>
        types.includes(it.type) &&
        it.x >= r.x0 &&
        it.x <= r.x1 &&
        it.z >= r.z0 &&
        it.z <= r.z1,
    );

  for (const r of level.rooms) {
    const rw = r.x1 - r.x0;
    const rd = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;

    if (r.use === 'kitchen' && !hasTypeInRoom(fixed, r, ['counter', 'sink', 'stove'])) {
      if (!hasKitchen) {
        hasKitchen = true;
        const cw = clamp(rw - 0.9, 1.4, 2.4);
        const cd = Math.min(0.58, rd * 0.28);
        const xCounter = r.x0 + 0.14 + cw / 2;
        const zCounter = r.z0 + 0.08 + cd / 2;
        fixed.push(mkItem('counter', xCounter, zCounter, cw, cd, 0));
        fixed.push(mkItem('sink', xCounter - cw * 0.22, zCounter, Math.min(0.7, cw * 0.32), Math.min(0.44, cd * 0.78), 0));
        fixed.push(mkItem('stove', xCounter + cw * 0.22, zCounter, Math.min(0.6, cw * 0.28), Math.min(0.44, cd * 0.78), 0));
        if (rw >= cw + 0.95) {
          fixed.push(mkItem('fridge', r.x1 - 0.42, zCounter + 0.02, 0.66, Math.min(0.6, cd), 0));
        } else if (rd >= 2.2) {
          fixed.push(mkItem('fridge', r.x1 - 0.4, r.z1 - 0.45, 0.64, 0.6, 270));
        }
        if (rw >= 2.2 && rd >= 2.4) {
          const dx = cx - 0.1;
          const dz = Math.min(r.z1 - 0.85, cz + 0.45);
          extras.push(mkItem('dining', dx, dz, Math.min(1.2, rw * 0.52), Math.min(1.25, rd * 0.46), 0));
          extras.push(mkItem('pendant', dx, dz, 0.55, 0.55, 0));
        }
      } else if (rw >= 1.8 && rd >= 1.8) {
        extras.push(mkItem('dining', cx, cz, Math.min(1.25, rw * 0.6), Math.min(1.3, rd * 0.6), 0));
        extras.push(mkItem('pendant', cx, cz, 0.55, 0.55, 0));
      }
    } else if (r.use === 'wc' && !hasTypeInRoom(fixed, r, ['basin', 'toilet', 'shower'])) {
      const topZ = r.z0 + 0.32;
      if (rw >= 1.5) {
        fixed.push(mkItem('basin', r.x0 + 0.42, topZ, 0.62, 0.44, 0));
        fixed.push(mkItem('toilet', Math.min(r.x1 - 0.35, r.x0 + 1.15), topZ + 0.08, 0.42, 0.66, 0));
        if (rd >= 1.65) {
          fixed.push(mkItem('shower', r.x1 - 0.48, r.z1 - 0.56, Math.min(0.8, rw * 0.45), Math.min(0.95, rd * 0.52), 0));
        }
      } else {
        fixed.push(mkItem('basin', cx, r.z0 + 0.3, Math.min(0.58, rw - 0.18), 0.42, 0));
        fixed.push(mkItem('toilet', cx, Math.min(r.z1 - 0.4, r.z0 + 1.05), 0.42, 0.64, 0));
      }
    } else if (r.use === 'balcony' && !hasTypeInRoom(extras, r, ['plant'])) {
      extras.push(mkItem('plant', r.x0 + 0.38, r.z0 + 0.42, 0.46, 0.46, 0));
      if (rw >= 2.2) extras.push(mkItem('plant', r.x1 - 0.42, r.z0 + 0.42, 0.48, 0.48, 0));
      if (rd >= 2.0) extras.push(mkItem('plant', r.x0 + 0.42, r.z1 - 0.45, 0.5, 0.5, 0));
      if (rw >= 3.2 && rd >= 2.8) {
        extras.push(mkItem('plant', r.x1 - 0.45, r.z1 - 0.45, 0.5, 0.5, 0));
      }
    } else if (r.use === 'work' && !hasTypeInRoom(fixed, r, ['washer', 'desk'])) {
      fixed.push(mkItem('washer', r.x0 + 0.42, r.z0 + 0.42, 0.6, 0.6, 0));
    }
  }

  // Run full layout generator for living, bedroom, work, entry furniture + rugs + curtains + art
  const seeded: LevelPlan = { ...level, items: fixed };
  const gen = generate(seeded, 'std', 1 + lvIdx * 17, 'vua');
  const out = [...gen.items, ...extras];

  // Fallback: ensure no living or bedroom ever remains empty if walls were irregular
  for (const r of level.rooms) {
    const rw = r.x1 - r.x0;
    const rd = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    if (r.use === 'living' && !hasTypeInRoom(out, r, ['sofa']) && rw >= 2.0 && rd >= 1.8) {
      const sw = clamp(rw * 0.55, 1.5, 2.2);
      out.push(mkItem('sofa', cx, r.z1 - 0.58, sw, 0.85, 180));
      out.push(mkItem('coffee', cx, r.z1 - 1.4, Math.min(1.0, sw * 0.5), 0.6, 0));
      out.push(mkItem('rug', cx, r.z1 - 1.25, Math.min(2.2, sw + 0.2), 1.5, 0));
      if (rd >= 2.7) out.push(mkItem('tvunit', cx, r.z0 + 0.28, Math.min(1.5, sw * 0.72), 0.34, 0));
      out.push(mkItem('plant', r.x0 + 0.35, r.z1 - 0.38, 0.44, 0.44, 0));
    } else if (r.use === 'bed' && !hasTypeInRoom(out, r, ['bed']) && rw >= 1.9 && rd >= 2.1) {
      const bw = clamp(rw * 0.48, 1.35, 1.7);
      const bd = Math.min(1.95, rd * 0.62);
      out.push(mkItem('bed', cx, r.z1 - bd / 2 - 0.14, bw, bd, 180));
      out.push(mkItem('nightstand', Math.max(r.x0 + 0.26, cx - bw / 2 - 0.22), r.z1 - 0.32, 0.34, 0.34, 180));
      if (rw >= 2.8) out.push(mkItem('wardrobe', r.x1 - 0.42, r.z0 + 0.68, 1.1, 0.52, 270));
      if (rd >= 2.8) out.push(mkItem('art', cx, r.z1 - 0.08, 1.0, 0.05, 180));
    }
  }

  return out;
}

/**
 * Runs client-side wall/floor detection directly on an HTMLImageElement (photo or rendered PDF page).
 */
export function analyzeFloorplanImage(img: HTMLImageElement, opts: TraceOptions = {}): TraceResult {
  const maxDim = 1152;
  const s = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(64, Math.round(img.width * s));
  const h = Math.max(64, Math.round(img.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) {
    throw new Error('Không khởi tạo được canvas phân tích ảnh.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const result = analyzeFloorplanPixels(data, w, h, opts);
  // Adjust metersPerPx back into original image pixel coordinates so tracing overlay matches BgImage.m
  return {
    ...result,
    analyzeScale: s,
    metersPerPx: result.metersPerPx * s,
  };
}

/**
 * Converts a TraceResult into a ready-to-edit, valid multi-level or single-level Plan JSON.
 */
export function buildPlanFromTrace(
  result: TraceResult,
  planName: string,
  opts: TraceOptions = {},
): Plan {
  const wallT = opts.wallThicknessM ?? 0.1;
  const scaledMPerPx = result.metersPerPx / Math.max(0.01, result.analyzeScale);
  const name = planName.trim() || `Bản vẽ ${result.levelCount} tầng`;
  return buildPlanFromTraceInternal(result.bands, scaledMPerPx, wallT, name);
}
