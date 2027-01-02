import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { MAX_SAVED_PLANS, type SavedPlanEntry } from '../core/savedPlans';

interface ProjectPanelProps {
  savedPlans: SavedPlanEntry[];
  activeProjectId: string | null;
  onOpenImport: () => void;
  onOpenSaved: (entry: SavedPlanEntry) => void;
  onRenameSaved: (id: string, name: string) => void;
  onDownloadSaved: (entry: SavedPlanEntry) => void;
  onDeleteSaved: (id: string) => void;
}

export const ProjectPanel: React.FC<ProjectPanelProps> = ({
  savedPlans,
  activeProjectId,
  onOpenImport,
  onOpenSaved,
  onRenameSaved,
  onDownloadSaved,
  onDeleteSaved,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuId) return;
    const onDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuId(null);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuId]);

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
            Dự án của tôi
          </h3>
          <span className="tabular-nums text-xs font-semibold text-[var(--mute)]">
            {savedPlans.length}/{MAX_SAVED_PLANS}
          </span>
        </div>

        {!savedPlans.length ? (
          <p className="rounded-lg bg-[var(--surface-muted)]/60 px-3 py-2.5 text-[13px] leading-relaxed text-[var(--mute)]">
            Chưa có dự án nào. Bấm “Nạp bản vẽ / JSON…” để thêm dự án đầu tiên.
          </p>
        ) : (
          <div className="space-y-2">
            {savedPlans.map((entry) => {
              const isActive = activeProjectId === entry.id;
              const isEditing = editingId === entry.id;
              const isConfirmingDelete = confirmDeleteId === entry.id;
              const isMenuOpen = menuId === entry.id;

              return (
                <div
                  key={entry.id}
                  ref={isMenuOpen ? menuWrapRef : undefined}
                  className={`relative flex flex-col gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
                    isConfirmingDelete
                      ? 'border-red-300 bg-red-50/70'
                      : isActive
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/55'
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
                        Xóa dự án “{entry.name}”?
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
                        onClick={() => {
                          setMenuId(null);
                          onOpenSaved(entry);
                        }}
                        aria-current={isActive ? 'true' : undefined}
                        className="min-h-[44px] min-w-0 flex-1 text-left md:min-h-[36px]"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate text-[13px] font-semibold ${
                              isActive ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                            }`}
                          >
                            {entry.name}
                          </span>
                          {isActive && (
                            <span className="shrink-0 rounded-md bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                              Đang mở
                            </span>
                          )}
                        </div>
                        <div className="tabular-nums text-xs text-[var(--mute)]">
                          {entry.levelCount} tầng · {entry.widthM}×{entry.depthM} m
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMenuId((prev) => (prev === entry.id ? null : entry.id))}
                        aria-expanded={isMenuOpen}
                        aria-label={`Tùy chọn dự án ${entry.name}`}
                        title="Tùy chọn dự án"
                        className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg transition-colors md:h-[34px] md:w-[34px] ${
                          isMenuOpen
                            ? 'bg-white text-[var(--accent)] shadow-xs'
                            : 'text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute top-full right-2 z-30 mt-1 w-40 rounded-xl border border-[var(--line)] bg-white p-1 shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null);
                              setConfirmDeleteId(null);
                              setDraftName(entry.name);
                              setEditingId(entry.id);
                            }}
                            className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[var(--mute)]" />
                            <span>Đổi tên</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null);
                              onDownloadSaved(entry);
                            }}
                            className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[34px]"
                          >
                            <Download className="h-3.5 w-3.5 text-[var(--mute)]" />
                            <span>Tải JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null);
                              setEditingId(null);
                              setConfirmDeleteId(entry.id);
                            }}
                            className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-[#b42318] hover:bg-red-50 md:min-h-[34px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
