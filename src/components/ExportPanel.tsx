import React from 'react';
import { Camera, Download } from 'lucide-react';

interface ExportPanelProps {
  planName: string;
  onGoToPhotoAngle: () => void;
  onDownloadJson: () => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  planName,
  onGoToPhotoAngle,
  onDownloadJson,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Camera className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold text-[var(--ink)]">Ảnh chụp chân thực</h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--mute)]">
              Chuyển về chế độ Đi bộ để bạn chọn đúng góc nhìn trước, sau đó bấm nút Chụp ảnh trên thanh công cụ (hoặc góc trên phải trên điện thoại).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToPhotoAngle}
          className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Camera className="h-3.5 w-3.5" />
          <span>Chọn góc &amp; chụp ảnh</span>
        </button>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-[var(--ink)]">
            <Download className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold text-[var(--ink)]">JSON dự án</h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--mute)]">
              Tải toàn bộ mặt bằng, tầng, đồ nội thất và lộ trình của “{planName || 'Căn hộ & Nhà 3D'}” dưới dạng file .json.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDownloadJson}
          className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Tải JSON dự án</span>
        </button>
      </div>
    </div>
  );
};
