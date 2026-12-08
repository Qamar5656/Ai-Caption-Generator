import { getLanguageOption } from '../constants/presets';
import { ApiSettings, CaptionSegment } from '../types/captions';
import { syncSegmentWordsFromText } from '../utils/subtitleFormatters';

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: { message?: string } | string;
}

const BATCH_SIZE = 35;

/**
 * Translates / transliterates an array of CaptionSegments into the user's chosen language
 * (including Roman Urdu, Hinglish, Urdu script, English, Arabic, Spanish, etc.) while
 * preserving exact segment start/end times and proportional word-by-word karaoke timestamps!
 */
export async function translateCaptionSegments(
  segments: CaptionSegment[],
  targetLanguageCode: string,
  settings: ApiSettings,
  useNetlifyProxy: boolean,
  onBatchProgress?: (completed: number, total: number) => void
): Promise<CaptionSegment[]> {
  if (!targetLanguageCode || segments.length === 0) {
    return segments;
  }

  const langOption = getLanguageOption(targetLanguageCode);
  if (!langOption.targetPrompt) {
    return segments;
  }

  const activeKey =
    settings.provider === 'groq'
      ? settings.groqApiKey.trim()
      : settings.openaiApiKey.trim();

  if (!activeKey && !useNetlifyProxy) {
    throw new Error(
      'Please add your free Groq API Key in Settings first to translate captions into your selected language.'
    );
  }

  const translatedSegments: CaptionSegment[] = [...segments];
  const totalBatches = Math.ceil(segments.length / BATCH_SIZE);

  for (let b = 0; b < totalBatches; b++) {
    const startIdx = b * BATCH_SIZE;
    const batch = segments.slice(startIdx, startIdx + BATCH_SIZE);
    onBatchProgress?.(b, totalBatches);

    const inputItems = batch.map((seg, localIdx) => ({
      id: localIdx,
      text: seg.text,
    }));

    const urduInstructions = targetLanguageCode === 'ur'
      ? `
Urdu-specific requirements:
- Write every caption in Urdu using the Urdu Arabic script (اردو), never Devanagari.
- Translate the meaning into natural Pakistani Urdu; do not output Hindi or Hindi spellings.
- Return Urdu-script text for every non-empty caption.`
      : '';
    const systemPrompt = `You are a professional video subtitle translator and script converter.
Convert every subtitle line in the input JSON array into ${langOption.targetPrompt}.${urduInstructions}
Rules:
1. Keep each line concise, natural, and timed appropriately for spoken video captions.
2. Preserve the exact number of items and their exact "id" numbers.
3. If a line is already in ${langOption.targetPrompt}, keep it clean and properly spelled in ${langOption.targetPrompt}.
4. Return ONLY a valid JSON object of the form: {"items":[{"id":0,"text":"..."}, ...]}`;

    const useGroq = (!activeKey && useNetlifyProxy) || settings.provider === 'groq';
    const requestPayload = {
      model: useGroq ? 'openai/gpt-oss-120b' : 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify({ items: inputItems }) },
      ],
    };

    let response: Response;
    if (!activeKey && useNetlifyProxy) {
      response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
    } else {
      const endpoint =
        settings.provider === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';

      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
      });
    }

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const errData = (await response.json()) as ChatCompletionResponse;
        if (typeof errData.error === 'string') errMsg = errData.error;
        else if (errData.error?.message) errMsg = errData.error.message;
      } catch {
        // Ignore parse error
      }
      throw new Error(`Caption translation failed: ${errMsg}`);
    }

    const json = (await response.json()) as ChatCompletionResponse;
    const rawContent = json.choices?.[0]?.message?.content || '{}';

    try {
      const parsed = JSON.parse(rawContent) as {
        items?: Array<{ id: number; text: string }>;
      };
      if (Array.isArray(parsed.items)) {
        for (const item of parsed.items) {
          const origSeg = batch[item.id];
          const cleanText = (item.text || '').trim();
          if (origSeg && cleanText) {
            translatedSegments[startIdx + item.id] = syncSegmentWordsFromText(
              origSeg,
              cleanText,
              origSeg.start,
              origSeg.end
            );
          }
        }
      }
    } catch {
      // Keep original batch on malformed JSON fallback
    }
  }

  onBatchProgress?.(totalBatches, totalBatches);
  return translatedSegments;
}

