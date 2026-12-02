import React, { useEffect, useState } from 'react';
import { Check, Globe, Loader2, Trash2, Wrench, X } from 'lucide-react';
import type { BlankTest, CommunityPost } from '../types';

interface ShareModalProps {
  test: BlankTest | null;
  existingPost?: CommunityPost | null;
  communityDisabled?: boolean;
  maintenanceMessage?: string;
  onClose: () => void;
  onPublishToCommunity: (test: BlankTest, description: string) => Promise<string>;
  onUnpublishFromCommunity: (postId: string, sourceTestId?: string) => Promise<void>;
  onGoToCommunity: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  test,
  existingPost,
  communityDisabled = false,
  maintenanceMessage,
  onClose,
  onPublishToCommunity,
  onUnpublishFromCommunity,
  onGoToCommunity,
}) => {
  const [description, setDescription] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [publishedSuccess, setPublishedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!test) return;
    setDescription(existingPost?.description || '');
    setPublishedSuccess(false);
    setError(null);
  }, [test, existingPost?.description]);

  if (!test) return null;

  const isAlreadyPublished = Boolean(test.communityPostId || existingPost);
  const activePostId = existingPost?.id || test.communityPostId;
  const isExam = test.items.every((it) => it.questionType && it.questionType !== 'blank');

  const formatError = (err: unknown, fallback: string) => {
    if (!(err instanceof Error)) return fallback;
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed?.error) {
        return `권한 또는 저장 오류: ${parsed.error}`;
      }
    } catch {
      // plain string error
    }
    return err.message || fallback;
  };

  const handlePublish = async () => {
    setPublishing(true);
    setError(null);
    try {
      await onPublishToCommunity(test, description);
      setPublishedSuccess(true);
    } catch (err: unknown) {
      setError(formatError(err, '커뮤니티에 게시하지 못했습니다.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!activePostId) return;
    setUnpublishing(true);
    setError(null);
    try {
      await onUnpublishFromCommunity(activePostId, test.id);
      onClose();
    } catch (err: unknown) {
      setError(formatError(err, '커뮤니티에서 내리지 못했습니다.'));
    } finally {
      setUnpublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              커뮤니티에 테스트 올리기
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
              {test.subject} · {isExam ? `실전 ${test.items.length}문항` : `빈칸 ${test.totalBlanks}개`} · {test.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          외부 링크 없이 블랭크노트 커뮤니티 게시판에 바로 올라갑니다. 다른 사용자들이 즉시 풀어보고 본인 보관함으로 가져갈 수 있습니다.
        </p>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            한 줄 소개 (선택 · 최대 300자)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="예: 중간고사 대비 핵심 개념과 헷갈리기 쉬운 선지 위주로 정리했습니다."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
          />
          <div className="text-right text-[11px] text-slate-400 tabular-nums">
            {description.length} / 300
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {communityDisabled && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
            <Wrench className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {maintenanceMessage || '커뮤니티 게시판이 현재 점검 중이어서 새 게시·수정이 일시 제한되어 있습니다.'}
            </span>
          </div>
        )}

        {publishedSuccess ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              <Check className="w-4 h-4 shrink-0" />
              커뮤니티에 성공적으로 올라갔습니다!
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 min-h-[44px]"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToCommunity();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-sm font-semibold min-h-[44px]"
              >
                <Globe className="w-4 h-4" />
                커뮤니티 보러 가기
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={publishing || unpublishing || communityDisabled}
              onClick={() => void handlePublish()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold min-h-[44px]"
            >
              {publishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  게시 중...
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4" />
                  {communityDisabled
                    ? '커뮤니티 점검 중'
                    : isAlreadyPublished
                    ? '최신 내용으로 커뮤니티 업데이트'
                    : '커뮤니티에 바로 올리기'}
                </>
              )}
            </button>

            {isAlreadyPublished && activePostId && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={publishing || unpublishing}
                  onClick={() => void handleUnpublish()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 py-2.5 text-xs font-medium min-h-[42px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {unpublishing ? '내리는 중...' : '커뮤니티에서 내리기'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToCommunity();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 py-2.5 text-xs font-medium min-h-[42px]"
                >
                  커뮤니티에서 보기
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
