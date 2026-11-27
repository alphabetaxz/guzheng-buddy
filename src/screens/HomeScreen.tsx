import { useState } from 'preact/hooks';
import type { GuzhengSynth } from '../audio/guzhengSynth';
import type { VoicePrompter } from '../audio/voicePrompter';
import { ParentLockButton } from '../components/ParentLockButton';
import { ALL_GAME_LEVELS } from '../core/gameLevels';

export type ScreenRoute = 'home' | 'theory' | 'rhythm' | 'play' | 'freeplay' | 'video' | 'tuner' | 'parent';

export interface HomeScreenProps {
  totalStars: number;
  completedLevelCount: number;
  muted: boolean;
  synth: GuzhengSynth;
  prompter: VoicePrompter;
  onNavigate: (route: ScreenRoute) => void;
  onOpenStickers: () => void;
  onToggleMute: () => void;
}

const ANIMAL_MEDALLIONS = [
  {
    jianpu: '1',
    solfege: 'Do',
    name: '朵朵兔',
    stringNum: 11,
    emoji: '🐰',
    freq: 293.66,
    voice: '朵朵兔，1 Do',
    pillCls: 'bg-red-50 border-red-300 text-red-700',
    badgeCls: 'bg-red-500',
  },
  {
    jianpu: '2',
    solfege: 'Re',
    name: '小天鹅',
    stringNum: 10,
    emoji: '🦢',
    freq: 329.63,
    voice: '小天鹅，2 Re',
    pillCls: 'bg-orange-50 border-orange-300 text-orange-700',
    badgeCls: 'bg-orange-500',
  },
  {
    jianpu: '3',
    solfege: 'Mi',
    name: '小猫咪',
    stringNum: 9,
    emoji: '🐱',
    freq: 369.99,
    voice: '小猫咪，3 Mi',
    pillCls: 'bg-amber-50 border-amber-300 text-amber-800',
    badgeCls: 'bg-amber-500',
  },
  {
    jianpu: '5',
    solfege: 'Sol',
    name: '绿小蛇',
    stringNum: 8,
    emoji: '🐍',
    freq: 440.0,
    voice: '绿小蛇，5 Sol，绿色琴弦',
    pillCls: 'bg-emerald-50 border-emerald-400 text-emerald-800 ring-1 ring-emerald-300',
    badgeCls: 'bg-emerald-600',
  },
  {
    jianpu: '6',
    solfege: 'La',
    name: '小考拉',
    stringNum: 7,
    emoji: '🐨',
    freq: 493.88,
    voice: '小考拉，6 La',
    pillCls: 'bg-violet-50 border-violet-300 text-violet-800',
    badgeCls: 'bg-violet-600',
  },
] as const;

export function HomeScreen({
  totalStars,
  completedLevelCount,
  muted,
  synth,
  prompter,
  onNavigate,
  onOpenStickers,
  onToggleMute,
}: HomeScreenProps) {
  const [lockHint, setLockHint] = useState(false);
  const [activeAnimal, setActiveAnimal] = useState<string | null>(null);

  const handleAnimalTap = (item: (typeof ANIMAL_MEDALLIONS)[number]) => {
    void synth.unlock();
    synth.playTone(item.freq);
    prompter.speak(item.voice);
    setActiveAnimal(`${item.emoji} ${item.name} · ${item.jianpu} ${item.solfege}（第${item.stringNum}弦）`);
    window.setTimeout(() => {
      setActiveAnimal((cur) => (cur?.includes(item.name) ? null : cur));
    }, 2200);
  };

  const handleShortLockTap = () => {
    setLockHint(true);
    prompter.speak('请爸爸妈妈长按两秒进入家长设置');
    window.setTimeout(() => setLockHint(false), 2200);
  };

  return (
    <div class="w-full h-full flex flex-col justify-between safe-shell paper-stage relative overflow-hidden">
      {/* Subtle Distant Ink-Wash Hills Background */}
      <svg
        class="absolute inset-x-0 bottom-0 w-full h-32 pointer-events-none opacity-45"
        viewBox="0 0 800 160"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M0,160 L0,104 Q140,42 300,98 T610,78 T800,100 L800,160 Z" fill="#BCE8D5" />
        <path d="M0,160 L0,126 Q200,72 410,120 T760,96 L800,118 L800,160 Z" fill="#8CD7B9" />
      </svg>

      {/* Top Navigation & Utility Bar */}
      <header class="relative z-10 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <div class="surface-pill flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-amber-200/80">
            <span class="text-xl leading-none">🎋</span>
            <h1 class="text-sm sm:text-base font-black tracking-wide text-stone-800">古筝小伴侣</h1>
            <span class="hidden sm:inline text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              D调启蒙
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenStickers}
            aria-label="打开我的贴纸本"
            class="surface-pill flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-amber-300/90 active:scale-95 transition"
          >
            <span class="text-lg leading-none">🌟</span>
            <span class="font-black text-sm text-amber-700 tabular-nums">{totalStars}</span>
            <span class="text-xs font-bold text-stone-600 hidden sm:inline">贴纸本</span>
          </button>
        </div>

        {/* Right Controls: Direct 1-Tap Tuner + Mute + Parent Lock */}
        <div class="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('tuner')}
            aria-label="打开21弦调音器"
            class="surface-pill h-10 px-3 rounded-full border border-emerald-300/90 flex items-center gap-1.5 text-xs font-black text-emerald-800 hover:bg-white active:scale-95 transition"
          >
            <span class="text-base leading-none">🎛️</span>
            <span>调音器</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? '开启声音' : '静音'}
            class="surface-pill w-10 h-10 rounded-full border border-amber-200/90 flex items-center justify-center text-lg active:scale-90 transition"
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <ParentLockButton
            onUnlock={() => onNavigate('parent')}
            onShortTap={handleShortLockTap}
          />

          {lockHint && (
            <div class="absolute right-0 top-12 whitespace-nowrap bg-stone-900/90 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-lg pop-in">
              长按 🔒 2秒进入课程包与打点工具
            </div>
          )}
        </div>
      </header>

      {/* Center: 4 Crystal-Clear Interactive Learning Cards */}
      <section class="relative z-10 grid grid-cols-4 gap-2.5 sm:gap-4 max-w-[860px] w-full mx-auto my-auto py-1">
        {/* Card 1: Real Guzheng Adventure (Primary Hero) */}
        <button
          type="button"
          onClick={() => onNavigate('play')}
          aria-label="闯关弹琴"
          class="relative clay-card h-40 sm:h-48 rounded-[26px] bg-gradient-to-b from-white via-emerald-50/70 to-emerald-100/90 border border-emerald-300 border-b-[5px] border-b-emerald-500 hover:-translate-y-1 active:translate-y-0 transition-all flex flex-col items-center justify-between p-3 text-center"
        >
          <span class="absolute -top-2 -right-1.5 px-2 py-0.5 rounded-full bg-amber-400 text-stone-900 text-[11px] font-black border-2 border-white shadow-sm">
            {completedLevelCount > 0
              ? `🏆 ${completedLevelCount}/${ALL_GAME_LEVELS.length}`
              : '🎙️ 推荐'}
          </span>
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-md flex items-center justify-center text-3xl sm:text-4xl border-2 border-white float-slow">
            🐍
          </div>
          <div>
            <div class="text-sm sm:text-base font-black text-stone-800 tracking-wide">闯关弹琴</div>
            <div class="text-[11px] font-bold text-emerald-800/80 mt-0.5 leading-tight">
              真琴收音 · 7关小曲
            </div>
          </div>
          <div class="w-full py-1 rounded-full bg-emerald-600 text-white text-xs font-black shadow-sm">
            开始闯关 ▶
          </div>
        </button>

        {/* Card 2: Teacher Video / Demo Follow-Along */}
        <button
          type="button"
          onClick={() => onNavigate('video')}
          aria-label="曲目跟练"
          class="clay-card h-40 sm:h-48 rounded-[26px] bg-gradient-to-b from-white via-sky-50/70 to-indigo-100/80 border border-indigo-200 border-b-[5px] border-b-indigo-400 hover:-translate-y-1 active:translate-y-0 transition-all flex flex-col items-center justify-between p-3 text-center"
        >
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 shadow-md flex items-center justify-center text-3xl sm:text-4xl border-2 border-white">
            🎬
          </div>
          <div>
            <div class="text-sm sm:text-base font-black text-stone-800 tracking-wide">老师带练</div>
            <div class="text-[11px] font-bold text-indigo-800/80 mt-0.5 leading-tight">
              慢速示范 · 分句跟弹
            </div>
          </div>
          <div class="w-full py-1 rounded-full bg-indigo-500 text-white text-xs font-black shadow-sm">
            去跟练 ▶
          </div>
        </button>

        {/* Card 3: Fingering Symbols & Octave Dots */}
        <button
          type="button"
          onClick={() => onNavigate('theory')}
          aria-label="认指法乐理"
          class="clay-card h-40 sm:h-48 rounded-[26px] bg-gradient-to-b from-white via-amber-50/70 to-amber-100/85 border border-amber-300 border-b-[5px] border-b-amber-400 hover:-translate-y-1 active:translate-y-0 transition-all flex flex-col items-center justify-between p-3 text-center"
        >
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-400 shadow-md flex items-center justify-center text-3xl sm:text-4xl border-2 border-white">
            🎼
          </div>
          <div>
            <div class="text-sm sm:text-base font-black text-stone-800 tracking-wide">认指法</div>
            <div class="text-[11px] font-bold text-amber-900/75 mt-0.5 leading-tight">
              托抹勾 · 高中低音
            </div>
          </div>
          <div class="w-full py-1 rounded-full bg-amber-500 text-white text-xs font-black shadow-sm">
            玩一玩 ▶
          </div>
        </button>

        {/* Card 4: Rhythm Training */}
        <button
          type="button"
          onClick={() => onNavigate('rhythm')}
          aria-label="拍节奏"
          class="clay-card h-40 sm:h-48 rounded-[26px] bg-gradient-to-b from-white via-rose-50/70 to-rose-100/85 border border-rose-200 border-b-[5px] border-b-rose-400 hover:-translate-y-1 active:translate-y-0 transition-all flex flex-col items-center justify-between p-3 text-center"
        >
          <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-rose-400 to-red-500 shadow-md flex items-center justify-center text-3xl sm:text-4xl border-2 border-white">
            🥁
          </div>
          <div>
            <div class="text-sm sm:text-base font-black text-stone-800 tracking-wide">拍节奏</div>
            <div class="text-[11px] font-bold text-rose-800/80 mt-0.5 leading-tight">
              节拍器 · 敲鼓打拍
            </div>
          </div>
          <div class="w-full py-1 rounded-full bg-rose-500 text-white text-xs font-black shadow-sm">
            敲大鼓 ▶
          </div>
        </button>
      </section>

      {/* Bottom: Interactive 5-Note Pentatonic Zoo Bar + Free Play Shortcut */}
      <footer class="relative z-10 flex items-center justify-between gap-2 max-w-[860px] w-full mx-auto">
        <div class="flex-1 surface-pill rounded-full px-3 py-1.5 border border-amber-200/80 flex items-center justify-between gap-2 overflow-x-auto thin-scroll">
          <span class="text-[11px] font-black text-stone-500 whitespace-nowrap pl-1">
            {activeAnimal ?? '点小动物听五音：'}
          </span>

          <div class="flex items-center gap-1.5 shrink-0">
            {ANIMAL_MEDALLIONS.map((item) => (
              <button
                key={item.jianpu}
                type="button"
                onClick={() => handleAnimalTap(item)}
                aria-label={item.voice}
                class={`h-9 px-2.5 rounded-full border flex items-center gap-1.5 active:scale-90 transition ${item.pillCls}`}
              >
                <span class="text-lg leading-none">{item.emoji}</span>
                <span
                  class={`w-4 h-4 rounded-full ${item.badgeCls} text-white text-[10px] font-black flex items-center justify-center`}
                >
                  {item.jianpu}
                </span>
                <span class="text-[11px] font-bold hidden md:inline">{item.solfege}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('freeplay')}
          aria-label="自由弹古筝与试音"
          class="surface-pill shrink-0 h-12 px-4 rounded-full border border-amber-400/90 bg-gradient-to-r from-amber-50 to-orange-50 text-stone-800 font-black text-xs flex items-center gap-1.5 hover:bg-amber-50 active:scale-95 transition shadow-sm"
        >
          <span class="text-base">🎹</span>
          <span>自由弹琴</span>
        </button>
      </footer>
    </div>
  );
}
