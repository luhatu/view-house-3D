import React, { useEffect, useRef } from 'react';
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
  const draggingRef = useRef(false);

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const cv = canvasRef.current;
    if (!cv) return [0, 0];
    const r = cv.getBoundingClientRect();
    const { s, ox, oz } = viewRef.current;
    return [+(clientX - r.left - ox) / s, +(clientY - r.top - oz) / s];
  };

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
      const pad = 42;
      const s = Math.max(
        18,
        Math.min(
          (W - pad * 2) / Math.max(1, b.x1 - b.x0 + 0.6),
          (H - pad * 2) / Math.max(1, b.z1 - b.z0 + 0.6),
        ),
      );
      const ox = W / 2 - ((b.x0 + b.x1) / 2) * s;
      const oz = H / 2 - ((b.z0 + b.z1) / 2) * s;
      viewRef.current = { s, ox, oz };
      const px = (x: number) => ox + x * s;
      const pz = (z: number) => oz + z * s;

      // Subtle 1m grid
      g.strokeStyle = 'rgba(0,0,0,0.05)';
      g.lineWidth = 1;
      for (let x = Math.floor(b.x0); x <= Math.ceil(b.x1); x++) {
        g.beginPath();
        g.moveTo(px(x), pz(b.z0 - 0.5));
        g.lineTo(px(x), pz(b.z1 + 0.5));
        g.stroke();
      }
      for (let z = Math.floor(b.z0); z <= Math.ceil(b.z1); z++) {
        g.beginPath();
        g.moveTo(px(b.x0 - 0.5), pz(z));
        g.lineTo(px(b.x1 + 0.5), pz(z));
        g.stroke();
      }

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

      // Draw route segments on this floor
      for (const seg of segs) {
        if (seg.isStair || seg.lvIdx !== lvIdx) continue;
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
          if (seg.detour && seg.detour.length >= 2) {
            g.save();
            g.strokeStyle = '#1b5e4e';
            g.lineWidth = 3;
            g.setLineDash([4, 3]);
            g.beginPath();
            seg.detour.forEach(([dx, dz], idx) => {
              if (idx === 0) g.moveTo(px(dx), pz(dz));
              else g.lineTo(px(dx), pz(dz));
            });
            g.stroke();
            g.restore();
          }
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
  }, [plan, ls, lvIdx, points, segs, stairs]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f3f1ed]">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair touch-none"
        onPointerDown={(e) => {
          draggingRef.current = true;
          const [wx, wz] = toWorld(e.clientX, e.clientY);
          onAddPoint(wx, wz, true);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || drawMode !== 'freehand') return;
          const [wx, wz] = toWorld(e.clientX, e.clientY);
          onAddPoint(wx, wz, false);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
      />

      {/* Floor pills only (controls live in the single shared right panel under Xem) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-start">
        <div className="pointer-events-auto flex max-w-full flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-white/95 p-1 shadow-xs">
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
      </div>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg border border-[var(--line)] bg-white/95 px-2.5 py-1 text-[10px] font-medium text-[var(--mute)] shadow-xs">
        <span className="flex items-center gap-1">
          <i className="inline-block h-1.5 w-3 rounded bg-[#1b5e4e]" /> Hợp lệ / Tự tránh vật cản
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-1.5 w-3 rounded bg-[#c92a2a]" /> Xuyên tường/đồ
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-full bg-[#c4721d]" /> Đầu thang chuyển tầng
        </span>
      </div>
    </div>
  );
};
