import React, { useMemo, useState } from 'react';
import { MousePointerClick, Pencil, Plus, Trash2 } from 'lucide-react';
import type { BlankEntry, BlankItem } from '../types';
import { getChosungHint } from '../utils/koreanNormalize';
import {
  itemToBracketText,
  parseBracketSyntaxToItem,
  splitWordForBlank,
} from '../utils/localBlankGenerator';

interface BlankPositionEditorProps {
  item: BlankItem;
  itemIndex: number;
  onChange: (updated: BlankItem) => void;
  onDelete?: () => void;
  canDelete?: boolean;
}

interface EditorSegment {
  type: 'text' | 'blank';
  raw: string;
  blankIndex?: number;
  blank?: BlankEntry;
}

function parseSegments(item: BlankItem): EditorSegment[] {
  const parts = item.textWithBlanks.split(/(\{\{\d+\}\})/g);
  const segs: EditorSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    const match = part.match(/^\{\{(\d+)\}\}$/);
    if (match) {
      const idx = Number(match[1]);
      const blank = item.blanks.find((b) => b.index === idx);
      if (blank) {
        segs.push({ type: 'blank', raw: part, blankIndex: idx, blank });
        continue;
      }
    }
    segs.push({ type: 'text', raw: part });
  }
  return segs;
}

function reindexItemBlanks(
  segments: EditorSegment[],
  id: string
): BlankItem {
  const newBlanks: BlankEntry[] = [];
  let textWithBlanks = '';
  let nextIdx = 0;

  for (const seg of segments) {
    if (seg.type === 'blank' && seg.blank) {
      textWithBlanks += `{{${nextIdx}}}`;
      newBlanks.push({
        ...seg.blank,
        index: nextIdx,
      });
      nextIdx += 1;
    } else {
      textWithBlanks += seg.raw;
    }
  }

  return {
    id,
    textWithBlanks: textWithBlanks.slice(0, 1200),
    blanks: newBlanks.slice(0, 20),
  };
}

export const BlankPositionEditor: React.FC<BlankPositionEditorProps> = ({
  item,
  itemIndex,
  onChange,
  onDelete,
  canDelete = true,
}) => {
  const isExam = Boolean(item.questionType && item.questionType !== 'blank');
  const [editTab, setEditTab] = useState<'click' | 'bracket'>('click');
  const [bracketDraft, setBracketDraft] = useState(() => itemToBracketText(item));

  const segments = useMemo(() => parseSegments(item), [item]);

  const handleToggleOffBlank = (blankIndex: number) => {
    if (item.blanks.length <= 1) {
      // Allow removing even the last blank in click mode only if there are words,
      // or gently keep at least 1? Let's allow toggling freely during editing,
      // and validator on save checks >= 1 blank!
    }
    const nextSegs = segments.map((seg) => {
      if (seg.type === 'blank' && seg.blankIndex === blankIndex && seg.blank) {
        return { type: 'text' as const, raw: seg.blank.answer };
      }
      return seg;
    });
    const nextItem = reindexItemBlanks(nextSegs, item.id);
    setBracketDraft(itemToBracketText(nextItem));
    onChange(nextItem);
  };

  const handleTurnTokenIntoBlank = (
    segIdx: number,
    tokenStart: number,
    tokenStr: string
  ) => {
    if (item.blanks.length >= 20) return;
    const parts = splitWordForBlank(tokenStr);
    const targetCore = parts.core.trim();
    if (!targetCore) return;

    const seg = segments[segIdx];
    if (!seg || seg.type !== 'text') return;

    const beforeToken = seg.raw.slice(0, tokenStart) + parts.prefix;
    const afterToken = parts.suffix + seg.raw.slice(tokenStart + tokenStr.length);

    const newBlank: BlankEntry = {
      index: item.blanks.length,
      answer: targetCore.slice(0, 180),
      hint: getChosungHint(targetCore),
      options: [targetCore.slice(0, 180)],
      explanation: '',
    };

    const nextSegs: EditorSegment[] = [];
    segments.forEach((s, i) => {
      if (i !== segIdx) {
        nextSegs.push(s);
      } else {
        if (beforeToken) nextSegs.push({ type: 'text', raw: beforeToken });
        nextSegs.push({ type: 'blank', raw: '{{new}}', blank: newBlank });
        if (afterToken) nextSegs.push({ type: 'text', raw: afterToken });
      }
    });

    const nextItem = reindexItemBlanks(nextSegs, item.id);
    setBracketDraft(itemToBracketText(nextItem));
    onChange(nextItem);
  };

  const handleApplyBracketDraft = (val: string) => {
    setBracketDraft(val);
    const parsed = parseBracketSyntaxToItem(val, item.id, item);
    onChange(parsed);
  };

  const handleUpdateBlankField = (
    blankIdx: number,
    field: 'answer' | 'hint' | 'explanation',
    value: string
  ) => {
    const nextItem: BlankItem = {
      ...item,
      blanks: item.blanks.map((b, i) =>
        i === blankIdx
          ? {
              ...b,
              [field]: value,
              ...(field === 'answer' && !b.hint ? { hint: getChosungHint(value) } : {}),
            }
          : b
      ),
    };
    setBracketDraft(itemToBracketText(nextItem));
    onChange(nextItem);
  };

  if (isExam) {
    const firstBlank = item.blanks[0] || {
      index: 0,
      answer: '',
      hint: '',
      options: [],
      explanation: '',
    };

    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
            문항 {String(itemIndex + 1).padStart(2, '0')} ·{' '}
            {item.questionType === 'multiple_choice'
              ? '5지선다 객관식'
              : item.questionType === 'ox'
              ? 'O/X 진위 판별'
              : '단답·서술형'}
          </span>
          {canDelete && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="문항 삭제"
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            제시문 / &lt;보기&gt; (선택)
          </label>
          <textarea
            rows={2}
            value={item.passage || ''}
            onChange={(e) =>
              onChange({
                ...item,
                passage: e.target.value.slice(0, 1200) || undefined,
              })
            }
            placeholder="필요 시 지문이나 <보기> 내용을 입력하세요"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            문제 질문
          </label>
          <textarea
            rows={2}
            value={item.textWithBlanks}
            onChange={(e) =>
              onChange({
                ...item,
                textWithBlanks: e.target.value.slice(0, 1200),
              })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-medium"
          />
        </div>

        {firstBlank.options && firstBlank.options.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              선택지
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {firstBlank.options.map((opt, oIdx) => (
                <input
                  key={`${item.id}_opt_${oIdx}`}
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const nextOpts = firstBlank.options.map((o, idx) =>
                      idx === oIdx ? e.target.value.slice(0, 180) : o
                    );
                    onChange({
                      ...item,
                      blanks: [{ ...firstBlank, options: nextOpts }],
                    });
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="text-xs font-medium text-slate-500">정답</label>
            <input
              type="text"
              value={firstBlank.answer}
              onChange={(e) => handleUpdateBlankField(0, 'answer', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500">해설 / 힌트</label>
            <input
              type="text"
              value={firstBlank.explanation || firstBlank.hint}
              onChange={(e) => handleUpdateBlankField(0, 'explanation', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
            문항 {String(itemIndex + 1).padStart(2, '0')}
          </span>
          <span className="text-slate-400">·</span>
          <span
            className={`tabular-nums font-medium ${
              item.blanks.length === 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            빈칸 {item.blanks.length}개
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setEditTab('click');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                editTab === 'click'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MousePointerClick className="w-3 h-3" />
              클릭으로 빈칸 위치 지정
            </button>
            <button
              type="button"
              onClick={() => {
                setBracketDraft(itemToBracketText(item));
                setEditTab('bracket');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                editTab === 'bracket'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Pencil className="w-3 h-3" />
              문장·[괄호] 직접 수정
            </button>
          </div>

          {canDelete && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="문항 삭제"
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {editTab === 'click' ? (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            일반 단어를 누르면 빈칸으로 바뀌고, 파란색 빈칸을 누르면 원래 단어로 돌아갑니다.
          </p>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 text-sm sm:text-[15px] leading-loose text-slate-900 dark:text-slate-100">
            {segments.map((seg, segIdx) => {
              if (seg.type === 'blank' && seg.blank && typeof seg.blankIndex === 'number') {
                return (
                  <button
                    key={`${item.id}_seg_${segIdx}_b${seg.blankIndex}`}
                    type="button"
                    onClick={() => handleToggleOffBlank(seg.blankIndex!)}
                    title="클릭하여 빈칸 해제"
                    className="inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-lg bg-blue-600 text-white font-semibold text-xs sm:text-sm hover:bg-red-600 transition-colors align-baseline"
                  >
                    <span>{seg.blank.answer}</span>
                    <span className="opacity-80 text-[11px]">×</span>
                  </button>
                );
              }

              // Render text segment split into whitespace and clickable words
              const pieces = seg.raw.split(/(\s+)/);
              let runningOffset = 0;

              return (
                <React.Fragment key={`${item.id}_seg_${segIdx}`}>
                  {pieces.map((piece, pIdx) => {
                    const offset = runningOffset;
                    runningOffset += piece.length;
                    if (!piece || /^\s+$/.test(piece)) {
                      return <span key={pIdx}>{piece}</span>;
                    }
                    const split = splitWordForBlank(piece);
                    if (!split.core) {
                      return <span key={pIdx}>{piece}</span>;
                    }
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => handleTurnTokenIntoBlank(segIdx, offset, piece)}
                        title={`'${split.core}' 부분을 빈칸으로 만들기`}
                        className="inline rounded px-0.5 hover:bg-blue-100 dark:hover:bg-blue-950/70 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                      >
                        {piece}
                      </button>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            빈칸으로 뚫을 단어를 <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">[대괄호]</code>로 감싸거나 문장 오타를 수정하세요. 예: [광합성]은 [엽록체]에서 일어난다.
          </p>
          <textarea
            rows={3}
            value={bracketDraft}
            onChange={(e) => handleApplyBracketDraft(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      )}

      {item.blanks.length === 0 ? (
        <p className="text-xs text-red-600 dark:text-red-400 font-medium">
          이 문항에 빈칸이 0개입니다. 위 문장에서 단어를 클릭하거나 [정답] 괄호로 빈칸을 1개 이상 지정해 주세요.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {item.blanks.map((b, bIdx) => (
            <div
              key={`${item.id}_blank_${b.index}`}
              className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  빈칸 #{b.index + 1} 정답
                </span>
                <input
                  type="text"
                  value={b.answer}
                  onChange={(e) => handleUpdateBlankField(bIdx, 'answer', e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  힌트
                </span>
                <input
                  type="text"
                  value={b.hint}
                  onChange={(e) => handleUpdateBlankField(bIdx, 'hint', e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export function createEmptyBlankItem(nextNumber: number): BlankItem {
  return parseBracketSyntaxToItem(
    '[핵심 단어]를 입력하고 위 버튼으로 빈칸 위치를 조절하세요.',
    `item_${Date.now()}_${nextNumber}`
  );
}

export const AddBlankItemButton: React.FC<{ onAdd: () => void }> = ({ onAdd }) => (
  <button
    type="button"
    onClick={onAdd}
    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 py-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 transition-colors"
  >
    <Plus className="w-4 h-4" />
    새 빈칸 문항 추가하기
  </button>
);
