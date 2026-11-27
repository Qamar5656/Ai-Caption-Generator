export interface AudioChunk {
  index: number;
  blob: Blob;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
}

const TARGET_SAMPLE_RATE = 16000;
// 140 seconds at 16kHz 16-bit mono = ~4.27 MB WAV!
// Fits under BOTH Groq/OpenAI 25 MB limit AND Netlify's 6 MB serverless function body limit!
const CHUNK_DURATION_SEC = 140;
const SILENCE_SEARCH_WINDOW_SEC = 10;

/**
 * Encodes a mono Float32Array [-1, 1] into a standard 16-bit PCM WAV Blob.
 */
function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const byteLength = 44 + numSamples * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF WAVE header
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);           // Subchunk1Size (PCM = 16)
  view.setUint16(20, 1, true);            // AudioFormat (PCM = 1)
  view.setUint16(22, 1, true);            // NumChannels (Mono = 1)
  view.setUint32(24, sampleRate, true);   // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true);            // BlockAlign
  view.setUint16(34, 16, true);           // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Finds the quietest 100ms window near `idealSplitSample` so chunks never slice a spoken word in half.
 */
function findBestSilenceSplitSample(
  samples: Float32Array,
  idealSplitSample: number,
  sampleRate: number
): number {
  const windowSamples = Math.floor(SILENCE_SEARCH_WINDOW_SEC * sampleRate);
  const minSample = Math.max(sampleRate * 10, idealSplitSample - windowSamples);
  const maxSample = Math.min(samples.length - sampleRate * 2, idealSplitSample);
  if (minSample >= maxSample) return Math.min(samples.length, idealSplitSample);

  const frameSize = Math.floor(sampleRate * 0.1); // 100ms RMS frame
  let bestSample = idealSplitSample;
  let lowestEnergy = Infinity;

  for (let pos = minSample; pos <= maxSample; pos += Math.floor(frameSize / 2)) {
    let sumSq = 0;
    const end = Math.min(samples.length, pos + frameSize);
    for (let i = pos; i < end; i += 4) {
      sumSq += samples[i] * samples[i];
    }
    if (sumSq < lowestEnergy) {
      lowestEnergy = sumSq;
      bestSample = pos + Math.floor(frameSize / 2);
    }
  }

  return bestSample;
}

/**
 * Decodes and resamples any video/audio File into 16kHz Mono PCM, then splits it into
 * silence-aligned WAV chunks so videos of ANY length (even 1-3 hours) work seamlessly!
 */
export async function extractAndChunkAudio(
  file: File,
  onStatus?: (msg: string) => void
): Promise<AudioChunk[]> {
  onStatus?.('Reading audio stream from video...');

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const rawBuffer = await file.arrayBuffer();

  onStatus?.('Decoding & normalizing audio track (16kHz mono)...');
  const tempCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await tempCtx.decodeAudioData(rawBuffer);
  } finally {
    await tempCtx.close().catch(() => {});
  }

  // Mix & resample to 16,000 Hz mono using OfflineAudioContext (hardware-accelerated in browser)
  const targetLength = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
  const offlineCtx = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  const monoSamples = rendered.getChannelData(0);

  // Split into silence-aligned chunks
  const chunks: AudioChunk[] = [];
  const idealStep = CHUNK_DURATION_SEC * TARGET_SAMPLE_RATE;
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < monoSamples.length) {
    let nextCursor = cursor + idealStep;
    if (nextCursor >= monoSamples.length - TARGET_SAMPLE_RATE * 5) {
      nextCursor = monoSamples.length;
    } else {
      nextCursor = findBestSilenceSplitSample(monoSamples, nextCursor, TARGET_SAMPLE_RATE);
    }

    const slice = monoSamples.subarray(cursor, nextCursor);
    const wavBlob = encodeMonoWav(slice, TARGET_SAMPLE_RATE);
    const startTimeSec = cursor / TARGET_SAMPLE_RATE;
    const endTimeSec = nextCursor / TARGET_SAMPLE_RATE;

    chunks.push({
      index: chunkIndex++,
      blob: wavBlob,
      startTimeSec,
      endTimeSec,
      durationSec: endTimeSec - startTimeSec,
    });

    cursor = nextCursor;
  }

  onStatus?.(`Prepared ${chunks.length} audio ${chunks.length === 1 ? 'chunk' : 'chunks'} for AI transcription.`);
  return chunks;
}

