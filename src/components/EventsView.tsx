import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Eye,
  EyeOff,
  Gift,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Swords,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type { AppEvent, EventCategory } from '../types';
import { getLocalDateKey } from '../utils/koreanNormalize';

interface EventsViewProps {
  events: AppEvent[];
  allEvents: AppEvent[];
  isAdmin: boolean;
  onCreateEvent: (params: {
    title: string;
    category: EventCategory;
    summary: string;
    content: string;
    rewardText: string;
    startDate: string;
    endDate: string;
    pinned: boolean;
    visibility: 'public' | 'hidden';
  }) => Promise<string>;
  onUpdateEvent: (
    eventId: string,
    updates: Partial<{
      title: string;
      category: EventCategory;
      summary: string;
      content: string;
      rewardText: string;
      startDate: string;
      endDate: string;
      pinned: boolean;
      visibility: 'public' | 'hidden';
    }>
  ) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
}

type EventTimeStatus = 'ongoing' | 'upcoming' | 'ended';

function getEventTimeStatus(ev: Pick<AppEvent, 'startDate' | 'endDate'>, today: string): EventTimeStatus {
  if (today < ev.startDate) return 'upcoming';
  if (today > ev.endDate) return 'ended';
  return 'ongoing';
}

function getCategoryMeta(cat: EventCategory) {
  switch (cat) {
    case 'challenge':
      return { label: '챌린지', Icon: Trophy, accent: 'text-indigo-600 dark:text-indigo-400' };
    case 'reward':
      return { label: '보상 이벤트', Icon: Gift, accent: 'text-amber-600 dark:text-amber-400' };
    case 'battle':
      return { label: '대결 이벤트', Icon: Swords, accent: 'text-teal-600 dark:text-teal-400' };
    default:
      return { label: '공지', Icon: Megaphone, accent: 'text-stone-700 dark:text-stone-300' };
  }
}

function getTimeStatusLabel(status: EventTimeStatus): { label: string; cls: string } {
  if (status === 'ongoing') {
    return { label: '진행 중', cls: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (status === 'upcoming') {
    return { label: '예정', cls: 'text-sky-700 dark:text-sky-400' };
  }
  return { label: '종료', cls: 'text-stone-500 dark:text-stone-400' };
}

export const EventsView: React.FC<EventsViewProps> = ({
  events,
  allEvents,
  isAdmin,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
}) => {
  const today = getLocalDateKey();
  const visibleEvents = isAdmin ? allEvents : events;

  const [statusFilter, setStatusFilter] = useState<'all' | EventTimeStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EventCategory>('all');
  const [selectedEvent, setSelectedEvent] = useState<AppEvent | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('challenge');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [rewardText, setRewardText] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [pinned, setPinned] = useState(true);
  const [visibility, setVisibility] = useState<'public' | 'hidden'>('public');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const openCreateModal = () => {
    const plus7 = new Date();
    plus7.setDate(plus7.getDate() + 7);
    setEditingId(null);
    setTitle('');
    setCategory('challenge');
    setSummary('');
    setContent('');
    setRewardText('');
    setStartDate(today);
    setEndDate(getLocalDateKey(plus7));
    setPinned(true);
    setVisibility('public');
    setFormError(null);
    setComposerOpen(true);
  };

  const openEditModal = (ev: AppEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setCategory(ev.category);
    setSummary(ev.summary);
    setContent(ev.content);
    setRewardText(ev.rewardText);
    setStartDate(ev.startDate);
    setEndDate(ev.endDate);
    setPinned(ev.pinned);
    setVisibility(ev.visibility);
    setFormError(null);
    setComposerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !summary.trim() || !content.trim()) {
      setFormError('제목, 한 줄 요약, 상세 내용을 모두 입력해 주세요.');
      return;
    }
    if (endDate < startDate) {
      setFormError('종료일은 시작일과 같거나 이후여야 합니다.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await onUpdateEvent(editingId, {
          title,
          category,
          summary,
          content,
          rewardText,
          startDate,
          endDate,
          pinned,
          visibility,
        });
      } else {
        await onCreateEvent({
          title,
          category,
          summary,
          content,
          rewardText,
          startDate,
          endDate,
          pinned,
          visibility,
        });
      }
      setComposerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '이벤트 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return visibleEvents.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && getEventTimeStatus(ev, today) !== statusFilter) return false;
      return true;
    });
  }, [visibleEvents, categoryFilter, statusFilter, today]);

  const featuredEvent = useMemo(() => {
    const ongoingPinned = visibleEvents.find(
      (ev) => ev.visibility === 'public' && ev.pinned && getEventTimeStatus(ev, today) === 'ongoing'
    );
    if (ongoingPinned) return ongoingPinned;
    return visibleEvents.find(
      (ev) => ev.visibility === 'public' && getEventTimeStatus(ev, today) === 'ongoing'
    );
  }, [visibleEvents, today]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            이벤트 · 공지
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            진행 중인 학습 챌린지, 대결 이벤트, 운영 공지를 확인하세요.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            새 이벤트 올리기
          </button>
        )}
      </div>

      {featuredEvent && (
        <section
          onClick={() => setSelectedEvent(featuredEvent)}
          className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-gradient-to-br from-indigo-50/90 via-white to-amber-50/40 dark:from-indigo-950/40 dark:via-stone-900 dark:to-stone-900 p-5 sm:p-6 cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Pin className="w-3.5 h-3.5" />
              주요 이벤트
            </span>
            <span aria-hidden="true">·</span>
            <span>{getCategoryMeta(featuredEvent.category).label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-nums">
              {featuredEvent.startDate} ~ {featuredEvent.endDate}
            </span>
          </div>
          <h2 className="mt-2 text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
            {featuredEvent.title}
          </h2>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-300 line-clamp-2">
            {featuredEvent.summary}
          </p>
          {featuredEvent.rewardText && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Gift className="w-3.5 h-3.5" />
              혜택: {featuredEvent.rewardText}
            </p>
          )}
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'all', label: '전체' },
              { id: 'ongoing', label: '진행 중' },
              { id: 'upcoming', label: '예정' },
              { id: 'ended', label: '종료' },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'all', label: '모든 분류' },
              { id: 'challenge', label: '챌린지' },
              { id: 'reward', label: '보상' },
              { id: 'battle', label: '대결' },
              { id: 'notice', label: '공지' },
            ] as const
          ).map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-10 text-center">
          <Megaphone className="w-8 h-8 mx-auto text-stone-400 dark:text-stone-500" />
          <p className="mt-3 text-sm font-semibold text-stone-800 dark:text-stone-200">
            등록된 이벤트가 없습니다
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {isAdmin
              ? '상단의 "새 이벤트 올리기" 버튼을 눌러 공지나 챌린지를 등록해 보세요.'
              : '새로운 학습 이벤트가 등록되면 이곳에서 바로 확인할 수 있습니다.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((ev) => {
            const catMeta = getCategoryMeta(ev.category);
            const timeStatus = getEventTimeStatus(ev, today);
            const timeMeta = getTimeStatusLabel(timeStatus);
            const CatIcon = catMeta.Icon;

            return (
              <article
                key={ev.id}
                className={`rounded-xl border bg-white dark:bg-stone-900 p-5 flex flex-col justify-between transition-colors ${
                  ev.visibility === 'hidden'
                    ? 'border-stone-300 dark:border-stone-700 opacity-75'
                    : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400">
                      <CatIcon className={`w-3.5 h-3.5 ${catMeta.accent}`} />
                      <span className="font-semibold text-stone-700 dark:text-stone-200">
                        {catMeta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${timeMeta.cls}`}>{timeMeta.label}</span>
                      {ev.pinned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-indigo-600 dark:text-indigo-400 font-semibold">고정됨</span>
                        </>
                      )}
                      {ev.visibility === 'hidden' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">비공개</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="mt-2.5 text-left w-full group cursor-pointer"
                  >
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {ev.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 line-clamp-2">
                      {ev.summary}
                    </p>
                  </button>

                  {ev.rewardText && (
                    <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{ev.rewardText}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5 font-mono-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    {ev.startDate} ~ {ev.endDate}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(ev)}
                      className="px-2.5 py-1 rounded-md font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      상세 보기
                    </button>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          title="이벤트 수정"
                          className="p-1.5 rounded-md text-stone-500 hover:text-indigo-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateEvent(ev.id, {
                              visibility: ev.visibility === 'public' ? 'hidden' : 'public',
                            })
                          }
                          title={ev.visibility === 'public' ? '숨기기' : '공개하기'}
                          className="p-1.5 rounded-md text-stone-500 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          {ev.visibility === 'public' ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {confirmDeleteId === ev.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteEvent(ev.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded-md bg-rose-600 text-white font-semibold cursor-pointer"
                          >
                            삭제 확인
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ev.id)}
                            title="이벤트 삭제"
                            className="p-1.5 rounded-md text-stone-400 hover:text-rose-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Event Detail Modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 max-h-[88vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {getCategoryMeta(selectedEvent.category).label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">
                    {selectedEvent.startDate} ~ {selectedEvent.endDate}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedEvent.authorName}</span>
                </div>
                <h2 className="mt-1.5 text-xl font-bold text-stone-900 dark:text-stone-100">
                  {selectedEvent.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedEvent.rewardText && (
              <div className="mt-4 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <Gift className="w-4 h-4 shrink-0" />
                <span>참여 보상: {selectedEvent.rewardText}</span>
              </div>
            )}

            <p className="mt-4 text-sm font-medium text-stone-700 dark:text-stone-200">
              {selectedEvent.summary}
            </p>
            <div className="mt-4 pt-4 border-t border-stone-200 dark:border-stone-800 text-sm text-stone-700 dark:text-stone-300 whitespace-pre-wrap leading-relaxed">
              {selectedEvent.content}
            </div>
          </div>
        </div>
      )}

      {/* Admin Event Composer Modal */}
      {composerOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60"
          onClick={() => !saving && setComposerOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 max-h-[90vh] overflow-y-auto shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                {editingId ? '이벤트 수정' : '새 이벤트 등록'}
              </h2>
              <button
                type="button"
                onClick={() => !saving && setComposerOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  분류
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                >
                  <option value="challenge">챌린지</option>
                  <option value="reward">보상 이벤트</option>
                  <option value="battle">대결 이벤트</option>
                  <option value="notice">공지사항</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  공개 설정
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'hidden')}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                >
                  <option value="public">전체 공개</option>
                  <option value="hidden">비공개 (임시 저장)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                이벤트 제목
              </label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 주말 퀴즈 대결 XP 2배 챌린지"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                한 줄 요약
              </label>
              <input
                type="text"
                maxLength={240}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="카드 목록에 노출될 핵심 안내를 입력하세요."
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  시작일
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  종료일
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                보상 안내 (선택)
              </label>
              <input
                type="text"
                maxLength={160}
                value={rewardText}
                onChange={(e) => setRewardText(e.target.value)}
                placeholder="예: 골드 등급 달성 시 +20 코인 지급"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                상세 내용
              </label>
              <textarea
                rows={5}
                maxLength={4000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="참여 방법, 기간, 보상 지급 조건 등을 자세히 적어 주세요."
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="rounded border-stone-300 dark:border-stone-700 text-indigo-600"
              />
              이벤트 상단에 주요 공지로 고정하기
            </label>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? '저장 중...' : editingId ? '수정 저장' : '이벤트 등록'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
