import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  MapPin,
  X,
} from 'lucide-react';
import type { NoteSeverity, Rect } from '../types/app';

export interface UnifiedPlanNote {
  id: string;
  severity: NoteSeverity;
  levelIdx: number; // -1 for plan-wide ("Toàn nhà")
  levelLabel: string;
  source: 'note' | 'conflict' | 'assumption' | 'check';
  title: string;
  detail?: string;
  rect?: Rect;
  acked: boolean;
}

interface NotesModalProps {
  open: boolean;
  notes: UnifiedPlanNote[];
  onClose: () => void;
  onJump: (note: UnifiedPlanNote) => void;
  onToggleAck: (noteId: string) => void;
  onAckAll: () => void;
}

const SOURCE_LABEL: Record<UnifiedPlanNote['source'], string> = {
  note: 'Ghi chú',
  conflict: 'Mâu thuẫn',
  assumption: 'Giả định',
  check: 'Kiểm tra',
};

const SEV_STYLE: Record<
  NoteSeverity,
  { badge: string; border: string; icon: React.ReactNode; label: string }
> = {
  error: {
    badge: 'bg-red-100 text-[#b42318]',
    border: 'border-red-200 bg-red-50/50',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-[#b42318]" />,
    label: 'Cần sửa',
  },
  warning: {
    badge: 'bg-amber-100 text-amber-800',
    border: 'border-amber-200 bg-amber-50/40',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />,
    label: 'Lưu ý',
  },
  info: {
    badge: 'bg-slate-100 text-slate-700',
    border: 'border-[var(--line)] bg-white',
    icon: <Info className="h-4 w-4 shrink-0 text-slate-500" />,
    label: 'Thông tin',
  },
};

export const NotesModal: React.FC<NotesModalProps> = ({
  open,
  notes,
  onClose,
  onJump,
  onToggleAck,
  onAckAll,
}) => {
  if (!open) return null;

  const unacked = notes.filter((n) => !n.acked);
  const errCount = unacked.filter((n) => n.severity === 'error').length;
  const warnCount = unacked.filter((n) => n.severity === 'warning').length;

  // Group by levelIdx ascending (-1 "Toàn nhà" last so floor issues show immediately)
  const groups = new Map<number, { label: string; items: UnifiedPlanNote[] }>();
  for (const n of notes) {
    if (!groups.has(n.levelIdx)) {
      groups.set(n.levelIdx, { label: n.levelLabel, items: [] });
    }
    groups.get(n.levelIdx)!.items.push(n);
  }
  const orderedGroups = [...groups.entries()].sort(([a], [b]) => {
    if (a === -1) return 1;
    if (b === -1) return -1;
    return a - b;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--ink)]">
              Lưu ý bản vẽ ({unacked.length}/{notes.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--mute)]">
              {notes.length === 0
                ? 'Không có ghi chú hay cảnh báo nào.'
                : unacked.length === 0
                  ? 'Tất cả lưu ý đã được xác nhận.'
                  : `${errCount ? `${errCount} lỗi cần sửa` : 'Không có lỗi nghiêm trọng'}${warnCount ? ` · ${warnCount} cảnh báo` : ''}. Bấm vào mục để nhảy tới vị trí trên mặt bằng.`}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="clean-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:px-5">
          {notes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-[var(--mute)]">
              <CheckCircle2 className="h-8 w-8 text-[var(--accent)]" />
              <span>Bản vẽ hiện không có lưu ý hay xung đột cần xử lý.</span>
            </div>
          ) : (
            orderedGroups.map(([gKey, group]) => (
              <section key={gKey} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
                    {group.label}
                  </h4>
                  <span className="tabular-nums text-xs text-[var(--mute)]">
                    {group.items.filter((x) => !x.acked).length}/{group.items.length} chưa xác nhận
                  </span>
                </div>
                <div className="space-y-2">
                  {group.items.map((n) => {
                    const sty = SEV_STYLE[n.severity];
                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-3 transition-opacity ${
                          n.acked ? 'border-[var(--line)] bg-stone-50/70 opacity-65' : sty.border
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5">{sty.icon}</div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                                  n.acked ? 'bg-stone-200 text-stone-600' : sty.badge
                                }`}
                              >
                                {n.acked ? 'Đã xác nhận' : sty.label}
                              </span>
                              <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs font-medium text-[var(--mute)]">
                                {SOURCE_LABEL[n.source]}
                              </span>
                            </div>
                            <p className="mt-1 text-[13px] leading-relaxed font-medium text-[var(--ink)]">
                              {n.title}
                            </p>
                            {n.detail && (
                              <p className="mt-0.5 text-xs leading-relaxed text-[var(--mute)]">
                                {n.detail}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {(n.levelIdx >= 0 || n.rect) && (
                                <button
                                  type="button"
                                  onClick={() => onJump(n)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                                >
                                  <MapPin className="h-3.5 w-3.5" />
                                  Tới vị trí
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleAck(n.id)}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                  n.acked
                                    ? 'border-[var(--line)] bg-white text-[var(--mute)] hover:text-[var(--ink)]'
                                    : 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" />
                                {n.acked ? 'Bỏ xác nhận' : 'Đã xác nhận'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--surface-muted)]/60 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            disabled={unacked.length === 0}
            onClick={onAckAll}
            className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-45"
          >
            Xác nhận tất cả
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
