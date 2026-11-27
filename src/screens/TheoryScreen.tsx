import { useState } from 'preact/hooks';
import type { GuzhengSynth } from '../audio/guzhengSynth';
import type { VoicePrompter } from '../audio/voicePrompter';
import { ParticleFireworks } from '../components/ParticleFireworks';
import { OCTAVE_QUESTIONS, SYMBOL_QUESTIONS } from '../core/theoryRhythm';

export interface TheoryScreenProps {
  synth: GuzhengSynth;
  prompter: VoicePrompter;
  onBack: () => void;
  onEarnStar: () => void;
}

const SYMBOL_LABELS: Record<string, { title: string; tip: string }> = {
  L: { title: '大指「托」', tip: '大拇指向外（下方）拨弦' },
  '\\': { title: '食指「抹」', tip: '食指向里（上方）轻拨' },
  '∧': { title: '中指「勾」', tip: '中指向里（上方）勾弦' },
};

const OCTAVE_LABELS: Record<'top' | 'mid' | 'bot', { title: string; tip: string }> = {
  top: { title: '高音 5̇', tip: '头顶戴小点，声音清脆像小鸟（第3弦）' },
  mid: { title: '中音 5', tip: '上下没有点，最常用的绿小蛇（第8弦）' },
  bot: { title: '低音 5̣', tip: '脚下踩小点，声音浑厚像大象（第13弦）' },
};

export function TheoryScreen({
  synth,
  prompter,
  onBack,
  onEarnStar,
}: TheoryScreenProps) {
  const [mode, setMode] = useState<'symbol' | 'octave'>('symbol');
  const [symIdx, setSymIdx] = useState(0);
  const [octIdx, setOctIdx] = useState(0);
  const [localStars, setLocalStars] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'retry'; text: string } | null>(null);
  const [wrongKey, setWrongKey] = useState<string | null>(null);
  const [fireworkKey, setFireworkKey] = useState(0);

  const curSym = SYMBOL_QUESTIONS[symIdx] ?? SYMBOL_QUESTIONS[0]!;
  const curOct = OCTAVE_QUESTIONS[octIdx] ?? OCTAVE_QUESTIONS[0]!;

  const handleSymbolPick = (pickedSymbol: string) => {
    void synth.unlock();
    const meta = SYMBOL_LABELS[curSym.symbol];
    if (pickedSymbol === curSym.symbol) {
      setLocalStars((s) => s + 1);
      setFireworkKey((k) => k + 1);
      setWrongKey(null);
      setFeedback({ kind: 'ok', text: `答对啦！${meta?.title ?? ''}：${meta?.tip ?? ''}` });
      onEarnStar();
      synth.playWinChord();
      prompter.speak(curSym.voice);
      window.setTimeout(() => {
        setFeedback(null);
        setSymIdx((i) => (i + 1) % SYMBOL_QUESTIONS.length);
      }, 950);
    } else {
      setWrongKey(pickedSymbol);
      setFeedback({ kind: 'retry', text: `再想想哦～提示：${meta?.tip ?? curSym.voice}` });
      synth.playGentleRetry();
      prompter.speak(curSym.voice);
      window.setTimeout(() => setWrongKey(null), 420);
    }
  };

  const handleOctavePick = (dotPos: 'top' | 'mid' | 'bot', freq: number) => {
    void synth.unlock();
    synth.playTone(freq);
    const meta = OCTAVE_LABELS[curOct.dotPos];
    if (dotPos === curOct.dotPos) {
      setLocalStars((s) => s + 1);
      setFireworkKey((k) => k + 1);
      setWrongKey(null);
      setFeedback({ kind: 'ok', text: `真聪明！${meta.title}：${meta.tip}` });
      onEarnStar();
      window.setTimeout(() => synth.playWinChord(), 200);
      prompter.speak(curOct.voice);
      window.setTimeout(() => {
        setFeedback(null);
        setOctIdx((i) => (i + 1) % OCTAVE_QUESTIONS.length);
      }, 1050);
    } else {
      setWrongKey(dotPos);
      setFeedback({ kind: 'retry', text: `听听音高再选一次～提示：${meta.tip}` });
      prompter.speak(curOct.voice);
      window.setTimeout(() => setWrongKey(null), 420);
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
            prompter.stop();
            onBack();
          }}
          aria-label="返回首页"
          class="surface-pill w-10 h-10 rounded-full border border-amber-200/90 flex items-center justify-center text-lg active:scale-90 transition"
        >
          🏠
        </button>

        <div class="flex items-center gap-1.5 surface-pill p-1 rounded-full border border-amber-200/90">
          <button
            type="button"
            onClick={() => {
              setMode('symbol');
              setFeedback(null);
            }}
            class={[
              'px-4 py-1.5 rounded-full text-xs sm:text-sm font-black flex items-center gap-1.5 transition',
              mode === 'symbol'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-stone-600 hover:bg-amber-50',
            ].join(' ')}
          >
            <span>👋 认指法（托·抹·勾）</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('octave');
              setFeedback(null);
            }}
            class={[
              'px-4 py-1.5 rounded-full text-xs sm:text-sm font-black flex items-center gap-1.5 transition',
              mode === 'octave'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-stone-600 hover:bg-emerald-50',
            ].join(' ')}
          >
            <span>🐍 认高低音（5̇ · 5 · 5̣）</span>
          </button>
        </div>

        <div class="surface-pill px-3.5 py-1.5 rounded-full border border-amber-300 font-black text-sm text-amber-700 tabular-nums">
          🌟 {localStars}
        </div>
      </header>

      {/* Main Stage */}
      {mode === 'symbol' ? (
        <div class="flex-1 flex flex-col items-center justify-between py-1 max-w-2xl w-full mx-auto relative z-10">
          <div class="text-center">
            <div class="text-sm sm:text-base font-black text-stone-800">
              找一找：下面哪个手势对应符号「{curSym.symbol}」？
            </div>
            <div
              class={[
                'text-xs font-bold mt-0.5 min-h-[18px]',
                feedback?.kind === 'ok'
                  ? 'text-emerald-700'
                  : feedback?.kind === 'retry'
                    ? 'text-rose-600'
                    : 'text-stone-500',
              ].join(' ')}
            >
              {feedback?.text ?? '点击中间卡片可以听语音口诀哦'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => prompter.speak(curSym.voice)}
            class="clay-card my-auto px-8 py-4 rounded-[28px] bg-white border-2 border-amber-300 flex items-center justify-center gap-4 float-slow glow-target active:scale-95 transition"
          >
            <span class="font-serif text-5xl sm:text-6xl font-black text-stone-800 leading-none">
              {curSym.symbol}
            </span>
            <div class="text-left">
              <div class="text-sm font-black text-amber-800">
                {SYMBOL_LABELS[curSym.symbol]?.title}
              </div>
              <div class="text-xs font-bold text-stone-500 flex items-center gap-1 mt-0.5">
                <span>🔊 点我听口诀</span>
              </div>
            </div>
          </button>

          <div class="grid grid-cols-3 gap-4 w-full pb-1">
            {SYMBOL_QUESTIONS.map((opt) => {
              const meta = SYMBOL_LABELS[opt.symbol];
              const isWrong = wrongKey === opt.symbol;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSymbolPick(opt.symbol)}
                  class={[
                    'clay-card h-24 rounded-[24px] bg-white hover:bg-amber-50 border border-amber-200 border-b-[5px] border-b-amber-400 flex flex-col items-center justify-center gap-1 active:translate-y-0.5 transition-all',
                    isWrong ? 'shake-gentle border-rose-400 bg-rose-50' : '',
                  ].join(' ')}
                >
                  <div class="flex items-center gap-1.5 text-3xl sm:text-4xl leading-none">
                    <span>{opt.answer}</span>
                    <span class="text-xl">{opt.arrow}</span>
                  </div>
                  <div class="text-xs font-black text-stone-700">{meta?.title}</div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div class="flex-1 flex flex-col items-center justify-between py-1 max-w-2xl w-full mx-auto relative z-10">
          <div class="text-center">
            <div class="text-sm sm:text-base font-black text-stone-800">
              看小点、听音高：这是哪一只绿小蛇？
            </div>
            <div
              class={[
                'text-xs font-bold mt-0.5 min-h-[18px]',
                feedback?.kind === 'ok'
                  ? 'text-emerald-700'
                  : feedback?.kind === 'retry'
                    ? 'text-rose-600'
                    : 'text-stone-500',
              ].join(' ')}
            >
              {feedback?.text ?? '点击大卡片听一听高音、中音、低音的区别'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void synth.unlock();
              synth.playTone(curOct.freq);
              prompter.speak(curOct.voice);
            }}
            class="clay-card my-auto px-8 py-4 rounded-[28px] bg-white border-2 border-emerald-300 flex items-center justify-center gap-4 float-slow glow-target active:scale-95 transition"
          >
            <div class="flex flex-col items-center leading-none">
              <span class="text-2xl font-black text-emerald-600 h-4">
                {curOct.dotPos === 'top' ? '•' : ''}
              </span>
              <span class="text-5xl font-black text-emerald-700">5</span>
              <span class="text-2xl font-black text-emerald-600 h-4">
                {curOct.dotPos === 'bot' ? '•' : ''}
              </span>
            </div>
            <span class="text-4xl">🐍</span>
            <span class="text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              🔊 听声音
            </span>
          </button>

          <div class="grid grid-cols-3 gap-4 w-full pb-1">
            {OCTAVE_QUESTIONS.map((opt) => {
              const meta = OCTAVE_LABELS[opt.dotPos];
              const isWrong = wrongKey === opt.dotPos;
              return (
                <button
                  key={opt.dotPos}
                  type="button"
                  onClick={() => handleOctavePick(opt.dotPos, opt.freq)}
                  class={[
                    'clay-card h-24 rounded-[24px] bg-white hover:bg-emerald-50 border border-emerald-200 border-b-[5px] border-b-emerald-400 flex flex-col items-center justify-center gap-1 active:translate-y-0.5 transition-all',
                    isWrong ? 'shake-gentle border-rose-400 bg-rose-50' : '',
                  ].join(' ')}
                >
                  <div class="flex items-center gap-2 text-3xl leading-none">
                    <span>{opt.icon}</span>
                    <span class="text-2xl font-black text-emerald-700">{opt.display}</span>
                  </div>
                  <div class="text-xs font-black text-stone-700">{meta.title}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
