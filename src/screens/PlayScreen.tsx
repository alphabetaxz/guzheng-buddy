import { useEffect, useRef, useState } from 'preact/hooks';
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
import {
  ALL_GAME_LEVELS,
  GameSession,
  formatStepVoicePrompt,
  type BoardZoom,
  type GameSessionState,
} from '../core/gameLevels';
import {
  FINGERING_META,
  OCTAVE_LABEL_ZH,
  findNearestString,
  getStringDirectionHint,
  type GuzhengString,
} from '../core/guzhengTuning';

export interface PlayScreenProps {
  synth: GuzhengSynth;
  prompter: VoicePrompter;
  pitchInput: DualChannelPitchInput;
  micPreset: MicSensitivityPreset;
  onChangeMicPreset: (preset: MicSensitivityPreset) => void;
  completedLevelIds: readonly string[];
  initialFreePlay?: boolean;
  onBack: () => void;
  onCompleteLevel: (levelId: string, starsEarned: number) => void;
}

export function PlayScreen({
  synth,
  prompter,
  pitchInput,
  micPreset,
  onChangeMicPreset,
  completedLevelIds,
  initialFreePlay = false,
  onBack,
  onCompleteLevel,
}: PlayScreenProps) {
  const [freePlay, setFreePlay] = useState(initialFreePlay);
  const [levelIdx, setLevelIdx] = useState(0);
  const currentLevel = ALL_GAME_LEVELS[levelIdx] ?? ALL_GAME_LEVELS[0]!;

  const presetParams = getMicPresetParams(micPreset);

  const sessionRef = useRef<GameSession>(
    new GameSession(currentLevel, {
      minRms: presetParams.minRms,
      minClarity: presetParams.minClarity,
      toleranceCents: presetParams.toleranceCents,
      requiredConsecutiveFrames: presetParams.requiredConsecutiveFrames,
    }),
  );
  const [sessionState, setSessionState] = useState<GameSessionState>(() =>
    sessionRef.current.getState(),
  );
  // Always start in comfortable large-string focus view (users can toggle 21-string full overview anytime)
  const [zoom, setZoom] = useState<BoardZoom>(initialFreePlay ? 'full' : 'focus');
  const [pluckedNum, setPluckedNum] = useState<number | null>(null);
  const [pluckNonce, setPluckNonce] = useState(0);
  const [fireworkKey, setFireworkKey] = useState(0);
  const [fireworkIntensity, setFireworkIntensity] = useState<'normal' | 'celebration'>('normal');

  const [micStatus, setMicStatus] = useState<MicInputStatus>(() => pitchInput.getStatus());
  const [micLevel, setMicLevel] = useState(0);
  const [isBlanked, setIsBlanked] = useState(false);

  const [heardWrongString, setHeardWrongString] = useState<GuzhengString | null>(null);
  const [freeHeardInfo, setFreeHeardInfo] = useState<string | null>(null);
  const wrongHintTimerRef = useRef<number | null>(null);

  // Sync sensitivity preset updates to active matcher without resetting level progress
  useEffect(() => {
    const p = getMicPresetParams(micPreset);
    sessionRef.current.updateMatcherOptions({
      minRms: p.minRms,
      minClarity: p.minClarity,
      toleranceCents: p.toleranceCents,
      requiredConsecutiveFrames: p.requiredConsecutiveFrames,
    });
  }, [micPreset]);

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

  const selectLevel = (idx: number) => {
    const nextLevel = ALL_GAME_LEVELS[idx] ?? ALL_GAME_LEVELS[0]!;
    const p = getMicPresetParams(micPreset);
    setFreePlay(false);
    setLevelIdx(idx);
    sessionRef.current = new GameSession(nextLevel, {
      minRms: p.minRms,
      minClarity: p.minClarity,
      toleranceCents: p.toleranceCents,
      requiredConsecutiveFrames: p.requiredConsecutiveFrames,
    });
    setSessionState(sessionRef.current.getState());
    setZoom('focus');
    clearWrongHint();
    void synth.unlock();
    prompter.speak(nextLevel.voiceIntro);
  };

  // Auto-prompt voice on mount (unless in free play) and clean up mic on leave
  useEffect(() => {
    if (!initialFreePlay) {
      prompter.speak(currentLevel.voiceIntro);
    }
    return () => {
      clearWrongHint();
      prompter.stop();
      void pitchInput.stopMicrophone();
    };
  }, []);

  // Subscribe to live microphone frames
  useEffect(() => {
    const unsubscribe = pitchInput.subscribe((frame) => {
      setMicLevel(frame.level ?? 0);
      setIsBlanked(Boolean(frame.blanked));

      if (frame.blanked) return;

      if (freePlay) {
        const p = getMicPresetParams(micPreset);
        if (frame.rms >= p.minRms && frame.clarity >= p.minClarity && frame.frequency > 0) {
          const nearest = findNearestString(frame.frequency);
          if (nearest && nearest.absCents <= 65) {
            const s = nearest.string;
            setPluckedNum(s.num);
            setPluckNonce((n) => n + 1);
            setFreeHeardInfo(
              `🎙️ 听到：第 ${s.num} 弦 ${s.animalEmoji} ${s.animalName}（${OCTAVE_LABEL_ZH[s.octave]} ${s.jianpu} · ${frame.frequency.toFixed(1)}Hz）`,
            );
          }
        }
        return;
      }

      const session = sessionRef.current;
      const prevState = session.getState();
      if (prevState.completed) return;

      const res = session.processPitchFrame(frame);
      if (res.matchResult?.detectedString && res.matchResult.status === 'wrong_string') {
        showWrongHint(res.matchResult.detectedString);
      }

      if (res.matched) {
        const hitStrNum = prevState.currentString?.num ?? null;
        if (hitStrNum !== null) {
          setPluckedNum(hitStrNum);
          setPluckNonce((n) => n + 1);
        }
        clearWrongHint();
        handleStepSuccess(res.completed, res.starsEarned);
      }
    });

    return unsubscribe;
  }, [levelIdx, freePlay, micPreset]);

  const handleStepSuccess = (levelCompleted: boolean, starsEarned: number) => {
    const nextState = sessionRef.current.getState();
    setSessionState(nextState);

    if (levelCompleted) {
      setFireworkIntensity('celebration');
      setFireworkKey((k) => k + 1);
      synth.playWinChord();
      prompter.speak('太棒啦！全部过关啦！');
      onCompleteLevel(nextState.level.id, starsEarned);
    } else {
      setFireworkIntensity('normal');
      setFireworkKey((k) => k + 1);
      synth.playStarChime();
      if (nextState.currentStep) {
        window.setTimeout(() => {
          prompter.speak(formatStepVoicePrompt(nextState.currentStep!));
        }, 300);
      }
    }
  };

  const handlePluckVirtualString = (str: GuzhengString) => {
    void synth.unlock();
    synth.playTone(str.frequency);
    setPluckedNum(str.num);
    setPluckNonce((n) => n + 1);

    if (freePlay) {
      setFreeHeardInfo(
        `👆 拨响：第 ${str.num} 弦 ${str.animalEmoji} ${str.animalName}（${OCTAVE_LABEL_ZH[str.octave]} ${str.jianpu} · ${str.frequency.toFixed(1)}Hz）`,
      );
      return;
    }

    const state = sessionRef.current.getState();
    if (state.completed) return;

    const res = sessionRef.current.submitStringHit(str.num);
    if (res.matched) {
      clearWrongHint();
      handleStepSuccess(res.completed, res.starsEarned);
    } else {
      showWrongHint(str);
    }
  };

  const handleReplayTargetVoice = () => {
    void synth.unlock();
    const { currentStep, currentString } = sessionState;
    if (!currentStep || !currentString) return;
    synth.playTone(currentString.frequency);
    prompter.speak(formatStepVoicePrompt(currentStep));
  };

  const handleSkipStep = () => {
    clearWrongHint();
    const res = sessionRef.current.skipCurrentStep();
    const nextState = sessionRef.current.getState();
    setSessionState(nextState);
    if (res.completed) {
      onCompleteLevel(nextState.level.id, nextState.starsEarned);
    } else if (nextState.currentStep) {
      prompter.speak(formatStepVoicePrompt(nextState.currentStep));
    }
  };

  const toggleMicrophone = async () => {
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
      prompter.speak('真琴收音已开启，请在古筝上弹一弹吧！');
    } catch {
      setMicStatus('error');
      prompter.speak('没有获取到麦克风权限，可以直接点屏幕琴弦弹奏');
    }
  };

  const handleReplayLevel = () => {
    sessionRef.current.reset();
    setSessionState(sessionRef.current.getState());
    clearWrongHint();
    prompter.speak(currentLevel.voiceIntro);
  };

  const currentStep = freePlay ? null : sessionState.currentStep;
  const currentString = freePlay ? null : sessionState.currentString;
  const fingerMeta = currentStep ? FINGERING_META[currentStep.finger] : null;
  const hasNextLevel = levelIdx + 1 < ALL_GAME_LEVELS.length;
  const nextLevelTitle = hasNextLevel ? ALL_GAME_LEVELS[levelIdx + 1]?.title : '';

  return (
    <div class="w-full h-full flex flex-col justify-between safe-shell paper-stage relative overflow-hidden gap-1.5">
      <ParticleFireworks burstKey={fireworkKey} intensity={fireworkIntensity} />

      {/* Row 1: Navigation, Level Selector, Mic Status Bar & Zoom Toggle */}
      <header class="flex items-center justify-between gap-2 relative z-10">
        <div class="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              clearWrongHint();
              prompter.stop();
              void pitchInput.stopMicrophone();
              onBack();
            }}
            aria-label="返回首页"
            class="surface-pill shrink-0 w-10 h-10 rounded-full border border-amber-200/90 flex items-center justify-center text-lg active:scale-90 transition"
          >
            🏠
          </button>

          {/* Scrollable Level Selector Pills + Free Play Toggle */}
          <div class="flex items-center gap-1 surface-pill p-1 rounded-full border border-amber-200/80 overflow-x-auto thin-scroll">
            {ALL_GAME_LEVELS.map((lvl, idx) => {
              const active = !freePlay && idx === levelIdx;
              const done = completedLevelIds.includes(lvl.id);
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => selectLevel(idx)}
                  aria-label={`第${lvl.order}关 ${lvl.title}`}
                  class={[
                    'shrink-0 h-8 px-2.5 rounded-full flex items-center gap-1 text-xs font-black transition relative',
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : done
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'text-stone-600 hover:bg-amber-50',
                  ].join(' ')}
                >
                  <span>{lvl.icon}</span>
                  <span class="hidden sm:inline">{lvl.title}</span>
                  {done && !active && <span class="text-[10px]">✓</span>}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setFreePlay(true);
                setZoom('full');
                clearWrongHint();
              }}
              class={[
                'shrink-0 h-8 px-2.5 rounded-full flex items-center gap-1 text-xs font-black transition',
                freePlay
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-stone-600 hover:bg-amber-50',
              ].join(' ')}
            >
              <span>🎹</span>
              <span>自由弹</span>
            </button>
          </div>
        </div>

        {/* Right: Mic Status Bar + Focus/Full Zoom Toggle */}
        <div class="flex items-center gap-1.5 shrink-0">
          <MicStatusBar
            micStatus={micStatus}
            micLevel={micLevel}
            isBlanked={isBlanked}
            micPreset={micPreset}
            onToggleMic={() => void toggleMicrophone()}
            onChangePreset={onChangeMicPreset}
          />

          <button
            type="button"
            onClick={() => setZoom((z) => (z === 'focus' ? 'full' : 'focus'))}
            aria-label={zoom === 'focus' ? '切换到21弦全景' : '放大到聚焦视图'}
            class="surface-pill h-10 px-3 rounded-full border border-amber-200/90 flex items-center gap-1 text-xs font-black text-stone-700 active:scale-95 transition whitespace-nowrap"
          >
            <span>{zoom === 'focus' ? '🔍' : '🔎'}</span>
            <span class="hidden md:inline">{zoom === 'focus' ? '21弦全景' : '放大聚焦'}</span>
          </button>
        </div>
      </header>

      {/* Row 2: Crystal-Clear Live Prompt & Acoustic Feedback Banner */}
      <div class="relative z-10 flex items-center justify-between gap-2 surface-pill rounded-2xl px-3 py-1.5 border border-amber-200/90">
        {freePlay ? (
          <div class="flex-1 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-stone-700">
            <span>
              {freeHeardInfo ??
                '🎹 自由弹琴与试音：点击下方任意琴弦听音，或开启「真琴收音」测试家里的古筝！'}
            </span>
            <span class="text-[11px] font-black text-emerald-700 whitespace-nowrap">
              绿色弦 = 5 Sol（3·8·13·18弦）
            </span>
          </div>
        ) : currentString && currentStep && fingerMeta ? (
          <>
            {/* Left: Target Note & Finger Callout (tap to replay sound) */}
            <button
              type="button"
              onClick={handleReplayTargetVoice}
              class="flex items-center gap-2.5 text-left active:scale-[0.99] transition min-w-0"
            >
              <span class="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-2xl shrink-0">
                {currentString.animalEmoji}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-sm sm:text-base font-black text-emerald-700">
                    请弹第 {currentString.num} 弦
                  </span>
                  <span class="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-black">
                    {OCTAVE_LABEL_ZH[currentString.octave]} {currentString.jianpu}
                  </span>
                  <span class="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-black">
                    {fingerMeta.emoji} {fingerMeta.label} ({fingerMeta.symbol})
                  </span>
                  {currentStep.lyric && (
                    <span class="text-xs font-black text-rose-600">「{currentStep.lyric}」</span>
                  )}
                </div>
                <div class="text-[11px] font-bold text-stone-500 truncate">
                  {heardWrongString
                    ? `听到第 ${heardWrongString.num} 弦（${heardWrongString.animalName}），${getStringDirectionHint(heardWrongString.num, currentString.num)}`
                    : micStatus === 'listening'
                      ? isBlanked
                        ? '🔊 正在播报示范音，播完即可拨弦…'
                        : '🎙️ 正在听你的真古筝，拨响发光的那根弦吧！（点此重听示范）'
                      : '👆 可直接点屏幕发光的弦，或点右上角「开真琴收音」用真古筝闯关'}
                </div>
              </div>
            </button>

            {/* Right: Step Progress & Non-Blocking Skip Button */}
            <div class="flex items-center gap-2 shrink-0">
              <div class="hidden sm:flex items-center gap-0.5 bg-amber-50/90 px-2.5 py-1 rounded-full border border-amber-200">
                {Array.from({ length: sessionState.totalSteps }).map((_, i) => (
                  <span
                    key={i}
                    class={[
                      'text-xs transition-transform',
                      i < sessionState.stepIndex
                        ? 'scale-105'
                        : i === sessionState.stepIndex
                          ? 'animate-pulse'
                          : 'opacity-25',
                    ].join(' ')}
                  >
                    {i < sessionState.stepIndex ? '🌟' : '⭐'}
                  </span>
                ))}
              </div>
              <span class="text-xs font-black text-stone-500 tabular-nums sm:hidden">
                {sessionState.stepIndex + 1}/{sessionState.totalSteps}
              </span>

              <button
                type="button"
                onClick={handleReplayTargetVoice}
                aria-label="听一下目标弦声音"
                class="h-8 px-2.5 rounded-full bg-amber-100 text-amber-900 text-xs font-black hover:bg-amber-200 active:scale-95 transition"
              >
                🔊 听音
              </button>

              <button
                type="button"
                onClick={handleSkipStep}
                aria-label="跳过当前音"
                title="如果这根弦音不准，可先跳过这一音"
                class="h-8 px-2.5 rounded-full bg-stone-100 text-stone-600 text-xs font-bold hover:bg-stone-200 active:scale-95 transition"
              >
                跳过 ⏭
              </button>
            </div>
          </>
        ) : (
          <div class="flex-1 text-center font-black text-emerald-700 text-sm">
            🎉 本关完成！共收获 {sessionState.starsEarned} 颗小星星
          </div>
        )}
      </div>

      {/* Row 3: Main Interactive Horizontal Guzheng Soundboard */}
      <div class="flex-1 flex min-h-0">
        <GuzhengBoard
          zoom={zoom}
          targetStringNum={currentString?.num ?? null}
          targetFinger={currentStep?.finger ?? 'tuo'}
          pluckedStringNum={pluckedNum}
          pluckNonce={pluckNonce}
          heardWrongStringNum={heardWrongString?.num ?? null}
          onPluckString={handlePluckVirtualString}
        />
      </div>

      {/* Level Completed Celebration Modal */}
      {!freePlay && sessionState.completed && (
        <div class="fixed inset-0 z-30 bg-stone-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div class="clay-card pop-in rounded-[32px] bg-gradient-to-b from-white to-amber-50 border-4 border-amber-300 px-8 py-6 flex flex-col items-center gap-3 text-center shadow-2xl max-w-md w-full">
            <div class="text-5xl float-slow">🏆 🌟 🎉</div>
            <div class="text-lg font-black text-stone-800">
              太棒啦！《{currentLevel.title}》过关！
            </div>
            <div class="text-sm font-bold text-amber-700">
              收获 {sessionState.starsEarned} 颗小星星，已存入贴纸本
            </div>
            <div class="flex items-center gap-3 mt-2">
              <button
                type="button"
                onClick={handleReplayLevel}
                aria-label="再弹一遍"
                class="clay-card px-5 h-12 rounded-full bg-white border-2 border-amber-300 flex items-center justify-center gap-1.5 text-sm font-black text-stone-700 active:scale-95 transition"
              >
                <span>🔄</span>
                <span>再弹一遍</span>
              </button>
              {hasNextLevel && (
                <button
                  type="button"
                  onClick={() => selectLevel(levelIdx + 1)}
                  aria-label="下一关"
                  class="clay-card px-6 h-12 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-2 border-white flex items-center justify-center gap-1.5 text-sm font-black shadow-lg active:scale-95 transition"
                >
                  <span>下一关：{nextLevelTitle}</span>
                  <span>➡️</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
