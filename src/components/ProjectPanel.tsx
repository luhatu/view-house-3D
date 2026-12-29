import React, { useState } from 'react';
import { Check, FilePlus, FolderOpen, Home, Pencil, Trash2, X } from 'lucide-react';
import type { SavedPlanEntry } from '../core/savedPlans';

interface ProjectPanelProps {
  savedPlans: SavedPlanEntry[];
  onOpenImport: () => void;
  onCreateBlank: () => void;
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
  onCreateBlank,
  onLoadSampleHouseA,
  onLoadSampleTownhouse,
  onLoadSampleC16,
  onOpenSaved,
  onRenameSaved,
  onDeleteSaved,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const commitRename = (id: string) => {
    const clean = draftName.trim();
    if (clean) onRenameSaved(id, clean);
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <button
          type="button"
          onClick={onOpenImport}
          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
        >
          <FolderOpen className="h-4 w-4" />
          <span>Nạp bản vẽ / JSON…</span>
        </button>
        <button
          type="button"
          onClick={onCreateBlank}
          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          <FilePlus className="h-4 w-4 text-[var(--accent)]" />
          <span>Tạo bản trống</span>
        </button>
      </div>

      <section className="space-y-1.5 border-t border-[var(--line)] pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold tracking-wide text-[var(--mute)] uppercase">
            Thư viện đã lưu
          </h3>
          <span className="tabular-nums text-[10px] font-semibold text-[var(--mute)]">
            {savedPlans.length}
          </span>
        </div>

        {!savedPlans.length ? (
          <p className="rounded-lg bg-[var(--surface-muted)]/60 px-2.5 py-2 text-[11px] leading-relaxed text-[var(--mute)]">
            Chưa có bản lưu nào. Bấm nút Lưu ở thanh trên để giữ dự án vào Thư viện.
          </p>
        ) : (
          <div className="space-y-1.5">
            {savedPlans.map((entry) => {
              const isEditing = editingId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-white px-2 py-1.5"
                >
                  {isEditing ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-1"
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
                        className="min-w-0 flex-1 rounded-lg border border-[var(--accent)] px-2 py-1 text-xs outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Lưu tên"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Hủy đổi tên"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] text-[var(--mute)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSaved(entry)}
                        className="min-h-[36px] min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold text-[var(--ink)]">
                          {entry.name}
                        </div>
                        <div className="tabular-nums text-[10px] text-[var(--mute)]">
                          {entry.levelCount} tầng · {entry.widthM}×{entry.depthM} m
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(entry.name);
                          setEditingId(entry.id);
                        }}
                        title="Đổi tên dự án"
                        aria-label="Đổi tên dự án"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSaved(entry.id)}
                        title="Xóa bản lưu"
                        aria-label="Xóa bản lưu"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#b42318]/80 hover:bg-red-50 hover:text-[#b42318]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-1.5 border-t border-[var(--line)] pt-3">
        <h3 className="text-[11px] font-bold tracking-wide text-[var(--mute)] uppercase">
          Mẫu có sẵn
        </h3>
        <div className="space-y-1.5">
          {[
            { label: 'Nhà phố 5×10 (PA A)', sub: 'Nhiều tầng · thang 21 bậc', onClick: onLoadSampleHouseA },
            { label: 'Nhà phố 3 tầng cũ', sub: 'Mẫu nhà phố 3 tầng', onClick: onLoadSampleTownhouse },
            { label: 'Căn hộ C-16', sub: 'Căn hộ 1 mặt sàn', onClick: onLoadSampleC16 },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-[var(--line)] bg-white px-2.5 py-2 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-muted)]/40"
            >
              <Home className="h-4 w-4 shrink-0 text-[var(--mute)]" />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[var(--ink)]">{item.label}</div>
                <div className="truncate text-[10px] text-[var(--mute)]">{item.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
