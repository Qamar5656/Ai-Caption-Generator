import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Move,
  Palette,
  RotateCcw,
  Sparkles,
  Type,
} from 'lucide-react';
import { AVAILABLE_FONTS, STYLE_PRESETS } from '../constants/presets';
import {
  CaptionAnimationMode,
  CaptionStyle,
  TextTransformMode,
} from '../types/captions';

interface StyleCustomizerPanelProps {
  style: CaptionStyle;
  onChange: (next: CaptionStyle) => void;
}

type CustomizerTab = 'presets' | 'typography' | 'position';

export const StyleCustomizerPanel: React.FC<StyleCustomizerPanelProps> = ({
  style,
  onChange,
}) => {
  const [activeTab, setActiveTab] = useState<CustomizerTab>('presets');

  const update = <K extends keyof CaptionStyle>(key: K, value: CaptionStyle[K]) => {
    onChange({ ...style, [key]: value });
  };

  const resetCurrentPreset = () => {
    const found = STYLE_PRESETS.find((p) => p.id === style.presetId) || STYLE_PRESETS[0];
    onChange({ ...found.style });
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-zinc-900/70 lg:border-l border-zinc-800/90">
      {/* Sub-navigation Tabs */}
      <div className="shrink-0 p-2.5 sm:p-3 border-b border-zinc-800">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-950 p-1 border border-zinc-800/80">
          <button
            onClick={() => setActiveTab('presets')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'presets'
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Presets
          </button>
          <button
            onClick={() => setActiveTab('typography')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'typography'
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Palette className="h-3.5 w-3.5" /> Style
          </button>
          <button
            onClick={() => setActiveTab('position')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'position'
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Move className="h-3.5 w-3.5" /> Position
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-4 sm:space-y-5">
        {activeTab === 'presets' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Choose a Caption Style
              </p>
              <button
                onClick={resetCurrentPreset}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
                title="Reset tweaks to preset defaults"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
              {STYLE_PRESETS.map((preset) => {
                const isSelected = style.presetId === preset.id;
                const pStyle = preset.style;
                return (
                  <button
                    key={preset.id}
                    onClick={() =>
                      onChange({
                        ...preset.style,
                        // Preserve user's X/Y position if they dragged it manually? Resetting Y to preset feels natural, keep X=50
                      })
                    }
                    className={`group relative overflow-hidden rounded-xl border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-violet-500 bg-gradient-to-br ' +
                          preset.previewBg +
                          ' ring-1 ring-violet-500/40'
                        : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-zinc-200">{preset.name}</span>
                      <span className="rounded-full bg-zinc-900/90 border border-zinc-700/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                        {preset.badge}
                      </span>
                    </div>

                    {/* Live Mini Preview of the Typography */}
                    <div className="flex items-center justify-center rounded-lg bg-zinc-950/80 py-3 px-2 border border-zinc-800/60">
                      <span
                        style={{
                          fontFamily: `"${pStyle.fontFamily}", sans-serif`,
                          fontWeight: pStyle.fontWeight,
                          fontStyle: pStyle.italic ? 'italic' : 'normal',
                          textTransform: pStyle.textTransform,
                          color: pStyle.textColor,
                          WebkitTextStroke:
                            pStyle.strokeWidth > 0
                              ? `${Math.min(2, pStyle.strokeWidth * 0.18)}px ${pStyle.strokeColor}`
                              : undefined,
                          backgroundColor: pStyle.backgroundEnabled
                            ? pStyle.backgroundColor
                            : undefined,
                          padding: pStyle.backgroundEnabled ? '3px 10px' : undefined,
                          borderRadius: pStyle.backgroundEnabled ? '6px' : undefined,
                        }}
                        className="text-base tracking-wide select-none"
                      >
                        AUTO{' '}
                        <span
                          style={{
                            color: pStyle.activeWordColor,
                            backgroundColor:
                              pStyle.animation === 'karaoke-box'
                                ? pStyle.activeBoxColor
                                : undefined,
                            padding:
                              pStyle.animation === 'karaoke-box' ? '2px 7px' : undefined,
                            borderRadius:
                              pStyle.animation === 'karaoke-box' ? '6px' : undefined,
                          }}
                        >
                          CAPTIONS
                        </span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'typography' && (
          <div className="space-y-5">
            {/* Animation Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Word Animation & Karaoke
              </label>
              <select
                value={style.animation}
                onChange={(e) =>
                  update('animation', e.target.value as CaptionAnimationMode)
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="pop-word">Active Word Pop + Highlight (Hormozi)</option>
                <option value="karaoke-box">Active Word Pill Box (TikTok)</option>
                <option value="karaoke-color">Active Word Color Highlight</option>
                <option value="fade">Smooth Segment Fade</option>
                <option value="none">Classic Static Subtitle</option>
              </select>

              <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 cursor-pointer">
                <span className="text-xs font-medium text-zinc-300">
                  Single-Word Punch Mode (1 word at a time)
                </span>
                <input
                  type="checkbox"
                  checked={style.singleWordMode}
                  onChange={(e) => update('singleWordMode', e.target.checked)}
                  className="h-4 w-4 accent-violet-500 rounded"
                />
              </label>
            </div>

            {/* Font Family & Size */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Type className="h-3.5 w-3.5" /> Font & Text
              </div>

              <select
                value={style.fontFamily}
                onChange={(e) => update('fontFamily', e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                {AVAILABLE_FONTS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Font Size</span>
                  <span className="font-mono text-zinc-200">{style.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={120}
                  value={style.fontSize}
                  onChange={(e) => update('fontSize', Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Weight</label>
                  <select
                    value={style.fontWeight}
                    onChange={(e) => update('fontWeight', Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value={500}>Medium (500)</option>
                    <option value={600}>SemiBold (600)</option>
                    <option value={700}>Bold (700)</option>
                    <option value={800}>ExtraBold (800)</option>
                    <option value={900}>Black (900)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Case</label>
                  <select
                    value={style.textTransform}
                    onChange={(e) =>
                      update('textTransform', e.target.value as TextTransformMode)
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="none">Normal Case</option>
                    <option value="uppercase">UPPERCASE</option>
                    <option value="lowercase">lowercase</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 cursor-pointer">
                <span className="text-xs text-zinc-300">Italic Style</span>
                <input
                  type="checkbox"
                  checked={style.italic}
                  onChange={(e) => update('italic', e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
              </label>
            </div>

            {/* Colors */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Colors & Highlights
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                  <span className="block text-[11px] text-zinc-400 mb-1.5">Base Text</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={style.textColor}
                      onChange={(e) => update('textColor', e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <span className="text-xs font-mono text-zinc-300 uppercase">
                      {style.textColor}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                  <span className="block text-[11px] text-zinc-400 mb-1.5">Active Word</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={style.activeWordColor}
                      onChange={(e) => update('activeWordColor', e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <span className="text-xs font-mono text-zinc-300 uppercase">
                      {style.activeWordColor}
                    </span>
                  </div>
                </div>

                {style.animation === 'karaoke-box' && (
                  <div className="col-span-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                    <span className="block text-[11px] text-zinc-400 mb-1.5">
                      Active Word Pill Background
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={style.activeBoxColor}
                        onChange={(e) => update('activeBoxColor', e.target.value)}
                        className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                      />
                      <span className="text-xs font-mono text-zinc-300 uppercase">
                        {style.activeBoxColor}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Outline / Stroke & Shadow */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Outline & Shadow
              </p>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={style.strokeColor}
                    onChange={(e) => update('strokeColor', e.target.value)}
                    className="h-7 w-8 cursor-pointer rounded bg-transparent"
                  />
                  <span className="text-xs text-zinc-300">Outline Width</span>
                </div>
                <span className="text-xs font-mono text-zinc-300">{style.strokeWidth}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                value={style.strokeWidth}
                onChange={(e) => update('strokeWidth', Number(e.target.value))}
                className="w-full accent-violet-500"
              />

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={style.shadowColor}
                    onChange={(e) => update('shadowColor', e.target.value)}
                    className="h-7 w-8 cursor-pointer rounded bg-transparent"
                  />
                  <span className="text-xs text-zinc-300">Drop Shadow / Glow</span>
                </div>
                <span className="text-xs font-mono text-zinc-300">{style.shadowBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={style.shadowBlur}
                onChange={(e) => {
                  const blur = Number(e.target.value);
                  onChange({
                    ...style,
                    shadowBlur: blur,
                    shadowOpacity: blur === 0 ? 0 : Math.max(0.65, style.shadowOpacity),
                  });
                }}
                className="w-full accent-violet-500"
              />
            </div>

            {/* Background Backdrop Box */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Caption Backdrop Box
                </span>
                <input
                  type="checkbox"
                  checked={style.backgroundEnabled}
                  onChange={(e) => update('backgroundEnabled', e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
              </label>

              {style.backgroundEnabled && (
                <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-400">Box Color</span>
                    <input
                      type="color"
                      value={style.backgroundColor}
                      onChange={(e) => update('backgroundColor', e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded bg-transparent"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-400">Box Opacity</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(style.backgroundOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(style.backgroundOpacity * 100)}
                      onChange={(e) =>
                        update('backgroundOpacity', Number(e.target.value) / 100)
                      }
                      className="w-full accent-violet-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'position' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs text-violet-200">
              <strong>Touch & Mouse Drag:</strong> Tap and drag the captions directly on the video preview above to move them anywhere!
            </div>

            {/* Quick Placement Zones */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Quick Screen Zones
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Top Safe', x: 50, y: 16 },
                  { label: 'Upper Mid', x: 50, y: 32 },
                  { label: 'Center', x: 50, y: 50 },
                  { label: 'Reels / Shorts', x: 50, y: 76 },
                  { label: 'Lower Third', x: 50, y: 83 },
                  { label: 'Cinema Bottom', x: 50, y: 90 },
                ].map((zone) => {
                  const active =
                    Math.abs(style.positionX - zone.x) <= 3 &&
                    Math.abs(style.positionY - zone.y) <= 3;
                  return (
                    <button
                      key={zone.label}
                      onClick={() =>
                        onChange({ ...style, positionX: zone.x, positionY: zone.y })
                      }
                      className={`rounded-xl border py-2.5 px-2 text-xs font-semibold transition ${
                        active
                          ? 'border-violet-500 bg-violet-500/20 text-white'
                          : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {zone.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fine-Tune Sliders */}
            <div className="space-y-4 border-t border-zinc-800/80 pt-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Horizontal Position (X)</span>
                  <span className="font-mono text-zinc-200">{Math.round(style.positionX)}%</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={92}
                  value={style.positionX}
                  onChange={(e) => update('positionX', Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Vertical Position (Y)</span>
                  <span className="font-mono text-zinc-200">{Math.round(style.positionY)}%</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={94}
                  value={style.positionY}
                  onChange={(e) => update('positionY', Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Max Line Width</span>
                  <span className="font-mono text-zinc-200">{style.maxWidthPercent}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={95}
                  value={style.maxWidthPercent}
                  onChange={(e) => update('maxWidthPercent', Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
            </div>

            {/* Text Alignment */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Text Alignment
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'left' as const, label: 'Left', Icon: AlignLeft },
                  { id: 'center' as const, label: 'Center', Icon: AlignCenter },
                  { id: 'right' as const, label: 'Right', Icon: AlignRight },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    onClick={() => update('textAlign', id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition ${
                      style.textAlign === id
                        ? 'border-violet-500 bg-violet-500/20 text-white'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

