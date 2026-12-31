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
  const [confirmClearPoints, setConfirmClearPoints] = useState(false);
  const [confirmDeleteRouteId, setConfirmDeleteRouteId] = useState<string | null>(null);

  return (
    <div className="space-y-2.5">
      {/* 2 compact main actions: Auto tour & Manual points */}
      <button
        type="button"
        onClick={onAutoPlay}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] md:min-h-[40px]"
      >
        <Sparkles className="h-4 w-4" />
        Tự động chạy toàn bộ nhà
      </button>

      <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-[var(--ink)]">Chạy theo điểm tự chọn</span>
          <span className="tabular-nums rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--ink)]">
            {points.length} điểm{blockedCount > 0 ? ' · tự né' : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPreviewPlay}
            disabled={points.length < 2}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40 md:min-h-[36px]"
          >
            <Play className="h-4 w-4" />
            Chạy
          </button>
          <button
            type="button"
            onClick={onUndoPoint}
            disabled={!points.length}
            title="Bỏ điểm cuối"
            aria-label="Bỏ điểm cuối"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-40 md:h-[36px] md:w-[36px]"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearPoints((v) => !v)}
            disabled={!points.length}
            title="Xóa tất cả điểm"
            aria-label="Xóa tất cả điểm"
            className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-40 md:h-[36px] md:w-[36px] ${
              confirmClearPoints
                ? 'border-red-300 bg-red-50 text-[#912018]'
                : 'border-[var(--line)] bg-white text-[#b42318] hover:bg-red-50'
            }`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {confirmClearPoints && points.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/80 p-2.5">
            <p className="text-[13px] font-medium text-[#912018]">
              Xóa toàn bộ {points.length} điểm đã chọn?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearPoints(false)}
                className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[34px]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearPoints();
                  setConfirmClearPoints(false);
                }}
                className="min-h-[44px] rounded-lg bg-[#b42318] px-3 text-xs font-semibold text-white hover:bg-[#912018] md:min-h-[34px]"
              >
                Xóa tất cả
              </button>
            </div>
          </div>
        )}
      </div>

      {note && (
        <p className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[13px] leading-snug text-[var(--mute)]">
          {note}
        </p>
      )}

      {/* Compact collapsed saved routes */}
      <div className="rounded-xl border border-[var(--line)] bg-white px-2.5">
        <button
          type="button"
          onClick={() => setSavedOpen((v) => !v)}
          aria-expanded={savedOpen}
          className="flex min-h-[44px] w-full items-center justify-between text-xs font-semibold text-[var(--mute)] md:min-h-[36px]"
        >
          <span>Lộ trình đã lưu ({savedRoutes.length})</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${savedOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {savedOpen && (
          <div className="mt-1 space-y-2 pb-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={routeName}
                onChange={(e) => onRouteNameChange(e.target.value)}
                placeholder="Tên lộ trình…"
                className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--accent)] md:min-h-[34px]"
              />
              <button
                type="button"
                onClick={onSaveRoute}
                disabled={points.length < 2}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)] disabled:opacity-40 md:min-h-[34px]"
              >
                <Save className="h-3.5 w-3.5" /> Lưu
              </button>
            </div>

            {savedRoutes.map((rt) => {
              const isConfirming = confirmDeleteRouteId === rt.id;
              return (
                <div
                  key={rt.id}
                  className={`flex flex-col gap-2 rounded-lg border px-2.5 py-2 ${
                    isConfirming
                      ? 'border-red-300 bg-red-50/70'
                      : selectedRouteId === rt.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                        : 'border-[var(--line)] bg-white'
                  }`}
                >
                  {isConfirming ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-[13px] font-medium text-[#912018]">
                        Xóa lộ trình “{rt.name}”?
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRouteId(null)}
                          className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSavedRoute(rt.id);
                            setConfirmDeleteRouteId(null);
                          }}
                          className="min-h-[44px] rounded-lg bg-[#b42318] px-3 text-xs font-semibold text-white hover:bg-[#912018] md:min-h-[34px]"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSavedRoute(rt)}
                        className="min-h-[44px] min-w-0 flex-1 text-left md:min-h-[34px]"
                      >
                        <div className="truncate text-[13px] font-semibold text-[var(--ink)]">
                          {rt.name}
                        </div>
                        <div className="tabular-nums text-xs text-[var(--mute)]">
                          {rt.points.length} điểm
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlaySavedRoute(rt)}
                        aria-label="Phát lộ trình"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white md:h-[34px] md:w-[34px]"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRouteId(rt.id)}
                        aria-label="Xóa lộ trình"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg text-[#b42318] hover:bg-red-50 md:h-[34px] md:w-[34px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
