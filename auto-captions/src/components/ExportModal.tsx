import React from 'react';
import { Download, FileCode2, FileText, Film, Loader2, X } from 'lucide-react';
import { ExportProgress } from '../types/captions';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  exportProgress: ExportProgress;
  onExportMp4: () => void;
  onCancelMp4: () => void;
  onExportSrt: () => void;
  onExportVtt: () => void;
  onExportAss: () => void;
  hasCaptions: boolean;
  hasVideo: boolean;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  exportProgress,
  onExportMp4,
  onCancelMp4,
  onExportSrt,
  onExportVtt,
  onExportAss,
  hasCaptions,
  hasVideo,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">Export Video & Subtitles</h2>
              <p className="text-xs text-zinc-400">100% client-side — zero watermarks</p>
            </div>
          </div>
          {!exportProgress.active && (
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-4">
          {exportProgress.active ? (
            <div className="space-y-4 py-4 text-center">
              <Loader2 className="h-10 w-10 animate-spin text-violet-400 mx-auto" />
              <div>
                <p className="text-sm font-bold text-zinc-100">{exportProgress.stage}</p>
                {exportProgress.etaSeconds !== undefined && exportProgress.etaSeconds > 0 && (
                  <p className="text-xs text-zinc-400 mt-1">
                    Estimated remaining: ~{exportProgress.etaSeconds}s
                  </p>
                )}
              </div>

              <div className="w-full h-3 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  style={{ width: `${exportProgress.percent}%` }}
                  className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-200"
                />
              </div>
              <p className="text-xs font-mono text-violet-300">{exportProgress.percent}%</p>

              <button
                onClick={onCancelMp4}
                className="mt-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 transition"
              >
                Cancel Export
              </button>
            </div>
          ) : (
            <>
              {/* Primary MP4 Burn-in Option */}
              <button
                onClick={onExportMp4}
                disabled={!hasVideo || !hasCaptions}
                className="w-full flex items-center justify-between rounded-2xl border border-violet-500/50 bg-gradient-to-r from-violet-600/20 to-fuchsia-600/20 p-4 text-left hover:border-violet-400 disabled:opacity-40 transition group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-600/30">
                    <Film className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-zinc-100">
                      Download Video with Burned Captions (.MP4)
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Renders fonts, colors, karaoke animations & position in HD
                    </p>
                  </div>
                </div>
              </button>

              <div className="pt-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2.5">
                  Or Download Raw Subtitle Files
                </p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    onClick={onExportSrt}
                    disabled={!hasCaptions}
                    className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-left hover:border-zinc-700 disabled:opacity-40 transition"
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="h-4 w-4 text-sky-400" />
                      <div>
                        <p className="text-xs font-bold text-zinc-200">SubRip Subtitle (.SRT)</p>
                        <p className="text-[11px] text-zinc-500">
                          Universal format for YouTube, Premiere Pro, CapCut
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-zinc-400">.srt</span>
                  </button>

                  <button
                    onClick={onExportVtt}
                    disabled={!hasCaptions}
                    className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-left hover:border-zinc-700 disabled:opacity-40 transition"
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="h-4 w-4 text-emerald-400" />
                      <div>
                        <p className="text-xs font-bold text-zinc-200">WebVTT (.VTT)</p>
                        <p className="text-[11px] text-zinc-500">HTML5 web video players</p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-zinc-400">.vtt</span>
                  </button>

                  <button
                    onClick={onExportAss}
                    disabled={!hasCaptions}
                    className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-left hover:border-zinc-700 disabled:opacity-40 transition"
                  >
                    <div className="flex items-center gap-3">
                      <FileCode2 className="h-4 w-4 text-amber-400" />
                      <div>
                        <p className="text-xs font-bold text-zinc-200">
                          Styled SubStation Alpha (.ASS)
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Preserves font, colors, outline & exact X/Y coordinates
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-zinc-400">.ass</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

