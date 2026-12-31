import React, { useEffect, useRef, useState } from 'react';

interface BottomSheetProps {
  title: string;
  is2D: boolean;
  resetKey?: string | null;
  onClose: () => void;
  children: React.ReactNode;
}

const DEFAULT_PCT = 42;
const MIN_PCT = 26;
const MAX_PCT = 86;
const CLOSE_PCT = 20;

export const BottomSheet: React.FC<BottomSheetProps> = ({
  title,
  is2D,
  resetKey,
  onClose,
  children,
}) => {
  const sheetRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ startY: number; startPct: number; parentH: number; moved: boolean } | null>(null);
  const [heightPct, setHeightPct] = useState<number>(DEFAULT_PCT);
  const [dragging, setDragging] = useState(false);

  // Reset to default <= 45% height whenever switching tabs
  useEffect(() => {
    setHeightPct(DEFAULT_PCT);
  }, [resetKey]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const parentH = sheetRef.current?.parentElement?.clientHeight || window.innerHeight;
    dragRef.current = { startY: e.clientY, startPct: heightPct, parentH, moved: false };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const deltaY = d.startY - e.clientY;
    if (Math.abs(deltaY) > 4) d.moved = true;
    const nextPct = d.startPct + (deltaY / Math.max(1, d.parentH)) * 100;
    setHeightPct(Math.max(14, Math.min(MAX_PCT, nextPct)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!d) return;
    if (!d.moved) {
      // Quick tap toggles between default 42% and expanded 74%
      setHeightPct((prev) => (prev < 58 ? 74 : DEFAULT_PCT));
      return;
    }
    const finalPct = d.startPct + ((d.startY - e.clientY) / Math.max(1, d.parentH)) * 100;
    if (finalPct < CLOSE_PCT) {
      onClose();
      return;
    }
    setHeightPct(Math.max(MIN_PCT, Math.min(MAX_PCT, finalPct)));
  };

  return (
    <aside
      ref={sheetRef}
      style={{ height: `${heightPct}%` }}
      className={`absolute right-0 bottom-0 left-0 z-30 flex max-h-[86%] flex-col rounded-t-2xl border-t border-[var(--line)] bg-[var(--panel)] shadow-[0_-8px_28px_rgba(0,0,0,0.14)] md:hidden ${
        dragging ? '' : 'transition-[height] duration-150 ease-out'
      }`}
    >
      {/* Drag handle + header */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Kéo để thay đổi chiều cao bảng"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex shrink-0 cursor-grab touch-none select-none flex-col border-b border-[var(--line)] px-4 pt-2 pb-1 active:cursor-grabbing"
      >
        <div className="mx-auto mb-1.5 h-1.5 w-10 rounded-full bg-black/18" />
        <div className="flex min-h-[36px] items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-display text-[13px] font-bold text-[var(--ink)]">
              {title}
            </span>
            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${
                is2D
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-[var(--accent)]/20 bg-[var(--accent-soft)] text-[var(--accent)]'
              }`}
            >
              {is2D ? '2D' : '3D'}
            </span>
          </div>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            className="min-h-[36px] rounded-lg px-3 text-xs font-semibold text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            Đóng
          </button>
        </div>
      </div>

      <div className="clean-scroll min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
        {children}
      </div>
    </aside>
  );
};
