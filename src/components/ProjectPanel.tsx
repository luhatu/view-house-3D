import React, { useState } from 'react';
import { Check, FolderOpen, Home, Pencil, Trash2, X } from 'lucide-react';
import type { SavedPlanEntry } from '../core/savedPlans';

interface ProjectPanelProps {
  savedPlans: SavedPlanEntry[];
  onOpenImport: () => void;
  onLoadSampleHouseA: () => void;
  onLoadSampleTownhouse: () => void;
  onLoadSampleC16: () => void;
  onOpenSaved: (entry: SavedPlanEntry) => void;
  onRenameSaved: (id: string, name: string) => void;
  onDeleteSaved: (id: string) => void;
}

export const ProjectPanel: React.FC<ProjectPanelProps> = ({
  savedPlans,
  onOpenImport,
  onLoadSampleHouseA,
  onLoadSampleTownhouse,
  onLoadSampleC16,
  onOpenSaved,
  onRenameSaved,
  onDeleteSaved,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const commitRename = (id: string) => {
    const clean = draftName.trim();
    if (clean) onRenameSaved(id, clean);
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <button
          type="button"
          onClick={onOpenImport}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] md:min-h-[40px]"
        >
          <FolderOpen className="h-4 w-4" />
          <span>Nạp bản vẽ / JSON…</span>
        </button>
      </div>

      <section className="space-y-2 border-t border-[var(--line)] pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
            Thư viện đã lưu
          </h3>
          <span className="tabular-nums text-xs font-semibold text-[var(--mute)]">
            {savedPlans.length}
          </span>
        </div>

        {!savedPlans.length ? (
          <p className="rounded-lg bg-[var(--surface-muted)]/60 px-3 py-2.5 text-[13px] leading-relaxed text-[var(--mute)]">
            Chưa có bản lưu nào. Bấm nút Lưu ở thanh trên để giữ dự án vào Thư viện.
          </p>
        ) : (
          <div className="space-y-2">
            {savedPlans.map((entry) => {
              const isEditing = editingId === entry.id;
              const isConfirmingDelete = confirmDeleteId === entry.id;
              return (
                <div
                  key={entry.id}
                  className={`flex flex-col gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
                    isConfirmingDelete
                      ? 'border-red-300 bg-red-50/70'
                      : 'border-[var(--line)] bg-white'
                  }`}
                >
                  {isEditing ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(entry.id);
                      }}
                    >
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        autoFocus
                        aria-label="Tên dự án mới"
                        className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--accent)] bg-white px-2.5 py-1.5 text-[13px] outline-none md:min-h-[34px]"
                      />
                      <button
                        type="submit"
                        aria-label="Lưu tên"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white md:h-[34px] md:w-[34px]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Hủy đổi tên"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--mute)] md:h-[34px] md:w-[34px]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : isConfirmingDelete ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-[13px] font-medium text-[#912018]">
                        Xóa bản lưu “{entry.name}”?
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSaved(entry.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[44px] rounded-lg bg-[#b42318] px-3 text-xs font-semibold text-white hover:bg-[#912018] md:min-h-[34px]"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSaved(entry)}
                        className="min-h-[44px] min-w-0 flex-1 text-left md:min-h-[36px]"
                      >
                        <div className="truncate text-[13px] font-semibold text-[var(--ink)]">
                          {entry.name}
                        </div>
                        <div className="tabular-nums text-xs text-[var(--mute)]">
                          {entry.levelCount} tầng · {entry.widthM}×{entry.depthM} m
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setDraftName(entry.name);
                          setEditingId(entry.id);
                        }}
                        title="Đổi tên dự án"
                        aria-label="Đổi tên dự án"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] md:h-[34px] md:w-[34px]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setConfirmDeleteId(entry.id);
                        }}
                        title="Xóa bản lưu"
                        aria-label="Xóa bản lưu"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg text-[#b42318]/80 hover:bg-red-50 hover:text-[#b42318] md:h-[34px] md:w-[34px]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-2 border-t border-[var(--line)] pt-3">
        <h3 className="text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
          Mẫu có sẵn
        </h3>
        <div className="space-y-2">
          {[
            { label: 'Nhà phố 5×10 (PA A)', sub: 'Nhiều tầng · thang 21 bậc', onClick: onLoadSampleHouseA },
            { label: 'Nhà phố 3 tầng cũ', sub: 'Mẫu nhà phố 3 tầng', onClick: onLoadSampleTownhouse },
            { label: 'Căn hộ C-16', sub: 'Căn hộ 1 mặt sàn', onClick: onLoadSampleC16 },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-muted)]/40 md:min-h-[42px]"
            >
              <Home className="h-4 w-4 shrink-0 text-[var(--mute)]" />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-[var(--ink)]">{item.label}</div>
                <div className="truncate text-xs text-[var(--mute)]">{item.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
