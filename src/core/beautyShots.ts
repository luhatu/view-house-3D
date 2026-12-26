import type { BeautyShot, FurnitureItem, FurnitureType, LevelPlan, Rect, Room, RoomUse } from '../types/app';
import { cut, SOLID, useOf } from './plan';

const HERO_PRIORITY: Record<RoomUse, FurnitureType[]> = {
  living: ['sofa', 'dining', 'tvunit', 'coffee'],
  bed: ['bed', 'console', 'wardrobe'],
  kitchen: ['counter', 'stove', 'sink', 'fridge', 'bar', 'dining'],
  wc: ['basin', 'shower', 'toilet'],
  entry: ['shoecab', 'sofa', 'dining', 'shelf'],
  work: ['desk', 'shelf'],
  balcony: ['washer', 'plant'],
  hall: ['stair', 'shelf', 'console'],
};

const TALL_BLOCKERS = new Set<FurnitureType>([
  'wardrobe',
  'fridge',
  'shoecab',
  'counter',
  'shelf',
  'acunit',
]);

const SHOT_LABELS: Partial<Record<FurnitureType, string>> = {
  sofa: 'Góc sofa',
  dining: 'Góc bàn ăn',
  tvunit: 'Góc TV',
  coffee: 'Góc tiếp khách',
  bed: 'Góc giường',
  console: 'Góc trang điểm',
  wardrobe: 'Góc tủ áo',
  counter: 'Góc bếp',
  stove: 'Góc nấu',
  sink: 'Góc rửa',
  fridge: 'Góc tủ lạnh',
  bar: 'Góc quầy ăn',
  basin: 'Góc lavabo',
  shower: 'Góc tắm',
  toilet: 'Góc vệ sinh',
  shoecab: 'Góc tủ giày',
  desk: 'Góc làm việc',
  shelf: 'Góc kệ',
  washer: 'Góc giặt',
  plant: 'Góc cây xanh',
  stair: 'Góc cầu thang',
};

function itemRect(it: FurnitureItem): Rect {
  const s = ((it.rot % 180) + 180) % 180 !== 0;
  const ed = it.type === 'dining' ? Math.max(0.6, it.d - 0.62) : it.d;
  const w = s ? ed : it.w;
  const d = s ? it.w : ed;
  return { x0: it.x - w / 2, x1: it.x + w / 2, z0: it.z - d / 2, z1: it.z + d / 2 };
}

function insideRect(r: Rect, x: number, z: number, pad = 0): boolean {
  return x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
}

function distToRect(r: Rect, x: number, z: number): number {
  const dx = x - Math.max(r.x0, Math.min(x, r.x1));
  const dz = z - Math.max(r.z0, Math.min(z, r.z1));
  return Math.hypot(dx, dz);
}

function mergeRects(rects: Rect[]): Rect {
  return {
    x0: Math.min(...rects.map((r) => r.x0)),
    z0: Math.min(...rects.map((r) => r.z0)),
    x1: Math.max(...rects.map((r) => r.x1)),
    z1: Math.max(...rects.map((r) => r.z1)),
  };
}

function segmentHitsRect(x1: number, z1: number, x2: number, z2: number, r: Rect, pad = 0.04): boolean {
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    if (insideRect(r, px, pz, pad)) return true;
  }
  return false;
}

function eyeHeightForUse(use: RoomUse): number {
  if (use === 'bed' || use === 'work' || use === 'balcony') return 1.18;
  if (use === 'kitchen' || use === 'wc') return 1.25;
  return 1.22;
}

function fovForRoom(roomRect: Rect, use: RoomUse): number {
  const minSide = Math.min(roomRect.x1 - roomRect.x0, roomRect.z1 - roomRect.z0);
  if (use === 'wc' || minSide < 2.2) return 58;
  if (minSide < 3.0) return 55;
  return 52;
}

function roomsByName(lv: LevelPlan): { name: string; use: RoomUse; parts: Room[]; bbox: Rect }[] {
  const map = new Map<string, Room[]>();
  for (const r of lv.rooms) {
    const list = map.get(r.name) || [];
    list.push(r);
    map.set(r.name, list);
  }
  return [...map.entries()].map(([name, parts]) => ({
    name,
    use: useOf(parts[0]),
    parts,
    bbox: mergeRects(parts),
  }));
}

interface Candidate {
  x: number;
  z: number;
  isDoor: boolean;
  hideBackWall: boolean;
}

function buildCandidates(
  bbox: Rect,
  parts: Room[],
  lv: LevelPlan,
  isNarrow: boolean,
): Candidate[] {
  const cands: Candidate[] = [];
  const rw = bbox.x1 - bbox.x0;
  const rd = bbox.z1 - bbox.z0;
  const inset = isNarrow ? Math.min(0.2, Math.min(rw, rd) * 0.14) : Math.min(0.38, Math.min(rw, rd) * 0.16);

  // Room corners (great for diagonal architectural framing)
  for (const part of parts) {
    const pw = part.x1 - part.x0;
    const pd = part.z1 - part.z0;
    if (pw < 0.7 || pd < 0.7) continue;
    const pi = Math.min(inset, pw * 0.22, pd * 0.22);
    cands.push(
      { x: part.x0 + pi, z: part.z0 + pi, isDoor: false, hideBackWall: false },
      { x: part.x1 - pi, z: part.z0 + pi, isDoor: false, hideBackWall: false },
      { x: part.x0 + pi, z: part.z1 - pi, isDoor: false, hideBackWall: false },
      { x: part.x1 - pi, z: part.z1 - pi, isDoor: false, hideBackWall: false },
    );
    // Mid-wall edge spots (useful when corners hold wardrobes/showers)
    cands.push(
      { x: (part.x0 + part.x1) / 2, z: part.z0 + pi, isDoor: false, hideBackWall: isNarrow },
      { x: (part.x0 + part.x1) / 2, z: part.z1 - pi, isDoor: false, hideBackWall: isNarrow },
      { x: part.x0 + pi, z: (part.z0 + part.z1) / 2, isDoor: false, hideBackWall: isNarrow },
      { x: part.x1 - pi, z: (part.z0 + part.z1) / 2, isDoor: false, hideBackWall: isNarrow },
    );
  }

  // Doorway / sliding / folding opening viewpoints adjacent to the room
  const cx = (bbox.x0 + bbox.x1) / 2;
  const cz = (bbox.z0 + bbox.z1) / 2;
  for (const o of lv.openings) {
    if (o.type !== 'door' && o.type !== 'slidedoor' && o.type !== 'fold') continue;
    const ox = (o.x0 + o.x1) / 2;
    const oz = (o.z0 + o.z1) / 2;
    if (distToRect(bbox, ox, oz) > 0.35) continue;
    const hor = o.x1 - o.x0 >= o.z1 - o.z0;
    const nx = hor ? 0 : Math.sign(cx - ox) || 1;
    const nz = hor ? Math.sign(cz - oz) || 1 : 0;
    // Slight lateral offset inside wide openings for natural diagonal framing
    const span = hor ? o.x1 - o.x0 : o.z1 - o.z0;
    const offsets = span > 1.2 ? [-span * 0.25, 0, span * 0.25] : [0];
    for (const off of offsets) {
      const bx = hor ? ox + off : ox;
      const bz = hor ? oz : oz + off;
      cands.push({
        x: bx + nx * 0.32,
        z: bz + nz * 0.32,
        isDoor: true,
        hideBackWall: false,
      });
      if (isNarrow) {
        // Allow stepping just outside a narrow room (e.g. WC) and hiding the wall right behind the camera
        cands.push({
          x: bx - nx * 0.42,
          z: bz - nz * 0.42,
          isDoor: true,
          hideBackWall: true,
        });
      }
    }
  }

  // For narrow rooms (WC), also allow stepping slightly behind each perimeter wall
  if (isNarrow) {
    const backStep = 0.32;
    cands.push(
      { x: bbox.x0 + rw * 0.22, z: bbox.z1 + backStep, isDoor: false, hideBackWall: true },
      { x: bbox.x1 - rw * 0.22, z: bbox.z1 + backStep, isDoor: false, hideBackWall: true },
      { x: bbox.x0 + rw * 0.22, z: bbox.z0 - backStep, isDoor: false, hideBackWall: true },
      { x: bbox.x1 - rw * 0.22, z: bbox.z0 - backStep, isDoor: false, hideBackWall: true },
      { x: bbox.x0 - backStep, z: bbox.z0 + rd * 0.25, isDoor: false, hideBackWall: true },
      { x: bbox.x0 - backStep, z: bbox.z1 - rd * 0.25, isDoor: false, hideBackWall: true },
    );
  }

  return cands;
}

/**
 * Computes 1–3 automatic architectural "Góc đẹp" camera viewpoints for every unique room
 * on a level plan. Strictly keeps pitch = 0, eyeY in [1.15, 1.30], FOV in [50, 60], and avoids
 * placing the camera inside walls or solid furniture.
 */
export function computeLevelBeautyShots(lv: LevelPlan, lvIdx: number): Map<string, BeautyShot[]> {
  const result = new Map<string, BeautyShot[]>();
  const wallRects = cut(lv.walls, lv.openings);
  const solidEntries = lv.items
    .filter((it) => SOLID.has(it.type))
    .map((it) => ({ item: it, rect: itemRect(it) }));

  const posFree = (x: number, z: number, padFurn = 0.19, padWall = 0.14): boolean => {
    if (wallRects.some((w) => insideRect(w, x, z, padWall))) return false;
    if (solidEntries.some((s) => insideRect(s.rect, x, z, padFurn))) return false;
    return true;
  };

  for (const roomGroup of roomsByName(lv)) {
    const { name, use, parts, bbox } = roomGroup;
    const rw = bbox.x1 - bbox.x0;
    const rd = bbox.z1 - bbox.z0;
    const isNarrow = use === 'wc' || Math.min(rw, rd) < 2.15;
    const eyeY = eyeHeightForUse(use);
    const fov = fovForRoom(bbox, use);
    const inRoom = (x: number, z: number) => parts.some((p) => insideRect(p, x, z, 0.08));

    // Find hero furniture items belonging to this room
    const roomItems = lv.items.filter((it) => inRoom(it.x, it.z));
    const prio = HERO_PRIORITY[use] || HERO_PRIORITY.living;
    const targets: { x: number; z: number; label: string; type?: FurnitureType; item?: FurnitureItem }[] = [];
    const seenTypes = new Set<FurnitureType>();

    for (const tp of prio) {
      const hit = roomItems.find((it) => it.type === tp && !seenTypes.has(tp));
      if (hit) {
        seenTypes.add(hit.type);
        targets.push({
          x: hit.x,
          z: hit.z,
          label: SHOT_LABELS[hit.type] || 'Góc chính',
          type: hit.type,
          item: hit,
        });
      }
    }

    // Fallback when a room is empty or has non-priority items: target opposite center / first solid item
    if (targets.length === 0) {
      const fallbackItem = roomItems.find((it) => SOLID.has(it.type));
      if (fallbackItem) {
        targets.push({
          x: fallbackItem.x,
          z: fallbackItem.z,
          label: SHOT_LABELS[fallbackItem.type] || 'Góc chính',
          type: fallbackItem.type,
          item: fallbackItem,
        });
      } else {
        targets.push({
          x: (bbox.x0 + bbox.x1) / 2,
          z: (bbox.z0 + bbox.z1) / 2,
          label: 'Góc chính',
        });
      }
    }

    const candidates = buildCandidates(bbox, parts, lv, isNarrow);
    const picked: BeautyShot[] = [];
    const usedLabels = new Set<string>();

    const pickForTarget = (
      tgt: { x: number; z: number; label: string; type?: FurnitureType; item?: FurnitureItem },
      allowFallbackLabel?: string,
    ): BeautyShot | null => {
      let best: { score: number; shot: BeautyShot } | null = null;
      const targetRect = tgt.item ? itemRect(tgt.item) : null;

      for (const c of candidates) {
        // Strict collision guard: never inside wall or solid furniture
        if (!posFree(c.x, c.z, isNarrow ? 0.14 : 0.19, 0.13)) continue;
        // Skip points that are way too close to the target
        const dist = Math.hypot(tgt.x - c.x, tgt.z - c.z);
        const minDist = isNarrow ? 0.85 : 1.25;
        const maxDist = isNarrow ? 3.2 : 5.6;
        if (dist < minDist || dist > maxDist) continue;

        // Avoid near-duplicate camera positions & angles
        const yaw = Math.atan2(c.x - tgt.x, c.z - tgt.z);
        const tooSimilar = picked.some((p) => {
          const pDist = Math.hypot(p.x - c.x, p.z - c.z);
          const pYaw = Math.atan2(p.x - p.tx, p.z - p.tz);
          const dyaw = Math.abs(Math.atan2(Math.sin(yaw - pYaw), Math.cos(yaw - pYaw)));
          return pDist < 0.72 && dyaw < 0.45;
        });
        if (tooSimilar) continue;

        // Check walls & tall blockers along line-of-sight
        let blockedByWall = false;
        let blockedByTall = false;
        for (const w of wallRects) {
          if (segmentHitsRect(c.x, c.z, tgt.x, tgt.z, w, 0.01)) {
            // Allow if camera stepped outside narrow room and the wall is right behind it (<0.75m away)
            const wd = distToRect(w, c.x, c.z);
            if (!(c.hideBackWall && wd < 0.75)) {
              blockedByWall = true;
              break;
            }
          }
        }
        if (blockedByWall) continue;

        for (const s of solidEntries) {
          if (targetRect && s.item === tgt.item) continue;
          if (TALL_BLOCKERS.has(s.item.type) && segmentHitsRect(c.x, c.z, tgt.x, tgt.z, s.rect, 0.02)) {
            blockedByTall = true;
            break;
          }
        }

        // Diagonal framing angle (0 = axis-aligned, 1 = perfect 45° diagonal)
        const angle = Math.abs(Math.atan2(Math.abs(tgt.z - c.z), Math.abs(tgt.x - c.x)));
        const diagScore = 1 - Math.abs(angle - Math.PI / 4) / (Math.PI / 4);

        // Ideal distance score
        const idealDist = isNarrow ? 1.85 : 2.95;
        const distScore = 1 - Math.min(1, Math.abs(dist - idealDist) / (isNarrow ? 1.4 : 2.4));

        // Prefer staying inside the room when possible unless WC is super tight
        const insideScore = inRoom(c.x, c.z) ? 1.15 : c.hideBackWall ? 0.55 : 0;
        const doorBonus = c.isDoor ? 0.45 : 0;
        const tallPenalty = blockedByTall ? -2.2 : 0;
        const hidePenalty = c.hideBackWall && !isNarrow ? -1.5 : 0;
        const diversityBonus = picked.reduce((acc, p) => acc + Math.min(0.45, Math.hypot(p.x - c.x, p.z - c.z) * 0.14), 0);

        // Slightly shift aim toward room center for balanced architectural composition
        const rcx = (bbox.x0 + bbox.x1) / 2;
        const rcz = (bbox.z0 + bbox.z1) / 2;
        const blend = isNarrow ? 0.18 : 0.25;
        const tx = tgt.x * (1 - blend) + rcx * blend;
        const tz = tgt.z * (1 - blend) + rcz * blend;

        const score =
          diagScore * 2.1 +
          distScore * 1.8 +
          insideScore +
          doorBonus +
          diversityBonus +
          tallPenalty +
          hidePenalty;

        if (!best || score > best.score) {
          const baseLabel = allowFallbackLabel || tgt.label;
          let label = baseLabel;
          let suffix = 2;
          while (usedLabels.has(label)) {
            label = `${baseLabel} ${suffix++}`;
          }
          best = {
            score,
            shot: {
              id: `${lvIdx}:${name}:${picked.length}`,
              label,
              roomName: name,
              lvIdx,
              x: +c.x.toFixed(3),
              z: +c.z.toFixed(3),
              tx: +tx.toFixed(3),
              tz: +tz.toFixed(3),
              eyeY,
              fov,
              pitch: 0,
              hideBackWall: c.hideBackWall && !inRoom(c.x, c.z) ? true : c.hideBackWall && isNarrow,
              roomRect: bbox,
            },
          };
        }
      }

      if (best) {
        usedLabels.add(best.shot.label);
        return best.shot;
      }
      return null;
    };

    // Pick up to 3 distinct shots across priority hero furniture
    for (const tgt of targets) {
      if (picked.length >= 3) break;
      const shot = pickForTarget(tgt);
      if (shot) picked.push(shot);
    }

    // If room only has 1 hero item and is reasonably large, add a second diagonal reverse angle
    const area = rw * rd;
    if (picked.length === 1 && targets.length > 0 && area >= 5.5) {
      const alt = pickForTarget(targets[0], 'Góc chéo 2');
      if (alt) picked.push(alt);
    }

    // Ultimate safety fallback (always guarantee at least 1 shot per room)
    if (picked.length === 0) {
      const fallbackPts: [number, number][] = [
        [bbox.x0 + rw * 0.2, bbox.z0 + rd * 0.2],
        [bbox.x1 - rw * 0.2, bbox.z1 - rd * 0.2],
        [bbox.x0 + rw * 0.2, bbox.z1 - rd * 0.2],
        [bbox.x1 - rw * 0.2, bbox.z0 + rd * 0.2],
        [(bbox.x0 + bbox.x1) / 2, (bbox.z0 + bbox.z1) / 2],
      ];
      const safePt = fallbackPts.find(([px, pz]) => posFree(px, pz, 0.12, 0.08)) || [
        (bbox.x0 + bbox.x1) / 2,
        (bbox.z0 + bbox.z1) / 2,
      ];
      const tgt = targets[0] || { x: (bbox.x0 + bbox.x1) / 2, z: (bbox.z0 + bbox.z1) / 2, label: 'Góc chính' };
      picked.push({
        id: `${lvIdx}:${name}:0`,
        label: tgt.label,
        roomName: name,
        lvIdx,
        x: +safePt[0].toFixed(3),
        z: +safePt[1].toFixed(3),
        tx: +tgt.x.toFixed(3),
        tz: +tgt.z.toFixed(3),
        eyeY,
        fov,
        pitch: 0,
        hideBackWall: isNarrow,
        roomRect: bbox,
      });
    }

    result.set(name, picked);
  }

  return result;
}
