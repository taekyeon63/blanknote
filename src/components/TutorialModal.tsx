import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Eye,
  MessageSquare,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';

interface TutorialModalProps {
  open: boolean;
  isAdmin?: boolean;
  onClose: () => void;
  onComplete: () => Promise<void> | void;
}

const STEPS = [
  {
    icon: Sparkles,
    title: '사진·본문으로 빈칸·실전 문제 만들기',
    subtitle: '무료 모드와 AI 출제(10코인)를 상황에 맞게 골라 쓰세요',
    points: [
      '사진 자동 출제·직접 텍스트·오답 복습 출제는 코인 없이 무료로 무제한 이용할 수 있습니다.',
      'AI 빈칸·시험 출제는 문맥과 핵심 개념을 정밀 분석해 출제하며, 1회 성공 시 10코인이 사용됩니다.',
      '문항이 만들어진 뒤에도 단어를 클릭하거나 [대괄호]를 옮겨 빈칸 위치·정답을 언제든 직접 고칠 수 있습니다.',
    ],
  },
  {
    icon: Eye,
    title: '초성 힌트 ON/OFF로 기억력 훈련',
    subtitle: '암기·테스트·오답 복습 어디서든 초성 힌트를 끄고 켤 수 있어요',
    points: [
      '처음 외울 때는 초성 힌트 ON으로 가볍게 떠올리고, 실전 점검 때는 OFF로 완전히 가린 채 풀어보세요.',
      '빈칸 테스트, 서술형 문항, 오답 노트 집중 복습 화면 상단에서 버튼 한 번으로 즉시 전환됩니다.',
    ],
  },
  {
    icon: Coins,
    title: '미션당 하루 1회 +5코인 자동 적립',
    subtitle: '4가지 미션을 매일 한 번씩 완료하면 하루 최대 20코인까지 쌓입니다',
    points: [
      '빈칸·시험 테스트 만들기: 오늘 첫 노트를 저장하면 +5코인 (하루 1회)',
      '질문하고 답변받기: 내가 올린 질문에 다른 사람이나 관리자가 답하면 +5코인 (하루 1회)',
      '질문에 답변하기: 다른 학습자의 질문에 답변하면 +5코인 (하루 1회)',
      '테스트·오답 복습 완료: 시험이나 오답 집중 복습 세션을 끝내면 +5코인 (하루 1회)',
    ],
  },
  {
    icon: MessageSquare,
    title: '커뮤니티 · 친구 대결 · 리더보드',
    subtitle: '혼자 공부에 그치지 않고 XP 레벨·SP 등급·친구 대결로 실력을 겨뤄보세요',
    points: [
      '공부하고 테스트를 풀 때마다 경험치(XP)로 레벨업하고, Study Point(SP)를 쌓아 브론즈부터 챌린저 등급까지 올릴 수 있습니다.',
      '대결·랭킹 탭에서 내 친구 코드를 공유해 친구를 추가하고, 같은 문제로 1:1 퀴즈 대결을 펼칠 수 있습니다.',
      '이벤트 탭에서 진행 중인 학습 챌린지와 공지사항을 확인해 보세요.',
    ],
  },
  {
    icon: Smartphone,
    title: 'PC와 모바일 실시간 자동 동기화',
    subtitle: '언제 어디서나 같은 계정으로 이어서 공부하세요',
    points: [
      '상단 계정 메뉴의 "모바일 동기화 및 앱 설치"에서 휴대폰 홈 화면에 앱처럼 추가할 수 있습니다.',
      '만든 노트, 오답 기록, 보유 코인과 레벨·SP 기록이 모든 기기에 실시간으로 저장됩니다.',
    ],
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  isAdmin = false,
  onClose,
  onComplete,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const current = STEPS[stepIdx];
  const Icon = current.icon;
  const isLast = stepIdx === STEPS.length - 1;

  const handleFinish = async () => {
    await onComplete();
    setStepIdx(0);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="블랭크노트 사용 가이드"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
            블랭크노트 시작 가이드 · {stepIdx + 1} / {STEPS.length}
          </span>
          <button
            type="button"
            onClick={() => void handleFinish()}
            aria-label="튜토리얼 닫기"
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {current.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {current.subtitle}
              </p>
            </div>
          </div>

          <ul className="space-y-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-4">
            {current.points.map((pt, i) => (
              <li
                key={i}
                className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
              >
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>

          {stepIdx === 2 && isAdmin && (
            <p className="text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl px-3.5 py-2.5">
              관리자 계정으로 로그인되어 있어 코인 차감 없이 무제한으로 AI 빈칸·시험 출제가 가능합니다.
            </p>
          )}

          <div className="flex items-center justify-center gap-2 pt-1">
            {STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`${idx + 1}단계로 이동`}
                onClick={() => setStepIdx(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIdx
                    ? 'w-6 bg-blue-600 dark:bg-blue-400'
                    : 'w-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => void handleFinish()}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1.5"
          >
            다시 보지 않고 시작하기
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                이전
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold min-h-[38px]"
              >
                다음
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleFinish()}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 text-xs font-semibold min-h-[38px]"
              >
                블랭크노트 시작하기
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
