import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Palette,
  Settings,
  Sparkles,
  Subtitles,
  Video,
} from 'lucide-react';
import { AnalyticsModal } from './components/AnalyticsModal';
import { CaptionEditorPanel } from './components/CaptionEditorPanel';
import { ExportModal } from './components/ExportModal';
import { ProjectsModal } from './components/ProjectsModal';
import { SettingsModal } from './components/SettingsModal';
import { StyleCustomizerPanel } from './components/StyleCustomizerPanel';
import { VideoPreviewStage } from './components/VideoPreviewStage';
import { DEFAULT_CAPTION_STYLE, getLanguageOption } from './constants/presets';
import { trackFirstPartyVisit } from './services/analyticsService';
import {
  checkNetlifyServerKey,
  generateDemoCaptions,
  transcribeVideoFile,
} from './services/transcribeService';
import { translateCaptionSegments } from './services/translateService';
import {
  ApiSettings,
  CaptionSegment,
  CaptionStyle,
  ExportProgress,
  TranscriptionProgress,
} from './types/captions';
import {
  captureVideoThumbnail,
  createBrowserProject,
  deleteBrowserProject,
  listBrowserProjects,
  loadBrowserProject,
  SavedProjectMeta,
  updateBrowserProjectMeta,
} from './utils/projectStorage';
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
const STORAGE_ACTIVE_PROJECT_KEY = 'captioncraft_active_project_id_v1';
const STORAGE_OWNER_MODE_KEY = 'captioncraft_owner_analytics_v1';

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

function makeProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  // Browser IndexedDB Saved Projects State
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isRestoringProject, setIsRestoringProject] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [isProjectsOpen, setIsProjectsOpen] = useState(false);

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
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isOwnerMode, setIsOwnerMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_OWNER_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const logoTapCountRef = useRef<{ count: number; lastTap: number }>({
    count: 0,
    lastTap: 0,
  });
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    active: false,
    percent: 0,
    stage: '',
  });

  // Mobile layout active pane
  const [mobilePane, setMobilePane] = useState<'captions' | 'preview' | 'style'>('preview');

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoUrlRef = useRef<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const activeMetaRef = useRef<SavedProjectMeta | null>(null);
  const rawSegmentsRef = useRef<CaptionSegment[] | null>(null);

  useEffect(() => {
    videoUrlRef.current = videoUrl;
  }, [videoUrl]);

  useEffect(() => {
    checkNetlifyServerKey().then(setHasNetlifyServerKey);
    trackFirstPartyVisit();

    // Private owner-only access via /admin, ?admin, or #admin
    const path = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    if (path === '/admin' || params.has('admin') || window.location.hash === '#admin') {
      setIsOwnerMode(true);
      setIsAnalyticsOpen(true);
      try {
        localStorage.setItem(STORAGE_OWNER_MODE_KEY, '1');
      } catch {
        // Ignore
      }
      window.history.replaceState({}, '', '/');
    }
  }, []);

  // Restore saved projects & automatically reopen last active project from this device's IndexedDB!
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listBrowserProjects();
        if (cancelled) return;
        setSavedProjects(list);

        const storedActiveId = localStorage.getItem(STORAGE_ACTIVE_PROJECT_KEY);
        if (storedActiveId === '__none__') {
          setIsRestoringProject(false);
          return;
        }

        const targetId =
          list.find((p) => p.id === storedActiveId)?.id || list[0]?.id || null;

        if (targetId) {
          const loaded = await loadBrowserProject(targetId);
          if (!cancelled && loaded) {
            const nextUrl = URL.createObjectURL(loaded.file);
            activeMetaRef.current = loaded.meta;
            setActiveProjectId(loaded.meta.id);
            setVideoFile(loaded.file);
            setVideoUrl(nextUrl);
            setVideoMeta({
              duration: loaded.meta.duration || 0,
              width: loaded.meta.width || 1080,
              height: loaded.meta.height || 1920,
            });
            setSegments(loaded.meta.segments || []);
        rawSegmentsRef.current = loaded.meta.segments || null;
            setStyle(loaded.meta.style || DEFAULT_CAPTION_STYLE);
            setSettings((prev) => ({
              ...prev,
              wordsPerCaption: loaded.meta.wordsPerCaption || prev.wordsPerCaption,
            }));
            setSaveStatus('saved');
            localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, loaded.meta.id);
          }
        }
      } catch (err) {
        console.warn('Could not restore project from browser storage:', err);
      } finally {
        if (!cancelled) setIsRestoringProject(false);
      }
    })();

    return () => {
      cancelled = true;
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
    };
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

  // Debounced auto-save of captions, style, video dimensions & word grouping into browser IndexedDB
  useEffect(() => {
    if (isRestoringProject || !activeProjectId || !activeMetaRef.current) return;

    setSaveStatus('saving');
    const timer = window.setTimeout(async () => {
      if (!activeMetaRef.current || activeMetaRef.current.id !== activeProjectId) return;
      const updatedMeta: SavedProjectMeta = {
        ...activeMetaRef.current,
        duration: videoMeta.duration || activeMetaRef.current.duration,
        width: videoMeta.width || activeMetaRef.current.width,
        height: videoMeta.height || activeMetaRef.current.height,
        segments,
        style,
        wordsPerCaption: settings.wordsPerCaption,
        updatedAt: Date.now(),
      };
      activeMetaRef.current = updatedMeta;

      try {
        await updateBrowserProjectMeta(updatedMeta);
        setSavedProjects((prev) => {
          const filtered = prev.filter((p) => p.id !== updatedMeta.id);
          return [updatedMeta, ...filtered];
        });
        setSaveStatus('saved');
      } catch (err) {
        console.warn('Auto-save failed:', err);
        setSaveStatus('idle');
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    isRestoringProject,
    activeProjectId,
    segments,
    style,
    videoMeta,
    settings.wordsPerCaption,
  ]);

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

  const handleSelectVideo = async (file: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '') || 'Untitled Video';
    const newId = makeProjectId();
    const now = Date.now();

    setVideoFile(file);
    setVideoUrl(nextUrl);
    setSegments([]);
    rawSegmentsRef.current = null;
    setCurrentTime(0);
    setErrorBanner(null);
    setTranscription({
      stage: 'idle',
      currentChunk: 0,
      totalChunks: 0,
      percent: 0,
      message: '',
    });

    const initialMeta: SavedProjectMeta = {
      id: newId,
      name: cleanTitle,
      fileName: file.name,
      mimeType: file.type || 'video/mp4',
      fileSize: file.size,
      duration: 0,
      width: 1080,
      height: 1920,
      segments: [],
      style,
      wordsPerCaption: settings.wordsPerCaption,
      createdAt: now,
      updatedAt: now,
    };

    activeMetaRef.current = initialMeta;
    setActiveProjectId(newId);
    setSaveStatus('saving');
    try {
      localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, newId);
    } catch {
      // Ignore
    }

    try {
      const thumb = await captureVideoThumbnail(file);
      const latestMeta =
        activeMetaRef.current?.id === newId ? activeMetaRef.current : initialMeta;
      const metaWithThumb: SavedProjectMeta = {
        ...latestMeta,
        thumbnailDataUrl: thumb,
      };
      activeMetaRef.current = metaWithThumb;
      await createBrowserProject(metaWithThumb, file);
      const updatedList = await listBrowserProjects();
      setSavedProjects(updatedList);
      setSaveStatus('saved');
    } catch (err) {
      console.warn('Could not store video in browser IndexedDB:', err);
      setSaveStatus('idle');
    }
  };

  const handleSelectVideoFiles = async (files: File[]) => {
    const videos = files.filter((file) => file.type.startsWith('video/'));
    if (!videos.length) return;

    // The active editor works on one video project at a time. Import the first
    // selection as active and save any additional selections as separate projects.
    await handleSelectVideo(videos[0]);
    for (const file of videos.slice(1)) {
      const now = Date.now();
      const meta: SavedProjectMeta = {
        id: makeProjectId(),
        name: file.name.replace(/\.[^/.]+$/, '') || 'Untitled Video',
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        fileSize: file.size,
        duration: 0,
        width: 1080,
        height: 1920,
        segments: [],
        style,
        wordsPerCaption: settings.wordsPerCaption,
        createdAt: now,
        updatedAt: now,
      };
      try {
        meta.thumbnailDataUrl = await captureVideoThumbnail(file);
        await createBrowserProject(meta, file);
      } catch (err) {
        console.warn(`Could not store ${file.name} in browser project storage:`, err);
      }
    }
    setSavedProjects(await listBrowserProjects());
  };

  const handleOpenProject = useCallback(
    async (projectId: string) => {
      try {
        const loaded = await loadBrowserProject(projectId);
        if (!loaded) {
          setErrorBanner('Could not find that saved project in browser storage.');
          return;
        }
        if (videoUrl) URL.revokeObjectURL(videoUrl);
        const nextUrl = URL.createObjectURL(loaded.file);
        activeMetaRef.current = loaded.meta;
        setActiveProjectId(loaded.meta.id);
        setVideoFile(loaded.file);
        setVideoUrl(nextUrl);
        setVideoMeta({
          duration: loaded.meta.duration || 0,
          width: loaded.meta.width || 1080,
          height: loaded.meta.height || 1920,
        });
        setSegments(loaded.meta.segments || []);
        rawSegmentsRef.current = loaded.meta.segments || null;
        setStyle(loaded.meta.style || DEFAULT_CAPTION_STYLE);
        setSettings((prev) => ({
          ...prev,
          wordsPerCaption: loaded.meta.wordsPerCaption || prev.wordsPerCaption,
        }));
        setCurrentTime(0);
        setErrorBanner(null);
        setSaveStatus('saved');
        localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, loaded.meta.id);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to open saved project.'
        );
      }
    },
    [videoUrl]
  );

  const handleNewProject = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    activeMetaRef.current = null;
    setActiveProjectId(null);
    setVideoFile(null);
    setVideoUrl(null);
    setSegments([]);
    setCurrentTime(0);
    setErrorBanner(null);
    setSaveStatus('idle');
    setMobilePane('preview');
    try {
      localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, '__none__');
    } catch {
      // Ignore
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await deleteBrowserProject(projectId);
      const remaining = await listBrowserProjects();
      setSavedProjects(remaining);

      if (projectId === activeProjectId) {
        if (remaining.length > 0) {
          await handleOpenProject(remaining[0].id);
        } else {
          handleNewProject();
        }
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleRenameProject = async (projectId: string, newName: string) => {
    const found = savedProjects.find((p) => p.id === projectId);
    if (!found) return;
    const updated: SavedProjectMeta = { ...found, name: newName, updatedAt: Date.now() };
    if (activeMetaRef.current?.id === projectId) {
      activeMetaRef.current = updated;
    }
    await updateBrowserProjectMeta(updated);
    const refreshed = await listBrowserProjects();
    setSavedProjects(refreshed);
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
      rawSegmentsRef.current = result.rawSegments;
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
    rawSegmentsRef.current = demo.segments;
    setSegments(demo.segments);
    setErrorBanner(null);
    if (videoRef.current) {
      videoRef.current.currentTime = 0.3;
      videoRef.current.play().catch(() => { });
    }
  };

  const handleChangeLanguage = async (langCode: string) => {
    const nextSettings = { ...settings, language: langCode };
    setSettings(nextSettings);

    // If captions are already displayed on screen, dynamically convert/translate them right away!
    if (segments.length === 0) return;

    const sourceSegments =
      rawSegmentsRef.current && rawSegmentsRef.current.length > 0
        ? rawSegmentsRef.current
        : segments;

    if (!rawSegmentsRef.current) {
      rawSegmentsRef.current = segments;
    }

    if (!langCode) {
      setSegments(sourceSegments);
      return;
    }

    if (!isApiReady) {
      setIsSettingsOpen(true);
      return;
    }

    const langLabel = getLanguageOption(langCode).label;
    setErrorBanner(null);
    setTranscription({
      stage: 'translating',
      currentChunk: 0,
      totalChunks: 1,
      percent: 25,
      message: `Converting captions into ${langLabel}...`,
    });

    try {
      const converted = await translateCaptionSegments(
        sourceSegments,
        langCode,
        nextSettings,
        hasNetlifyServerKey,
        (done, total) => {
          setTranscription({
            stage: 'translating',
            currentChunk: done,
            totalChunks: total,
            percent: Math.min(98, 25 + Math.round((done / Math.max(1, total)) * 70)),
            message: `Converting captions into ${langLabel}...`,
          });
        }
      );
      setSegments(converted);
      setTranscription({
        stage: 'done',
        currentChunk: 1,
        totalChunks: 1,
        percent: 100,
        message: `Displayed in ${langLabel}`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to convert captions language.';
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

  const handleChangeWordsPerCaption = (count: number) => {
    setSettings((prev) => ({ ...prev, wordsPerCaption: count }));
    if (segments.length > 0) {
      const words = flattenSegmentsToWords(segments);
      setSegments(groupWordsIntoSegments(words, count));
    }
  };

  const baseFileName =
    activeMetaRef.current?.name ||
    (videoFile ? videoFile.name.replace(/\.[^/.]+$/, '') : 'captioned-video');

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
    transcription.stage === 'translating' ||
    transcription.stage === 'grouping';

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Top Studio Header */}
      <header className="flex h-13 sm:h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-2.5 sm:px-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div
            onClick={() => {
              const now = Date.now();
              const prev = logoTapCountRef.current;
              const nextCount = now - prev.lastTap < 700 ? prev.count + 1 : 1;
              logoTapCountRef.current = { count: nextCount, lastTap: now };
              if (nextCount >= 5) {
                logoTapCountRef.current = { count: 0, lastTap: 0 };
                setIsOwnerMode(true);
                setIsAnalyticsOpen(true);
                try {
                  localStorage.setItem(STORAGE_OWNER_MODE_KEY, '1');
                } catch {
                  // Ignore
                }
              }
            }}
            className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-600/25 select-none"
          >
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-sm font-extrabold tracking-tight text-white truncate">
                CaptionCraft
              </span>
              {activeProjectId && saveStatus !== 'idle' && (
                <span className="hidden md:inline-flex items-center gap-1 rounded-md bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                  {saveStatus === 'saving' ? (
                    <>
                      <Loader2 className="h-2.5 w-2.5 animate-spin text-violet-400" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check className="h-2.5 w-2.5 text-emerald-400" />
                      Saved
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="hidden sm:block text-[11px] text-zinc-500 truncate">
              {activeMetaRef.current
                ? `Active: ${activeMetaRef.current.name}`
                : 'Unlimited AI Video Captions • Auto-Saved in Browser'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Saved Browser Projects Button (clearly labeled on both mobile & desktop) */}
          <button
            onClick={() => setIsProjectsOpen(true)}
            title="View & Switch Saved Projects"
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 active:bg-violet-500/30 transition"
          >
            <FolderOpen className="h-3.5 w-3.5 text-violet-400" />
            <span>Projects</span>
            <span className="rounded-full bg-violet-500/30 px-1.5 py-0.2 text-[10px] font-bold text-white">
              {savedProjects.length}
            </span>
          </button>

          {/* Owner-Only Traffic & Country Geography Button (hidden from regular visitors!) */}
          {isOwnerMode && (
            <button
              onClick={() => setIsAnalyticsOpen(true)}
              title="Owner Traffic & Visitor Country Geography"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/20 active:bg-sky-500/25 transition"
            >
              <BarChart3 className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden md:inline">Traffic</span>
            </button>
          )}

          {/* API Readiness Pill */}
          <button
            onClick={() => setIsSettingsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2 sm:px-3 py-1.5 text-xs font-semibold transition ${isApiReady
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
          >
            {isApiReady ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden lg:inline">
                  {hasNetlifyServerKey && !settings.groqApiKey
                    ? 'Netlify AI Ready'
                    : settings.provider === 'groq'
                      ? 'Groq Free AI'
                      : 'OpenAI Ready'}
                </span>
              </>
            ) : (
              <>
                <Settings className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Set API Key</span>
              </>
            )}
          </button>

          <button
            onClick={() => setIsExportOpen(true)}
            disabled={segments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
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

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col lg:grid lg:grid-cols-[360px_1fr_360px]">
        {/* Center Video Preview Stage */}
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
            onSelectVideoFile={handleSelectVideoFiles}
            onGenerateAI={handleGenerateCaptions}
            onLoadDemo={handleLoadDemoCaptions}
            isTranscribing={isTranscribing}
            compactMobile={mobilePane !== 'preview'}
            activeProjectName={activeMetaRef.current?.name}
            savedProjects={savedProjects}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onNewProject={handleNewProject}
            onOpenProjectsModal={() => setIsProjectsOpen(true)}
            selectedLanguage={settings.language}
            onChangeLanguage={handleChangeLanguage}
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
            selectedLanguage={settings.language}
            onChangeLanguage={handleChangeLanguage}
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

      {/* Mobile / Small Tablet Bottom Switcher */}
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
      <AnalyticsModal
        isOpen={isAnalyticsOpen}
        onClose={() => setIsAnalyticsOpen(false)}
        onHideOwnerButton={() => {
          setIsOwnerMode(false);
          setIsAnalyticsOpen(false);
          try {
            localStorage.removeItem(STORAGE_OWNER_MODE_KEY);
          } catch {
            // Ignore
          }
        }}
      />

      <ProjectsModal
        isOpen={isProjectsOpen}
        onClose={() => setIsProjectsOpen(false)}
        projects={savedProjects}
        activeProjectId={activeProjectId}
        onOpenProject={handleOpenProject}
        onDeleteProject={handleDeleteProject}
        onRenameProject={handleRenameProject}
        onNewProject={handleNewProject}
      />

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
