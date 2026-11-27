import { describe, expect, it, vi } from 'vitest';
import type { PitchFrame } from '../core/pitchMatcher';
import { PitchMatcher } from '../core/pitchMatcher';
import { generateKarplusStrongSamples } from './karplusStrong';
import { DualChannelPitchInput, PitchBufferAnalyzer } from './pitchInput';

describe('PitchBufferAnalyzer', () => {
  it('extracts PitchFrame (frequency, clarity, rms) from raw audio samples using Pitchy', () => {
    const sampleRate = 44100;
    const analyzer = new PitchBufferAnalyzer(2048);
    const ks = generateKarplusStrongSamples(293.66, sampleRate, 0.25); // String 11 (D4)
    const frame = analyzer.analyzeSamples(ks.subarray(2048, 4096), sampleRate, 123);

    expect(frame.timestampMs).toBe(123);
    expect(frame.rms).toBeGreaterThan(0.05);
    expect(frame.clarity).toBeGreaterThan(0.85);
    expect(Math.abs(1200 * Math.log2(frame.frequency / 293.66))).toBeLessThan(20);
  });

  it('returns zeroed frame on silent buffer', () => {
    const analyzer = new PitchBufferAnalyzer(2048);
    const silent = new Float32Array(2048);
    const frame = analyzer.analyzeSamples(silent, 44100);
    expect(frame.rms).toBe(0);
    expect(frame.frequency).toBe(0);
    expect(frame.clarity).toBe(0);
  });
});

describe('DualChannelPitchInput', () => {
  it('drives PitchMatcher end-to-end via simulated string plucks (dev/virtual channel)', () => {
    const input = new DualChannelPitchInput();
    const matcher = new PitchMatcher({ targetStringNum: 8 });
    const frames: PitchFrame[] = [];
    let confirmed = false;

    input.subscribe((frame) => {
      frames.push(frame);
      const res = matcher.processFrame(frame);
      if (res.confirmed) confirmed = true;
    });

    input.simulatePluck(8, { frameCount: 3 });
    expect(frames).toHaveLength(3);
    expect(confirmed).toBe(true);
  });

  it('streams real microphone frames through Pitchy and cleans up tracks on stop', async () => {
    const sampleRate = 44100;
    const ks = generateKarplusStrongSamples(440, sampleRate, 0.25);
    const trackStop = vi.fn();

    const mockStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    const mockAnalyser = {
      fftSize: 2048,
      getFloatTimeDomainData: vi.fn((buf: Float32Array) => {
        buf.set(ks.subarray(2048, 2048 + buf.length));
      }),
    };

    const mockCtx = {
      state: 'running',
      sampleRate,
      resume: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      createMediaStreamSource: vi.fn(() => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createAnalyser: vi.fn(() => mockAnalyser),
    };

    let pollTick: (() => void) | null = null;
    const input = new DualChannelPitchInput({
      getUserMedia: vi.fn(async () => mockStream),
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setIntervalFn: (fn) => {
        pollTick = fn;
        return 42;
      },
      clearIntervalFn: vi.fn(),
    });

    const matcher = new PitchMatcher({ targetStringNum: 8 });
    let confirmed = false;
    input.subscribe((frame) => {
      if (matcher.processFrame(frame).confirmed) confirmed = true;
    });

    await input.startMicrophone();
    expect(input.getStatus()).toBe('listening');
    expect(pollTick).not.toBeNull();

    // Simulate 3 timer frames from microphone analyser
    pollTick!();
    pollTick!();
    pollTick!();
    expect(confirmed).toBe(true);

    await input.stopMicrophone();
    expect(input.getStatus()).toBe('idle');
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(mockCtx.close).toHaveBeenCalledTimes(1);
  });

  it('transitions to error status when microphone permission is denied or unavailable', async () => {
    const input = new DualChannelPitchInput({
      getUserMedia: vi.fn(async () => {
        throw new Error('Permission denied');
      }),
    });

    await expect(input.startMicrophone()).rejects.toThrow('Permission denied');
    expect(input.getStatus()).toBe('error');
  });

  it('recovers true fundamental on bass guzheng string when 2nd harmonic is stronger than fundamental', () => {
    const sampleRate = 48000;
    const n = 4096;
    const analyzer = new PitchBufferAnalyzer(n);
    const buf = new Float32Array(n);

    // String 18 (A2 = 110 Hz) with strong 2nd harmonic (220 Hz = 1.5x) & 3rd harmonic (330 Hz = 0.5x)
    const f0 = 110;
    for (let i = 0; i < n; i += 1) {
      const t = i / sampleRate;
      buf[i] =
        0.22 * Math.sin(2 * Math.PI * f0 * t) +
        0.34 * Math.sin(2 * Math.PI * (2 * f0) * t) +
        0.12 * Math.sin(2 * Math.PI * (3 * f0) * t);
    }

    const frame = analyzer.analyzeSamples(buf, sampleRate);
    expect(frame.rms).toBeGreaterThan(0.1);
    expect(Math.abs(1200 * Math.log2(frame.frequency / f0))).toBeLessThan(15);
  });

  it('does NOT falsely drop a true higher-octave string (220 Hz) down to 110 Hz', () => {
    const sampleRate = 48000;
    const n = 4096;
    const analyzer = new PitchBufferAnalyzer(n);
    const buf = new Float32Array(n);

    // Real String 13 (A3 = 220 Hz) with its own 2nd harmonic (440 Hz), no 110 Hz energy
    const f0 = 220;
    for (let i = 0; i < n; i += 1) {
      const t = i / sampleRate;
      buf[i] =
        0.35 * Math.sin(2 * Math.PI * f0 * t) + 0.18 * Math.sin(2 * Math.PI * (2 * f0) * t);
    }

    const frame = analyzer.analyzeSamples(buf, sampleRate);
    expect(Math.abs(1200 * Math.log2(frame.frequency / f0))).toBeLessThan(15);
  });

  it('accurately detects the lowest guzheng string (21st string D2 = 73.42 Hz) with 4096 window', () => {
    const sampleRate = 48000;
    const analyzer = new PitchBufferAnalyzer(4096);
    const ks = generateKarplusStrongSamples(73.42, sampleRate, 0.35);
    const frame = analyzer.analyzeSamples(ks.subarray(4096, 8192), sampleRate);

    expect(frame.clarity).toBeGreaterThan(0.75);
    expect(Math.abs(1200 * Math.log2(frame.frequency / 73.42))).toBeLessThan(25);
  });

  it('blanks microphone pitch frames during speaker playback window to prevent acoustic self-triggering', async () => {
    const sampleRate = 44100;
    const ks = generateKarplusStrongSamples(440, sampleRate, 0.3);
    let now = 1000;

    const mockStream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    const mockAnalyser = {
      fftSize: 4096,
      getFloatTimeDomainData: vi.fn((buf: Float32Array) => {
        buf.set(ks.subarray(2048, 2048 + buf.length));
      }),
    };
    const mockCtx = {
      state: 'running',
      sampleRate,
      resume: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createAnalyser: vi.fn(() => mockAnalyser),
    };

    let pollTick: (() => void) | null = null;
    const input = new DualChannelPitchInput({
      getUserMedia: vi.fn(async () => mockStream),
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setIntervalFn: (fn) => {
        pollTick = fn;
        return 1;
      },
      clearIntervalFn: vi.fn(),
      nowFn: () => now,
    });

    const matcher = new PitchMatcher({ targetStringNum: 8 });
    const statuses: string[] = [];
    input.subscribe((frame) => {
      statuses.push(matcher.processFrame(frame).status);
    });

    await input.startMicrophone();
    input.blankFor(500); // blank until t = 1500
    expect(input.isBlanked()).toBe(true);

    pollTick!();
    pollTick!();
    pollTick!();
    expect(statuses).toEqual(['ignored_noise', 'ignored_noise', 'ignored_noise']);

    // Advance past blanking window -> real pluck confirms normally
    now = 1600;
    expect(input.isBlanked()).toBe(false);
    pollTick!();
    pollTick!();
    pollTick!();
    expect(statuses[statuses.length - 1]).toBe('confirmed');

    await input.stopMicrophone();
  });
});
