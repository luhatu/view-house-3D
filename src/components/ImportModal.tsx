import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileJson,
  Image as ImageIcon,
  Layers,
  PauseCircle,
  PenTool,
  Upload,
  X,
} from 'lucide-react';
import { loadFloorplanReadingPrompt } from '../core/sampleHouseA';

interface ImportModalProps {
  open: boolean;
  levelCount: number;
  onClose: () => void;
  onImportFullJsonText: (txt: string) => boolean;
  onImportSingleLevelJsonText: (txt: string) => boolean;
  onImportJsonFile: (file: File) => void;
  onLoadSampleHouseA: () => void;
  onStartManualFloor: (opts: {
    file?: File;
    levelName: string;
    floorHeight: number;
    ceil: number;
    appendAsNewLevel: boolean;
  }) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  levelCount,
  onClose,
  onImportFullJsonText,
  onImportSingleLevelJsonText,
  onImportJsonFile,
  onLoadSampleHouseA,
  onStartManualFloor,
}) => {
  const [jsonInput, setJsonInput] = useState('');
  const [jsonMode, setJsonMode] = useState<'full' | 'level'>('full');
  const [levelJsonB2, setLevelJsonB2] = useState('');
  const [copied, setCopied] = useState(false);

  const [newLvName, setNewLvName] = useState(`Tầng ${levelCount + 1}`);
  const [floorHeight, setFloorHeight] = useState('3.35');
  const [ceilHeight, setCeilHeight] = useState('3.20');
  const [appendFloor, setAppendFloor] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState('');

  const jsonFileRef = useRef<HTMLInputElement | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleCopyPrompt = async () => {
    try {
      const promptText = await loadFloorplanReadingPrompt();
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setLocalError('Không truy cập được clipboard — hãy chọn và sao chép thủ công.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5">
      <div className="clean-scroll flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Nhập dự án (chuẩn canho3d/2)
            </h2>
            <p className="text-xs text-[var(--mute)]">
              Cả hai cách đều tạo cùng định dạng JSON và đưa qua Màn hình kiểm tra 2D trước khi dựng 3D.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="clean-scroll grid flex-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5">
          {/* Cách A - Từ JSON */}
          <section className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileJson className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)]">Cách A – Từ JSON</h3>
                <p className="text-[11px] text-[var(--mute)]">Kéo thả hoặc dán JSON cả nhà hay từng tầng</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-0.5 text-xs">
              <button
                onClick={() => setJsonMode('full')}
                className={`rounded-md py-1.5 font-semibold transition-colors ${
                  jsonMode === 'full' ? 'bg-white text-[var(--ink)] shadow-xs' : 'text-[var(--mute)]'
                }`}
              >
                Cả nhà (canho3d/2)
              </button>
              <button
                onClick={() => setJsonMode('level')}
                className={`rounded-md py-1.5 font-semibold transition-colors ${
                  jsonMode === 'level' ? 'bg-white text-[var(--ink)] shadow-xs' : 'text-[var(--mute)]'
                }`}
              >
                Thêm 1 tầng mới
              </button>
            </div>

            <textarea
              rows={7}
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value);
                setLocalError('');
              }}
              placeholder={
                jsonMode === 'full'
                  ? 'Dán JSON cả nhà (schema canho3d/2 hoặc bản cũ canho3d/1)…'
                  : 'Dán JSON 1 tầng ({ id, name, floorHeight, ceil, walls, openings, rooms, items, ... })…'
              }
              className="w-full flex-1 rounded-lg border border-[var(--line)] bg-white p-2.5 font-mono text-[11px] outline-none focus:border-[var(--accent)]"
            />

            <input
              ref={jsonFileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportJsonFile(f);
                  onClose();
                }
                e.target.value = '';
              }}
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => jsonFileRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-white py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Upload className="h-3.5 w-3.5" /> Chọn file .json
              </button>
              <button
                onClick={() => {
                  const ok =
                    jsonMode === 'full'
                      ? onImportFullJsonText(jsonInput)
                      : onImportSingleLevelJsonText(jsonInput);
                  if (ok) {
                    setJsonInput('');
                    onClose();
                  } else {
                    setLocalError('Vui lòng kiểm tra thông báo lỗi trường JSON trong bảng Sửa.');
                  }
                }}
                disabled={!jsonInput.trim()}
                className="rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
              >
                {jsonMode === 'full' ? 'Kiểm tra & Nạp' : 'Thêm tầng & Kiểm tra'}
              </button>
            </div>

            <button
              onClick={() => {
                onLoadSampleHouseA();
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
            >
              <Layers className="h-3.5 w-3.5" />
              Mở mẫu Nhà phố 5x10 – PA A (21 bậc, cột thẳng trục)
            </button>
          </section>

          {/* Cách B - Từ bản vẽ */}
          <section className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#fdf3e7] text-[#a85f1c]">
                <ImageIcon className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)]">Cách B – Từ bản vẽ (ảnh/PDF)</h3>
                <p className="text-[11px] text-[var(--mute)]">
                  Thêm lần lượt từng tầng, không ghi đè tầng trước
                </p>
              </div>
            </div>

            {/* B1 - Tạm treo */}
            <div className="rounded-lg border border-dashed border-[var(--line)] bg-white p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mute)]">
                  <PauseCircle className="h-3.5 w-3.5" />
                  B1. AI tự đọc từ ảnh
                </span>
                <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mute)]">
                  Tạm treo
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[var(--mute)]">
                Tạm hoãn tích hợp API key. Bạn có thể đọc riêng thành JSON rồi nạp ở Cách A hoặc dùng B2/B3 bên dưới.
              </p>
            </div>

            {/* B2 - Prompt không cần key */}
            <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">B2. Không cần key</span>
                <button
                  onClick={handleCopyPrompt}
                  className="flex items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Đã sao chép' : 'Sao chép prompt đọc bản vẽ'}
                </button>
              </div>
              <textarea
                rows={2}
                value={levelJsonB2}
                onChange={(e) => setLevelJsonB2(e.target.value)}
                placeholder="Dán JSON tầng vừa nhận từ AI bên ngoài vào đây…"
                className="w-full rounded-md border border-[var(--line)] bg-[#fafaf7] p-1.5 font-mono text-[10px] outline-none focus:border-[var(--accent)]"
              />
              <button
                onClick={() => {
                  if (onImportSingleLevelJsonText(levelJsonB2)) {
                    setLevelJsonB2('');
                    onClose();
                  }
                }}
                disabled={!levelJsonB2.trim()}
                className="w-full rounded-md border border-[var(--line)] bg-white py-1 text-[11px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-45"
              >
                Thêm tầng từ JSON B2
              </button>
            </div>

            {/* B3 - Tự tô thủ công */}
            <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white p-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <PenTool className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>B3. Tự tô lên ảnh nền (2 điểm tỷ lệ)</span>
              </div>
              <input
                ref={imgFileRef}
                type="file"
                accept="image/*,application/pdf"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setSelectedFile(f);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => imgFileRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[#fafaf7] py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
                {selectedFile ? selectedFile.name : 'Chọn ảnh / PDF bản vẽ tầng này'}
              </button>
              <div className="grid grid-cols-3 gap-1.5">
                <label className="col-span-3 block text-[10px] text-[var(--mute)] sm:col-span-1">
                  Tên tầng
                  <input
                    type="text"
                    value={newLvName}
                    onChange={(e) => setNewLvName(e.target.value)}
                    className="mt-0.5 w-full rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="block text-[10px] text-[var(--mute)]">
                  Cao tầng (m)
                  <input
                    type="number"
                    min={2.4}
                    max={6}
                    step={0.05}
                    value={floorHeight}
                    onChange={(e) => setFloorHeight(e.target.value)}
                    className="tabular-nums mt-0.5 w-full rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="block text-[10px] text-[var(--mute)]">
                  Cao trần (m)
                  <input
                    type="number"
                    min={2.2}
                    max={5.5}
                    step={0.05}
                    value={ceilHeight}
                    onChange={(e) => setCeilHeight(e.target.value)}
                    className="tabular-nums mt-0.5 w-full rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={appendFloor}
                  onChange={(e) => setAppendFloor(e.target.checked)}
                />
                <span>Thêm thành tầng mới (không ghi đè tầng hiện tại)</span>
              </label>
              <button
                onClick={() => {
                  const fh = Math.max(2.4, Number(floorHeight) || 3.35);
                  const ch = Math.max(2.2, Math.min(fh, Number(ceilHeight) || 3.2));
                  onStartManualFloor({
                    file: selectedFile || undefined,
                    levelName: newLvName.trim() || `Tầng ${levelCount + 1}`,
                    floorHeight: fh,
                    ceil: ch,
                    appendAsNewLevel: appendFloor,
                  });
                  setSelectedFile(null);
                  onClose();
                }}
                className="w-full rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Mở màn hình tự tô &amp; kiểm tra
              </button>
            </div>
          </section>
        </div>

        {localError && (
          <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-[#b42318]">
            {localError}
          </div>
        )}
      </div>
    </div>
  );
};
