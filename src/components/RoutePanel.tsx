import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Play,
  Save,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { RoutePoint, SavedRoute } from '../types/app';

export interface RoutePanelProps {
  points: RoutePoint[];
  routeName: string;
  selectedRouteId: string | null;
  note: string;
  blockedCount: number;
  savedRoutes: SavedRoute[];
  onRouteNameChange: (name: string) => void;
  onAutoPlay: () => void;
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
  points,
  routeName,
  selectedRouteId,
  note,
  blockedCount,
  savedRoutes,
  onRouteNameChange,
  onAutoPlay,
  onUndoPoint,
  onClearPoints,
  onSaveRoute,
  onPreviewPlay,
  onOpenSavedRoute,
  onPlaySavedRoute,
  onDeleteSavedRoute,
  onDoneTo3D,
}) => {
  const [savedOpen, setSavedOpen] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Pinned Top Action */}
      <div className="shrink-0 border-b border-[var(--line)] pb-2">
        <button
          type="button"
          onClick={onDoneTo3D}
          className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-white py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" /> Xong, về 3D
        </button>
      </div>

      <div className="clean-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {/* Mode 1: Auto tour — 1 tap builds & runs immediately */}
        <div className="rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)]/50 p-2.5">
          <button
            type="button"
            onClick={onAutoPlay}
            className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Sparkles className="h-4 w-4" />
            1. Chạy lộ trình tự động
          </button>
        </div>

        {/* Mode 2: Tap points sequentially then press Run */}
        <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--ink)]">
              2. Chọn điểm trên bản vẽ
            </span>
            <span className="tabular-nums rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink)]">
              {points.length} điểm
            </span>
          </div>

          <p className="text-[11px] leading-snug text-[var(--mute)]">
            Chạm lần lượt các điểm muốn đi qua trên mặt bằng 2D, sau đó bấm nút chạy.
            {blockedCount > 0 ? ' Đường đi sẽ tự né tường/đồ đạc.' : ''}
          </p>

          <button
            type="button"
            onClick={onPreviewPlay}
            disabled={points.length < 2}
            className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" />
            Chạy qua {points.length >= 2 ? `${points.length} điểm` : 'các điểm'}
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onUndoPoint}
              disabled={!points.length}
              className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Bỏ điểm cuối
            </button>
            <button
              type="button"
              onClick={onClearPoints}
              disabled={!points.length}
              className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" /> Xóa điểm
            </button>
          </div>
        </div>

        {note && (
          <p className="rounded-lg bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--mute)]">
            {note}
          </p>
        )}

        {/* Optional collapsed saved routes section */}
        <div className="rounded-xl border border-[var(--line)] bg-white px-2.5 py-1">
          <button
            type="button"
            onClick={() => setSavedOpen((v) => !v)}
            aria-expanded={savedOpen}
            className="flex min-h-[36px] w-full items-center justify-between text-xs font-semibold text-[var(--mute)]"
          >
            <span>Lưu &amp; lộ trình đã lưu ({savedRoutes.length})</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${savedOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {savedOpen && (
            <div className="mt-1.5 space-y-2 pb-1.5">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={routeName}
                  onChange={(e) => onRouteNameChange(e.target.value)}
                  placeholder="Tên lộ trình…"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={onSaveRoute}
                  disabled={points.length < 2}
                  className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent)] disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" /> Lưu
                </button>
              </div>

              {savedRoutes.map((rt) => (
                <div
                  key={rt.id}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
                    selectedRouteId === rt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border-[var(--line)] bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenSavedRoute(rt)}
                    className="min-h-[32px] min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-[var(--ink)]">{rt.name}</div>
                    <div className="tabular-nums text-[10px] text-[var(--mute)]">
                      {rt.points.length} điểm
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaySavedRoute(rt)}
                    aria-label="Phát lộ trình"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedRoute(rt.id)}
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
