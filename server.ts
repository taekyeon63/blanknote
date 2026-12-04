import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

type AiEngineId =
  | "auto"
  | "specialized"
  | "gemini"
  | "gemini_lite"
  | "upstage"
  | "openai"
  | "claude"
  | "groq";

interface AiProviderStatus {
  id: AiEngineId;
  label: string;
  badge?: string;
  available: boolean;
  description: string;
}

function getEnvKey(name: string): string {
  return String(process.env[name] || "").trim();
}

function getAvailableAiProviders(): AiProviderStatus[] {
  const hasGemini = Boolean(getEnvKey("GEMINI_API_KEY"));
  const hasOpenAI = Boolean(getEnvKey("OPENAI_API_KEY"));
  const hasAnthropic = Boolean(getEnvKey("ANTHROPIC_API_KEY"));
  const hasUpstage = Boolean(getEnvKey("UPSTAGE_API_KEY"));
  const hasGroq = Boolean(getEnvKey("GROQ_API_KEY"));
  const anyCloud = hasGemini || hasOpenAI || hasAnthropic || hasUpstage || hasGroq;

  return [
    {
      id: "auto",
      label: "자동 최적 전환",
      badge: "추천",
      available: anyCloud,
      description: "오류·혼잡 시 다른 AI와 2단계 특화 엔진으로 자동 전환해 안정적으로 출제합니다.",
    },
    {
      id: "specialized",
      label: "글자 인식·빈칸 특화",
      badge: "2단계 정밀",
      available: anyCloud,
      description: "1단계 사진 글자 정밀 판독 후 2단계 빈칸·시험 출제로 오타와 JSON 오류를 줄입니다.",
    },
    {
      id: "gemini_lite",
      label: "고속 경량 AI",
      available: hasGemini,
      description: "빠른 응답과 여유로운 처리량으로 지연·오류를 최소화합니다.",
    },
    {
      id: "gemini",
      label: "정밀 분석 AI",
      available: hasGemini,
      description: "복잡한 지문·수능형 보기를 정교하게 분석해 출제합니다.",
    },
    {
      id: "upstage",
      label: "Upstage 한국어 문서 특화",
      available: hasUpstage,
      description: "한국어 학습지 OCR(Document Parse) + Solar 모델 특화 파이프라인입니다.",
    },
    {
      id: "openai",
      label: "OpenAI (GPT)",
      available: hasOpenAI,
      description: "GPT 비전·문맥 출제 엔진입니다.",
    },
    {
      id: "claude",
      label: "Claude (Anthropic)",
      available: hasAnthropic,
      description: "정교한 지문 독해 및 서술형 출제 엔진입니다.",
    },
    {
      id: "groq",
      label: "Groq 초고속 엔진",
      available: hasGroq,
      description: "초고속 추론 엔진으로 빠르게 빈칸을 생성합니다.",
    },
  ];
}

function getAiClient(): GoogleGenAI {
  const apiKey = getEnvKey("GEMINI_API_KEY");
  if (!apiKey) {
    throw new Error("AI 서비스 연결 키(GEMINI_API_KEY)가 설정되지 않았습니다. Settings > Secrets 패널을 확인해 주세요.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let aiQueueTail: Promise<void> = Promise.resolve();
let lastAiStartMs = 0;

function enqueueAiCall<T>(task: () => Promise<T>): Promise<T> {
  const next = aiQueueTail.then(async () => {
    const now = Date.now();
    const waitMs = Math.max(0, 280 - (now - lastAiStartMs));
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastAiStartMs = Date.now();
    return task();
  });
  aiQueueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getErrorText(err: unknown): string {
  if (err instanceof Error) return err.message || "";
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isRetryableAiError(err: unknown): boolean {
  const msg = getErrorText(err);
  return /429|RESOURCE_EXHAUSTED|rate.?limit|503|UNAVAILABLE|502|504|500|INTERNAL|DEADLINE_EXCEEDED|ECONNRESET|ETIMEDOUT|fetch failed|overloaded|try again|AbortError|TimeoutError/i.test(
    msg
  );
}

async function callGeminiWithRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 2
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await enqueueAiCall(operation);
    } catch (err) {
      lastErr = err;
      if (!isRetryableAiError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      const msg = getErrorText(err);
      const retrySecMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
      const suggestedMs = retrySecMatch ? Math.ceil(Number(retrySecMatch[1]) * 1000) : 0;
      const backoffMs = Math.min(
        4500,
        Math.max(suggestedMs > 4500 ? 1200 : suggestedMs, 1100 * (attempt + 1)) +
          Math.floor(Math.random() * 350)
      );
      console.warn(
        `AI transient error (attempt ${attempt + 1}/${maxAttempts}), retrying in ${backoffMs}ms`
      );
      await sleep(backoffMs);
    }
  }
  throw lastErr;
}

function formatFriendlyGeminiError(
  err: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  const raw = getErrorText(err);
  if (/GEMINI_API_KEY|API_KEY_INVALID|PERMISSION_DENIED|\b401\b|\b403\b|API 키가 등록되지/i.test(raw)) {
    return {
      status: 403,
      message: raw.includes("Settings") ? raw : "AI 서비스 인증 설정을 확인할 수 없습니다. Settings > Secrets 패널의 API 키를 확인해 주세요.",
    };
  }
  if (/429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(raw)) {
    return {
      status: 429,
      message: "AI 요청이 짧은 시간에 집중되어 대기 중입니다. 잠시 후 다시 시도하거나, '글자 인식·빈칸 특화' 또는 무료 사진 자동 인식을 이용해 주세요.",
    };
  }
  if (/503|504|502|UNAVAILABLE|DEADLINE_EXCEEDED|timeout|TimeoutError|AbortError|overloaded/i.test(raw)) {
    return {
      status: 503,
      message: "AI 서버 응답이 일시적으로 지연되고 있습니다. '글자 인식·빈칸 특화' 모드나 잠시 후 다시 시도해 주세요.",
    };
  }
  if (/INVALID_ARGUMENT|\b400\b/i.test(raw)) {
    return {
      status: 400,
      message: "업로드한 이미지 형식을 처리하지 못했습니다. 선명한 JPG/PNG 사진으로 다시 시도해 주세요.",
    };
  }
  if (/SyntaxError|JSON|Unterminated|Unexpected end/i.test(raw)) {
    return {
      status: 503,
      message: "생성할 문항이 많아 응답 정리가 지연되었습니다. 난이도를 낮추거나 '글자 인식·빈칸 특화' 모드로 다시 시도해 주세요.",
    };
  }
  return {
    status: 500,
    message: fallbackMessage,
  };
}

interface ImageInput {
  mimeType: string;
  data: string;
  name?: string;
}

interface GeneratedBlank {
  index: number;
  answer: string;
  hint: string;
  options: string[];
  explanation: string;
}

type ItemQuestionType = "blank" | "multiple_choice" | "short_answer" | "ox";
type QuizStyle = "blank" | "exam";
type ExamFormatPreset = "mixed" | "multiple_choice" | "short_answer" | "ox";

interface GeneratedItem {
  id: string;
  questionType?: ItemQuestionType;
  passage?: string;
  textWithBlanks: string;
  blanks: GeneratedBlank[];
}

interface GeneratedQuizResponse {
  title: string;
  subject: string;
  items: GeneratedItem[];
}

interface FeedbackStatsInput {
  todayMinutes: number;
  todayBlanks: number;
  totalMinutes7d: number;
  avgAccuracy: number;
  streakDays: number;
  activeWrongCount: number;
  masteredWrongCount: number;
  currentGoalMinutes: number;
  currentGoalBlanks: number;
  subjectBreakdown: Array<{ subject: string; sessions: number; avgAccuracy: number; minutes: number }>;
  recentWrongTopics: string[];
}

type QuizDifficulty = "easy" | "medium" | "hard" | "extreme";

interface WrongNoteInput {
  id?: string;
  subject: string;
  testTitle?: string;
  contextText: string;
  correctAnswer: string;
  lastUserAnswer?: string;
  explanation?: string;
  wrongCount?: number;
}

function normalizeDifficulty(raw?: string): QuizDifficulty {
  if (raw === "easy" || raw === "low") return "easy";
  if (raw === "hard" || raw === "high") return "hard";
  if (raw === "extreme") return "extreme";
  return "medium";
}

function normalizeQuizStyle(raw?: string): QuizStyle {
  return raw === "exam" ? "exam" : "blank";
}

function normalizeExamFormat(raw?: string): ExamFormatPreset {
  if (raw === "multiple_choice" || raw === "short_answer" || raw === "ox") return raw;
  return "mixed";
}

function getDifficultyGuide(
  difficulty: QuizDifficulty,
  mode: "photo" | "wrong",
  quizStyle: QuizStyle,
  examFormat: ExamFormatPreset
): string {
  const isWrong = mode === "wrong";

  if (quizStyle === "exam") {
    const formatDesc =
      examFormat === "multiple_choice"
        ? "모든 문항을 'multiple_choice'(실전 5지선다 객관식, <보기> ㄱ·ㄴ·ㄷ 조합형 포함)로 출제하세요."
        : examFormat === "short_answer"
        ? "모든 문항을 'short_answer'(내신·서술형 단답/핵심 서술 문제)로 출제하세요."
        : examFormat === "ox"
        ? "모든 문항을 'ox'(함정 개념을 정확히 가려내는 O/X 진위 판별 문제)로 출제하세요."
        : "실제 시험지처럼 'multiple_choice'(5지선다 · <보기> ㄱ·ㄴ·ㄷ 조합 포함 60%), 'ox'(진위 판별 20%), 'short_answer'(단답·서술형 20%)를 균형 있게 섞어 출제하세요.";

    const levelDesc =
      difficulty === "easy"
        ? "난이도 [입문 · 개념 확인 모의평가]: 6~10문항. 핵심 개념의 정확한 정의와 구분을 묻는 기본 실전 문제로 출제하세요."
        : difficulty === "medium"
        ? "난이도 [표준 · 내신/학평 실전]: 10~16문항. 학교 내신과 모의고사 중간 난도 수준으로, 매력적인 오답 선지와 인과 추론 문항을 포함하세요."
        : difficulty === "hard"
        ? "난이도 [심화 · 고난도 <보기> 추론형]: 14~22문항. <보기> ㄱ·ㄴ·ㄷ 옳은 것 고르기, 그래프/상황 조건 변형, 함정 선지 비교 등 변별력 있는 고난도 시험문제를 출제하세요."
        : "난이도 [극한 · 킬러 실전 모의고사]: 18~30문항. 복합 개념 융합, 예외 조건, 역설적 함정, 세밀한 수치·용어 구분을 모두 동원한 최상위권 변별용 시험문제를 대량 출제하세요.";

    return [levelDesc, formatDesc].join("\n");
  }

  switch (difficulty) {
    case "easy":
      return [
        "난이도: [입문 · 핵심 1개념 집중]",
        isWrong
          ? "- 각 문항당 가장 기초적이고 핵심적인 단 1개의 개념만 빈칸({{0}})으로 출제하세요."
          : "- 문장당 가장 핵심적이고 기초적인 단 1개의 개념만 빈칸({{0}})으로 출제하세요.",
        "- 문항 수는 5~8개, 전체 총 빈칸 수는 5~10개 수준으로 가볍고 직관적인 빈칸만 뚫으세요.",
        "- 문맥 단서를 충분히 남겨 초보자도 쉽게 유추할 수 있게 작성하세요.",
      ].join("\n");
    case "medium":
      return [
        "난이도: [표준 · 내신 대비 균형]",
        "- 각 문항당 핵심 용어, 원인, 결과를 포함해 2~4개의 빈칸({{0}}~{{3}})을 균형 있게 출제하세요.",
        "- 문항 수는 8~16개, 전체 총 빈칸 수는 20~50개 수준으로 구성하세요.",
      ].join("\n");
    case "hard":
      return [
        "난이도: [심화 · 고밀도 서술형]",
        "- 각 문항당 핵심 개념은 물론 세부 조건, 수치/단위, 메커니즘, 비교 대상, 서술 핵심어까지 문항당 5~9개의 빈칸({{0}}~{{8}})을 촘촘히 출제하세요.",
        "- 자료의 모든 세부 내용과 함정 포인트까지 분해하여 문항 수를 15~32개, 전체 총 빈칸 수를 80~200개 수준으로 풍부하게 생성하세요.",
        "- JSON 길이가 너무 길어지지 않도록 각 blank의 explanation은 핵심만 1문장(35자 내외)으로 간결하게 작성하세요.",
      ].join("\n");
    case "extreme":
      return [
        "난이도: [극한 · 백지 암기 마스터 (초고밀도)]",
        "- 조사·접속사·단순 어미만 남기고, 문장 속 거의 모든 핵심 명사, 전공 용어, 동사/형용사 키워드, 수식어, 인과 연결어, 연도/수치/기호를 빠짐없이 빈칸으로 만드세요.",
        "- 각 문항당 최소 8개에서 최대 18개 이상의 빈칸({{0}}, {{1}}, ..., {{15}} 등)을 뚫어 문장 전체가 백지 복습처럼 작동하게 구성하세요.",
        "- 학습 내용을 잘게 쪼개지 말고 빠뜨리는 구절 없이 모두 출제하여 문항 수 20~55개, 전체 총 빈칸 수 180~500개 이상을 목표로 대폭 생성하세요.",
        "- 많은 빈칸을 안정적으로 반환하기 위해 각 blank의 explanation은 핵심 15~30자 내외로 매우 간결하게, options는 짧은 4개 보기로 작성하세요.",
      ].join("\n");
  }
}

const quizResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "학습 단원 또는 테스트 제목 (최대 60자)" },
    subject: { type: Type.STRING, description: "과목명 (예: 생명과학, 한국사, 영어, 수학 등)" },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionType: {
            type: Type.STRING,
            description: "문항 유형: blank | multiple_choice | short_answer | ox",
          },
          passage: {
            type: Type.STRING,
            description: "실전 시험 문제에서 <제시문>, <자료>, <보기 ㄱ·ㄴ·ㄷ> 등이 필요한 경우 작성 (없으면 빈 문자열)",
          },
          textWithBlanks: {
            type: Type.STRING,
            description: "빈칸 모드면 {{0}}, {{1}} 포함 문장, 실전 시험 모드면 실제 시험 발문(질문)",
          },
          blanks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                answer: { type: Type.STRING },
                hint: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                explanation: { type: Type.STRING },
              },
              required: ["index", "answer", "hint", "options", "explanation"],
            },
          },
        },
        required: ["textWithBlanks", "blanks"],
      },
    },
  },
  required: ["title", "subject", "items"],
};

function mergeChoiceOptions(answer: string, rawOpts: string[], seed: number, maxCount: number): string[] {
  const unique = Array.from(new Set(rawOpts.filter(Boolean)));
  if (unique.includes(answer)) {
    return unique.slice(0, maxCount);
  }
  const trimmed = unique.slice(0, Math.max(0, maxCount - 1));
  const insertPos = trimmed.length === 0 ? 0 : seed % (trimmed.length + 1);
  trimmed.splice(insertPos, 0, answer);
  return trimmed.slice(0, maxCount);
}

function stripJsonFences(rawText: string): string {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace > 0 && lastBrace > firstBrace) {
    return stripped.slice(firstBrace, lastBrace + 1);
  }
  return stripped;
}

function parseQuizPayloadSafely(rawText: string): {
  title?: string;
  subject?: string;
  items?: Array<{
    questionType?: string;
    passage?: string;
    textWithBlanks?: string;
    blanks?: Array<{
      index?: number | string;
      answer?: string;
      hint?: string;
      options?: string[];
      explanation?: string;
    }>;
  }>;
} {
  const cleaned = stripJsonFences(rawText);
  try {
    const obj = JSON.parse(cleaned) as Record<string, unknown>;
    if (!obj.items && Array.isArray(obj.questions)) {
      obj.items = obj.questions;
    }
    return obj as ReturnType<typeof parseQuizPayloadSafely>;
  } catch {
    // Salvage complete items if output JSON was truncated on a large multi-page batch
    const titleMatch = cleaned.match(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/);
    const subjectMatch = cleaned.match(/"subject"\s*:\s*"((?:\\.|[^"\\])*)"/);
    const itemsStart = cleaned.search(/"(?:items|questions)"\s*:\s*\[/);
    const salvagedItems: Array<Record<string, unknown>> = [];

    if (itemsStart !== -1) {
      const bracketStart = cleaned.indexOf("[", itemsStart);
      if (bracketStart !== -1) {
        let inString = false;
        let escaped = false;
        let depth = 0;
        let objStart = -1;

        for (let i = bracketStart + 1; i < cleaned.length; i++) {
          const ch = cleaned[i];
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === "\\" && inString) {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            inString = !inString;
            continue;
          }
          if (inString) continue;

          if (ch === "{") {
            if (depth === 0) objStart = i;
            depth++;
          } else if (ch === "}") {
            depth--;
            if (depth === 0 && objStart !== -1) {
              const slice = cleaned.slice(objStart, i + 1);
              try {
                salvagedItems.push(JSON.parse(slice) as Record<string, unknown>);
              } catch {
                // ignore malformed item fragment
              }
              objStart = -1;
            }
          }
        }
      }
    }

    if (salvagedItems.length > 0) {
      return {
        title: titleMatch ? JSON.parse(`"${titleMatch[1]}"`) : undefined,
        subject: subjectMatch ? JSON.parse(`"${subjectMatch[1]}"`) : undefined,
        items: salvagedItems,
      };
    }

    throw new SyntaxError("AI JSON output could not be parsed.");
  }
}

function normalizeBlankItemText(
  rawText: string,
  rawBlanks: Array<{
    index?: number | string;
    answer?: string;
    hint?: string;
    options?: string[];
    explanation?: string;
  }>
): { text: string; blanks: GeneratedBlank[]; itemSeedIdx?: number } {
  let text = rawText;
  const normalizedRaw = rawBlanks
    .map((b, bIdx) => ({
      index: Number.isFinite(Number(b.index)) ? Number(b.index) : bIdx,
      answer: String(b.answer || "").trim().slice(0, 180),
      hint: String(b.hint || "").trim().slice(0, 120),
      options: Array.isArray(b.options)
        ? b.options.map((o) => String(o).trim().slice(0, 180)).filter(Boolean)
        : [],
      explanation: String(b.explanation || "").trim().slice(0, 550),
    }))
    .filter((b) => b.answer.length > 0);

  // Repair [bracket] format if an alternative model returned [answer] instead of {{0}}
  if (!/\{\{\d+\}\}/.test(text) && /\[[^\[\]\n]{1,60}\]/.test(text)) {
    const bracketMatches: string[] = [];
    let nextIdx = 0;
    text = text.replace(/\[([^\[\]\n]{1,60})\]/g, (_m, inner: string) => {
      const idx = nextIdx++;
      bracketMatches.push(inner.trim());
      return `{{${idx}}}`;
    });
    if (normalizedRaw.length === 0) {
      bracketMatches.forEach((ans, idx) => {
        normalizedRaw.push({
          index: idx,
          answer: ans.slice(0, 180),
          hint: `${ans.length}글자`,
          options: [],
          explanation: "",
        });
      });
    } else {
      normalizedRaw.forEach((b, idx) => {
        b.index = idx;
      });
    }
  }

  // Repair ___ or (  ) blank markers if {{n}} missing
  if (!/\{\{\d+\}\}/.test(text) && normalizedRaw.length > 0) {
    let idx = 0;
    if (/_{2,}|\(\s{2,}\)/.test(text)) {
      text = text.replace(/_{2,}|\(\s{2,}\)/g, () => {
        if (idx >= normalizedRaw.length) return "___";
        const cur = idx;
        normalizedRaw[cur].index = cur;
        idx += 1;
        return `{{${cur}}}`;
      });
    } else {
      // Replace literal occurrences of each answer in text if placeholders were omitted
      normalizedRaw.forEach((b, bIdx) => {
        const pos = text.indexOf(b.answer);
        if (pos !== -1) {
          b.index = bIdx;
          text = text.slice(0, pos) + `{{${bIdx}}}` + text.slice(pos + b.answer.length);
        }
      });
    }
  }

  const validBlanks: GeneratedBlank[] = normalizedRaw
    .filter((b) => text.includes(`{{${b.index}}}`))
    .slice(0, 20)
    .map((b, bIdx) => ({
      index: b.index,
      answer: b.answer,
      hint: b.hint || `${b.answer.length}글자`,
      options: mergeChoiceOptions(b.answer, b.options, bIdx * 3 + b.answer.length, 4),
      explanation: b.explanation,
    }));

  return { text, blanks: validBlanks };
}

function sanitizeQuizResponse(
  rawText: string,
  fallbackTitle: string,
  fallbackSubject: string,
  quizStyle: QuizStyle,
  titleHint?: string,
  subjectHint?: string
): GeneratedQuizResponse {
  const parsed = parseQuizPayloadSafely(rawText);

  const rawItems = Array.isArray(parsed.items) ? parsed.items.slice(0, 80) : [];
  const sanitizedItems: GeneratedItem[] = rawItems
    .map((item, idx) => {
      const text = String(item.textWithBlanks || "").trim().slice(0, 1200);
      const passage = String(item.passage || "").trim().slice(0, 1200);
      const rawType = item.questionType;
      let qType: ItemQuestionType = "blank";
      if (quizStyle === "exam") {
        if (rawType === "multiple_choice" || rawType === "short_answer" || rawType === "ox") {
          qType = rawType;
        } else {
          qType =
            Array.isArray(item.blanks?.[0]?.options) && item.blanks[0].options.length >= 2
              ? "multiple_choice"
              : "short_answer";
        }
      }

      const rawBlanks = Array.isArray(item.blanks) ? item.blanks : [];

      if (qType !== "blank") {
        const first = rawBlanks.find((b) => String(b.answer || "").trim().length > 0);
        if (!first) {
          return { id: `item_${idx + 1}`, textWithBlanks: text, blanks: [] };
        }
        let answer = String(first.answer || "").trim().slice(0, 180);
        const rawOpts = Array.isArray(first.options)
          ? first.options.map((o) => String(o).trim().slice(0, 180)).filter(Boolean)
          : [];

        let options: string[];
        if (qType === "ox") {
          answer =
            answer.toUpperCase().startsWith("X") || answer === "틀림" || answer === "거짓"
              ? "X"
              : "O";
          options = ["O", "X"];
        } else if (qType === "multiple_choice") {
          options = mergeChoiceOptions(answer, rawOpts, idx * 7 + answer.length, 5);
        } else {
          options = [];
        }

        return {
          id: `item_${idx + 1}`,
          questionType: qType,
          ...(passage ? { passage } : {}),
          textWithBlanks: text,
          blanks: [
            {
              index: 0,
              answer,
              hint: String(first.hint || "").trim().slice(0, 120) || `${answer.length}글자`,
              options,
              explanation: String(first.explanation || "").trim().slice(0, 550),
            },
          ],
        };
      }

      const repaired = normalizeBlankItemText(text, rawBlanks);
      return {
        id: `item_${idx + 1}`,
        textWithBlanks: repaired.text,
        blanks: repaired.blanks,
      };
    })
    .filter((it) => it.textWithBlanks.length > 0 && it.blanks.length > 0);

  return {
    title: String(titleHint || parsed.title || fallbackTitle).trim().slice(0, 110),
    subject: String(subjectHint || parsed.subject || fallbackSubject).trim().slice(0, 50),
    items: sanitizedItems,
  };
}

// --- External Provider Helpers (server-side only via process.env) ---

async function callGeminiModelJson(params: {
  model: "gemini-4-hydrogen" | "gemini-3.1-flash-lite";
  parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }>;
  systemInstruction: string;
}): Promise<string> {
  const ai = getAiClient();
  const thinkingLevel =
    params.model === "gemini-3.1-flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
  const response = await callGeminiWithRetry(() =>
    ai.models.generateContent({
      model: params.model,
      contents: { parts: params.parts },
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: { thinkingLevel },
        responseMimeType: "application/json",
        responseSchema: quizResponseSchema,
      },
    })
  );
  return (response.text ?? "").trim();
}

async function callGeminiVisionOcr(params: {
  model: "gemini-3.1-flash-lite" | "gemini-4-hydrogen";
  images: ImageInput[];
}): Promise<string> {
  const ai = getAiClient();
  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> =
    params.images.map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data.replace(/^data:[^;]+;base64,/, ""),
      },
    }));
  parts.push({
    text: "업로드된 사진 속 모든 한국어, 영어, 숫자, 기호, <보기>, 표 내용을 빠짐없이 원문 그대로 정확히 텍스트로 옮겨 적으세요. 요약하거나 빈칸을 뚫지 말고 본문 텍스트만 그대로 출력하세요.",
  });
  const thinkingLevel =
    params.model === "gemini-3.1-flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
  const response = await callGeminiWithRetry(() =>
    ai.models.generateContent({
      model: params.model,
      contents: { parts },
      config: {
        systemInstruction:
          "당신은 한국어·영어 교과서와 학습지를 오탈자 없이 판독하는 고정밀 문서 OCR 전문가입니다. 사진에 보이는 텍스트를 왜곡 없이 그대로 전사하세요.",
        thinkingConfig: { thinkingLevel },
      },
    })
  );
  return (response.text ?? "").trim();
}

async function callOpenAiCompatibleJson(params: {
  url: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  images?: ImageInput[];
  jsonMode?: boolean;
}): Promise<string> {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: params.prompt }];
  for (const img of params.images || []) {
    const clean = img.data.replace(/^data:[^;]+;base64,/, "");
    content.push({
      type: "image_url",
      image_url: { url: `data:${img.mimeType};base64,${clean}` },
    });
  }

  const payload: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: "system", content: params.systemInstruction },
      {
        role: "user",
        content: (params.images?.length || 0) > 0 ? content : params.prompt,
      },
    ],
  };
  if (params.jsonMode !== false) {
    payload.response_format = { type: "json_object" };
  }

  const res = await fetch(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(48_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

async function callAnthropicMessages(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  images?: ImageInput[];
}): Promise<string> {
  const blocks: Array<Record<string, unknown>> = [];
  for (const img of params.images || []) {
    blocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mimeType,
        data: img.data.replace(/^data:[^;]+;base64,/, ""),
      },
    });
  }
  blocks.push({ type: "text", text: params.prompt });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 4096,
      system: params.systemInstruction,
      messages: [{ role: "user", content: blocks }],
    }),
    signal: AbortSignal.timeout(48_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  return (data?.content || [])
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

async function callUpstageDocumentOcr(apiKey: string, images: ImageInput[]): Promise<string> {
  const chunks: string[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const clean = img.data.replace(/^data:[^;]+;base64,/, "");
    const buf = Buffer.from(clean, "base64");
    const ext = img.mimeType.includes("png") ? "png" : "jpg";
    const form = new FormData();
    form.append("document", new Blob([buf], { type: img.mimeType }), `page_${i + 1}.${ext}`);
    form.append("model", "document-parse");
    form.append("output_formats", JSON.stringify(["text"]));

    const res = await fetch("https://api.upstage.ai/v1/document-digitization", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Upstage OCR HTTP ${res.status}: ${errText.slice(0, 260)}`);
    }

    const parsed = (await res.json()) as {
      content?: { text?: string; markdown?: string };
      text?: string;
    };
    const extracted = String(
      parsed?.content?.text || parsed?.content?.markdown || parsed?.text || ""
    ).trim();
    if (extracted) {
      chunks.push(extracted);
    }
  }
  return chunks.join("\n\n").trim();
}

const JSON_CONTRACT_INSTRUCTION = `반드시 유효한 JSON 객체만 출력하세요. 형식:
{"title":"제목","subject":"과목","items":[{"questionType":"blank|multiple_choice|short_answer|ox","passage":"","textWithBlanks":"문장 {{0}} ...","blanks":[{"index":0,"answer":"정답","hint":"힌트","options":["보기1","보기2","보기3","보기4"],"explanation":"해설"}]}]}`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "45mb" }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (
      err &&
      typeof err === "object" &&
      "type" in err &&
      (err as { type?: string }).type === "entity.too.large"
    ) {
      res.status(413).json({
        error: "사진 전체 용량이 너무 큽니다. 한 번에 올리는 사진 장수를 줄여서 시도해 주세요.",
      });
      return;
    }
    next(err);
  });

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get("/api/ai-providers", (_req: Request, res: Response) => {
    res.json({ providers: getAvailableAiProviders() });
  });

  app.post("/api/generate-quiz", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        images?: ImageInput[];
        sourceText?: string;
        titleHint?: string;
        subjectHint?: string;
        blankDensity?: string;
        difficulty?: string;
        quizStyle?: string;
        examFormat?: string;
        aiEngine?: string;
      };

      const rawImages = Array.isArray(body?.images)
        ? body.images.filter((img) => Boolean(img?.data && img?.mimeType))
        : [];
      const cleanSourceText = String(body?.sourceText || "").trim().slice(0, 12000);
      if (rawImages.length === 0 && cleanSourceText.length < 10) {
        res.status(400).json({
          error: "학습지 사진을 1장 이상 올리거나 10자 이상의 학습 본문을 입력해 주세요.",
        });
        return;
      }
      if (rawImages.length > 12) {
        res.status(400).json({ error: "한 번에 최대 12장까지 일괄 업로드할 수 있습니다." });
        return;
      }

      const images: ImageInput[] = rawImages.map((img) => {
        const mt = String(img.mimeType || "").toLowerCase().trim();
        const safeMime = /^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/.test(mt)
          ? mt === "image/jpg"
            ? "image/jpeg"
            : mt
          : "image/jpeg";
        return {
          mimeType: safeMime,
          data: String(img.data || ""),
          name: img.name ? String(img.name).slice(0, 120) : undefined,
        };
      });

      const ALLOWED_ENGINES: AiEngineId[] = [
        "auto",
        "specialized",
        "gemini",
        "gemini_lite",
        "upstage",
        "openai",
        "claude",
        "groq",
      ];
      const difficulty = normalizeDifficulty(body.difficulty || body.blankDensity);
      const quizStyle = normalizeQuizStyle(body.quizStyle);
      const examFormat = normalizeExamFormat(body.examFormat);
      const difficultyGuide = getDifficultyGuide(difficulty, "photo", quizStyle, examFormat);
      const requestedEngine: AiEngineId = ALLOWED_ENGINES.includes(body.aiEngine as AiEngineId)
        ? (body.aiEngine as AiEngineId)
        : "auto";

      const rulesBlock =
        quizStyle === "exam"
          ? [
              "실전 시험 문제 출제 규칙:",
              "1. 사진 또는 본문의 학습 내용을 단순 요약하지 말고, 실제 학교 중간·기말고사 및 수능/모의평가에 출제되는 완성된 시험 문항으로 출제하세요.",
              "2. textWithBlanks에는 실제 시험 발문을 작성하세요 (예: '다음 설명에 해당하는 현상으로 가장 옳은 것은?', '<보기>에서 옳은 설명만을 있는 대로 고른 것은?', '다음 진술이 옳으면 O, 틀리면 X를 고르시오.').",
              "3. <자료>, 지문, 실험 상황, 또는 '<보기> ㄱ. ... ㄴ. ... ㄷ. ...' 박스가 필요한 문항은 passage 필드에 깔끔하게 분리해 작성하세요.",
              "4. blanks 배열에는 정확히 index: 0인 1개 요소만 넣으세요.",
              "5. multiple_choice는 options에 정답 포함 총 5개 선지를 넣고 정답 순서를 골고루 배치하세요. ox는 answer를 'O' 또는 'X', options를 ['O', 'X']로 넣으세요. short_answer는 options를 []로 두세요.",
              "6. explanation에는 정답 근거뿐 아니라 오답 선지가 왜 틀렸는지도 1~2문장으로 명쾌하게 해설하세요.",
            ]
          : [
              "빈칸 문제 작성 규칙:",
              "1. 사진 또는 본문에 있는 실제 학습 내용(정의, 핵심 개념, 공식, 역사적 사실, 영어/어휘 문장 등)을 왜곡 없이 정확한 한국어(또는 원문 어휘)로 정리하세요.",
              "2. 각 문항의 questionType은 'blank'로 설정하고, textWithBlanks 안에는 반드시 {{0}}, {{1}}, {{2}} ... 형태의 0부터 시작해 1씩 증가하는 번호 플레이스홀더를 넣고 blanks 배열의 index와 1:1로 일치시키세요.",
              "3. 한 문항당 최대 20개까지 빈칸을 넣을 수 있으며, 플레이스홀더 번호가 빠지거나 어긋나면 안 됩니다.",
              "4. 각 blank의 answer는 간결하고 명확한 핵심 단어/구절로 작성하세요 (최대 60자).",
              "5. hint는 암기 모드에서 도움이 되는 짧은 연상 힌트나 초성/품사 단서를 작성하세요.",
              "6. options에는 정답(answer) 1개와 헷갈리기 쉬운 오답 보기 3개를 섞어 총 4개의 문자열 배열로 제공하세요.",
              "7. explanation에는 정답의 원리나 오답 시 기억해야 할 핵심 포인트를 간결히 작성하세요.",
            ];

      const systemInstruction =
        quizStyle === "exam"
          ? "당신은 한국 중·고등 내신 및 수능·모의고사 출제위원급 AI 평가 전문가입니다. 사진 속 개념으로 실제 시험지와 동일한 수준의 객관식(5지선다·<보기> ㄱㄴㄷ형), O/X, 서술·단답형 문항을 JSON으로 반환하세요."
          : "당신은 한국 중·고등 및 대학 학습지/교과서 분석 전문 에듀테크 AI입니다. 선택된 난이도(입문/표준/심화/극한)의 문항 수 및 빈칸 밀도 지침을 엄격히 준수하여 실전 시험 대비용 빈칸 문제를 JSON으로만 반환하세요.";

      const buildPrompt = (textBody: string, hasVisionImages: boolean) => {
        const sourceHeader =
          hasVisionImages && textBody
            ? `업로드된 ${images.length}장의 사진과 함께 제공된 학습 본문을 종합 분석하여`
            : hasVisionImages
            ? `업로드된 ${images.length}장의 학습지/교과서 사진을 순서대로 꼼꼼히 판독하여`
            : `아래 학습 본문 텍스트를 분석하여`;

        return [
          `${sourceHeader} ${
            quizStyle === "exam" ? "실전 시험형 평가 문제" : "빈칸 암기·테스트 문항"
          }를 생성하세요.`,
          body.titleHint ? `사용자 제목 힌트: ${body.titleHint}` : "",
          body.subjectHint ? `사용자 과목 힌트: ${body.subjectHint}` : "",
          textBody ? `\n[학습 본문 텍스트]\n${textBody}` : "",
          "",
          difficultyGuide,
          "",
          ...rulesBlock,
        ]
          .filter(Boolean)
          .join("\n");
      };

      const buildGeminiParts = (textBody: string, includeImages: boolean) => {
        const p: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
        if (includeImages) {
          for (const img of images) {
            p.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.data.replace(/^data:[^;]+;base64,/, ""),
              },
            });
          }
        }
        p.push({ text: buildPrompt(textBody, includeImages && images.length > 0) });
        return p;
      };

      const hasGemini = Boolean(getEnvKey("GEMINI_API_KEY"));
      const openAiKey = getEnvKey("OPENAI_API_KEY");
      const claudeKey = getEnvKey("ANTHROPIC_API_KEY");
      const upstageKey = getEnvKey("UPSTAGE_API_KEY");
      const groqKey = getEnvKey("GROQ_API_KEY");

      const parseAndValidate = (rawText: string): GeneratedQuizResponse => {
        if (!rawText) throw new SyntaxError("Empty AI response");
        const parsed = sanitizeQuizResponse(
          rawText,
          quizStyle === "exam" ? "AI 실전 모의 테스트" : "AI 빈칸 학습 노트",
          "일반 학습",
          quizStyle,
          body.titleHint,
          body.subjectHint
        );
        if (parsed.items.length === 0) {
          throw new SyntaxError("No valid blank items extracted from AI output");
        }
        return parsed;
      };

      // Stage 1 + Stage 2 Specialized Pipeline: dedicated OCR transcription first, then text-only blank structuring
      const runSpecializedTwoStage = async (): Promise<{
        result: GeneratedQuizResponse;
        engineUsed: string;
      }> => {
        let combinedText = cleanSourceText;
        let ocrSource = "";

        if (images.length > 0) {
          const ocrSteps: Array<{ label: string; run: () => Promise<string> }> = [];
          if (upstageKey) {
            ocrSteps.push({
              label: "Upstage 문서 OCR",
              run: () => callUpstageDocumentOcr(upstageKey, images),
            });
          }
          if (hasGemini) {
            ocrSteps.push({
              label: "고속 글자 판독 AI",
              run: () => callGeminiVisionOcr({ model: "gemini-3.1-flash-lite", images }),
            });
            ocrSteps.push({
              label: "정밀 글자 판독 AI",
              run: () => callGeminiVisionOcr({ model: "gemini-4-hydrogen", images }),
            });
          }
          if (openAiKey) {
            ocrSteps.push({
              label: "OpenAI 비전 판독",
              run: () =>
                callOpenAiCompatibleJson({
                  url: "https://api.openai.com/v1/chat/completions",
                  apiKey: openAiKey,
                  model: getEnvKey("OPENAI_MODEL") || "gpt-4o-mini",
                  systemInstruction:
                    "사진 속 모든 한국어·영어·수식·표 텍스트를 오탈자 없이 그대로 전사하세요.",
                  prompt: "사진의 모든 글자를 빠짐없이 원문 그대로 텍스트로 출력하세요.",
                  images,
                  jsonMode: false,
                }),
            });
          }
          if (claudeKey) {
            ocrSteps.push({
              label: "Claude 비전 판독",
              run: () =>
                callAnthropicMessages({
                  apiKey: claudeKey,
                  model: getEnvKey("ANTHROPIC_MODEL") || "claude-3-5-haiku-latest",
                  systemInstruction:
                    "사진 속 모든 한국어·영어·수식·표 텍스트를 오탈자 없이 그대로 전사하세요.",
                  prompt: "사진의 모든 글자를 빠짐없이 원문 그대로 텍스트로 출력하세요.",
                  images,
                }),
            });
          }
          if (groqKey) {
            ocrSteps.push({
              label: "Groq 비전 판독",
              run: () =>
                callOpenAiCompatibleJson({
                  url: "https://api.groq.com/openai/v1/chat/completions",
                  apiKey: groqKey,
                  model: getEnvKey("GROQ_VISION_MODEL") || "meta-llama/llama-4-scout-17b-16e-instruct",
                  systemInstruction:
                    "사진 속 모든 한국어·영어·수식·표 텍스트를 오탈자 없이 그대로 전사하세요.",
                  prompt: "사진의 모든 글자를 빠짐없이 원문 그대로 텍스트로 출력하세요.",
                  images,
                  jsonMode: false,
                }),
            });
          }

          let ocrErr: unknown;
          let transcribed = "";
          for (const step of ocrSteps) {
            try {
              const out = await step.run();
              if (out.trim().length >= 8) {
                transcribed = out.trim();
                ocrSource = step.label;
                break;
              }
            } catch (e) {
              ocrErr = e;
              console.warn(`[specialized OCR] ${step.label} failed:`, getErrorText(e));
            }
          }

          if (!transcribed && !combinedText) {
            throw ocrErr || new Error("사진에서 글자를 충분히 판독하지 못했습니다.");
          }
          combinedText = [transcribed, combinedText].filter(Boolean).join("\n\n").slice(0, 14000);
        }

        const textPrompt = buildPrompt(combinedText, false);
        const textAttempts: Array<{ label: string; run: () => Promise<string> }> = [];
        if (upstageKey) {
          textAttempts.push({
            label: "Upstage Solar",
            run: () =>
              callOpenAiCompatibleJson({
                url: "https://api.upstage.ai/v1/chat/completions",
                apiKey: upstageKey,
                model: getEnvKey("UPSTAGE_MODEL") || "solar-pro",
                systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
                prompt: textPrompt,
              }),
          });
        }
        if (hasGemini) {
          textAttempts.push({
            label: "정밀 분석 AI",
            run: () =>
              callGeminiModelJson({
                model: "gemini-4-hydrogen",
                parts: [{ text: textPrompt }],
                systemInstruction,
              }),
          });
          textAttempts.push({
            label: "고속 경량 AI",
            run: () =>
              callGeminiModelJson({
                model: "gemini-3.1-flash-lite",
                parts: [{ text: textPrompt }],
                systemInstruction,
              }),
          });
        }
        if (openAiKey) {
          textAttempts.push({
            label: "OpenAI",
            run: () =>
              callOpenAiCompatibleJson({
                url: "https://api.openai.com/v1/chat/completions",
                apiKey: openAiKey,
                model: getEnvKey("OPENAI_MODEL") || "gpt-4o-mini",
                systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
                prompt: textPrompt,
              }),
          });
        }
        if (claudeKey) {
          textAttempts.push({
            label: "Claude",
            run: () =>
              callAnthropicMessages({
                apiKey: claudeKey,
                model: getEnvKey("ANTHROPIC_MODEL") || "claude-3-5-haiku-latest",
                systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
                prompt: textPrompt,
              }),
          });
        }
        if (groqKey) {
          textAttempts.push({
            label: "Groq Llama",
            run: () =>
              callOpenAiCompatibleJson({
                url: "https://api.groq.com/openai/v1/chat/completions",
                apiKey: groqKey,
                model: getEnvKey("GROQ_MODEL") || "llama-3.3-70b-versatile",
                systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
                prompt: textPrompt,
              }),
          });
        }

        let lastStage2Err: unknown;
        for (const attempt of textAttempts) {
          try {
            const raw = await attempt.run();
            const parsed = parseAndValidate(raw);
            const label = ocrSource
              ? `${ocrSource} + ${attempt.label}`
              : `2단계 특화 (${attempt.label})`;
            return { result: parsed, engineUsed: label };
          } catch (e) {
            lastStage2Err = e;
            console.warn(`[specialized Stage2] ${attempt.label} failed:`, getErrorText(e));
          }
        }
        throw lastStage2Err || new Error("문항 생성 단계에서 오류가 발생했습니다.");
      };

      const runProviderById = async (
        id: AiEngineId
      ): Promise<{ result: GeneratedQuizResponse; engineUsed: string }> => {
        if (id === "specialized") {
          return runSpecializedTwoStage();
        }
        if (id === "gemini") {
          if (!hasGemini) throw new Error("GEMINI_API_KEY가 등록되지 않았습니다.");
          const raw = await callGeminiModelJson({
            model: "gemini-4-hydrogen",
            parts: buildGeminiParts(cleanSourceText, true),
            systemInstruction,
          });
          return { result: parseAndValidate(raw), engineUsed: "정밀 분석 AI" };
        }
        if (id === "gemini_lite") {
          if (!hasGemini) throw new Error("GEMINI_API_KEY가 등록되지 않았습니다.");
          const raw = await callGeminiModelJson({
            model: "gemini-3.1-flash-lite",
            parts: buildGeminiParts(cleanSourceText, true),
            systemInstruction,
          });
          return { result: parseAndValidate(raw), engineUsed: "고속 경량 AI" };
        }
        if (id === "upstage") {
          if (!upstageKey) throw new Error("UPSTAGE_API_KEY가 등록되지 않았습니다.");
          let combined = cleanSourceText;
          if (images.length > 0) {
            const ocrText = await callUpstageDocumentOcr(upstageKey, images);
            combined = [ocrText, combined].filter(Boolean).join("\n\n").slice(0, 14000);
          }
          const raw = await callOpenAiCompatibleJson({
            url: "https://api.upstage.ai/v1/chat/completions",
            apiKey: upstageKey,
            model: getEnvKey("UPSTAGE_MODEL") || "solar-pro",
            systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
            prompt: buildPrompt(combined, false),
          });
          return { result: parseAndValidate(raw), engineUsed: "Upstage 문서 특화" };
        }
        if (id === "openai") {
          if (!openAiKey) throw new Error("OPENAI_API_KEY가 등록되지 않았습니다.");
          const raw = await callOpenAiCompatibleJson({
            url: "https://api.openai.com/v1/chat/completions",
            apiKey: openAiKey,
            model: getEnvKey("OPENAI_MODEL") || "gpt-4o-mini",
            systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
            prompt: buildPrompt(cleanSourceText, images.length > 0),
            images,
          });
          return { result: parseAndValidate(raw), engineUsed: "OpenAI GPT" };
        }
        if (id === "claude") {
          if (!claudeKey) throw new Error("ANTHROPIC_API_KEY가 등록되지 않았습니다.");
          const raw = await callAnthropicMessages({
            apiKey: claudeKey,
            model: getEnvKey("ANTHROPIC_MODEL") || "claude-3-5-haiku-latest",
            systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
            prompt: buildPrompt(cleanSourceText, images.length > 0),
            images,
          });
          return { result: parseAndValidate(raw), engineUsed: "Claude (Anthropic)" };
        }
        if (id === "groq") {
          if (!groqKey) throw new Error("GROQ_API_KEY가 등록되지 않았습니다.");
          const raw = await callOpenAiCompatibleJson({
            url: "https://api.groq.com/openai/v1/chat/completions",
            apiKey: groqKey,
            model:
              images.length > 0
                ? getEnvKey("GROQ_VISION_MODEL") || "meta-llama/llama-4-scout-17b-16e-instruct"
                : getEnvKey("GROQ_MODEL") || "llama-3.3-70b-versatile",
            systemInstruction: `${systemInstruction}\n${JSON_CONTRACT_INSTRUCTION}`,
            prompt: buildPrompt(cleanSourceText, images.length > 0),
            images,
          });
          return { result: parseAndValidate(raw), engineUsed: "Groq 초고속 엔진" };
        }

        // 'auto': build failover chain prioritizing configured specialized & reliable engines
        const chain: AiEngineId[] = [];
        if (upstageKey && images.length > 0) chain.push("upstage");
        if (hasGemini) {
          // For extreme/hard density on photos, 2-stage specialized avoids JSON truncation
          if (images.length > 0 && (difficulty === "extreme" || difficulty === "hard")) {
            chain.push("specialized", "gemini_lite", "gemini");
          } else {
            chain.push("gemini", "gemini_lite", "specialized");
          }
        }
        if (openAiKey) chain.push("openai");
        if (claudeKey) chain.push("claude");
        if (upstageKey && !chain.includes("upstage")) chain.push("upstage");
        if (groqKey) chain.push("groq");

        if (chain.length === 0) {
          throw new Error("AI 서비스 연결 키가 설정되지 않았습니다. Settings > Secrets 패널을 확인해 주세요.");
        }

        let lastErr: unknown;
        for (const candidate of chain) {
          try {
            return await runProviderById(candidate);
          } catch (err) {
            lastErr = err;
            console.warn(`[auto failover] engine '${candidate}' failed:`, getErrorText(err));
          }
        }
        throw lastErr;
      };

      const { result, engineUsed } = await runProviderById(requestedEngine);
      res.json({ ...result, engineUsed });
    } catch (err: unknown) {
      console.error("Error in /api/generate-quiz:", err);
      const friendly = formatFriendlyGeminiError(
        err,
        "사진을 분석해 문제를 만드는 중 일시적 오류가 발생했습니다. 다시 시도해 주세요."
      );
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/generate-from-wrong-notes", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        wrongNotes?: WrongNoteInput[];
        difficulty?: string;
        quizStyle?: string;
        examFormat?: string;
        titleHint?: string;
        subjectHint?: string;
      };

      const notes = Array.isArray(body?.wrongNotes) ? body.wrongNotes : [];
      if (notes.length === 0) {
        res.status(400).json({ error: "문제 생성에 활용할 오답 노트 항목을 1개 이상 선택해 주세요." });
        return;
      }

      const difficulty = normalizeDifficulty(body.difficulty);
      const quizStyle = normalizeQuizStyle(body.quizStyle);
      const examFormat = normalizeExamFormat(body.examFormat);
      const difficultyGuide = getDifficultyGuide(difficulty, "wrong", quizStyle, examFormat);

      // Sort by wrongCount descending and take up to 35 concepts
      const prioritized = [...notes]
        .sort((a, b) => (b.wrongCount || 1) - (a.wrongCount || 1))
        .slice(0, 35)
        .map((n, idx) => ({
          no: idx + 1,
          subject: String(n.subject || "일반 학습").slice(0, 50),
          conceptAnswer: String(n.correctAnswer || "").slice(0, 120),
          userMistake: String(n.lastUserAnswer || "").slice(0, 120),
          wrongCount: Number(n.wrongCount || 1),
          originalContext: String(n.contextText || "").slice(0, 350),
          explanation: String(n.explanation || "").slice(0, 220),
        }));

      const uniqueSubjects = Array.from(new Set(prioritized.map((n) => n.subject)));
      const inferredSubject =
        body.subjectHint?.trim() ||
        (uniqueSubjects.length === 1 ? uniqueSubjects[0] : "오답 취약 개념");

      const strategyLines =
        quizStyle === "exam"
          ? [
              "실전 시험 문제 출제 전략:",
              "1. 오답 노트의 개념을 단순 빈칸으로 내지 말고, 실제 학교 시험·모의고사 스타일의 완성된 평가 문항(questionType: 'multiple_choice' | 'ox' | 'short_answer')으로 출제하세요.",
              "2. 학생이 실제로 입력했던 오답(userMistake)과 혼동 개념을 5지선다의 매력적인 오답 선지나 <보기> ㄱ·ㄴ·ㄷ 함정 진술에 적극 반영해 다시는 헷갈리지 않게 만드세요.",
              "3. <보기> ㄱ·ㄴ·ㄷ 조합, 실험·사례 제시문, 비교 표/상황 설명이 들어가는 문항은 passage 필드에 <보기> 또는 [자료] 내용을 작성하고, textWithBlanks에는 질문 발문만 깔끔히 작성하세요.",
              "4. blanks 배열에는 정확히 index: 0인 1개의 정답 객체만 넣으세요.",
              "5. multiple_choice는 options에 정답 포함 5개 선지를 골고루 배치하세요. ox는 answer를 'O' 또는 'X', options를 ['O', 'X']로 작성하세요. short_answer는 options를 []로 두세요.",
              "6. explanation에는 정답 이유와 함께 주요 오답 함정이 왜 틀렸는지 명확히 해설하세요.",
            ]
          : [
              "빈칸 변형 출제 전략:",
              "1. 기존 원문을 그대로 복사하지 말고, 원리 비교, 인과 관계 재구성, 사례 적용, 조건 변형, 유사 개념 대조를 활용해 새로운 문장과 문맥을 작성하세요.",
              "2. 사용자가 실제로 입력했던 오답(userMistake)이 있다면, 왜 그 답이 틀리고 correctAnswer가 맞는지 헷갈리는 포인트를 정면으로 찌르는 문제와 4지선다 오답 보기를 만드세요.",
              "3. 관련 있는 여러 오답 개념은 하나의 심화 문항에 엮어서(특히 심화/극한 난이도) 통합 사고형 빈칸 문항으로 확장해도 좋습니다.",
              "4. 각 문항의 questionType은 'blank'로 두고, textWithBlanks 안에는 반드시 {{0}}, {{1}} ... 형태의 0부터 시작하는 번호 플레이스홀더를 넣고 blanks 배열의 index와 정확히 일치시키세요.",
              "5. 각 blank의 answer는 60자 이내의 명확한 정답 키워드로, hint는 연상 힌트로, options는 정답 포함 4개 보기로, explanation은 핵심 해설로 작성하세요.",
            ];

      const prompt = [
        `사용자가 틀렸던 개념(오답 노트)을 바탕으로, 단순 복붙이 아닌 개념을 응용·확장한 ${
          quizStyle === "exam" ? "실제 시험 스타일 평가 문제" : "새로운 빈칸 실전 문제"
        }를 출제하세요.`,
        body.titleHint ? `사용자 제목 힌트: ${body.titleHint}` : "",
        `대표 과목: ${inferredSubject}`,
        "",
        difficultyGuide,
        "",
        "오답 노트 개념 목록 (오답 횟수가 높을수록 우선 집중 출제):",
        JSON.stringify(prioritized, null, 2),
        "",
        ...strategyLines,
      ]
        .filter(Boolean)
        .join("\n");

      const ai = getAiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            systemInstruction:
              quizStyle === "exam"
                ? "당신은 학생의 오답 약점을 정확히 파고드는 내신·수능 실전 시험 출제 전문가입니다. 단순 암기 문장이 아닌, 실제 시험지와 똑같은 객관식(5지선다·<보기> 조합), O/X, 서술·단답형 문제를 JSON으로 생성하세요."
                : "당신은 학생의 오답 패턴을 분석해 취약 개념을 완벽히 교정해 주는 변형 문제 출제 전문가입니다. 단순 암기가 아닌 변형·응용 문맥으로 새로운 빈칸 테스트를 JSON으로 생성하세요.",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: quizResponseSchema,
          },
        })
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(503).json({ error: "AI 응답이 비어 있습니다. 잠시 후 다시 시도해 주세요." });
        return;
      }

      const result = sanitizeQuizResponse(
        rawText,
        quizStyle === "exam"
          ? `${inferredSubject} 오답 공략 실전 모의고사`
          : `${inferredSubject} 오답 집중 변형 테스트`,
        inferredSubject,
        quizStyle,
        body.titleHint,
        body.subjectHint || inferredSubject
      );

      if (result.items.length === 0) {
        res.status(422).json({
          error: "오답 개념으로 새 문제를 생성하지 못했습니다. 다른 오답 항목을 포함해 다시 시도해 주세요.",
        });
        return;
      }

      res.json(result);
    } catch (err: unknown) {
      console.error("Error in /api/generate-from-wrong-notes:", err);
      const friendly = formatFriendlyGeminiError(
        err,
        "오답 기반 문제를 생성하는 중 일시적 오류가 발생했습니다. 다시 시도해 주세요."
      );
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/feedback", async (req: Request, res: Response) => {
    try {
      const stats = req.body as FeedbackStatsInput;
      if (!stats || typeof stats.avgAccuracy !== "number") {
        res.status(400).json({ error: "학습 분석 데이터가 올바르지 않습니다." });
        return;
      }

      const ai = getAiClient();
      const prompt = [
        "다음 사용자의 최근 학습 시간, 성취도, 오답 현황 데이터를 분석하여 개인화된 학습 피드백과 오늘의 적정 학습 목표를 추천해 주세요.",
        "",
        `- 오늘 공부 시간: ${stats.todayMinutes}분 (오늘 완료한 빈칸: ${stats.todayBlanks}개)`,
        `- 최근 7일 누적 공부 시간: ${stats.totalMinutes7d}분`,
        `- 평균 정답률: ${stats.avgAccuracy}%`,
        `- 연속 학습일(스트릭): ${stats.streakDays}일`,
        `- 현재 오답 노트 미해결 항목: ${stats.activeWrongCount}개 (마스터 완료: ${stats.masteredWrongCount}개)`,
        `- 기존 일일 목표: ${stats.currentGoalMinutes}분 / 빈칸 ${stats.currentGoalBlanks}개`,
        `- 과목별 성취: ${JSON.stringify(stats.subjectBreakdown || [])}`,
        `- 최근 자주 틀린 키워드: ${(stats.recentWrongTopics || []).slice(0, 8).join(", ") || "없음"}`,
        "",
        "지침:",
        "1. 사용자의 실제 수치(공부 시간, 정답률, 스트릭, 과목별 강약)를 구체적으로 언급하며 격려와 전략을 제시하세요.",
        "2. 성취도가 낮거나 오답이 쌓였다면 무리하지 않는 복습 위주의 현실적인 목표(15~45분)를, 꾸준히 달성 중이라면 점진적 도전 목표를 추천하세요.",
        "3. recommendedMinutes는 10~180 사이 정수, recommendedBlanks는 5~150 사이 정수로 반환하세요.",
      ].join("\n");

      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            systemInstruction:
              "당신은 자기주도 학습 루틴 코치입니다. 따뜻하지만 데이터에 기반한 명확한 한국어 학습 피드백과 실현 가능한 일일 목표를 JSON으로 제공하세요.",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summaryFeedback: { type: Type.STRING },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                focusAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedMinutes: { type: Type.INTEGER },
                recommendedBlanks: { type: Type.INTEGER },
                routineTip: { type: Type.STRING },
              },
              required: [
                "summaryFeedback",
                "strengths",
                "focusAreas",
                "recommendedMinutes",
                "recommendedBlanks",
                "routineTip",
              ],
            },
          },
        })
      );

      const rawText = stripJsonFences(response.text ?? "");
      const parsed = JSON.parse(rawText) as {
        summaryFeedback?: string;
        strengths?: string[];
        focusAreas?: string[];
        recommendedMinutes?: number;
        recommendedBlanks?: number;
        routineTip?: string;
      };

      const recMin = Math.min(180, Math.max(10, Math.round(Number(parsed.recommendedMinutes) || 25)));
      const recBlanks = Math.min(150, Math.max(5, Math.round(Number(parsed.recommendedBlanks) || 20)));

      res.json({
        summaryFeedback: String(parsed.summaryFeedback || "오늘도 꾸준히 학습 루틴을 이어가고 있어요.").slice(0, 1900),
        strengths: (Array.isArray(parsed.strengths) && parsed.strengths.length > 0
          ? parsed.strengths
          : ["꾸준한 학습 기록 유지"]
        )
          .slice(0, 4)
          .map((s) => String(s).slice(0, 200)),
        focusAreas: (Array.isArray(parsed.focusAreas) && parsed.focusAreas.length > 0
          ? parsed.focusAreas
          : ["오답 노트 핵심 개념 1회독 복습"]
        )
          .slice(0, 4)
          .map((s) => String(s).slice(0, 200)),
        recommendedMinutes: recMin,
        recommendedBlanks: recBlanks,
        routineTip: String(parsed.routineTip || "매일 같은 시간 15분만 투자해도 장기 기억 전환율이 크게 올라갑니다.").slice(
          0,
          550
        ),
      });
    } catch (err: unknown) {
      console.error("Error in /api/feedback:", err);
      const friendly = formatFriendlyGeminiError(
        err,
        "AI 학습 피드백을 생성하는 중 일시적 오류가 발생했습니다. 다시 시도해 주세요."
      );
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`BlankNote server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server error:", err);
  process.exit(1);
});
