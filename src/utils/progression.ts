import type { StudyTierId } from '../types';

export type StudyTierGroup =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'grandmaster'
  | 'challenger';

export interface TierDefinition {
  id: StudyTierId;
  group: StudyTierGroup;
  groupLabel: string;
  division: '3' | '2' | '1' | '';
  label: string;
  minSp: number;
  textClass: string;
  surfaceClass: string;
  accentBarClass: string;
}

const BRONZE_STYLE = {
  group: 'bronze' as const,
  groupLabel: '브론즈',
  textClass: 'text-amber-700 dark:text-amber-300',
  surfaceClass: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70',
  accentBarClass: 'bg-amber-600 dark:bg-amber-500',
};

const SILVER_STYLE = {
  group: 'silver' as const,
  groupLabel: '실버',
  textClass: 'text-slate-700 dark:text-slate-200',
  surfaceClass: 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700',
  accentBarClass: 'bg-slate-500 dark:bg-slate-400',
};

const GOLD_STYLE = {
  group: 'gold' as const,
  groupLabel: '골드',
  textClass: 'text-yellow-700 dark:text-yellow-300',
  surfaceClass: 'bg-yellow-50 dark:bg-yellow-950/40 border-yellow-300 dark:border-yellow-700/70',
  accentBarClass: 'bg-yellow-500 dark:bg-yellow-400',
};

const PLATINUM_STYLE = {
  group: 'platinum' as const,
  groupLabel: '플래티넘',
  textClass: 'text-teal-700 dark:text-teal-300',
  surfaceClass: 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800/70',
  accentBarClass: 'bg-teal-600 dark:bg-teal-400',
};

const DIAMOND_STYLE = {
  group: 'diamond' as const,
  groupLabel: '다이아몬드',
  textClass: 'text-sky-700 dark:text-sky-300',
  surfaceClass: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70',
  accentBarClass: 'bg-sky-600 dark:bg-sky-400',
};

const MASTER_STYLE = {
  group: 'master' as const,
  groupLabel: '마스터',
  textClass: 'text-indigo-700 dark:text-indigo-300',
  surfaceClass: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800/70',
  accentBarClass: 'bg-indigo-600 dark:bg-indigo-400',
};

const GRANDMASTER_STYLE = {
  group: 'grandmaster' as const,
  groupLabel: '그랜드마스터',
  textClass: 'text-rose-700 dark:text-rose-300',
  surfaceClass: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70',
  accentBarClass: 'bg-rose-600 dark:bg-rose-500',
};

const CHALLENGER_STYLE = {
  group: 'challenger' as const,
  groupLabel: '챌린저',
  textClass: 'text-violet-700 dark:text-violet-300',
  surfaceClass: 'bg-violet-50 dark:bg-violet-950/40 border-violet-300 dark:border-violet-700/80',
  accentBarClass: 'bg-violet-600 dark:bg-violet-400',
};

export const STUDY_TIERS: TierDefinition[] = [
  { id: 'bronze_3', division: '3', label: '브론즈 3', minSp: 0, ...BRONZE_STYLE },
  { id: 'bronze_2', division: '2', label: '브론즈 2', minSp: 65, ...BRONZE_STYLE },
  { id: 'bronze_1', division: '1', label: '브론즈 1', minSp: 130, ...BRONZE_STYLE },
  { id: 'silver_3', division: '3', label: '실버 3', minSp: 200, ...SILVER_STYLE },
  { id: 'silver_2', division: '2', label: '실버 2', minSp: 330, ...SILVER_STYLE },
  { id: 'silver_1', division: '1', label: '실버 1', minSp: 460, ...SILVER_STYLE },
  { id: 'gold_3', division: '3', label: '골드 3', minSp: 600, ...GOLD_STYLE },
  { id: 'gold_2', division: '2', label: '골드 2', minSp: 830, ...GOLD_STYLE },
  { id: 'gold_1', division: '1', label: '골드 1', minSp: 1060, ...GOLD_STYLE },
  { id: 'platinum_3', division: '3', label: '플래티넘 3', minSp: 1300, ...PLATINUM_STYLE },
  { id: 'platinum_2', division: '2', label: '플래티넘 2', minSp: 1700, ...PLATINUM_STYLE },
  { id: 'platinum_1', division: '1', label: '플래티넘 1', minSp: 2100, ...PLATINUM_STYLE },
  { id: 'diamond_3', division: '3', label: '다이아몬드 3', minSp: 2500, ...DIAMOND_STYLE },
  { id: 'diamond_2', division: '2', label: '다이아몬드 2', minSp: 3150, ...DIAMOND_STYLE },
  { id: 'diamond_1', division: '1', label: '다이아몬드 1', minSp: 3800, ...DIAMOND_STYLE },
  { id: 'master', division: '', label: '마스터', minSp: 4500, ...MASTER_STYLE },
  { id: 'grandmaster', division: '', label: '그랜드마스터', minSp: 7000, ...GRANDMASTER_STYLE },
  { id: 'challenger', division: '', label: '챌린저', minSp: 10000, ...CHALLENGER_STYLE },
];

const LEGACY_TIER_MAP: Record<string, StudyTierId> = {
  bronze: 'bronze_3',
  silver: 'silver_3',
  gold: 'gold_3',
  platinum: 'platinum_3',
  diamond: 'diamond_3',
};

export function normalizeTierId(tierId: string | undefined | null): StudyTierId {
  if (!tierId) return 'bronze_3';
  const mapped = LEGACY_TIER_MAP[tierId] || tierId;
  return STUDY_TIERS.some((t) => t.id === mapped) ? (mapped as StudyTierId) : 'bronze_3';
}

export function xpRequiredForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.min(500, Math.floor(level)));
  return 100 + (safeLevel - 1) * 50;
}

export function calculateLevelProgress(rawXp: number): {
  xp: number;
  level: number;
  currentLevelXp: number;
  nextLevelRequiredXp: number;
  progressPercent: number;
} {
  const xp = Math.max(0, Math.min(10_000_000, Math.floor(rawXp || 0)));
  let level = 1;
  let remaining = xp;

  while (level < 500) {
    const needed = xpRequiredForNextLevel(level);
    if (remaining < needed) {
      return {
        xp,
        level,
        currentLevelXp: remaining,
        nextLevelRequiredXp: needed,
        progressPercent: Math.min(100, Math.round((remaining / needed) * 100)),
      };
    }
    remaining -= needed;
    level += 1;
  }

  return {
    xp,
    level: 500,
    currentLevelXp: remaining,
    nextLevelRequiredXp: xpRequiredForNextLevel(500),
    progressPercent: 100,
  };
}

export function getTierDefinition(tierId: string): TierDefinition {
  const normalized = normalizeTierId(tierId);
  return STUDY_TIERS.find((t) => t.id === normalized) || STUDY_TIERS[0];
}

export function calculateTierProgress(rawSp: number): {
  sp: number;
  tier: StudyTierId;
  definition: TierDefinition;
  nextTier: TierDefinition | null;
  spIntoTier: number;
  spNeededForNext: number;
  progressPercent: number;
} {
  const sp = Math.max(0, Math.min(10_000_000, Math.floor(rawSp || 0)));
  let idx = 0;
  for (let i = STUDY_TIERS.length - 1; i >= 0; i -= 1) {
    if (sp >= STUDY_TIERS[i].minSp) {
      idx = i;
      break;
    }
  }
  const current = STUDY_TIERS[idx];
  const next = idx < STUDY_TIERS.length - 1 ? STUDY_TIERS[idx + 1] : null;
  if (!next) {
    return {
      sp,
      tier: current.id,
      definition: current,
      nextTier: null,
      spIntoTier: sp - current.minSp,
      spNeededForNext: 0,
      progressPercent: 100,
    };
  }
  const span = Math.max(1, next.minSp - current.minSp);
  const into = Math.max(0, sp - current.minSp);
  return {
    sp,
    tier: current.id,
    definition: current,
    nextTier: next,
    spIntoTier: into,
    spNeededForNext: Math.max(0, next.minSp - sp),
    progressPercent: Math.min(100, Math.round((into / span) * 100)),
  };
}

export function buildFriendCode(uid: string): string {
  let h1 = 2166136261;
  let h2 = 3735928559;
  for (let i = 0; i < uid.length; i += 1) {
    const ch = uid.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 2246822519);
  }
  const part1 = (h1 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  const part2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  return `BN${part1}${part2}`.replace(/[^A-Z0-9]/g, '0').slice(0, 10);
}

export function generateBattleInviteCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function computeStudyReward(params: {
  mode: 'memorize' | 'test' | 'wrong_review';
  totalBlanks: number;
  correctCount: number;
  accuracy: number;
}): { xp: number; sp: number } {
  const blanks = Math.max(0, params.totalBlanks);
  const correct = Math.max(0, params.correctCount);
  const acc = Math.max(0, Math.min(100, params.accuracy));

  if (params.mode === 'test') {
    const xp = Math.min(120, 35 + Math.round(acc * 0.4) + Math.min(30, blanks));
    const sp = Math.min(90, 20 + Math.round(acc * 0.35) + Math.min(20, correct));
    return { xp, sp };
  }
  if (params.mode === 'wrong_review') {
    const xp = Math.min(90, 25 + Math.min(40, blanks * 2));
    const sp = Math.min(60, 15 + Math.min(30, correct * 2));
    return { xp, sp };
  }
  const xp = Math.min(80, 25 + Math.min(35, blanks * 2));
  const sp = Math.min(45, 15 + Math.min(25, blanks));
  return { xp, sp };
}

export function computeBattleReward(outcome: 'win' | 'draw' | 'loss'): {
  xp: number;
  sp: number;
} {
  if (outcome === 'win') return { xp: 120, sp: 90 };
  if (outcome === 'draw') return { xp: 70, sp: 50 };
  return { xp: 45, sp: 25 };
}
