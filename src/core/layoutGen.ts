import type { Density, FurnitureItem, FurnitureType, LayoutOption, LevelPlan, Rect } from '../types/app';
import { bounds, cut, FIXED, FNAMES, foot, front, grow, hit, shift, SOLID, useOf } from './plan';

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

export function generate(
  src: LevelPlan,
  goal: string,
  seed: number,
  density: Density = 'vua',
): { items: FurnitureItem[]; miss: string[] } {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  rnd();
  rnd();

  const walls = cut(src.walls, src.openings);
  const items: FurnitureItem[] = [];
  const miss: string[] = [];
  const used: Rect[] = [];

  const doors: Rect[] = [];
  for (const o of src.openings) {
    if (o.type === 'window' || o.type === 'rail') continue;
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const k = o.type === 'fold' ? 0.35 : 0.65;
    doors.push(grow(o, hor ? 0 : k, hor ? k : 0));
  }
  const windows = src.openings.filter((o) => o.type === 'window').map((o) => grow(o, 0.3));
  const rooms = src.rooms.map((r) => ({ ...r, use: useOf(r) }));

  const inRooms = (rs: Rect[], f: Rect, p = 0.16) =>
    rs.some((r) => f.x0 >= r.x0 - p && f.x1 <= r.x1 + p && f.z0 >= r.z0 - p && f.z1 <= r.z1 + p);
  const fits = (f: Rect, rs: Rect[], tall: boolean, gap = 0) =>
    inRooms(rs, f) &&
    !walls.some((w) => hit(f, w)) &&
    !doors.some((d) => hit(f, d)) &&
    !(tall && windows.some((w) => hit(f, w))) &&
    !used.some((u) => hit(grow(f, gap), u));
  const solidAt = (x: number, z: number) =>
    walls.some((w) => x >= w.x0 - 0.01 && x <= w.x1 + 0.01 && z >= w.z0 - 0.01 && z <= w.z1 + 0.01);

  function againstWalls(type: FurnitureType, w: number, d: number, rs: Rect[], tall: boolean) {
    const out: FurnitureItem[] = [];
    for (const wl of walls) {
      for (const rot of [0, 90, 180, 270]) {
        const along = rot % 180 === 0;
        const a0 = along ? wl.x0 : wl.z0;
        const a1 = along ? wl.x1 : wl.z1;
        const face = rot === 0 ? wl.z1 : rot === 180 ? wl.z0 : rot === 90 ? wl.x1 : wl.x0;
        const sign = rot === 0 || rot === 90 ? 1 : -1;
        for (let c = a0 - w / 2; c <= a1 + w / 2; c += 0.1) {
          const off = face + sign * (d / 2 + 0.012);
          const it = makeItem(type, w, d, along ? c : off, along ? off : c, rot);
          const backed = [-0.47, -0.25, 0, 0.25, 0.47].every((k) =>
            solidAt(along ? c + k * w : face - sign * 0.04, along ? face - sign * 0.04 : c + k * w),
          );
          const [hx, hz] = shift(it, d / 2 + 0.3);
          const chairRoom =
            type !== 'desk' || fits({ x0: hx - 0.25, x1: hx + 0.25, z0: hz - 0.25, z1: hz + 0.25 }, rs, false);
          if (backed && chairRoom && fits(foot(it), rs, tall)) out.push(it);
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

  const put = (it: FurnitureItem, pad = 0) => {
    items.push(it);
    if (it.type === 'desk') {
      const [x, z] = shift(it, it.d / 2 + 0.3);
      used.push({ x0: x - 0.28, x1: x + 0.28, z0: z - 0.28, z1: z + 0.28 });
    }
    if (SOLID.has(it.type) || it.type === 'stair') used.push(grow(foot(it), pad));
    return it;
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

  const wallItem = (
    type: FurnitureType,
    sizes: [number, number][],
    rs: Rect[],
    tall: boolean,
    score: (it: FurnitureItem) => number = centred,
    label?: string,
  ) => {
    for (const [w, d] of sizes) {
      const c = choose(againstWalls(type, w, d, rs, tall), score);
      if (c) return put(c, 0.04);
    }
    miss.push(label || FNAMES[type][0]);
    return null;
  };

  const art = (host: FurnitureItem) => {
    const [x, z] = shift(host, -host.d / 2 + 0.02);
    put(makeItem('art', Math.min(1.2, host.w * 0.6), 0.05, x, z, host.rot));
  };

  const kept = src.items.filter(
    (i) =>
      i.type === 'stair' ||
      (FIXED.has(i.type) && rooms.some((r) => i.x > r.x0 && i.x < r.x1 && i.z > r.z0 && i.z < r.z1)),
  );
  kept.forEach((i) => put({ ...i }, i.type === 'stair' ? 0.4 : 0));
  const has = (r: Rect, t: FurnitureType) =>
    kept.some((i) => i.type === t && i.x > r.x0 && i.x < r.x1 && i.z > r.z0 && i.z < r.z1);

  for (const o of src.openings.filter((op) => op.type === 'window')) {
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const cx = (o.x0 + o.x1) / 2;
    const cz = (o.z0 + o.z1) / 2;
    for (const r of rooms) {
      if (!['bed', 'living', 'work'].includes(r.use)) continue;
      if (hor && cx > r.x0 && cx < r.x1) {
        const top = Math.abs(o.z1 - r.z0) < 0.3;
        const bot = Math.abs(o.z0 - r.z1) < 0.3;
        if (top || bot) {
          put(makeItem('curtain', o.x1 - o.x0 + 0.1, 0.12, cx, top ? o.z1 + 0.07 : o.z0 - 0.07, top ? 0 : 180));
        }
      }
      if (!hor && cz > r.z0 && cz < r.z1) {
        const left = Math.abs(o.x1 - r.x0) < 0.3;
        const right = Math.abs(o.x0 - r.x1) < 0.3;
        if (left || right) {
          put(makeItem('curtain', o.z1 - o.z0 + 0.1, 0.12, left ? o.x1 + 0.07 : o.x0 - 0.07, cz, left ? 90 : 270));
        }
      }
    }
  }

  for (const r of rooms.filter((rm) => rm.use === 'entry')) {
    wallItem(
      'shoecab',
      goal === 'open' || density === 'it'
        ? [
            [1.2, 0.4],
            [0.8, 0.35],
          ]
        : [
            [1.9, 0.48],
            [1.5, 0.45],
            [1.2, 0.45],
            [0.8, 0.35],
          ],
      [r],
      true,
    );
  }

  for (const r of rooms.filter((rm) => rm.use === 'bed')) {
    const bw: [number, number][] =
      goal === 'open' || goal === 'wfh'
        ? [
            [1.4, 2.05],
            [1.2, 2.05],
          ]
        : [
            [1.7, 2.07],
            [1.6, 2.05],
            [1.4, 2.05],
            [1.2, 2.0],
          ];
    const ward: [number, number][] =
      goal === 'storage' || density === 'nhieu'
        ? [
            [2.2, 0.55],
            [1.8, 0.55],
            [1.4, 0.55],
            [1, 0.55],
          ]
        : goal === 'open' || density === 'it'
          ? [
              [1.2, 0.55],
              [1, 0.55],
              [0.8, 0.55],
            ]
          : [
              [1.6, 0.55],
              [1.2, 0.55],
              [0.9, 0.55],
            ];
    const bed = wallItem('bed', bw, [r], false);
    if (bed) {
      for (const k of [-1, 1]) {
        const [x, z] = shift(bed, -bed.d / 2 + 0.18, k * (bed.w / 2 + 0.19));
        const n = makeItem('nightstand', 0.33, 0.33, x, z, bed.rot);
        if (fits(foot(n), [r], false)) put(n);
      }
      const [x, z] = shift(bed, bed.d / 2 + 0.3);
      used.push({ x0: x - 0.25, x1: x + 0.25, z0: z - 0.25, z1: z + 0.25 });
      art(bed);
    }
    wallItem('wardrobe', ward, [r], true, () => 0);
    if (goal === 'wfh') {
      wallItem(
        'desk',
        [
          [1.2, 0.6],
          [1, 0.55],
        ],
        [r],
        false,
        () => 0,
      );
    } else if (goal !== 'open' && density !== 'it') {
      wallItem(
        'console',
        [
          [1.4, 0.45],
          [1, 0.4],
        ],
        [r],
        false,
        () => 0,
      );
    }
    if (goal === 'storage' || density === 'nhieu') {
      wallItem(
        'shelf',
        [
          [1, 0.32],
          [0.7, 0.3],
        ],
        [r],
        true,
        () => 0,
      );
    }
  }

  for (const r of rooms.filter((rm) => rm.use === 'work')) {
    wallItem(
      'desk',
      [
        [1.4, 0.6],
        [1.1, 0.55],
      ],
      [r],
      false,
    );
    wallItem(
      'shelf',
      [
        [1.2, 0.35],
        [0.8, 0.3],
      ],
      [r],
      true,
      () => 0,
    );
  }

  const entries = rooms.filter((rm) => rm.use === 'entry');
  for (const r of rooms.filter((rm) => rm.use === 'living')) {
    const sizes: [number, number][] =
      goal === 'guest'
        ? [
            [2.5, 0.92],
            [2.2, 0.9],
            [1.8, 0.85],
          ]
        : goal === 'open' || density === 'it'
          ? [
              [1.7, 0.82],
              [1.5, 0.8],
            ]
          : [
              [2.1, 0.9],
              [1.8, 0.85],
              [1.5, 0.8],
            ];
    let pair: { a: FurnitureItem; b: FurnitureItem; dist: number; lat: number } | null = null;
    for (const [w, d] of sizes) {
      const sofas = againstWalls('sofa', w, d, [r], false);
      const tvs = againstWalls('tvunit', Math.min(1.5, w * 0.75), 0.34, [r], false);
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
      pair = choose(pairs, (p) => -Math.abs(p.dist - 2.4) - p.lat * 4);
      if (pair) break;
    }
    let sofa: FurnitureItem | null;
    if (pair) {
      sofa = put(pair.a, 0.05);
      put(pair.b, 0.05);
    } else {
      sofa = wallItem('sofa', sizes, [r], false);
      wallItem(
        'tvunit',
        [
          [1.2, 0.34],
          [0.9, 0.3],
        ],
        [r],
        false,
      );
    }
    if (sofa) {
      art(sofa);
      const cs = goal === 'open' || density === 'it' ? 0.55 : 0.75;
      const [x, z] = shift(sofa, sofa.d / 2 + 0.3 + cs / 2);
      const c = makeItem('coffee', cs, cs, x, z, sofa.rot);
      const [rx, rz] = shift(sofa, sofa.d / 2 + 0.45);
      put(makeItem('rug', Math.min(2.3, sofa.w + 0.2), 1.5, rx, rz, sofa.rot));
      if (fits(foot(c), [r], false, 0.02) && (!pair || pair.dist > sofa.d / 2 + cs + 0.95)) {
        put(c);
      }
      const [ux, uz] = shift(sofa, sofa.d / 2 + 0.35);
      used.push({ x0: ux - 0.35, x1: ux + 0.35, z0: uz - 0.35, z1: uz + 0.35 });
    }

    const zone: Rect[] = [r, ...entries];
    if (entries.length) {
      const a = zone;
      zone.push({
        x0: Math.min(...a.map((q) => q.x0)),
        x1: Math.max(...a.map((q) => q.x1)),
        z0: Math.min(...a.map((q) => q.z0)),
        z1: Math.max(...a.map((q) => q.z1)),
      });
    }

    let table: FurnitureItem | null = null;
    const four: [number, number][] =
      goal === 'guest'
        ? [
            [1.4, 1.5],
            [1.3, 1.4],
          ]
        : [
            [1.2, 1.35],
            [1.1, 1.3],
          ];
    if (goal !== 'open' && !(goal === 'wfh' && rnd() < 0.5) && (goal === 'guest' || rnd() < 0.65)) {
      for (const [w, d] of four) {
        const list: FurnitureItem[] = [];
        const startZ = zone[zone.length - 1].z0;
        for (let x = r.x0; x < r.x1; x += 0.15) {
          for (let z = startZ; z < r.z1; z += 0.15) {
            for (const rot of [0, 90]) {
              const it = makeItem('dining', w, d, x, z, rot);
              if (fits(foot(it), zone, false, 0.2)) list.push(it);
            }
          }
        }
        table = choose(list, (c) => (sofa ? -Math.abs(Math.hypot(c.x - sofa.x, c.z - sofa.z) - 2.4) : 0));
        if (table) {
          put(table, 0.1);
          break;
        }
      }
    }
    if (!table) {
      table = wallItem(
        'bar',
        goal === 'guest'
          ? [
              [1.4, 1.05],
              [1.2, 1.05],
            ]
          : [
              [1.2, 1.0],
              [1, 0.95],
            ],
        zone,
        false,
        () => 0,
        'Bàn ăn',
      );
    }
    if (table) {
      const [x, z] = table.type === 'bar' ? shift(table, -0.22) : [table.x, table.z];
      put(makeItem('pendant', 0.6, 0.6, x, z, 0));
    }
    if (goal === 'storage' || density === 'nhieu') {
      wallItem(
        'shelf',
        [
          [1.6, 0.35],
          [1.2, 0.35],
          [0.8, 0.3],
        ],
        zone,
        true,
        () => 0,
      );
    }
    if (goal === 'wfh' && !items.some((i) => i.type === 'desk')) {
      wallItem(
        'desk',
        [
          [1.2, 0.6],
          [1, 0.55],
        ],
        zone,
        false,
        () => 0,
      );
    }
    const pl = choose(againstWalls('plant', 0.38, 0.38, [r], false), (c) =>
      windows.length
        ? -Math.min(...windows.map((w) => Math.hypot(c.x - (w.x0 + w.x1) / 2, c.z - (w.z0 + w.z1) / 2)))
        : 0,
    );
    if (pl) put(pl);
  }

  for (const r of rooms) {
    if (r.use === 'kitchen' && !has(r, 'counter')) {
      const c = wallItem(
        'counter',
        [
          [2.7, 0.6],
          [2.4, 0.6],
          [2, 0.6],
          [1.6, 0.6],
          [1.2, 0.55],
        ],
        [r],
        true,
        () => 0,
      );
      if (c) {
        for (const [t, k] of [
          ['sink', -0.23],
          ['stove', 0.25],
        ] as const) {
          const [x, z] = shift(c, 0.03, k * c.w);
          put(makeItem(t, Math.min(t === 'sink' ? 0.85 : 0.6, c.w * 0.4), 0.46, x, z, c.rot));
        }
      }
      wallItem(
        'fridge',
        [
          [0.75, 0.65],
          [0.6, 0.6],
        ],
        [r],
        true,
        (q) => (c ? -Math.hypot(q.x - c.x, q.z - c.z) : 0),
      );
    }
    if (r.use === 'wc') {
      const corner = (q: FurnitureItem) =>
        -Math.min(
          ...[
            [r.x0, r.z0],
            [r.x1, r.z0],
            [r.x0, r.z1],
            [r.x1, r.z1],
          ].map((p) => Math.hypot(q.x - p[0], q.z - p[1])),
        ) * 2;
      if (!has(r, 'shower')) {
        wallItem(
          'shower',
          [
            [0.9, 1.2],
            [0.8, 0.9],
          ],
          [r],
          true,
          corner,
        );
      }
      if (!has(r, 'toilet')) wallItem('toilet', [[0.45, 0.72]], [r], false, () => 0);
      if (!has(r, 'basin')) {
        wallItem(
          'basin',
          [
            [0.7, 0.5],
            [0.5, 0.4],
          ],
          [r],
          false,
          () => 0,
        );
      }
    }
    if (r.use === 'balcony' && !has(r, 'washer')) {
      wallItem('washer', [[0.6, 0.6]], [r], false, () => 0);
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
): LayoutOption[] {
  const out: LayoutOption[] = [];
  const sigs = new Set<string>();
  for (let seed = start; seed < start + 60 && out.length < 12; seed++) {
    const g = generate(src, goal, seed, density);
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
