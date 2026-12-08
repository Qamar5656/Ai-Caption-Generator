import { CaptionSegment, CaptionStyle, CaptionWord } from '../types/captions';

export interface RenderedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PositionedWord {
  wordObj: CaptionWord;
  displayText: string;
  width: number;
  x: number;
  y: number;
  isActive: boolean;
  isPast: boolean;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2) || '00', 16);
  const g = parseInt(clean.slice(2, 4) || '00', 16);
  const b = parseInt(clean.slice(4, 6) || '00', 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

function transformText(text: string, mode: CaptionStyle['textTransform']): string {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  return text;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function findActiveSegment(
  segments: CaptionSegment[],
  currentTime: number
): CaptionSegment | null {
  // Binary or linear scan (segments are typically < 2000 items, linear scan is <0.01ms)
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (currentTime >= seg.start && currentTime <= seg.end) {
      return seg;
    }
  }
  return null;
}

/**
 * Renders the active caption onto a 2D Canvas or OffscreenCanvas context.
 * Shared identically between the live interactive preview and the MP4 hardware video exporter!
 */
export function renderCaptionOnCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  segments: CaptionSegment[],
  style: CaptionStyle,
  currentTime: number
): RenderedBounds | null {
  const activeSeg = findActiveSegment(segments, currentTime);
  if (!activeSeg) return null;

  const isRtlText = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(activeSeg.text);
  const isComplexScript =
    isRtlText || /[\u0900-\u0DFF\u0E00-\u0E7F]/.test(activeSeg.text);
  const effectiveLetterSpacing = isComplexScript ? 0 : style.letterSpacing;

  const scale = Math.min(canvasWidth, canvasHeight) / 1080;
  const fontSize = Math.max(12, style.fontSize * scale);
  const strokeWidth = style.strokeWidth * scale;
  const lineHeightPx = fontSize * style.lineHeight;
  const spaceWidthBase = fontSize * 0.28 + effectiveLetterSpacing * scale;
  const maxWidth = (style.maxWidthPercent / 100) * canvasWidth;

  ctx.save();

  // Optional fade animation alpha
  let globalAlpha = 1;
  if (style.animation === 'fade') {
    const fadeIn = Math.min(1, (currentTime - activeSeg.start) / 0.15);
    const fadeOut = Math.min(1, (activeSeg.end - currentTime) / 0.15);
    globalAlpha = Math.max(0, Math.min(fadeIn, fadeOut));
  }
  ctx.globalAlpha = globalAlpha;

  const fontStyle = style.italic && !isComplexScript ? 'italic ' : '';
  ctx.font = `${fontStyle}${style.fontWeight} ${fontSize}px "${style.fontFamily}", "Noto Sans Arabic", "Noto Sans Devanagari", Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  if ('direction' in ctx) {
    ctx.direction = isRtlText ? 'rtl' : 'ltr';
  }

  // Determine words to display
  let sourceWords: CaptionWord[] =
    activeSeg.words && activeSeg.words.length > 0
      ? activeSeg.words
      : activeSeg.text
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((w, idx, arr) => {
            const dur = Math.max(0.1, activeSeg.end - activeSeg.start);
            const step = dur / arr.length;
            return {
              id: `${activeSeg.id}-${idx}`,
              word: w,
              start: activeSeg.start + idx * step,
              end: activeSeg.start + (idx + 1) * step,
            };
          });

  if (!sourceWords.length) {
    ctx.restore();
    return null;
  }

  // Find active word index within segment
  let activeWordIdx = sourceWords.findIndex(
    (w) => currentTime >= w.start && currentTime <= w.end
  );
  if (activeWordIdx === -1) {
    // Fallback to the latest started word if currentTime sits in a tiny micro-gap between two words
    for (let i = sourceWords.length - 1; i >= 0; i--) {
      if (currentTime >= sourceWords[i].start) {
        activeWordIdx = i;
        break;
      }
    }
    if (activeWordIdx === -1) activeWordIdx = 0;
  }

  if (style.singleWordMode) {
    sourceWords = [sourceWords[activeWordIdx]];
    activeWordIdx = 0;
  }

  // Measure words and wrap into lines
  const measured = sourceWords.map((w, idx) => {
    const displayText = transformText(w.word, style.textTransform);
    const metrics = ctx.measureText(displayText);
    const extraSpacing = Math.max(0, displayText.length - 1) * effectiveLetterSpacing * scale;
    return {
      wordObj: w,
      displayText,
      width: metrics.width + extraSpacing,
      isActive: idx === activeWordIdx,
      isPast: idx < activeWordIdx,
    };
  });

  const lines: (typeof measured)[] = [];
  let currentLine: typeof measured = [];
  let currentLineWidth = 0;

  for (const item of measured) {
    const needed = currentLine.length === 0 ? item.width : currentLineWidth + spaceWidthBase + item.width;
    if (currentLine.length > 0 && needed > maxWidth) {
      lines.push(currentLine);
      currentLine = [item];
      currentLineWidth = item.width;
    } else {
      currentLine.push(item);
      currentLineWidth = needed;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  const totalBlockHeight = lines.length * lineHeightPx;
  const lineWidths = lines.map((line) =>
    line.reduce((acc, w, i) => acc + w.width + (i > 0 ? spaceWidthBase : 0), 0)
  );
  const maxLineWidth = Math.max(...lineWidths, 1);

  const anchorX = (style.positionX / 100) * canvasWidth;
  const anchorY = (style.positionY / 100) * canvasHeight;

  // Compute block top-left keeping caption safely inside frame if near edges
  const blockTop = anchorY - totalBlockHeight / 2;
  let blockLeft = anchorX - maxLineWidth / 2;
  if (style.textAlign === 'left') blockLeft = anchorX;
  if (style.textAlign === 'right') blockLeft = anchorX - maxLineWidth;

  // Position every word (supports both Left-to-Right and Right-to-Left languages like Urdu & Arabic!)
  const positionedWords: PositionedWord[] = [];
  lines.forEach((line, lineIdx) => {
    const lineW = lineWidths[lineIdx];
    let startX = anchorX - lineW / 2;
    if (style.textAlign === 'left') startX = anchorX;
    if (style.textAlign === 'right') startX = anchorX - lineW;

    const centerY = blockTop + lineIdx * lineHeightPx + lineHeightPx / 2;

    if (isRtlText) {
      let cursorRight = startX + lineW;
      line.forEach((item) => {
        cursorRight -= item.width;
        positionedWords.push({
          ...item,
          x: cursorRight,
          y: centerY,
        });
        cursorRight -= spaceWidthBase;
      });
    } else {
      let cursorX = startX;
      line.forEach((item) => {
        positionedWords.push({
          ...item,
          x: cursorX,
          y: centerY,
        });
        cursorX += item.width + spaceWidthBase;
      });
    }
  });

  const padX = style.backgroundPaddingX * scale;
  const padY = style.backgroundPaddingY * scale;
  const bounds: RenderedBounds = {
    x: blockLeft - padX,
    y: blockTop - padY,
    width: maxLineWidth + padX * 2,
    height: totalBlockHeight + padY * 2,
  };

  // 1. Optional Full Caption Background Box
  if (style.backgroundEnabled && style.backgroundOpacity > 0) {
    ctx.save();
    ctx.fillStyle = hexToRgba(style.backgroundColor, style.backgroundOpacity * globalAlpha);
    drawRoundedRect(
      ctx,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      style.backgroundRadius * scale
    );
    ctx.fill();
    ctx.restore();
  }

  // 2. Render each word (active pill box -> shadow/stroke -> fill)
  for (const pw of positionedWords) {
    ctx.save();

    // Pop animation scale around word center
    let wordScale = 1;
    if (style.animation === 'pop-word' && pw.isActive) {
      const elapsed = Math.max(0, currentTime - pw.wordObj.start);
      const popProgress = Math.min(1, elapsed / 0.14);
      // Smooth overshoot pop: 1.0 -> 1.15 -> 1.08
      wordScale = 1 + Math.sin(popProgress * Math.PI * 0.75) * 0.13;
    }

    const wordCenterX = pw.x + pw.width / 2;
    const wordCenterY = pw.y;

    ctx.translate(wordCenterX, wordCenterY);
    if (wordScale !== 1) {
      ctx.scale(wordScale, wordScale);
    }

    // Active word pill box (TikTok Karaoke Box mode)
    if (style.animation === 'karaoke-box' && pw.isActive) {
      const pillPadX = 14 * scale;
      const pillPadY = 8 * scale;
      const pillW = pw.width + pillPadX * 2;
      const pillH = fontSize * 1.14 + pillPadY;
      ctx.save();
      ctx.fillStyle = style.activeBoxColor;
      drawRoundedRect(
        ctx,
        -pillW / 2,
        -pillH / 2,
        pillW,
        pillH,
        style.activeBoxRadius * scale
      );
      ctx.fill();
      ctx.restore();
    }

    // Determine word fill color
    let fillColor = style.textColor;
    if (
      (style.animation === 'karaoke-color' ||
        style.animation === 'pop-word' ||
        style.animation === 'karaoke-box') &&
      pw.isActive
    ) {
      fillColor = style.activeWordColor;
    }

    // Configure shadow
    if (style.shadowOpacity > 0 && (style.shadowBlur > 0 || style.shadowOffsetX !== 0 || style.shadowOffsetY !== 0)) {
      ctx.shadowColor = hexToRgba(style.shadowColor, style.shadowOpacity);
      ctx.shadowBlur = style.shadowBlur * scale;
      ctx.shadowOffsetX = style.shadowOffsetX * scale;
      ctx.shadowOffsetY = style.shadowOffsetY * scale;
    }

    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;

    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D).letterSpacing = `${effectiveLetterSpacing * scale}px`;
    }

    // Stroke first (so stroke stays strictly outside the letterforms)
    if (strokeWidth > 0) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.strokeText(pw.displayText, 0, 0);
      // Clear shadow before fill so shadow isn't doubled
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    ctx.fillStyle = fillColor;
    ctx.fillText(pw.displayText, 0, 0);

    ctx.restore();
  }

  ctx.restore();
  return bounds;
}

