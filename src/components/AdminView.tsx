import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type {
  AdminRole,
  CommunityPost,
  SystemMaintenanceConfig,
} from '../types';
import { formatUiError } from '../utils/apiClient';

interface AdminViewProps {
  isPrimaryAdmin: boolean;
  adminEmail: string;
  maintenanceConfig: SystemMaintenanceConfig;
  allPosts: CommunityPost[];
  adminRoles: AdminRole[];
  onSaveMaintenance: (
    next: Omit<SystemMaintenanceConfig, 'id' | 'updatedBy' | 'updatedAt'>
  ) => Promise<void>;
  onUpdatePost: (
    post: CommunityPost,
    updates: {
      title?: string;
      subject?: string;
      description?: string;
      visibility?: 'public' | 'hidden';
    }
  ) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onOpenPostPreview: (post: CommunityPost) => void;
  onGrantAdmin: (uid: string, email: string) => Promise<void>;
  onRevokeAdmin: (uid: string) => Promise<void>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  isPrimaryAdmin,
  adminEmail,
  maintenanceConfig,
  allPosts,
  adminRoles,
  onSaveMaintenance,
  onUpdatePost,
  onDeletePost,
  onOpenPostPreview,
  onGrantAdmin,
  onRevokeAdmin,
}) => {
  const [globalMaintenance, setGlobalMaintenance] = useState(
    maintenanceConfig.globalMaintenance
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    maintenanceConfig.maintenanceMessage
  );
  const [disableAiQuiz, setDisableAiQuiz] = useState(
    maintenanceConfig.disableAiQuiz
  );
  const [disableLocalCreate, setDisableLocalCreate] = useState(
    maintenanceConfig.disableLocalCreate
  );
  const [disableCommunity, setDisableCommunity] = useState(
    maintenanceConfig.disableCommunity
  );
  const [disableStudy, setDisableStudy] = useState(
    maintenanceConfig.disableStudy
  );

  // Keep form synced when Firestore snapshot updates
  React.useEffect(() => {
    setGlobalMaintenance(maintenanceConfig.globalMaintenance);
    setMaintenanceMessage(maintenanceConfig.maintenanceMessage);
    setDisableAiQuiz(maintenanceConfig.disableAiQuiz);
    setDisableLocalCreate(maintenanceConfig.disableLocalCreate);
    setDisableCommunity(maintenanceConfig.disableCommunity);
    setDisableStudy(maintenanceConfig.disableStudy);
  }, [maintenanceConfig]);

  const [savingMaint, setSavingMaint] = useState(false);
  const [maintNotice, setMaintNotice] = useState<string | null>(null);
  const [maintError, setMaintError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [visFilter, setVisFilter] = useState<'all' | 'public' | 'hidden'>('all');
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPosts.filter((p) => {
      if (visFilter !== 'all' && p.visibility !== visFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q)
      );
    });
  }, [allPosts, search, visFilter]);

  const publicCount = allPosts.filter((p) => p.visibility === 'public').length;
  const hiddenCount = allPosts.filter((p) => p.visibility === 'hidden').length;
  const activeLocksCount = [
    globalMaintenance,
    disableAiQuiz,
    disableLocalCreate,
    disableCommunity,
    disableStudy,
  ].filter(Boolean).length;

  const handleSaveMaintenance = async () => {
    setSavingMaint(true);
    setMaintNotice(null);
    setMaintError(null);
    try {
      await onSaveMaintenance({
        globalMaintenance,
        maintenanceMessage,
        disableAiQuiz,
        disableLocalCreate,
        disableCommunity,
        disableStudy,
      });
      setMaintNotice('점검 설정이 실시간으로 반영되었습니다.');
    } catch (err: unknown) {
      setMaintError(formatUiError(err, '점검 설정을 저장하지 못했습니다.'));
    } finally {
      setSavingMaint(false);
    }
  };

  const handleToggleVisibility = async (post: CommunityPost) => {
    setBusyPostId(post.id);
    setPostError(null);
    try {
      await onUpdatePost(post, {
        visibility: post.visibility === 'public' ? 'hidden' : 'public',
      });
    } catch (err: unknown) {
      setPostError(formatUiError(err, '게시물 공개 상태를 변경하지 못했습니다.'));
    } finally {
      setBusyPostId(null);
    }
  };

  const handleDelete = async (postId: string) => {
    setBusyPostId(postId);
    setPostError(null);
    try {
      await onDeletePost(postId);
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setPostError(formatUiError(err, '게시물을 삭제하지 못했습니다.'));
    } finally {
      setBusyPostId(null);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
    setAddingAdmin(true);
    setAdminError(null);
    try {
      await onGrantAdmin(newAdminUid.trim(), newAdminEmail.trim());
      setNewAdminUid('');
      setNewAdminEmail('');
    } catch (err: unknown) {
      setAdminError(formatUiError(err, '관리자 등록에 실패했습니다.'));
    } finally {
      setAddingAdmin(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            관리자 페이지
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            승인된 관리자({adminEmail}) 전용 공간입니다. 서비스 점검 표시 및 커뮤니티 게시물을 관리합니다.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          <span>활성 점검 {activeLocksCount}개</span>
          <span aria-hidden="true">·</span>
          <span>커뮤니티 공개 {publicCount}건</span>
          <span aria-hidden="true">·</span>
          <span>숨김 {hiddenCount}건</span>
        </div>
      </div>

      {/* Section 1: Maintenance Switches */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                서비스 점검 표시 &amp; 기능 제한 설정
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                점검 체크를 켜고 저장하면 일반 사용자의 해당 기능 이용이 즉시 차단됩니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingMaint}
            onClick={() => void handleSaveMaintenance()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold min-h-[42px] whitespace-nowrap self-start sm:self-auto"
          >
            {savingMaint ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            점검 설정 저장하기
          </button>
        </div>

        {maintNotice && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {maintNotice}
          </div>
        )}

        {maintError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {maintError}
          </div>
        )}

        {/* Global Maintenance Toggle */}
        <label
          className={`flex items-start justify-between gap-4 rounded-xl border p-4 cursor-pointer transition-colors ${
            globalMaintenance
              ? 'border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
          }`}
        >
          <div className="space-y-1">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
              전체 사이트 점검 모드 ({globalMaintenance ? '점검 중 · 전체 차단' : '정상 운영'})
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400 block">
              활성화하면 관리자를 제외한 모든 사용자에게 점검 안내 화면이 표시되고 앱 전체 기능을 이용할 수 없습니다.
            </span>
          </div>
          <input
            type="checkbox"
            checked={globalMaintenance}
            onChange={(e) => setGlobalMaintenance(e.target.checked)}
            className="mt-1 h-5 w-5 rounded border-slate-300 text-red-600 focus:ring-red-600 shrink-0"
          />
        </label>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            점검 안내 문구 (일반 사용자에게 표시)
          </label>
          <input
            type="text"
            value={maintenanceMessage}
            onChange={(e) => setMaintenanceMessage(e.target.value)}
            maxLength={300}
            placeholder="예: 시스템 안정화 점검 중입니다. 잠시 후 다시 이용해 주세요."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Per-Feature Maintenance Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {(
            [
              {
                key: 'ai',
                checked: disableAiQuiz,
                onChange: setDisableAiQuiz,
                title: 'AI 사진·오답 문제 생성 점검',
                desc: '사진 업로드 및 오답 AI 출제·AI 분석 기능을 일시 중단합니다.',
              },
              {
                key: 'local',
                checked: disableLocalCreate,
                onChange: setDisableLocalCreate,
                title: '직접·텍스트로 만들기 점검',
                desc: '텍스트 자동 빈칸 및 사진 글자 추출 기능 이용을 중단합니다.',
              },
              {
                key: 'community',
                checked: disableCommunity,
                onChange: setDisableCommunity,
                title: '커뮤니티 기능 점검',
                desc: '커뮤니티 열람 및 테스트 게시 기능을 일시 중단합니다.',
              },
              {
                key: 'study',
                checked: disableStudy,
                onChange: setDisableStudy,
                title: '학습·테스트 풀기 점검',
                desc: '암기 모드 및 실전 테스트 응시 기능을 일시 중단합니다.',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                item.checked
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
              }`}
            >
              <div className="space-y-0.5">
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                  {item.title}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {item.desc}
                </span>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600 shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Section 2: Community Moderation */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              커뮤니티 게시물 관리 ({filteredPosts.length}건)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              부적절하거나 중복된 게시물을 숨김 처리하거나 즉시 삭제할 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="제목, 작성자, 과목 검색..."
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'public', label: '공개 중' },
                  { id: 'hidden', label: '숨김됨' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVisFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                    visFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {postError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {postError}
          </div>
        )}

        {filteredPosts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            관리할 커뮤니티 게시물이 없습니다.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPosts.map((post) => {
              const isBusy = busyPostId === post.id;
              const isHidden = post.visibility === 'hidden';
              const isConfirming = confirmDeleteId === post.id;

              return (
                <div
                  key={post.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span
                        className={`font-semibold ${
                          isHidden
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isHidden ? '숨김 처리됨' : '공개 중'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {post.subject}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{post.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {post.itemCount}문항 / {post.totalBlanks}빈칸
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {post.title}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenPostPreview(post)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      내용 보기
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleVisibility(post)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                    >
                      {isHidden ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-600" />
                          공개 전환
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                          숨기기
                        </>
                      )}
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(post.id)}
                          className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          삭제 확인
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(post.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        삭제
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Admin Access List */}
      {isPrimaryAdmin && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                관리자 권한 계정
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                기본 최고 관리자({adminEmail}) 외에 운영 권한을 부여할 사용자 UID를 관리합니다.
              </p>
            </div>
          </div>

          {adminError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2 text-xs text-red-700 dark:text-red-300">
              {adminError}
            </div>
          )}

          <form onSubmit={(e) => void handleGrantAdmin(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              placeholder="사용자 UID 입력"
              className="sm:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="email"
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="관리자 메모용 이메일"
              className="sm:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={addingAdmin || !newAdminUid.trim() || !newAdminEmail.trim()}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              권한 부여
            </button>
          </form>

          {adminRoles.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-1">
              {adminRoles.map((role) => (
                <div key={role.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {role.email}
                    </span>
                    <span className="text-slate-400 ml-2 font-mono-nums">{role.id}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRevokeAdmin(role.id)}
                    className="text-red-600 dark:text-red-400 hover:underline font-medium whitespace-nowrap"
                  >
                    권한 해제
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
