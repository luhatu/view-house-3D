import React from 'react';
import { Download, Video } from 'lucide-react';

interface ExportPanelProps {
  planName: string;
  onGoToVideo: () => void;
  onDownloadJson: () => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  planName,
  onGoToVideo,
  onDownloadJson,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <Video className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[13px] font-semibold text-[var(--ink)]">Quay video 3D từng đoạn</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--mute)]">
              Dùng nút <strong>Quay</strong> ở cạnh phải màn hình 3D khi đi bộ hoặc chạy lộ trình (tự động hoặc chọn điểm). Có thể <strong>Tạm dừng</strong> rồi <strong>Quay tiếp</strong> để nối thành 1 video duy nhất, hoàn toàn không dính nút điều khiển hay bản đồ nhỏ.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToVideo}
          className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] md:min-h-[40px]"
        >
          <Video className="h-4 w-4" />
          <span>Về màn hình 3D để quay</span>
        </button>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-[var(--ink)]">
            <Download className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[13px] font-semibold text-[var(--ink)]">JSON dự án</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--mute)]">
              Tải toàn bộ mặt bằng, tầng, đồ nội thất và lộ trình của “{planName || 'Căn hộ & Nhà 3D'}” dưới dạng file .json.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDownloadJson}
          className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-[13px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)] md:min-h-[38px]"
        >
          <Download className="h-4 w-4" />
          <span>Tải JSON dự án</span>
        </button>
      </div>
    </div>
  );
};
