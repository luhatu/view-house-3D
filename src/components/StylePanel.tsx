import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FolderOpen, RefreshCw, RotateCcw, Search, Sparkles } from 'lucide-react';
import { accentPresets } from '../core/styles';
import { bounds, cut, foot, SOLID } from '../core/plan';
import type {
  ColorOverride,
  Density,
  EffectivePalette,
  InteriorStyle,
  LayoutOption,
  LevelPlan,
  StyleStatus,
  Tone,
  UiPrefs,
} from '../types/app';

interface StylePanelProps {
  styles: InteriorStyle[];
  activeStyle: InteriorStyle;
  palette: EffectivePalette;
  ui: UiPrefs;
  colorOverride?: ColorOverride;
  styleStatus: StyleStatus;
  hasCar: boolean;
  isImportedPlan?: boolean;
  foldOpen: boolean;
  slideOpen: boolean;
  currentLevel: LevelPlan;
  options: LayoutOption[];
  chosenOption: number;
  optionNote: string;
  goal: string;
  onSelectStyle: (id: string) => void;
  onUiChange: (patch: Partial<UiPrefs>) => void;
  onColorChange: (key: keyof ColorOverride, hex: string) => void;
  onResetColors: () => void;
  onToggleFold: () => void;
  onToggleSlide: () => void;
  onImportFiles: (files: FileList) => void;
  onReloadBuiltIn: () => void;
  onResetLibrary: () => void;
  onGoalChange: (goal: string) => void;
  onGenerateOptions: () => void;
  onApplyOption: (idx: number) => void;
  onRestoreOriginal: () => void;
}

const OptionThumb: React.FC<{ lv: LevelPlan; items: LayoutOption['items'] }> = ({ lv, items }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const b = bounds({ ...lv });
    const k = Math.min(96 / Math.max(1, b.x1 - b.x0), 120 / Math.max(1, b.z1 - b.z0));
    c.width = Math.max(40, Math.round((b.x1 - b.x0) * k * 2 + 8));
    c.height = Math.max(40, Math.round((b.z1 - b.z0) * k * 2 + 8));
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(k * 2, 0, 0, k * 2, 4 - b.x0 * k * 2, 4 - b.z0 * k * 2);
    const col: Record<string, string> = {
      bed: '#5b7fa6',
      sofa: '#1b5e4e',
      dining: '#c2782b',
      bar: '#c2782b',
      wardrobe: '#8a6d4f',
      shoecab: '#8a6d4f',
      shelf: '#8a6d4f',
      desk: '#7c5aa8',
      console: '#7c5aa8',
      tvunit: '#333',
      stair: '#d09f68',
    };
    for (const i of items) {
      if (SOLID.has(i.type) || i.type === 'stair') {
        const f = foot(i);
        g.fillStyle = col[i.type] || '#b7b2a8';
        g.fillRect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0);
      }
    }
    g.fillStyle = '#2d3238';
    for (const w of cut(lv.walls, lv.openings)) {
      g.fillRect(w.x0, w.z0, w.x1 - w.x0, w.z1 - w.z0);
    }
  }, [lv, items]);
  return <canvas ref={ref} className="block max-h-[112px] w-full object-contain" />;
};

export const StylePanel: React.FC<StylePanelProps> = ({
  styles,
  activeStyle,
  palette,
  ui,
  colorOverride,
  styleStatus,
  hasCar,
  isImportedPlan,
  foldOpen,
  slideOpen,
  currentLevel,
  options,
  chosenOption,
  optionNote,
  goal,
  onSelectStyle,
  onUiChange,
  onColorChange,
  onResetColors,
  onToggleFold,
  onToggleSlide,
  onImportFiles,
  onReloadBuiltIn,
  onResetLibrary,
  onGoalChange,
  onGenerateOptions,
  onApplyOption,
  onRestoreOriginal,
}) => {
  const [tab, setTab] = useState<'style' | 'layout'>('style');
  const [advOpen, setAdvOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const q = (ui.search || '').trim().toLowerCase();
  const filteredStyles = q
    ? styles.filter((s) => s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q))
    : styles;
  const presets = accentPresets(activeStyle.colors.accent);
  const notes = [...(activeStyle.layout?.notes || []), ...(activeStyle.can_bo_sung || [])];

  return (
    <div className="flex h-full flex-col">
      {/* Sub-tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
        <button
          onClick={() => setTab('style')}
          className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            tab === 'style'
              ? 'bg-white text-[var(--ink)] shadow-xs'
              : 'text-[var(--mute)] hover:text-[var(--ink)]'
          }`}
        >
          Phong cách
        </button>
        <button
          onClick={() => setTab('layout')}
          className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            tab === 'layout'
              ? 'bg-white text-[var(--ink)] shadow-xs'
              : 'text-[var(--mute)] hover:text-[var(--ink)]'
          }`}
        >
          Bố trí đồ
        </button>
      </div>

      {tab === 'style' ? (
        <div className="mt-3 space-y-4">
          {/* Style List */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-[var(--mute)]">Thư viện phong cách</h3>
              <span className="tabular-nums text-[11px] text-[var(--mute)]">{styles.length} mẫu</span>
            </div>

            {styles.length > 8 && (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mute)]" />
                <input
                  type="search"
                  value={ui.search}
                  onChange={(e) => onUiChange({ search: e.target.value })}
                  placeholder="Tìm phong cách…"
                  className="w-full rounded-lg border border-[var(--line)] bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              {filteredStyles.map((s) => {
                const active = s.id === activeStyle.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => onSelectStyle(s.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                        : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <span className="truncate text-[13px] font-medium">{s.name}</span>
                    <span className="flex shrink-0 items-center gap-0.5">
                      {[s.colors.wall, s.colors.wood, s.colors.sofa, s.colors.accent].map((hex, i) => (
                        <i
                          key={i}
                          className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ background: hex }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-2 text-xs leading-relaxed text-[var(--mute)]">{activeStyle.desc}</p>
            {notes.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-[var(--mute)]">
                {notes.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            )}
          </div>

          <hr className="border-[var(--line)]" />

          {/* Quick Controls: Tone / Accent / Density */}
          <div className="space-y-3">
            <div>
              <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">Tông màu</h3>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
                {(
                  [
                    ['light', 'Sáng'],
                    ['mid', 'Vừa'],
                    ['dark', 'Trầm'],
                  ] as [Tone, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => onUiChange({ tone: k })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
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
              <h3 className="text-xs font-semibold text-[var(--mute)]">Màu nhấn</h3>
              <div className="flex items-center gap-2">
                {presets.map((hex, i) => {
                  const isActive = ui.accentIdx === i && !colorOverride?.accent;
                  return (
                    <button
                      key={i}
                      onClick={() => onUiChange({ accentIdx: i })}
                      title={`Màu nhấn ${i + 1}`}
                      aria-label={`Màu nhấn ${i + 1}`}
                      className={`h-7 w-7 rounded-full border transition-transform ${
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
              <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">Mật độ đồ</h3>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-muted)] p-1">
                {(
                  [
                    ['it', 'Ít'],
                    ['vua', 'Vừa'],
                    ['nhieu', 'Đủ'],
                  ] as [Density, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => onUiChange({ density: k })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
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

            {/* Auto-decor toggle */}
            <label className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)] bg-white px-2.5 py-2">
              <div>
                <div className="text-xs font-medium text-[var(--ink)]">Trang trí tự động</div>
                <div className="text-[11px] text-[var(--mute)]">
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
                className="mt-0.5 h-4 w-4 accent-[var(--accent)] disabled:opacity-40"
              />
            </label>

            {/* Car paint swatches when plan includes a car */}
            {hasCar && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-[var(--mute)]">Màu ô tô</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    ['#d6dde5', 'Bạc'],
                    ['#f4f5f7', 'Trắng'],
                    ['#4a5c72', 'Xanh xám'],
                    ['#8c2d2d', 'Đỏ đô'],
                    ['#5e6e58', 'Xanh rêu'],
                    ['#2c3035', 'Đen'],
                  ].map(([hex, label]) => {
                    const active = (ui.carColor || '#d6dde5').toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUiChange({ carColor: hex })}
                        title={label}
                        aria-label={`Màu xe ${label}`}
                        className={`h-6 w-6 rounded-full border transition-transform ${
                          active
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
          </div>

          <hr className="border-[var(--line)]" />

          {/* JSON Library */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-[var(--mute)]">Thư viện JSON</h3>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) onImportFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2 py-2 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="whitespace-nowrap">Nạp phong cách</span>
              </button>
              <button
                onClick={onReloadBuiltIn}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2 py-2 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[var(--mute)]" />
                <span className="whitespace-nowrap">Đọc lại</span>
              </button>
              <button
                onClick={onResetLibrary}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2 py-2 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--mute)]" />
                <span className="whitespace-nowrap">Gốc</span>
              </button>
            </div>
            {styleStatus.message && (
              <p
                className={`mt-2 whitespace-pre-line text-[11px] leading-relaxed ${
                  styleStatus.isError ? 'text-[#b42318]' : 'text-[var(--accent)]'
                }`}
              >
                {styleStatus.message}
              </p>
            )}
          </div>

          {/* Collapsible Advanced */}
          <div className="border-t border-[var(--line)] pt-2">
            <button
              type="button"
              onClick={() => setAdvOpen((v) => !v)}
              className="flex w-full items-center justify-between py-1 text-xs font-semibold text-[var(--mute)] hover:text-[var(--ink)]"
            >
              <span>Nâng cao (màu chi tiết &amp; cửa)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${advOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {advOpen && (
              <div className="mt-2.5 space-y-3">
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
                      className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--ink)]"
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
                  onClick={onResetColors}
                  className="w-full rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  Về màu gốc của phong cách
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={onToggleFold}
                    className="rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                  >
                    {foldOpen ? 'Đóng cửa xếp' : 'Mở cửa xếp'}
                  </button>
                  <button
                    onClick={onToggleSlide}
                    className="rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                  >
                    {slideOpen ? 'Đóng cửa bếp' : 'Mở cửa bếp'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div>
            <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">Mục tiêu sử dụng</h3>
            <select
              value={goal}
              onChange={(e) => onGoalChange(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            >
              <option value="std">Cân bằng</option>
              <option value="open">Thoáng rộng</option>
              <option value="wfh">Làm việc tại nhà</option>
              <option value="storage">Nhiều chỗ cất đồ</option>
              <option value="guest">Hay tiếp khách</option>
            </select>
            <button
              onClick={onGenerateOptions}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {options.length ? 'Tạo thêm phương án' : 'Tạo phương án bố trí'}
            </button>
          </div>

          {options.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {options.map((opt, idx) => (
                <button
                  key={opt.seed}
                  onClick={() => onApplyOption(idx)}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[11px] font-medium transition-colors ${
                    chosenOption === idx
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                      : 'border-[var(--line)] bg-white text-[var(--mute)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  <OptionThumb lv={currentLevel} items={opt.items} />
                  <span>Phương án {idx + 1}</span>
                </button>
              ))}
            </div>
          )}

          {optionNote && (
            <p className="text-xs leading-relaxed text-[var(--mute)]">{optionNote}</p>
          )}

          <button
            onClick={onRestoreOriginal}
            className="w-full rounded-lg border border-[var(--line)] bg-white py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            Về bố trí ban đầu
          </button>
        </div>
      )}
    </div>
  );
};
