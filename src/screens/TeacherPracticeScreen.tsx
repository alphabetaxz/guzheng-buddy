import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GuzhengSynth } from '../audio/guzhengSynth';
import {
  getMicPresetParams,
  type DualChannelPitchInput,
  type MicInputStatus,
  type MicSensitivityPreset,
} from '../audio/pitchInput';
import type { VoicePrompter } from '../audio/voicePrompter';
import { GuzhengBoard } from '../components/GuzhengBoard';
import { MicStatusBar } from '../components/MicStatusBar';
import { ParticleFireworks } from '../components/ParticleFireworks';
import type { LessonCoursePack } from '../core/coursePack';
import {
  FINGERING_META,
  GUZHENG_21_STRINGS,
  getGuzhengString,
  getStringDirectionHint,
  type GuzhengString,
} from '../core/guzhengTuning';
import {
  PracticeSession,
  type PracticeMode,
  type PracticeSessionState,
} from '../core/practiceSession';

export interface TeacherPracticeScreenProps {
  coursePack: LessonCoursePack;
  overrideVideoUrl: string | null;
  synth: GuzhengSynth;
  prompter: VoicePrompter;
  pitchInput: DualChannelPitchInput;
  micPreset: MicSensitivityPreset;
  onChangeMicPreset: (preset: MicSensitivityPreset) => void;
  onAttachVideoUrl: (url: string) => void;
  onBack: () => void;
  onEarnStars: (stars: number) => void;
}

export function TeacherPracticeScreen({
  coursePack,
  overrideVideoUrl,
  synth,
  prompter,
  pitchInput,
  micPreset,
  onChangeMicPreset,
  onAttachVideoUrl,
  onBack,
  onEarnStars,
}: TeacherPracticeScreenProps) {
  const [mode, setMode] = useState<PracticeMode>('watch_then_play');
  const presetParams = getMicPresetParams(micPreset);
  const sessionRef = useRef<PracticeSession>(
    new PracticeSession(coursePack, {
      mode,
      matcherOptions: {
        minRms: presetParams.minRms,
        minClarity: presetParams.minClarity,
        toleranceCents: presetParams.toleranceCents,
        requiredConsecutiveFrames: presetParams.requiredConsecutiveFrames,
      },
    }),
  );
  const [state, setState] = useState<PracticeSessionState>(() => sessionRef.current.getState());

  const [slowSpeed, setSlowSpeed] = useState(true);
  const [abLoop, setAbLoop] = useState(true);
  const [mirrored, setMirrored] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [demoStepIdx, setDemoStepIdx] = useState<number | null>(null);

  const [pluckedNum, setPluckedNum] = useState<number | null>(null);
  const [pluckNonce, setPluckNonce] = useState(0);
  const [fireworkKey, setFireworkKey] = useState(0);
  const [fireworkIntensity, setFireworkIntensity] = useState<'normal' | 'celebration'>('normal');
  const [micStatus, setMicStatus] = useState<MicInputStatus>(() => pitchInput.getStatus());
  const [micLevel, setMicLevel] = useState(0);
  const [isBlanked, setIsBlanked] = useState(false);
  const [heardWrongString, setHeardWrongString] = useState<GuzhengString | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const demoTimersRef = useRef<number[]>([]);
  const wrongHintTimerRef = useRef<number | null>(null);

  const effectiveVideoUrl = overrideVideoUrl ?? coursePack.videoUrl;
  const hasRealVideo = useMemo(() => {
    if (videoFailed) return false;
    return (
      effectiveVideoUrl.startsWith('blob:') ||
      effectiveVideoUrl.startsWith('http://') ||
      effectiveVideoUrl.startsWith('https://') ||
      effectiveVideoUrl.startsWith('data:')
    );
  }, [effectiveVideoUrl, videoFailed]);

  const stringRange = useMemo<[number, number]>(() => {
    let min = 7;
    let max = 12;
    for (const seg of coursePack.segments) {
      for (const st of seg.steps) {
        if (st.stringNum < min) min = st.stringNum;
        if (st.stringNum > max) max = st.stringNum;
      }
    }
    return [min, max];
  }, [coursePack]);

  const demoStrings = useMemo(
    () =>
      [...GUZHENG_21_STRINGS]
        .reverse()
        .filter((s) => s.num >= stringRange[0] && s.num <= stringRange[1]),
    [stringRange],
  );

  const clearDemoTimers = () => {
    for (const id of demoTimersRef.current) {
      window.clearTimeout(id);
    }
    demoTimersRef.current = [];
  };

  const clearWrongHint = () => {
    if (wrongHintTimerRef.current !== null) {
      window.clearTimeout(wrongHintTimerRef.current);
      wrongHintTimerRef.current = null;
    }
    setHeardWrongString(null);
  };

  const showWrongHint = (detected: GuzhengString) => {
    setHeardWrongString(detected);
    if (wrongHintTimerRef.current !== null) {
      window.clearTimeout(wrongHintTimerRef.current);
    }
    wrongHintTimerRef.current = window.setTimeout(() => {
      setHeardWrongString(null);
      wrongHintTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    const p = getMicPresetParams(micPreset);
    sessionRef.current.updateMatcherOptions({
      minRms: p.minRms,
      minClarity: p.minClarity,
      toleranceCents: p.toleranceCents,
      requiredConsecutiveFrames: p.requiredConsecutiveFrames,
    });
  }, [micPreset]);

  useEffect(() => {
    clearDemoTimers();
    const p = getMicPresetParams(micPreset);
    sessionRef.current = new PracticeSession(coursePack, {
      mode,
      matcherOptions: {
        minRms: p.minRms,
        minClarity: p.minClarity,
        toleranceCents: p.toleranceCents,
        requiredConsecutiveFrames: p.requiredConsecutiveFrames,
      },
    });
    setState(sessionRef.current.getState());
    setVideoFailed(false);
    setDemoStepIdx(null);
    clearWrongHint();
  }, [coursePack]);

  useEffect(() => {
    return () => {
      clearDemoTimers();
      clearWrongHint();
      prompter.stop();
      void pitchInput.stopMicrophone();
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = slowSpeed ? 0.6 : 1.0;
    (video as HTMLVideoElement & { preservesPitch?: boolean }).preservesPitch = true;
  }, [slowSpeed, hasRealVideo]);

  useEffect(() => {
    const unsub = pitchInput.subscribe((frame) => {
      setMicLevel(frame.level ?? 0);
      setIsBlanked(Boolean(frame.blanked));

      const session = sessionRef.current;
      const before = session.getState();
      if (before.phase !== 'follow' || frame.blanked) return;

      const res = session.processPitchFrame(frame);
      if (res.matchResult?.detectedString && res.matchResult.status === 'wrong_string') {
        showWrongHint(res.matchResult.detectedString);
      }
      if (res.stepCompleted) {
        const hitNum = before.currentStep?.stringNum ?? null;
        if (hitNum !== null) {
          setPluckedNum(hitNum);
          setPluckNonce((n) => n + 1);
        }
        clearWrongHint();
        handleStepAdvanced(res.segmentCompleted, res.courseCompleted);
      }
    });
    return unsub;
  }, [coursePack]);

  const handleStepAdvanced = (segmentCompleted: boolean, courseCompleted: boolean) => {
    const nextState = sessionRef.current.getState();
    setState(nextState);

    if (courseCompleted) {
      setFireworkIntensity('celebration');
      setFireworkKey((k) => k + 1);
      synth.playWinChord();
      prompter.speak('太棒啦！整首曲子都跟弹完成啦！');
      onEarnStars(nextState.starsEarned);
      return;
    }

    setFireworkIntensity('normal');
    setFireworkKey((k) => k + 1);
    synth.playStarChime();

    if (segmentCompleted && nextState.currentSegment) {
      window.setTimeout(() => {
        prompter.speak(nextState.currentSegment!.promptVoiceText);
        if (nextState.phase === 'demo') {
          playCurrentSegmentDemo();
        }
      }, 360);
    }
  };

  const playCurrentSegmentDemo = () => {
    void synth.unlock();
    clearDemoTimers();
    const curState = sessionRef.current.getState();
    const seg = curState.currentSegment;
    if (!seg) return;

    if (hasRealVideo && videoRef.current) {
      const video = videoRef.current;
      video.currentTime = seg.videoStartSec;
      video.playbackRate = slowSpeed ? 0.6 : 1.0;
      void video.play().then(() => setVideoPlaying(true)).catch(() => {});
      return;
    }

    const intervalMs = slowSpeed ? 620 : 380;
    setVideoPlaying(true);

    seg.steps.forEach((step, idx) => {
      const t = window.setTimeout(() => {
        setDemoStepIdx(idx);
        synth.playString(step.stringNum, slowSpeed ? 1.05 : 0.8);
      }, idx * intervalMs);
      demoTimersRef.current.push(t);
    });

    const endTimer = window.setTimeout(() => {
      setDemoStepIdx(null);
      setVideoPlaying(false);
      if (sessionRef.current.getState().phase === 'demo') {
        sessionRef.current.completeDemo();
        setState(sessionRef.current.getState());
        prompter.speak('轮到宝贝弹啦！');
      } else if (abLoop && mode === 'play_along') {
        playCurrentSegmentDemo();
      }
    }, seg.steps.length * intervalMs + 280);
    demoTimersRef.current.push(endTimer);
  };

  const handleVideoTimeUpdate = () => {
    const video = videoRef.current;
    const seg = state.currentSegment;
    if (!video || !seg) return;

    if (video.currentTime >= seg.videoEndSec) {
      if (state.phase === 'demo') {
        video.pause();
        video.currentTime = seg.videoEndSec;
        setVideoPlaying(false);
        sessionRef.current.completeDemo();
        setState(sessionRef.current.getState());
        prompter.speak('轮到宝贝弹啦！');
      } else if (abLoop) {
        video.currentTime = seg.videoStartSec;
        void video.play().catch(() => {});
      } else {
        video.pause();
        setVideoPlaying(false);
      }
    }
  };

  const handleTogglePlayPause = () => {
    void synth.unlock();
    if (hasRealVideo && videoRef.current) {
      const video = videoRef.current;
      if (videoPlaying) {
        video.pause();
        setVideoPlaying(false);
      } else {
        const seg = state.currentSegment;
        if (seg && (video.currentTime < seg.videoStartSec || video.currentTime >= seg.videoEndSec)) {
          video.currentTime = seg.videoStartSec;
        }
        void video.play().then(() => setVideoPlaying(true)).catch(() => {});
      }
      return;
    }

    if (videoPlaying) {
      clearDemoTimers();
      setVideoPlaying(false);
      setDemoStepIdx(null);
    } else {
      playCurrentSegmentDemo();
    }
  };

  const enterFollowImmediately = () => {
    void synth.unlock();
    clearDemoTimers();
    setVideoPlaying(false);
    setDemoStepIdx(null);
    if (videoRef.current) {
      videoRef.current.pause();
    }
    sessionRef.current.completeDemo();
    setState(sessionRef.current.getState());
    prompter.speak('轮到宝贝弹啦！');
  };

  const handleSwitchMode = (nextMode: PracticeMode) => {
    clearDemoTimers();
    setVideoPlaying(false);
    setDemoStepIdx(null);
    setMode(nextMode);
    sessionRef.current.setMode(nextMode);
    setState(sessionRef.current.getState());
  };

  const handleReset = () => {
    clearDemoTimers();
    clearWrongHint();
    setVideoPlaying(false);
    setDemoStepIdx(null);
    sessionRef.current.reset();
    setState(sessionRef.current.getState());
  };

  const handlePluckString = (str: GuzhengString) => {
    void synth.unlock();
    synth.playTone(str.frequency);
    setPluckedNum(str.num);
    setPluckNonce((n) => n + 1);

    const cur = sessionRef.current.getState();
    if (cur.phase === 'completed') {
      handleReset();
      return;
    }
    // If child taps directly on the board while demo is idle, enter follow mode gracefully instead of blocking them!
    if (cur.phase === 'demo') {
      if (!videoPlaying) {
        sessionRef.current.completeDemo();
        setState(sessionRef.current.getState());
      } else {
        return;
      }
    }

    const res = sessionRef.current.submitStringHit(str.num);
    if (res.stepCompleted) {
      clearWrongHint();
      handleStepAdvanced(res.segmentCompleted, res.courseCompleted);
    } else {
      showWrongHint(str);
    }
  };

  const handlePickLocalVideo = (e: Event) => {
    const target = e.currentTarget as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setVideoFailed(false);
    onAttachVideoUrl(blobUrl);
  };

  const toggleMic = async () => {
    void synth.unlock();
    if (micStatus === 'listening') {
      await pitchInput.stopMicrophone();
      setMicStatus(pitchInput.getStatus());
      setMicLevel(0);
      return;
    }
    try {
      setMicStatus('starting');
      await pitchInput.startMicrophone();
      setMicStatus(pitchInput.getStatus());
      prompter.speak('真琴收音已开启！');
    } catch {
      setMicStatus('error');
    }
  };

  const activeSeg = state.currentSegment;
  const activeStep = state.currentStep;
  const demoActiveStep =
    demoStepIdx !== null && activeSeg ? activeSeg.steps[demoStepIdx] ?? null : null;
  const highlightedStringNum =
    state.phase === 'demo'
      ? (demoActiveStep?.stringNum ?? activeStep?.stringNum ?? null)
      : (activeStep?.stringNum ?? null);
  const highlightedFinger =
    state.phase === 'demo'
      ? (demoActiveStep?.finger ?? activeStep?.finger ?? 'tuo')
      : (activeStep?.finger ?? 'tuo');

  return (
    <div class="w-full h-full flex flex-col justify-between safe-shell paper-stage relative overflow-hidden gap-1.5">
      <ParticleFireworks burstKey={fireworkKey} intensity={fireworkIntensity} />

      {/* Top Bar */}
      <header class="flex items-center justify-between gap-2 relative z-10">
        <div class="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              clearDemoTimers();
              clearWrongHint();
              prompter.stop();
              void pitchInput.stopMicrophone();
              onBack();
            }}
            aria-label="返回首页"
            class="surface-pill shrink-0 w-10 h-10 rounded-full border border-amber-200 flex items-center justify-center text-lg active:scale-90 transition"
          >
            🏠
          </button>

          <div class="surface-pill px-3 h-10 rounded-full border border-indigo-200 flex items-center gap-1.5 min-w-0">
            <span class="text-xs font-black text-indigo-800 truncate">{coursePack.title}</span>
            <span class="text-[10px] font-black bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full shrink-0">
              第 {state.segmentIndex + 1}/{state.totalSegments} 句
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              handleSwitchMode(mode === 'watch_then_play' ? 'play_along' : 'watch_then_play')
            }
            class="surface-pill shrink-0 px-3 h-10 rounded-full border border-indigo-200 text-xs font-black text-stone-700 flex items-center gap-1 active:scale-95 transition"
          >
            <span>{mode === 'watch_then_play' ? '👀 先看后弹' : '🎵 边看边弹'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handlePickLocalVideo}
            class="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="导入老师视频"
            title="从手机相册导入老师示范视频"
            class="surface-pill shrink-0 px-2.5 h-10 rounded-full border border-amber-200 flex items-center gap-1 text-xs font-black text-stone-700 active:scale-95 transition"
          >
            <span>📂</span>
            <span class="hidden lg:inline">换视频</span>
          </button>
        </div>

        {/* Right Controls */}
        <div class="flex items-center gap-1.5 shrink-0">
          <MicStatusBar
            micStatus={micStatus}
            micLevel={micLevel}
            isBlanked={isBlanked}
            micPreset={micPreset}
            onToggleMic={() => void toggleMic()}
            onChangePreset={onChangeMicPreset}
          />

          <button
            type="button"
            onClick={handleReset}
            aria-label="重新开始"
            class="surface-pill w-10 h-10 rounded-full border border-amber-200 flex items-center justify-center text-base active:scale-90 transition"
          >
            🔄
          </button>
        </div>
      </header>

      {/* Step Sequence Strip + Directional Hint */}
      <div class="relative z-10 flex items-center justify-between gap-2 surface-pill rounded-2xl px-3 py-1 border border-amber-200/90">
        <div class="flex items-center gap-1.5 overflow-x-auto thin-scroll">
          {(activeSeg?.steps ?? []).map((st, idx) => {
            const done = state.phase === 'completed' || idx < state.stepIndex;
            const active =
              (state.phase === 'follow' && idx === state.stepIndex) ||
              (state.phase === 'demo' && idx === demoStepIdx);
            const strInfo = getGuzhengString(st.stringNum);
            const fingerInfo = FINGERING_META[st.finger];
            return (
              <div
                key={`${activeSeg?.id}-${idx}`}
                class={[
                  'shrink-0 px-2.5 h-8 rounded-xl flex items-center gap-1 text-xs font-black border transition-all',
                  done
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                    : active
                      ? 'bg-amber-200 border-amber-500 text-stone-900 scale-105 shadow-sm'
                      : 'bg-white border-stone-200 text-stone-500',
                ].join(' ')}
              >
                <span>{done ? '🌟' : strInfo?.animalEmoji ?? '🎵'}</span>
                <span>{st.label ?? `${fingerInfo.label}${st.stringNum}弦`}</span>
              </div>
            );
          })}
        </div>

        <div class="text-[11px] font-bold text-stone-600 whitespace-nowrap shrink-0">
          {heardWrongString && activeStep
            ? `听到 ${heardWrongString.num}弦 · ${getStringDirectionHint(heardWrongString.num, activeStep.stringNum)}`
            : state.phase === 'demo'
              ? '👀 先点左侧播放示范，或直接点右侧开弹'
              : '🌟 轮到宝贝啦，拨响右侧发光琴弦'}
        </div>
      </div>

      {/* Main Split: Left 46% Teacher Demo | Right 54% Interactive Guzheng Board */}
      <div class="flex-1 grid grid-cols-[46fr_54fr] gap-2.5 min-h-0">
        {/* Left: Teacher Video or Animated Overhead Demo */}
        <div class="rounded-[22px] bg-stone-900 border-2 border-stone-700 shadow-lg relative overflow-hidden flex flex-col justify-between p-2">
          <div
            class={[
              'flex-1 rounded-2xl overflow-hidden relative flex flex-col justify-between bg-stone-950 transition-transform duration-300',
              mirrored ? 'scale-y-[-1]' : '',
            ].join(' ')}
          >
            {hasRealVideo ? (
              <video
                ref={videoRef}
                src={effectiveVideoUrl}
                playsInline
                onTimeUpdate={handleVideoTimeUpdate}
                onError={() => setVideoFailed(true)}
                class="w-full h-full object-cover"
              />
            ) : (
              <div class="w-full h-full guzheng-wood border border-amber-900/90 flex flex-col justify-between py-2.5 px-2.5 relative">
                <div class="absolute top-0 bottom-0 right-5 w-2.5 rosewood-frame border-x border-amber-400/50 pointer-events-none" />
                {demoStrings.map((s) => {
                  const isDemoHit = demoActiveStep?.stringNum === s.num;
                  const fingerMeta = demoActiveStep ? FINGERING_META[demoActiveStep.finger] : null;
                  return (
                    <div
                      key={s.num}
                      class={[
                        'relative flex items-center flex-1 gap-1.5',
                        isDemoHit ? 'pluck-anim' : '',
                      ].join(' ')}
                    >
                      <span
                        class={[
                          'w-5 text-[10px] font-black text-center',
                          s.isGreen ? 'text-emerald-300' : 'text-amber-100/75',
                        ].join(' ')}
                      >
                        {s.num}
                      </span>
                      <div class="flex-1 relative flex items-center">
                        <div
                          class={[
                            'w-full rounded-full transition-all',
                            s.isGreen
                              ? 'h-1 bg-emerald-400 shadow-[0_0_8px_#34d399]'
                              : isDemoHit
                                ? 'h-[3px] bg-amber-300 shadow-[0_0_10px_#fcd34d]'
                                : 'h-[2px] bg-amber-100/65',
                          ].join(' ')}
                        />
                        {isDemoHit && fingerMeta && (
                          <span class="absolute right-6 px-2 py-0.5 rounded-full bg-amber-300 text-stone-900 text-xs font-black shadow-md border border-white flex items-center gap-1">
                            <span>{s.animalEmoji}</span>
                            <span>{fingerMeta.emoji} {fingerMeta.label}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Clear Ready CTA Overlay when paused in Demo phase so screen never feels stuck */}
            {state.phase === 'demo' && !videoPlaying && (
              <div
                class={[
                  'absolute inset-0 bg-stone-950/50 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2.5 p-3 text-center',
                  mirrored ? 'scale-y-[-1]' : '',
                ].join(' ')}
              >
                <div class="text-xs font-bold text-amber-100 max-w-[260px]">
                  {activeSeg?.promptVoiceText}
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={playCurrentSegmentDemo}
                    class="px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black shadow-lg border border-white/40 active:scale-95 transition"
                  >
                    ▶️ 播放老师示范
                  </button>
                  <button
                    type="button"
                    onClick={enterFollowImmediately}
                    class="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black shadow-lg border border-white/40 active:scale-95 transition"
                  >
                    ✋ 我直接开弹
                  </button>
                </div>
              </div>
            )}

            {/* Phase Badge */}
            <div
              class={[
                'absolute top-2 left-2 px-2.5 py-0.5 rounded-full text-[11px] font-black shadow border',
                mirrored ? 'scale-y-[-1]' : '',
                state.phase === 'demo'
                  ? 'bg-indigo-600/90 text-white border-indigo-300'
                  : state.phase === 'follow'
                    ? 'bg-emerald-500/95 text-white border-emerald-200'
                    : 'bg-amber-400 text-stone-900 border-white',
              ].join(' ')}
            >
              {state.phase === 'demo'
                ? videoPlaying
                  ? '👩‍🏫 老师示范中…'
                  : '👩‍🏫 等待播放示范'
                : state.phase === 'follow'
                  ? '🌟 轮到宝贝弹啦'
                  : '🎉 本曲完成'}
            </div>
          </div>

          {/* Control Bar with Clear Labels */}
          <div class="mt-1.5 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              class="h-10 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white flex items-center justify-center gap-1 text-xs font-black shadow active:scale-95 transition"
            >
              <span>{videoPlaying ? '⏸️' : '▶️'}</span>
              <span>{videoPlaying ? '暂停' : '示范'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSlowSpeed((v) => !v)}
              class={[
                'h-10 rounded-xl flex items-center justify-center gap-1 text-xs font-black shadow active:scale-95 transition',
                slowSpeed
                  ? 'bg-emerald-600 text-white ring-1 ring-emerald-300'
                  : 'bg-stone-700 text-stone-200',
              ].join(' ')}
            >
              <span>🐢</span>
              <span>{slowSpeed ? '0.6x' : '1.0x'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAbLoop((v) => !v)}
              class={[
                'h-10 rounded-xl flex items-center justify-center gap-1 text-xs font-black shadow active:scale-95 transition',
                abLoop
                  ? 'bg-amber-500 text-stone-950 ring-1 ring-amber-200'
                  : 'bg-stone-700 text-stone-200',
              ].join(' ')}
            >
              <span>🔁</span>
              <span>循环</span>
            </button>

            <button
              type="button"
              onClick={() => setMirrored((v) => !v)}
              class={[
                'h-10 rounded-xl flex items-center justify-center gap-1 text-xs font-black shadow active:scale-95 transition',
                mirrored
                  ? 'bg-sky-500 text-white ring-1 ring-sky-200'
                  : 'bg-stone-700 text-stone-200',
              ].join(' ')}
            >
              <span>🪞</span>
              <span>镜像</span>
            </button>
          </div>
        </div>

        {/* Right: Interactive Follow-Along Guzheng Strings */}
        <div class="flex min-h-0 relative">
          <GuzhengBoard
            zoom="focus"
            stringRange={stringRange}
            targetStringNum={highlightedStringNum}
            targetFinger={highlightedFinger}
            pluckedStringNum={pluckedNum}
            pluckNonce={pluckNonce}
            heardWrongStringNum={heardWrongString?.num ?? null}
            onPluckString={handlePluckString}
          />
        </div>
      </div>

      {/* Course Completed Modal */}
      {state.phase === 'completed' && (
        <div class="fixed inset-0 z-30 bg-stone-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div class="clay-card pop-in rounded-[32px] bg-gradient-to-b from-white to-amber-50 border-4 border-amber-300 px-8 py-6 flex flex-col items-center gap-3 text-center shadow-2xl">
            <div class="text-5xl float-slow">🏆 🌟 🎶</div>
            <div class="text-lg font-black text-stone-800">《{coursePack.title}》跟弹完成！</div>
            <div class="text-xl font-black text-amber-600">收获 🌟 × {state.starsEarned}</div>
            <button
              type="button"
              onClick={handleReset}
              class="clay-card mt-1 px-7 h-12 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-2 border-white text-sm font-black shadow-lg active:scale-95 transition"
            >
              🔄 再弹一遍
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
