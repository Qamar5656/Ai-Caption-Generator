import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Film,
  FolderOpen,
  Languages,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../constants/presets';
import { CaptionSegment, CaptionStyle } from '../types/captions';
import { renderCaptionOnCanvas, RenderedBounds } from '../utils/canvasRenderer';
import { SavedProjectMeta } from '../utils/projectStorage';
import { formatDisplayTime } from '../utils/subtitleFormatters';

interface VideoPreviewStageProps {
  videoUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement>;
  segments: CaptionSegment[];
  style: CaptionStyle;
  currentTime: number;
  duration: number;
  onTimeUpdate: (time: number) => void;
  onLoadedMetadata: (duration: number, width: number, height: number) => void;
  onUpdateStyle: (next: CaptionStyle) => void;
  onSelectVideoFile: (files: File[]) => void;
  editorClips: SavedProjectMeta[];
  onSelectEditorClip: (projectId: string) => void;
  onGenerateAI?: () => void;
  onLoadDemo?: () => void;
  isTranscribing?: boolean;
  compactMobile?: boolean;
  // Project switcher & saved projects gallery props
  activeProjectName?: string;
  activeProjectId?: string | null;
  savedProjects?: SavedProjectMeta[];
  onOpenProject?: (projectId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onNewProject?: () => void;
  onOpenProjectsModal?: () => void;
  selectedLanguage?: string;
  onChangeLanguage?: (langCode: string) => void;
}

function formatAgo(ts: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  videoUrl,
  videoRef,
  segments,
  style,
  currentTime,
  duration,
  onTimeUpdate,
  onLoadedMetadata,
  onUpdateStyle,
  onSelectVideoFile,
  editorClips,
  onSelectEditorClip,
  onGenerateAI,
  onLoadDemo,
  isTranscribing = false,
  compactMobile = false,
  activeProjectName,
  activeProjectId,
  savedProjects = [],
  onOpenProject,
  onDeleteProject,
  onNewProject,
  onOpenProjectsModal,
  selectedLanguage = '',
  onChangeLanguage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastBoundsRef = useRef<RenderedBounds | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [videoDims, setVideoDims] = useState({ width: 1080, height: 1920 });
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);
  const [isHoveringCaption, setIsHoveringCaption] = useState(false);
  const [isDropActive, setIsDropActive] = useState(false);

  const drawOverlay = useCallback(
    (timeToRender: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw snap center guides while dragging
      if (isDraggingCaption) {
        ctx.save();
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = Math.max(2, canvas.width * 0.0025);
        if (Math.abs(style.positionX - 50) < 2) {
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
          ctx.beginPath();
          ctx.moveTo(canvas.width / 2, 0);
          ctx.lineTo(canvas.width / 2, canvas.height);
          ctx.stroke();
        }
        if (Math.abs(style.positionY - 50) < 2) {
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
          ctx.beginPath();
          ctx.moveTo(0, canvas.height / 2);
          ctx.lineTo(canvas.width, canvas.height / 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      const bounds = renderCaptionOnCanvas(
        ctx,
        canvas.width,
        canvas.height,
        segments,
        style,
        timeToRender
      );
      lastBoundsRef.current = bounds;

      // Subtle interactive selection frame on hover/drag
      if (bounds && (isHoveringCaption || isDraggingCaption)) {
        ctx.save();
        ctx.strokeStyle = isDraggingCaption
          ? 'rgba(139, 92, 246, 0.95)'
          : 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = Math.max(2, canvas.width * 0.0025);
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(bounds.x - 6, bounds.y - 6, bounds.width + 12, bounds.height + 12);
        ctx.restore();
      }
    },
    [segments, style, isDraggingCaption, isHoveringCaption]
  );

  // Redraw whenever segments, style, or paused currentTime changes
  useEffect(() => {
    drawOverlay(currentTime);
  }, [currentTime, drawOverlay]);

  // Smooth 60fps animation loop while video is playing
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (vid && !vid.paused && !vid.ended) {
        onTimeUpdate(vid.currentTime);
        drawOverlay(vid.currentTime);
        rafId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawOverlay, onTimeUpdate, videoRef]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  };

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, pctX: 50, pctY: 80, hitPad: 20 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const pctX = Math.max(8, Math.min(92, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const pctY = Math.max(8, Math.min(94, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    const screenPadPx = e.pointerType === 'touch' ? 28 : 14;
    const hitPad = screenPadPx * Math.max(scaleX, scaleY);
    return { x, y, pctX, pctY, hitPad };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, hitPad } = getCanvasCoords(e);
    const b = lastBoundsRef.current;
    if (
      b &&
      x >= b.x - hitPad &&
      x <= b.x + b.width + hitPad &&
      y >= b.y - hitPad &&
      y <= b.y + b.height + hitPad
    ) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDraggingCaption(true);
    } else {
      togglePlay();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, pctX, pctY, hitPad } = getCanvasCoords(e);
    if (isDraggingCaption) {
      e.preventDefault();
      const snappedX = Math.abs(pctX - 50) < 2 ? 50 : Number(pctX.toFixed(1));
      const snappedY = Math.abs(pctY - 50) < 2 ? 50 : Number(pctY.toFixed(1));
      onUpdateStyle({
        ...style,
        positionX: snappedX,
        positionY: snappedY,
      });
      return;
    }

    if (e.pointerType !== 'touch') {
      const b = lastBoundsRef.current;
      const inside = Boolean(
        b &&
          x >= b.x - hitPad &&
          x <= b.x + b.width + hitPad &&
          y >= b.y - hitPad &&
          y <= b.y + b.height + hitPad
      );
      if (inside !== isHoveringCaption) {
        setIsHoveringCaption(inside);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingCaption) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setIsDraggingCaption(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDropActive(false);
    const files = Array.from(e.dataTransfer.files || []).filter((file) => file.type.startsWith('video/'));
    if (files.length) onSelectVideoFile(files);
  };

  return (
    <div
      className="flex flex-1 flex-col h-full min-h-0 bg-zinc-950 overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDropActive(true);
      }}
      onDragLeave={() => setIsDropActive(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files || []).filter((file) => file.type.startsWith('video/'));
          if (files.length) onSelectVideoFile(files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Prominent Active Project Switcher Bar when a video is open */}
      {videoUrl && !compactMobile && (
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/60 px-3 sm:px-4 py-2">
          <button
            type="button"
            onClick={onOpenProjectsModal}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:border-violet-500/60 hover:bg-zinc-800 transition min-w-0"
            title="Click to view or switch saved projects"
          >
            <FolderOpen className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-[240px]">
              {activeProjectName || 'Current Project'}
            </span>
            <span className="rounded-full bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold text-violet-300 shrink-0">
              {savedProjects.length} saved
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenProjectsModal}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition"
            >
              Switch Project
            </button>
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 active:scale-95 transition shadow shadow-violet-600/20"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Project</span>
            </button>
          </div>
        </div>
      )}

      {videoUrl && editorClips.length > 1 && (
        <div className="shrink-0 flex items-center gap-2 overflow-x-auto border-b border-zinc-800 bg-zinc-950 px-3 py-2 sm:px-4">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Clips</span>
          {editorClips.map((clip, index) => (
            <button
              key={clip.id}
              type="button"
              onClick={() => onSelectEditorClip(clip.id)}
              title={`Open clip ${index + 1}: ${clip.name}`}
              className={`max-w-48 shrink-0 truncate rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                clip.id === activeProjectId
                  ? 'border-violet-500 bg-violet-500/20 text-violet-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {index + 1}. {clip.name}
            </button>
          ))}
        </div>
      )}

      {/* Main Viewport Area */}
      <div
        className={`relative flex-1 min-h-0 flex flex-col items-center ${
          !videoUrl ? 'overflow-y-auto justify-start py-6 px-3 sm:px-6' : 'overflow-hidden justify-center'
        } ${videoUrl ? (compactMobile ? 'p-2 sm:p-4 lg:p-6' : 'p-3 sm:p-5 md:p-6') : ''}`}
      >
        {!videoUrl ? (
          <div className="w-full max-w-2xl mx-auto space-y-6 my-auto">
            {/* Upload New Video Dropzone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`w-full cursor-pointer rounded-2xl sm:rounded-3xl border-2 border-dashed p-6 sm:p-9 text-center transition ${
                isDropActive
                  ? 'border-violet-500 bg-violet-500/10 scale-[1.01]'
                  : 'border-zinc-800 bg-zinc-900/40 active:bg-zinc-900/80 hover:border-violet-500/60 hover:bg-zinc-900/70'
              }`}
            >
              <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600/25 to-fuchsia-600/25 border border-violet-500/30 text-violet-400">
                <Upload className="h-7 w-7 sm:h-8 sm:w-8" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-zinc-100">
                Start a New Video Project
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                Choose one or several <span className="text-zinc-200 font-medium">MP4, MOV, or WebM</span> clips. Each clip is added as its own switchable project and saved in this browser.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500 active:scale-[0.99] transition">
                <Film className="h-4 w-4" /> Choose Video Clips
              </div>
            </div>

            {/* Earlier Saved Projects Gallery Directly on the Start Screen! */}
            {savedProjects.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs sm:text-sm font-bold text-zinc-200 flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-violet-400" />
                    Your Earlier Saved Projects ({savedProjects.length})
                  </h4>
                  {savedProjects.length > 4 && onOpenProjectsModal && (
                    <button
                      type="button"
                      onClick={onOpenProjectsModal}
                      className="text-xs font-semibold text-violet-400 hover:text-violet-300"
                    >
                      View All →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {savedProjects.slice(0, 6).map((proj) => (
                    <div
                      key={proj.id}
                      onClick={() => onOpenProject?.(proj.id)}
                      className="group flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 hover:border-violet-500/60 hover:bg-zinc-900 transition cursor-pointer"
                    >
                      <div className="relative h-14 w-20 shrink-0 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
                        {proj.thumbnailDataUrl ? (
                          <img
                            src={proj.thumbnailDataUrl}
                            alt={proj.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Film className="h-5 w-5 text-zinc-600" />
                        )}
                        {proj.duration > 0 && (
                          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-mono text-zinc-200">
                            {formatDisplayTime(proj.duration)}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-zinc-100 truncate group-hover:text-violet-300 transition">
                          {proj.name}
                        </p>
                        <div className="mt-1 flex items-center gap-2.5 text-[11px] text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <Subtitles className="h-3 w-3 text-violet-400" />
                            {proj.segments.length} captions
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <Clock className="h-3 w-3" />
                            {formatAgo(proj.updatedAt)}
                          </span>
                        </div>
                      </div>

                      {onDeleteProject && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteProject(proj.id);
                          }}
                          title="Delete saved project"
                          className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 transition shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-center w-full h-full min-h-0 gap-2.5">
            <div className="relative flex items-center justify-center w-full flex-1 min-h-0">
              <div
                style={{
                  aspectRatio: `${videoDims.width} / ${videoDims.height}`,
                }}
                className="relative max-h-full max-w-full rounded-xl sm:rounded-2xl overflow-hidden bg-black shadow-2xl ring-1 ring-zinc-800"
              >
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  muted={isMuted}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    const w = v.videoWidth || 1080;
                    const h = v.videoHeight || 1920;
                    setVideoDims({ width: w, height: h });
                    onLoadedMetadata(v.duration, w, h);
                  }}
                  className="h-full w-full object-contain block"
                />

                {/* Synchronized High-DPI Caption Canvas Overlay (touch-none enables smooth finger dragging) */}
                <canvas
                  ref={canvasRef}
                  width={videoDims.width}
                  height={videoDims.height}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ touchAction: 'none' }}
                  className={`absolute inset-0 h-full w-full touch-none ${
                    isDraggingCaption
                      ? 'cursor-grabbing'
                      : isHoveringCaption
                      ? 'cursor-grab'
                      : 'cursor-pointer'
                  }`}
                />

                {/* Subtle Drag Hint Badge */}
                {segments.length > 0 && !compactMobile && (
                  <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-md border border-white/10 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-zinc-300">
                    <Move className="h-3 w-3 text-violet-400" />
                    <span>
                      {Math.round(style.positionX)}%, {Math.round(style.positionY)}%
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile Quick Language Picker + Generate CTA right on the Video Stage */}
            {segments.length === 0 && !compactMobile && onGenerateAI && (
              <div className="flex lg:hidden flex-col items-center justify-center gap-2 shrink-0 pt-0.5 w-full max-w-sm">
                {onChangeLanguage && (
                  <div className="flex items-center gap-2 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-1.5">
                    <Languages className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                    <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
                      Caption Language:
                    </span>
                    <select
                      value={selectedLanguage}
                      disabled={isTranscribing}
                      onChange={(e) => onChangeLanguage(e.target.value)}
                      className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-zinc-100 focus:outline-none"
                    >
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code} className="bg-zinc-900 text-zinc-100">
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={onGenerateAI}
                    disabled={isTranscribing}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-violet-600/25 active:scale-[0.98] disabled:opacity-40 transition"
                  >
                    <Wand2 className="h-4 w-4" />
                    {isTranscribing ? 'Generating Captions...' : 'Auto-Generate Captions (AI)'}
                  </button>
                  {onLoadDemo && !isTranscribing && (
                    <button
                      onClick={onLoadDemo}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-zinc-200 active:bg-zinc-800 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Demo
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Playback & Timeline Bar */}
      {videoUrl && (
        <div
          className={`shrink-0 border-t border-zinc-800/90 bg-zinc-900/90 ${
            compactMobile ? 'px-3 py-1.5 space-y-1' : 'px-3 sm:px-4 py-2.5 sm:py-3 space-y-2'
          }`}
        >
          {/* Interactive Timeline with Caption Segment Ticks */}
          <div className="relative flex items-center">
            <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-zinc-800 overflow-hidden">
              {duration > 0 &&
                segments.map((seg) => {
                  const left = (seg.start / duration) * 100;
                  const width = Math.max(0.4, ((seg.end - seg.start) / duration) * 100);
                  return (
                    <div
                      key={seg.id}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      className="absolute top-0 bottom-0 bg-violet-500/45"
                    />
                  );
                })}
            </div>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.02}
              value={currentTime}
              onChange={(e) => {
                const t = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = t;
                onTimeUpdate(t);
              }}
              className="relative z-10 w-full accent-violet-500 cursor-pointer h-5 bg-transparent"
            />
          </div>

          {/* Transport Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              <button
                onClick={togglePlay}
                className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white hover:bg-violet-500 active:scale-95 transition shadow"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>

              <button
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = 0;
                    onTimeUpdate(0);
                  }
                }}
                title="Restart from 0:00"
                className="rounded-lg p-1.5 sm:p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                onClick={() => setIsMuted(!isMuted)}
                className="rounded-lg p-1.5 sm:p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
              >
                {isMuted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <span className="text-[11px] sm:text-xs font-mono text-zinc-300 truncate">
                {formatDisplayTime(currentTime)}{' '}
                <span className="text-zinc-500">/ {formatDisplayTime(duration)}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden md:inline text-[11px] text-zinc-500 font-mono">
                {videoDims.width}×{videoDims.height}
              </span>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 active:bg-zinc-600 transition"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload New</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
