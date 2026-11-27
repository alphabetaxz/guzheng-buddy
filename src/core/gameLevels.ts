import {
  FINGERING_META,
  getGuzhengString,
  type FingeringType,
  type GuzhengString,
} from './guzhengTuning';
import {
  PitchMatcher,
  type PitchFrame,
  type PitchMatchResult,
  type PitchMatcherOptions,
} from './pitchMatcher';

export type BoardZoom = 'focus' | 'full';

export interface GameStep {
  stringNum: number;
  finger: FingeringType;
  voiceHint: string;
  lyric?: string;
}

export interface GameLevel {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  icon: string;
  accentColor: string;
  voiceIntro: string;
  defaultZoom: BoardZoom;
  steps: readonly GameStep[];
}

export interface GameSessionState {
  level: GameLevel;
  stepIndex: number;
  totalSteps: number;
  starsEarned: number;
  completed: boolean;
  currentStep: GameStep | null;
  currentString: GuzhengString | null;
}

export interface GameHitResult {
  matched: boolean;
  completed: boolean;
  starsEarned: number;
  matchResult?: PitchMatchResult;
}

export const BUILTIN_GAME_LEVELS: readonly GameLevel[] = [
  {
    id: 'level-1-green-snakes',
    order: 1,
    title: '找绿小蛇',
    subtitle: '认识古筝 4 条绿色 5 弦',
    icon: '🐍',
    accentColor: 'emerald',
    voiceIntro: '第一关！我们来找古筝上的四条绿色小蛇弦吧！',
    defaultZoom: 'full',
    steps: [
      { stringNum: 8, finger: 'tuo', voiceHint: '先拨第 8 弦，中间的绿小蛇！', lyric: '中音绿蛇' },
      { stringNum: 13, finger: 'tuo', voiceHint: '再找第 13 弦，低音绿小蛇！', lyric: '低音绿蛇' },
      { stringNum: 3, finger: 'tuo', voiceHint: '再拨第 3 弦，高音绿小蛇！', lyric: '高音绿蛇' },
      { stringNum: 18, finger: 'tuo', voiceHint: '最后找第 18 弦，最粗的绿小蛇！', lyric: '大粗绿蛇' },
    ],
  },
  {
    id: 'level-2-wake-snake',
    order: 2,
    title: '唤醒绿蛇',
    subtitle: '练习大指「托」连弹 4 下',
    icon: '👍',
    accentColor: 'amber',
    voiceIntro: '第二关！大指托一托，慢慢唤醒第八弦绿小蛇！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦绿小蛇，第 1 下！', lyric: '托 第1下' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦，第 2 下！', lyric: '托 第2下' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦，第 3 下！', lyric: '托 第3下' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦，最后一下！', lyric: '托 第4下' },
    ],
  },
  {
    id: 'level-3-cat-koala',
    order: 3,
    title: '勾托抹托',
    subtitle: '小猫咪与小考拉经典基础组合',
    icon: '🐱',
    accentColor: 'rose',
    voiceIntro: '第三关！小猫咪和小考拉一起来练习勾托抹托！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 9, finger: 'mo', voiceHint: '食指抹，第 9 弦小猫咪！', lyric: '抹 9弦' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦绿小蛇！', lyric: '托 8弦' },
      { stringNum: 7, finger: 'gou', voiceHint: '中指勾，第 7 弦小考拉！', lyric: '勾 7弦' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦绿小蛇！', lyric: '托 8弦' },
      { stringNum: 13, finger: 'gou', voiceHint: '中指勾，第 13 弦低音绿小蛇！', lyric: '勾 13弦' },
      { stringNum: 8, finger: 'tuo', voiceHint: '大指托，第 8 弦绿小蛇！', lyric: '托 8弦' },
    ],
  },
  {
    id: 'level-4-pentatonic-zoo',
    order: 4,
    title: '五音爬梯',
    subtitle: '按顺序弹响 1·2·3·5·6 五个音',
    icon: '🐰',
    accentColor: 'purple',
    voiceIntro: '第四关！五音动物园大寻宝，从朵朵兔到小考拉！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，朵朵兔 Do！', lyric: '1 Do' },
      { stringNum: 10, finger: 'tuo', voiceHint: '第 10 弦，小天鹅 Re！', lyric: '2 Re' },
      { stringNum: 9, finger: 'mo', voiceHint: '第 9 弦，小猫咪 Mi！', lyric: '3 Mi' },
      { stringNum: 8, finger: 'tuo', voiceHint: '第 8 弦，绿小蛇 Sol！', lyric: '5 Sol' },
      { stringNum: 7, finger: 'gou', voiceHint: '第 7 弦，小考拉 La！', lyric: '6 La' },
    ],
  },
];

export const SONG_CHALLENGE_LEVELS: readonly GameLevel[] = [
  {
    id: 'song-twinkle-star',
    order: 5,
    title: '小星星',
    subtitle: '弹出一闪一闪亮晶晶',
    icon: '⭐',
    accentColor: 'amber',
    voiceIntro: '小曲目！我们来弹一闪一闪亮晶晶吧！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，一！', lyric: '一' },
      { stringNum: 11, finger: 'mo', voiceHint: '第 11 弦，闪！', lyric: '闪' },
      { stringNum: 8, finger: 'tuo', voiceHint: '第 8 弦绿小蛇，一！', lyric: '一' },
      { stringNum: 8, finger: 'mo', voiceHint: '第 8 弦绿小蛇，闪！', lyric: '闪' },
      { stringNum: 7, finger: 'tuo', voiceHint: '第 7 弦小考拉，亮！', lyric: '亮' },
      { stringNum: 7, finger: 'mo', voiceHint: '第 7 弦小考拉，晶！', lyric: '晶' },
      { stringNum: 8, finger: 'tuo', voiceHint: '第 8 弦绿小蛇，晶！', lyric: '晶' },
    ],
  },
  {
    id: 'song-two-tigers',
    order: 6,
    title: '两只老虎',
    subtitle: '欢快的 1·2·3·1 小旋律',
    icon: '🐯',
    accentColor: 'rose',
    voiceIntro: '小曲目！我们来弹两只老虎！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，两！', lyric: '两' },
      { stringNum: 10, finger: 'tuo', voiceHint: '第 10 弦，只！', lyric: '只' },
      { stringNum: 9, finger: 'mo', voiceHint: '第 9 弦，老！', lyric: '老' },
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，虎！', lyric: '虎' },
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，两！', lyric: '两' },
      { stringNum: 10, finger: 'tuo', voiceHint: '第 10 弦，只！', lyric: '只' },
      { stringNum: 9, finger: 'mo', voiceHint: '第 9 弦，老！', lyric: '老' },
      { stringNum: 11, finger: 'tuo', voiceHint: '第 11 弦，虎！', lyric: '虎' },
    ],
  },
  {
    id: 'song-jasmine',
    order: 7,
    title: '茉莉花',
    subtitle: '好一朵美丽的茉莉花',
    icon: '🌸',
    accentColor: 'emerald',
    voiceIntro: '小曲目！一起来弹好听的茉莉花！',
    defaultZoom: 'focus',
    steps: [
      { stringNum: 9, finger: 'mo', voiceHint: '第 9 弦，好！', lyric: '好' },
      { stringNum: 9, finger: 'tuo', voiceHint: '第 9 弦，一！', lyric: '一' },
      { stringNum: 8, finger: 'tuo', voiceHint: '第 8 弦绿小蛇，朵！', lyric: '朵' },
      { stringNum: 7, finger: 'tuo', voiceHint: '第 7 弦，美！', lyric: '美' },
      { stringNum: 6, finger: 'tuo', voiceHint: '第 6 弦高音朵朵兔，丽！', lyric: '丽' },
      { stringNum: 6, finger: 'mo', voiceHint: '第 6 弦，的！', lyric: '的' },
      { stringNum: 7, finger: 'tuo', voiceHint: '第 7 弦，茉！', lyric: '茉' },
      { stringNum: 8, finger: 'tuo', voiceHint: '第 8 弦绿小蛇，莉花！', lyric: '莉花' },
    ],
  },
];

export const ALL_GAME_LEVELS: readonly GameLevel[] = [
  ...BUILTIN_GAME_LEVELS,
  ...SONG_CHALLENGE_LEVELS,
];

export function getGameLevelById(id: string): GameLevel | undefined {
  return ALL_GAME_LEVELS.find((lvl) => lvl.id === id);
}

export function formatStepVoicePrompt(step: GameStep): string {
  const str = getGuzhengString(step.stringNum);
  const fingerMeta = FINGERING_META[step.finger];
  if (!str) {
    return step.voiceHint;
  }
  return step.voiceHint || `${fingerMeta.chant}，第${str.num}弦，${str.animalName}`;
}

/**
 * State machine driving a single children's string-finding or song-playing level.
 */
export class GameSession {
  private readonly level: GameLevel;
  private readonly matcher: PitchMatcher;
  private stepIndex = 0;
  private starsEarned = 0;
  private completed = false;

  constructor(level: GameLevel, matcherOptions?: Omit<PitchMatcherOptions, 'targetStringNum'>) {
    if (level.steps.length === 0) {
      throw new Error(`GameLevel ${level.id} must have at least one step`);
    }
    this.level = level;
    const first = level.steps[0]!;
    this.matcher = new PitchMatcher({
      ...matcherOptions,
      targetStringNum: first.stringNum,
    });
  }

  updateMatcherOptions(options: Partial<Omit<PitchMatcherOptions, 'targetStringNum'>>): void {
    this.matcher.updateOptions(options);
  }

  getState(): GameSessionState {
    const currentStep = this.completed ? null : (this.level.steps[this.stepIndex] ?? null);
    const currentString = currentStep ? (getGuzhengString(currentStep.stringNum) ?? null) : null;
    return {
      level: this.level,
      stepIndex: this.stepIndex,
      totalSteps: this.level.steps.length,
      starsEarned: this.starsEarned,
      completed: this.completed,
      currentStep,
      currentString,
    };
  }

  reset(): void {
    this.stepIndex = 0;
    this.starsEarned = 0;
    this.completed = false;
    const first = this.level.steps[0]!;
    this.matcher.setTarget(first.stringNum, { clearLock: true });
  }

  /**
   * Lets a child/parent skip a note if a physical string is broken or severely out of tune.
   */
  skipCurrentStep(): GameHitResult {
    if (this.completed) {
      return { matched: false, completed: true, starsEarned: this.starsEarned };
    }
    const nextIdx = this.stepIndex + 1;
    if (nextIdx >= this.level.steps.length) {
      this.completed = true;
      this.matcher.reset();
      return {
        matched: true,
        completed: true,
        starsEarned: this.starsEarned,
      };
    }
    this.stepIndex = nextIdx;
    const nextStep = this.level.steps[nextIdx]!;
    this.matcher.setTarget(nextStep.stringNum, { clearLock: true });
    return {
      matched: true,
      completed: false,
      starsEarned: this.starsEarned,
    };
  }

  submitStringHit(stringNum: number): GameHitResult {
    if (this.completed) {
      return { matched: false, completed: true, starsEarned: this.starsEarned };
    }
    const currentStep = this.level.steps[this.stepIndex];
    if (!currentStep || currentStep.stringNum !== stringNum) {
      return { matched: false, completed: false, starsEarned: this.starsEarned };
    }
    return this.advance();
  }

  processPitchFrame(frame: PitchFrame): GameHitResult {
    if (this.completed) {
      return { matched: false, completed: true, starsEarned: this.starsEarned };
    }
    const matchResult = this.matcher.processFrame(frame);
    if (!matchResult.confirmed) {
      return {
        matched: false,
        completed: false,
        starsEarned: this.starsEarned,
        matchResult,
      };
    }
    const res = this.advance();
    return { ...res, matchResult };
  }

  private advance(): GameHitResult {
    this.starsEarned += 1;
    const nextIdx = this.stepIndex + 1;
    if (nextIdx >= this.level.steps.length) {
      this.completed = true;
      this.matcher.reset();
      return {
        matched: true,
        completed: true,
        starsEarned: this.starsEarned,
      };
    }

    this.stepIndex = nextIdx;
    const nextStep = this.level.steps[nextIdx]!;
    this.matcher.setTarget(nextStep.stringNum);
    return {
      matched: true,
      completed: false,
      starsEarned: this.starsEarned,
    };
  }
}
