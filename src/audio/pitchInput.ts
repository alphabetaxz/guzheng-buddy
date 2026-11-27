import { PitchDetector } from 'pitchy';
import { getGuzhengString } from '../core/guzhengTuning';
import type { PitchFrame } from '../core/pitchMatcher';
import { computeRms } from './karplusStrong';

export type PitchFrameListener = (frame: PitchFrame) => void;
export type MicInputStatus = 'idle' | 'starting' | 'listening' | 'error';
export type MicSensitivityPreset = 'sensitive' | 'normal' | 'noisy';

export interface MicPresetParams {
  id: MicSensitivityPreset;
  label: string;
  desc: string;
  minRms: number;
  minClarity: number;
  toleranceCents: number;
  requiredConsecutiveFrames: number;
  tunerMinRms: number;
  tunerMinClarity: number;
}

export const MIC_SENSITIVITY_PRESETS: Record<MicSensitivityPreset, MicPresetParams> = {
  sensitive: {
    id: 'sensitive',
    label: '超灵敏',
    desc: '适合小朋友轻拨、手机离琴较远',
    minRms: 0.0045,
    minClarity: 0.66,
    toleranceCents: 60,
    requiredConsecutiveFrames: 2,
    tunerMinRms: 0.004,
    tunerMinClarity: 0.68,
  },
  normal: {
    id: 'normal',
    label: '标准',
    desc: '推荐 · 平衡灵敏度与抗干扰',
    minRms: 0.008,
    minClarity: 0.72,
    toleranceCents: 55,
    requiredConsecutiveFrames: 2,
    tunerMinRms: 0.007,
    tunerMinClarity: 0.74,
  },
  noisy: {
    id: 'noisy',
    label: '抗噪',
    desc: '适合客厅有人说话或背景较吵',
    minRms: 0.016,
    minClarity: 0.8,
    toleranceCents: 50,
    requiredConsecutiveFrames: 3,
    tunerMinRms: 0.014,
    tunerMinClarity: 0.8,
  },
};

export function getMicPresetParams(preset: MicSensitivityPreset): MicPresetParams {
  return MIC_SENSITIVITY_PRESETS[preset] ?? MIC_SENSITIVITY_PRESETS.normal;
}

export interface MicAnalyserLike {
  fftSize: number;
  getFloatTimeDomainData(array: Float32Array<ArrayBuffer>): void;
}

export interface MicBiquadFilterLike {
  type: BiquadFilterType;
  frequency: { value: number };
  Q: { value: number };
  connect(node: unknown): void;
  disconnect(): void;
}

export interface MicAudioContextLike {
  readonly state: AudioContextState;
  readonly sampleRate: number;
  resume(): Promise<void>;
  close(): Promise<void>;
  createMediaStreamSource(stream: MediaStream): {
    connect(node: unknown): void;
    disconnect(): void;
  };
  createBiquadFilter?: () => MicBiquadFilterLike;
  createAnalyser(): MicAnalyserLike;
}

export interface DualChannelPitchInputOptions {
  bufferSize?: number;
  pollIntervalMs?: number;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createAudioContext?: () => MicAudioContextLike;
  setIntervalFn?: (fn: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
  nowFn?: () => number;
}

const MIN_GUZHENG_FREQ = 58; // Below D2 (73.42 Hz) with margin
const MAX_GUZHENG_FREQ = 2600; // Above 2nd harmonic of D6 (1174.66 Hz)

/**
 * Computes Hann-windowed Goertzel magnitude at an exact arbitrary frequency.
 * Used to verify whether a candidate fundamental or octave harmonic has genuine
 * acoustic energy — eliminating octave-jump errors on real nylon-wound guzheng strings.
 */
export function computeGoertzelMagnitude(
  samples: Float32Array,
  sampleRate: number,
  targetFreq: number,
): number {
  const n = samples.length;
  if (n === 0 || targetFreq <= 0 || targetFreq >= sampleRate / 2) {
    return 0;
  }

  const omega = (2 * Math.PI * targetFreq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s1 = 0;
  let s2 = 0;
  const invNMinus1 = n > 1 ? (2 * Math.PI) / (n - 1) : 0;

  for (let i = 0; i < n; i += 1) {
    // Hann window greatly suppresses spectral leakage between octaves
    const w = 0.5 * (1 - Math.cos(invNMinus1 * i));
    const x = (samples[i] ?? 0) * w;
    const s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }

  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return power > 0 ? Math.sqrt(power) / n : 0;
}

/**
 * Maps raw RMS amplitude to a smooth 0..1 visual meter level using a log-like curve.
 */
export function rmsToVisualLevel(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0.001) return 0;
  const db = 20 * Math.log10(Math.min(1, rms));
  // Map -54 dB .. -12 dB -> 0 .. 1
  return Math.max(0, Math.min(1, (db + 54) / 42));
}

/**
 * Extracts PitchFrame (frequency, clarity, rms, level) from time-domain PCM samples via:
 * 1) DC-offset removal
 * 2) Pitchy MPM time-domain autocorrelation (4096 default window for accurate bass strings)
 * 3) Goertzel spectral octave/sub-octave disambiguation tuned for 21-string D-major guzheng
 */
export class PitchBufferAnalyzer {
  private readonly detector: PitchDetector<Float32Array>;
  private readonly scratchBuffer: Float32Array;
  readonly bufferSize: number;

  constructor(bufferSize: number = 4096) {
    this.bufferSize = bufferSize;
    this.detector = PitchDetector.forFloat32Array(bufferSize);
    this.scratchBuffer = new Float32Array(bufferSize);
  }

  analyzeSamples(samples: Float32Array, sampleRate: number, timestampMs?: number): PitchFrame {
    const len = samples.length;
    if (len === 0) {
      return { frequency: 0, clarity: 0, rms: 0, level: 0, timestampMs };
    }

    // 1. Remove DC offset into scratch buffer (or allocate if test passed different length)
    const work = len === this.scratchBuffer.length ? this.scratchBuffer : new Float32Array(len);
    let mean = 0;
    for (let i = 0; i < len; i += 1) {
      mean += samples[i] ?? 0;
    }
    mean /= len;

    for (let i = 0; i < len; i += 1) {
      work[i] = (samples[i] ?? 0) - mean;
    }

    const rms = computeRms(work);
    const level = rmsToVisualLevel(rms);
    if (rms < 1e-6) {
      return { frequency: 0, clarity: 0, rms: 0, level: 0, timestampMs };
    }

    // 2. Pitchy MPM fundamental estimate
    const [rawFreq, clarity] = this.detector.findPitch(work, sampleRate);
    if (!Number.isFinite(rawFreq) || rawFreq < MIN_GUZHENG_FREQ || rawFreq > MAX_GUZHENG_FREQ) {
      return { frequency: 0, clarity: 0, rms, level, timestampMs };
    }

    // 3. Goertzel octave / sub-octave disambiguation for plucked guzheng strings
    let frequency = rawFreq;
    if (clarity >= 0.55) {
      frequency = this.disambiguateOctave(work, sampleRate, rawFreq);
    }

    return { frequency, clarity, rms, level, timestampMs };
  }

  private disambiguateOctave(samples: Float32Array, sampleRate: number, freq: number): number {
    const magF = computeGoertzelMagnitude(samples, sampleRate, freq);
    if (magF <= 1e-7) {
      return freq;
    }

    // Case A: MPM jumped an octave UP onto the strong 2nd harmonic (2*f0) of a bass/mid string.
    // If f/2 is within guzheng range and carries real fundamental + odd-harmonic (3*f0 = 1.5*f) energy,
    // recover the true fundamental f/2!
    const halfFreq = freq * 0.5;
    if (halfFreq >= 65) {
      const magHalf = computeGoertzelMagnitude(samples, sampleRate, halfFreq);
      const magThreeHalves = computeGoertzelMagnitude(samples, sampleRate, freq * 1.5);
      const halfRatio = magHalf / magF;
      const oddHarmonicRatio = magThreeHalves / magF;

      if (halfRatio >= 0.55 || (halfRatio >= 0.28 && oddHarmonicRatio >= 0.14)) {
        return halfFreq;
      }
    }

    // Case B: MPM latched onto a sub-octave period (2T -> f0/2) where f has almost no true energy,
    // while 2*f holds the dominant peak and 1.5*f (3rd harmonic of f) is absent.
    const doubleFreq = freq * 2;
    if (doubleFreq <= 1300) {
      const magDouble = computeGoertzelMagnitude(samples, sampleRate, doubleFreq);
      if (magDouble > 1e-7) {
        const fundToDoubleRatio = magF / magDouble;
        const oddToDoubleRatio =
          computeGoertzelMagnitude(samples, sampleRate, freq * 1.5) / magDouble;
        if (fundToDoubleRatio < 0.18 && oddToDoubleRatio < 0.14) {
          return doubleFreq;
        }
      }
    }

    return freq;
  }
}

function defaultGetUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream> {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav?.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('Microphone getUserMedia is not available'));
  }
  return nav.mediaDevices.getUserMedia(constraints);
}

function defaultCreateMicAudioContext(): MicAudioContextLike {
  const globalObj = globalThis as unknown as {
    AudioContext?: new () => MicAudioContextLike;
    webkitAudioContext?: new () => MicAudioContextLike;
  };
  const Ctor = globalObj.AudioContext ?? globalObj.webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this environment');
  }
  return new Ctor();
}

/**
 * Dual-channel pitch input stream supporting:
 * 1) Real-time microphone capture with bandpass pre-filtering + 4096-sample Pitchy + Goertzel octave correction
 * 2) Speaker echo blanking window so app chimes/TTS never self-trigger pitch matching
 * 3) Simulated string plucks for virtual keyboard / dev testing without a physical guzheng
 */
export class DualChannelPitchInput {
  private readonly analyzer: PitchBufferAnalyzer;
  private readonly pollIntervalMs: number;
  private readonly getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  private readonly createAudioContext: () => MicAudioContextLike;
  private readonly setIntervalFn: (fn: () => void, ms: number) => unknown;
  private readonly clearIntervalFn: (id: unknown) => void;
  private readonly nowFn: () => number;

  private readonly listeners = new Set<PitchFrameListener>();
  private status: MicInputStatus = 'idle';
  private lastError: string | null = null;
  private blankUntilMs = 0;

  private stream: MediaStream | null = null;
  private audioCtx: MicAudioContextLike | null = null;
  private connectedNodes: Array<{ disconnect(): void }> = [];
  private pollTimer: unknown = null;

  constructor(options?: DualChannelPitchInputOptions) {
    const bufferSize = options?.bufferSize ?? 4096;
    this.analyzer = new PitchBufferAnalyzer(bufferSize);
    this.pollIntervalMs = options?.pollIntervalMs ?? 30;
    this.getUserMedia = options?.getUserMedia ?? defaultGetUserMedia;
    this.createAudioContext = options?.createAudioContext ?? defaultCreateMicAudioContext;
    this.setIntervalFn =
      options?.setIntervalFn ?? ((fn, ms) => globalThis.setInterval(fn, ms));
    this.clearIntervalFn =
      options?.clearIntervalFn ?? ((id) => globalThis.clearInterval(id as number));
    this.nowFn = options?.nowFn ?? Date.now;
  }

  getStatus(): MicInputStatus {
    return this.status;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  /**
   * Temporarily blanks microphone pitch acceptance while the phone speaker plays
   * synth reference notes, chimes, or TTS voice prompts.
   */
  blankFor(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return;
    const targetUntil = this.nowFn() + durationMs;
    if (targetUntil > this.blankUntilMs) {
      this.blankUntilMs = targetUntil;
    }
  }

  isBlanked(): boolean {
    return this.nowFn() < this.blankUntilMs;
  }

  subscribe(listener: PitchFrameListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emitFrame(frame: PitchFrame): void {
    for (const listener of this.listeners) {
      listener(frame);
    }
  }

  /**
   * Simulates plucking a guzheng string (or custom frequency) by emitting consecutive PitchFrames.
   */
  simulatePluck(
    stringNumOrFreq: number,
    options?: {
      isFrequency?: boolean;
      frameCount?: number;
      clarity?: number;
      rms?: number;
      centsOffset?: number;
    },
  ): void {
    let baseFreq: number;
    if (options?.isFrequency) {
      baseFreq = stringNumOrFreq;
    } else {
      const str = getGuzhengString(stringNumOrFreq);
      if (!str) {
        throw new RangeError(`Invalid guzheng string number: ${stringNumOrFreq}`);
      }
      baseFreq = str.frequency;
    }

    const centsOffset = options?.centsOffset ?? 0;
    const frequency = baseFreq * Math.pow(2, centsOffset / 1200);
    const frameCount = options?.frameCount ?? 3;
    const clarity = options?.clarity ?? 0.94;
    const startRms = options?.rms ?? 0.12;
    const baseTime = this.nowFn();

    for (let i = 0; i < frameCount; i += 1) {
      const rms = Math.max(0.02, startRms * Math.pow(0.9, i));
      this.emitFrame({
        frequency,
        clarity,
        rms,
        level: rmsToVisualLevel(rms),
        timestampMs: baseTime + i * this.pollIntervalMs,
      });
    }
  }

  async startMicrophone(): Promise<void> {
    if (this.status === 'listening' || this.status === 'starting') {
      return;
    }

    this.status = 'starting';
    this.lastError = null;

    try {
      // Disable speech-oriented DSP filters so musical sustain & overtones stay intact
      const stream = await this.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });

      const ctx = this.createAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = this.analyzer.bufferSize;

      const nodes: Array<{ disconnect(): void }> = [source];

      // Insert musical bandpass filter (60 Hz highpass + 2600 Hz lowpass) when supported
      if (typeof ctx.createBiquadFilter === 'function') {
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 60;
        highpass.Q.value = 0.7;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 2600;
        lowpass.Q.value = 0.7;

        source.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(analyser);
        nodes.push(highpass, lowpass);
      } else {
        source.connect(analyser);
      }

      const pcmBuffer = new Float32Array(this.analyzer.bufferSize);
      this.stream = stream;
      this.audioCtx = ctx;
      this.connectedNodes = nodes;
      this.status = 'listening';

      this.pollTimer = this.setIntervalFn(() => {
        const now = this.nowFn();
        analyser.getFloatTimeDomainData(pcmBuffer);

        if (now < this.blankUntilMs) {
          const rms = computeRms(pcmBuffer);
          this.emitFrame({
            frequency: 0,
            clarity: 0,
            rms: 0,
            level: rmsToVisualLevel(rms) * 0.35,
            blanked: true,
            timestampMs: now,
          });
          return;
        }

        const frame = this.analyzer.analyzeSamples(pcmBuffer, ctx.sampleRate, now);
        this.emitFrame(frame);
      }, this.pollIntervalMs);
    } catch (err) {
      this.status = 'error';
      this.lastError = err instanceof Error ? err.message : 'Failed to start microphone';
      await this.cleanupMedia();
      throw err;
    }
  }

  async stopMicrophone(): Promise<void> {
    await this.cleanupMedia();
    this.status = 'idle';
  }

  private async cleanupMedia(): Promise<void> {
    if (this.pollTimer !== null) {
      this.clearIntervalFn(this.pollTimer);
      this.pollTimer = null;
    }
    for (const node of this.connectedNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
    this.connectedNodes = [];
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      await ctx.close();
    }
  }
}
