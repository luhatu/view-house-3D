import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { bounds, cut, foot, levelsOf, SOLID } from '../core/plan';
import type { RouteSegmentAnalysis } from '../core/routes';
import type { CompiledStair } from '../core/stairs';
import type { Plan, RoutePoint } from '../types/app';

interface RoutePlannerCanvasProps {
  plan: Plan;
  lvIdx: number;
  drawMode: 'tap' | 'freehand';
  points: RoutePoint[];
  segs: RouteSegmentAnalysis[];
  stairs: CompiledStair[];
  onLvIdxChange: (idx: number) => void;
  onAddPoint: (wx: number, wz: number, allowStairJump: boolean) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;

export const RoutePlannerCanvas: React.FC<RoutePlannerCanvasProps> = ({
  plan,
  lvIdx,
  drawMode,
  points,
  segs,
  stairs,
  onLvIdxChange,
  onAddPoint,
}) => {
  const ls = levelsOf(plan);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<{ s: number; ox: number; oz: number }>({ s: 50, ox: 40, oz: 40 });
  const baseViewRef = useRef<{ s: number; cx: number; cz: number; W: number; H: number }>({
    s: 50,
    cx: 0,
    cz: 0,
    W: 640,
    H: 480,
  });
  const [cam, setCam] = useState({ zoom: 1, panX: 0, panY: 0 });
  const camRef = useRef(cam);
  camRef.current = cam;

  // Pointer tracking synchronized with 3D orbit controls:
  // Desktop: right/middle/Shift+left drag pans, wheel zooms at cursor, left click adds waypoint
  // Mobile: 1-finger tap adds waypoint, 2-finger pinch zooms & 2-finger drag pans
  const ptsRef = useRef<Map<number, [number, number]>>(new Map());
  const panPointerRef = useRef<number | null>(null);
  const multiTouchUsedRef = useRef(false);
  const prevMidRef = useRef<[number, number] | null>(null);
  const prevDistRef = useRef<number | null>(null);
  const tapStartRef = useRef<[number, number] | null>(null);
  const freehandActiveRef = useRef(false);

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const cv = canvasRef.current;
    if (!cv) return [0, 0];
    const r = cv.getBoundingClientRect();
    const { s, ox, oz } = viewRef.current;
    return [+(clientX - r.left - ox) / s, +(clientY - r.top - oz) / s];
  };

  const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const cv = canvasRef.current;
    const prev = camRef.current;
    const nextZoom = clampZoom(prev.zoom * factor);
    if (Math.abs(nextZoom - prev.zoom) < 1e-4) return;
    if (!cv || clientX === undefined || clientY === undefined) {
      const k = nextZoom / prev.zoom;
      setCam({ zoom: nextZoom, panX: prev.panX * k, panY: prev.panY * k });
      return;
    }
    const rect = cv.getBoundingClientRect();
    const mx = clientX - rect.left - rect.width / 2;
    const my = clientY - rect.top - rect.height / 2;
    const k = nextZoom / prev.zoom;
    setCam({
      zoom: nextZoom,
      panX: mx - (mx - prev.panX) * k,
      panY: my - (my - prev.panY) * k,
    });
  }, []);

  const resetView = useCallback(() => {
    setCam({ zoom: 1, panX: 0, panY: 0 });
  }, []);

  // Reset pan/zoom cleanly when switching levels
  useEffect(() => {
    setCam({ zoom: 1, panX: 0, panY: 0 });
  }, [lvIdx]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    };
    cv.addEventListener('wheel', onWheel, { passive: false });
    return () => cv.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const render = () => {
      const W = cv.clientWidth || 640;
      const H = cv.clientHeight || 480;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      const g = cv.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#f3f1ed';
      g.fillRect(0, 0, W, H);

      const lv = ls[lvIdx] || ls[0];
      const b = bounds(plan, lv);
      const extMargin = 6;
      const pad = 28;
      const baseS = Math.max(
        10,
        Math.min(
          (W - pad * 2) / Math.max(1, b.x1 - b.x0 + extMargin * 1.55),
          (H - pad * 2) / Math.max(1, b.z1 - b.z0 + extMargin * 1.55),
        ),
      );
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      baseViewRef.current = { s: baseS, cx, cz, W, H };

      const s = baseS * cam.zoom;
      const ox = W / 2 - cx * s + cam.panX;
      const oz = H / 2 - cz * s + cam.panY;
      viewRef.current = { s, ox, oz };
      const px = (x: number) => ox + x * s;
      const pz = (z: number) => oz + z * s;

      // Subtle shaded exterior clickable zone surrounding the building footprint
      g.fillStyle = 'rgba(2, 132, 199, 0.045)';
      g.fillRect(
        px(b.x0 - extMargin),
        pz(b.z0 - extMargin),
        (b.x1 - b.x0 + extMargin * 2) * s,
        (b.z1 - b.z0 + extMargin * 2) * s,
      );

      // Subtle 1m grid covering building + 6m exterior yard/fly-in zone
      g.strokeStyle = 'rgba(0,0,0,0.055)';
      g.lineWidth = 1;
      for (let x = Math.floor(b.x0) - extMargin; x <= Math.ceil(b.x1) + extMargin; x++) {
        g.beginPath();
        g.moveTo(px(x), pz(b.z0 - extMargin));
        g.lineTo(px(x), pz(b.z1 + extMargin));
        g.stroke();
      }
      for (let z = Math.floor(b.z0) - extMargin; z <= Math.ceil(b.z1) + extMargin; z++) {
        g.beginPath();
        g.moveTo(px(b.x0 - extMargin), pz(z));
        g.lineTo(px(b.x1 + extMargin), pz(z));
        g.stroke();
      }

      // Dashed building footprint boundary so users clearly distinguish inside vs outside picks
      g.save();
      g.strokeStyle = 'rgba(2, 132, 199, 0.35)';
      g.lineWidth = 1.2;
      g.setLineDash([6, 4]);
      g.strokeRect(px(b.x0), pz(b.z0), (b.x1 - b.x0) * s, (b.z1 - b.z0) * s);
      g.restore();
      g.fillStyle = 'rgba(2, 132, 199, 0.72)';
      g.font = '600 10px Inter, sans-serif';
      g.textAlign = 'left';
      g.fillText('Vùng chọn ngoài nhà', px(b.x0 - extMargin) + 6, pz(b.z0 - extMargin) + 14);

      // Rooms
      for (const r of lv.rooms) {
        g.fillStyle = r.floor === 'out' ? '#e7efe6' : r.floor === 'tile' ? '#eceae4' : '#f7f3eb';
        g.fillRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
        g.fillStyle = '#73706a';
        g.font = '600 10px Inter, sans-serif';
        g.textAlign = 'center';
        g.fillText(r.name, px((r.x0 + r.x1) / 2), pz((r.z0 + r.z1) / 2));
      }

      // Furniture & extras (obstacles)
      for (const it of lv.items) {
        if (!SOLID.has(it.type)) continue;
        const r = foot(it);
        g.fillStyle = 'rgba(130, 120, 106, 0.28)';
        g.strokeStyle = 'rgba(90, 82, 72, 0.45)';
        g.lineWidth = 1;
        g.fillRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
        g.strokeRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
      }
      for (const ex of lv.extras || []) {
        const r = foot(ex);
        g.fillStyle = ex.type === 'car' ? 'rgba(68, 92, 118, 0.28)' : 'rgba(110, 126, 106, 0.3)';
        g.strokeStyle = ex.type === 'car' ? '#3d536c' : '#586c54';
        g.fillRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
        g.strokeRect(px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
      }

      // Walls & doors
      g.fillStyle = '#33363b';
      for (const w of cut(lv.walls, lv.openings)) {
        g.fillRect(
          px(w.x0),
          pz(w.z0),
          Math.max(2, (w.x1 - w.x0) * s),
          Math.max(2, (w.z1 - w.z0) * s),
        );
      }
      g.fillStyle = '#141414';
      for (const c of lv.columns || []) {
        g.fillRect(
          px(c.x0),
          pz(c.z0),
          Math.max(3, (c.x1 - c.x0) * s),
          Math.max(3, (c.z1 - c.z0) * s),
        );
      }
      for (const o of lv.openings) {
        g.fillStyle = o.type === 'window' || o.type === 'rail' ? '#6aa4c4' : '#2f855a';
        g.fillRect(
          px(o.x0),
          pz(o.z0),
          Math.max(3, (o.x1 - o.x0) * s),
          Math.max(3, (o.z1 - o.z0) * s),
        );
      }

      // Stairs paths & clickable endpoints
      for (const st of stairs) {
        if (st.fromIdx !== lvIdx && st.toIdx !== lvIdx) continue;
        g.save();
        g.strokeStyle = '#c4721d';
        g.lineWidth = Math.max(2, st.width * s * 0.25);
        g.lineJoin = 'round';
        g.globalAlpha = 0.35;
        g.beginPath();
        st.path.forEach(([x, z], i) => {
          if (i === 0) g.moveTo(px(x), pz(z));
          else g.lineTo(px(x), pz(z));
        });
        g.stroke();
        g.restore();

        const isUp = st.fromIdx === lvIdx;
        const pt = isUp ? st.path[0] : st.path[st.path.length - 1];
        const targetName = ls[isUp ? st.toIdx : st.fromIdx]?.name || (isUp ? 'Lên' : 'Xuống');
        g.fillStyle = '#c4721d';
        g.beginPath();
        g.arc(px(pt[0]), pz(pt[1]), 11, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = '#fff';
        g.font = '700 10px Inter, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(isUp ? '↑' : '↓', px(pt[0]), pz(pt[1]));
        g.textBaseline = 'alphabetic';
        g.fillStyle = '#8a4b10';
        g.font = '700 10px Inter, sans-serif';
        g.fillText(isUp ? `Lên ${targetName}` : `Xuống ${targetName}`, px(pt[0]), pz(pt[1]) + 22);
      }

      // Draw route segments on this floor (including exterior spiral & door bridge)
      for (const seg of segs) {
        if (seg.isStair) continue;
        const onThisLv = seg.lvIdx === lvIdx || (seg.from.exterior && seg.to.exterior && lvIdx === 0);
        if (!onThisLv) continue;
        if (seg.from.exterior && seg.to.exterior) {
          g.save();
          g.strokeStyle = '#0284c7';
          g.lineWidth = 2.5;
          g.setLineDash([5, 4]);
          g.beginPath();
          g.moveTo(px(seg.from.x), pz(seg.from.z));
          g.lineTo(px(seg.to.x), pz(seg.to.z));
          g.stroke();
          g.restore();
        } else if (seg.detour && seg.detour.length >= 2) {
          if (seg.blocked) {
            g.save();
            g.strokeStyle = '#c92a2a';
            g.lineWidth = 3;
            g.setLineDash([7, 5]);
            g.beginPath();
            g.moveTo(px(seg.from.x), pz(seg.from.z));
            g.lineTo(px(seg.to.x), pz(seg.to.z));
            g.stroke();
            g.restore();
          }
          g.save();
          g.strokeStyle = seg.from.exterior !== seg.to.exterior ? '#0284c7' : '#1b5e4e';
          g.lineWidth = 3;
          g.setLineDash([4, 3]);
          g.beginPath();
          seg.detour.forEach(([dx, dz], idx) => {
            if (idx === 0) g.moveTo(px(dx), pz(dz));
            else g.lineTo(px(dx), pz(dz));
          });
          g.stroke();
          g.restore();
        } else if (seg.blocked) {
          g.save();
          g.strokeStyle = '#c92a2a';
          g.lineWidth = 3;
          g.setLineDash([7, 5]);
          g.beginPath();
          g.moveTo(px(seg.from.x), pz(seg.from.z));
          g.lineTo(px(seg.to.x), pz(seg.to.z));
          g.stroke();
          g.restore();
        } else {
          g.strokeStyle = '#1b5e4e';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(px(seg.from.x), pz(seg.from.z));
          g.lineTo(px(seg.to.x), pz(seg.to.z));
          g.stroke();
        }
      }

      // Draw route waypoint markers
      points.forEach((p, idx) => {
        if (p.lvIdx !== lvIdx) return;
        const isFirst = idx === 0;
        const isLast = idx === points.length - 1;
        if (p.exterior) {
          const r = isFirst || isLast ? 6.5 : 4.2;
          g.fillStyle = isFirst ? '#0284c7' : isLast ? '#d9480f' : '#e0f2fe';
          g.strokeStyle = isLast ? '#d9480f' : '#0284c7';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(px(p.x), pz(p.z), r, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          return;
        }
        g.fillStyle = isFirst ? '#1b5e4e' : isLast ? '#d9480f' : '#ffffff';
        g.strokeStyle = isLast ? '#d9480f' : '#1b5e4e';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(px(p.x), pz(p.z), isFirst || isLast ? 7 : 5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      });
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [plan, ls, lvIdx, points, segs, stairs, cam]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    ptsRef.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey)) {
      panPointerRef.current = e.pointerId;
      multiTouchUsedRef.current = true;
      return;
    }
    if (ptsRef.current.size === 2) {
      multiTouchUsedRef.current = true;
      freehandActiveRef.current = false;
      tapStartRef.current = null;
      const [a, b] = [...ptsRef.current.values()];
      prevMidRef.current = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      prevDistRef.current = Math.hypot(a[0] - b[0], a[1] - b[1]);
      return;
    }
    if (ptsRef.current.size === 1) {
      multiTouchUsedRef.current = false;
      tapStartRef.current = [e.clientX, e.clientY];
      if (drawMode === 'freehand') {
        freehandActiveRef.current = true;
        const [wx, wz] = toWorld(e.clientX, e.clientY);
        onAddPoint(wx, wz, true);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = ptsRef.current.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0];
    const dy = e.clientY - p[1];
    p[0] = e.clientX;
    p[1] = e.clientY;

    if (ptsRef.current.size === 2) {
      const [a, b] = [...ptsRef.current.values()];
      const midX = (a[0] + b[0]) / 2;
      const midY = (a[1] + b[1]) / 2;
      const distNow = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const prev = camRef.current;
      let nextZoom = prev.zoom;
      let panX = prev.panX;
      let panY = prev.panY;
      if (prevDistRef.current && distNow > 6) {
        nextZoom = clampZoom(prev.zoom * (distNow / prevDistRef.current));
        const cv = canvasRef.current;
        if (cv) {
          const rect = cv.getBoundingClientRect();
          const mx = midX - rect.left - rect.width / 2;
          const my = midY - rect.top - rect.height / 2;
          const k = nextZoom / prev.zoom;
          panX = mx - (mx - panX) * k;
          panY = my - (my - panY) * k;
        }
      }
      if (prevMidRef.current) {
        panX += midX - prevMidRef.current[0];
        panY += midY - prevMidRef.current[1];
      }
      prevMidRef.current = [midX, midY];
      prevDistRef.current = distNow;
      setCam({ zoom: nextZoom, panX, panY });
      return;
    }

    if (panPointerRef.current === e.pointerId || e.shiftKey) {
      setCam((prev) => ({ ...prev, panX: prev.panX + dx, panY: prev.panY + dy }));
      return;
    }

    if (freehandActiveRef.current && drawMode === 'freehand') {
      const [wx, wz] = toWorld(e.clientX, e.clientY);
      onAddPoint(wx, wz, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasSingleTap =
      ptsRef.current.size === 1 &&
      !multiTouchUsedRef.current &&
      panPointerRef.current === null &&
      drawMode === 'tap' &&
      tapStartRef.current &&
      Math.hypot(e.clientX - tapStartRef.current[0], e.clientY - tapStartRef.current[1]) < 12;

    if (wasSingleTap) {
      const [wx, wz] = toWorld(e.clientX, e.clientY);
      onAddPoint(wx, wz, true);
    }

    ptsRef.current.delete(e.pointerId);
    if (panPointerRef.current === e.pointerId) panPointerRef.current = null;
    if (ptsRef.current.size < 2) {
      prevMidRef.current = null;
      prevDistRef.current = null;
    }
    if (ptsRef.current.size === 0) {
      freehandActiveRef.current = false;
      tapStartRef.current = null;
      multiTouchUsedRef.current = false;
    }
  };

  const isMoved = cam.zoom !== 1 || Math.abs(cam.panX) > 2 || Math.abs(cam.panY) > 2;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f3f1ed]">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair touch-none"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {/* Floor pills (top-left) + compact Zoom/Reset controls (top-right) */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex max-w-[calc(100%-120px)] flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-white/95 p-1 shadow-xs">
          {ls.map((l, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onLvIdxChange(i)}
              className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                lvIdx === i
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              {l.name || `Tầng ${i + 1}`}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-xl border border-[var(--line)] bg-white/95 p-1 shadow-xs">
          <button
            type="button"
            onClick={() => zoomAt(0.8)}
            title="Thu nhỏ"
            aria-label="Thu nhỏ mặt bằng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(1.25)}
            title="Phóng to"
            aria-label="Phóng to mặt bằng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {isMoved && (
            <button
              type="button"
              onClick={resetView}
              title="Đưa mặt bằng về giữa"
              aria-label="Đưa mặt bằng về giữa"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--accent)] hover:bg-[var(--accent-soft)]"
            >
              <LocateFixed className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-2.5 rounded-lg border border-[var(--line)] bg-white/95 px-2.5 py-1 text-[10px] font-medium text-[var(--mute)] shadow-xs">
        <span className="flex items-center gap-1">
          <i className="inline-block h-1.5 w-3 rounded bg-[#1b5e4e]" /> Trong nhà
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-1.5 w-3 rounded bg-[#0284c7]" /> Ngoài nhà
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-1.5 w-3 rounded bg-[#c92a2a]" /> Xuyên tường
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-full bg-[#c4721d]" /> Cầu thang
        </span>
        <span className="hidden sm:inline text-[var(--mute)]/80">
          · Cuộn: phóng to · Chuột phải / Shift+kéo: dời
        </span>
      </div>
    </div>
  );
};
