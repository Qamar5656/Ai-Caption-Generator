import { getLanguageOption } from '../constants/presets';
import {
  ApiSettings,
  CaptionSegment,
  CaptionWord,
  TranscriptionProgress,
} from '../types/captions';
import { extractAndChunkAudio } from '../utils/audioChunker';
import {
  flattenSegmentsToWords,
  groupWordsIntoSegments,
} from '../utils/subtitleFormatters';
import { translateCaptionSegments } from './translateService';

interface WhisperWordRaw {
  word: string;
  start: number;
  end: number;
}

interface WhisperSegmentRaw {
  text: string;
  start: number;
  end: number;
}

interface WhisperVerboseResponse {
  text?: string;
  words?: WhisperWordRaw[];
  segments?: WhisperSegmentRaw[];
  error?: { message?: string } | string;
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

async function requestTranscription(url: string, init: RequestInit): Promise<Response> {
  const maxAttempts = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, init);
      // Groq may briefly throttle requests or have a transient service issue.
      if (attempt < maxAttempts && (response.status === 429 || response.status >= 500)) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 12_000)
          : 1000 * 2 ** (attempt - 1));
        continue;
      }
      return response;
    } catch (error) {
      if (attempt >= maxAttempts) throw error;
      await sleep(1000 * 2 ** (attempt - 1));
    }
  }
}

/**
 * Checks whether a server-side GROQ_API_KEY is configured on Netlify Functions.
 */
export async function checkNetlifyServerKey(): Promise<boolean> {
  try {
    const res = await fetch('/api/transcribe', { method: 'GET' });
    if (!res.ok) return false;
    const data = (await res.json()) as { configured?: boolean };
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

/**
 * Full unlimited-length video transcription pipeline:
 * 1. Extracts 16kHz mono audio & splits on natural silence boundaries (~2.3 min per chunk)
 * 2. Sends each chunk to Groq (whisper-large-v3-turbo) or OpenAI (whisper-1) or Netlify proxy
 * 3. Stitches word-level timestamps seamlessly across all chunks
 * 4. Groups words into styled caption segments
 */
export async function transcribeVideoFile(
  file: File,
  settings: ApiSettings,
  useNetlifyProxy: boolean,
  onProgress: (p: TranscriptionProgress) => void
): Promise<{
  words: CaptionWord[];
  segments: CaptionSegment[];
  rawSegments: CaptionSegment[];
}> {
  const activeKey =
    settings.provider === 'groq' ? settings.groqApiKey.trim() : settings.openaiApiKey.trim();

  if (!activeKey && !useNetlifyProxy) {
    throw new Error(
      settings.provider === 'groq'
        ? 'Please add your free Groq API Key in Settings first (takes 30 seconds at console.groq.com/keys).'
        : 'Please add your OpenAI API Key in Settings first.'
    );
  }

  onProgress({
    stage: 'extracting-audio',
    currentChunk: 0,
    totalChunks: 1,
    percent: 8,
    message: 'Extracting & optimizing audio from video...',
  });

  const chunks = await extractAndChunkAudio(file, (msg) => {
    onProgress({
      stage: 'extracting-audio',
      currentChunk: 0,
      totalChunks: 1,
      percent: 16,
      message: msg,
    });
  });

  const allWords: CaptionWord[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const basePercent = 20 + Math.round((i / chunks.length) * 72);

    onProgress({
      stage: 'transcribing',
      currentChunk: i + 1,
      totalChunks: chunks.length,
      percent: basePercent,
      message:
        chunks.length > 1
          ? `Transcribing part ${i + 1} of ${chunks.length} with Whisper AI...`
          : 'Transcribing speech & word timestamps with Whisper AI...',
    });

    const formData = new FormData();
    formData.append('file', chunk.blob, `chunk-${i + 1}.wav`);
    formData.append(
      'model',
      useNetlifyProxy || settings.provider === 'groq'
        ? 'whisper-large-v3-turbo'
        : 'whisper-1'
    );
    formData.append('response_format', 'verbose_json');
    formData.append('timestamp_granularities[]', 'word');
    formData.append('timestamp_granularities[]', 'segment');

    // Note: Do NOT pass synthetic codes like 'roman-ur' or 'hinglish' to Whisper,
    // and let Whisper auto-detect spoken audio so cross-language translation (e.g. Urdu audio -> English captions) works accurately!
    let response: Response;

    if (!activeKey && useNetlifyProxy) {
      response = await requestTranscription('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
    } else {
      const endpoint =
        settings.provider === 'groq'
          ? 'https://api.groq.com/openai/v1/audio/transcriptions'
          : 'https://api.openai.com/v1/audio/transcriptions';

      response = await requestTranscription(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeKey}`,
        },
        body: formData,
      });
    }

    if (!response.ok) {
      let errDetail = `HTTP ${response.status}`;
      try {
        const errJson = (await response.json()) as WhisperVerboseResponse;
        if (typeof errJson.error === 'string') {
          errDetail = errJson.error;
        } else if (errJson.error?.message) {
          errDetail = errJson.error.message;
        }
      } catch {
        const txt = await response.text().catch(() => '');
        if (txt) errDetail = txt.slice(0, 200);
      }
      const providerName = settings.provider === 'groq' ? 'Groq' : 'OpenAI';
      const recovery = response.status === 401 || response.status === 403
        ? ` Check that your ${providerName} API key is valid and has access to transcription.`
        : response.status === 429
          ? ` ${providerName} is rate limiting this request or the account quota is exhausted. Wait and retry, or switch provider in Settings.`
          : '';
      throw new Error(`Transcription API error: ${errDetail}.${recovery}`);
    }

    const data = (await response.json()) as WhisperVerboseResponse;
    const offset = chunk.startTimeSec;

    if (data.words && data.words.length > 0) {
      data.words.forEach((w, wIdx) => {
        const cleaned = w.word.trim();
        if (!cleaned) return;
        allWords.push({
          id: `w-${i}-${wIdx}`,
          word: cleaned,
          start: Number((w.start + offset).toFixed(3)),
          end: Number((Math.max(w.start + 0.06, w.end) + offset).toFixed(3)),
        });
      });
    } else if (data.segments && data.segments.length > 0) {
      // Fallback if provider returned segments without granular words
      data.segments.forEach((seg, sIdx) => {
        const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
        const dur = Math.max(0.15, seg.end - seg.start);
        const step = dur / Math.max(1, tokens.length);
        tokens.forEach((tok, tIdx) => {
          allWords.push({
            id: `w-${i}-${sIdx}-${tIdx}`,
            word: tok,
            start: Number((seg.start + offset + tIdx * step).toFixed(3)),
            end: Number((seg.start + offset + (tIdx + 1) * step).toFixed(3)),
          });
        });
      });
    }
  }

  onProgress({
    stage: 'grouping',
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    percent: 90,
    message: 'Aligning word-level animations & caption timing...',
  });

  const rawSegments = groupWordsIntoSegments(allWords, settings.wordsPerCaption);
  let finalSegments = rawSegments;

  // If user selected a specific desired caption language, convert/translate captions into that exact language!
  if (settings.language) {
    const langLabel = getLanguageOption(settings.language).label;
    onProgress({
      stage: 'translating',
      currentChunk: chunks.length,
      totalChunks: chunks.length,
      percent: 94,
      message: `Converting captions into ${langLabel}...`,
    });

    finalSegments = await translateCaptionSegments(
      rawSegments,
      settings.language,
      settings,
      useNetlifyProxy,
      (done, total) => {
        const pct = 93 + Math.round((done / Math.max(1, total)) * 6);
        onProgress({
          stage: 'translating',
          currentChunk: done,
          totalChunks: total,
          percent: Math.min(99, pct),
          message: `Converting captions into ${langLabel}...`,
        });
      }
    );
  }

  const finalWords = flattenSegmentsToWords(finalSegments);

  onProgress({
    stage: 'done',
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    percent: 100,
    message: `Generated ${finalSegments.length} captions!`,
  });

  return {
    words: finalWords,
    segments: finalSegments,
    rawSegments,
  };
}

/**
 * Generates instant sample captions synced to any loaded video's duration so the user can test
 * styling, animations, positioning, and MP4 export even before entering an API key!
 */
export function generateDemoCaptions(videoDurationSec: number, wordsPerCaption = 4): {
  words: CaptionWord[];
  segments: CaptionSegment[];
} {
  const sampleSentences = [
    'Welcome to your personal AI Auto Captions Studio!',
    'Every word highlights smoothly right on beat.',
    'Drag captions anywhere on the video screen.',
    'Switch between Hormozi, TikTok, Netflix, or Neon presets.',
    'Export crisp burned-in MP4 videos directly in your browser!',
  ];

  const maxTime = Math.max(4, Math.min(videoDurationSec || 18, 25));
  const fullWordsList = sampleSentences.join(' ').split(/\s+/);
  const step = (maxTime - 0.6) / fullWordsList.length;

  const words: CaptionWord[] = fullWordsList.map((word, i) => ({
    id: `demo-w-${i}`,
    word,
    start: Number((0.3 + i * step).toFixed(3)),
    end: Number((0.3 + (i + 0.92) * step).toFixed(3)),
  }));

  return {
    words,
    segments: groupWordsIntoSegments(words, wordsPerCaption),
  };
}

