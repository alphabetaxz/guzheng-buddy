export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice?: SpeechSynthesisVoice | null;
}

export interface SpeechSynthesisLike {
  cancel(): void;
  speak(utterance: SpeechUtteranceLike): void;
  getVoices?: () => SpeechSynthesisVoice[];
}

export interface VoicePrompterOptions {
  synthesis?: SpeechSynthesisLike | null;
  createUtterance?: (text: string) => SpeechUtteranceLike;
  defaultLang?: string;
  defaultRate?: number;
  defaultPitch?: number;
  onSpeakStart?: (estimatedDurationMs: number) => void;
}

function resolveDefaultSynthesis(): SpeechSynthesisLike | null {
  const g = globalThis as unknown as { speechSynthesis?: SpeechSynthesisLike };
  return g.speechSynthesis ?? null;
}

function defaultCreateUtterance(text: string): SpeechUtteranceLike {
  const g = globalThis as unknown as {
    SpeechSynthesisUtterance?: new (t: string) => SpeechUtteranceLike;
  };
  if (g.SpeechSynthesisUtterance) {
    return new g.SpeechSynthesisUtterance(text);
  }
  return { text, lang: 'zh-CN', rate: 1, pitch: 1 };
}

/**
 * Child-friendly Chinese voice prompter backed by Web Speech API with:
 * - Automatic zh-CN voice selection when available
 * - Safe try/catch fallback for Android WebViews with unavailable TTS engines
 * - Speak duration callback for automatic microphone echo blanking
 */
export class VoicePrompter {
  private readonly synthesis: SpeechSynthesisLike | null;
  private readonly createUtterance: (text: string) => SpeechUtteranceLike;
  private readonly defaultLang: string;
  private readonly defaultRate: number;
  private readonly defaultPitch: number;
  private onSpeakStart?: (estimatedDurationMs: number) => void;
  private muted = false;

  constructor(options?: VoicePrompterOptions) {
    this.synthesis =
      options && 'synthesis' in options ? (options.synthesis ?? null) : resolveDefaultSynthesis();
    this.createUtterance = options?.createUtterance ?? defaultCreateUtterance;
    this.defaultLang = options?.defaultLang ?? 'zh-CN';
    this.defaultRate = options?.defaultRate ?? 0.95;
    this.defaultPitch = options?.defaultPitch ?? 1.2;
    this.onSpeakStart = options?.onSpeakStart;
  }

  setSpeakListener(listener?: (estimatedDurationMs: number) => void): void {
    this.onSpeakStart = listener;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stop();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private pickChineseVoice(): SpeechSynthesisVoice | null {
    try {
      const voices = this.synthesis?.getVoices?.();
      if (!voices || voices.length === 0) return null;
      return (
        voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ??
        voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
        null
      );
    } catch {
      return null;
    }
  }

  speak(
    text: string,
    options?: { rate?: number; pitch?: number; interrupt?: boolean },
  ): boolean {
    if (this.muted || !this.synthesis) {
      return false;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      return false;
    }

    try {
      if (options?.interrupt ?? true) {
        this.synthesis.cancel();
      }

      const utterance = this.createUtterance(trimmed);
      utterance.lang = this.defaultLang;
      utterance.rate = options?.rate ?? this.defaultRate;
      utterance.pitch = options?.pitch ?? this.defaultPitch;
      const zhVoice = this.pickChineseVoice();
      if (zhVoice) {
        utterance.voice = zhVoice;
      }

      // Estimate brief blanking duration (~170ms/char, capped at 1800ms so mic stays snappy)
      const estimatedMs = Math.min(1800, Math.max(450, trimmed.length * 165));
      this.onSpeakStart?.(estimatedMs);
      this.synthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    try {
      this.synthesis?.cancel();
    } catch {
      // Ignore Android WebView speechSynthesis cancel errors
    }
  }
}
