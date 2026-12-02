import type { BlankEntry, BlankItem, QuizDifficulty } from '../types';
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
  '에서는',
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

  // Strip common trailing Korean particle if core remains >= 2 chars (or 1 Hangul char with particle)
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

  const fallbackPool = ['핵심 원리', '상호 작용', '구성 요소', '에너지 전환', '주요 특징'];

  return items.map((item) => ({
    ...item,
    blanks: item.blanks.map((blank) => {
      const target = blank.answer.trim();
      const distractors = answerPool.filter((cand) => cand !== target);
      const picked: string[] = [];
      for (const cand of distractors) {
        if (picked.length >= 3) break;
        picked.push(cand);
      }
      for (const fb of fallbackPool) {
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
  }));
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
    .filter((line) => line.length >= 6);

  const sentences: string[] = [];

  for (const line of lines) {
    if (line.length <= 220) {
      sentences.push(line);
      continue;
    }

    const parts = line
      .split(/(?<=[.!?다])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6);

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

export async function recognizeImagesLocally(
  images: Array<{ previewUrl: string; name: string }>,
  onProgress?: (label: string, percent: number) => void
): Promise<string> {
  if (images.length === 0) return '';

  const { createWorker } = await import('tesseract.js');
  let activeIndex = 0;

  const worker = await createWorker(['kor', 'eng'], undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        const overall = Math.round(
          ((activeIndex + msg.progress) / Math.max(1, images.length)) * 100
        );
        onProgress?.(
          `사진 ${activeIndex + 1} / ${images.length}장 글자 추출 중...`,
          overall
        );
      }
    },
  });

  const texts: string[] = [];
  try {
    for (let i = 0; i < images.length; i++) {
      activeIndex = i;
      onProgress?.(
        `사진 ${i + 1} / ${images.length}장 글자 읽는 중...`,
        Math.round((i / images.length) * 100)
      );
      const result = await worker.recognize(images[i].previewUrl);
      const cleaned = (result.data.text || '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (cleaned) {
        texts.push(cleaned);
      }
    }
  } finally {
    await worker.terminate();
  }

  return texts.join('\n\n');
}
