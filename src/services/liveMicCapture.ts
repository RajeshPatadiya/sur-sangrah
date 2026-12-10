import { Platform } from 'react-native';
import {
  AudioModule,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';

export interface LiveMicCaptureOptions {
  bufferSize?: number;
  intervalMs?: number;
  onPcmFrame: (samples: Float32Array, sampleRate: number, rms: number) => void;
  onMeterOnly?: (dbfs: number) => void;
}

export interface LiveMicSession {
  mode: 'web_audio' | 'native_pcm_stream' | 'native_metering';
  sampleRate: number;
  stop: () => Promise<void>;
}

function computeRms(buf: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i];
    sum += v * v;
  }
  return Math.sqrt(sum / Math.max(1, buf.length));
}

/**
 * Starts real-time microphone audio capture across Web, Android, and iOS.
 * Uses Web Audio API on browsers and Expo SDK 58's AudioModule.AudioStream PCM
 * ring buffer natively on iOS/Android for zero-latency pitch & onset analysis.
 */
export async function startLiveMicCapture(
  options: LiveMicCaptureOptions
): Promise<LiveMicSession> {
  const bufferSize = options.bufferSize ?? 4096;
  const intervalMs = options.intervalMs ?? 65;

  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices?.getUserMedia
  ) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = bufferSize;
    source.connect(analyser);

    const buf = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const rms = computeRms(buf);
      options.onPcmFrame(buf, ctx.sampleRate, rms);
    }, intervalMs);

    return {
      mode: 'web_audio',
      sampleRate: ctx.sampleRate,
      stop: async () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        await ctx.close().catch(() => undefined);
      },
    };
  }

  const perm = await requestRecordingPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Microphone permission is required for live pitch and song listening.');
  }

  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
  });

  const AudioStreamCtor = (
    AudioModule as unknown as {
      AudioStream?: new (opts: {
        sampleRate: number;
        channels: number;
        encoding: 'float32' | 'int16';
      }) => {
        sampleRate: number;
        channels: number;
        start: () => Promise<void>;
        stop: () => void;
        addListener: (
          event: 'audioStreamBuffer' | 'audioStreamStatus',
          cb: (payload: {
            data?: ArrayBuffer;
            sampleRate?: number;
            channels?: number;
            isStreaming?: boolean;
          }) => void
        ) => { remove: () => void };
      };
    }
  ).AudioStream;

  if (typeof AudioStreamCtor === 'function') {
    const requestedRate = 44100;
    const stream = new AudioStreamCtor({
      sampleRate: requestedRate,
      channels: 1,
      encoding: 'float32',
    });

    const ring = new Float32Array(bufferSize);
    let ringWriteOffset = 0;
    let totalSamplesFilled = 0;
    let lastEmitAt = 0;

    const sub = stream.addListener('audioStreamBuffer', (payload) => {
      if (!payload.data) return;
      const sr = payload.sampleRate || stream.sampleRate || requestedRate;
      const ch = Math.max(1, payload.channels || stream.channels || 1);
      const incoming = new Float32Array(payload.data);
      const frameCount = Math.floor(incoming.length / ch);
      if (frameCount <= 0) return;

      for (let i = 0; i < frameCount; i++) {
        ring[ringWriteOffset] = incoming[i * ch];
        ringWriteOffset = (ringWriteOffset + 1) % bufferSize;
      }
      totalSamplesFilled = Math.min(bufferSize, totalSamplesFilled + frameCount);

      const now = Date.now();
      if (totalSamplesFilled >= Math.min(2048, bufferSize) && now - lastEmitAt >= intervalMs) {
        lastEmitAt = now;
        const ordered = new Float32Array(bufferSize);
        const tailLen = bufferSize - ringWriteOffset;
        ordered.set(ring.subarray(ringWriteOffset), 0);
        ordered.set(ring.subarray(0, ringWriteOffset), tailLen);
        const rms = computeRms(ordered);
        options.onPcmFrame(ordered, sr, rms);
      }
    });

    try {
      await stream.start();
    } catch (err) {
      sub.remove();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      }).catch(() => undefined);
      throw err;
    }

    return {
      mode: 'native_pcm_stream',
      sampleRate: stream.sampleRate || requestedRate,
      stop: async () => {
        try {
          sub.remove();
          stream.stop();
        } catch {
          // Ignore stop race
        }
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: true,
        }).catch(() => undefined);
      },
    };
  }

  throw new Error(
    'Live raw PCM microphone streaming (AudioStream) requires an Expo SDK 58 runtime build. Re-run eas build or expo run:android/ios if using an older client binary.'
  );
}
