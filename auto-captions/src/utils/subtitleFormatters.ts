import { CaptionSegment, CaptionStyle, CaptionWord } from '../types/captions';

/**
 * Regroups a flat stream of word-level timestamps into clean, natural caption segments
 * respecting both max words per caption and natural pauses/punctuation.
 */
export function groupWordsIntoSegments(
  words: CaptionWord[],
  maxWordsPerSegment: number = 4
): CaptionSegment[] {
  const cleanMax = Math.max(1, Math.min(16, Math.round(maxWordsPerSegment)));
  const segments: CaptionSegment[] = [];
  if (!words.length) return segments;

  let currentWords: CaptionWord[] = [];

  const flush = () => {
    if (!currentWords.length) return;
    const start = currentWords[0].start;
    const end = Math.max(start + 0.12, currentWords[currentWords.length - 1].end);
    segments.push({
      id: `seg-${segments.length + 1}-${Math.round(start * 1000)}`,
      start,
      end,
      text: currentWords.map((w) => w.word).join(' ').trim(),
      words: currentWords.map((w, idx) => ({
        ...w,
        id: w.id || `w-${segments.length + 1}-${idx}`,
      })),
    });
    currentWords = [];
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const prev = currentWords[currentWords.length - 1];

    // Split early if there is a natural speech pause (> 0.65s) between words
    if (prev && word.start - prev.end > 0.65) {
      flush();
    }

    currentWords.push(word);

    const endsSentence = /[.!?؟।]$/.test(word.word.trim());
    const endsClause = /[,;:]$/.test(word.word.trim()) && currentWords.length >= Math.ceil(cleanMax * 0.7);

    if (currentWords.length >= cleanMax || (endsSentence && currentWords.length >= 2) || endsClause) {
      flush();
    }
  }

  flush();
  return segments;
}

/**
 * Extracts all underlying words from existing segments (re-distributing timestamps
 * evenly when a user manually edits a segment's text).
 */
export function flattenSegmentsToWords(segments: CaptionSegment[]): CaptionWord[] {
  const allWords: CaptionWord[] = [];
  for (const seg of segments) {
    if (seg.words && seg.words.length > 0) {
      allWords.push(...seg.words);
    } else {
      const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
      const duration = Math.max(0.2, seg.end - seg.start);
      const step = duration / Math.max(1, tokens.length);
      tokens.forEach((tok, idx) => {
        allWords.push({
          id: `${seg.id}-w-${idx}`,
          word: tok,
          start: seg.start + idx * step,
          end: seg.start + (idx + 1) * step,
        });
      });
    }
  }
  return allWords;
}

/**
 * Re-synchronizes word array inside a segment when the user edits its text or start/end time.
 */
export function syncSegmentWordsFromText(
  segment: CaptionSegment,
  newText: string,
  newStart = segment.start,
  newEnd = segment.end
): CaptionSegment {
  const tokens = newText.trim().split(/\s+/).filter(Boolean);
  const safeEnd = Math.max(newStart + 0.1, newEnd);
  const totalDur = safeEnd - newStart;

  // If word count didn't change, preserve relative word timings scaled to [newStart, safeEnd]
  if (tokens.length === segment.words.length && tokens.length > 0) {
    const oldStart = segment.words[0].start;
    const oldEnd = Math.max(oldStart + 0.05, segment.words[segment.words.length - 1].end);
    const oldSpan = oldEnd - oldStart;

    const updatedWords: CaptionWord[] = tokens.map((tok, i) => {
      const oldW = segment.words[i];
      const relStart = (oldW.start - oldStart) / oldSpan;
      const relEnd = (oldW.end - oldStart) / oldSpan;
      return {
        id: oldW.id || `${segment.id}-w-${i}`,
        word: tok,
        start: Number((newStart + relStart * totalDur).toFixed(3)),
        end: Number((newStart + relEnd * totalDur).toFixed(3)),
      };
    });

    return {
      ...segment,
      start: newStart,
      end: safeEnd,
      text: newText,
      words: updatedWords,
    };
  }

  // Otherwise distribute proportional to character length for natural speech pacing
  const totalChars = Math.max(1, tokens.reduce((acc, t) => acc + t.length, 0));
  let cursor = newStart;
  const updatedWords: CaptionWord[] = tokens.map((tok, i) => {
    const share = (tok.length / totalChars) * totalDur;
    const wStart = cursor;
    const wEnd = i === tokens.length - 1 ? safeEnd : cursor + share;
    cursor = wEnd;
    return {
      id: `${segment.id}-w-${i}`,
      word: tok,
      start: Number(wStart.toFixed(3)),
      end: Number(wEnd.toFixed(3)),
    };
  });

  return {
    ...segment,
    start: newStart,
    end: safeEnd,
    text: newText,
    words: updatedWords,
  };
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

export function formatDisplayTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${pad2(mins)}:${pad2(secs)}.${tenths}`;
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)},${pad3(Math.min(999, ms))}`;
}

function formatVttTimestamp(seconds: number): string {
  return formatSrtTimestamp(seconds).replace(',', '.');
}

function formatAssTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hrs}:${pad2(mins)}:${pad2(secs)}.${pad2(cs)}`;
}

function applyTransform(text: string, mode: CaptionStyle['textTransform']): string {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  return text;
}

export function exportToSRT(segments: CaptionSegment[], style?: CaptionStyle): string {
  return segments
    .map((seg, idx) => {
      const content = style ? applyTransform(seg.text.trim(), style.textTransform) : seg.text.trim();
      return `${idx + 1}\n${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(seg.end)}\n${content}\n`;
    })
    .join('\n');
}

export function exportToVTT(segments: CaptionSegment[], style?: CaptionStyle): string {
  const body = segments
    .map((seg) => {
      const content = style ? applyTransform(seg.text.trim(), style.textTransform) : seg.text.trim();
      return `${formatVttTimestamp(seg.start)} --> ${formatVttTimestamp(seg.end)}\n${content}\n`;
    })
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

function hexToAssColor(hex: string, alpha = 0): string {
  const clean = hex.replace('#', '');
  const r = clean.slice(0, 2) || 'FF';
  const g = clean.slice(2, 4) || 'FF';
  const b = clean.slice(4, 6) || 'FF';
  const a = pad2(Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16) as unknown as number);
  const alphaHex = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
  void a;
  return `&H${alphaHex}${b.toUpperCase()}${g.toUpperCase()}${r.toUpperCase()}`;
}

/**
 * Exports full styled SubStation Alpha (.ass) file preserving font, colors, stroke, position, and karaoke highlights!
 */
export function exportToASS(
  segments: CaptionSegment[],
  style: CaptionStyle,
  videoWidth = 1080,
  videoHeight = 1920
): string {
  const scale = videoHeight / 1080;
  const fontSize = Math.round(style.fontSize * scale);
  const outline = Math.round((style.strokeWidth / 2) * scale);
  const shadow = Math.round(style.shadowOffsetY * scale);
  const bold = style.fontWeight >= 700 ? -1 : 0;
  const italic = style.italic ? -1 : 0;
  const primary = hexToAssColor(style.textColor, 0);
  const highlight = hexToAssColor(style.activeWordColor, 0);
  const outlineCol = hexToAssColor(style.strokeColor, 0);
  const backCol = hexToAssColor(
    style.backgroundEnabled ? style.backgroundColor : style.shadowColor,
    style.backgroundEnabled ? 1 - style.backgroundOpacity : 1 - style.shadowOpacity
  );
  const borderStyle = style.backgroundEnabled ? 3 : 1;

  const posX = Math.round((style.positionX / 100) * videoWidth);
  const posY = Math.round((style.positionY / 100) * videoHeight);

  const header = `[Script Info]
Title: CaptionCraft Styled Subtitles
ScriptType: v4.00+
PlayResX: ${videoWidth}
PlayResY: ${videoHeight}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${style.fontFamily},${fontSize},${primary},${highlight},${outlineCol},${backCol},${bold},${italic},0,0,100,100,${style.letterSpacing},0,${borderStyle},${outline},${shadow},5,40,40,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const lines = segments.map((seg) => {
    const text = applyTransform(seg.text.trim(), style.textTransform);
    return `Dialogue: 0,${formatAssTimestamp(seg.start)},${formatAssTimestamp(seg.end)},Default,,0,0,0,,{\\pos(${posX},${posY})}${text}`;
  });

  return `${header}\n${lines.join('\n')}\n`;
}

/**
 * Parses an uploaded .srt file into editable CaptionSegments so users can also restyle existing subtitles!
 */
export function parseSRT(srtContent: string): CaptionSegment[] {
  const blocks = srtContent
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n/);

  const parseTime = (t: string): number => {
    const match = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!match) return 0;
    return (
      Number(match[1]) * 3600 +
      Number(match[2]) * 60 +
      Number(match[3]) +
      Number(match[4].padEnd(3, '0').slice(0, 3)) / 1000
    );
  };

  const segments: CaptionSegment[] = [];
  blocks.forEach((block, index) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) return;
    const [startRaw, endRaw] = lines[timeLineIdx].split('-->');
    const start = parseTime(startRaw);
    const end = Math.max(start + 0.2, parseTime(endRaw));
    const text = lines.slice(timeLineIdx + 1).join(' ').trim();
    if (!text) return;

    const baseSeg: CaptionSegment = {
      id: `srt-${index + 1}`,
      start,
      end,
      text,
      words: [],
    };
    segments.push(syncSegmentWordsFromText(baseSeg, text, start, end));
  });

  return segments;
}

