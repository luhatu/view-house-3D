import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Layers,
  Plus,
  RotateCw,
  Settings,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { activeIdx, bounds, curLevel, cut, FNAMES, foot, levelsOf, SOLID } from '../core/plan';
import type {
  BgImage,
  EditTool,
  FurnitureItem,
  FurnitureType,
  LayoutOption,
  LevelPlan,
  Plan,
  SelectedEntity,
} from '../types/app';

interface EditPanelProps {
  plan: Plan;
  subMode: 'plan' | 'layout';
  tool: EditTool;
  furnType: FurnitureType;
  selected: SelectedEntity | null;
  bg: BgImage | null;
  bgAlpha: number;
  canUndo: boolean;
  message: string;
  options: LayoutOption[];
  chosenOption: number;
  optionNote: string;
  goal: string;
  hideSubTabs?: boolean;
  onSubModeChange: (sub: 'plan' | 'layout') => void;
  onSelectLevel: (idx: number) => void;
  onAddLevel: () => void;
  onRenameLevel: (name: string) => void;
  onCopyLowerLevel: () => void;
  onDeleteLevel: () => void;
  onToolChange: (tool: EditTool) => void;
  onFurnTypeChange: (ft: FurnitureType) => void;
  onRotateSelected: () => void;
  onFlipDoorHinge?: () => void;
  onFlipDoorSwing?: () => void;
  onCycleStairType: () => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onFloorHeightChange: (h: number) => void;
  onCeilChange: (h: number) => void;
  onUploadBg: (file: File) => void;
  onRotateBg: () => void;
  onBgAlphaChange: (a: number) => void;
  onGoalChange: (goal: string) => void;
  onGenerateOptions: () => void;
  onApplyOption: (idx: number) => void;
  onRestoreOriginal: () => void;
  onDoneTo3D: () => void;
}

const TOOLS: [EditTool, string][] = [
  ['select', 'Chọn/kéo'],
  ['wall', 'Tường'],
  ['column', 'Cột'],
  ['door', 'Cửa đi'],
  ['slidedoor', 'Cửa lùa'],
  ['window', 'Cửa sổ'],
  ['rail', 'Lan can'],
  ['room', 'Phòng'],
  ['stair', 'Thang'],
];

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

export const EditPanel: React.FC<EditPanelProps> = ({
  plan,
  subMode,
  tool,
  furnType,
  selected,
  bg,
  bgAlpha,
  canUndo,
  message,
  options,
  chosenOption,
  optionNote,
  goal,
  hideSubTabs = false,
  onSubModeChange,
  onSelectLevel,
  onAddLevel,
  onRenameLevel,
  onCopyLowerLevel,
  onDeleteLevel,
  onToolChange,
  onFurnTypeChange,
  onRotateSelected,
  onFlipDoorHinge,
  onFlipDoorSwing,
  onCycleStairType,
  onDeleteSelected,
  onUndo,
  onFloorHeightChange,
  onCeilChange,
  onUploadBg,
  onRotateBg,
  onBgAlphaChange,
  onGoalChange,
  onGenerateOptions,
  onApplyOption,
  onRestoreOriginal,
  onDoneTo3D,
}) => {
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const [levelOptsOpen, setLevelOptsOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<{ bg: boolean; struct: boolean; furn: boolean }>({
    bg: false,
    struct: true,
    furn: true,
  });
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  const toggleGroup = (key: 'bg' | 'struct' | 'furn') => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const ls = levelsOf(plan);
  const act = activeIdx(plan);
  const lv = curLevel(plan);
  const selItem =
    selected?.kind === 'items' ? (lv.items[selected.index] as FurnitureItem | undefined) : undefined;
  const isStairSelected = selItem?.type === 'stair';
  const selOpening = selected?.kind === 'openings' ? lv.openings[selected.index] : undefined;
  const isEditableDoor =
    Boolean(selOpening) &&
    (selOpening!.type === 'door' || selOpening!.type === 'slidedoor' || selOpening!.type === 'fold') &&
    selOpening!.kind !== 'rolling';
  const canFlipHinge =
    Boolean(selOpening) &&
    (selOpening!.type === 'door' || selOpening!.type === 'fold') &&
    selOpening!.kind !== 'rolling';

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Pinned Top Primary Action: Xong, về 3D */}
      <div className="shrink-0 space-y-2 border-b border-[var(--line)] pb-2.5">
        <button
          type="button"
          onClick={onDoneTo3D}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] md:min-h-[40px]"
        >
          <CheckCircle2 className="h-4 w-4" /> Xong, về 3D
        </button>

        {/* Sub-tabs merging Sửa mặt bằng (2D) & Bố trí đồ (3D auto-layout) */}
        {!hideSubTabs && (
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[var(--surface-muted)] p-1">
            <button
              type="button"
              onClick={() => onSubModeChange('plan')}
              className={`min-h-[44px] whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors md:min-h-[34px] ${
                subMode === 'plan'
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              Sửa mặt bằng
            </button>
            <button
              type="button"
              onClick={() => onSubModeChange('layout')}
              className={`min-h-[44px] whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors md:min-h-[34px] ${
                subMode === 'layout'
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              Bố trí đồ
            </button>
          </div>
        )}
      </div>

      {/* Scrollable body */}
      {subMode === 'plan' ? (
        <div className="clean-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
          {/* Quick Edit Toolbar */}
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--line)] bg-white p-2">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40 md:min-h-[34px]"
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" /> Hoàn tác
            </button>
            <button
              type="button"
              onClick={onRotateSelected}
              disabled={selected?.kind !== 'items'}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40 md:min-h-[34px]"
            >
              <RotateCw className="h-3.5 w-3.5 shrink-0" /> Xoay 90°
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              disabled={!selected}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-1.5 py-1.5 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40 md:min-h-[34px]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" /> Xóa
            </button>
          </div>

          {isEditableDoor && selOpening && (onFlipDoorHinge || onFlipDoorSwing) && (
            <div className="space-y-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/50 p-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--accent)]">
                  {selOpening.id ? `Cửa ${selOpening.id}` : 'Cửa đang chọn'}
                </span>
                <span className="tabular-nums text-[var(--mute)]">
                  {[selOpening.hinge, selOpening.opensTo].filter(Boolean).join(' → ') || 'mặc định'}
                </span>
              </div>
              <div className={`grid gap-2 ${canFlipHinge ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {canFlipHinge && onFlipDoorHinge && (
                  <button
                    type="button"
                    onClick={onFlipDoorHinge}
                    className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] md:min-h-[34px]"
                  >
                    Đổi đầu bản lề
                  </button>
                )}
                {onFlipDoorSwing && (
                  <button
                    type="button"
                    onClick={onFlipDoorSwing}
                    className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] md:min-h-[34px]"
                  >
                    Đổi hướng mở
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Compact 1-row Level Selector */}
          <div className="rounded-xl border border-[var(--line)] bg-white p-2.5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <select
                value={act}
                onChange={(e) => onSelectLevel(Number(e.target.value))}
                aria-label="Chọn tầng"
                className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[13px] font-semibold outline-none focus:border-[var(--accent)] md:min-h-[34px]"
              >
                {ls.map((l, i) => (
                  <option key={i} value={i}>
                    {l.name || `Tầng ${i + 1}`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onAddLevel}
                title="Thêm tầng"
                aria-label="Thêm tầng"
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] md:h-[34px] md:w-[34px]"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLevelOptsOpen((v) => !v)}
                title="Tùy chọn tầng"
                aria-label="Tùy chọn tầng"
                aria-expanded={levelOptsOpen}
                className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border transition-colors md:h-[34px] md:w-[34px] ${
                  levelOptsOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>

            {levelOptsOpen && (
              <div className="mt-2 space-y-2 border-t border-[var(--line)] pt-2">
                {renaming ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (renameVal.trim()) onRenameLevel(renameVal.trim());
                      setRenaming(false);
                    }}
                  >
                    <input
                      type="text"
                      value={renameVal}
                      onChange={(e) => setRenameVal(e.target.value)}
                      autoFocus
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--accent)] px-2.5 py-1 text-[13px] outline-none md:min-h-[34px]"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-white md:min-h-[34px]"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenaming(false)}
                      className="min-h-[44px] rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium md:min-h-[34px]"
                    >
                      Hủy
                    </button>
                  </form>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenameVal(lv.name || `Tầng ${act + 1}`);
                        setRenaming(true);
                      }}
                      className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white py-1 text-xs font-medium hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                    >
                      Đổi tên
                    </button>
                    <button
                      type="button"
                      onClick={onCopyLowerLevel}
                      disabled={act === 0}
                      className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white py-1 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40 md:min-h-[34px]"
                    >
                      Chép dưới
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteLevel}
                      disabled={ls.length <= 1}
                      className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white py-1 text-xs font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40 md:min-h-[34px]"
                    >
                      Xóa tầng
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-[var(--mute)]">
                    Cao tầng (m)
                    <input
                      type="number"
                      min={2.4}
                      max={6}
                      step={0.05}
                      value={lv.floorHeight ?? +(lv.ceil + 0.15).toFixed(2)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (v >= 2.4 && v <= 6) onFloorHeightChange(v);
                      }}
                      className="tabular-nums mt-1 min-h-[44px] w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-right text-[13px] font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] md:min-h-[34px]"
                    />
                  </label>
                  <label className="block text-xs text-[var(--mute)]">
                    Cao trần (m)
                    <input
                      type="number"
                      min={2.2}
                      max={5.5}
                      step={0.05}
                      value={lv.ceil || 3}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (v >= 2.2 && v <= 5.5) onCeilChange(v);
                      }}
                      className="tabular-nums mt-1 min-h-[44px] w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-right text-[13px] font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] md:min-h-[34px]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Group 1: Vẽ cấu kiện */}
          <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
            <button
              type="button"
              onClick={() => toggleGroup('struct')}
              aria-expanded={openGroups.struct}
              className="flex min-h-[40px] w-full items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60"
            >
              <span>Vẽ cấu kiện</span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--mute)] transition-transform ${
                  openGroups.struct ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openGroups.struct && (
              <div className="space-y-2 border-t border-[var(--line)] p-2.5">
                <div className="flex flex-wrap gap-2">
                  {TOOLS.map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onToolChange(k)}
                      className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors md:min-h-[34px] ${
                        tool === k
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {isStairSelected && (
                  <button
                    type="button"
                    onClick={onCycleStairType}
                    className="min-h-[44px] w-full rounded-lg border border-[#a85f1c]/40 bg-[#fdf3e7] py-1.5 text-xs font-medium text-[#8a4b10] hover:bg-[#fae8d0] md:min-h-[36px]"
                  >
                    Đổi kiểu thang (hiện tại:{' '}
                    {selItem?.dir === 'l' ? 'Chữ L' : selItem?.dir === 'u' ? 'Chữ U' : 'Thẳng'})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Group 2: Đặt / xoay / xóa đồ */}
          <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
            <button
              type="button"
              onClick={() => toggleGroup('furn')}
              aria-expanded={openGroups.furn}
              className="flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60 md:min-h-[38px]"
            >
              <span>Đặt / xoay / xóa đồ</span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--mute)] transition-transform ${
                  openGroups.furn ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openGroups.furn && (
              <div className="space-y-2 border-t border-[var(--line)] p-2.5">
                <div className="flex gap-2">
                  <select
                    value={furnType}
                    onChange={(e) => onFurnTypeChange(e.target.value as FurnitureType)}
                    className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--accent)] md:min-h-[36px]"
                  >
                    {(Object.entries(FNAMES) as [FurnitureType, [string, number, number]][]).map(
                      ([k, [lbl]]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ),
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => onToolChange('furn')}
                    className={`min-h-[44px] whitespace-nowrap rounded-lg border px-3.5 py-1.5 text-xs font-semibold md:min-h-[36px] ${
                      tool === 'furn'
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--line)] bg-white hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    Đặt
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-[var(--mute)]">
                  Chọn món đồ rồi bấm lên mặt bằng để đặt. Phím R xoay 90°, Delete xóa.
                </p>
              </div>
            )}
          </div>

          {/* Group 3: Bản vẽ nền */}
          <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
            <button
              type="button"
              onClick={() => toggleGroup('bg')}
              aria-expanded={openGroups.bg}
              className="flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60 md:min-h-[38px]"
            >
              <span>Bản vẽ nền &amp; tỷ lệ</span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--mute)] transition-transform ${
                  openGroups.bg ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openGroups.bg && (
              <div className="space-y-2 border-t border-[var(--line)] p-2.5">
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadBg(f);
                    e.target.value = '';
                  }}
                />
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    Tải ảnh
                  </button>
                  <button
                    type="button"
                    onClick={() => onToolChange('scale')}
                    className={`min-h-[44px] rounded-lg border py-1.5 text-xs font-medium transition-colors md:min-h-[34px] ${
                      tool === 'scale'
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--line)] bg-white hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    Đặt tỷ lệ
                  </button>
                  <button
                    type="button"
                    onClick={onRotateBg}
                    disabled={!bg}
                    className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40 md:min-h-[34px]"
                  >
                    <RotateCw className="h-3.5 w-3.5 shrink-0" /> Xoay
                  </button>
                </div>
                {bg && (
                  <label className="flex items-center gap-2 text-xs text-[var(--mute)]">
                    <span className="whitespace-nowrap">Độ mờ</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={bgAlpha}
                      onChange={(e) => onBgAlphaChange(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="tabular-nums w-9 text-right">
                      {Math.round(bgAlpha * 100)}%
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>

          {message && (
            <p className="rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-[13px] leading-relaxed text-[var(--accent)]">
              {message}
            </p>
          )}
        </div>
      ) : (
        <div className="clean-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
          <div>
            <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">Mục tiêu sử dụng</h3>
            <select
              value={goal}
              onChange={(e) => onGoalChange(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-[13px] font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)] md:min-h-[38px]"
            >
              <option value="std">Cân bằng</option>
              <option value="open">Thoáng rộng</option>
              <option value="wfh">Làm việc tại nhà</option>
              <option value="storage">Nhiều chỗ cất đồ</option>
              <option value="guest">Hay tiếp khách</option>
            </select>
            <button
              type="button"
              onClick={onGenerateOptions}
              className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[var(--accent-hover)] md:min-h-[40px]"
            >
              <Sparkles className="h-4 w-4" />
              {options.length ? 'Tạo thêm phương án' : 'Tạo phương án bố trí'}
            </button>
          </div>

          {options.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {options.map((opt, idx) => (
                <button
                  key={opt.seed}
                  type="button"
                  onClick={() => onApplyOption(idx)}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-medium transition-colors ${
                    chosenOption === idx
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                      : 'border-[var(--line)] bg-white text-[var(--mute)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  <OptionThumb lv={lv} items={opt.items} />
                  <span>Phương án {idx + 1}</span>
                </button>
              ))}
            </div>
          )}

          {optionNote && (
            <p className="text-[13px] leading-relaxed text-[var(--mute)]">{optionNote}</p>
          )}

          <button
            type="button"
            onClick={onRestoreOriginal}
            className="min-h-[44px] w-full rounded-lg border border-[var(--line)] bg-white py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[36px]"
          >
            Về bố trí ban đầu
          </button>
        </div>
      )}
    </div>
  );
};
