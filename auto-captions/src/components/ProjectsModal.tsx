import React, { useState } from 'react';
import {
  Check,
  Clock,
  Film,
  FolderOpen,
  HardDrive,
  Pencil,
  Plus,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import { formatDisplayTime } from '../utils/subtitleFormatters';
import { SavedProjectMeta } from '../utils/projectStorage';

interface ProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: SavedProjectMeta[];
  activeProjectId: string | null;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onNewProject: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeDate(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onOpenProject,
  onDeleteProject,
  onRenameProject,
  onNewProject,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!isOpen) return null;

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameProject(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">
                Saved Projects ({projects.length})
              </h2>
              <p className="text-xs text-zinc-400 flex items-center gap-1">
                <HardDrive className="h-3 w-3 text-emerald-400" />
                Stored privately in this device&apos;s browser (works offline &amp; on Netlify)
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Top Action Bar */}
        <div className="shrink-0 px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-2">
          <p className="text-xs text-zinc-400">
            Every edit &amp; style tweak auto-saves automatically.
          </p>
          <button
            onClick={() => {
              onNewProject();
              onClose();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500 active:scale-95 transition"
          >
            <Plus className="h-3.5 w-3.5" /> New Project
          </button>
        </div>

        {/* Projects List */}
        <div className="flex-1 overflow-y-auto p-4 sm:px-6 sm:pb-6 space-y-2.5">
          {projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/50 p-8 text-center">
              <Film className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-zinc-300">No Saved Projects Yet</p>
              <p className="text-xs text-zinc-500 mt-1">
                As soon as you upload a video, it will be saved right inside this browser automatically!
              </p>
            </div>
          ) : (
            projects.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              const isEditing = editingId === proj.id;

              return (
                <div
                  key={proj.id}
                  onClick={() => {
                    if (!isEditing) {
                      onOpenProject(proj.id);
                      onClose();
                    }
                  }}
                  className={`group flex items-center gap-3 rounded-2xl border p-3 transition cursor-pointer ${
                    isCurrent
                      ? 'border-violet-500 bg-violet-500/10 ring-1 ring-violet-500/30'
                      : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                  }`}
                >
                  {/* Video Thumbnail */}
                  <div className="relative h-16 w-20 shrink-0 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                    {proj.thumbnailDataUrl ? (
                      <img
                        src={proj.thumbnailDataUrl}
                        alt={proj.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Film className="h-6 w-6 text-zinc-600" />
                    )}
                    {proj.duration > 0 && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-mono text-zinc-200">
                        {formatDisplayTime(proj.duration)}
                      </span>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRename(proj.id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5 w-full"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onBlur={() => commitRename(proj.id)}
                            className="flex-1 min-w-0 rounded-lg border border-violet-500 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-violet-600 p-1 text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <h3 className="text-sm font-bold text-zinc-100 truncate">
                            {proj.name}
                          </h3>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-violet-500/25 border border-violet-500/40 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                              Active
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Subtitles className="h-3 w-3 text-violet-400" />
                        {proj.segments.length} captions
                      </span>
                      <span>{formatBytes(proj.fileSize)}</span>
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <Clock className="h-3 w-3" />
                        {formatRelativeDate(proj.updatedAt)}
                      </span>
                    </div>
                  </div>

                  {/* Rename / Delete Buttons */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(proj.id);
                        setDraftName(proj.name);
                      }}
                      title="Rename project"
                      className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      title="Delete project from browser"
                      className="rounded-lg p-2 text-zinc-400 hover:bg-red-500/20 hover:text-red-400 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

