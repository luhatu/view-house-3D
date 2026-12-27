import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus,
  FolderOpen,
  Layers,
  Plus,
  RotateCw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { activeIdx, curLevel, FNAMES, levelsOf } from '../core/plan';
import type { PlanCheckIssue } from '../core/planChecks';
import { FLOORPLAN_READING_PROMPT } from '../core/sampleHouseA';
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
  checkIssues: PlanCheckIssue[];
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
  onNewPlan: () => void;
  onResetSample: () => void;
  onLoadSampleHouseA: () => void;
  onLoadTownhouse3F: () => void;
  onOpenImportModal: () => void;
  onJumpIssue: (issue: PlanCheckIssue) => void;
  onConfirmAndBuild3D: () => void;
  onCopyJson: () => void;
  onImportJsonText: (txt: string) => void;
  onImportPlanFile: (file: File) => void;
  onDownloadJson: () => void;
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
  checkIssues,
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
  onNewPlan,
  onResetSample,
  onLoadSampleHouseA,
  onLoadTownhouse3F,
  onOpenImportModal,
  onJumpIssue,
  onConfirmAndBuild3D,
  onCopyJson,
  onImportJsonText,
  onImportPlanFile,
  onDownloadJson,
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
  const [promptCopied, setPromptCopied] = useState(false);
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const planFileRef = useRef<HTMLInputElement | null>(null);

  const ls = levelsOf(plan);
  const act = activeIdx(plan);
  const lv = curLevel(plan);
  const selItem =
    selected?.kind === 'items' ? (lv.items[selected.index] as FurnitureItem | undefined) : undefined;
  const isStairSelected = selItem?.type === 'stair';
  const errCount = checkIssues.filter((i) => i.severity === 'error').length;
  const warnCount = checkIssues.filter((i) => i.severity === 'warning').length;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(FLOORPLAN_READING_PROMPT);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-4">
      {/* Start / Project import button */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          onClick={onOpenImportModal}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
        >
          <Upload className="h-3.5 w-3.5" /> Nhập dự án (A / B)
        </button>
        <button
          onClick={onConfirmAndBuild3D}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Xác nhận &amp; 3D
        </button>
      </div>

      {/* Multi-level controls */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--mute)]">
          <Layers className="h-3.5 w-3.5" />
          <span>Tầng (bóng mờ tầng dưới tự hiện để căn)</span>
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

        {/* Per-floor height & ceiling inputs */}
        <div className="mt-2 grid grid-cols-2 gap-1.5">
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

      <hr className="border-[var(--line)]" />

      {/* Review checklist (clickable to jump to floor + highlight location) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
            {checkIssues.length === 0 ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[#1b5e4e]" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-[#b42318]" />
            )}
            <span>Kiểm tra mặt bằng</span>
          </h3>
          <span className="tabular-nums text-[10px] font-semibold text-[var(--mute)]">
            {errCount} lỗi · {warnCount} cảnh báo
          </span>
        </div>

        {checkIssues.length === 0 ? (
          <p className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] text-[var(--accent)]">
            Không phát hiện lỗi lệch cột, lệch giếng trời, bậc dốc hay cửa bị chắn.
          </p>
        ) : (
          <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
            {checkIssues.map((iss) => (
              <button
                key={iss.id}
                onClick={() => onJumpIssue(iss)}
                className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] leading-snug transition-colors ${
                  iss.severity === 'error'
                    ? 'border-red-200 bg-red-50/70 text-[#912018] hover:bg-red-100/70'
                    : 'border-amber-200 bg-amber-50/70 text-[#8a4b10] hover:bg-amber-100/70'
                }`}
              >
                <span className="font-semibold">{iss.levelName}:</span> {iss.message}
              </button>
            ))}
          </div>
        )}
      </div>

      <hr className="border-[var(--line)]" />

      {/* Background Floorplan (Cách B2 / B3) */}
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">
          1. Bản vẽ nền tầng này (B2 / B3)
        </h3>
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
        <button
          onClick={handleCopyPrompt}
          className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
        >
          {promptCopied ? <Check className="h-3 w-3 text-[#1b5e4e]" /> : <Copy className="h-3 w-3" />}
          {promptCopied ? 'Đã sao chép prompt đọc bản vẽ' : 'B2: Sao chép prompt đọc bản vẽ'}
        </button>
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
      </div>

      <hr className="border-[var(--line)]" />

      {/* Drawing Tools */}
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-[var(--mute)]">2. Vẽ và sửa trực tiếp</h3>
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

        {message && (
          <p className="mt-2 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--accent)]">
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
            <span>Thư viện ({savedPlans.length})</span>
          </h3>
          <button
            onClick={onSaveCurrentToLibrary}
            className="flex items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
          >
            <BookmarkPlus className="h-3 w-3" /> Lưu bản này
          </button>
        </div>

        <button
          onClick={onLoadSampleHouseA}
          className="w-full rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
        >
          Mẫu 5x10 PA A (canho3d/2 · 21 bậc)
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onLoadTownhouse3F}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            Mẫu 3 tầng cũ
          </button>
          <button
            onClick={onResetSample}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
          >
            Mẫu C-16
          </button>
        </div>

        {savedPlans.length > 0 && (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
            {savedPlans.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-2 py-1.5"
              >
                <button
                  onClick={() => onOpenSavedPlan(entry)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-[11px] font-semibold text-[var(--ink)]">{entry.name}</div>
                  <div className="text-[10px] tabular-nums text-[var(--mute)]">
                    {entry.levelCount} tầng · {entry.widthM} × {entry.depthM} m
                  </div>
                </button>
                <button
                  onClick={() => onExportSavedPlan(entry)}
                  title="Xuất JSON"
                  className="rounded p-1 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onDeleteSavedPlan(entry.id)}
                  title="Xóa"
                  className="rounded p-1 text-[#b42318]/80 hover:bg-red-50 hover:text-[#b42318]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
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
            <Download className="h-3 w-3" /> Xuất JSON
          </button>
          <button
            onClick={() => setShowJsonTools((v) => !v)}
            className="rounded-lg border border-[var(--line)] bg-white py-1.5 text-[11px] font-medium text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            {showJsonTools ? 'Ẩn JSON nhanh' : 'Nạp/Chép JSON'}
          </button>
        </div>

        {showJsonTools && (
          <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)]/60 p-2">
            <textarea
              rows={2}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder="Dán mã JSON canho3d/2 hoặc bản cũ…"
              className="w-full rounded-md border border-[var(--line)] bg-white p-1.5 font-mono text-[10px] outline-none focus:border-[var(--accent)]"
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
