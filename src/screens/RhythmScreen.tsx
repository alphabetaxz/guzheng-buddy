import { useEffect, useRef, useState } from 'preact/hooks';
import type { GuzhengSynth } from '../audio/guzhengSynth';
import {
  getMicPresetParams,
  type DualChannelPitchInput,
  type MicInputStatus,
  type MicSensitivityPreset,
} from '../audio/pitchInput';
import { MicStatusBar } from '../components/MicStatusBar';
import { ParticleFireworks } from '../components/ParticleFireworks';
import { RHYTHM_PATTERNS } from '../core/theoryRhythm';

export interface RhythmScreenProps {
  synth: GuzhengSynth;
  pitchInput: DualChannelPitchInput;
  micPreset: MicSensitivityPreset;
  onChangeMicPreset: (preset: MicSensitivityPreset) => void;
  onBack: () => void;
  onEarnStar: () => void;
}

export function RhythmScreen({
  synth,
  pitchInput,
  micPreset,
  onChangeMicPreset,
  onBack,
  onEarnStar,
}: RhythmScreenProps) {
  const [patternIdx, setPatternIdx] = useState(0);
  const [activeBeat, setActiveBeat] = useState(0);
  const [hits, setHits] = useState<boolean[]>([false, false, false, false]);
  const [metroRunning, setMetroRunning] = useState(false);
  const [slowTempo, setSlowTempo] = useState(true);
  const [localStars, setLocalStars] = useState(0);
  const [fireworkKey, setFireworkKey] = useState(0);
  const [drumBounce, setDrumBounce] = useState(false);

  const [micStatus, setMicStatus] = useState<MicInputStatus>(() => pitchInput.getStatus());
  const [micLevel, setMicLevel] = useState(0);
  const [isBlanked, setIsBlanked] = useState(false);

  const timerRef = useRef<number | null>(null);
  const beatRef = useRef(0);
  const lastOnsetMsRef = useRef(0);
  const prevRmsRef = useRef(0);

  const pattern = RHYTHM_PATTERNS[patternIdx] ?? RHYTHM_PATTERNS[0]!;
  const beatIntervalMs = slowTempo ? 830 : 650; // ~72 BPM vs ~92 BPM

  const stopMetronome = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setMetroRunning(false);
  };

  useEffect(() => {
    return () => {
      stopMetronome();
      void pitchInput.stopMicrophone();
    };
  }, []);

  const selectPattern = (idx: number) => {
    setPatternIdx(idx);
    setHits([false, false, false, false]);
    setActiveBeat(0);
    beatRef.current = 0;
  };

  const startMetronomeLoop = (intervalMs: number) => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    beatRef.current = 0;
    setActiveBeat(0);
    setHits([false, false, false, false]);
    setMetroRunning(true);
    synth.playWoodblock(true);

    timerRef.current = window.setInterval(() => {
      const next = (beatRef.current + 1) % 4;
      beatRef.current = next;
      setActiveBeat(next);
      if (next === 0) {
        setHits([false, false, false, false]);
      }
      synth.playWoodblock(next === 0);
    }, intervalMs);
  };

  const toggleMetronome = () => {
    void synth.unlock();
    if (metroRunning) {
      stopMetronome();
      return;
    }
    startMetronomeLoop(beatIntervalMs);
  };

  const toggleTempo = () => {
    const nextSlow = !slowTempo;
    setSlowTempo(nextSlow);
    if (metroRunning) {
      startMetronomeLoop(nextSlow ? 830 : 650);
    }
  };

  const triggerDrumHit = () => {
    void synth.unlock();
    setDrumBounce(true);
    window.setTimeout(() => setDrumBounce(false), 160);

    const idx = beatRef.current;
    const beat = pattern.beats[idx] ?? pattern.beats[0]!;
    setHits((prev) => {
      const nextHits = [...prev];
      nextHits[idx] = true;

      if (!metroRunning) {
        const next = (idx + 1) % 4;
        if (next === 0) {
          synth.playWinChord();
          setFireworkKey((k) => k + 1);
          setLocalStars((s) => s + 1);
          onEarnStar();
          window.setTimeout(() => {
            setHits([false, false, false, false]);
            beatRef.current = 0;
            setActiveBeat(0);
          }, 480);
        } else {
          beatRef.current = next;
          setActiveBeat(next);
        }
      } else if (nextHits.every(Boolean) && !prev.every(Boolean)) {
        synth.playStarChime();
        setFireworkKey((k) => k + 1);
        setLocalStars((s) => s + 1);
        onEarnStar();
      }
      return nextHits;
    });

    synth.playTone(beat.freq, beat.type === 'hold' ? 1.5 : 0.85);
  };

  // Optional real-instrument pluck/clap onset trigger when mic is enabled
  useEffect(() => {
    const unsub = pitchInput.subscribe((frame) => {
      setMicLevel(frame.level ?? 0);
      setIsBlanked(Boolean(frame.blanked));
      if (frame.blanked) {
        prevRmsRef.current = 0;
        return;
      }

      const p = getMicPresetParams(micPreset);
      const now = frame.timestampMs ?? Date.now();
      const onsetThreshold = Math.max(p.minRms * 1.8, 0.015);
      const isSharpRise =
        frame.rms >= onsetThreshold &&
        frame.rms >= prevRmsRef.current * 1.45 &&
        now - lastOnsetMsRef.current >= 280;

      prevRmsRef.current = frame.rms;
      if (isSharpRise) {
        lastOnsetMsRef.current = now;
        triggerDrumHit();
      }
    });
    return unsub;
  }, [patternIdx, metroRunning, micPreset]);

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
    } catch {
      setMicStatus('error');
    }
  };

  return (
    <div class="w-full h-full flex flex-col justify-between safe-shell paper-stage relative overflow-hidden gap-2">
      <ParticleFireworks burstKey={fireworkKey} intensity="normal" />

      {/* Top Bar */}
      <header class="flex items-center justify-between gap-2 relative z-10">
        <button
          type="button"
          onClick={() => {
            stopMetronome();
            void pitchInput.stopMicrophone();
            onBack();
          }}
          aria-label="返回首页"
          class="surface-pill w-10 h-10 rounded-full border border-rose-200 flex items-center justify-center text-lg active:scale-90 transition"
        >
          🏠
        </button>

        <div class="flex items-center gap-1 surface-pill p-1 rounded-full border border-rose-200/90 overflow-x-auto thin-scroll">
          {RHYTHM_PATTERNS.map((pat, idx) => (
            <button
              key={pat.id}
              type="button"
              onClick={() => selectPattern(idx)}
              class={[
                'shrink-0 px-3 py-1 rounded-full text-xs font-black transition',
                idx === patternIdx
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'text-stone-600 hover:bg-rose-50',
              ].join(' ')}
            >
              {pat.label}
            </button>
          ))}
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleTempo}
            class="surface-pill h-10 px-3 rounded-full border border-amber-200 text-xs font-black text-stone-700 active:scale-95 transition"
          >
            {slowTempo ? '🐢 慢速' : '🐇 标准'}
          </button>

          <button
            type="button"
            onClick={toggleMetronome}
            aria-label={metroRunning ? '暂停节拍器' : '开启节拍器'}
            class={[
              'h-10 px-3.5 rounded-full font-black text-xs border shadow-sm flex items-center gap-1.5 active:scale-95 transition',
              metroRunning
                ? 'bg-rose-500 text-white border-rose-300'
                : 'bg-emerald-600 text-white border-emerald-400',
            ].join(' ')}
          >
            <span>{metroRunning ? '⏸️ 停节拍' : '▶️ 开节拍'}</span>
          </button>

          <MicStatusBar
            compact
            micStatus={micStatus}
            micLevel={micLevel}
            isBlanked={isBlanked}
            micPreset={micPreset}
            onToggleMic={() => void toggleMic()}
            onChangePreset={onChangeMicPreset}
          />
        </div>
      </header>

      {/* Guidance Line */}
      <div class="text-center text-xs font-bold text-stone-600 relative z-10">
        {metroRunning
          ? '🎵 跟着木鱼滴答声，在亮起的拍子上敲大鼓（或拍手 / 拨响琴弦）'
          : '🥁 点击下方红大鼓，按顺序打出 4 拍节奏，集满 4 颗星！（也可点右上角开节拍器）'}
        {localStars > 0 && <span class="ml-2 text-amber-700 font-black">已获 🌟 × {localStars}</span>}
      </div>

      {/* 4 Beat Lantern Cards */}
      <div class="grid grid-cols-4 gap-3 sm:gap-4 max-w-[660px] w-full mx-auto my-auto relative z-10">
        {pattern.beats.map((b, idx) => {
          const isCurrent = idx === activeBeat;
          const isHit = hits[idx] ?? false;
          return (
            <div
              key={`${pattern.id}-${idx}`}
              class={[
                'clay-card h-28 sm:h-32 rounded-[26px] flex flex-col items-center justify-center gap-1 border border-b-[5px] transition-all',
                isCurrent
                  ? 'bg-gradient-to-b from-amber-50 to-amber-100 border-rose-400 border-b-rose-500 scale-105 glow-target'
                  : isHit
                    ? 'bg-gradient-to-b from-emerald-50 to-emerald-100 border-emerald-300 border-b-emerald-500'
                    : 'bg-white border-rose-200 border-b-rose-300',
              ].join(' ')}
            >
              <div class="text-[10px] font-black text-stone-400">第 {idx + 1} 拍</div>
              <div class={['text-3xl sm:text-4xl leading-none', isCurrent ? 'float-slow' : ''].join(' ')}>
                {isHit ? '🌟' : b.animal}
              </div>
              <div class="text-lg sm:text-xl font-black text-stone-800 leading-none">
                {b.type === 'hold' ? '延音 —' : b.jianpu}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Chinese Tanggu Drum Pad */}
      <div class="flex items-center justify-center pb-0.5 relative z-10">
        <button
          type="button"
          onClick={triggerDrumHit}
          aria-label="敲响大鼓"
          class={[
            'relative w-72 h-18 sm:h-20 rounded-full bg-gradient-to-b from-red-500 via-red-600 to-red-700 border-4 border-amber-300 border-b-[6px] border-b-amber-500 shadow-xl flex items-center justify-center gap-3 text-white transition-transform',
            drumBounce ? 'scale-95 translate-y-1' : 'active:scale-95',
          ].join(' ')}
        >
          <span class="text-3xl drop-shadow">🥁</span>
          <span class="text-lg font-black tracking-widest drop-shadow">敲一敲打拍子</span>
          <span class="text-2xl">👏</span>
        </button>
      </div>
    </div>
  );
}
