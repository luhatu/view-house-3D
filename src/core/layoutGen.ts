import type {
  Density,
  FurnitureItem,
  FurnitureType,
  LayoutOption,
  LevelPlan,
  Rect,
  Room,
} from '../types/app';
import { bounds, cut, FIXED, FNAMES, foot, front, grow, hit, shift, SOLID, useOf } from './plan';

const MAIN_TYPES = new Set<FurnitureType>([
  'sofa',
  'bed',
  'dining',
  'bar',
  'wardrobe',
  'shoecab',
  'desk',
  'tvunit',
  'counter',
  'fridge',
  'sink',
  'stove',
  'toilet',
  'basin',
  'shower',
  'washer',
  'shelf',
]);

const NO_FURNISH_NAME_RE =
  /giếng\s*trời|ô\s*thang|cầu\s*thang|tum\s*thang|khoảng\s*trống|chưa\s*rõ|skylight|atrium|stair/i;

const LAUNDRY_NAME_RE = /giặt|sân\s*phơi|laundry/i;

function isVoidOrEmptyRoom(r: Room, voids: Rect[]): boolean {
  if (r.autoFurnish === false) return true;
  if (NO_FURNISH_NAME_RE.test(r.name || '')) return true;
  const area = Math.max(0.01, (r.x1 - r.x0) * (r.z1 - r.z0));
  for (const v of voids) {
    const ix = Math.max(0, Math.min(r.x1, v.x1) - Math.max(r.x0, v.x0));
    const iz = Math.max(0, Math.min(r.z1, v.z1) - Math.max(r.z0, v.z0));
    if (ix * iz > area * 0.45) return true;
  }
  return false;
}

function isLaundryRoom(r: Room): boolean {
  return LAUNDRY_NAME_RE.test(r.name || '');
}

function roomContainsItem(r: Rect, it: FurnitureItem): boolean {
  return it.x >= r.x0 - 0.02 && it.x <= r.x1 + 0.02 && it.z >= r.z0 - 0.02 && it.z <= r.z1 + 0.02;
}

function makeItem(
  type: FurnitureType,
  w: number,
  d: number,
  x: number,
  z: number,
  rot: number,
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

export interface GenerateOptions {
  /** True if another level in the same house already has a washer. */
  hasOtherLevelWasher?: boolean;
}

export function generate(
  src: LevelPlan,
  goal: string,
  seed: number,
  density: Density = 'vua',
  opts: GenerateOptions = {},
): { items: FurnitureItem[]; miss: string[] } {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  rnd();
  rnd();

  const walls = cut(src.walls, src.openings);
  const columns = src.columns || [];
  const voids: Rect[] = src.voids || [];
  const extras = (src.extras || []).map((ex) => {
    const sw = ((ex.rot % 180) + 180) % 180 !== 0;
    const w = sw ? ex.d : ex.w;
    const d = sw ? ex.w : ex.d;
    return { x0: ex.x - w / 2, x1: ex.x + w / 2, z0: ex.z - d / 2, z1: ex.z + d / 2 };
  });

  // Never allow furniture inside voids, stair footprints, columns, or exterior props (car, drying rack)
  const hardObstacles: Rect[] = [...walls, ...columns, ...voids, ...extras];

  const doors: Rect[] = [];
  for (const o of src.openings) {
    if (o.type === 'window' || o.type === 'rail') continue;
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const k = o.kind === 'rolling' ? 0.25 : o.type === 'fold' ? 0.35 : 0.62;
    doors.push(grow(o, hor ? 0 : k, hor ? k : 0));
  }
  const windows = src.openings.filter((o) => o.type === 'window').map((o) => grow(o, 0.26));
  const rooms = src.rooms.map((r) => ({ ...r, use: useOf(r) }));

  // Build mutable working list per room so we can roll back any room that loses a main item
  const items: FurnitureItem[] = [];
  const miss: string[] = [];
  const used: Rect[] = [...columns, ...extras];

  // Track washer count across whole house
  let washerCount = opts.hasOtherLevelWasher ? 1 : 0;

  // Classify locked rooms (autoFurnish: false, voids, stairwells, empty rooms)
  const lockedRooms = rooms.filter((r) => isVoidOrEmptyRoom(r, voids));
  const furnishableRooms = rooms.filter((r) => !isVoidOrEmptyRoom(r, voids));

  const keptSet = new Set<FurnitureItem>();
  const kept: FurnitureItem[] = [];

  for (const it of src.items) {
    const inLocked = lockedRooms.some((r) => roomContainsItem(r, it));
    const isFixed = it.type === 'stair' || it.fixed === true || FIXED.has(it.type);
    const inAnyRoom = rooms.some((r) => roomContainsItem(r, it));
    // Preserve stairs, fixed items, built-ins, items in locked/void/non-autoFurnish rooms, and orphan items
    if (isFixed || inLocked || !inAnyRoom) {
      kept.push({ ...it });
      keptSet.add(it);
      if (it.type === 'washer') washerCount++;
    }
  }

  // Reserve footprints for every kept item
  for (const it of kept) {
    items.push(it);
    if (SOLID.has(it.type) || it.type === 'stair') {
      used.push(grow(foot(it), it.type === 'stair' ? 0.25 : 0.02));
    }
  }

  const inRooms = (rs: Rect[], f: Rect, p = 0.08) =>
    rs.some((r) => f.x0 >= r.x0 - p && f.x1 <= r.x1 + p && f.z0 >= r.z0 - p && f.z1 <= r.z1 + p);

  const fits = (f: Rect, rs: Rect[], tall: boolean, gap = 0.02, activeUsed: Rect[] = used) =>
    inRooms(rs, f) &&
    !hardObstacles.some((w) => hit(f, w)) &&
    !doors.some((d) => hit(f, d)) &&
    !(tall && windows.some((w) => hit(f, w))) &&
    !activeUsed.some((u) => hit(grow(f, gap), u));

  const solidAt = (x: number, z: number) =>
    walls.some((w) => x >= w.x0 - 0.01 && x <= w.x1 + 0.01 && z >= w.z0 - 0.01 && z <= w.z1 + 0.01);

  const inAnyVoid = (f: Rect) => voids.some((v) => hit(f, v));

  function againstWalls(
    type: FurnitureType,
    w: number,
    d: number,
    rs: Rect[],
    tall: boolean,
    activeUsed: Rect[],
  ) {
    const out: FurnitureItem[] = [];
    for (const wl of walls) {
      for (const rot of [0, 90, 180, 270]) {
        const along = rot % 180 === 0;
        const a0 = along ? wl.x0 : wl.z0;
        const a1 = along ? wl.x1 : wl.z1;
        const face = rot === 0 ? wl.z1 : rot === 180 ? wl.z0 : rot === 90 ? wl.x1 : wl.x0;
        const sign = rot === 0 || rot === 90 ? 1 : -1;
        for (let c = a0 - w / 2; c <= a1 + w / 2; c += 0.1) {
          const off = face + sign * (d / 2 + 0.015);
          const it = makeItem(type, w, d, along ? c : off, along ? off : c, rot);
          const f = foot(it);
          if (inAnyVoid(f)) continue;
          const backed = [-0.46, -0.22, 0, 0.22, 0.46].every((k) =>
            solidAt(along ? c + k * w : face - sign * 0.04, along ? face - sign * 0.04 : c + k * w),
          );
          const [hx, hz] = shift(it, d / 2 + 0.3);
          const chairRoom =
            type !== 'desk' ||
            fits({ x0: hx - 0.22, x1: hx + 0.22, z0: hz - 0.22, z1: hz + 0.22 }, rs, false, 0, activeUsed);
          if (backed && chairRoom && fits(f, rs, tall, 0.02, activeUsed)) out.push(it);
        }
      }
    }
    return out;
  }

  function choose<T>(list: T[], score: (c: T) => number): T | null {
    let best: T | null = null;
    let bv = -1e9;
    for (const c of list) {
      const v = score(c) + rnd() * 1.6;
      if (v > bv) {
        bv = v;
        best = c;
      }
    }
    return best;
  }

  // Transaction helper so a room can be cleanly rolled back to its original items
  const runRoomTransaction = (
    room: Room & { use: ReturnType<typeof useOf> },
    label: string,
    fn: (put: (it: FurnitureItem, pad?: number) => FurnitureItem, localUsed: Rect[], localItems: FurnitureItem[]) => void,
  ) => {
    const origRoomItems = src.items.filter((it) => !keptSet.has(it) && roomContainsItem(room, it));
    const origMainCounts = new Map<FurnitureType, number>();
    for (const it of origRoomItems) {
      if (MAIN_TYPES.has(it.type)) {
        origMainCounts.set(it.type, (origMainCounts.get(it.type) || 0) + 1);
      }
    }

    const localItems: FurnitureItem[] = [];
    const localUsed: Rect[] = [...used];
    const put = (it: FurnitureItem, pad = 0.02) => {
      localItems.push(it);
      if (it.type === 'desk') {
        const [x, z] = shift(it, it.d / 2 + 0.3);
        localUsed.push({ x0: x - 0.24, x1: x + 0.24, z0: z - 0.24, z1: z + 0.24 });
      }
      if (SOLID.has(it.type) || it.type === 'stair') {
        localUsed.push(grow(foot(it), pad));
      }
      return it;
    };

    fn(put, localUsed, localItems);

    // Ensure zero main furniture types were lost relative to original room
    const newMainCounts = new Map<FurnitureType, number>();
    for (const it of localItems) {
      if (MAIN_TYPES.has(it.type)) {
        newMainCounts.set(it.type, (newMainCounts.get(it.type) || 0) + 1);
      }
    }
    const lostTypes: string[] = [];
    for (const [t, cnt] of origMainCounts) {
      // Allow 'dining' to count as 'dining' or 'bar' only if impossible; prefer strict check!
      const got = newMainCounts.get(t) || 0;
      if (got < cnt) {
        lostTypes.push(FNAMES[t]?.[0] || t);
      }
    }

    if (lostTypes.length > 0 && origRoomItems.length > 0) {
      // Roll back to original items untouched and report clear reason
      for (const orig of origRoomItems) {
        items.push({ ...orig });
        if (SOLID.has(orig.type) || orig.type === 'stair') {
          used.push(grow(foot(orig), 0.02));
        }
        if (orig.type === 'washer') washerCount++;
      }
      miss.push(`Giữ nguyên ${label} (không xếp được phương án mới đủ: ${lostTypes.join(', ')})`);
      return;
    }

    for (const it of localItems) {
      items.push(it);
      if (SOLID.has(it.type) || it.type === 'stair') {
        used.push(grow(foot(it), 0.02));
      }
    }
  };

  const centred = (it: FurnitureItem) => {
    const along = it.rot % 180 === 0;
    const wl = walls.find((w) => {
      const f = foot(it);
      return (
        hit(grow(f, 0.05), w) &&
        (along ? w.x1 - w.x0 > w.z1 - w.z0 : w.z1 - w.z0 > w.x1 - w.x0)
      );
    });
    return wl
      ? -Math.abs(along ? it.x - (wl.x0 + wl.x1) / 2 : it.z - (wl.z0 + wl.z1) / 2) * 0.5
      : 0;
  };

  const hasKept = (r: Rect, t: FurnitureType) => kept.some((i) => i.type === t && roomContainsItem(r, i));

  // Decorative curtains on windows only inside furnishable living/bed/work rooms
  for (const o of src.openings.filter((op) => op.type === 'window')) {
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const cx = (o.x0 + o.x1) / 2;
    const cz = (o.z0 + o.z1) / 2;
    for (const r of furnishableRooms) {
      if (!['bed', 'living', 'work'].includes(r.use)) continue;
      if (hor && cx > r.x0 && cx < r.x1) {
        const top = Math.abs(o.z1 - r.z0) < 0.3;
        const bot = Math.abs(o.z0 - r.z1) < 0.3;
        if (top || bot) {
          const cur = makeItem('curtain', o.x1 - o.x0 + 0.1, 0.12, cx, top ? o.z1 + 0.07 : o.z0 - 0.07, top ? 0 : 180);
          if (!inAnyVoid(foot(cur))) items.push(cur);
        }
      }
      if (!hor && cz > r.z0 && cz < r.z1) {
        const left = Math.abs(o.x1 - r.x0) < 0.3;
        const right = Math.abs(o.x0 - r.x1) < 0.3;
        if (left || right) {
          const cur = makeItem('curtain', o.z1 - o.z0 + 0.1, 0.12, left ? o.x1 + 0.07 : o.x0 - 0.07, cz, left ? 90 : 270);
          if (!inAnyVoid(foot(cur))) items.push(cur);
        }
      }
    }
  }

  for (const r of furnishableRooms) {
    const origInRoom = src.items.filter((it) => !keptSet.has(it) && roomContainsItem(r, it));
    // Skip laundry rooms if original items already exist — only place max 1 washer across whole house
    if (isLaundryRoom(r)) {
      if (origInRoom.length > 0) {
        for (const orig of origInRoom) {
          items.push({ ...orig });
          if (SOLID.has(orig.type)) used.push(grow(foot(orig), 0.02));
          if (orig.type === 'washer') washerCount++;
        }
      } else if (washerCount < 1) {
        const c = choose(againstWalls('washer', 0.6, 0.6, [r], false, used), () => 0);
        if (c) {
          items.push(c);
          used.push(grow(foot(c), 0.02));
          washerCount++;
        }
      }
      continue;
    }

    if (r.use === 'entry') {
      runRoomTransaction(r, r.name || 'Sảnh vào', (put, localUsed) => {
        const c = choose(
          againstWalls(
            'shoecab',
            goal === 'open' || density === 'it' ? 1.2 : 1.6,
            0.4,
            [r],
            true,
            localUsed,
          ),
          centred,
        ) || choose(againstWalls('shoecab', 0.8, 0.35, [r], true, localUsed), centred);
        if (c) put(c, 0.04);
      });
      continue;
    }

    if (r.use === 'bed') {
      const hadDesk = origInRoom.some((i) => i.type === 'desk');
      const hadTv = origInRoom.some((i) => i.type === 'tvunit');
      const hadShelf = origInRoom.some((i) => i.type === 'shelf');

      runRoomTransaction(r, r.name || 'Phòng ngủ', (put, localUsed) => {
        const bw: [number, number][] =
          goal === 'open' || goal === 'wfh'
            ? [
                [1.4, 2.0],
                [1.2, 2.0],
              ]
            : [
                [1.6, 2.0],
                [1.4, 2.0],
                [1.2, 1.95],
              ];
        const ward: [number, number][] =
          goal === 'storage' || density === 'nhieu'
            ? [
                [1.8, 0.55],
                [1.4, 0.55],
                [1.0, 0.55],
              ]
            : [
                [1.6, 0.55],
                [1.2, 0.55],
                [0.9, 0.55],
              ];
        let bed: FurnitureItem | null = null;
        for (const [w, d] of bw) {
          bed = choose(againstWalls('bed', w, d, [r], false, localUsed), centred);
          if (bed) {
            put(bed, 0.04);
            break;
          }
        }
        if (bed) {
          for (const k of [-1, 1]) {
            const [x, z] = shift(bed, -bed.d / 2 + 0.18, k * (bed.w / 2 + 0.22));
            const n = makeItem('nightstand', 0.36, 0.36, x, z, bed.rot);
            if (fits(foot(n), [r], false, 0.02, localUsed)) put(n);
          }
          const [x, z] = shift(bed, bed.d / 2 + 0.3);
          localUsed.push({ x0: x - 0.22, x1: x + 0.22, z0: z - 0.22, z1: z + 0.22 });
          const [ax, az] = shift(bed, -bed.d / 2 + 0.02);
          put(makeItem('art', Math.min(1.2, bed.w * 0.6), 0.05, ax, az, bed.rot));
        }

        for (const [w, d] of ward) {
          const wd = choose(againstWalls('wardrobe', w, d, [r], true, localUsed), () => 0);
          if (wd) {
            put(wd, 0.04);
            break;
          }
        }
        if (hadDesk || goal === 'wfh') {
          for (const [w, d] of [[1.0, 0.5], [0.85, 0.48]] as [number, number][]) {
            const dk = choose(againstWalls('desk', w, d, [r], false, localUsed), () => 0);
            if (dk) {
              put(dk, 0.04);
              break;
            }
          }
        }
        if (hadTv) {
          for (const [w, d] of [[1.2, 0.24], [1.0, 0.22]] as [number, number][]) {
            const tv = choose(againstWalls('tvunit', w, d, [r], false, localUsed), () => 0);
            if (tv) {
              put(tv, 0.03);
              break;
            }
          }
        }
        if (hadShelf || goal === 'storage' || density === 'nhieu') {
          for (const [w, d] of [[1.0, 0.32], [0.7, 0.3]] as [number, number][]) {
            const sh = choose(againstWalls('shelf', w, d, [r], true, localUsed), () => 0);
            if (sh) {
              put(sh, 0.03);
              break;
            }
          }
        }
      });
      continue;
    }

    if (r.use === 'work') {
      runRoomTransaction(r, r.name || 'Phòng làm việc', (put, localUsed) => {
        for (const [w, d] of [[1.4, 0.6], [1.1, 0.55]] as [number, number][]) {
          const dk = choose(againstWalls('desk', w, d, [r], false, localUsed), centred);
          if (dk) {
            put(dk, 0.04);
            break;
          }
        }
        for (const [w, d] of [[1.2, 0.35], [0.8, 0.3]] as [number, number][]) {
          const sh = choose(againstWalls('shelf', w, d, [r], true, localUsed), () => 0);
          if (sh) {
            put(sh, 0.03);
            break;
          }
        }
      });
      continue;
    }

    if (r.use === 'living') {
      runRoomTransaction(r, r.name || 'Phòng khách', (put, localUsed) => {
        const sizes: [number, number][] =
          goal === 'guest'
            ? [[2.4, 0.9], [2.1, 0.88], [1.8, 0.85]]
            : goal === 'open' || density === 'it'
              ? [[1.7, 0.82], [1.5, 0.8]]
              : [[2.1, 0.88], [1.8, 0.85], [1.5, 0.8]];

        let sofa: FurnitureItem | null = null;
        for (const [w, d] of sizes) {
          const sofas = againstWalls('sofa', w, d, [r], false, localUsed);
          const tvs = againstWalls('tvunit', Math.min(1.5, w * 0.75), 0.34, [r], false, localUsed);
          const pairs: { a: FurnitureItem; b: FurnitureItem; dist: number; lat: number }[] = [];
          for (const a of sofas) {
            const [fx, fz] = front(a);
            for (const b of tvs) {
              if (b.rot !== (a.rot + 180) % 360) continue;
              const dist = (b.x - a.x) * fx + (b.z - a.z) * fz;
              const lat = Math.abs((b.x - a.x) * fz - (b.z - a.z) * fx);
              if (dist < 1.5 || dist > 4.2 || lat > 0.35) continue;
              pairs.push({ a, b, dist, lat });
            }
          }
          const pair = choose(pairs, (p) => -Math.abs(p.dist - 2.4) - p.lat * 4);
          if (pair) {
            sofa = put(pair.a, 0.05);
            put(pair.b, 0.05);
            break;
          }
        }
        if (!sofa) {
          for (const [w, d] of sizes) {
            sofa = choose(againstWalls('sofa', w, d, [r], false, localUsed), centred);
            if (sofa) {
              put(sofa, 0.05);
              break;
            }
          }
          for (const [w, d] of [[1.2, 0.34], [0.9, 0.3]] as [number, number][]) {
            const tv = choose(againstWalls('tvunit', w, d, [r], false, localUsed), centred);
            if (tv) {
              put(tv, 0.04);
              break;
            }
          }
        }
        if (sofa) {
          const [ax, az] = shift(sofa, -sofa.d / 2 + 0.02);
          put(makeItem('art', Math.min(1.2, sofa.w * 0.6), 0.05, ax, az, sofa.rot));
          const cs = goal === 'open' || density === 'it' ? 0.55 : 0.72;
          const [x, z] = shift(sofa, sofa.d / 2 + 0.3 + cs / 2);
          const c = makeItem('coffee', cs, cs, x, z, sofa.rot);
          const [rx, rz] = shift(sofa, sofa.d / 2 + 0.45);
          const rug = makeItem('rug', Math.min(2.2, sofa.w + 0.2), 1.45, rx, rz, sofa.rot);
          if (!inAnyVoid(foot(rug))) put(rug);
          if (fits(foot(c), [r], false, 0.02, localUsed)) put(c);
        }
        const hadDining = origInRoom.some((i) => i.type === 'dining');
        if (hadDining || goal !== 'open') {
          let placed = false;
          for (const [w, d] of [[1.3, 1.4], [1.2, 1.35], [1.1, 1.3]] as [number, number][]) {
            const cands: FurnitureItem[] = [];
            for (let x = r.x0 + 0.6; x < r.x1 - 0.6; x += 0.2) {
              for (let z = r.z0 + 0.6; z < r.z1 - 0.6; z += 0.2) {
                for (const rot of [0, 90]) {
                  const it = makeItem('dining', w, d, x, z, rot);
                  if (fits(foot(it), [r], false, 0.14, localUsed)) cands.push(it);
                }
              }
            }
            const t = choose(cands, (it) => (sofa ? -Math.abs(Math.hypot(it.x - sofa.x, it.z - sofa.z) - 2.3) : 0));
            if (t) {
              put(t, 0.06);
              placed = true;
              break;
            }
          }
          if (!placed && !hadDining) {
            const bar = choose(againstWalls('bar', 1.1, 0.95, [r], false, localUsed), () => 0);
            if (bar) put(bar, 0.04);
          }
        }
      });
      continue;
    }

    if (r.use === 'kitchen') {
      const hadDining = origInRoom.some((i) => i.type === 'dining');
      runRoomTransaction(r, r.name || 'Bếp + ăn', (put, localUsed) => {
        if (!hasKept(r, 'counter')) {
          for (const [w, d] of [[2.4, 0.6], [2.0, 0.6], [1.6, 0.6]] as [number, number][]) {
            const c = choose(againstWalls('counter', w, d, [r], true, localUsed), () => 0);
            if (c) {
              put(c, 0.02);
              for (const [t, k] of [['sink', -0.23], ['stove', 0.25]] as const) {
                const [x, z] = shift(c, 0.03, k * c.w);
                put(makeItem(t, Math.min(t === 'sink' ? 0.8 : 0.6, c.w * 0.4), 0.46, x, z, c.rot));
              }
              break;
            }
          }
        }
        if (!hasKept(r, 'fridge')) {
          for (const [w, d] of [[0.7, 0.62], [0.6, 0.58]] as [number, number][]) {
            const fr = choose(againstWalls('fridge', w, d, [r], true, localUsed), () => 0);
            if (fr) {
              put(fr, 0.02);
              break;
            }
          }
        }
        if (hadDining) {
          for (const [w, d] of [[1.3, 1.4], [1.2, 1.3], [1.1, 1.25]] as [number, number][]) {
            const cands: FurnitureItem[] = [];
            for (let x = r.x0 + 0.5; x < r.x1 - 0.5; x += 0.2) {
              for (let z = r.z0 + 0.5; z < r.z1 - 0.5; z += 0.2) {
                for (const rot of [0, 90]) {
                  const it = makeItem('dining', w, d, x, z, rot);
                  if (fits(foot(it), [r], false, 0.06, localUsed)) cands.push(it);
                }
              }
            }
            const t = choose(cands, () => 0);
            if (t) {
              put(t, 0.04);
              break;
            }
          }
        }
      });
      continue;
    }

    if (r.use === 'wc') {
      runRoomTransaction(r, r.name || 'WC', (put, localUsed) => {
        const corner = (q: FurnitureItem) =>
          -Math.min(
            ...[
              [r.x0, r.z0],
              [r.x1, r.z0],
              [r.x0, r.z1],
              [r.x1, r.z1],
            ].map((p) => Math.hypot(q.x - p[0], q.z - p[1])),
          ) * 2;
        if (!hasKept(r, 'shower')) {
          for (const [w, d] of [[0.85, 0.95], [0.75, 0.8]] as [number, number][]) {
            const sh = choose(againstWalls('shower', w, d, [r], true, localUsed), corner);
            if (sh) {
              put(sh, 0.02);
              break;
            }
          }
        }
        if (!hasKept(r, 'toilet')) {
          const tl = choose(againstWalls('toilet', 0.45, 0.7, [r], false, localUsed), () => 0);
          if (tl) put(tl, 0.02);
        }
        if (!hasKept(r, 'basin')) {
          for (const [w, d] of [[0.6, 0.45], [0.5, 0.4]] as [number, number][]) {
            const bs = choose(againstWalls('basin', w, d, [r], false, localUsed), () => 0);
            if (bs) {
              put(bs, 0.02);
              break;
            }
          }
        }
      });
      continue;
    }

    // Balcony, terrace, and any other hall/utility room: NEVER place washers outside laundry rooms!
    // Keep their original items safely untouched.
    for (const orig of origInRoom) {
      items.push({ ...orig });
      if (SOLID.has(orig.type)) used.push(grow(foot(orig), 0.02));
      if (orig.type === 'washer') washerCount++;
    }
  }

  return { items, miss };
}

export function reachable(src: LevelPlan, items: FurnitureItem[]): string[] {
  const R = 0.2;
  const b = [
    ...cut(src.walls, src.openings),
    ...src.openings.filter((o) => o.type === 'window' || o.type === 'rail'),
    ...items
      .filter((i) => SOLID.has(i.type))
      .map((i) => foot(i.type === 'dining' ? { ...i, d: Math.max(0.6, i.d - 0.62) } : i)),
  ].map((r) => grow(r, R));

  const bb = bounds({ ...src });
  const st = 0.08;
  const nx = Math.ceil((bb.x1 - bb.x0) / st) + 1;
  const nz = Math.ceil((bb.z1 - bb.z0) / st) + 1;
  const open = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const x = bb.x0 + i * st;
      const z = bb.z0 + j * st;
      open[i + j * nx] = b.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ? 0 : 1;
    }
  }
  const seen = new Int32Array(nx * nz);
  const comps: number[][] = [];
  let n = 0;
  for (let k = 0; k < open.length; k++) {
    if (!open[k] || seen[k]) continue;
    n++;
    const q = [k];
    const c: number[] = [];
    seen[k] = n;
    while (q.length) {
      const v = q.pop()!;
      const i = v % nx;
      const j = (v / nx) | 0;
      c.push(v);
      const nb = [i > 0 ? v - 1 : -1, i < nx - 1 ? v + 1 : -1, j > 0 ? v - nx : -1, j < nz - 1 ? v + nx : -1];
      for (const u of nb) {
        if (u >= 0 && open[u] && !seen[u]) {
          seen[u] = n;
          q.push(u);
        }
      }
    }
    comps.push(c);
  }
  const main = comps.sort((a, b2) => b2.length - a.length)[0] || [];
  return src.rooms
    .filter(
      (r) =>
        !main.some((v) => {
          const x = bb.x0 + (v % nx) * st;
          const z = bb.z0 + ((v / nx) | 0) * st;
          return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
        }),
    )
    .map((r) => r.name);
}

export function makeOptions(
  src: LevelPlan,
  goal: string,
  start: number,
  density: Density = 'vua',
  opts: GenerateOptions = {},
): LayoutOption[] {
  const out: LayoutOption[] = [];
  const sigs = new Set<string>();
  for (let seed = start; seed < start + 60 && out.length < 12; seed++) {
    const g = generate(src, goal, seed, density, opts);
    const sig = g.items
      .filter((i) =>
        ['sofa', 'bed', 'dining', 'bar', 'wardrobe', 'shoecab', 'desk', 'shelf'].includes(i.type),
      )
      .map((i) => `${i.type}${Math.round(i.x * 2)},${Math.round(i.z * 2)}${i.rot}`)
      .sort()
      .join();
    if (sigs.has(sig)) continue;
    sigs.add(sig);
    const blocked = reachable(src, g.items);
    out.push({ ...g, blocked, seed });
  }
  return out.sort((a, b) => a.blocked.length - b.blocked.length || a.miss.length - b.miss.length).slice(0, 4);
}
