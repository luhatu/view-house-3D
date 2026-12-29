import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Info,
  Play,
  Route,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { AppMode, RoutePoint, SavedRoute } from '../types/app';

export interface RoutePanelControlsProps {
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
}

interface ViewPanelProps {
  mode: AppMode;
  unackedCount: number;
  totalNotesCount: number;
  highestSeverity: 'error' | 'warning' | 'info' | 'none';
  onOpenNotes: () => void;
  onEnterRouteMode: () => void;
  routeControls: RoutePanelControlsProps;
}

export const ViewPanel: React.FC<ViewPanelProps> = ({
  mode,
  unackedCount,
  totalNotesCount,
  highestSeverity,
  onOpenNotes,
  onEnterRouteMode,
  routeControls,
}) => {
  const isRoute = mode === 'route';
  const rc = routeControls;

  return (
    <div className="space-y-4">
      {/* Lưu ý của bản vẽ */}
      <section className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {highestSeverity === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[#b42318]" />
            ) : highestSeverity === 'warning' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            )}
            <h3 className="text-xs font-semibold text-[var(--ink)]">Lưu ý của bản vẽ</h3>
          </div>
          {unackedCount > 0 && (
            <span
              className={`tabular-nums rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                highestSeverity === 'error'
                  ? 'bg-red-50 text-[#b42318]'
                  : highestSeverity === 'warning'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-[var(--surface-muted)] text-[var(--ink)]'
              }`}
            >
              {unackedCount} mới
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--mute)]">
          {totalNotesCount === 0
            ? 'Không có cảnh báo hoặc xung đột nào trên bản vẽ hiện tại.'
            : unackedCount > 0
              ? `Có ${unackedCount}/${totalNotesCount} lưu ý chưa xem.`
              : `Đã xem tất cả ${totalNotesCount} lưu ý.`}
        </p>
        {totalNotesCount > 0 && (
          <button
            type="button"
            onClick={onOpenNotes}
            className="mt-2.5 flex min-h-[40px] w-full items-center justify-center rounded-lg border border-[var(--line)] bg-white text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            Xem danh sách lưu ý
          </button>
        )}
      </section>

      {/* Lộ trình (gộp trực tiếp vào bảng phải chung) */}
      <section className="space-y-2.5 border-t border-[var(--line)] pt-3">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
            <Route className="h-4 w-4 text-[var(--accent)]" />
            <span>{isRoute ? 'Vẽ lộ trình (bản vẽ 2D)' : 'Lộ trình'}</span>
          </h3>
          {isRoute && (
            <span className="tabular-nums text-[11px] font-semibold text-[var(--mute)]">
              {rc.points.length} điểm
            </span>
          )}
        </div>

        {!isRoute ? (
          <div className="space-y-2.5">
            <p className="text-[11px] leading-relaxed text-[var(--mute)]">
              Chế độ Lộ trình dùng bản vẽ 2D để vẽ hoặc tự tạo đường đi mượt qua các phòng và cầu thang.
            </p>
            <button
              type="button"
              onClick={onEnterRouteMode}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <Route className="h-3.5 w-3.5" />
              <span>Mở vẽ lộ trình 2D</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={rc.onAutoGenerate}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Tự tạo lộ trình
            </button>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
              <button
                type="button"
                onClick={() => rc.onDrawModeChange('tap')}
                className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-semibold ${
                  rc.drawMode === 'tap'
                    ? 'bg-white text-[var(--ink)] shadow-xs'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                Chạm điểm
              </button>
              <button
                type="button"
                onClick={() => rc.onDrawModeChange('freehand')}
                className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-semibold ${
                  rc.drawMode === 'freehand'
                    ? 'bg-white text-[var(--ink)] shadow-xs'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                Vẽ tay
              </button>
            </div>

            <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
              {rc.note}
            </p>

            {rc.blockedCount > 0 && (
              <button
                type="button"
                onClick={rc.onAutoDetour}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#c92a2a]/40 bg-red-50 py-2 text-xs font-semibold text-[#b42318] hover:bg-red-100"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Tự tìm đường vòng ({rc.blockedCount} đoạn bị chắn)
              </button>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={rc.onUndoPoint}
                disabled={!rc.points.length}
                className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" /> Lùi
              </button>
              <button
                type="button"
                onClick={rc.onClearPoints}
                disabled={!rc.points.length}
                className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" /> Xóa
              </button>
              <button
                type="button"
                onClick={rc.onPreviewPlay}
                disabled={rc.points.length < 2}
                className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[var(--accent)] py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" /> Phát
              </button>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={rc.routeName}
                onChange={(e) => rc.onRouteNameChange(e.target.value)}
                placeholder="Đặt tên lộ trình…"
                className="min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={rc.onSaveRoute}
                disabled={rc.points.length < 2}
                className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> Lưu
              </button>
            </div>
          </div>
        )}

        {/* Danh sách lộ trình đã lưu */}
        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] font-semibold text-[var(--mute)]">
            Lộ trình đã lưu ({rc.savedRoutes.length})
          </div>
          {!rc.savedRoutes.length ? (
            <p className="text-[11px] text-[var(--mute)]">
              Chưa có lộ trình nào. Mở vẽ lộ trình 2D hoặc bấm Tự tạo lộ trình rồi lưu.
            </p>
          ) : (
            <div className="space-y-1.5">
              {rc.savedRoutes.map((rt) => (
                <div
                  key={rt.id}
                  className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 ${
                    rc.selectedRouteId === rt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border-[var(--line)] bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!isRoute) onEnterRouteMode();
                      rc.onOpenSavedRoute(rt);
                    }}
                    className="min-h-[36px] min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-[var(--ink)]">{rt.name}</div>
                    <div className="tabular-nums text-[10px] text-[var(--mute)]">
                      {rt.points.length} điểm
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => rc.onPlaySavedRoute(rt)}
                    title="Phát lộ trình 3D"
                    aria-label="Phát lộ trình"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => rc.onDeleteSavedRoute(rt.id)}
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
      </section>
    </div>
  );
};
