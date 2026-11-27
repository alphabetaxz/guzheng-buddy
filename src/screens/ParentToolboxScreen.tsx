import { useEffect, useRef, useState } from 'preact/hooks';
import type { GuzhengSynth } from '../audio/guzhengSynth';
import {
  MIC_SENSITIVITY_PRESETS,
  getMicPresetParams,
  type DualChannelPitchInput,
  type MicInputStatus,
  type MicSensitivityPreset,
} from '../audio/pitchInput';
import type { LessonCoursePack } from '../core/coursePack';
import { parseCoursePack } from '../core/coursePack';
import {
  FINGERING_META,
  GUZHENG_21_STRINGS,
  OCTAVE_LABEL_ZH,
  type FingeringType,
} from '../core/guzhengTuning';
import {
  buildCoursePackFromMarkers,
  exportCoursePackJson,
  type MarkerStepDraft,
} from '../core/markerBuilder';
import { TunerSmoother, type SmoothedTunerReading } from '../core/tunerSmoother';

export type ParentTab = 'tuner' | 'packs' | 'marker';

export interface ParentToolboxScreenProps {
  initialTab?: ParentTab;
  synth: GuzhengSynth;
  pitchInput: DualChannelPitchInput;
  micPreset: MicSensitivityPreset;
  onChangeMicPreset: (preset: MicSensitivityPreset) => void;
  allPacks: LessonCoursePack[];
  activePackId: string;
  onSelectPack: (packId: string) => void;
  onSavePack: (pack: LessonCoursePack, videoBlobUrl?: string) => void;
  onDeletePack: (packId: string) => void;
  onGoPractice: () => void;
  onBack: () => void;
}

const PRESET_LIST: MicSensitivityPreset[] = ['sensitive', 'normal', 'noisy'];

export function ParentToolboxScreen({
  initialTab = 'tuner',
  synth,
  pitchInput,
  micPreset,
  onChangeMicPreset,
  allPacks,
  activePackId,
  onSelectPack,
  onSavePack,
  onDeletePack,
  onGoPractice,
  onBack,
}: ParentToolboxScreenProps) {
  const [tab, setTab] = useState<ParentTab>(initialTab);

  // ==================== 1. 21-String Precision Tuner State ====================
  const presetParams = getMicPresetParams(micPreset);
  const smootherRef = useRef(
    new TunerSmoother({
      minRms: presetParams.tunerMinRms,
      minClarity: presetParams.tunerMinClarity,
      windowSize: 5,
    }),
  );
  const [lockedStringNum, setLockedStringNum] = useState<number | null>(null);
  const [reading, setReading] = useState<SmoothedTunerReading | null>(null);
  const [readingStale, setReadingStale] = useState(false);
  const [micStatus, setMicStatus] = useState<MicInputStatus>(() => pitchInput.getStatus());
  const [micLevel, setMicLevel] = useState(0);
  const [isBlanked, setIsBlanked] = useState(false);
  const staleTimerRef = useRef<number | null>(null);

  // ==================== 2. Course Pack Importer State ====================
  const [jsonInput, setJsonInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const jsonFileRef = useRef<HTMLInputElement | null>(null);

  // ==================== 3. 60s Marker Tool State ====================
  const markerVideoRef = useRef<HTMLVideoElement | null>(null);
  const markerFileRef = useRef<HTMLInputElement | null>(null);
  const [markerVideoUrl, setMarkerVideoUrl] = useState('');
  const [markerTitle, setMarkerTitle] = useState('自定义跟练小曲');
  const [markerVoice, setMarkerVoice] = useState('先看老师示范一遍，再轮到宝贝哦！');
  const [segStartSec, setSegStartSec] = useState(0);
  const [segEndSec, setSegEndSec] = useState(6);
  const [markerFinger, setMarkerFinger] = useState<FingeringType>('tuo');
  const [markerSteps, setMarkerSteps] = useState<MarkerStepDraft[]>([]);
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [markerError, setMarkerError] = useState<string | null>(null);

  useEffect(() => {
    const p = getMicPresetParams(micPreset);
    smootherRef.current.updateOptions({
      minRms: p.tunerMinRms,
      minClarity: p.tunerMinClarity,
    });
  }, [micPreset]);

  useEffect(() => {
    const unsub = pitchInput.subscribe((frame) => {
      setMicLevel(frame.level ?? 0);
      setIsBlanked(Boolean(frame.blanked));

      const next = smootherRef.current.processFrame(frame);
      if (next) {
        setReading(next);
        setReadingStale(false);
        if (staleTimerRef.current !== null) {
          window.clearTimeout(staleTimerRef.current);
        }
        staleTimerRef.current = window.setTimeout(() => {
          setReadingStale(true);
        }, 1600);
      }
    });
    return () => {
      unsub();
      if (staleTimerRef.current !== null) {
        window.clearTimeout(staleTimerRef.current);
      }
      void pitchInput.stopMicrophone();
    };
  }, []);

  const toggleTunerMic = async () => {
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

  const handleSelectTunerString = (num: number) => {
    void synth.unlock();
    synth.playString(num, 1.0);
    const nextLock = lockedStringNum === num ? null : num;
    smootherRef.current.setLockedString(nextLock);
    setLockedStringNum(nextLock);
    setReading(null);
    setReadingStale(false);
  };

  const handleImportJsonText = (raw: string) => {
    setImportError(null);
    setImportSuccess(null);
    const parsed = parseCoursePack(raw);
    if (!parsed.success) {
      setImportError(parsed.errors.join('；'));
      return;
    }
    onSavePack(parsed.data);
    setImportSuccess(`已导入课程《${parsed.data.title}》并设为当前带练曲目`);
    setJsonInput('');
  };

  const handleLoadJsonFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleImportJsonText(text);
  };

  const handleFetchUrl = async () => {
    setImportError(null);
    setImportSuccess(null);
    if (!urlInput.trim()) return;
    try {
      const resp = await fetch(urlInput.trim());
      if (!resp.ok) {
        setImportError(`请求失败：HTTP ${resp.status}`);
        return;
      }
      const text = await resp.text();
      handleImportJsonText(text);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '加载 URL 失败');
    }
  };

  const handlePickMarkerVideo = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setMarkerVideoUrl(blobUrl);
  };

  const handleMarkVideoTime = (which: 'start' | 'end') => {
    const v = markerVideoRef.current;
    if (!v) return;
    const t = Number(v.currentTime.toFixed(2));
    if (which === 'start') {
      setSegStartSec(t);
    } else {
      setSegEndSec(Math.max(t, segStartSec + 0.5));
    }
  };

  const handleAddMarkerStep = (stringNum: number) => {
    void synth.unlock();
    synth.playString(stringNum, 0.7);
    setMarkerSteps((prev) => [...prev, { stringNum, finger: markerFinger }]);
  };

  const handleBuildMarkerPack = (launchImmediately: boolean) => {
    setMarkerError(null);
    const res = buildCoursePackFromMarkers({
      title: markerTitle || '自定义课程',
      videoUrl: markerVideoUrl || './custom-lesson.mp4',
      segments: [
        {
          videoStartSec: segStartSec,
          videoEndSec: segEndSec,
          promptVoiceText: markerVoice || '跟着老师弹一弹吧！',
          steps: markerSteps,
        },
      ],
    });

    if (!res.success) {
      setMarkerError(res.errors.join('；'));
      return;
    }

    onSavePack(res.data, markerVideoUrl || undefined);
    setExportedJson(exportCoursePackJson(res.data));
    if (launchImmediately) {
      onGoPractice();
    }
  };

  const statusBadge =
    reading?.status === 'in_tune'
      ? { text: '音准完美 ✓', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400' }
      : reading?.status === 'flat'
        ? { text: '偏低 · 拧紧弦轴 ↑', cls: 'bg-amber-500/20 text-amber-300 border-amber-400' }
        : reading?.status === 'sharp'
          ? { text: '偏高 · 放松弦轴 ↓', cls: 'bg-rose-500/20 text-rose-300 border-rose-400' }
          : { text: '拨响任意琴弦开始测音', cls: 'bg-stone-700/60 text-stone-300 border-stone-600' };

  return (
    <div class="w-full h-full flex flex-col justify-between safe-shell bg-[#1F1A17] text-stone-100 overflow-hidden gap-1.5">
      {/* Top Bar & Tabs */}
      <header class="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            void pitchInput.stopMicrophone();
            onBack();
          }}
          aria-label="返回首页"
          class="w-10 h-10 rounded-full bg-stone-800 border border-stone-600 flex items-center justify-center text-lg active:scale-90 transition"
        >
          🏠
        </button>

        <div class="flex items-center gap-1 bg-stone-800 p-1 rounded-full border border-stone-700">
          <button
            type="button"
            onClick={() => setTab('tuner')}
            class={[
              'px-3.5 py-1 rounded-full text-xs font-black transition',
              tab === 'tuner' ? 'bg-emerald-500 text-stone-950' : 'text-stone-300',
            ].join(' ')}
          >
            🎛️ 21弦调音与灵敏度
          </button>
          <button
            type="button"
            onClick={() => setTab('packs')}
            class={[
              'px-3.5 py-1 rounded-full text-xs font-black transition',
              tab === 'packs' ? 'bg-amber-400 text-stone-950' : 'text-stone-300',
            ].join(' ')}
          >
            📦 课程包导入
          </button>
          <button
            type="button"
            onClick={() => setTab('marker')}
            class={[
              'px-3.5 py-1 rounded-full text-xs font-black transition',
              tab === 'marker' ? 'bg-sky-400 text-stone-950' : 'text-stone-300',
            ].join(' ')}
          >
            ⏱️ 60秒打点器
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            void pitchInput.stopMicrophone();
            onGoPractice();
          }}
          class="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition"
        >
          🎬 去带练
        </button>
      </header>

      {/* TAB 1: 21-String Precision Tuner + Mic Sensitivity Calibration */}
      {tab === 'tuner' && (
        <div class="flex-1 flex flex-col justify-between py-1 min-h-0 gap-2">
          {/* Control Strip: Mic Toggle + Live Meter + Sensitivity Presets */}
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleTunerMic()}
                class={[
                  'px-4 h-9 rounded-full text-xs font-black border flex items-center gap-2 transition active:scale-95',
                  micStatus === 'listening'
                    ? 'bg-emerald-500 text-stone-950 border-emerald-300'
                    : micStatus === 'error'
                      ? 'bg-rose-500/20 text-rose-200 border-rose-400'
                      : 'bg-stone-800 text-stone-100 border-stone-600 hover:bg-stone-700',
                ].join(' ')}
              >
                <span>
                  {micStatus === 'listening'
                    ? isBlanked
                      ? '🔊 播放基准音中…'
                      : '🎙️ 实时听音中（点击停止）'
                    : micStatus === 'error'
                      ? '⚠️ 未授权麦克风（点击重试）'
                      : '🎤 开启实时调音'}
                </span>
                {micStatus === 'listening' && (
                  <span class="flex items-end gap-[2px] h-3.5">
                    {[0.12, 0.3, 0.5, 0.72, 0.88].map((th, idx) => (
                      <span
                        key={idx}
                        class={[
                          'w-[3px] rounded-full transition-all duration-75',
                          ['h-1', 'h-1.5', 'h-2', 'h-3', 'h-3.5'][idx],
                          !isBlanked && micLevel >= th ? 'bg-stone-950' : 'bg-stone-950/30',
                        ].join(' ')}
                      />
                    ))}
                  </span>
                )}
              </button>

              {lockedStringNum !== null && (
                <button
                  type="button"
                  onClick={() => {
                    smootherRef.current.setLockedString(null);
                    setLockedStringNum(null);
                  }}
                  class="px-3 h-9 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/50"
                >
                  🔒 锁定第 {lockedStringNum} 弦（点此恢复自动）
                </button>
              )}
            </div>

            {/* Global Mic Sensitivity Selector */}
            <div class="flex items-center gap-1 bg-stone-800/90 p-1 rounded-full border border-stone-700 text-[11px]">
              <span class="text-stone-400 font-bold pl-2 pr-1">收音灵敏度：</span>
              {PRESET_LIST.map((id) => {
                const p = MIC_SENSITIVITY_PRESETS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeMicPreset(id)}
                    title={p.desc}
                    class={[
                      'px-2.5 py-1 rounded-full font-black transition',
                      micPreset === id
                        ? 'bg-amber-400 text-stone-950'
                        : 'text-stone-300 hover:bg-stone-700',
                    ].join(' ')}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center Precision Gauge */}
          <div class="my-auto max-w-xl w-full mx-auto bg-stone-800/90 rounded-3xl px-5 py-3.5 border border-stone-700 text-center shadow-xl">
            <div class="flex items-center justify-between text-xs text-stone-400 mb-1">
              <span>-50 音分 (偏低)</span>
              <span class={`px-3 py-0.5 rounded-full border font-black ${statusBadge.cls}`}>
                {statusBadge.text}
                {reading && readingStale ? ' · 保持读数' : ''}
              </span>
              <span>+50 音分 (偏高)</span>
            </div>

            <div class="text-xl sm:text-2xl font-black text-emerald-400 mt-1">
              {reading
                ? `第 ${reading.string.num} 弦 ${reading.string.animalEmoji} ${OCTAVE_LABEL_ZH[reading.string.octave]} ${reading.string.jianpu}（${reading.string.noteName}）`
                : lockedStringNum
                  ? `已锁定第 ${lockedStringNum} 弦 · 请拨响该弦`
                  : micStatus === 'listening'
                    ? '请拨响家里古筝的任意一根弦…'
                    : '点击上方「开启实时调音」开始检测音准'}
            </div>

            <div class="text-xs sm:text-sm font-bold text-stone-300 mt-0.5 tabular-nums">
              {reading
                ? `${reading.cents >= 0 ? '+' : ''}${reading.cents.toFixed(1)} 音分 · 实测 ${reading.frequency.toFixed(1)} Hz（标准 ${reading.string.frequency.toFixed(1)} Hz）`
                : '±8 音分内亮绿灯 · 点击下方任意弦号可试听标准音并锁定该弦'}
            </div>

            {/* Needle Track */}
            <div class="mt-3 h-5 rounded-full bg-stone-950 relative overflow-hidden border border-stone-600">
              {/* ±8 cents green sweet spot */}
              <div class="absolute inset-y-0 left-[42%] w-[16%] bg-emerald-500/30 border-x border-emerald-400/50" />
              <div class="absolute inset-y-0 left-1/2 w-0.5 bg-white/50 -translate-x-1/2" />
              <div
                style={{ left: `${reading ? reading.needlePercent : 50}%` }}
                class={[
                  'absolute inset-y-0.5 w-3.5 -translate-x-1/2 rounded-full transition-all duration-100',
                  reading?.status === 'in_tune'
                    ? 'bg-emerald-400 shadow-[0_0_12px_#34d399]'
                    : reading
                      ? 'bg-amber-400 shadow-[0_0_10px_#fbbf24]'
                      : 'bg-stone-500',
                ].join(' ')}
              />
            </div>
          </div>

          {/* Bottom 21-String Reference & Lock Bar */}
          <div class="flex items-center justify-between gap-1 bg-stone-800 p-1.5 rounded-2xl border border-stone-700 text-xs">
            {[...GUZHENG_21_STRINGS].reverse().map((s) => {
              const isSelected = lockedStringNum === s.num || reading?.string.num === s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => handleSelectTunerString(s.num)}
                  class={[
                    'flex-1 py-1.5 rounded-lg font-bold text-center transition active:scale-95',
                    isSelected
                      ? 'bg-amber-400 text-stone-950 ring-2 ring-white'
                      : s.isGreen
                        ? 'bg-emerald-600 text-white border border-emerald-300'
                        : 'bg-stone-700 hover:bg-stone-600 text-stone-200',
                  ].join(' ')}
                >
                  {s.num}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Course Pack Manager */}
      {tab === 'packs' && (
        <div class="flex-1 grid grid-cols-12 gap-3 py-1 min-h-0">
          <div class="col-span-5 bg-stone-800/80 rounded-2xl p-3 border border-stone-700 flex flex-col gap-2 overflow-y-auto thin-scroll">
            <div class="text-xs font-black text-stone-300">已加载课程包（点击切换）</div>
            {allPacks.map((pack) => {
              const active = pack.id === activePackId;
              return (
                <div
                  key={pack.id}
                  class={[
                    'p-2.5 rounded-xl border flex items-center justify-between gap-2',
                    active
                      ? 'bg-emerald-500/15 border-emerald-400'
                      : 'bg-stone-900/60 border-stone-700',
                  ].join(' ')}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPack(pack.id)}
                    class="flex-1 text-left"
                  >
                    <div class="text-xs font-black text-white">{pack.title}</div>
                    <div class="text-[11px] text-stone-400">
                      {pack.segments.length} 个分句 · {pack.id}
                    </div>
                  </button>
                  {pack.id !== 'lesson-twinkle-01' && (
                    <button
                      type="button"
                      onClick={() => onDeletePack(pack.id)}
                      class="px-2 py-1 rounded bg-rose-500/20 text-rose-300 text-xs"
                    >
                      删除
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div class="col-span-7 bg-stone-800/80 rounded-2xl p-3 border border-stone-700 flex flex-col gap-2 overflow-y-auto thin-scroll">
            <div class="flex items-center gap-2">
              <input
                ref={jsonFileRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleLoadJsonFile(e)}
                class="hidden"
              />
              <button
                type="button"
                onClick={() => jsonFileRef.current?.click()}
                class="px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 text-xs font-black"
              >
                📂 选择本地 JSON 文件
              </button>
              <input
                type="url"
                value={urlInput}
                onInput={(e) => setUrlInput((e.currentTarget as HTMLInputElement).value)}
                placeholder="或粘贴课程包 JSON 链接..."
                class="flex-1 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-600 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => void handleFetchUrl()}
                class="px-3 py-1.5 rounded-lg bg-emerald-500 text-stone-950 text-xs font-black"
              >
                拉取
              </button>
            </div>

            <textarea
              value={jsonInput}
              onInput={(e) => setJsonInput((e.currentTarget as HTMLTextAreaElement).value)}
              placeholder="或者直接在此粘贴 LessonCoursePack JSON 文本..."
              rows={5}
              class="w-full p-2.5 rounded-xl bg-stone-900 border border-stone-600 text-xs font-mono text-stone-200 resize-none"
            />

            <div class="flex items-center justify-between gap-2">
              <div class="text-xs">
                {importError && <span class="text-rose-400 font-bold">❌ {importError}</span>}
                {importSuccess && <span class="text-emerald-400 font-bold">✅ {importSuccess}</span>}
              </div>
              <button
                type="button"
                onClick={() => handleImportJsonText(jsonInput)}
                class="px-4 py-1.5 rounded-lg bg-amber-400 text-stone-950 text-xs font-black"
              >
                校验并导入 JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 60s Video Marker Tool */}
      {tab === 'marker' && (
        <div class="flex-1 grid grid-cols-12 gap-3 py-1 min-h-0">
          <div class="col-span-5 bg-stone-800/80 rounded-2xl p-2.5 border border-stone-700 flex flex-col gap-2 min-h-0">
            <div class="flex items-center gap-2">
              <input
                ref={markerFileRef}
                type="file"
                accept="video/*"
                onChange={handlePickMarkerVideo}
                class="hidden"
              />
              <button
                type="button"
                onClick={() => markerFileRef.current?.click()}
                class="px-3 py-1 rounded-lg bg-sky-400 text-stone-950 text-xs font-black shrink-0"
              >
                🎬 选本地视频
              </button>
              <input
                type="text"
                value={markerTitle}
                onInput={(e) => setMarkerTitle((e.currentTarget as HTMLInputElement).value)}
                placeholder="课程标题"
                class="flex-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-600 text-xs text-white"
              />
            </div>

            <div class="flex-1 rounded-xl bg-black overflow-hidden flex items-center justify-center min-h-0">
              {markerVideoUrl ? (
                <video
                  ref={markerVideoRef}
                  src={markerVideoUrl}
                  controls
                  playsInline
                  class="w-full h-full object-contain"
                />
              ) : (
                <div class="text-xs text-stone-500 px-4 text-center">
                  选择微信里老师发的 MP4 视频，播放到片段起止点点击「标起点 / 标终点」即可
                </div>
              )}
            </div>

            <div class="flex items-center justify-between gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => handleMarkVideoTime('start')}
                class="flex-1 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 font-bold"
              >
                ⏱️ 标起点 ({segStartSec}s)
              </button>
              <button
                type="button"
                onClick={() => handleMarkVideoTime('end')}
                class="flex-1 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 font-bold"
              >
                🏁 标终点 ({segEndSec}s)
              </button>
            </div>
          </div>

          <div class="col-span-7 bg-stone-800/80 rounded-2xl p-2.5 border border-stone-700 flex flex-col justify-between gap-2 overflow-y-auto thin-scroll">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-stone-300 shrink-0">当前指法：</span>
              {(['tuo', 'mo', 'gou'] as FingeringType[]).map((f) => {
                const meta = FINGERING_META[f];
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMarkerFinger(f)}
                    class={[
                      'px-2.5 py-1 rounded-lg text-xs font-black transition',
                      markerFinger === f
                        ? 'bg-amber-400 text-stone-950'
                        : 'bg-stone-700 text-stone-200',
                    ].join(' ')}
                  >
                    {meta.emoji} {meta.label} ({meta.symbol})
                  </button>
                );
              })}
              <input
                type="text"
                value={markerVoice}
                onInput={(e) => setMarkerVoice((e.currentTarget as HTMLInputElement).value)}
                placeholder="示范语音提示"
                class="flex-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-600 text-xs text-white"
              />
            </div>

            <div class="grid grid-cols-7 gap-1">
              {[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 14, 15, 16].map((num) => {
                const s = GUZHENG_21_STRINGS.find((x) => x.num === num)!;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleAddMarkerStep(num)}
                    class={[
                      'py-1.5 rounded-lg text-xs font-black transition active:scale-95',
                      s.isGreen
                        ? 'bg-emerald-600 text-white border border-emerald-300'
                        : 'bg-stone-700 hover:bg-stone-600 text-stone-100',
                    ].join(' ')}
                  >
                    {num}弦 {s.animalEmoji}
                  </button>
                );
              })}
            </div>

            <div class="bg-stone-900/80 rounded-xl p-2 border border-stone-700 min-h-[44px] flex items-center gap-1.5 flex-wrap">
              {markerSteps.length === 0 ? (
                <span class="text-xs text-stone-500">点击上方琴弦依次添加跟弹音符…</span>
              ) : (
                markerSteps.map((st, idx) => {
                  const s = GUZHENG_21_STRINGS.find((x) => x.num === st.stringNum);
                  const fm = FINGERING_META[st.finger];
                  return (
                    <span
                      key={idx}
                      class="px-2 py-0.5 rounded-full bg-stone-800 border border-amber-400/50 text-xs font-bold"
                    >
                      {idx + 1}. {fm.label}
                      {st.stringNum}弦{s?.animalEmoji}
                    </span>
                  );
                })
              )}
              {markerSteps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMarkerSteps((prev) => prev.slice(0, -1))}
                  class="ml-auto px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-xs"
                >
                  撤销
                </button>
              )}
            </div>

            <div class="flex items-center justify-between gap-2">
              <div class="text-xs">
                {markerError && <span class="text-rose-400 font-bold">❌ {markerError}</span>}
                {exportedJson && !markerError && (
                  <span class="text-emerald-400 font-bold">✅ 已生成并保存课程包</span>
                )}
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBuildMarkerPack(false)}
                  class="px-3 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-xs font-black"
                >
                  💾 保存课程包
                </button>
                <button
                  type="button"
                  onClick={() => handleBuildMarkerPack(true)}
                  class="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-black"
                >
                  🚀 保存并立即带练
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
