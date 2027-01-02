import React, { useEffect, useRef, useState } from 'react';
import {
  activeIdx,
  bounds,
  curLevel,
  FNAMES,
  inside,
  levelsOf,
  rectOf,
  USES,
} from '../core/plan';
import { resolveDoorMeta } from '../core/shell3d';
import type {
  BgImage,
  EditTool,
  FurnitureItem,
  FurnitureType,
  Opening,
  Plan,
  Rect,
  Room,
  RoomUse,
  SelectedEntity,
} from '../types/app';

interface FloorPlanEditorProps {
  plan: Plan;
  tool: EditTool;
  furnType: FurnitureType;
  selected: SelectedEntity | null;
  bg: BgImage | null;
  bgAlpha: number;
  resetViewSignal: number;
  focusRect?: Rect | null;
  onSelect: (sel: SelectedEntity | null) => void;
  onToolChange: (tool: EditTool) => void;
  onMutate: (mutator: (draft: Plan) => void, skipHistory?: boolean) => void;
  onScaleBg: (multiplier: number) => void;
  onMessage: (msg: string) => void;
}

const snap = (v: number) => Math.round(v * 20) / 20;

export const FloorPlanEditor: React.FC<FloorPlanEditorProps> = ({
  plan,
  tool,
  furnType,
  selected,
  bg,
  bgAlpha,
  resetViewSignal,
  focusRect,
  onSelect,
  onToolChange,
  onMutate,
  onScaleBg,
  onMessage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<{ s: number; ox: number; oz: number } | null>(null);
  const dragRef = useRef<{
    pan?: [number, number];
    x?: number;
    z?: number;
    from?: Record<string, unknown>;
    draw?: Rect | null;
    mutated?: boolean;
  } | null>(null);
  const [scalePts, setScalePts] = useState<[number, number][]>([]);
  const [scaleDialogOpen, setScaleDialogOpen] = useState(false);
  const [scaleMm, setScaleMm] = useState('9400');
  const [roomDialogRect, setRoomDialogRect] = useState<Rect | null>(null);
  const [roomUse, setRoomUse] = useState<RoomUse>('living');
  const [roomName, setRoomName] = useState('');

  useEffect(() => {
    setScalePts([]);
  }, [tool]);

  useEffect(() => {
    viewRef.current = null;
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetViewSignal, bg]);

  const computeFit = (cv: HTMLCanvasElement) => {
    const lv = curLevel(plan);
    const b =
      bg && !lv.walls.length
        ? { x0: 0, z0: 0, x1: bg.img.width * bg.m, z1: bg.img.height * bg.m }
        : bounds(plan, lv);
    const W = cv.clientWidth || 800;
    const H = cv.clientHeight || 600;
    const pad = 48;
    const s = Math.min(
      (W - pad * 2) / Math.max(1, b.x1 - b.x0 + 0.8),
      (H - pad * 2) / Math.max(1, b.z1 - b.z0 + 0.8),
    );
    viewRef.current = {
      s: Math.max(8, s),
      ox: W / 2 - ((b.x0 + b.x1) / 2) * Math.max(8, s),
      oz: H / 2 - ((b.z0 + b.z1) / 2) * Math.max(8, s),
    };
  };

  const draw = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (W <= 0 || H <= 0) return;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.floor(W * pr) || cv.height !== Math.floor(H * pr)) {
      cv.width = Math.floor(W * pr);
      cv.height = Math.floor(H * pr);
    }
    if (!viewRef.current) computeFit(cv);
    const v = viewRef.current!;
    const cx = cv.getContext('2d');
    if (!cx) return;

    cx.setTransform(pr, 0, 0, pr, 0, 0);
    cx.clearRect(0, 0, W, H);

    // Subtle architectural grid
    const gridM = 0.5;
    const step = gridM * v.s;
    if (step >= 14) {
      cx.strokeStyle = 'rgba(30, 34, 38, 0.055)';
      cx.lineWidth = 1;
      cx.beginPath();
      const startX = ((v.ox % step) + step) % step;
      const startY = ((v.oz % step) + step) % step;
      for (let x = startX; x < W; x += step) {
        cx.moveTo(x, 0);
        cx.lineTo(x, H);
      }
      for (let y = startY; y < H; y += step) {
        cx.moveTo(0, y);
        cx.lineTo(W, y);
      }
      cx.stroke();
    }

    const sc = (x: number, z: number): [number, number] => [x * v.s + v.ox, z * v.s + v.oz];
    const rr = (r: Rect, fill: string | null, stroke: string | null) => {
      const [a, b] = sc(r.x0, r.z0);
      const w = (r.x1 - r.x0) * v.s;
      const h = (r.z1 - r.z0) * v.s;
      if (fill) {
        cx.fillStyle = fill;
        cx.fillRect(a, b, w, h);
      }
      if (stroke) {
        cx.strokeStyle = stroke;
        cx.strokeRect(a, b, w, h);
      }
    };

    if (bg) {
      const [a, b] = sc(0, 0);
      cx.globalAlpha = bgAlpha;
      cx.drawImage(bg.img, a, b, bg.img.width * bg.m * v.s, bg.img.height * bg.m * v.s);
      cx.globalAlpha = 1;
    }

    const ls = levelsOf(plan);
    const act = activeIdx(plan);
    const lv = curLevel(plan);

    // Lower floor ghost underlay (walls, columns, voids, stairs) for alignment verification
    if (act > 0) {
      const below = ls[act - 1];
      for (const w of below.walls) rr(w, 'rgba(0,0,0,0.06)', 'rgba(0,0,0,0.18)');
      for (const col of below.columns || []) {
        rr(col, 'rgba(73,80,87,0.12)', 'rgba(73,80,87,0.45)');
      }
      for (const vd of below.voids || []) {
        cx.setLineDash([4, 3]);
        rr(vd, 'rgba(25,113,194,0.05)', 'rgba(25,113,194,0.35)');
        cx.setLineDash([]);
      }
      for (const st of below.items.filter((i) => i.type === 'stair')) {
        rr(rectOf(st), 'rgba(208,159,104,0.12)', 'rgba(181,101,29,0.45)');
      }
    }

    cx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';

    // Rooms
    for (const r of lv.rooms) {
      rr(
        r,
        r.floor === 'wood'
          ? 'rgba(201,168,126,0.17)'
          : r.floor === 'out'
            ? 'rgba(134,142,150,0.15)'
            : 'rgba(122,179,200,0.18)',
        'rgba(30,34,38,0.14)',
      );
      const [a, b] = sc((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
      cx.fillStyle = '#474d54';
      cx.fillText(r.name, a, b);
    }

    // Furniture items
    for (const it of lv.items) {
      const rc = rectOf(it);
      const isStair = it.type === 'stair';
      rr(
        rc,
        isStair ? 'rgba(208,159,104,0.26)' : 'rgba(27,94,78,0.14)',
        isStair ? '#a85f1c' : '#1b5e4e',
      );
      const [a, b] = sc(it.x, it.z);
      const t = (it.rot * Math.PI) / 180;
      cx.strokeStyle = isStair ? '#a85f1c' : '#1b5e4e';
      cx.beginPath();
      cx.moveTo(a, b);
      cx.lineTo(a + Math.sin(t) * 14, b + Math.cos(t) * 14);
      cx.stroke();
      if (Math.max(it.w, it.d) * v.s > 46 && !['rug', 'art', 'pendant', 'curtain'].includes(it.type)) {
        cx.fillStyle = isStair ? '#6e3a0c' : '#14483c';
        const label = isStair
          ? `Thang ${it.dir === 'l' ? 'L' : it.dir === 'u' ? 'U' : 'thẳng'}`
          : FNAMES[it.type][0].split(' +')[0];
        cx.fillText(label, a, b - 6);
      }
    }

    // Walls
    for (const r of lv.walls) rr(r, bg ? 'rgba(34,38,43,0.72)' : '#2d3238', null);

    // Roofs (dashed subtle outline)
    if (lv.roofs?.length) {
      cx.setLineDash([6, 4]);
      for (const rf of lv.roofs) {
        rr(
          rf,
          rf.type === 'louver' ? 'rgba(168,95,28,0.07)' : 'rgba(90,98,106,0.06)',
          rf.type === 'louver' ? 'rgba(168,95,28,0.55)' : 'rgba(73,80,87,0.45)',
        );
      }
      cx.setLineDash([]);
    }

    // Voids (skylight / stair shaft openings)
    if (lv.voids?.length) {
      for (const vd of lv.voids) {
        cx.setLineDash([5, 3]);
        rr(
          vd,
          vd.kind === 'skylight' ? 'rgba(25,113,194,0.08)' : 'rgba(181,101,29,0.08)',
          vd.kind === 'skylight' ? '#1971c2' : '#a85f1c',
        );
        cx.setLineDash([]);
        const [a, b] = sc(vd.x0, vd.z0);
        const [c, d2] = sc(vd.x1, vd.z1);
        cx.strokeStyle = vd.kind === 'skylight' ? 'rgba(25,113,194,0.4)' : 'rgba(168,95,28,0.4)';
        cx.beginPath();
        cx.moveTo(a, b);
        cx.lineTo(c, d2);
        cx.moveTo(c, b);
        cx.lineTo(a, d2);
        cx.stroke();
      }
    }

    // Extras (car, drying_rack, chair)
    if (lv.extras?.length) {
      for (const ex of lv.extras) {
        const s = ((ex.rot % 180) + 180) % 180 !== 0;
        const ew = s ? ex.d : ex.w;
        const ed = s ? ex.w : ex.d;
        const rc: Rect = { x0: ex.x - ew / 2, x1: ex.x + ew / 2, z0: ex.z - ed / 2, z1: ex.z + ed / 2 };
        rr(rc, 'rgba(108,117,125,0.18)', '#495057');
        const [a, b] = sc(ex.x, ex.z);
        cx.fillStyle = '#343a40';
        cx.fillText(ex.model || (ex.type === 'car' ? 'Ô tô' : ex.type === 'drying_rack' ? 'Giàn phơi' : 'Ghế'), a, b);
      }
    }

    // Structural columns
    for (const col of lv.columns || []) {
      rr(col, '#111518', '#000000');
    }

    // canho3d/2 stair polyline paths starting or ending on this level
    if (plan.stairs?.length) {
      for (const st of plan.stairs) {
        if (st.from !== lv.id && st.to !== lv.id) continue;
        if (st.path.length < 2) continue;
        cx.save();
        cx.strokeStyle = st.from === lv.id ? '#a85f1c' : '#5f3dc4';
        cx.lineWidth = Math.max(2, Math.min(4, v.s * 0.06));
        cx.setLineDash(st.from === lv.id ? [] : [5, 4]);
        cx.beginPath();
        st.path.forEach(([px, pz], idx) => {
          const [sx, sz] = sc(px, pz);
          if (idx === 0) cx.moveTo(sx, sz);
          else cx.lineTo(sx, sz);
        });
        cx.stroke();
        cx.setLineDash([]);
        const [sx0, sz0] = sc(st.path[0][0], st.path[0][1]);
        cx.fillStyle = st.from === lv.id ? '#a85f1c' : '#5f3dc4';
        cx.beginPath();
        cx.arc(sx0, sz0, 4, 0, Math.PI * 2);
        cx.fill();
        cx.restore();
      }
    }

    // Equipment (`indoor_ac`, `shaft`, `other`)
    if (lv.equipment?.length) {
      for (const eq of lv.equipment) {
        const [ex0, ez0] = sc(eq.x0, eq.z0);
        const ew = (eq.x1 - eq.x0) * v.s;
        const ed = (eq.z1 - eq.z0) * v.s;
        const [ecx, ecz] = sc((eq.x0 + eq.x1) / 2, (eq.z0 + eq.z1) / 2);
        if (eq.type === 'indoor_ac') {
          cx.save();
          cx.setLineDash([4, 2]);
          rr(eq, 'rgba(25,113,194,0.14)', '#1971c2');
          cx.setLineDash([]);
          cx.fillStyle = '#1864ab';
          cx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
          cx.fillText('ML', ecx, ecz);
          cx.restore();
        } else if (eq.type === 'shaft') {
          rr(eq, 'rgba(73,80,87,0.22)', '#212529');
          cx.strokeStyle = '#495057';
          cx.beginPath();
          cx.moveTo(ex0, ez0);
          cx.lineTo(ex0 + ew, ez0 + ed);
          cx.moveTo(ex0 + ew, ez0);
          cx.lineTo(ex0, ez0 + ed);
          cx.stroke();
          cx.fillStyle = '#212529';
          cx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
          cx.fillText(eq.name || 'gen', ecx, ecz);
        } else if (/kính|glass/i.test(eq.name || '')) {
          rr(eq, 'rgba(25,113,194,0.18)', '#5c7cfa');
        } else {
          rr(eq, 'rgba(134,142,150,0.2)', '#495057');
          cx.fillStyle = '#343a40';
          cx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
          cx.fillText((eq.name || 'TB').slice(0, 14), ecx, ecz);
        }
      }
    }

    // Openings
    const col: Record<Opening['type'], string> = {
      door: '#d9480f',
      slidedoor: '#c92a2a',
      window: '#1971c2',
      rail: '#868e96',
      fold: '#9c36b5',
    };
    for (const o of lv.openings) {
      rr(o, col[o.type], null);
      if (o.type === 'window' || o.type === 'rail') continue;

      const meta = resolveDoorMeta(o);
      const len = meta.hor ? o.x1 - o.x0 : o.z1 - o.z0;
      const px = len * v.s;
      const [ocx, ocz] = sc((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2);

      cx.save();
      cx.translate(ocx, ocz);
      // Local +x maps to world +x (hor) or world +z (!hor); local +z maps to world +z (hor) or world -x (!hor)
      if (!meta.hor) cx.rotate(Math.PI / 2);

      if (o.kind === 'rolling') {
        cx.setLineDash([4, 3]);
        cx.strokeStyle = '#1971c2';
        cx.lineWidth = 1.6;
        cx.beginPath();
        cx.moveTo(-px / 2, 0);
        cx.lineTo(px / 2, 0);
        cx.stroke();
        cx.setLineDash([]);
      } else if (o.type === 'door') {
        const drawSwingLeaf = (hSide: -1 | 1, r: number) => {
          const hx = hSide * (px / 2);
          const lDir = -hSide;
          const oDir = meta.localOpensSign;
          // Open leaf line
          cx.strokeStyle = '#1971c2';
          cx.lineWidth = 1.6;
          cx.beginPath();
          cx.moveTo(hx, 0);
          cx.lineTo(hx, oDir * r);
          cx.stroke();
          // Swing quarter-arc
          cx.strokeStyle = 'rgba(25,113,194,0.68)';
          cx.lineWidth = 1.2;
          cx.beginPath();
          const aClosed = lDir > 0 ? 0 : Math.PI;
          const aOpen = oDir > 0 ? Math.PI / 2 : -Math.PI / 2;
          const ccw = (lDir > 0 && oDir < 0) || (lDir < 0 && oDir > 0);
          cx.arc(hx, 0, r, aClosed, aOpen, ccw);
          cx.stroke();
          // Hinge dot
          cx.fillStyle = '#c92a2a';
          cx.beginPath();
          cx.arc(hx, 0, 3.6, 0, Math.PI * 2);
          cx.fill();
        };
        if (meta.leaves >= 2) {
          drawSwingLeaf(-1, px / 2);
          drawSwingLeaf(1, px / 2);
        } else {
          drawSwingLeaf(meta.hingeSide, px);
        }
      } else if (o.type === 'slidedoor') {
        const dir = meta.slideDir;
        const off = meta.faceSign * 9;
        cx.strokeStyle = '#c92a2a';
        cx.lineWidth = 1.8;
        if (meta.leaves >= 2) {
          // Fixed leaf at destination end
          cx.strokeStyle = '#495057';
          cx.beginPath();
          cx.moveTo(dir * (px / 2), -2);
          cx.lineTo(0, -2);
          cx.stroke();
          // Sliding leaf arrow toward `dir`
          cx.strokeStyle = '#c92a2a';
          cx.beginPath();
          cx.moveTo(-dir * (px * 0.42), off);
          cx.lineTo(dir * (px * 0.42), off);
          cx.lineTo(dir * (px * 0.42 - 6), off - 4);
          cx.moveTo(dir * (px * 0.42), off);
          cx.lineTo(dir * (px * 0.42 - 6), off + 4);
          cx.stroke();
        } else {
          cx.beginPath();
          cx.moveTo(-dir * (px * 0.35), off);
          cx.lineTo(dir * (px * 0.52), off);
          cx.lineTo(dir * (px * 0.52 - 6), off - 4);
          cx.moveTo(dir * (px * 0.52), off);
          cx.lineTo(dir * (px * 0.52 - 6), off + 4);
          cx.stroke();
        }
      } else if (o.type === 'fold') {
        const n = Math.max(2, meta.leaves);
        const step = px / n;
        const xEdge = meta.hingeSide * (px / 2);
        const dirFrom = -meta.hingeSide;
        const amp = Math.min(18, step * 0.55) * meta.localOpensSign;
        cx.strokeStyle = '#9c36b5';
        cx.lineWidth = 1.8;
        cx.beginPath();
        cx.moveTo(xEdge, 0);
        for (let i = 1; i <= n; i++) {
          cx.lineTo(xEdge + dirFrom * step * i, i % 2 === 1 ? amp : 0);
        }
        cx.stroke();
        // Hinge / stack anchor dot
        cx.fillStyle = '#c92a2a';
        cx.beginPath();
        cx.arc(xEdge, 0, 3.6, 0, Math.PI * 2);
        cx.fill();
      }
      cx.restore();
    }

    // Highlight active review issue rect + visible pin marker at its center
    if (focusRect) {
      cx.save();
      cx.lineWidth = 3;
      cx.setLineDash([6, 4]);
      rr(focusRect, 'rgba(180,35,24,0.14)', '#b42318');
      cx.setLineDash([]);
      const [px, pz] = sc((focusRect.x0 + focusRect.x1) / 2, (focusRect.z0 + focusRect.z1) / 2);
      // Outer target halo
      cx.fillStyle = 'rgba(180,35,24,0.22)';
      cx.beginPath();
      cx.arc(px, pz, 18, 0, Math.PI * 2);
      cx.fill();
      cx.strokeStyle = '#b42318';
      cx.lineWidth = 2;
      cx.beginPath();
      cx.arc(px, pz, 12, 0, Math.PI * 2);
      cx.stroke();
      // Center pin dot
      cx.fillStyle = '#b42318';
      cx.beginPath();
      cx.arc(px, pz, 6, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = '#fff';
      cx.beginPath();
      cx.arc(px, pz, 2.2, 0, Math.PI * 2);
      cx.fill();
      // Pin stem triangle below
      cx.fillStyle = '#b42318';
      cx.beginPath();
      cx.moveTo(px - 5, pz + 4);
      cx.lineTo(px + 5, pz + 4);
      cx.lineTo(px, pz + 16);
      cx.closePath();
      cx.fill();
      cx.restore();
    }

    // Selection highlight
    if (selected) {
      const arr = lv[selected.kind];
      const item = arr[selected.index];
      if (item) {
        cx.lineWidth = 2.5;
        const r = selected.kind === 'items' ? rectOf(item as FurnitureItem) : (item as Rect);
        rr(r, 'rgba(240,140,0,0.08)', '#e67700');
        cx.lineWidth = 1;
      }
    }

    // Live draw preview with metric + mm dimensions
    const d = dragRef.current?.draw;
    if (d) {
      rr(d, 'rgba(240,140,0,0.22)', '#e67700');
      const dw = d.x1 - d.x0;
      const dh = d.z1 - d.z0;
      const label =
        tool === 'room'
          ? `${dw.toFixed(2)} × ${dh.toFixed(2)} m (${(dw * dh).toFixed(1)} m²)`
          : `${Math.max(dw, dh).toFixed(2)} m (${Math.round(Math.max(dw, dh) * 1000)} mm)`;
      const [tx, ty] = sc((d.x0 + d.x1) / 2, d.z0);
      cx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
      const tw = cx.measureText(label).width + 14;
      cx.fillStyle = '#1e2226';
      cx.fillRect(tx - tw / 2, ty - 28, tw, 22);
      cx.fillStyle = '#fff';
      cx.fillText(label, tx, ty - 17);
    }

    // Scale points
    cx.fillStyle = '#d9480f';
    for (const p of scalePts) {
      const [a, b] = sc(p[0], p[1]);
      cx.beginPath();
      cx.arc(a, b, 5, 0, Math.PI * 2);
      cx.fill();
      cx.strokeStyle = '#fff';
      cx.lineWidth = 2;
      cx.stroke();
    }
    if (scalePts.length === 2) {
      const [a, b] = sc(scalePts[0][0], scalePts[0][1]);
      const [c, d2] = sc(scalePts[1][0], scalePts[1][1]);
      cx.strokeStyle = '#d9480f';
      cx.lineWidth = 2;
      cx.setLineDash([6, 4]);
      cx.beginPath();
      cx.moveTo(a, b);
      cx.lineTo(c, d2);
      cx.stroke();
      cx.setLineDash([]);
    }
  };

  useEffect(() => {
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, selected, bg, bgAlpha, scalePts, tool, focusRect]);

  const toWorld = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const cv = canvasRef.current!;
    const v = viewRef.current!;
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left - v.ox) / v.s, (e.clientY - r.top - v.oz) / v.s];
  };

  const pickAt = (x: number, z: number): SelectedEntity | null => {
    const lv = curLevel(plan);
    const kinds: SelectedEntity['kind'][] = ['items', 'openings', 'walls', 'rooms'];
    for (const kind of kinds) {
      const arr = lv[kind];
      for (let i = arr.length - 1; i >= 0; i--) {
        const box = kind === 'items' ? rectOf(arr[i] as FurnitureItem) : (arr[i] as Rect);
        if (inside(box, x, z)) return { kind, index: i };
      }
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!viewRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, z] = toWorld(e);

    if (tool === 'scale') {
      const next = [...scalePts, [x, z] as [number, number]];
      setScalePts(next);
      if (next.length === 2) {
        setScaleMm('9400');
        setScaleDialogOpen(true);
      }
      return;
    }

    if (tool === 'column') {
      const cx = snap(x);
      const cz = snap(z);
      onMutate((draft) => {
        const lv = curLevel(draft);
        lv.columns ??= [];
        lv.columns.push({ x0: cx - 0.1, z0: cz - 0.1, x1: cx + 0.1, z1: cz + 0.1 });
      });
      onMessage(`Đã thêm cột 200×200 mm tại (${cx.toFixed(2)}, ${cz.toFixed(2)}).`);
      return;
    }

    if (tool === 'stair') {
      const it: FurnitureItem = {
        type: 'stair',
        x: snap(x),
        z: snap(z),
        w: 1.5,
        d: 3.0,
        rot: 0,
        dir: 'u',
      };
      const newIdx = curLevel(plan).items.length;
      onMutate((draft) => {
        curLevel(draft).items.push(it);
      });
      onSelect({ kind: 'items', index: newIdx });
      onToolChange('select');
      onMessage('Đã đặt ô thang chữ U. Kéo để căn vị trí hoặc xoay 90°.');
      return;
    }

    if (tool === 'furn') {
      const [, w, d] = FNAMES[furnType];
      const it: FurnitureItem = {
        type: furnType,
        x: snap(x),
        z: snap(z),
        w,
        d,
        rot: 0,
        ...(furnType === 'stair' ? { dir: 'straight' as const } : {}),
      };
      const newIdx = curLevel(plan).items.length;
      onMutate((draft) => {
        curLevel(draft).items.push(it);
      });
      onSelect({ kind: 'items', index: newIdx });
      onToolChange('select');
      return;
    }

    if (tool === 'select') {
      const hit = pickAt(x, z);
      onSelect(hit);
      if (hit) {
        const lv = curLevel(plan);
        const target = lv[hit.kind][hit.index];
        dragRef.current = { x, z, from: JSON.parse(JSON.stringify(target)), mutated: false };
      } else {
        dragRef.current = { pan: [e.clientX, e.clientY] };
      }
      return;
    }

    dragRef.current = { x: snap(x), z: snap(z), draw: null };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || !viewRef.current) return;
    if (d.pan) {
      viewRef.current.ox += e.clientX - d.pan[0];
      viewRef.current.oz += e.clientY - d.pan[1];
      d.pan = [e.clientX, e.clientY];
      draw();
      return;
    }
    const [x, z] = toWorld(e);
    if (d.from && selected) {
      const dx = snap(x - (d.x || 0));
      const dz = snap(z - (d.z || 0));
      const from = d.from;
      onMutate(
        (draft) => {
          const lv = curLevel(draft);
          const o = lv[selected.kind][selected.index];
          if (!o) return;
          if (selected.kind === 'items') {
            const it = o as FurnitureItem;
            it.x = (from.x as number) + dx;
            it.z = (from.z as number) + dz;
          } else {
            const rc = o as Room;
            rc.x0 = (from.x0 as number) + dx;
            rc.x1 = (from.x1 as number) + dx;
            rc.z0 = (from.z0 as number) + dz;
            rc.z1 = (from.z1 as number) + dz;
            if (Array.isArray(from.view)) {
              const fv = from.view as [number, number, number, number];
              rc.view = [fv[0] + dx, fv[1] + dz, fv[2] + dx, fv[3] + dz];
            }
          }
        },
        d.mutated,
      );
      d.mutated = true;
    } else {
      const ax = Math.min(d.x || 0, snap(x));
      const bx = Math.max(d.x || 0, snap(x));
      const az = Math.min(d.z || 0, snap(z));
      const bz = Math.max(d.z || 0, snap(z));
      if (tool === 'room') {
        d.draw = { x0: ax, x1: bx, z0: az, z1: bz };
      } else {
        const t = tool === 'wall' ? 0.1 : 0.12;
        d.draw =
          bx - ax >= bz - az
            ? { x0: ax, x1: bx, z0: (d.z || 0) - t / 2, z1: (d.z || 0) + t / 2 }
            : { x0: (d.x || 0) - t / 2, x1: (d.x || 0) + t / 2, z0: az, z1: bz };
      }
      draw();
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.draw) {
      const r = d.draw;
      if (Math.max(r.x1 - r.x0, r.z1 - r.z0) < 0.3) {
        draw();
        return;
      }
      if (tool === 'room') {
        setRoomUse('living');
        setRoomName('');
        setRoomDialogRect(r);
        draw();
        return;
      }
      onMutate((draft) => {
        const lv = curLevel(draft);
        if (tool === 'wall') {
          lv.walls.push(r);
        } else {
          const hor = r.x1 - r.x0 >= r.z1 - r.z0;
          const mx = (r.x0 + r.x1) / 2;
          const mz = (r.z0 + r.z1) / 2;
          const w = lv.walls.find(
            (wl) => inside(wl, mx, mz, 0.2) && wl.x1 - wl.x0 >= wl.z1 - wl.z0 === hor,
          );
          if (w) {
            if (hor) {
              r.z0 = w.z0;
              r.z1 = w.z1;
            } else {
              r.x0 = w.x0;
              r.x1 = w.x1;
            }
          }
          lv.openings.push({ type: tool as Opening['type'], ...r });
        }
      });
    }
    draw();
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!viewRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const mz = e.clientY - r.top;
    const k = Math.exp(-e.deltaY * 0.0012);
    viewRef.current.ox = mx - (mx - viewRef.current.ox) * k;
    viewRef.current.oz = mz - (mz - viewRef.current.oz) * k;
    viewRef.current.s = Math.max(8, Math.min(240, viewRef.current.s * k));
    draw();
  };

  const handleScaleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (scalePts.length === 2) {
      const [a, b] = scalePts;
      const L = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mm = Number(scaleMm);
      const k = mm / 1000 / L;
      if (!bg) {
        onMessage('Hãy nạp ảnh bản vẽ nền trước khi đặt tỷ lệ.');
      } else if (!Number.isFinite(k) || k <= 0) {
        onMessage('Hai điểm quá gần hoặc số đo không hợp lệ.');
      } else {
        onScaleBg(k);
        viewRef.current = null;
        onToolChange('wall');
        onMessage('Đã đặt tỷ lệ. Kéo trên ảnh để vẽ tường.');
      }
    }
    setScaleDialogOpen(false);
    setScalePts([]);
  };

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomDialogRect) {
      const name = roomName.trim() || USES[roomUse][0];
      const floor = USES[roomUse][1];
      onMutate((draft) => {
        curLevel(draft).rooms.push({
          name,
          use: roomUse,
          floor,
          ...roomDialogRect,
        });
      });
      onMessage(`Đã thêm phòng "${name}".`);
    }
    setRoomDialogRect(null);
  };

  return (
    <div className="relative h-full w-full bg-[#fafaf7]">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      />

      {/* Compact Legend */}
      <div className="pointer-events-none absolute top-3 left-3 hidden sm:flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-xs text-[var(--mute)] shadow-xs">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#2d3238]" /> Tường
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#d9480f]" /> Cửa đi
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#1971c2]" /> Cửa sổ
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#c92a2a]" /> Cửa lùa
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#111518]" /> Cột
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#a85f1c]" /> Cầu thang
        </span>
      </div>

      {/* Inline scale modal */}
      {scaleDialogOpen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/25 p-4">
          <form
            onSubmit={handleScaleSubmit}
            className="w-full max-w-xs rounded-xl border border-[var(--line)] bg-white p-4 shadow-lg"
          >
            <h4 className="font-display text-sm font-semibold text-[var(--ink)]">Đặt tỷ lệ bản vẽ</h4>
            <p className="mt-1 text-xs text-[var(--mute)]">
              Nhập chiều dài thực tế giữa 2 điểm vừa chọn (đơn vị: mm).
            </p>
            <input
              type="number"
              min={100}
              required
              value={scaleMm}
              onChange={(e) => setScaleMm(e.target.value)}
              autoFocus
              className="tabular-nums mt-3 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setScaleDialogOpen(false);
                  setScalePts([]);
                }}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Áp dụng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline room modal */}
      {roomDialogRect && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/25 p-4">
          <form
            onSubmit={handleRoomSubmit}
            className="w-full max-w-xs rounded-xl border border-[var(--line)] bg-white p-4 shadow-lg"
          >
            <h4 className="font-display text-sm font-semibold text-[var(--ink)]">Đặt tên phòng</h4>
            <label className="mt-3 block text-xs font-medium text-[var(--mute)]">
              Công năng
              <select
                value={roomUse}
                onChange={(e) => setRoomUse(e.target.value as RoomUse)}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              >
                {(Object.entries(USES) as [RoomUse, [string, string]][]).map(([k, [label]]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-xs font-medium text-[var(--mute)]">
              Tên phòng (đặt trùng tên để ghép chữ L)
              <input
                type="text"
                value={roomName}
                placeholder={USES[roomUse][0]}
                onChange={(e) => setRoomName(e.target.value)}
                autoFocus
                className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoomDialogRect(null)}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Lưu phòng
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
