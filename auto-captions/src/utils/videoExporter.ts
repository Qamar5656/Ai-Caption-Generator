import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { CaptionSegment, CaptionStyle, ExportProgress } from '../types/captions';
import { renderCaptionOnCanvas } from './canvasRenderer';

function selectAvcCodec(width: number, height: number): string {
  const pixels = width * height;
  if (pixels <= 921600) return 'avc1.4d001f';   // Up to 720p (Level 3.1)
  if (pixels <= 2088960) return 'avc1.640028';  // Up to 1080p / 1080x1920 (Level 4.0)
  return 'avc1.640033';                         // Up to 4K (Level 5.1)
}

function waitForVideoTime(
  video: HTMLVideoElement,
  timeSec: number,
  abortSignal: AbortSignal | undefined,
  getEncoderError: () => Error | null
): Promise<void> {
  return new Promise((resolve, reject) => {
    let animationFrame = 0;
    const onAbort = () => finish(new DOMException('Export cancelled', 'AbortError'));
    const onError = () => finish(new Error('Failed to decode video for export.'));

    const cleanup = () => {
      cancelAnimationFrame(animationFrame);
      abortSignal?.removeEventListener('abort', onAbort);
      video.removeEventListener('error', onError);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const checkTime = () => {
      if (abortSignal?.aborted) {
        onAbort();
        return;
      }
      if (video.error) {
        onError();
        return;
      }
      const encoderError = getEncoderError();
      if (encoderError) {
        finish(encoderError);
        return;
      }
      if (video.currentTime >= timeSec) {
        finish();
        return;
      }
      if (video.ended) {
        finish(new Error('Video playback ended before export completed.'));
        return;
      }
      animationFrame = requestAnimationFrame(checkTime);
    };

    abortSignal?.addEventListener('abort', onAbort, { once: true });
    video.addEventListener('error', onError, { once: true });
    checkTime();
  });
}

function waitForInitialVideoFrame(
  video: HTMLVideoElement,
  abortSignal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('error', onError);
      abortSignal?.removeEventListener('abort', onAbort);
    };
    const onLoadedData = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to decode video for export.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
    };

    video.addEventListener('loadeddata', onLoadedData, { once: true });
    video.addEventListener('error', onError, { once: true });
    abortSignal?.addEventListener('abort', onAbort, { once: true });

    if (abortSignal?.aborted) onAbort();
    else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onLoadedData();
  });
}

/**
 * Exports a hardware-encoded H.264 + AAC .mp4 file with burned-in custom-styled captions
 * directly in the browser using WebCodecs + mp4-muxer (with MediaRecorder fallback).
 */
export async function exportBurnedVideoMp4(
  videoFile: File,
  segments: CaptionSegment[],
  style: CaptionStyle,
  onProgress: (p: ExportProgress) => void,
  abortSignal?: AbortSignal
): Promise<Blob> {
  if ('fonts' in document) {
    await document.fonts.ready;
  }

  const objectUrl = URL.createObjectURL(videoFile);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Failed to load video metadata for export.'));
    });

    // H.264 requires even width & height
    const width = Math.max(2, Math.floor(video.videoWidth / 2) * 2);
    const height = Math.max(2, Math.floor(video.videoHeight / 2) * 2);
    const duration = video.duration;

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Could not determine video duration for export.');
    }

    const canUseWebCodecs =
      typeof window !== 'undefined' &&
      'VideoEncoder' in window &&
      'VideoFrame' in window;

    if (!canUseWebCodecs) {
      return await fallbackMediaRecorderExport(
        video,
        videoFile,
        width,
        height,
        duration,
        segments,
        style,
        onProgress,
        abortSignal
      );
    }

    onProgress({
      active: true,
      percent: 3,
      stage: 'Preparing audio track...',
    });

    // Try decoding audio track (some videos may be silent / have no audio stream)
    let decodedAudio: AudioBuffer | null = null;
    let canEncodeAac = false;
    let audioSampleRate = 48000;
    let audioChannels = 2;

    if ('AudioEncoder' in window) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const tempCtx = new AudioCtx();
        const buf = await videoFile.arrayBuffer();
        decodedAudio = await tempCtx.decodeAudioData(buf);
        await tempCtx.close().catch(() => {});

        audioSampleRate = decodedAudio.sampleRate;
        audioChannels = Math.min(2, decodedAudio.numberOfChannels);

        const aacSupport = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: audioSampleRate,
          numberOfChannels: audioChannels,
          bitrate: 128_000,
        });
        canEncodeAac = Boolean(aacSupport.supported);
      } catch {
        decodedAudio = null;
        canEncodeAac = false;
      }
    }

    const avcCodec = selectAvcCodec(width, height);
    const fps = 30;
    const bitrate = Math.max(2_500_000, Math.min(14_000_000, Math.round(width * height * 4.2)));

    const videoSupport = await VideoEncoder.isConfigSupported({
      codec: avcCodec,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    if (!videoSupport.supported) {
      return await fallbackMediaRecorderExport(
        video,
        videoFile,
        width,
        height,
        duration,
        segments,
        style,
        onProgress,
        abortSignal
      );
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      audio:
        decodedAudio && canEncodeAac
          ? {
              codec: 'aac',
              sampleRate: audioSampleRate,
              numberOfChannels: audioChannels,
            }
          : undefined,
      fastStart: 'in-memory',
    });

    // 1. Encode Audio Track first if present
    if (decodedAudio && canEncodeAac) {
      onProgress({
        active: true,
        percent: 8,
        stage: 'Encoding high-quality AAC audio...',
      });

      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => console.error('AudioEncoder error:', err),
      });

      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: audioSampleRate,
        numberOfChannels: audioChannels,
        bitrate: 128_000,
      });

      const framesPerChunk = audioSampleRate; // 1 second chunks
      const totalSamples = decodedAudio.length;

      for (let offset = 0; offset < totalSamples; offset += framesPerChunk) {
        if (abortSignal?.aborted) {
          audioEncoder.close();
          throw new DOMException('Export cancelled', 'AbortError');
        }
        const frameCount = Math.min(framesPerChunk, totalSamples - offset);
        const planar = new Float32Array(frameCount * audioChannels);
        for (let ch = 0; ch < audioChannels; ch++) {
          const channelData = decodedAudio.getChannelData(ch).subarray(offset, offset + frameCount);
          planar.set(channelData, ch * frameCount);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: audioSampleRate,
          numberOfFrames: frameCount,
          numberOfChannels: audioChannels,
          timestamp: Math.round((offset / audioSampleRate) * 1_000_000),
          data: planar,
        });

        audioEncoder.encode(audioData);
        audioData.close();
      }

      await audioEncoder.flush();
      audioEncoder.close();
    }

    // 2. Encode Video + Burned-in Styled Captions while decoding sequentially
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D rendering context.');

    let encoderError: Error | null = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    videoEncoder.configure({
      codec: avcCodec,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    const totalFrames = Math.max(1, Math.ceil(duration * fps));
    const startedAt = performance.now();

    try {
      await waitForInitialVideoFrame(video, abortSignal);
      video.playbackRate = 1.5;
      await video.play();

      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        if (abortSignal?.aborted) {
          throw new DOMException('Export cancelled', 'AbortError');
        }
        if (encoderError) throw encoderError;

        const timeSec = frameIdx / fps;
        await waitForVideoTime(video, timeSec, abortSignal, () => encoderError);

        ctx.drawImage(video, 0, 0, width, height);
        renderCaptionOnCanvas(ctx, width, height, segments, style, timeSec);

        const timestampUs = Math.round(timeSec * 1_000_000);
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: Math.round(1_000_000 / fps),
        });

        const isKeyFrame = frameIdx % (fps * 2) === 0;
        videoEncoder.encode(frame, { keyFrame: isKeyFrame });
        frame.close();

        // Pause decoding if encoding falls behind to avoid dropped source frames.
        if (videoEncoder.encodeQueueSize > 10) {
          video.pause();
          while (videoEncoder.encodeQueueSize > 10) {
            if (abortSignal?.aborted) {
              throw new DOMException('Export cancelled', 'AbortError');
            }
            if (encoderError) throw encoderError;
            await new Promise((r) => setTimeout(r, 8));
          }
          await video.play();
        }

        if (frameIdx % 6 === 0 || frameIdx === totalFrames - 1) {
          const elapsedSec = (performance.now() - startedAt) / 1000;
          const rate = (frameIdx + 1) / Math.max(0.1, elapsedSec);
          const etaSeconds = Math.max(0, Math.round((totalFrames - frameIdx - 1) / rate));
          const pct = 12 + Math.round(((frameIdx + 1) / totalFrames) * 85);

          onProgress({
            active: true,
            percent: Math.min(98, pct),
            stage: `Rendering frame ${frameIdx + 1} / ${totalFrames}...`,
            etaSeconds,
          });
        }
      }

      onProgress({
        active: true,
        percent: 99,
        stage: 'Finalizing MP4 container...',
      });

      await videoEncoder.flush();
      videoEncoder.close();
      muxer.finalize();
    } catch (error) {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
      throw error;
    } finally {
      video.pause();
    }

    onProgress({
      active: false,
      percent: 100,
      stage: 'Export complete!',
    });

    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function fallbackMediaRecorderExport(
  video: HTMLVideoElement,
  videoFile: File,
  width: number,
  height: number,
  duration: number,
  segments: CaptionSegment[],
  style: CaptionStyle,
  onProgress: (p: ExportProgress) => void,
  abortSignal?: AbortSignal
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unsupported');

  const playUrl = URL.createObjectURL(videoFile);
  const player = document.createElement('video');
  player.src = playUrl;
  player.playsInline = true;
  player.muted = false;
  await new Promise<void>((res) => {
    player.onloadedmetadata = () => res();
  });

  const stream = canvas.captureStream(30);
  try {
    const AudioCtx = window.AudioContext;
    const actx = new AudioCtx();
    const src = actx.createMediaElementSource(player);
    const dest = actx.createMediaStreamDestination();
    src.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch {
    // Video may have no audio track
  }

  const mime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
    ? 'video/mp4;codecs=avc1'
    : 'video/webm;codecs=vp9';

  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return await new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      URL.revokeObjectURL(playUrl);
      resolve(new Blob(chunks, { type: mime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm' }));
    };

    recorder.start(250);
    player.currentTime = 0;
    player.play().catch(reject);

    const drawLoop = () => {
      if (abortSignal?.aborted) {
        player.pause();
        recorder.stop();
        reject(new DOMException('Export cancelled', 'AbortError'));
        return;
      }
      ctx.drawImage(player, 0, 0, width, height);
      renderCaptionOnCanvas(ctx, width, height, segments, style, player.currentTime);

      const pct = Math.min(99, Math.round((player.currentTime / duration) * 100));
      onProgress({
        active: true,
        percent: pct,
        stage: 'Recording styled video...',
      });

      if (!player.paused && !player.ended) {
        requestAnimationFrame(drawLoop);
      } else if (player.ended) {
        recorder.stop();
      }
    };

    void video;
    requestAnimationFrame(drawLoop);
  });
}

