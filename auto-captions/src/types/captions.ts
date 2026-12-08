export interface CaptionWord {
  id: string;
  word: string;
  start: number; // seconds
  end: number;   // seconds
}

export interface CaptionSegment {
  id: string;
  start: number; // seconds
  end: number;   // seconds
  text: string;
  words: CaptionWord[];
}

export type TextTransformMode = 'none' | 'uppercase' | 'lowercase';
export type CaptionAnimationMode = 'none' | 'karaoke-color' | 'karaoke-box' | 'pop-word' | 'fade';
export type TextAlignMode = 'left' | 'center' | 'right';

export interface CaptionStyle {
  presetId: string;
  fontFamily: string;
  fontSize: number;          // percentage-scaled base size for 1080p height (e.g., 56 = 56px at 1080p)
  fontWeight: number;        // 400 - 900
  italic: boolean;
  textTransform: TextTransformMode;
  textAlign: TextAlignMode;
  lineHeight: number;        // multiplier, e.g. 1.25
  letterSpacing: number;     // px at 1080p

  // Colors
  textColor: string;         // hex e.g. #FFFFFF
  activeWordColor: string;   // hex e.g. #FACC15 (used in karaoke modes)
  activeBoxColor: string;    // hex e.g. #7C3AED (used in karaoke-box mode)
  activeBoxRadius: number;   // px at 1080p

  // Outline / Stroke
  strokeColor: string;       // hex e.g. #000000
  strokeWidth: number;       // px at 1080p (0 = none)

  // Drop Shadow / Glow
  shadowColor: string;       // hex
  shadowBlur: number;        // px at 1080p
  shadowOffsetX: number;     // px at 1080p
  shadowOffsetY: number;     // px at 1080p
  shadowOpacity: number;     // 0 - 1

  // Background Box behind whole caption block
  backgroundEnabled: boolean;
  backgroundColor: string;   // hex
  backgroundOpacity: number; // 0 - 1
  backgroundPaddingX: number;// px at 1080p
  backgroundPaddingY: number;// px at 1080p
  backgroundRadius: number;  // px at 1080p

  // Position (normalized 0..100% of video frame)
  positionX: number;         // 0 to 100 (50 = centered horizontally)
  positionY: number;         // 0 to 100 (82 = standard lower-bottom, 50 = middle, 15 = top)
  maxWidthPercent: number;   // 30 to 95% of video width

  // Animation / Display Mode
  animation: CaptionAnimationMode;
  singleWordMode: boolean;   // Show only 1 active word at a time if true
}

export interface StylePreset {
  id: string;
  name: string;
  badge: string;
  previewBg: string;
  style: CaptionStyle;
}

export type TranscriptionProvider = 'groq' | 'openai';

export interface ApiSettings {
  provider: TranscriptionProvider;
  groqApiKey: string;
  openaiApiKey: string;
  language: string; // '' for auto-detect, or ISO-639-1 like 'en', 'ur', 'hi', 'es', 'ar'
  wordsPerCaption: number; // 1 - 12
}

export interface TranscriptionProgress {
  stage: 'idle' | 'extracting-audio' | 'transcribing' | 'translating' | 'grouping' | 'done' | 'error';
  currentChunk: number;
  totalChunks: number;
  percent: number;
  message: string;
}

export interface ExportProgress {
  active: boolean;
  percent: number;
  stage: string;
  etaSeconds?: number;
}

