export interface BlankEntry {
  index: number;
  answer: string;
  hint: string;
  options: string[];
  explanation: string;
}

export type ItemQuestionType = 'blank' | 'multiple_choice' | 'short_answer' | 'ox';

export type QuizStyle = 'blank' | 'exam';

export type ExamFormatPreset = 'mixed' | 'multiple_choice' | 'short_answer' | 'ox';

export interface BlankItem {
  id: string;
  questionType?: ItemQuestionType;
  passage?: string;
  textWithBlanks: string;
  blanks: BlankEntry[];
}

export interface BlankTest {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  sourcePageCount: number;
  totalBlanks: number;
  bestScore: number;
  attemptCount: number;
  shareId?: string;
  communityPostId?: string;
  items: BlankItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WrongNote {
  id: string;
  ownerId: string;
  testId: string;
  testTitle: string;
  subject: string;
  contextText: string;
  correctAnswer: string;
  lastUserAnswer: string;
  explanation: string;
  wrongCount: number;
  correctStreak: number;
  status: 'active' | 'mastered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyLog {
  id: string;
  ownerId: string;
  dateKey: string;
  testId: string;
  testTitle: string;
  subject: string;
  mode: 'memorize' | 'test' | 'wrong_review';
  durationSeconds: number;
  totalBlanks: number;
  correctCount: number;
  accuracy: number;
  createdAt?: unknown;
}

export interface SharedTest {
  id: string;
  ownerId: string;
  sourceTestId: string;
  authorName: string;
  title: string;
  subject: string;
  totalBlanks: number;
  items: BlankItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityPost {
  id: string;
  ownerId: string;
  sourceTestId: string;
  authorName: string;
  title: string;
  subject: string;
  description: string;
  quizStyle: QuizStyle;
  totalBlanks: number;
  itemCount: number;
  visibility: 'public' | 'hidden';
  items: BlankItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type QnaCategory = 'study' | 'question' | 'suggestion' | 'bug';

export type QnaQuestionStatus = 'open' | 'resolved';

export interface QnaQuestion {
  id: string;
  ownerId: string;
  authorName: string;
  category: QnaCategory;
  subject: string;
  title: string;
  body: string;
  status: QnaQuestionStatus;
  visibility: 'public' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QnaAnswer {
  id: string;
  questionId: string;
  ownerId: string;
  authorName: string;
  isAdminReply: boolean;
  body: string;
  visibility: 'public' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SystemMaintenanceConfig {
  id: 'maintenance';
  globalMaintenance: boolean;
  maintenanceMessage: string;
  disableAiQuiz: boolean;
  disableLocalCreate: boolean;
  disableCommunity: boolean;
  disableStudy: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface AdminRole {
  id: string;
  email: string;
  grantedBy: string;
  createdAt?: unknown;
}

export interface AiInsight {
  id: string;
  ownerId: string;
  dateKey: string;
  summaryFeedback: string;
  strengths: string[];
  focusAreas: string[];
  recommendedMinutes: number;
  recommendedBlanks: number;
  routineTip: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AccountStatus = 'active' | 'restricted' | 'suspended';

export interface UserAccount {
  id: string;
  ownerId: string;
  displayName: string;
  email: string;
  coins: number;
  accountStatus: AccountStatus;
  tutorialCompleted: boolean;
  lastTxId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MissionKey =
  | 'create_test'
  | 'answer_qna'
  | 'receive_qna_answer'
  | 'complete_study';

export type CoinTransactionType = 'mission' | 'ai_spend' | 'admin_adjust';

export interface CoinTransaction {
  id: string;
  ownerId: string;
  actorId: string;
  type: CoinTransactionType;
  missionKey: MissionKey | 'ai_quiz' | 'admin_adjust';
  refId: string;
  dateKey?: string;
  amount: number;
  description: string;
  createdAt?: unknown;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  dailyGoalMinutes: number;
  dailyGoalBlanks: number;
  streakDays: number;
  lastStudyDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SyncMetadataState {
  isSynced: boolean;
  hasPendingWrites: boolean;
  fromCache: boolean;
  lastSyncedAt: number | null;
}

export type StudyTierId =
  | 'bronze_3'
  | 'bronze_2'
  | 'bronze_1'
  | 'silver_3'
  | 'silver_2'
  | 'silver_1'
  | 'gold_3'
  | 'gold_2'
  | 'gold_1'
  | 'platinum_3'
  | 'platinum_2'
  | 'platinum_1'
  | 'diamond_3'
  | 'diamond_2'
  | 'diamond_1'
  | 'master'
  | 'grandmaster'
  | 'challenger'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond';

export interface LearnerProfile {
  id: string;
  ownerId: string;
  displayName: string;
  friendCode: string;
  xp: number;
  level: number;
  sp: number;
  tier: StudyTierId;
  battleWins: number;
  battleLosses: number;
  battlePlayed: number;
  totalStudiedBlanks: number;
  testsCreated: number;
  visibility: 'public' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendConnection {
  id: string;
  ownerId: string;
  friendUid: string;
  friendCode: string;
  displayName: string;
  createdAt?: unknown;
}

export type EventCategory = 'notice' | 'challenge' | 'reward' | 'battle';

export interface AppEvent {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  category: EventCategory;
  summary: string;
  content: string;
  rewardText: string;
  startDate: string;
  endDate: string;
  pinned: boolean;
  visibility: 'public' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FriendBattleStatus = 'waiting' | 'in_progress' | 'completed';

export interface FriendBattle {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  visibility: 'public' | 'hidden';
  creatorId: string;
  creatorName: string;
  creatorLevel: number;
  creatorTier: StudyTierId;
  opponentId: string;
  opponentName: string;
  opponentLevel: number;
  opponentTier: StudyTierId | '';
  targetFriendId: string;
  testTitle: string;
  subject: string;
  questionCount: number;
  items: BlankItem[];
  status: FriendBattleStatus;
  creatorSubmitted: boolean;
  creatorScore: number;
  creatorCorrect: number;
  creatorDurationSec: number;
  opponentSubmitted: boolean;
  opponentScore: number;
  opponentCorrect: number;
  opponentDurationSec: number;
  winnerId: string;
  creatorRewardClaimed: boolean;
  opponentRewardClaimed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView =
  | 'dashboard'
  | 'create'
  | 'library'
  | 'wrong-notes'
  | 'community'
  | 'arena'
  | 'events'
  | 'sync'
  | 'study'
  | 'admin';

export type QuizDifficulty = 'easy' | 'medium' | 'hard' | 'extreme';
