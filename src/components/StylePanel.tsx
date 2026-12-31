import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FolderOpen, RefreshCw, RotateCcw } from 'lucide-react';
import { accentPresets, computeEffectivePalette } from '../core/styles';
import type {
  ColorOverride,
  Density,
  EffectivePalette,
  InteriorStyle,
  StyleStatus,
  Tone,
  UiPrefs,
} from '../types/app';

const STYLE_GROUPS: { id: string; title: string; ids: string[] }[] = [
  { id: 'bright', title: 'Tươi sáng', ids: ['scandi', 'dia-trung-hai', 'nhiet-doi', 'pastel'] },
  { id: 'soft', title: 'Nhẹ nhàng', ids: ['japandi', 'wabi', 'modern'] },
  { id: 'bold', title: 'Cá tính và trầm', ids: ['indochine', 'mid-century', 'industrial', 'hien-dai-am-lam-song'] },
];

interface StylePanelProps {
  styles: InteriorStyle[];
  activeStyle: InteriorStyle;
  palette: EffectivePalette;
  ui: UiPrefs;
  colorOverride?: ColorOverride;
  hasCar: boolean;
  isImportedPlan?: boolean;
  night?: boolean;
  planKey?: string;
  styleStatus: StyleStatus;
  onSelectStyle: (id: string) => void;
  onUiChange: (patch: Partial<UiPrefs>) => void;
  onColorChange: (key: keyof ColorOverride, hex: string) => void;
  onResetColors: () => void;
  onImportStyleFiles: (files: FileList) => void;
  onReloadBuiltIn: () => void;
  onResetLibrary: () => void;
  onCaptureSnapshot?: (
    pal: EffectivePalette,
    area?: 'living' | 'kitchen',
    width?: number,
    height?: number,
  ) => string | null;
}

export const StylePanel: React.FC<StylePanelProps> = ({
  styles,
  activeStyle,
  palette,
  ui,
  colorOverride,
  hasCar,
  isImportedPlan,
  night = false,
  planKey = '',
  styleStatus,
  onSelectStyle,
  onUiChange,
  onColorChange,
  onResetColors,
  onImportStyleFiles,
  onReloadBuiltIn,
  onResetLibrary,
  onCaptureSnapshot,
}) => {
  // Always collapsed by default as requested
  const [tuneOpen, setTuneOpen] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const styleFileRef = useRef<HTMLInputElement | null>(null);
  const cachePrefix = `${planKey}|${ui.tone}|${ui.spaceSaving ? 1 : 0}|${night ? 1 : 0}`;

  // Lazily generate one same-angle thumbnail per frame so UI stays responsive
  useEffect(() => {
    if (!onCaptureSnapshot) return;
    let cancelled = false;
    let timerId = 0;
    const queue = styles.filter((s) => !thumbs[`${cachePrefix}|${s.id}`]);
    if (!queue.length) return;

    const step = (idx: number) => {
      if (cancelled || idx >= queue.length) return;
      const st = queue[idx];
      const key = `${cachePrefix}|${st.id}`;
      const pal = computeEffectivePalette(st, { ...ui, accentIdx: 0 });
      const url = onCaptureSnapshot(pal, 'living', 360, 180);
      if (url && !cancelled) {
        setThumbs((prev) => (prev[key] === url ? prev : { ...prev, [key]: url }));
      }
      if (!cancelled && idx + 1 < queue.length) {
        timerId = window.setTimeout(() => step(idx + 1), 36);
      }
    };
    timerId = window.setTimeout(() => step(0), 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styles, cachePrefix, onCaptureSnapshot, ui.tone, ui.spaceSaving, night]);

  const groupedSections = useMemo(() => {
    const used = new Set<string>();
    const sections = STYLE_GROUPS.map((grp) => {
      const items = grp.ids
        .map((id) => styles.find((s) => s.id === id))
        .filter((x): x is InteriorStyle => Boolean(x));
      items.forEach((it) => used.add(it.id));
      return { id: grp.id, title: grp.title, items };
    }).filter((sec) => sec.items.length > 0);
    const others = styles.filter((s) => !used.has(s.id));
    if (others.length) sections.push({ id: 'other', title: 'Phong cách khác', items: others });
    return sections;
  }, [styles]);

  const presets = accentPresets(activeStyle.colors.accent);
  const notes = [...(activeStyle.layout?.notes || []), ...(activeStyle.can_bo_sung || [])];

  const tuningBlock = (
    <div className="space-y-3 pb-1.5">
      <div>
        <h4 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">
          Tông màu
        </h4>
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--surface-muted)] p-1">
          {(
            [
              ['light', 'Sáng'],
              ['mid', 'Vừa'],
              ['dark', 'Trầm'],
            ] as [Tone, string][]
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => onUiChange({ tone: k })}
              className={`min-h-[44px] rounded-md text-xs font-medium transition-colors md:min-h-[34px] ${
                ui.tone === k
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h4 className="text-xs font-semibold text-[var(--mute)]">
          Màu nhấn
        </h4>
        <div className="flex items-center gap-2">
          {presets.map((hex, i) => {
            const isActive = ui.accentIdx === i && !colorOverride?.accent;
            return (
              <button
                key={i}
                type="button"
                onClick={() => onUiChange({ accentIdx: i })}
                title={`Màu nhấn ${i + 1}`}
                aria-label={`Màu nhấn ${i + 1}`}
                className={`h-8 w-8 rounded-full border transition-transform md:h-7 md:w-7 ${
                  isActive
                    ? 'scale-105 border-[var(--ink)] ring-2 ring-white ring-inset'
                    : 'border-black/20 hover:scale-105'
                }`}
                style={{ background: hex }}
              />
            );
          })}
        </div>
      </div>

      <div>
        <h4 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">
          Mật độ đồ
        </h4>
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--surface-muted)] p-1">
          {(
            [
              ['it', 'Ít'],
              ['vua', 'Vừa'],
              ['nhieu', 'Đủ'],
            ] as [Density, string][]
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => onUiChange({ density: k })}
              className={`min-h-[44px] rounded-md text-xs font-medium transition-colors md:min-h-[34px] ${
                ui.density === k
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)] bg-white px-2.5 py-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--ink)]">Trang trí tự động</div>
          <div className="text-xs text-[var(--mute)]">
            {isImportedPlan
              ? 'Tắt tự động cho bản vẽ JSON nhập vào'
              : 'Thêm cây xanh/vách lá tránh cửa ≥ 0,9 m'}
          </div>
        </div>
        <input
          type="checkbox"
          checked={Boolean(ui.autoDecor && !isImportedPlan)}
          disabled={Boolean(isImportedPlan)}
          onChange={(e) => onUiChange({ autoDecor: e.target.checked })}
          className="mt-0.5 h-5 w-5 accent-[var(--accent)] disabled:opacity-40 md:h-4 md:w-4"
        />
      </label>

      <label className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)] bg-white px-2.5 py-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--ink)]">Tiết kiệm diện tích</div>
          <div className="text-xs text-[var(--mute)]">
            Giường gấp âm tủ, kệ đèn LED, sofa giường
          </div>
        </div>
        <input
          type="checkbox"
          checked={Boolean(ui.spaceSaving)}
          onChange={(e) => onUiChange({ spaceSaving: e.target.checked })}
          className="mt-0.5 h-5 w-5 accent-[var(--accent)] md:h-4 md:w-4"
        />
      </label>

      {hasCar && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-[var(--mute)]">Màu ô tô</h4>
          <div className="flex flex-wrap items-center gap-2">
            {[
              ['#d6dde5', 'Bạc'],
              ['#f4f5f7', 'Trắng'],
              ['#4a5c72', 'Xanh xám'],
              ['#8c2d2d', 'Đỏ đô'],
              ['#5e6e58', 'Xanh rêu'],
              ['#2c3035', 'Đen'],
            ].map(([hex, label]) => {
              const activeCar = (ui.carColor || '#d6dde5').toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUiChange({ carColor: hex })}
                  title={label}
                  aria-label={`Màu xe ${label}`}
                  className={`h-7 w-7 rounded-full border transition-transform md:h-6 md:w-6 ${
                    activeCar
                      ? 'scale-105 border-[var(--ink)] ring-2 ring-white ring-inset'
                      : 'border-black/20 hover:scale-105'
                  }`}
                  style={{ background: hex }}
                />
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['wall', 'Tường', palette.wall],
            ['wood', 'Gỗ', palette.wood],
            ['sofa', 'Vải', palette.sofa],
            ['accent', 'Nhấn', palette.acc],
          ] as [keyof ColorOverride, string, string][]
        ).map(([k, lbl, val]) => (
          <label
            key={k}
            className="flex min-h-[44px] items-center justify-between rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--ink)] md:min-h-[36px]"
          >
            <span>{lbl}</span>
            <input
              type="color"
              value={val}
              onChange={(e) => onColorChange(k, e.target.value)}
            />
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={onResetColors}
        className="min-h-[44px] w-full rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[36px]"
      >
        Về màu gốc của phong cách
      </button>
    </div>
  );

  return (
    <div className="space-y-2.5 md:space-y-3">
      <div className="hidden items-baseline justify-between gap-2 md:flex">
        <h3 className="text-xs font-semibold text-[var(--mute)]">Thư viện phong cách</h3>
        <span className="tabular-nums text-xs font-semibold text-[var(--mute)]">
          {styles.length} mẫu
        </span>
      </div>

      {/* Mobile: Single horizontal swipeable row so 3D house stays clearly visible above */}
      <div className="md:hidden">
        <div className="-mx-3.5 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3.5 pb-1.5">
          {styles.map((s) => {
            const active = s.id === activeStyle.id;
            const thumbUrl = thumbs[`${cachePrefix}|${s.id}`];
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectStyle(s.id)}
                className={`flex w-[138px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]/40'
                    : 'border-[var(--line)] bg-white'
                }`}
              >
                <div className="relative h-[74px] w-full overflow-hidden bg-[var(--surface-muted)]">
                  {thumbUrl ? (
                    <img src={thumbUrl} alt={s.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <div className="flex h-3 w-16 overflow-hidden rounded-full border border-black/10">
                        <span className="flex-1" style={{ background: s.colors.wall }} />
                        <span className="flex-1" style={{ background: s.colors.floor }} />
                        <span className="flex-1" style={{ background: s.colors.sofa }} />
                        <span className="flex-1" style={{ background: s.colors.accent }} />
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-1 px-2 py-1.5">
                  <div className="truncate text-xs font-semibold text-[var(--ink)]">{s.name}</div>
                  <div className="flex items-center gap-0.5">
                    {[s.colors.wall, s.colors.wood, s.colors.sofa, s.colors.accent].map((hex, i) => (
                      <i
                        key={i}
                        className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                        style={{ background: hex }}
                      />
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-2 rounded-xl border border-[var(--line)] bg-white px-2.5 py-1">
          <button
            type="button"
            onClick={() => setTuneOpen((v) => !v)}
            aria-expanded={tuneOpen}
            className="flex min-h-[44px] w-full items-center justify-between text-xs font-semibold text-[var(--ink)]"
          >
            <span>Tinh chỉnh màu &amp; đồ ({activeStyle.name})</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--mute)] transition-transform ${
                tuneOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {tuneOpen && <div className="mt-1.5">{tuningBlock}</div>}
        </div>
      </div>

      {/* Desktop: 1-column list with large preview images; tuning block lives directly under selected style */}
      <div className="hidden space-y-3 md:block">
        {groupedSections.map((sec) => (
          <div key={sec.id}>
            <div className="mb-1.5 text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
              {sec.title}
            </div>
            <div className="grid grid-cols-1 gap-2">
              {sec.items.map((s) => {
                const active = s.id === activeStyle.id;
                const thumbUrl = thumbs[`${cachePrefix}|${s.id}`];
                return (
                  <div
                    key={s.id}
                    className={`overflow-hidden rounded-xl border transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]/30'
                        : 'border-[var(--line)] bg-white hover:border-[var(--accent)]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectStyle(s.id)}
                      className="group flex w-full flex-col text-left"
                    >
                      <div className="relative aspect-[16/9] max-h-[156px] w-full overflow-hidden bg-[var(--surface-muted)]">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={s.name}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                            <div className="flex h-3 w-20 overflow-hidden rounded-full border border-black/10">
                              <span className="flex-1" style={{ background: s.colors.wall }} />
                              <span className="flex-1" style={{ background: s.colors.floor }} />
                              <span className="flex-1" style={{ background: s.colors.sofa }} />
                              <span className="flex-1" style={{ background: s.colors.accent }} />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="space-y-0.5 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-[var(--ink)]">
                            {s.name}
                          </span>
                          <span className="flex shrink-0 items-center gap-0.5">
                            {[s.colors.wall, s.colors.wood, s.colors.sofa, s.colors.accent].map(
                              (hex, i) => (
                                <i
                                  key={i}
                                  className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                                  style={{ background: hex }}
                                />
                              ),
                            )}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-xs leading-snug text-[var(--mute)]">
                          {s.desc}
                        </p>
                      </div>
                    </button>

                    {/* Collapsed-by-default color & furniture tuning block directly below selected style */}
                    {active && (
                      <div className="border-t border-[var(--accent)]/20 bg-white/90 px-2.5 py-1.5">
                        {notes.length > 0 && (
                          <ul className="mb-1.5 list-disc space-y-0.5 rounded-lg bg-[var(--surface-muted)]/60 py-1.5 pr-2 pl-5 text-xs leading-relaxed text-[var(--mute)]">
                            {notes.map((n, idx) => (
                              <li key={idx}>{n}</li>
                            ))}
                          </ul>
                        )}

                        <button
                          type="button"
                          onClick={() => setTuneOpen((v) => !v)}
                          aria-expanded={tuneOpen}
                          className="flex min-h-[36px] w-full items-center justify-between py-1 text-xs font-semibold text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          <span>Tinh chỉnh màu &amp; đồ</span>
                          <ChevronDown
                            className={`h-4 w-4 text-[var(--mute)] transition-transform ${
                              tuneOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {tuneOpen && <div className="mt-1.5">{tuningBlock}</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Style Library JSON Load / Reload / Reset */}
      <div className="border-t border-[var(--line)] pt-3">
        <input
          ref={styleFileRef}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) onImportStyleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="mb-2 text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
          Nguồn phong cách (JSON)
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => styleFileRef.current?.click()}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[44px]"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="whitespace-nowrap">Nạp JSON</span>
          </button>
          <button
            type="button"
            onClick={onReloadBuiltIn}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[44px]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[var(--mute)]" />
            <span className="whitespace-nowrap">Đọc lại</span>
          </button>
          <button
            type="button"
            onClick={onResetLibrary}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[44px]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--mute)]" />
            <span className="whitespace-nowrap">Gốc</span>
          </button>
        </div>
        {styleStatus.message && (
          <p
            className={`mt-2 whitespace-pre-line text-xs leading-relaxed ${
              styleStatus.isError ? 'text-[#b42318]' : 'text-[var(--accent)]'
            }`}
          >
            {styleStatus.message}
          </p>
        )}
      </div>
    </div>
  );
};
