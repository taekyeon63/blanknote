import type {
  BlankEntry,
  BlankItem,
  ExamFormatPreset,
  QuizDifficulty,
  QuizStyle,
  WrongNote,
} from '../types';
import { getChosungHint } from './koreanNormalize';

const KOREAN_STOPWORDS = new Set([
  '그리고',
  '하지만',
  '그러나',
  '따라서',
  '또한',
  '또는',
  '즉',
  '및',
  '경우',
  '때문',
  '통해',
  '위해',
  '대한',
  '관한',
  '있는',
  '없는',
  '하는',
  '되는',
  '같은',
  '여러',
  '모든',
  '이것',
  '그것',
  '저것',
  '여기',
  '거기',
  '무엇',
  '어떤',
  '각각',
  '매우',
  '가장',
  '더욱',
  '다시',
  '항상',
  '주로',
  '보통',
  '서로',
  '함께',
  '사이',
  '중심',
  '과정',
  '특징',
  '내용',
  '방법',
  '결과',
  '이유',
  '다음',
  '아래',
  '그림',
  '자료',
]);

// Longer particles ordered first so e.g. '에서' matches before '서' or '에'
const KOREAN_PARTICLES = [
  '으로부터',
  '로부터',
  '에서는',
  '에서도',
  '으로는',
  '으로도',
  '에게는',
  '에게서',
  '이라고',
  '이라고는',
  '이라는',
  '한다',
  '된다',
  '이다',
  '했다',
  '됐다',
  '하며',
  '하고',
  '이며',
  '이고',
  '에서',
  '으로',
  '에게',
  '까지',
  '부터',
  '처럼',
  '만큼',
  '보다',
  '마저',
  '조차',
  '이나',
  '에는',
  '에도',
  '은',
  '는',
  '이',
  '가',
  '을',
  '를',
  '의',
  '에',
  '로',
  '와',
  '과',
  '도',
  '만',
  '야',
];

const FALLBACK_CONCEPT_POOL = [
  '핵심 원리',
  '상호 작용',
  '구성 요소',
  '에너지 전환',
  '구조적 특징',
  '촉진 작용',
  '억제 기전',
  '균형 유지',
];

const CONTRAST_PAIRS: Array<[string, string]> = [
  ['증가', '감소'],
  ['상승', '하강'],
  ['높아', '낮아'],
  ['높다', '낮다'],
  ['높은', '낮은'],
  ['촉진', '억제'],
  ['흡수', '방출'],
  ['유입', '유출'],
  ['생성', '분해'],
  ['산화', '환원'],
  ['수축', '이완'],
  ['비례', '반비례'],
  ['동화', '이화'],
  ['안정', '불안정'],
  ['필수', '선택'],
  ['옳다', '틀리다'],
];

const SUBJECT_KEYWORDS: Array<{ subject: string; keywords: string[] }> = [
  {
    subject: '생명과학',
    keywords: ['세포', '엽록체', '광합성', '신경', '시냅스', '뉴런', '유전자', 'DNA', 'ATP', '효소', '호르몬', '면역'],
  },
  {
    subject: '화학',
    keywords: ['몰', '원자', '분자', '이온', '산화', '환원', '엔탈피', '결합', '산성', '염기', '주기율표'],
  },
  {
    subject: '물리학',
    keywords: ['가속도', '운동량', '전류', '전압', '자기장', '파동', '굴절', '일률', '열역학', '역학적'],
  },
  {
    subject: '지구과학',
    keywords: ['판구조', '마그마', '퇴적암', '화성암', '기단', '전선', '태풍', '해류', '적색편이', '은하'],
  },
  {
    subject: '한국사',
    keywords: ['고조선', '삼국', '고려', '조선', '개항', '임진왜란', '갑오개혁', '독립', '임시정부', '왕조'],
  },
  {
    subject: '영어',
    keywords: ['grammar', 'clause', 'relative', 'verb', 'subject', 'noun', 'adjective', 'reading'],
  },
  {
    subject: '국어',
    keywords: ['화자', '운율', '비유', '서술자', '품사', '음운', '문맥', '주제', '표현법'],
  },
  {
    subject: '수학',
    keywords: ['미분', '적분', '함수', '방정식', '확률', '수열', '벡터', '행렬', '극한'],
  },
  {
    subject: '사회·탐구',
    keywords: ['헌법', '기본권', '수요', '공급', '시장', '민주주의', '사회화', '계층', '환율'],
  },
];

export interface SplitTokenParts {
  prefix: string;
  core: string;
  suffix: string;
}

export function splitWordForBlank(token: string): SplitTokenParts {
  const prefixMatch = token.match(/^([("'\[【〈《「『*•\-]+)/);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  let rest = token.slice(prefix.length);

  const punctMatch = rest.match(/([.,!?;:)"'\]】〉》」』]+)$/);
  let suffix = punctMatch ? punctMatch[1] : '';
  if (punctMatch) {
    rest = rest.slice(0, rest.length - punctMatch[1].length);
  }

  // Strip common trailing Korean particle if core remains >= 2 chars
  if (/[가-힣]/.test(rest) && rest.length >= 3) {
    for (const p of KOREAN_PARTICLES) {
      if (rest.endsWith(p) && rest.length - p.length >= 2) {
        suffix = p + suffix;
        rest = rest.slice(0, rest.length - p.length);
        break;
      }
    }
  }

  return {
    prefix,
    core: rest,
    suffix,
  };
}

export function itemToBracketText(item: BlankItem): string {
  return item.textWithBlanks.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
    const b = item.blanks.find((x) => x.index === Number(numStr));
    return `[${b?.answer || '빈칸'}]`;
  });
}

export function parseBracketSyntaxToItem(
  bracketText: string,
  id: string,
  prevItem?: BlankItem
): BlankItem {
  const blanks: BlankEntry[] = [];
  let idx = 0;

  const textWithBlanks = bracketText.replace(/\[([^\[\]\n]+?)\]/g, (_, rawAnswer: string) => {
    const cleanAnswer = rawAnswer.trim().slice(0, 180) || '빈칸';
    const existing =
      prevItem?.blanks.find((b) => b.answer.trim() === cleanAnswer) || prevItem?.blanks[idx];

    blanks.push({
      index: idx,
      answer: cleanAnswer,
      hint:
        existing && existing.answer.trim() === cleanAnswer && existing.hint
          ? existing.hint
          : getChosungHint(cleanAnswer),
      options: existing?.options && existing.options.length > 0 ? existing.options : [cleanAnswer],
      explanation:
        existing && existing.answer.trim() === cleanAnswer ? existing.explanation || '' : '',
    });

    const placeholder = `{{${idx}}}`;
    idx += 1;
    return placeholder;
  });

  return {
    id,
    textWithBlanks: textWithBlanks.trim().slice(0, 1200) || '문항',
    blanks: blanks.slice(0, 20),
  };
}

export function attachLocalDistractorOptions(items: BlankItem[]): BlankItem[] {
  const answerPool = Array.from(
    new Set(
      items
        .flatMap((it) => it.blanks.map((b) => b.answer.trim()))
        .filter((a) => a.length >= 1)
    )
  );

  return items.map((item) => {
    if (item.questionType && item.questionType !== 'blank') {
      return item;
    }
    return {
      ...item,
      blanks: item.blanks.map((blank) => {
        const target = blank.answer.trim();
        const existingDistinct = (blank.options || []).filter((o) => o && o.trim() !== target);
        const distractors = [...existingDistinct, ...answerPool.filter((cand) => cand !== target)];
        const picked: string[] = [];
        for (const cand of distractors) {
          if (picked.length >= 3) break;
          if (!picked.includes(cand)) picked.push(cand);
        }
        for (const fb of FALLBACK_CONCEPT_POOL) {
          if (picked.length >= 3) break;
          if (fb !== target && !picked.includes(fb)) {
            picked.push(fb);
          }
        }
        const options = [target, ...picked].sort((a, b) => a.localeCompare(b, 'ko'));
        return {
          ...blank,
          options,
        };
      }),
    };
  });
}

interface CandidateSpan {
  start: number;
  end: number;
  answer: string;
  score: number;
}

function splitTextIntoStudySentences(rawText: string): string[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^[\s•*\-·]+/, '').trim())
    .filter((line) => line.length >= 6 && /[가-힣A-Za-z0-9]/.test(line));

  const sentences: string[] = [];

  for (const line of lines) {
    if (line.length <= 220) {
      sentences.push(line);
      continue;
    }

    const parts = line
      .split(/(?<=[.!?다])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6 && /[가-힣A-Za-z0-9]/.test(s));

    let buffer = '';
    for (const part of parts) {
      if (!buffer) {
        buffer = part;
      } else if (buffer.length + part.length + 1 <= 200) {
        buffer = `${buffer} ${part}`;
      } else {
        sentences.push(buffer);
        buffer = part;
      }
    }
    if (buffer) sentences.push(buffer);
  }

  return sentences.slice(0, 60);
}

function findCandidateSpans(sentence: string): CandidateSpan[] {
  const candidates: CandidateSpan[] = [];
  const tokenRegex = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(sentence)) !== null) {
    const rawToken = match[0];
    const parts = splitWordForBlank(rawToken);
    const core = parts.core.trim();
    if (core.length < 2) continue;
    if (!/[가-힣A-Za-z0-9]/.test(core)) continue;
    if (KOREAN_STOPWORDS.has(core)) continue;
    if (/^\d+$/.test(core) && core.length === 1) continue;

    let score = 1;
    if (parts.prefix.includes('(') || parts.suffix.includes(')') || parts.prefix.includes("'")) {
      score += 4;
    }
    if (/[A-Za-z]{2,}/.test(core) || /\d/.test(core)) {
      score += 3;
    }
    if (core.length >= 3 && /[가-힣]/.test(core)) {
      score += 2;
    }
    if (core.length >= 5) {
      score += 1;
    }

    const start = match.index + parts.prefix.length;
    const end = start + parts.core.length;
    if (end > start) {
      candidates.push({ start, end, answer: core, score });
    }
  }

  return candidates;
}

export function inferTitleAndSubjectFromText(
  rawText: string,
  fallbackTitle: string,
  fallbackSubject: string
): { title: string; subject: string } {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[\[\]]/g, '').replace(/^[\s•*\-·#]+/, '').trim())
    .filter((l) => l.length >= 2 && /[가-힣A-Za-z0-9]/.test(l));

  const firstMeaningful = lines[0] || '';
  const cleanTitle = firstMeaningful
    ? `${firstMeaningful.slice(0, 28)}${firstMeaningful.length > 28 ? '…' : ''}`
    : fallbackTitle;

  const lower = rawText.toLowerCase();
  let detectedSubject = '';
  let bestHits = 0;

  for (const entry of SUBJECT_KEYWORDS) {
    const hits = entry.keywords.reduce(
      (acc, kw) => (lower.includes(kw.toLowerCase()) ? acc + 1 : acc),
      0
    );
    if (hits > bestHits) {
      bestHits = hits;
      detectedSubject = entry.subject;
    }
  }

  return {
    title: cleanTitle,
    subject: detectedSubject || fallbackSubject,
  };
}

export function generateLocalBlankItems(
  rawText: string,
  difficulty: QuizDifficulty
): BlankItem[] {
  const sentences = splitTextIntoStudySentences(rawText);
  const rawItems: BlankItem[] = [];

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];
    const id = `item_${rawItems.length + 1}`;

    // If user already marked [brackets] in this sentence, honor them directly
    if (/\[[^\[\]\n]+\]/.test(sentence)) {
      const parsed = parseBracketSyntaxToItem(sentence, id);
      if (parsed.blanks.length > 0) {
        rawItems.push(parsed);
        continue;
      }
    }

    const candidates = findCandidateSpans(sentence);
    if (candidates.length === 0) continue;

    let targetCount = 1;
    if (difficulty === 'easy') {
      targetCount = 1;
    } else if (difficulty === 'medium') {
      targetCount = Math.min(4, Math.max(1, Math.round(candidates.length * 0.35)));
    } else if (difficulty === 'hard') {
      targetCount = Math.min(9, Math.max(2, Math.round(candidates.length * 0.62)));
    } else {
      targetCount = Math.min(18, Math.max(2, Math.round(candidates.length * 0.88)));
    }

    const chosen = [...candidates]
      .sort((a, b) => b.score - a.score || b.answer.length - a.answer.length)
      .slice(0, targetCount)
      .sort((a, b) => a.start - b.start);

    let cursor = 0;
    let built = '';
    const blanks: BlankEntry[] = [];

    chosen.forEach((span, idx) => {
      built += sentence.slice(cursor, span.start);
      built += `{{${idx}}}`;
      cursor = span.end;
      blanks.push({
        index: idx,
        answer: span.answer.slice(0, 180),
        hint: getChosungHint(span.answer),
        options: [span.answer],
        explanation: '',
      });
    });
    built += sentence.slice(cursor);

    if (blanks.length > 0) {
      rawItems.push({
        id,
        textWithBlanks: built.slice(0, 1200),
        blanks,
      });
    }
  }

  return attachLocalDistractorOptions(rawItems);
}

function deterministicShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = (seed + 1) * 9301 + 49297;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = s % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildFiveOptions(
  target: string,
  pool: string[],
  seed: number,
  priorityDistractor?: string
): string[] {
  const cleanTarget = target.trim().slice(0, 180) || '정답';
  const distractors: string[] = [];

  if (
    priorityDistractor &&
    priorityDistractor.trim() &&
    priorityDistractor.trim() !== cleanTarget &&
    priorityDistractor.trim() !== '(미입력)' &&
    !priorityDistractor.includes('헷갈림')
  ) {
    distractors.push(priorityDistractor.trim().slice(0, 180));
  }

  // Prefer pool items close in length or script
  const sortedPool = [...pool]
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && p !== cleanTarget)
    .sort(
      (a, b) =>
        Math.abs(a.length - cleanTarget.length) - Math.abs(b.length - cleanTarget.length)
    );

  for (const cand of sortedPool) {
    if (distractors.length >= 4) break;
    if (!distractors.includes(cand)) distractors.push(cand.slice(0, 180));
  }

  for (const fb of FALLBACK_CONCEPT_POOL) {
    if (distractors.length >= 4) break;
    if (fb !== cleanTarget && !distractors.includes(fb)) {
      distractors.push(fb);
    }
  }

  while (distractors.length < 4) {
    distractors.push(`선택지 ${distractors.length + 1}`);
  }

  return deterministicShuffle([cleanTarget, ...distractors.slice(0, 4)], seed);
}

function pickExamTargetCount(difficulty: QuizDifficulty): number {
  if (difficulty === 'easy') return 8;
  if (difficulty === 'medium') return 12;
  if (difficulty === 'hard') return 18;
  return 24;
}

function resolveQuestionType(
  examFormat: ExamFormatPreset,
  idx: number
): 'multiple_choice' | 'short_answer' | 'ox' {
  if (examFormat !== 'mixed') return examFormat;
  const cycle: Array<'multiple_choice' | 'ox' | 'short_answer'> = [
    'multiple_choice',
    'ox',
    'short_answer',
    'multiple_choice',
    'ox',
  ];
  return cycle[idx % cycle.length];
}

function buildFalseStatement(
  sentence: string,
  span: CandidateSpan,
  pool: string[]
): { statement: string; reason: string } | null {
  // First check if a clear contrast word exists inside the sentence
  for (const [a, b] of CONTRAST_PAIRS) {
    if (sentence.includes(a)) {
      return {
        statement: sentence.replace(a, b),
        reason: `원래 표현 '${a}'을(를) '${b}'(으)로 바꾸어 출제한 오답 선지입니다.`,
      };
    }
    if (sentence.includes(b)) {
      return {
        statement: sentence.replace(b, a),
        reason: `원래 표현 '${b}'을(를) '${a}'(으)로 바꾸어 출제한 오답 선지입니다.`,
      };
    }
  }

  const alt = pool.find((p) => p !== span.answer && p.length >= 2);
  if (!alt) return null;

  const swapped = `${sentence.slice(0, span.start)}${alt}${sentence.slice(span.end)}`;
  return {
    statement: swapped,
    reason: `원문에서는 '${alt}'이(가) 아니라 '${span.answer}'에 해당하는 설명입니다.`,
  };
}

export function generateLocalExamItems(
  rawText: string,
  difficulty: QuizDifficulty,
  examFormat: ExamFormatPreset
): BlankItem[] {
  const cleanText = rawText.replace(/[\[\]]/g, '');
  const sentences = splitTextIntoStudySentences(cleanText);
  if (sentences.length === 0) return [];

  const sentenceEntries = sentences
    .map((sentence) => ({
      sentence,
      spans: findCandidateSpans(sentence).sort(
        (a, b) => b.score - a.score || b.answer.length - a.answer.length
      ),
    }))
    .filter((entry) => entry.spans.length > 0);

  if (sentenceEntries.length === 0) return [];

  const termPool = Array.from(
    new Set(sentenceEntries.flatMap((e) => e.spans.map((s) => s.answer)))
  );

  const maxTarget = pickExamTargetCount(difficulty);
  const targetSlots: Array<{ sentence: string; span: CandidateSpan }> = [];

  // Pass 1: primary keyword per sentence
  for (const entry of sentenceEntries) {
    if (targetSlots.length >= maxTarget) break;
    targetSlots.push({ sentence: entry.sentence, span: entry.spans[0] });
  }

  // Pass 2+: secondary keywords from longer sentences if higher difficulty asks for more questions
  let spanRank = 1;
  while (targetSlots.length < maxTarget && spanRank <= 3) {
    let added = false;
    for (const entry of sentenceEntries) {
      if (targetSlots.length >= maxTarget) break;
      if (entry.spans[spanRank]) {
        targetSlots.push({ sentence: entry.sentence, span: entry.spans[spanRank] });
        added = true;
      }
    }
    if (!added) break;
    spanRank += 1;
  }

  const items: BlankItem[] = [];
  targetSlots.forEach((slot, idx) => {
    const qType = resolveQuestionType(examFormat, idx);
    const masked = `${slot.sentence.slice(0, slot.span.start)}(   )${slot.sentence.slice(slot.span.end)}`.slice(0, 1400);
    const id = `item_${idx + 1}`;

    if (qType === 'multiple_choice') {
      const options = buildFiveOptions(slot.span.answer, termPool, idx + 3);
      const passage =
        difficulty === 'hard' || difficulty === 'extreme'
          ? `[핵심 개념 지문]\n${masked}`
          : masked;
      items.push({
        id,
        questionType: 'multiple_choice',
        passage,
        textWithBlanks:
          difficulty === 'hard' || difficulty === 'extreme'
            ? '위 <보기>의 빈칸 (   )에 들어갈 개념으로 가장 적절한 것은?'
            : '다음 설명의 빈칸 (   )에 들어갈 알맞은 용어를 고르세요.',
        blanks: [
          {
            index: 0,
            answer: slot.span.answer.slice(0, 180),
            hint: getChosungHint(slot.span.answer),
            options,
            explanation: `정답은 '${slot.span.answer}'입니다. 원문: ${slot.sentence}`.slice(0, 500),
          },
        ],
      });
      return;
    }

    if (qType === 'ox') {
      const makeFalse = idx % 2 === 1;
      const falseVariant = makeFalse
        ? buildFalseStatement(slot.sentence, slot.span, termPool)
        : null;

      if (makeFalse && falseVariant) {
        items.push({
          id,
          questionType: 'ox',
          passage: falseVariant.statement.slice(0, 1400),
          textWithBlanks: '위 설명이 학습 내용과 일치하면 O, 틀리면 X를 선택하세요.',
          blanks: [
            {
              index: 0,
              answer: 'X',
              hint: '',
              options: ['O', 'X'],
              explanation: `틀린 설명(X)입니다. ${falseVariant.reason}`.slice(0, 500),
            },
          ],
        });
      } else {
        items.push({
          id,
          questionType: 'ox',
          passage: slot.sentence.slice(0, 1400),
          textWithBlanks: '위 설명이 학습 내용과 일치하면 O, 틀리면 X를 선택하세요.',
          blanks: [
            {
              index: 0,
              answer: 'O',
              hint: '',
              options: ['O', 'X'],
              explanation: `옳은 설명(O)입니다. 핵심 개념 '${slot.span.answer}'의 내용이 정확합니다.`.slice(0, 500),
            },
          ],
        });
      }
      return;
    }

    items.push({
      id,
      questionType: 'short_answer',
      passage: masked,
      textWithBlanks: '위 내용의 빈칸 (   )에 알맞은 핵심 단어를 직접 작성하세요.',
      blanks: [
        {
          index: 0,
          answer: slot.span.answer.slice(0, 180),
          hint: getChosungHint(slot.span.answer),
          options: [],
          explanation: `원문 확인: ${slot.sentence}`.slice(0, 500),
        },
      ],
    });
  });

  return items.slice(0, 40);
}

export function generateLocalWrongNotesQuiz(params: {
  wrongNotes: WrongNote[];
  difficulty: QuizDifficulty;
  quizStyle: QuizStyle;
  examFormat: ExamFormatPreset;
  titleHint?: string;
  subjectHint?: string;
}): { title: string; subject: string; items: BlankItem[] } {
  const sortedNotes = [...params.wrongNotes]
    .sort((a, b) => b.wrongCount - a.wrongCount)
    .slice(0, 35);

  const uniqueSubjects = Array.from(new Set(sortedNotes.map((n) => n.subject).filter(Boolean)));
  const resolvedSubject =
    params.subjectHint?.trim() ||
    (uniqueSubjects.length === 1 ? uniqueSubjects[0] : '오답 집중 복습');

  const resolvedTitle =
    params.titleHint?.trim() ||
    (params.quizStyle === 'exam'
      ? `${resolvedSubject} 오답 공략 실전 테스트`
      : `${resolvedSubject} 오답 취약 개념 빈칸 노트`);

  if (sortedNotes.length === 0) {
    return { title: resolvedTitle, subject: resolvedSubject, items: [] };
  }

  const answerPool = Array.from(
    new Set(sortedNotes.map((n) => n.correctAnswer.trim()).filter(Boolean))
  );

  if (params.quizStyle === 'blank') {
    const rawItems: BlankItem[] = sortedNotes.map((note, idx) => {
      const target = note.correctAnswer.trim().slice(0, 180) || '빈칸';
      let context = note.contextText.replace(/\r\n/g, ' ').trim();

      // Convert "[ answer ]" or raw occurrence into {{0}}
      const bracketPattern = new RegExp(`\\[\\s*${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\]`);
      if (bracketPattern.test(context)) {
        context = context.replace(bracketPattern, '{{0}}');
      } else if (context.includes(target)) {
        context = context.replace(target, '{{0}}');
      } else {
        context = `${context} → 핵심 개념: {{0}}`;
      }

      const distractors = buildFiveOptions(
        target,
        answerPool,
        idx + 5,
        note.lastUserAnswer
      ).slice(0, 4);
      if (!distractors.includes(target)) distractors[0] = target;

      return {
        id: `item_${idx + 1}`,
        textWithBlanks: context.slice(0, 1200),
        blanks: [
          {
            index: 0,
            answer: target,
            hint: getChosungHint(target),
            options: distractors.sort((a, b) => a.localeCompare(b, 'ko')),
            explanation: (note.explanation || `오답 ${note.wrongCount}회 · 정답: ${target}`).slice(
              0,
              500
            ),
          },
        ],
      };
    });

    return {
      title: resolvedTitle.slice(0, 110),
      subject: resolvedSubject.slice(0, 50),
      items: attachLocalDistractorOptions(rawItems),
    };
  }

  const targetCount = Math.max(sortedNotes.length, Math.min(pickExamTargetCount(params.difficulty), 30));
  const expandedNotes: WrongNote[] = [];
  for (let i = 0; i < targetCount; i++) {
    expandedNotes.push(sortedNotes[i % sortedNotes.length]);
    if (i >= sortedNotes.length - 1 && params.difficulty === 'easy') break;
  }

  const examItems: BlankItem[] = expandedNotes.map((note, idx) => {
    const qType = resolveQuestionType(params.examFormat, idx);
    const target = note.correctAnswer.trim().slice(0, 180) || '정답';
    const cleanContext = note.contextText
      .replace(/\[\s*([^\[\]]+?)\s*\]/g, '$1')
      .trim();
    const masked = cleanContext.includes(target)
      ? cleanContext.replace(target, '(   )')
      : `${cleanContext}\n핵심 개념: (   )`;

    if (qType === 'multiple_choice') {
      const options = buildFiveOptions(target, answerPool, idx + 7, note.lastUserAnswer);
      return {
        id: `item_${idx + 1}`,
        questionType: 'multiple_choice',
        passage: masked.slice(0, 1400),
        textWithBlanks: `[${note.subject} · 오답 ${note.wrongCount}회] 위 빈칸 (   )에 들어갈 알맞은 개념을 고르세요.`,
        blanks: [
          {
            index: 0,
            answer: target,
            hint: getChosungHint(target),
            options,
            explanation: (
              note.explanation ||
              `정답은 '${target}'입니다.${note.lastUserAnswer && !note.lastUserAnswer.includes('미입력') ? ` (이전 오답: ${note.lastUserAnswer})` : ''}`
            ).slice(0, 500),
          },
        ],
      };
    }

    if (qType === 'ox') {
      const trapWord =
        (note.lastUserAnswer &&
          note.lastUserAnswer !== target &&
          note.lastUserAnswer !== '(미입력)' &&
          !note.lastUserAnswer.includes('헷갈림') &&
          note.lastUserAnswer) ||
        answerPool.find((a) => a !== target);

      const useFalse = idx % 2 === 1 && Boolean(trapWord) && cleanContext.includes(target);
      if (useFalse && trapWord) {
        return {
          id: `item_${idx + 1}`,
          questionType: 'ox',
          passage: cleanContext.replace(target, trapWord).slice(0, 1400),
          textWithBlanks: `[${note.subject} · 오답 점검] 위 문장의 내용이 정확하면 O, 틀리면 X를 선택하세요.`,
          blanks: [
            {
              index: 0,
              answer: 'X',
              hint: '',
              options: ['O', 'X'],
              explanation: `틀린 진술(X)입니다. '${trapWord}'이(가) 아니라 '${target}'이(가) 올바른 개념입니다.`.slice(0, 500),
            },
          ],
        };
      }

      return {
        id: `item_${idx + 1}`,
        questionType: 'ox',
        passage: cleanContext.slice(0, 1400),
        textWithBlanks: `[${note.subject} · 오답 점검] 위 문장의 내용이 정확하면 O, 틀리면 X를 선택하세요.`,
        blanks: [
          {
            index: 0,
            answer: 'O',
            hint: '',
            options: ['O', 'X'],
            explanation: (note.explanation || `옳은 설명(O)입니다. 핵심 답안: ${target}`).slice(
              0,
              500
            ),
          },
        ],
      };
    }

    return {
      id: `item_${idx + 1}`,
      questionType: 'short_answer',
      passage: masked.slice(0, 1400),
      textWithBlanks: `[${note.subject} · 오답 ${note.wrongCount}회] 빈칸 (   )에 알맞은 답을 직접 입력하세요.`,
      blanks: [
        {
          index: 0,
          answer: target,
          hint: getChosungHint(target),
          options: [],
          explanation: (note.explanation || `원래 핵심 정답: ${target}`).slice(0, 500),
        },
      ],
    };
  });

  return {
    title: resolvedTitle.slice(0, 110),
    subject: resolvedSubject.slice(0, 50),
    items: examItems.slice(0, 40),
  };
}

export function generateLocalStudyFeedback(stats: {
  todayMinutes: number;
  todayBlanks: number;
  totalMinutes7d: number;
  avgAccuracy: number;
  streakDays: number;
  activeWrongCount: number;
  masteredWrongCount: number;
  currentGoalMinutes: number;
  currentGoalBlanks: number;
  subjectBreakdown: Array<{
    subject: string;
    sessions: number;
    avgAccuracy: number;
    minutes: number;
  }>;
  recentWrongTopics: string[];
}): {
  summaryFeedback: string;
  strengths: string[];
  focusAreas: string[];
  recommendedMinutes: number;
  recommendedBlanks: number;
  routineTip: string;
} {
  const sortedByAccuracy = [...stats.subjectBreakdown].sort(
    (a, b) => b.avgAccuracy - a.avgAccuracy
  );
  const strongestSubject = sortedByAccuracy[0];
  const weakestSubject =
    sortedByAccuracy.length > 1 ? sortedByAccuracy[sortedByAccuracy.length - 1] : null;

  const strengths: string[] = [];
  if (stats.streakDays >= 2) {
    strengths.push(`${stats.streakDays}일 연속으로 학습 루틴을 끊김 없이 이어가고 있습니다.`);
  }
  if (stats.todayMinutes > 0 || stats.todayBlanks > 0) {
    strengths.push(
      `오늘 ${stats.todayMinutes}분 동안 ${stats.todayBlanks}개 빈칸을 점검하며 학습 감각을 유지했습니다.`
    );
  }
  if (stats.masteredWrongCount > 0) {
    strengths.push(
      `오답 노트를 통해 누적 ${stats.masteredWrongCount}개 취약 개념을 완전히 마스터했습니다.`
    );
  }
  if (strongestSubject) {
    strengths.push(
      `${strongestSubject.subject} 과목 평균 정답률이 ${strongestSubject.avgAccuracy}%로 가장 안정적입니다.`
    );
  }
  if (strengths.length === 0) {
    strengths.push('첫 테스트를 저장하고 암기·테스트 모드로 학습 기록을 쌓기 시작할 준비가 되었습니다.');
  }

  const focusAreas: string[] = [];
  if (stats.activeWrongCount > 0) {
    const sampleTopics = stats.recentWrongTopics.slice(0, 3).join(', ');
    focusAreas.push(
      sampleTopics
        ? `현재 복습 대기 오답 ${stats.activeWrongCount}개 중 '${sampleTopics}' 개념을 우선 재확인해 보세요.`
        : `복습 대기 중인 오답 ${stats.activeWrongCount}개를 오답 집중 복습으로 줄여 보세요.`
    );
  }
  if (weakestSubject && weakestSubject.avgAccuracy < 85) {
    focusAreas.push(
      `${weakestSubject.subject} 과목 정답률(${weakestSubject.avgAccuracy}%)을 끌어올리기 위해 암기 모드 초성 힌트 복습이 도움이 됩니다.`
    );
  }
  if (stats.todayMinutes < stats.currentGoalMinutes) {
    const remaining = Math.max(5, stats.currentGoalMinutes - stats.todayMinutes);
    focusAreas.push(`오늘 목표까지 ${remaining}분 남았습니다. 짧은 1세트만 더 풀어보세요.`);
  }
  if (focusAreas.length === 0) {
    focusAreas.push('새로운 단원의 학습지 사진이나 본문을 추가해 빈칸 테스트 범위를 넓혀 보세요.');
  }

  const recommendedMinutes = Math.min(
    180,
    Math.max(
      15,
      stats.todayMinutes >= stats.currentGoalMinutes
        ? stats.currentGoalMinutes + 5
        : Math.max(20, Math.round((stats.totalMinutes7d / 7 + stats.currentGoalMinutes) / 2 / 5) * 5)
    )
  );

  const recommendedBlanks = Math.min(
    200,
    Math.max(
      15,
      stats.avgAccuracy >= 85
        ? Math.max(25, stats.currentGoalBlanks + 5)
        : Math.max(20, stats.currentGoalBlanks)
    )
  );

  const summaryFeedback =
    stats.totalMinutes7d === 0 && stats.todayBlanks === 0
      ? '최근 7일 학습 기록이 아직 충분하지 않습니다. 오늘 가볍게 빈칸 1세트를 풀면 정답률과 과목별 취약 지점이 바로 분석됩니다.'
      : `최근 7일 동안 총 ${stats.totalMinutes7d}분 학습하며 평균 정답률 ${stats.avgAccuracy}%를 기록하고 있습니다. ${
          stats.activeWrongCount > 0
            ? `현재 복습 대기 중인 ${stats.activeWrongCount}개 오답 개념을 먼저 해결하면 점수가 빠르게 안정됩니다.`
            : '오답 누적도 잘 관리되고 있어 목표 분량을 조금씩 높여도 좋습니다.'
        }`;

  const routineTip =
    stats.activeWrongCount >= 5
      ? '새 문제를 풀기 전 10분만 투자해 오답 노트의 [오답 집중 복습] 또는 [틀린 개념으로 새 문제 만들기]를 실행하면 기억 유지율이 크게 높아집니다.'
      : '암기 모드에서 초성 힌트만 켜고 눈으로 한 번 훑은 뒤, 곧바로 테스트 모드에서 직접 입력해 보면 장기 기억 정착에 가장 효과적입니다.';

  return {
    summaryFeedback: summaryFeedback.slice(0, 1900),
    strengths: strengths.slice(0, 4),
    focusAreas: focusAreas.slice(0, 4),
    recommendedMinutes,
    recommendedBlanks,
    routineTip: routineTip.slice(0, 550),
  };
}

export type OcrLanguageMode = 'kor+eng' | 'kor' | 'eng';
export type OcrLayoutMode = 'auto' | 'block' | 'column';

export interface LocalOcrOptions {
  language?: OcrLanguageMode;
  enhanceImage?: boolean;
  layoutMode?: OcrLayoutMode;
}

async function loadOcrImageElement(image: {
  previewUrl: string;
  sourceFile?: File;
}): Promise<{ el: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = image.sourceFile ? URL.createObjectURL(image.sourceFile) : undefined;
    const cleanup = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };

    img.onload = () => resolve({ el: img, cleanup });
    img.onerror = () => {
      cleanup();
      if (objectUrl && image.previewUrl) {
        const fallback = new Image();
        fallback.onload = () => resolve({ el: fallback, cleanup: () => undefined });
        fallback.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
        fallback.src = image.previewUrl;
      } else {
        reject(new Error('이미지를 불러올 수 없습니다.'));
      }
    };

    img.src = objectUrl || image.previewUrl;
  });
}

function preprocessCanvasGrayscale(
  ctx: CanvasRenderingContext2D,
  xOffset: number,
  yOffset: number,
  w: number,
  h: number
) {
  const imgData = ctx.getImageData(xOffset, yOffset, w, h);
  const pixels = imgData.data;
  const total = w * h;
  const gray = new Uint8Array(total);
  const rawHist = new Int32Array(256);

  let sampleCount = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const l = (77 * pixels[p] + 150 * pixels[p + 1] + 29 * pixels[p + 2]) >> 8;
    gray[i] = l;
    if ((i & 3) === 0) {
      rawHist[l] += 1;
      sampleCount += 1;
    }
  }

  // Auto-invert dark-mode screenshots (white text on dark background)
  let acc = 0;
  let median = 200;
  const halfSamples = sampleCount >> 1;
  for (let v = 0; v < 256; v++) {
    acc += rawHist[v];
    if (acc >= halfSamples) {
      median = v;
      break;
    }
  }
  if (median < 108) {
    for (let i = 0; i < total; i++) {
      gray[i] = 255 - gray[i];
    }
  }

  // Estimate smooth background illumination on an 8x8 coarse grid to remove phone shadows
  const ds = 8;
  const bw = Math.max(1, Math.ceil(w / ds));
  const bh = Math.max(1, Math.ceil(h / ds));
  const coarseMax = new Uint8Array(bw * bh);

  for (let by = 0; by < bh; by++) {
    const y0 = by * ds;
    const y1 = Math.min(h, y0 + ds);
    for (let bx = 0; bx < bw; bx++) {
      const x0 = bx * ds;
      const x1 = Math.min(w, x0 + ds);
      let maxVal = 0;
      for (let y = y0; y < y1; y++) {
        const rowOff = y * w;
        for (let x = x0; x < x1; x++) {
          const val = gray[rowOff + x];
          if (val > maxVal) maxVal = val;
        }
      }
      coarseMax[by * bw + bx] = maxVal;
    }
  }

  // 3x3 morphological dilation on coarse grid bridges bold headers
  const dilated = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = Math.min(bh - 1, Math.max(0, by + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(bw - 1, Math.max(0, bx + dx));
          const val = coarseMax[ny * bw + nx];
          if (val > m) m = val;
        }
      }
      dilated[by * bw + bx] = m;
    }
  }

  // Two-pass 3x3 box smooth for seamless background surface
  const bgSmooth = new Uint8Array(bw * bh);
  let srcBg = dilated;
  let dstBg = bgSmooth;
  for (let pass = 0; pass < 2; pass++) {
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = Math.min(bh - 1, Math.max(0, by + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.min(bw - 1, Math.max(0, bx + dx));
            sum += srcBg[ny * bw + nx];
            cnt += 1;
          }
        }
        dstBg[by * bw + bx] = Math.round(sum / cnt);
      }
    }
    const tmp = srcBg;
    srcBg = dstBg;
    dstBg = tmp;
  }
  const finalBg = srcBg;

  // Divide out illumination shadows and sample normalized histogram
  const norm = new Uint8Array(total);
  const normHist = new Int32Array(256);
  let normSamples = 0;

  for (let y = 0; y < h; y++) {
    const gy = (y + 0.5) / ds - 0.5;
    const by0 = Math.min(bh - 1, Math.max(0, Math.floor(gy)));
    const by1 = Math.min(bh - 1, by0 + 1);
    const wy = Math.max(0, Math.min(1, gy - by0));
    const rowOff = y * w;

    for (let x = 0; x < w; x++) {
      const gx = (x + 0.5) / ds - 0.5;
      const bx0 = Math.min(bw - 1, Math.max(0, Math.floor(gx)));
      const bx1 = Math.min(bw - 1, bx0 + 1);
      const wx = Math.max(0, Math.min(1, gx - bx0));

      const top =
        finalBg[by0 * bw + bx0] * (1 - wx) + finalBg[by0 * bw + bx1] * wx;
      const bot =
        finalBg[by1 * bw + bx0] * (1 - wx) + finalBg[by1 * bw + bx1] * wx;
      const bg = Math.max(48, top * (1 - wy) + bot * wy);

      const idx = rowOff + x;
      const nVal = Math.min(255, Math.round((gray[idx] / bg) * 246));
      norm[idx] = nVal;
      if ((idx & 3) === 0) {
        normHist[nVal] += 1;
        normSamples += 1;
      }
    }
  }

  // Adaptive black/white levels from normalized distribution
  let cum = 0;
  let p2 = 25;
  let p75 = 240;
  let foundP2 = false;
  const targetP2 = Math.max(1, Math.round(normSamples * 0.02));
  const targetP75 = Math.max(1, Math.round(normSamples * 0.75));
  for (let v = 0; v < 256; v++) {
    cum += normHist[v];
    if (!foundP2 && cum >= targetP2) {
      p2 = v;
      foundP2 = true;
    }
    if (cum >= targetP75) {
      p75 = v;
      break;
    }
  }

  const blackPoint = Math.min(110, Math.max(18, p2));
  const whitePoint = Math.max(blackPoint + 65, Math.min(226, Math.round(p75 * 0.92)));
  const range = Math.max(1, whitePoint - blackPoint);

  // Build LUT with mild ink deepening (gamma 1.12) and crisp white paper snap
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    if (v <= blackPoint) {
      lut[v] = 0;
    } else if (v >= whitePoint) {
      lut[v] = 255;
    } else {
      const t = (v - blackPoint) / range;
      lut[v] = Math.min(255, Math.max(0, Math.round(Math.pow(t, 1.12) * 255)));
    }
  }

  const stretched = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    stretched[i] = lut[norm[i]];
  }

  // Mild 3x3 unsharp mask on ink pixels only (keeps white paper speckle-free)
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      let val = stretched[idx];
      if (val < 245 && x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        const avg4 =
          (stretched[idx - 1] +
            stretched[idx + 1] +
            stretched[idx - w] +
            stretched[idx + w]) >>
          2;
        val = Math.min(255, Math.max(0, val + Math.round(0.42 * (val - avg4))));
      }
      const p = idx * 4;
      pixels[p] = val;
      pixels[p + 1] = val;
      pixels[p + 2] = val;
      pixels[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, xOffset, yOffset);
}

async function prepareOcrImageDataUrl(
  image: { previewUrl: string; sourceFile?: File },
  enhanceImage: boolean
): Promise<string> {
  const { el, cleanup } = await loadOcrImageElement(image);
  try {
    const natW = el.naturalWidth || el.width;
    const natH = el.naturalHeight || el.height;
    const longEdge = Math.max(1, natW, natH);

    // Upscale low-res images so Hangul glyphs have enough pixel height for LSTM accuracy
    let scale = 1;
    if (longEdge < 1800) {
      scale = Math.min(2.5, 2200 / longEdge);
    } else if (longEdge > 2600) {
      scale = 2600 / longEdge;
    }

    let drawW = Math.max(1, Math.round(natW * scale));
    let drawH = Math.max(1, Math.round(natH * scale));
    const maxPixels = 6_200_000;
    if (drawW * drawH > maxPixels) {
      const shrink = Math.sqrt(maxPixels / (drawW * drawH));
      drawW = Math.max(1, Math.round(drawW * shrink));
      drawH = Math.max(1, Math.round(drawH * shrink));
    }

    const pad = 28;
    const canvas = document.createElement('canvas');
    canvas.width = drawW + pad * 2;
    canvas.height = drawH + pad * 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return image.previewUrl;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(el, pad, pad, drawW, drawH);

    if (enhanceImage) {
      preprocessCanvasGrayscale(ctx, pad, pad, drawW, drawH);
    }

    return canvas.toDataURL('image/png');
  } finally {
    cleanup();
  }
}

function cleanOcrRecognizedText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[¦¬¢®™¨´]/g, '')
    .replace(/(^|\s)\|+($|\s)/gm, '$1$2')
    .replace(/([가-힣])\|+/g, '$1')
    .replace(/\|+([가-힣])/g, '$1')
    .replace(/([A-Za-z]{2,})-\n([A-Za-z]{2,})/g, '$1$2')
    .replace(/[ \t]+([,.?!:;)\]])/g, '$1')
    .replace(/([(\[])[ \t]+/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function recognizeImagesLocally(
  images: Array<{ previewUrl: string; name: string; sourceFile?: File }>,
  onProgress?: (label: string, percent: number) => void,
  options: LocalOcrOptions = {}
): Promise<string> {
  if (images.length === 0) return '';

  const language: OcrLanguageMode = options.language ?? 'kor+eng';
  const enhanceImage = options.enhanceImage ?? true;
  const layoutMode: OcrLayoutMode = options.layoutMode ?? 'auto';

  const { createWorker, PSM } = await import('tesseract.js');
  let activeIndex = 0;

  const langs =
    language === 'kor' ? 'kor' : language === 'eng' ? 'eng' : ['kor', 'eng'];

  const worker = await createWorker(langs, undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        const overall = Math.round(
          ((activeIndex + msg.progress) / Math.max(1, images.length)) * 100
        );
        onProgress?.(
          `사진 ${activeIndex + 1} / ${images.length}장 글자 정밀 인식 중...`,
          overall
        );
      }
    },
  });

  const psm =
    layoutMode === 'block'
      ? PSM.SINGLE_BLOCK
      : layoutMode === 'column'
      ? PSM.SINGLE_COLUMN
      : PSM.AUTO;

  const texts: string[] = [];
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: psm,
      user_defined_dpi: '300',
      preserve_interword_spaces: '1',
    });

    for (let i = 0; i < images.length; i++) {
      activeIndex = i;
      onProgress?.(
        `사진 ${i + 1} / ${images.length}장 화질 보정 중...`,
        Math.round((i / images.length) * 100)
      );

      const preparedUrl = await prepareOcrImageDataUrl(images[i], enhanceImage);

      onProgress?.(
        `사진 ${i + 1} / ${images.length}장 글자 정밀 인식 중...`,
        Math.round((i / images.length) * 100)
      );

      let result;
      try {
        result = await worker.recognize(
          preparedUrl,
          { rotateAuto: true },
          { text: true, blocks: true }
        );
      } catch {
        result = await worker.recognize(preparedUrl, undefined, {
          text: true,
          blocks: true,
        });
      }

      // Prefer confidence-filtered lines when blocks are available to discard border noise
      let extracted = result.data.text || '';
      if (Array.isArray(result.data.blocks) && result.data.blocks.length > 0) {
        const keptParagraphs: string[] = [];
        for (const block of result.data.blocks) {
          for (const para of block.paragraphs || []) {
            const keptLines: string[] = [];
            for (const line of para.lines || []) {
              const lineText = (line.text || '').trim();
              if (!lineText) continue;
              const hasReadable = /[가-힣A-Za-z0-9]{2,}/.test(lineText) || /[가-힣]/.test(lineText);
              const words = line.words || [];
              const maxWordConf =
                words.length > 0
                  ? Math.max(...words.map((w) => Number(w.confidence || 0)))
                  : Number(line.confidence || 0);
              // Drop ultra-low-confidence non-word border/shadow artifacts
              if (!hasReadable && maxWordConf < 35) continue;
              if (Number(line.confidence || 0) < 18 && lineText.length <= 2 && !/[가-힣]/.test(lineText)) {
                continue;
              }
              keptLines.push(lineText);
            }
            if (keptLines.length > 0) {
              keptParagraphs.push(keptLines.join('\n'));
            }
          }
        }
        if (keptParagraphs.length > 0) {
          extracted = keptParagraphs.join('\n\n');
        }
      }

      const cleaned = cleanOcrRecognizedText(extracted);
      if (cleaned) {
        texts.push(cleaned);
      }
    }
  } finally {
    await worker.terminate();
  }

  return texts.join('\n\n');
}
