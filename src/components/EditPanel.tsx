import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  Download,
  FilePlus,
  FolderOpen,
  Layers,
  Plus,
  RotateCw,
  ScanLine,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { activeIdx, curLevel, FNAMES, levelsOf } from '../core/plan';
import type { TraceResult } from '../core/floorplanTrace';
import type { SavedPlanEntry } from '../core/savedPlans';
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
  onCeilChange: (h: number) => void;
  onUploadBg: (file: File) => void;
  onRotateBg: () => void;
  onBgAlphaChange: (a: number) => void;
  onNewPlan: () => void;
  onResetSample: () => void;
  onCopyJson: () => void;
  onImportJsonText: (txt: string) => void;
  onImportPlanFile: (file: File) => void;
  onLoadTownhouse3F: () => void;
  onDownloadJson: () => void;
  // Auto-trace from uploaded image/PDF
  traceResult: TraceResult | null;
  traceWallM: number;
  traceWidthM: string;
  traceDepthM: string;
  traceName: string;
  onTraceWallMChange: (v: number) => void;
  onTraceWidthMChange: (v: string) => void;
  onTraceDepthMChange: (v: string) => void;
  onTraceNameChange: (v: string) => void;
  onBuildFromTrace: () => void;
  // Saved plans library
  savedPlans: SavedPlanEntry[];
  onSaveCurrentToLibrary: () => void;
  onOpenSavedPlan: (entry: SavedPlanEntry) => void;
  onDeleteSavedPlan: (id: string) => void;
  onExportSavedPlan: (entry: SavedPlanEntry) => void;
}

const TOOLS: [EditTool, string][] = [
  ['select', 'Chọn/kéo'],
  ['wall', 'Tường'],
  ['door', 'Cửa đi'],
  ['slidedoor', 'Cửa lùa'],
  ['window', 'Cửa sổ'],
  ['rail', 'Lan can'],
  ['room', 'Phòng'],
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
  onCeilChange,
  onUploadBg,
  onRotateBg,
  onBgAlphaChange,
  onNewPlan,
  onResetSample,
  onCopyJson,
  onImportJsonText,
  onImportPlanFile,
  onLoadTownhouse3F,
  onDownloadJson,
  traceResult,
  traceWallM,
  traceWidthM,
  traceDepthM,
  traceName,
  onTraceWallMChange,
  onTraceWidthMChange,
  onTraceDepthMChange,
  onTraceNameChange,
  onBuildFromTrace,
  savedPlans,
  onSaveCurrentToLibrary,
  onOpenSavedPlan,
  onDeleteSavedPlan,
  onExportSavedPlan,
}) => {
  const [jsonText, setJsonText] = useState('');
  const [showJsonTools, setShowJsonTools] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const planFileRef = useRef<HTMLInputElement | null>(null);

  const ls = levelsOf(plan);
  const act = activeIdx(plan);
  const lv = curLevel(plan);
  const selItem =
    selected?.kind === 'items' ? (lv.items[selected.index] as FurnitureItem | undefined) : undefined;
  const isStairSelected = selItem?.type === 'stair';

  return (
    <div className="space-y-4">
      {/* Multi-level controls */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--mute)]">
          <Layers className="h-3.5 w-3.5" />
          <span>Tầng (Nhà nhiều tầng)</span>
        </div>
        <div className="flex gap-1.5">
          <select
            value={act}
            onChange={(e) => onSelectLevel(Number(e.target.value))}
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--accent)]"
          >
            {ls.map((l, i) => (
              <option key={i} value={i}>
                {l.name || `Tầng ${i + 1}`}
              </option>
            ))}
          </select>
          <button
            onClick={onAddLevel}
            className="flex items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" /> Tầng
          </button>
        </div>

        {renaming ? (
          <form
            className="mt-1.5 flex gap-1.5"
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
          <div className="mt-1.5 grid grid-cols-3 gap-1">
            <button
              onClick={() => {
                setRenameVal(lv.name || `Tầng ${act + 1}`);
                setRenaming(true);
              }}
              className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
            >
              Đổi tên
            </button>
            <button
              onClick={onCopyLowerLevel}
              disabled={act === 0}
              className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
            >
              Chép dưới
            </button>
            <button
              onClick={onDeleteLevel}
              disabled={ls.length <= 1}
              className="rounded-lg border border-[var(--line)] bg-white py-1 text-[11px] font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
            >
              Xóa tầng
            </button>
          </div>
        )}
      </div>

      <hr className="border-[var(--line)]" />

      {/* Background Floorplan */}
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">1. Bản vẽ nền (ảnh / PDF)</h3>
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
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => bgFileRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
            Tải ảnh/PDF
          </button>
          <button
            onClick={() => onToolChange('scale')}
            className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
              tool === 'scale'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--line)] bg-white hover:bg-[var(--surface-muted)]'
            }`}
          >
            Đặt tỷ lệ (2 điểm)
          </button>
          <button
            onClick={onRotateBg}
            disabled={!bg}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <RotateCw className="h-3.5 w-3.5" /> Xoay 90°
          </button>
          <button
            onClick={onNewPlan}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <FilePlus className="h-3.5 w-3.5" /> Bản trống
          </button>
        </div>
        {bg && (
          <label className="mt-2 flex items-center gap-2 text-[11px] text-[var(--mute)]">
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
        {bg && traceResult && (
          <div className="mt-2 space-y-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/55 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)]">
              <ScanLine className="h-3.5 w-3.5 shrink-0" />
              <span>Tự đo &amp; dựng từ ảnh/PDF</span>
            </div>
            <p className="text-[11px] leading-snug text-[var(--ink)]">
              Phát hiện <strong>{traceResult.levelCount} tầng</strong> · tường dày ~
              <strong>{traceResult.wallThickPx}px</strong> · ước tính{' '}
              <strong>
                {traceResult.widthM} × {traceResult.depthM} m
              </strong>{' '}
              ({traceResult.wallCount} tường, {traceResult.openingCount} cửa, {traceResult.roomCount} phòng,{' '}
              <strong>{traceResult.itemCount} vật dụng</strong>).
            </p>
            {traceResult.scaleSource === 'heuristic_clamped' && (
              <p className="text-[10px] leading-snug text-[#8a4b10]">
                Ảnh vẽ nét tường dày hơn thực tế — bạn có thể nhập chiều dài hoặc bề ngang nhà (m) bên dưới để khớp hơn.
              </p>
            )}
            <div className="grid grid-cols-3 gap-1">
              {[0.1, 0.15, 0.2].map((wt) => (
                <button
                  key={wt}
                  onClick={() => onTraceWallMChange(wt)}
                  className={`rounded-md border py-1 text-[10px] font-semibold ${
                    Math.abs(traceWallM - wt) < 0.005
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  Tường {Math.round(wt * 1000)}mm
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block text-[10px] text-[var(--mute)]">
                Chiều dài nhà (m)
                <input
                  type="number"
                  min={2}
                  max={60}
                  step={0.1}
                  value={traceWidthM}
                  onChange={(e) => onTraceWidthMChange(e.target.value)}
                  placeholder={`${traceResult.widthM}`}
                  className="mt-0.5 w-full rounded-md border border-[var(--line)] bg-white px-2 py-1 text-[11px] tabular-nums text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block text-[10px] text-[var(--mute)]">
                Bề ngang nhà (m)
                <input
                  type="number"
                  min={2}
                  max={40}
                  step={0.1}
                  value={traceDepthM}
                  onChange={(e) => onTraceDepthMChange(e.target.value)}
                  placeholder={`${traceResult.depthM}`}
                  className="mt-0.5 w-full rounded-md border border-[var(--line)] bg-white px-2 py-1 text-[11px] tabular-nums text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
            <input
              type="text"
              value={traceName}
              onChange={(e) => onTraceNameChange(e.target.value)}
              placeholder="Tên mặt bằng (vd: Nhà phố Q7)"
              className="w-full rounded-md border border-[var(--line)] bg-white px-2 py-1 text-[11px] text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
            <button
              onClick={onBuildFromTrace}
              className="w-full rounded-lg bg-[var(--accent)] py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              Tự dựng mặt bằng &amp; Lưu
            </button>
          </div>
        )}
        {!bg && (
          <p className="mt-1.5 text-[11px] leading-snug text-[var(--mute)]">
            Tải ảnh/PDF bản vẽ để app tự đo tỷ lệ, tách tầng, dựng tường/phòng và lưu vào thư viện (không cần chuẩn bị file JSON).
          </p>
        )}
      </div>

      <hr className="border-[var(--line)]" />

      {/* Drawing Tools */}
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">2. Vẽ và đặt đồ</h3>
        <div className="flex flex-wrap gap-1.5">
          {TOOLS.map(([k, lbl]) => (
            <button
              key={k}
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

        <div className="mt-2 flex gap-1.5">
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
            onClick={() => onToolChange('furn')}
            className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium ${
              tool === 'furn'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--line)] bg-white hover:bg-[var(--surface-muted)]'
            }`}
          >
            Đặt đồ
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <button
            onClick={onRotateSelected}
            disabled={selected?.kind !== 'items'}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <RotateCw className="h-3 w-3" /> Xoay 90°
          </button>
          <button
            onClick={onDeleteSelected}
            disabled={!selected}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[#b42318] hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" /> Xóa
          </button>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3 w-3" /> Hoàn tác
          </button>
        </div>

        {isStairSelected && (
          <button
            onClick={onCycleStairType}
            className="mt-1.5 w-full rounded-lg border border-[#a85f1c]/40 bg-[#fdf3e7] py-1.5 text-xs font-medium text-[#8a4b10] hover:bg-[#fae8d0]"
          >
            Đổi kiểu thang (hiện tại:{' '}
            {selItem?.dir === 'l' ? 'Chữ L' : selItem?.dir === 'u' ? 'Chữ U' : 'Thẳng'})
          </button>
        )}
      </div>

      <hr className="border-[var(--line)]" />

      {/* Ceiling & status */}
      <div className="space-y-2">
        <label className="flex items-center justify-between text-xs font-medium text-[var(--mute)]">
          <span>Cao trần tầng này (m)</span>
          <input
            type="number"
            min={2.2}
            max={5}
            step={0.05}
            value={lv.ceil || 3}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v >= 2.2 && v <= 5) onCeilChange(v);
            }}
            className="tabular-nums w-20 rounded-lg border border-[var(--line)] bg-white px-2 py-1 text-right text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        {message && (
          <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
            {message}
          </p>
        )}
      </div>

      <hr className="border-[var(--line)]" />

      {/* Saved Plans Library + JSON export/backup */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mute)]">
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Thư viện mặt bằng ({savedPlans.length})</span>
          </h3>
          <button
            onClick={onSaveCurrentToLibrary}
            className="flex items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
          >
            <BookmarkPlus className="h-3 w-3" /> Lưu bản này
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onLoadTownhouse3F}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            Mẫu nhà phố 3 tầng
          </button>
          <button
            onClick={onResetSample}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
          >
            Mẫu C-16
          </button>
        </div>

        {savedPlans.length > 0 ? (
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
            {savedPlans.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-2 py-1.5"
              >
                <button
                  onClick={() => onOpenSavedPlan(entry)}
                  className="min-w-0 flex-1 text-left"
                  title="Mở mặt bằng này"
                >
                  <div className="truncate text-[11px] font-semibold text-[var(--ink)]">{entry.name}</div>
                  <div className="text-[10px] tabular-nums text-[var(--mute)]">
                    {entry.levelCount} tầng · {entry.widthM} × {entry.depthM} m
                  </div>
                </button>
                <button
                  onClick={() => onExportSavedPlan(entry)}
                  title="Xuất JSON sao lưu"
                  className="rounded p-1 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onDeleteSavedPlan(entry.id)}
                  title="Xóa khỏi thư viện"
                  className="rounded p-1 text-[#b42318]/80 hover:bg-red-50 hover:text-[#b42318]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] text-[var(--mute)]">
            Chưa có mặt bằng tự lưu. Dựng từ ảnh/PDF hoặc bấm “Lưu bản này” để dùng lại sau.
          </p>
        )}

        <input
          ref={planFileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportPlanFile(f);
            e.target.value = '';
          }}
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onDownloadJson}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-3 w-3" /> Xuất .json
          </button>
          <button
            onClick={() => setShowJsonTools((v) => !v)}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            {showJsonTools ? 'Ẩn sao lưu JSON' : 'Khôi phục JSON'}
          </button>
        </div>

        {showJsonTools && (
          <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)]/60 p-2">
            <textarea
              rows={2}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder="Dán mã JSON sao lưu vào đây…"
              className="w-full rounded-md border border-[var(--line)] bg-white p-1.5 text-[10px] font-mono outline-none focus:border-[var(--accent)]"
            />
            <div className="grid grid-cols-3 gap-1">
              <button
                onClick={() => planFileRef.current?.click()}
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--line)] bg-white py-1 text-[10px] font-medium hover:bg-[var(--surface-muted)]"
              >
                <Upload className="h-3 w-3" /> Mở .json
              </button>
              <button
                onClick={() => {
                  setJsonText(JSON.stringify(plan));
                  onCopyJson();
                }}
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--line)] bg-white py-1 text-[10px] font-medium hover:bg-[var(--surface-muted)]"
              >
                <Copy className="h-3 w-3" /> Chép mã
              </button>
              <button
                onClick={() => onImportJsonText(jsonText)}
                className="rounded-md border border-[var(--line)] bg-white py-1 text-[10px] font-medium hover:bg-[var(--surface-muted)]"
              >
                Nạp mã
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
