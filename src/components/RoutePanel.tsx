import React, { useState } from 'react';
import { ChevronDown, Play, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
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
}) => {
  const [savedOpen, setSavedOpen] = useState(false);

  return (
    <div className="space-y-2">
      {/* 2 compact main actions: Auto tour & Manual points */}
      <button
        type="button"
        onClick={onAutoPlay}
        className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
      >
        <Sparkles className="h-4 w-4" />
        Tự động chạy toàn bộ nhà
      </button>

      <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--ink)]">Chạy theo điểm tự chọn</span>
          <span className="tabular-nums rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink)]">
            {points.length} điểm{blockedCount > 0 ? ' · tự né' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPreviewPlay}
            disabled={points.length < 2}
            className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" />
            Chạy
          </button>
          <button
            type="button"
            onClick={onUndoPoint}
            disabled={!points.length}
            title="Bỏ điểm cuối"
            aria-label="Bỏ điểm cuối"
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClearPoints}
            disabled={!points.length}
            title="Xóa tất cả điểm"
            aria-label="Xóa tất cả điểm"
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[#b42318] hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {note && (
        <p className="rounded-lg bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--mute)]">
          {note}
        </p>
      )}

      {/* Compact collapsed saved routes */}
      <div className="rounded-xl border border-[var(--line)] bg-white px-2.5">
        <button
          type="button"
          onClick={() => setSavedOpen((v) => !v)}
          aria-expanded={savedOpen}
          className="flex min-h-[34px] w-full items-center justify-between text-[11px] font-semibold text-[var(--mute)]"
        >
          <span>Lộ trình đã lưu ({savedRoutes.length})</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${savedOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {savedOpen && (
          <div className="mt-1 space-y-1.5 pb-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={routeName}
                onChange={(e) => onRouteNameChange(e.target.value)}
                placeholder="Tên lộ trình…"
                className="min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={onSaveRoute}
                disabled={points.length < 2}
                className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2 text-xs font-semibold text-[var(--accent)] disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> Lưu
              </button>
            </div>

            {savedRoutes.map((rt) => (
              <div
                key={rt.id}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                  selectedRouteId === rt.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                    : 'border-[var(--line)] bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenSavedRoute(rt)}
                  className="min-h-[30px] min-w-0 flex-1 text-left"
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
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white"
                >
                  <Play className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSavedRoute(rt.id)}
                  aria-label="Xóa lộ trình"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#b42318] hover:bg-red-50"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
