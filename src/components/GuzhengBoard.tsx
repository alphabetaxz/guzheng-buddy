import { useEffect, useMemo, useRef } from 'preact/hooks';
import {
  FINGERING_META,
  GUZHENG_21_STRINGS,
  OCTAVE_LABEL_ZH,
  type FingeringType,
  type GuzhengString,
} from '../core/guzhengTuning';
import type { BoardZoom } from '../core/gameLevels';

export interface GuzhengBoardProps {
  zoom: BoardZoom;
  stringRange?: [number, number];
  targetStringNum: number | null;
  targetFinger?: FingeringType;
  pluckedStringNum: number | null;
  pluckNonce: number;
  /** Optional wrongly-plucked string currently heard from the microphone */
  heardWrongStringNum?: number | null;
  onPluckString: (str: GuzhengString) => void;
}

function renderOctaveJianpu(str: GuzhengString) {
  const topDots = str.octave === 'double_high' ? '••' : str.octave === 'high' ? '•' : '';
  const botDots = str.octave === 'double_low' ? '••' : str.octave === 'low' ? '•' : '';
  return (
    <span class="inline-flex flex-col items-center justify-center leading-none w-4">
      <span class="text-[8px] h-[7px] leading-none font-black">{topDots}</span>
      <span class="text-sm font-black leading-none">{str.jianpu}</span>
      <span class="text-[8px] h-[7px] leading-none font-black">{botDots}</span>
    </span>
  );
}

/**
 * Interactive top-down landscape Guzheng soundboard with:
 * - Smart sliding 7-string focus window centered on the active target string (always generous touch targets)
 * - Scrollable, touch-friendly 21-string full overview that auto-centers the target string
 * - Authentic paulownia woodgrain, rosewood brocade, green 5/Sol strings (3, 8, 13, 18), and diagonal 雁柱 bridges
 * - Clear physical orientation cues (远端·低音 at top, 近身·高音 at bottom) and finger pluck direction arrows
 */
export function GuzhengBoard({
  zoom,
  stringRange,
  targetStringNum,
  targetFinger = 'tuo',
  pluckedStringNum,
  pluckNonce,
  heardWrongStringNum = null,
  onPluckString,
}: GuzhengBoardProps) {
  const targetRowRef = useRef<HTMLButtonElement | null>(null);

  const strings = useMemo(() => {
    const ordered = [...GUZHENG_21_STRINGS].reverse(); // 21 (far/low, top) -> 1 (near/high, bottom)
    if (stringRange) {
      const [minNum, maxNum] = stringRange;
      return ordered.filter((s) => s.num >= minNum && s.num <= maxNum);
    }
    if (zoom === 'focus') {
      // Dynamic 7-string window centered around the current target string (or default mid register 6..12)
      const anchor = targetStringNum ?? 9;
      let minNum = Math.max(1, anchor - 3);
      let maxNum = minNum + 6;
      if (maxNum > 21) {
        maxNum = 21;
        minNum = 15;
      }
      return ordered.filter((s) => s.num >= minNum && s.num <= maxNum);
    }
    return ordered;
  }, [zoom, stringRange, targetStringNum]);

  // Smoothly center the target string when browsing the full 21-string board
  useEffect(() => {
    if (zoom === 'full' && targetRowRef.current) {
      targetRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [zoom, targetStringNum]);

  const fingerMeta = FINGERING_META[targetFinger];
  const fingerArrow = targetFinger === 'tuo' ? '↑ 向外托' : targetFinger === 'mo' ? '↓ 向里抹' : '↓ 向里勾';

  return (
    <div class="flex-1 rounded-[22px] guzheng-wood border-[3px] border-[#3E1F10] relative overflow-hidden flex flex-col">
      {/* Left Decorative Brocade End (尾岳山) with orientation cues */}
      <div class="absolute top-0 bottom-0 left-0 w-10 rosewood-frame border-r border-amber-500/35 pointer-events-none flex flex-col items-center justify-between py-1.5 z-0">
        <span class="text-[8px] font-black text-amber-200/75 tracking-tighter leading-none">
          远·低
        </span>
        <span class="text-[8px] font-black text-amber-200/75 tracking-tighter leading-none">
          近·高
        </span>
      </div>

      {/* Right-side Front Bridge Bar (前岳山) */}
      <div class="absolute top-0 bottom-0 right-6 sm:right-8 w-3 rosewood-frame border-x border-amber-400/50 shadow-[0_0_10px_rgba(0,0,0,0.65)] pointer-events-none z-0" />

      {/* Strings Container: evenly distributed in focus mode; generously scrollable in full 21-string mode */}
      <div
        class={[
          'flex-1 relative z-10 px-2.5 py-1.5',
          zoom === 'full'
            ? 'overflow-y-auto thin-scroll flex flex-col gap-1'
            : 'flex flex-col justify-between gap-1',
        ].join(' ')}
      >
        {strings.map((s) => {
          const isTarget = s.num === targetStringNum;
          const isPlucked = s.num === pluckedStringNum;
          const isHeardWrong = !isTarget && heardWrongStringNum === s.num;
          const bridgeLeftPct = 18 + ((21 - s.num) / 20) * 44;
          const thickness =
            s.num >= 16
              ? 'h-[4px]'
              : s.num >= 11
                ? 'h-[3px]'
                : s.num >= 6
                  ? 'h-[2.2px]'
                  : 'h-[1.6px]';

          return (
            <button
              key={isPlucked ? `${s.num}-${pluckNonce}` : s.num}
              ref={isTarget ? targetRowRef : undefined}
              type="button"
              onClick={() => onPluckString(s)}
              aria-label={`第${s.num}弦 ${OCTAVE_LABEL_ZH[s.octave]} ${s.animalName}`}
              class={[
                'relative flex items-center w-full cursor-pointer rounded-xl transition-all text-left px-1',
                zoom === 'full' ? 'min-h-[30px] shrink-0' : 'flex-1 min-h-[30px]',
                isTarget
                  ? 'bg-amber-200/30 ring-2 ring-amber-300 shadow-[inset_0_0_16px_rgba(251,191,36,0.28)]'
                  : isHeardWrong
                    ? 'bg-sky-300/25 ring-2 ring-sky-300/90'
                    : 'hover:bg-white/10 active:bg-white/15',
                isPlucked ? 'pluck-anim' : '',
              ].join(' ')}
            >
              {/* Golden Engraved String Number on Left Brocade */}
              <div class="w-8 shrink-0 flex items-center justify-center gap-0.5">
                <span
                  class={[
                    'font-black tabular-nums',
                    isTarget ? 'text-sm text-amber-200' : 'text-xs',
                    s.isGreen ? 'text-emerald-300' : isTarget ? 'text-amber-200' : 'text-amber-100/85',
                  ].join(' ')}
                >
                  {s.num}
                </span>
              </div>

              {/* String + 3D Bridge + Animal & Fingering Callout */}
              <div class="flex-1 relative flex items-center h-full">
                {/* Silk-Wound Steel String */}
                <div
                  class={[
                    'w-full rounded-full transition-all',
                    thickness,
                    s.isGreen
                      ? 'bg-gradient-to-r from-emerald-300 via-emerald-400 to-emerald-300 shadow-[0_0_9px_rgba(52,211,153,0.9)]'
                      : isTarget
                        ? 'bg-gradient-to-r from-amber-100 via-yellow-300 to-amber-100 shadow-[0_0_12px_rgba(252,211,77,0.95)]'
                        : 'bg-gradient-to-r from-stone-200/90 via-amber-50 to-stone-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.55)]',
                  ].join(' ')}
                />

                {/* Expanding Pluck Ripple Ring */}
                {isPlucked && (
                  <span
                    class={[
                      'ripple-ring pointer-events-none absolute right-24 w-7 h-7 rounded-full border-2',
                      s.isGreen ? 'border-emerald-300' : 'border-amber-200',
                    ].join(' ')}
                  />
                )}

                {/* 3D Jade or Rosewood Bridge (雁柱) */}
                <div
                  style={{ left: `${bridgeLeftPct}%` }}
                  class={[
                    'absolute -translate-x-1/2 rounded-[4px] flex items-center justify-center shadow-[0_3px_6px_rgba(0,0,0,0.6)] pointer-events-none w-3.5 h-4 sm:w-4 sm:h-5',
                    s.isGreen
                      ? 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-emerald-800 border border-emerald-200'
                      : 'bg-gradient-to-b from-[#E6B17E] via-[#B87333] to-[#5C3317] border border-amber-200/70',
                  ].join(' ')}
                >
                  <div class="w-1 h-full bg-white/80 rounded-full" />
                </div>

                {/* Wrong-String Acoustic Feedback Tag */}
                {isHeardWrong && targetStringNum !== null && (
                  <div class="absolute left-[46%] sm:left-[50%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-sky-500 text-white text-[11px] font-black shadow-md border border-white/80 whitespace-nowrap pointer-events-none">
                    听到 {s.num}弦 · {s.num > targetStringNum ? '往下方找 ↓' : '往上方找 ↑'}
                  </div>
                )}

                {/* Right-side Plucking Zone Badge: Animal + Jianpu + Target Fingering Direction */}
                <div
                  class={[
                    'absolute right-8 sm:right-11 flex items-center gap-1.5 rounded-full shadow-md border pointer-events-none transition-transform',
                    isTarget
                      ? 'px-3 py-0.5 bg-gradient-to-b from-amber-100 to-amber-300 border-white text-stone-900 scale-105 glow-target'
                      : s.isGreen
                        ? 'px-2 py-0.5 bg-emerald-700/95 border-emerald-300/90 text-white'
                        : 'px-2 py-0.5 bg-stone-900/75 border-amber-200/30 text-amber-50',
                  ].join(' ')}
                >
                  <span class="text-sm sm:text-base leading-none">{s.animalEmoji}</span>
                  {renderOctaveJianpu(s)}
                  {isTarget && (
                    <span class="ml-0.5 pl-1.5 border-l border-amber-700/30 text-[11px] font-black text-stone-900 whitespace-nowrap flex items-center gap-0.5">
                      <span>{fingerMeta.emoji}</span>
                      <span>{fingerArrow}</span>
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
