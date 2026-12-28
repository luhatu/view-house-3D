import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Route,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { bounds, cut, foot, levelsOf, SOLID } from '../core/plan';
import { analyzeRoute, applyDetoursToRoute, buildAutoTourRoute } from '../core/routes';
import { resolvePlanStairs } from '../core/stairs';
import type { Plan, RoutePoint, SavedRoute } from '../types/app';

interface RoutePlannerProps {
  plan: Plan;
  initialLevel: number;
  onSaveRoutes: (routes: SavedRoute[]) => void;
  onPlayRoute: (route: SavedRoute) => void;
}

export const RoutePlanner: React.FC<RoutePlannerProps> = ({
  plan,
  initialLevel,
  onSaveRoutes,
  onPlayRoute,
}) => {
  const ls = levelsOf(plan);
  const stairs = useMemo(() => resolvePlanStairs(plan), [plan]);
  const [lvIdx, setLvIdx] = useState(() => Math.min(Math.max(0, initialLevel), ls.length - 1));
  const [drawMode, setDrawMode] = useState<'tap' | 'freehand'>('tap');
  const [points, setPoints] = useState<RoutePoint[]>([]);
  const [routeName, setRouteName] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [note, setNote] = useState('Chạm từng điểm để vẽ lộ trình. Chạm vào đầu cầu thang để chuyển tầng vẽ tiếp.');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<{ s: number; ox: number; oz: number }>({ s: 50, ox: 40, oz: 40 });
  const draggingRef = useRef(false);

  const savedRoutes = plan.routes || [];
  const segs = useMemo(() => analyzeRoute(points, plan), [points, plan]);
  const blockedCount = segs.filter((s) => s.blocked).length;

  useEffect(() => {
    if (lvIdx >= ls.length) setLvIdx(0);
  }, [ls.length, lvIdx]);

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const cv = canvasRef.current;
    if (!cv) return [0, 0];
    const r = cv.getBoundingClientRect();
    const { s, ox, oz } = viewRef.current;
    return [+(clientX - r.left - ox) / s, +(clientY - r.top - oz) / s];
  };

  const addPoint = (wx: number, wz: number, allowStairJump: boolean) => {
    if (allowStairJump) {
      for (const st of stairs) {
        if (st.fromIdx === lvIdx) {
          const [sx, sz] = st.path[0];
          if (Math.hypot(wx - sx, wz - sz) <= Math.max(0.55, st.width * 0.72)) {
            const [ex, ez] = st.path[st.path.length - 1];
            setPoints((prev) => [
              ...prev,
              { lvIdx, x: +sx.toFixed(2), z: +sz.toFixed(2), stairId: st.id },
              { lvIdx: st.toIdx, x: +ex.toFixed(2), z: +ez.toFixed(2), stairId: st.id },
            ]);
            setLvIdx(st.toIdx);
            setNote(`Đã đi lên ${ls[st.toIdx]?.name || `Tầng ${st.toIdx + 1}`} qua thang ${st.id}. Vẽ tiếp trên tầng này.`);
            return;
          }
        }
        if (st.toIdx === lvIdx) {
          const [ex, ez] = st.path[st.path.length - 1];
          if (Math.hypot(wx - ex, wz - ez) <= Math.max(0.55, st.width * 0.72)) {
            const [sx, sz] = st.path[0];
            setPoints((prev) => [
              ...prev,
              { lvIdx, x: +ex.toFixed(2), z: +ez.toFixed(2), stairId: st.id },
              { lvIdx: st.fromIdx, x: +sx.toFixed(2), z: +sz.toFixed(2), stairId: st.id },
            ]);
            setLvIdx(st.fromIdx);
            setNote(`Đã đi xuống ${ls[st.fromIdx]?.name || `Tầng ${st.fromIdx + 1}`} qua thang ${st.id}. Vẽ tiếp trên tầng này.`);
            return;
          }
        }
      }
    }

    setPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.lvIdx === lvIdx && Math.hypot(wx - last.x, wz - last.z) < (drawMode === 'freehand' ? 0.28 : 0.1)) {
        return prev;
      }
      return [...prev, { lvIdx, x: +wx.toFixed(2), z: +wz.toFixed(2) }];
    });
  };

  // Draw crisp top-down floorplan + stairs + route segments + A* detours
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
        Math.min((W - pad * 2) / Math.max(1, b.x1 - b.x0 + 0.6), (H - pad * 2) / Math.max(1, b.z1 - b.z0 + 0.6)),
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
        g.fillRect(px(w.x0), pz(w.z0), Math.max(2, (w.x1 - w.x0) * s), Math.max(2, (w.z1 - w.z0) * s));
      }
      g.fillStyle = '#141414';
      for (const c of lv.columns || []) {
        g.fillRect(px(c.x0), pz(c.z0), Math.max(3, (c.x1 - c.x0) * s), Math.max(3, (c.z1 - c.z0) * s));
      }
      for (const o of lv.openings) {
        g.fillStyle = o.type === 'window' || o.type === 'rail' ? '#6aa4c4' : '#2f855a';
        g.fillRect(px(o.x0), pz(o.z0), Math.max(3, (o.x1 - o.x0) * s), Math.max(3, (o.z1 - o.z0) * s));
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

      // Draw route segments on this floor (blocked = red dashed + green A* detour preview)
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

      // Draw route waypoint markers on this floor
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

  const handleSave = () => {
    if (points.length < 2) {
      setNote('Cần ít nhất 2 điểm để lưu lộ trình.');
      return;
    }
    const clean = applyDetoursToRoute(points, plan);
    const id = selectedRouteId || `rt_${Date.now()}`;
    const name = routeName.trim() || `Lộ trình ${savedRoutes.length + 1}`;
    const entry: SavedRoute = { id, name, points: clean, createdAt: Date.now() };
    const next = selectedRouteId
      ? savedRoutes.map((r) => (r.id === selectedRouteId ? entry : r))
      : [...savedRoutes, entry];
    onSaveRoutes(next);
    setSelectedRouteId(id);
    setPoints(clean);
    setRouteName(name);
    setNote(`Đã lưu “${name}” cùng dữ liệu dự án (sẽ xuất/nhập chung với JSON).`);
  };

  const handleAutoDetour = () => {
    const fixed = applyDetoursToRoute(points, plan);
    setPoints(fixed);
    setNote('Đã tự điều chỉnh đường đi để tránh tường và đồ đạc.');
  };

  const handleAutoGenerate = () => {
    const pts = buildAutoTourRoute(plan);
    if (pts.length < 2) {
      setNote('Chưa đủ không gian đi bộ để tự tạo lộ trình trên bản vẽ này.');
      return;
    }
    setSelectedRouteId(null);
    setRouteName('Lộ trình tự động');
    setPoints(pts);
    setLvIdx(pts[0]?.lvIdx ?? 0);
    setNote(`Đã tự tạo lộ trình mượt gồm ${pts.length} điểm qua các phòng. Bấm Phát để xem ngay.`);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#f3f1ed] md:flex-row">
      {/* Main Canvas Area */}
      <div className="relative min-h-[300px] flex-1">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            draggingRef.current = true;
            const [wx, wz] = toWorld(e.clientX, e.clientY);
            addPoint(wx, wz, true);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current || drawMode !== 'freehand') return;
            const [wx, wz] = toWorld(e.clientX, e.clientY);
            addPoint(wx, wz, false);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerLeave={() => {
            draggingRef.current = false;
          }}
        />

        {/* Responsive Top Toolbar: stacks on 2 rows on mobile (<640px) so pills never overlap */}
        <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="pointer-events-auto flex max-w-full flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-white/95 p-1 shadow-xs">
            {ls.map((l, i) => (
              <button
                key={i}
                onClick={() => setLvIdx(i)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lvIdx === i ? 'bg-[var(--accent)] text-white' : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                {l.name || `Tầng ${i + 1}`}
              </button>
            ))}
          </div>

          <div className="pointer-events-auto flex shrink-0 gap-1 rounded-xl border border-[var(--line)] bg-white/95 p-1 shadow-xs">
            <button
              onClick={() => setDrawMode('tap')}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ${
                drawMode === 'tap' ? 'bg-[var(--accent)] text-white' : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              Chạm điểm
            </button>
            <button
              onClick={() => setDrawMode('freehand')}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ${
                drawMode === 'freehand' ? 'bg-[var(--accent)] text-white' : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              Vẽ tay
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg border border-[var(--line)] bg-white/95 px-2.5 py-1 text-[10px] font-medium text-[var(--mute)] shadow-xs">
          <span className="flex items-center gap-1"><i className="inline-block h-1.5 w-3 rounded bg-[#1b5e4e]" /> Hợp lệ / Tự tránh vật cản</span>
          <span className="flex items-center gap-1"><i className="inline-block h-1.5 w-3 rounded bg-[#c92a2a]" /> Xuyên tường/đồ</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-[#c4721d]" /> Đầu thang chuyển tầng</span>
        </div>
      </div>

      {/* Right Control Panel */}
      <aside className="clean-scroll flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-[var(--line)] bg-white p-3.5 md:w-[300px] md:border-t-0 md:border-l">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-[var(--ink)]">
            <Route className="h-4 w-4 text-[var(--accent)]" />
            <span>Vẽ lộ trình</span>
          </h3>
          <span className="tabular-nums text-[11px] font-semibold text-[var(--mute)]">
            {points.length} điểm
          </span>
        </div>

        <button
          type="button"
          onClick={handleAutoGenerate}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Tự tạo lộ trình
        </button>

        <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
          {note}
        </p>

        {blockedCount > 0 && (
          <button
            onClick={handleAutoDetour}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#c92a2a]/40 bg-red-50 py-2 text-xs font-semibold text-[#b42318] hover:bg-red-100"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Tự tìm đường vòng ({blockedCount} đoạn bị chắn)
          </button>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={() => setPoints((prev) => prev.slice(0, -1))}
            disabled={!points.length}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Lùi
          </button>
          <button
            onClick={() => {
              setPoints([]);
              setSelectedRouteId(null);
            }}
            disabled={!points.length}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xóa
          </button>
          <button
            onClick={() => {
              if (points.length < 2) return;
              const clean = applyDetoursToRoute(points, plan);
              onPlayRoute({
                id: selectedRouteId || 'preview',
                name: routeName.trim() || 'Xem trước',
                points: clean,
              });
            }}
            disabled={points.length < 2}
            className="flex items-center justify-center gap-1 rounded-lg bg-[var(--accent)] py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" /> Phát
          </button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={routeName}
            onChange={(e) => setRouteName(e.target.value)}
            placeholder="Đặt tên lộ trình…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
          />
          <button
            onClick={handleSave}
            disabled={points.length < 2}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> Lưu
          </button>
        </div>

        <hr className="border-[var(--line)]" />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--mute)]">
            <span className="flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" /> Lộ trình đã lưu ({savedRoutes.length})
            </span>
          </div>

          {!savedRoutes.length ? (
            <p className="text-[11px] text-[var(--mute)]">
              Chưa có lộ trình nào. Vẽ đường hoặc bấm Tự tạo lộ trình rồi lưu (Tự lưu cùng bản vẽ).
            </p>
          ) : (
            <div className="space-y-1.5">
              {savedRoutes.map((rt) => (
                <div
                  key={rt.id}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${
                    selectedRouteId === rt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border-[var(--line)] bg-white'
                  }`}
                >
                  <button
                    onClick={() => {
                      setSelectedRouteId(rt.id);
                      setRouteName(rt.name);
                      setPoints(rt.points);
                      setLvIdx(rt.points[0]?.lvIdx ?? 0);
                      setNote(`Đang mở “${rt.name}” (${rt.points.length} điểm).`);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-[var(--ink)]">{rt.name}</div>
                    <div className="text-[10px] tabular-nums text-[var(--mute)]">{rt.points.length} điểm</div>
                  </button>
                  <button
                    onClick={() => onPlayRoute(rt)}
                    title="Phát lộ trình 3D"
                    className="rounded-md bg-[var(--accent)] p-1.5 text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => {
                      const next = savedRoutes.filter((r) => r.id !== rt.id);
                      onSaveRoutes(next);
                      if (selectedRouteId === rt.id) {
                        setSelectedRouteId(null);
                      }
                    }}
                    title="Xóa lộ trình"
                    className="rounded-md p-1.5 text-[#b42318] hover:bg-red-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
