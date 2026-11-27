import {
  MIC_SENSITIVITY_PRESETS,
  type MicInputStatus,
  type MicSensitivityPreset,
} from '../audio/pitchInput';

export interface MicStatusBarProps {
  micStatus: MicInputStatus;
  micLevel: number;
  isBlanked?: boolean;
  micPreset: MicSensitivityPreset;
  onToggleMic: () => void;
  onChangePreset: (preset: MicSensitivityPreset) => void;
  compact?: boolean;
}

const PRESET_ORDER: MicSensitivityPreset[] = ['sensitive', 'normal', 'noisy'];

/**
 * Clear, tactile microphone toggle + live 5-bar audio level meter + 1-tap sensitivity selector.
 * Gives parents and children instant proof that real-guzheng sound is reaching the phone.
 */
export function MicStatusBar({
  micStatus,
  micLevel,
  isBlanked = false,
  micPreset,
  onToggleMic,
  onChangePreset,
  compact = false,
}: MicStatusBarProps) {
  const listening = micStatus === 'listening';
  const errored = micStatus === 'error';
  const starting = micStatus === 'starting';

  const cyclePreset = () => {
    const idx = PRESET_ORDER.indexOf(micPreset);
    const next = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length] ?? 'normal';
    onChangePreset(next);
  };

  const presetMeta = MIC_SENSITIVITY_PRESETS[micPreset];

  return (
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onToggleMic}
        aria-label={listening ? '关闭真琴收音' : '开启真琴收音'}
        class={[
          'h-10 rounded-full px-3 flex items-center gap-2 text-xs font-black transition active:scale-95 border',
          listening
            ? 'bg-emerald-600 text-white border-emerald-400 shadow-md'
            : errored
              ? 'bg-rose-50 text-rose-700 border-rose-300'
              : 'surface-pill text-stone-700 border-amber-300/80 hover:bg-white',
        ].join(' ')}
      >
        <span class="text-base leading-none">
          {listening ? '🎙️' : starting ? '⏳' : errored ? '⚠️' : '🎤'}
        </span>

        {!compact && (
          <span class="whitespace-nowrap">
            {listening
              ? isBlanked
                ? '播报中'
                : '真琴收音中'
              : starting
                ? '开启中…'
                : errored
                  ? '麦克风未授权'
                  : '开真琴收音'}
          </span>
        )}

        {/* Live 5-Bar Sound Meter when Listening */}
        {listening && (
          <span class="flex items-end gap-[2px] h-4 w-5" aria-hidden="true">
            {[0.12, 0.28, 0.46, 0.66, 0.84].map((threshold, idx) => {
              const active = !isBlanked && micLevel >= threshold;
              const heights = ['h-1.5', 'h-2', 'h-2.5', 'h-3.5', 'h-4'];
              return (
                <span
                  key={idx}
                  class={[
                    'w-[3px] rounded-full transition-all duration-75',
                    heights[idx],
                    active ? 'bg-amber-300' : 'bg-white/35',
                  ].join(' ')}
                />
              );
            })}
          </span>
        )}
      </button>

      {/* Sensitivity Pill (only shown when mic is actively listening) */}
      {listening && (
        <button
          type="button"
          onClick={cyclePreset}
          title={`切换收音灵敏度：${presetMeta.desc}`}
          aria-label={`当前收音灵敏度：${presetMeta.label}，点击切换`}
          class="h-10 px-2.5 rounded-full surface-pill border border-amber-300/80 text-[11px] font-black text-stone-700 hover:bg-white active:scale-95 transition whitespace-nowrap"
        >
          {presetMeta.label}
        </button>
      )}
    </div>
  );
}
