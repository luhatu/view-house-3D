import React, { useEffect, useMemo, useState } from 'react';
import { Check, Columns2, X } from 'lucide-react';
import { computeEffectivePalette } from '../core/styles';
import type { EffectivePalette, InteriorStyle, UiPrefs } from '../types/app';

const FLOOR_LABEL: Record<string, string> = {
  go_thang: 'Gỗ thẳng',
  go_xuong_ca: 'Gỗ xương cá',
  gach_lon: 'Gạch khổ lớn',
  da: 'Đá tự nhiên',
  be_tong: 'Bê tông',
  gach_bong: 'Gạch bông',
  dat_nung: 'Gạch đất nung',
};

const WALL_LABEL: Record<string, string> = {
  son_phang: 'Sơn phẳng',
  son_hieu_ung: 'Vữa / sơn hiệu ứng',
  op_go: 'Lam sóng gỗ',
  giay_dan: 'Giấy dán lá',
  gach_tran: 'Gạch trần',
};

const SOFA_LABEL: Record<string, string> = {
  chan_go: 'Chân gỗ thon',
  khung_go_thap: 'Khung gỗ thấp',
  vuong: 'Khối vuông',
  khung_go_may: 'Khung gỗ, lưng mây',
  module_huu_co: 'Module bo không đều',
  xay_be: 'Xây bệ vôi trắng',
  khung_may: 'Khung mây',
  chan_xien: 'Chân côn xiên',
  da_khung_thep: 'Da bò khung thép',
  bo_tron: 'Bo tròn mềm',
  module_thap: 'Module thấp rộng',
};

interface StyleCompareModalProps {
  open: boolean;
  styles: InteriorStyle[];
  activeStyleId: string;
  ui: UiPrefs;
  night: boolean;
  captureSnapshot: (
    pal: EffectivePalette,
    area: 'living' | 'kitchen',
    width: number,
    height: number,
  ) => string | null;
  onSelectStyle: (id: string) => void;
  onClose: () => void;
}

export const StyleCompareModal: React.FC<StyleCompareModalProps> = ({
  open,
  styles,
  activeStyleId,
  ui,
  night,
  captureSnapshot,
  onSelectStyle,
  onClose,
}) => {
  const [leftId, setLeftId] = useState(activeStyleId);
  const [rightId, setRightId] = useState(
    styles.find((s) => s.id !== activeStyleId)?.id || activeStyleId,
  );
  const [area, setArea] = useState<'living' | 'kitchen'>('living');
  const [leftImg, setLeftImg] = useState<string | null>(null);
  const [rightImg, setRightImg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLeftId(activeStyleId);
    setRightId((prev) =>
      prev && prev !== activeStyleId && styles.some((s) => s.id === prev)
        ? prev
        : styles.find((s) => s.id !== activeStyleId)?.id || activeStyleId,
    );
  }, [open, activeStyleId, styles]);

  const leftStyle = useMemo(
    () => styles.find((s) => s.id === leftId) || styles[0],
    [styles, leftId],
  );
  const rightStyle = useMemo(
    () => styles.find((s) => s.id === rightId) || styles[1] || styles[0],
    [styles, rightId],
  );

  useEffect(() => {
    if (!open || !leftStyle || !rightStyle) return;
    setLeftImg(null);
    setRightImg(null);
    let cancelled = false;
    const t1 = window.setTimeout(() => {
      if (cancelled) return;
      const palL = computeEffectivePalette(leftStyle, { ...ui, accentIdx: 0 });
      setLeftImg(captureSnapshot(palL, area, 640, 400));
    }, 20);
    const t2 = window.setTimeout(() => {
      if (cancelled) return;
      const palR = computeEffectivePalette(rightStyle, { ...ui, accentIdx: 0 });
      setRightImg(captureSnapshot(palR, area, 640, 400));
    }, 65);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [open, leftStyle, rightStyle, area, ui, night, captureSnapshot]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !leftStyle || !rightStyle) return null;

  const renderSide = (
    sideStyle: InteriorStyle,
    otherId: string,
    img: string | null,
    onChangeId: (id: string) => void,
  ) => {
    const isActive = sideStyle.id === activeStyleId;
    return (
      <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2">
          <select
            value={sideStyle.id}
            onChange={(e) => onChangeId(e.target.value)}
            aria-label="Chọn phong cách so sánh"
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          >
            {styles.map((s) => (
              <option key={s.id} value={s.id} disabled={s.id === otherId && styles.length > 1}>
                {s.name}
              </option>
            ))}
          </select>
          <span className="flex shrink-0 items-center gap-0.5">
            {[sideStyle.colors.wall, sideStyle.colors.floor, sideStyle.colors.sofa, sideStyle.colors.accent].map(
              (hex, i) => (
                <i
                  key={i}
                  className="inline-block h-3 w-3 rounded-full border border-black/15"
                  style={{ background: hex }}
                />
              ),
            )}
          </span>
        </div>

        <div className="relative aspect-[16/10] w-full bg-[var(--surface-muted)]">
          {img ? (
            <img
              src={img}
              alt={`${sideStyle.name} - ${area === 'living' ? 'Phòng khách' : 'Bếp'}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-[var(--mute)]">
              <div className="flex h-4 w-24 overflow-hidden rounded-full border border-black/10">
                <span className="flex-1" style={{ background: sideStyle.colors.wall }} />
                <span className="flex-1" style={{ background: sideStyle.colors.floor }} />
                <span className="flex-1" style={{ background: sideStyle.colors.sofa }} />
                <span className="flex-1" style={{ background: sideStyle.colors.accent }} />
              </div>
              <span>Đang dựng góc nhìn…</span>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
          <div>
            <h4 className="text-sm font-semibold text-[var(--ink)]">{sideStyle.name}</h4>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--mute)]">{sideStyle.desc}</p>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[var(--mute)]">
              <div>
                Tường: <span className="font-medium text-[var(--ink)]">{WALL_LABEL[sideStyle.materials.wall] || sideStyle.materials.wall}</span>
              </div>
              <div>
                Sàn: <span className="font-medium text-[var(--ink)]">{FLOOR_LABEL[sideStyle.materials.floor] || sideStyle.materials.floor}</span>
              </div>
              <div className="col-span-2">
                Sofa: <span className="font-medium text-[var(--ink)]">{SOFA_LABEL[sideStyle.furniture.sofa] || sideStyle.furniture.sofa}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectStyle(sideStyle.id);
              onClose();
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              isActive
                ? 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
            }`}
          >
            {isActive ? (
              <>
                <Check className="h-3.5 w-3.5" /> Đang áp dụng
              </>
            ) : (
              'Áp dụng phong cách này'
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-white px-4 py-3">
          <div className="flex items-center gap-2">
            <Columns2 className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-sm font-bold text-[var(--ink)]">
              So sánh 2 phong cách (cùng góc nhìn)
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-[var(--surface-muted)] p-0.5">
              <button
                type="button"
                onClick={() => setArea('living')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  area === 'living' ? 'bg-white text-[var(--ink)] shadow-xs' : 'text-[var(--mute)]'
                }`}
              >
                Phòng khách
              </button>
              <button
                type="button"
                onClick={() => setArea('kitchen')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  area === 'kitchen' ? 'bg-white text-[var(--ink)] shadow-xs' : 'text-[var(--mute)]'
                }`}
              >
                Bếp
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng so sánh"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="clean-scroll grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:p-4 md:grid-cols-2">
          {renderSide(leftStyle, rightId, leftImg, setLeftId)}
          {renderSide(rightStyle, leftId, rightImg, setRightId)}
        </div>
      </div>
    </div>
  );
};
