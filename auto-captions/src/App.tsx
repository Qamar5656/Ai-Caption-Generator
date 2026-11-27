import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Palette,
  Settings,
  Sparkles,
  Subtitles,
  Video,
} from 'lucide-react';
import { CaptionEditorPanel } from './components/CaptionEditorPanel';
import { ExportModal } from './components/ExportModal';
import { SettingsModal } from './components/SettingsModal';
import { StyleCustomizerPanel } from './components/StyleCustomizerPanel';
import { VideoPreviewStage } from './components/VideoPreviewStage';
import { DEFAULT_CAPTION_STYLE } from './constants/presets';
import {
  checkNetlifyServerKey,
  generateDemoCaptions,
  transcribeVideoFile,
} from './services/transcribeService';
import {
  ApiSettings,
  CaptionSegment,
  CaptionStyle,
  ExportProgress,
  TranscriptionProgress,
} from './types/captions';
import {
  exportToASS,
  exportToSRT,
  exportToVTT,
  flattenSegmentsToWords,
  groupWordsIntoSegments,
} from './utils/subtitleFormatters';
import { exportBurnedVideoMp4 } from './utils/videoExporter';

const STORAGE_SETTINGS_KEY = 'captioncraft_api_settings_v1';
const STORAGE_STYLE_KEY = 'captioncraft_caption_style_v1';

const ENV_GROQ_KEY = (import.meta.env.VITE_GROQ_API_KEY || '').trim();
const ENV_OPENAI_KEY = (import.meta.env.VITE_OPENAI_API_KEY || '').trim();

const DEFAULT_SETTINGS: ApiSettings = {
  provider: 'groq',
  groqApiKey: ENV_GROQ_KEY,
  openaiApiKey: ENV_OPENAI_KEY,
  language: '',
  wordsPerCaption: 4,
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const App: React.FC = () => {
  // Persisted settings & style (automatically picks up VITE_GROQ_API_KEY from .env if set)
  const [settings, setSettings] = useState<ApiSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw) as Partial<ApiSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        groqApiKey: parsed.groqApiKey?.trim() || ENV_GROQ_KEY,
        openaiApiKey: parsed.openaiApiKey?.trim() || ENV_OPENAI_KEY,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [style, setStyle] = useState<CaptionStyle>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_STYLE_KEY);
      return raw ? { ...DEFAULT_CAPTION_STYLE, ...JSON.parse(raw) } : DEFAULT_CAPTION_STYLE;
    } catch {
      return DEFAULT_CAPTION_STYLE;
    }
  });

  const [hasNetlifyServerKey, setHasNetlifyServerKey] = useState(false);

  // Video & Captions State
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState({ duration: 0, width: 1080, height: 1920 });
  const [currentTime, setCurrentTime] = useState(0);
  const [segments, setSegments] = useState<CaptionSegment[]>([]);

  // Async Status & Modals
  const [transcription, setTranscription] = useState<TranscriptionProgress>({
    stage: 'idle',
    currentChunk: 0,
    totalChunks: 0,
    percent: 0,
    message: '',
  });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    active: false,
    percent: 0,
    stage: '',
  });

  // Mobile layout active pane
  const [mobilePane, setMobilePane] = useState<'captions' | 'preview' | 'style'>('preview');

  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    checkNetlifyServerKey().then(setHasNetlifyServerKey);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STYLE_KEY, JSON.stringify(style));
    } catch {
      // Ignore storage quota errors
    }
  }, [style]);

  // Spacebar play/pause shortcut when not typing in inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && videoRef.current) {
        e.preventDefault();
        if (videoRef.current.paused) {
          videoRef.current.play().catch(() => { });
        } else {
          videoRef.current.pause();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectVideo = (file: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setCurrentTime(0);
    setErrorBanner(null);
    setTranscription({
      stage: 'idle',
      currentChunk: 0,
      totalChunks: 0,
      percent: 0,
      message: '',
    });
  };

  const isApiReady =
    hasNetlifyServerKey ||
    (settings.provider === 'groq' && Boolean(settings.groqApiKey.trim())) ||
    (settings.provider === 'openai' && Boolean(settings.openaiApiKey.trim()));

  const handleGenerateCaptions = async () => {
    if (!videoFile) return;
    if (!isApiReady) {
      setIsSettingsOpen(true);
      return;
    }

    setErrorBanner(null);
    try {
      const result = await transcribeVideoFile(
        videoFile,
        settings,
        hasNetlifyServerKey,
        setTranscription
      );
      setSegments(result.segments);
      setMobilePane('preview');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to transcribe video.';
      setErrorBanner(msg);
      setTranscription({
        stage: 'error',
        currentChunk: 0,
        totalChunks: 0,
        percent: 0,
        message: msg,
      });
    }
  };

  const handleLoadDemoCaptions = () => {
    const demo = generateDemoCaptions(videoMeta.duration, settings.wordsPerCaption);
    setSegments(demo.segments);
    setErrorBanner(null);
    if (videoRef.current) {
      videoRef.current.currentTime = 0.3;
      videoRef.current.play().catch(() => { });
    }
  };

  const handleChangeWordsPerCaption = (count: number) => {
    setSettings((prev) => ({ ...prev, wordsPerCaption: count }));
    if (segments.length > 0) {
      const words = flattenSegmentsToWords(segments);
      setSegments(groupWordsIntoSegments(words, count));
    }
  };

  const baseFileName = videoFile
    ? videoFile.name.replace(/\.[^/.]+$/, '')
    : 'captioned-video';

  const handleExportMp4 = async () => {
    if (!videoFile || segments.length === 0) return;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }

    const abortController = new AbortController();
    exportAbortRef.current = abortController;
    setErrorBanner(null);

    try {
      const mp4Blob = await exportBurnedVideoMp4(
        videoFile,
        segments,
        style,
        setExportProgress,
        abortController.signal
      );
      const ext = mp4Blob.type.includes('webm') ? 'webm' : 'mp4';
      downloadBlob(mp4Blob, `${baseFileName}-captioned.${ext}`);
      setIsExportOpen(false);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to export video.'
        );
      }
      setExportProgress({ active: false, percent: 0, stage: '' });
    }
  };

  const handleCancelMp4 = () => {
    exportAbortRef.current?.abort();
    setExportProgress({ active: false, percent: 0, stage: '' });
  };

  const isTranscribing =
    transcription.stage === 'extracting-audio' ||
    transcription.stage === 'transcribing' ||
    transcription.stage === 'grouping';

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Top Studio Header */}
      <header className="flex h-13 sm:h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-3 sm:px-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-600/25">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-white truncate">
                CaptionCraft
              </span>
              <span className="hidden sm:inline-block rounded-md bg-violet-500/15 border border-violet-500/30 px-1.5 py-0.5 text-[10px] font-bold text-violet-300">
                STUDIO
              </span>
            </div>
            <p className="hidden sm:block text-[11px] text-zinc-500">
              Unlimited AI Video Captions • Browser MP4 Burn-In
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* API Readiness Pill */}
          <button
            onClick={() => setIsSettingsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition ${isApiReady
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
          >
            {isApiReady ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden md:inline">
                  {hasNetlifyServerKey && !settings.groqApiKey
                    ? 'Netlify AI Ready'
                    : settings.provider === 'groq'
                      ? 'Groq Free AI Ready'
                      : 'OpenAI Ready'}
                </span>
                <span className="md:hidden">AI Ready</span>
              </>
            ) : (
              <>
                <Settings className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Set Free API Key</span>
                <span className="sm:hidden">API Key</span>
              </>
            )}
          </button>

          {isApiReady && (
            <button
              onClick={() => setIsSettingsOpen(true)}
              title="AI & Language Settings"
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 transition"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={() => setIsExportOpen(true)}
            disabled={segments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Live Transcription Status / Error Banner */}
      {isTranscribing && (
        <div className="shrink-0 border-b border-violet-500/30 bg-violet-950/40 px-3 sm:px-4 py-2">
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-violet-200 min-w-0">
              <Loader2 className="h-4 w-4 animate-spin text-violet-400 shrink-0" />
              <span className="truncate">{transcription.message}</span>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-40">
              <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  style={{ width: `${transcription.percent}%` }}
                  className="h-full bg-violet-400 transition-all duration-300"
                />
              </div>
              <span className="text-[11px] font-mono text-violet-300">
                {transcription.percent}%
              </span>
            </div>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="shrink-0 border-b border-red-500/30 bg-red-950/40 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-red-200 min-w-0">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span className="break-words">{errorBanner}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="rounded-lg bg-red-500/20 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/30"
            >
              Check API Key
            </button>
            <button
              onClick={() => setErrorBanner(null)}
              className="text-xs text-red-300 hover:text-white px-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Studio Workspace:
          - Desktop (lg+): 3 columns side-by-side (Captions | Video | Style)
          - Mobile (<lg): Split-screen live preview on top when editing Captions or Style, or full-screen on Video tab! */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col lg:grid lg:grid-cols-[360px_1fr_360px]">
        {/* Center Video Preview Stage (order-1 on mobile so live preview stays docked above editor drawers!) */}
        <div
          className={`order-1 lg:order-2 flex flex-col overflow-hidden lg:h-full lg:max-h-none lg:flex-1 ${mobilePane === 'preview'
            ? 'flex-1 min-h-0'
            : videoUrl
              ? 'max-h-[35dvh] sm:max-h-[40dvh] shrink-0 border-b border-zinc-800 lg:border-b-0'
              : 'hidden lg:flex'
            }`}
        >
          <VideoPreviewStage
            videoUrl={videoUrl}
            videoRef={videoRef}
            segments={segments}
            style={style}
            currentTime={currentTime}
            duration={videoMeta.duration}
            onTimeUpdate={setCurrentTime}
            onLoadedMetadata={(duration, width, height) =>
              setVideoMeta({ duration, width, height })
            }
            onUpdateStyle={setStyle}
            onSelectVideoFile={handleSelectVideo}
            onGenerateAI={handleGenerateCaptions}
            onLoadDemo={handleLoadDemoCaptions}
            isTranscribing={isTranscribing}
            compactMobile={mobilePane !== 'preview'}
          />
        </div>

        {/* Left Column: Transcript & Word Timing Editor */}
        <div
          className={`order-2 lg:order-1 ${mobilePane === 'captions' ? 'flex flex-1 min-h-0' : 'hidden'
            } lg:flex flex-col lg:h-full overflow-hidden`}
        >
          <CaptionEditorPanel
            segments={segments}
            currentTime={currentTime}
            videoDuration={videoMeta.duration}
            wordsPerCaption={settings.wordsPerCaption}
            onChangeWordsPerCaption={handleChangeWordsPerCaption}
            onUpdateSegments={setSegments}
            onSeek={(t) => {
              if (videoRef.current) videoRef.current.currentTime = t;
              setCurrentTime(t);
            }}
            onGenerateAI={handleGenerateCaptions}
            onLoadDemo={handleLoadDemoCaptions}
            isTranscribing={isTranscribing}
            hasVideo={Boolean(videoUrl)}
          />
        </div>

        {/* Right Column: Presets, Typography, Colors & Position Controls */}
        <div
          className={`order-3 lg:order-3 ${mobilePane === 'style' ? 'flex flex-1 min-h-0' : 'hidden'
            } lg:flex flex-col lg:h-full overflow-hidden`}
        >
          <StyleCustomizerPanel style={style} onChange={setStyle} />
        </div>
      </main>

      {/* Mobile / Small Tablet Bottom Switcher (respects iPhone home indicator safe-area) */}
      <nav className="flex lg:hidden shrink-0 border-t border-zinc-800 bg-zinc-950 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {[
          { id: 'captions' as const, label: 'Captions', Icon: Subtitles },
          { id: 'preview' as const, label: 'Video Stage', Icon: Video },
          { id: 'style' as const, label: 'Style & Pos', Icon: Palette },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setMobilePane(id)}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${mobilePane === id
              ? 'bg-violet-600/20 text-violet-300'
              : 'text-zinc-400 active:text-zinc-200'
              }`}
          >
            <Icon className="h-4 w-4 mb-0.5" />
            {label}
          </button>
        ))}
      </nav>

      {/* Modals */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSave={setSettings}
        hasNetlifyServerKey={hasNetlifyServerKey}
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        exportProgress={exportProgress}
        onExportMp4={handleExportMp4}
        onCancelMp4={handleCancelMp4}
        onExportSrt={() => {
          const srt = exportToSRT(segments, style);
          downloadBlob(new Blob([srt], { type: 'text/plain;charset=utf-8' }), `${baseFileName}.srt`);
        }}
        onExportVtt={() => {
          const vtt = exportToVTT(segments, style);
          downloadBlob(new Blob([vtt], { type: 'text/vtt;charset=utf-8' }), `${baseFileName}.vtt`);
        }}
        onExportAss={() => {
          const ass = exportToASS(segments, style, videoMeta.width, videoMeta.height);
          downloadBlob(new Blob([ass], { type: 'text/plain;charset=utf-8' }), `${baseFileName}.ass`);
        }}
        hasCaptions={segments.length > 0}
        hasVideo={Boolean(videoFile)}
      />
    </div>
  );
};

export default App;
