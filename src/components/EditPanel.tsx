import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Layers,
  Plus,
  RotateCw,
  Settings,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { activeIdx, curLevel, FNAMES, levelsOf } from '../core/plan';
import type {
  BgImage,
  EditTool,
  FurnitureItem,
  FurnitureType,
  Plan,
  SelectedEntity,
} from '../types/app';

interface EditPanelProps {
  plan: Plan;
  tool: EditTool;
  furnType: FurnitureType;
  selected: SelectedEntity | null;
  bg: BgImage | null;
  bgAlpha: number;
  canUndo: boolean;
  message: string;
  onSelectLevel: (idx: number) => void;
  onAddLevel: () => void;
  onRenameLevel: (name: string) => void;
  onCopyLowerLevel: () => void;
  onDeleteLevel: () => void;
  onToolChange: (tool: EditTool) => void;
  onFurnTypeChange: (ft: FurnitureType) => void;
  onRotateSelected: () => void;
  onCycleStairType: () => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onFloorHeightChange: (h: number) => void;
  onCeilChange: (h: number) => void;
  onUploadBg: (file: File) => void;
  onRotateBg: () => void;
  onBgAlphaChange: (a: number) => void;
  onConfirmAndBuild3D: () => void;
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

export const EditPanel: React.FC<EditPanelProps> = ({
  plan,
  tool,
  furnType,
  selected,
  bg,
  bgAlpha,
  canUndo,
  message,
  onSelectLevel,
  onAddLevel,
  onRenameLevel,
  onCopyLowerLevel,
  onDeleteLevel,
  onToolChange,
  onFurnTypeChange,
  onRotateSelected,
  onCycleStairType,
  onDeleteSelected,
  onUndo,
  onFloorHeightChange,
  onCeilChange,
  onUploadBg,
  onRotateBg,
  onBgAlphaChange,
  onConfirmAndBuild3D,
}) => {
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const [levelOptsOpen, setLevelOptsOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<{ bg: boolean; struct: boolean; furn: boolean }>({
    bg: false,
    struct: true,
    furn: false,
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

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Scrollable controls area */}
      <div className="clean-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {/* Pinned Quick Edit Toolbar */}
        <div className="sticky top-0 z-10 grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-2xs">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3 w-3" /> Hoàn tác
          </button>
          <button
            type="button"
            onClick={onRotateSelected}
            disabled={selected?.kind !== 'items'}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <RotateCw className="h-3 w-3" /> Xoay 90°
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!selected}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" /> Xóa
          </button>
        </div>

        {/* Compact 1-row Level Selector */}
        <div className="rounded-xl border border-[var(--line)] bg-white p-2.5">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <select
              value={act}
              onChange={(e) => onSelectLevel(Number(e.target.value))}
              aria-label="Chọn tầng"
              className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--accent)]"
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
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLevelOptsOpen((v) => !v)}
              title="Tùy chọn tầng"
              aria-label="Tùy chọn tầng"
              aria-expanded={levelOptsOpen}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                levelOptsOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>

          {levelOptsOpen && (
            <div className="mt-2 space-y-2 border-t border-[var(--line)] pt-2">
              {renaming ? (
                <form
                  className="flex gap-1.5"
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
                    className="min-w-0 flex-1 rounded-lg border border-[var(--accent)] px-2 py-1 text-xs outline-none"
                  />
                  <button type="submit" className="rounded-lg bg-[var(--accent)] px-2 py-1 text-xs text-white">
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(false)}
                    className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs"
                  >
                    Hủy
                  </button>
                </form>
              ) : (
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameVal(lv.name || `Tầng ${act + 1}`);
                      setRenaming(true);
                    }}
                    className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
                  >
                    Đổi tên
                  </button>
                  <button
                    type="button"
                    onClick={onCopyLowerLevel}
                    disabled={act === 0}
                    className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
                  >
                    Chép dưới
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteLevel}
                    disabled={ls.length <= 1}
                    className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
                  >
                    Xóa tầng
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block text-[11px] text-[var(--mute)]">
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
                    className="tabular-nums mt-0.5 w-full rounded-lg border border-[var(--line)] bg-white px-2 py-1 text-right text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="block text-[11px] text-[var(--mute)]">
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
                    className="tabular-nums mt-0.5 w-full rounded-lg border border-[var(--line)] bg-white px-2 py-1 text-right text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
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
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60"
          >
            <span>Vẽ cấu kiện</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--mute)] transition-transform ${openGroups.struct ? 'rotate-180' : ''}`}
            />
          </button>
          {openGroups.struct && (
            <div className="space-y-2 border-t border-[var(--line)] p-2.5">
              <div className="flex flex-wrap gap-1.5">
                {TOOLS.map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onToolChange(k)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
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
                  className="w-full rounded-lg border border-[#a85f1c]/40 bg-[#fdf3e7] py-1.5 text-xs font-medium text-[#8a4b10] hover:bg-[#fae8d0]"
                >
                  Đổi kiểu thang (hiện tại:{' '}
                  {selItem?.dir === 'l' ? 'Chữ L' : selItem?.dir === 'u' ? 'Chữ U' : 'Thẳng'})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Group 2: Đặt đồ */}
        <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
          <button
            type="button"
            onClick={() => toggleGroup('furn')}
            aria-expanded={openGroups.furn}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60"
          >
            <span>Đặt đồ</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--mute)] transition-transform ${openGroups.furn ? 'rotate-180' : ''}`}
            />
          </button>
          {openGroups.furn && (
            <div className="space-y-2 border-t border-[var(--line)] p-2.5">
              <div className="flex gap-1.5">
                <select
                  value={furnType}
                  onChange={(e) => onFurnTypeChange(e.target.value as FurnitureType)}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                >
                  {(Object.entries(FNAMES) as [FurnitureType, [string, number, number]][]).map(([k, [lbl]]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onToolChange('furn')}
                  className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    tool === 'furn'
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--line)] bg-white hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  Đặt
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--mute)]">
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
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]/60"
          >
            <span>Bản vẽ nền</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--mute)] transition-transform ${openGroups.bg ? 'rotate-180' : ''}`}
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
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => bgFileRef.current?.click()}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
                >
                  <Upload className="h-3 w-3 text-[var(--accent)]" />
                  Tải ảnh
                </button>
                <button
                  type="button"
                  onClick={() => onToolChange('scale')}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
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
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
                >
                  <RotateCw className="h-3 w-3" /> Xoay
                </button>
              </div>
              {bg && (
                <label className="flex items-center gap-2 text-[11px] text-[var(--mute)]">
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
                  <span className="tabular-nums w-8 text-right">{Math.round(bgAlpha * 100)}%</span>
                </label>
              )}
            </div>
          )}
        </div>

        {message && (
          <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
            {message}
          </p>
        )}
      </div>

      {/* Sticky Bottom Primary Action */}
      <div className="shrink-0 border-t border-[var(--line)] bg-[var(--panel)] pt-2">
        <button
          type="button"
          onClick={onConfirmAndBuild3D}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--accent-hover)]"
        >
          <CheckCircle2 className="h-4 w-4" /> Xác nhận &amp; dựng 3D
        </button>
      </div>
    </div>
  );
};
