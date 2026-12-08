import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  FileUp,
  Languages,
  Merge,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../constants/presets';
import { CaptionSegment } from '../types/captions';
import {
  formatDisplayTime,
  parseSRT,
  syncSegmentWordsFromText,
} from '../utils/subtitleFormatters';

interface CaptionEditorPanelProps {
  segments: CaptionSegment[];
  currentTime: number;
  videoDuration: number;
  wordsPerCaption: number;
  selectedLanguage: string;
  onChangeLanguage: (langCode: string) => void;
  onChangeWordsPerCaption: (count: number) => void;
  onUpdateSegments: (next: CaptionSegment[]) => void;
  onSeek: (time: number) => void;
  onGenerateAI: () => void;
  onLoadDemo: () => void;
  isTranscribing: boolean;
  hasVideo: boolean;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for older mobile WebViews / non-HTTPS contexts
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export const CaptionEditorPanel: React.FC<CaptionEditorPanelProps> = ({
  segments,
  currentTime,
  videoDuration,
  wordsPerCaption,
  selectedLanguage,
  onChangeLanguage,
  onChangeWordsPerCaption,
  onUpdateSegments,
  onSeek,
  onGenerateAI,
  onLoadDemo,
  isTranscribing,
  hasVideo,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedMode, setCopiedMode] = useState<'none' | 'plain' | 'timed'>('none');
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const activeCardRef = useRef<HTMLDivElement | null>(null);

  const activeId = segments.find(
    (s) => currentTime >= s.start && currentTime <= s.end
  )?.id;

  useEffect(() => {
    if (activeCardRef.current) {
      activeCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeId]);

  const handleCopyAll = async (withTimestamps: boolean) => {
    if (segments.length === 0) return;
    const formatted = withTimestamps
      ? segments
        .map((s) => `[${formatDisplayTime(s.start)}] ${s.text.trim()}`)
        .filter(Boolean)
        .join('\n')
      : segments
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join('\n');

    const ok = await copyTextToClipboard(formatted);
    if (ok) {
      setCopiedMode(withTimestamps ? 'timed' : 'plain');
      window.setTimeout(() => setCopiedMode('none'), 2200);
    }
  };

  const handleTextChange = (id: string, newText: string) => {
    onUpdateSegments(
      segments.map((seg) =>
        seg.id === id ? syncSegmentWordsFromText(seg, newText) : seg
      )
    );
  };

  const handleTimeNudge = (id: string, field: 'start' | 'end', delta: number) => {
    onUpdateSegments(
      segments.map((seg) => {
        if (seg.id !== id) return seg;
        const nextStart =
          field === 'start'
            ? Math.max(0, Math.min(seg.end - 0.15, Number((seg.start + delta).toFixed(2))))
            : seg.start;
        const nextEnd =
          field === 'end'
            ? Math.max(seg.start + 0.15, Number((seg.end + delta).toFixed(2)))
            : seg.end;
        return syncSegmentWordsFromText(seg, seg.text, nextStart, nextEnd);
      })
    );
  };

  const handleDelete = (id: string) => {
    onUpdateSegments(segments.filter((s) => s.id !== id));
  };

  const handleAddSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : currentTime;
    const start = Number(Math.min(lastEnd + 0.1, Math.max(0, (videoDuration || 30) - 1)).toFixed(2));
    const end = Number((start + 2.0).toFixed(2));
    const newSeg: CaptionSegment = syncSegmentWordsFromText(
      {
        id: `manual-${Date.now()}`,
        start,
        end,
        text: 'New caption text',
        words: [],
      },
      'New caption text',
      start,
      end
    );
    onUpdateSegments([...segments, newSeg].sort((a, b) => a.start - b.start));
    onSeek(start);
  };

  const handleSplitSegment = (idx: number) => {
    const seg = segments[idx];
    const words = seg.words;
    if (words.length < 2) return;
    const mid = Math.ceil(words.length / 2);
    const firstWords = words.slice(0, mid);
    const secondWords = words.slice(mid);

    const seg1: CaptionSegment = {
      id: `${seg.id}-a`,
      start: firstWords[0].start,
      end: firstWords[firstWords.length - 1].end,
      text: firstWords.map((w) => w.word).join(' '),
      words: firstWords,
    };
    const seg2: CaptionSegment = {
      id: `${seg.id}-b`,
      start: secondWords[0].start,
      end: secondWords[secondWords.length - 1].end,
      text: secondWords.map((w) => w.word).join(' '),
      words: secondWords,
    };

    const copy = [...segments];
    copy.splice(idx, 1, seg1, seg2);
    onUpdateSegments(copy);
  };

  const handleMergeWithNext = (idx: number) => {
    if (idx >= segments.length - 1) return;
    const cur = segments[idx];
    const nxt = segments[idx + 1];
    const combinedWords = [...cur.words, ...nxt.words];
    const merged: CaptionSegment = {
      id: `${cur.id}-m`,
      start: cur.start,
      end: nxt.end,
      text: `${cur.text.trim()} ${nxt.text.trim()}`.trim(),
      words: combinedWords,
    };
    const copy = [...segments];
    copy.splice(idx, 2, merged);
    onUpdateSegments(copy);
  };

  const handleImportSrt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSRT(text);
    if (parsed.length > 0) {
      onUpdateSegments(parsed);
    }
    e.target.value = '';
  };

  const filteredSegments = searchQuery.trim()
    ? segments.filter((s) =>
      s.text.toLowerCase().includes(searchQuery.trim().toLowerCase())
    )
    : segments;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-zinc-900/70 lg:border-r border-zinc-800/90">
      {/* Header & Primary Action (compact on mobile so caption list gets maximum visible height) */}
      <div className="shrink-0 p-2.5 sm:p-4 border-b border-zinc-800 space-y-2 sm:space-y-3">
        <div className="flex items-center justify-between gap-2">
          {/* Header & Primary Action */}
          <div className="shrink-0 p-2.5 sm:p-4 border-b border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 className="text-xs sm:text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                <span>Captions</span>
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-400">
                  {segments.length}
                </span>
              </h2>

              <div className="flex items-center gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={srtInputRef}
                    type="file"
                    accept=".srt"
                    onChange={handleImportSrt}
                    className="hidden"
                  />

                  {/* Collective Copy All Captions Button */}
                  {segments.length > 0 && (
                    <div className="inline-flex items-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => handleCopyAll(false)}
                        title="Copy all captions text at once"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold transition ${copiedMode === 'plain'
                          ? 'bg-emerald-600 text-white'
                          : 'text-emerald-300 hover:bg-emerald-500/20 active:bg-emerald-500/30'
                          }`}
                      >
                        {copiedMode === 'plain' ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy All</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyAll(true)}
                        title="Copy all captions with timestamps"
                        className={`inline-flex items-center gap-0.5 border-l border-emerald-500/25 px-1.5 py-1 text-[11px] font-medium transition ${copiedMode === 'timed'
                          ? 'bg-emerald-600 text-white'
                          : 'text-emerald-300/80 hover:bg-emerald-500/20 hover:text-emerald-200'
                          }`}
                      >
                        {copiedMode === 'timed' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  )}

                  {segments.length > 0 && (
                    <button
                      onClick={onGenerateAI}
                      disabled={!hasVideo || isTranscribing}
                      title="Re-generate captions with AI"
                      className="inline-flex lg:hidden items-center gap-1 rounded-lg bg-violet-600/20 border border-violet-500/40 px-2.5 py-1 text-xs font-semibold text-violet-300 active:bg-violet-600/30 disabled:opacity-40 transition"
                      className="inline-flex lg:hidden items-center gap-1 rounded-lg bg-violet-600/20 border border-violet-500/40 px-2 py-1 text-xs font-semibold text-violet-300 active:bg-violet-600/30 disabled:opacity-40 transition"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      {isTranscribing ? 'AI...' : 'Re-Run AI'}
                      {isTranscribing ? 'AI...' : 'Re-Run'}
                    </button>
                  )}
                  <button
                    onClick={() => srtInputRef.current?.click()}
                    title="Import existing .SRT file"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/60 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/60 px-2 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition"
                  >
                    <FileUp className="h-3.5 w-3.5" /> .SRT
                  </button>
                  <button
                    onClick={handleAddSegment}
                    disabled={!hasVideo}
                    title="Add caption manually"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/60 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 transition"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/60 px-2 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 transition"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Desired Caption Display Language Selector */}
              <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/90 px-2.5 py-1.5">
                <Languages className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
                  Language:
                </span>
                <select
                  value={selectedLanguage}
                  disabled={isTranscribing}
                  onChange={(e) => onChangeLanguage(e.target.value)}
                  className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-zinc-100 focus:outline-none cursor-pointer disabled:opacity-50"
                  title="Choose the language in which you want to display captions"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code} className="bg-zinc-900 text-zinc-100">
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={onGenerateAI}
                disabled={!hasVideo || isTranscribing}
                className={`${segments.length > 0 ? 'hidden lg:flex' : 'flex'
                  } w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed transition`}
              >
                <Wand2 className="h-4 w-4" />
                {isTranscribing
                  ? 'Generating AI Captions...'
                    ? 'Processing AI Captions...'
                    : segments.length > 0
                      ? 'Re-Generate AI Captions'
                      : 'Auto-Generate Captions (AI)'}
              </button>

              {/* Live Words-per-Caption Regrouper + Search */}
              {segments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 sm:py-2">
                    <span className="text-[11px] sm:text-xs text-zinc-400 font-medium whitespace-nowrap">
                      Words: <strong className="text-violet-400">{wordsPerCaption}</strong>
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={wordsPerCaption}
                      onChange={(e) => onChangeWordsPerCaption(Number(e.target.value))}
                      className="flex-1 accent-violet-500 h-1.5 cursor-pointer"
                    />
                  </div>

                  {segments.length > 3 && (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter caption words..."
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Caption Cards List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {segments.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center px-4 py-10">
                  <div className="h-12 w-12 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 mb-3">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-semibold text-zinc-200">No Captions Yet</p>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {hasVideo
                      ? 'Click "Auto-Generate Captions (AI)" above to transcribe your video, or load sample captions to preview styles immediately.'
                      : 'Upload any video first (no length limit!) to generate synced captions.'}
                    ? 'Choose your desired Caption Language above and click "Auto-Generate Captions (AI)", or load sample captions to preview styles immediately.'
                : 'Upload any video first (no length limit!) to generate synced captions in your chosen language.'}
                  </p>
                  {hasVideo && (
                    <button
                      onClick={onLoadDemo}
                      className="mt-4 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 transition"
                    >
                      Try Instant Demo Captions
                    </button>
                  )}
                </div>
              ) : (
                filteredSegments.map((seg) => {
                  const realIndex = segments.findIndex((s) => s.id === seg.id);
                  const isActive = seg.id === activeId;

                  return (
                    <div
                      key={seg.id}
                      ref={isActive ? activeCardRef : null}
                      onClick={() => onSeek(seg.start + 0.02)}
                      className={`group rounded-xl border p-3 transition cursor-pointer ${isActive
                        ? 'border-violet-500 bg-violet-500/10 shadow-md shadow-violet-500/5'
                        : 'border-zinc-800/90 bg-zinc-950/60 hover:border-zinc-700'
                          ? 'border-violet-500 bg-violet-500/10 shadow-md shadow-violet-500/5'
                          : 'border-zinc-800/90 bg-zinc-950/60 hover:border-zinc-700'
                        }`}
                    >
                      {/* Timing & Quick Actions Row */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                        <div
                          className="flex flex-wrap items-center gap-1 text-[11px] font-mono text-zinc-400"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Clock className="h-3 w-3 text-violet-400 shrink-0" />
                          <div className="inline-flex items-center rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5">
                            <button
                              type="button"
                              onClick={() => handleTimeNudge(seg.id, 'start', -0.1)}
                              className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 rounded"
                              title="-0.1s start"
                            >
                              -
                            </button>
                            <span className="text-zinc-200 px-0.5">{formatDisplayTime(seg.start)}</span>
                            <button
                              type="button"
                              onClick={() => handleTimeNudge(seg.id, 'start', 0.1)}
                              className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 rounded"
                              title="+0.1s start"
                            >
                              +
                            </button>
                          </div>
                          <span>→</span>
                          <div className="inline-flex items-center rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5">
                            <button
                              type="button"
                              onClick={() => handleTimeNudge(seg.id, 'end', -0.1)}
                              className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 rounded"
                              title="-0.1s end"
                            >
                              -
                            </button>
                            <span className="text-zinc-200 px-0.5">{formatDisplayTime(seg.end)}</span>
                            <button
                              type="button"
                              onClick={() => handleTimeNudge(seg.id, 'end', 0.1)}
                              className="px-1.5 py-0.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 rounded"
                              title="+0.1s end"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 opacity-100 lg:opacity-70 lg:group-hover:opacity-100 transition"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {seg.words.length >= 2 && (
                            <button
                              type="button"
                              onClick={() => handleSplitSegment(realIndex)}
                              title="Split caption into two"
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 active:bg-zinc-800"
                            >
                              <Scissors className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {realIndex < segments.length - 1 && (
                            <button
                              type="button"
                              onClick={() => handleMergeWithNext(realIndex)}
                              title="Merge with next caption"
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 active:bg-zinc-800"
                            >
                              <Merge className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(seg.id)}
                            title="Delete caption"
                            className="rounded-md p-1.5 text-zinc-400 hover:bg-red-500/20 hover:text-red-400 active:bg-red-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Editable Textarea */}
                      {/* Editable Textarea (dir="auto" automatically aligns Urdu/Arabic RTL and English LTR) */}
                      <textarea
                        dir="auto"
                        rows={Math.max(1, Math.ceil(seg.text.length / 34))}
                        value={seg.text}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleTextChange(seg.id, e.target.value)}
                        className="w-full resize-none rounded-lg border border-transparent bg-zinc-900/70 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-violet-500 focus:bg-zinc-900 focus:outline-none"
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>
          );
};

