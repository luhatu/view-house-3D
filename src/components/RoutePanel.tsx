import React from 'react';
import {
  CheckCircle2,
  Play,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { RoutePoint, SavedRoute } from '../types/app';

export interface RoutePanelProps {
  drawMode: 'tap' | 'freehand';
  points: RoutePoint[];
  routeName: string;
  selectedRouteId: string | null;
  note: string;
  blockedCount: number;
  savedRoutes: SavedRoute[];
  onDrawModeChange: (m: 'tap' | 'freehand') => void;
  onRouteNameChange: (name: string) => void;
  onAutoGenerate: () => void;
  onAutoDetour: () => void;
  onUndoPoint: () => void;
  onClearPoints: () => void;
  onSaveRoute: () => void;
  onPreviewPlay: () => void;
  onOpenSavedRoute: (rt: SavedRoute) => void;
  onPlaySavedRoute: (rt: SavedRoute) => void;
  onDeleteSavedRoute: (id: string) => void;
  onDoneTo3D: () => void;
}

export const RoutePanel: React.FC<RoutePanelProps> = ({
  drawMode,
  points,
  routeName,
  selectedRouteId,
  note,
  blockedCount,
  savedRoutes,
  onDrawModeChange,
  onRouteNameChange,
  onAutoGenerate,
  onAutoDetour,
  onUndoPoint,
  onClearPoints,
  onSaveRoute,
  onPreviewPlay,
  onOpenSavedRoute,
  onPlaySavedRoute,
  onDeleteSavedRoute,
  onDoneTo3D,
}) => {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Pinned Top Primary Action: Xong, về 3D */}
      <div className="shrink-0 border-b border-[var(--line)] pb-2.5">
        <button
          type="button"
          onClick={onDoneTo3D}
          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
        >
          <CheckCircle2 className="h-4 w-4" /> Xong, về 3D
        </button>
      </div>

      <div className="clean-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wide text-[var(--mute)] uppercase">
            Vẽ lộ trình (2D)
          </span>
          <span className="tabular-nums text-[11px] font-semibold text-[var(--mute)]">
            {points.length} điểm
          </span>
        </div>

        <button
          type="button"
          onClick={onAutoGenerate}
          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Tự tạo lộ trình
        </button>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
          <button
            type="button"
            onClick={() => onDrawModeChange('tap')}
            className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-semibold ${
              drawMode === 'tap'
                ? 'bg-white text-[var(--ink)] shadow-xs'
                : 'text-[var(--mute)] hover:text-[var(--ink)]'
            }`}
          >
            Chạm điểm
          </button>
          <button
            type="button"
            onClick={() => onDrawModeChange('freehand')}
            className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-semibold ${
              drawMode === 'freehand'
                ? 'bg-white text-[var(--ink)] shadow-xs'
                : 'text-[var(--mute)] hover:text-[var(--ink)]'
            }`}
          >
            Vẽ tay
          </button>
        </div>

        <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
          {note}
        </p>

        {blockedCount > 0 && (
          <button
            type="button"
            onClick={onAutoDetour}
            className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#c92a2a]/40 bg-red-50 py-2 text-xs font-semibold text-[#b42318] hover:bg-red-100"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Tự tìm đường vòng ({blockedCount} đoạn bị chắn)
          </button>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onUndoPoint}
            disabled={!points.length}
            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Lùi
          </button>
          <button
            type="button"
            onClick={onClearPoints}
            disabled={!points.length}
            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xóa
          </button>
          <button
            type="button"
            onClick={onPreviewPlay}
            disabled={points.length < 2}
            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[var(--accent)] py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" /> Phát
          </button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={routeName}
            onChange={(e) => onRouteNameChange(e.target.value)}
            placeholder="Đặt tên lộ trình…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={onSaveRoute}
            disabled={points.length < 2}
            className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> Lưu
          </button>
        </div>

        <div className="space-y-1.5 border-t border-[var(--line)] pt-2.5">
          <div className="text-[11px] font-semibold text-[var(--mute)]">
            Lộ trình đã lưu ({savedRoutes.length})
          </div>
          {!savedRoutes.length ? (
            <p className="text-[11px] text-[var(--mute)]">
              Chưa có lộ trình nào. Bấm Tự tạo lộ trình hoặc vẽ tay rồi lưu.
            </p>
          ) : (
            <div className="space-y-1.5">
              {savedRoutes.map((rt) => (
                <div
                  key={rt.id}
                  className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 ${
                    selectedRouteId === rt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border-[var(--line)] bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenSavedRoute(rt)}
                    className="min-h-[36px] min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-[var(--ink)]">{rt.name}</div>
                    <div className="tabular-nums text-[10px] text-[var(--mute)]">
                      {rt.points.length} điểm
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaySavedRoute(rt)}
                    title="Phát lộ trình 3D"
                    aria-label="Phát lộ trình"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedRoute(rt.id)}
                    title="Xóa lộ trình"
                    aria-label="Xóa lộ trình"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#b42318] hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
