import React, { useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import type { BlankItem, BlankTest } from '../types';
import { formatUiError } from '../utils/apiClient';
import { attachLocalDistractorOptions } from '../utils/localBlankGenerator';
import {
  AddBlankItemButton,
  BlankPositionEditor,
  createEmptyBlankItem,
} from './BlankPositionEditor';

interface TestEditorModalProps {
  test: BlankTest | null;
  onClose: () => void;
  onSave: (
    testId: string,
    updates: { title: string; subject: string; items: BlankItem[] }
  ) => Promise<void>;
}

export const TestEditorModal: React.FC<TestEditorModalProps> = ({
  test,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(test?.title || '');
  const [subject, setSubject] = useState(test?.subject || '');
  const [items, setItems] = useState<BlankItem[]>(test?.items || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!test) return null;

  const totalBlanks = items.reduce((acc, it) => acc + it.blanks.length, 0);

  const handleSave = async () => {
    setError(null);
    const validItems = items.filter((it) => it.blanks.length > 0);
    if (validItems.length === 0) {
      setError('빈칸 또는 정답이 1개 이상 지정된 문항이 최소 1개 필요합니다.');
      return;
    }

    setSaving(true);
    try {
      const normalized = attachLocalDistractorOptions(
        validItems.map((it, idx) => ({
          ...it,
          id: it.id || `item_${idx + 1}`,
        }))
      );
      await onSave(test.id, {
        title: title.trim() || test.title,
        subject: subject.trim() || test.subject,
        items: normalized,
      });
      onClose();
    } catch (err: unknown) {
      setError(formatUiError(err, '수정 사항을 저장하지 못했습니다. 다시 시도해 주세요.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              빈칸 위치 · 문항 전체 수정
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {items.length}문항 · 총 빈칸 {totalBlanks}개 — 단어를 클릭하거나 [괄호]를 옮겨 빈칸 위치를 수정하세요.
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                테스트 제목
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={110}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                과목
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={50}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-semibold"
              />
            </div>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => (
              <BlankPositionEditor
                key={item.id}
                item={item}
                itemIndex={idx}
                canDelete={items.length > 1}
                onChange={(updated) =>
                  setItems((prev) => prev.map((it, i) => (i === idx ? updated : it)))
                }
                onDelete={() =>
                  setItems((prev) => prev.filter((_, i) => i !== idx))
                }
              />
            ))}
          </div>

          {items.length < 80 && (
            <AddBlankItemButton
              onAdd={() =>
                setItems((prev) => [...prev, createEmptyBlankItem(prev.length + 1)])
              }
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 min-h-[42px]"
          >
            취소
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            변경사항 저장하기
          </button>
        </div>
      </div>
    </div>
  );
};
