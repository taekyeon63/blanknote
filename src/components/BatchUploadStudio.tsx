import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Coins,
  Cpu,
  FileText,
  ImagePlus,
  Loader2,
  Lock,
  MousePointerClick,
  Plus,
  ScanText,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import type {
  BlankItem,
  BlankTest,
  ExamFormatPreset,
  QuizDifficulty,
  QuizStyle,
  WrongNote,
} from '../types';
import { compressStudyImage, type CompressedImageResult } from '../utils/imageCompress';
import { formatUiError, postJsonWithRetry } from '../utils/apiClient';
import {
  attachLocalDistractorOptions,
  generateLocalBlankItems,
  generateLocalExamItems,
  generateLocalWrongNotesQuiz,
  inferTitleAndSubjectFromText,
  recognizeImagesLocally,
  type OcrLanguageMode,
  type OcrLayoutMode,
} from '../utils/localBlankGenerator';
import {
  AddBlankItemButton,
  BlankPositionEditor,
  createEmptyBlankItem,
} from './BlankPositionEditor';

interface BatchUploadStudioProps {
  wrongNotes: WrongNote[];
  userCoins: number;
  isAdmin?: boolean;
  isRestricted?: boolean;
  createMissionDoneToday?: boolean;
  aiDisabled?: boolean;
  localDisabled?: boolean;
  maintenanceMessage?: string;
  onSpendAiCoins: (description: string) => Promise<boolean>;
  onSaveTest: (params: {
    title: string;
    subject: string;
    sourcePageCount: number;
    items: BlankItem[];
  }) => Promise<BlankTest>;
  onAfterCreateTest?: (test: BlankTest) => Promise<void>;
  onStartStudy: (test: BlankTest, mode: 'memorize' | 'test') => void;
  onGoMissions?: () => void;
}

const BLANK_DIFFICULTY_OPTIONS: Array<{
  id: QuizDifficulty;
  label: string;
  perItem: string;
  totalRange: string;
  desc: string;
}> = [
  {
    id: 'easy',
    label: '입문',
    perItem: '문항당 1개',
    totalRange: '총 5~10빈칸',
    desc: '가장 기초적인 핵심 단어 1개만 가볍게 출제합니다.',
  },
  {
    id: 'medium',
    label: '표준',
    perItem: '문항당 2~4개',
    totalRange: '총 20~50빈칸',
    desc: '내신·모의고사 대비용 핵심 용어와 인과 개념을 균형 있게 뚫습니다.',
  },
  {
    id: 'hard',
    label: '심화',
    perItem: '문항당 5~9개',
    totalRange: '총 80~200빈칸',
    desc: '세부 조건, 수치, 원리, 비교 키워드까지 고밀도로 촘촘히 출제합니다.',
  },
  {
    id: 'extreme',
    label: '극한 (백지)',
    perItem: '문항당 8~18개+',
    totalRange: '총 180~500+빈칸',
    desc: '조사·접속사 외 거의 모든 핵심 어휘·전공 용어를 빈칸으로 만드는 초고밀도 백지 모드입니다.',
  },
];

const EXAM_DIFFICULTY_OPTIONS: Array<{
  id: QuizDifficulty;
  label: string;
  perItem: string;
  totalRange: string;
  desc: string;
}> = [
  {
    id: 'easy',
    label: '입문',
    perItem: '개념 확인',
    totalRange: '6~10문항',
    desc: '핵심 정의와 원리를 정확히 알고 있는지 묻는 기본 실전 문제입니다.',
  },
  {
    id: 'medium',
    label: '표준',
    perItem: '내신 실전',
    totalRange: '10~16문항',
    desc: '학교 내신·모의평가 중간 난도로, 헷갈리는 오답 선지가 포함됩니다.',
  },
  {
    id: 'hard',
    label: '심화',
    perItem: '<보기> 추론',
    totalRange: '14~22문항',
    desc: '<보기> ㄱ·ㄴ·ㄷ 조합형, 상황 변형, 함정 선지 비교 등 변별력 문항입니다.',
  },
  {
    id: 'extreme',
    label: '극한 (킬러)',
    perItem: '고난도 모의고사',
    totalRange: '18~30문항',
    desc: '복합 개념 융합, 예외 조건, 정교한 역설 함정을 모두 출제합니다.',
  },
];

const EXAM_FORMAT_OPTIONS: Array<{ id: ExamFormatPreset; label: string }> = [
  { id: 'mixed', label: '실전 혼합' },
  { id: 'multiple_choice', label: '5지선다' },
  { id: 'short_answer', label: '단답·서술형' },
  { id: 'ox', label: 'O/X 판별' },
];

type AiEngineId =
  | 'auto'
  | 'specialized'
  | 'gemini_lite'
  | 'gemini'
  | 'upstage'
  | 'openai'
  | 'claude'
  | 'groq';

interface AiProviderOption {
  id: AiEngineId;
  label: string;
  badge?: string;
  available: boolean;
  description: string;
}

const DEFAULT_AI_PROVIDERS: AiProviderOption[] = [
  {
    id: 'auto',
    label: '자동 최적 전환',
    badge: '추천',
    available: true,
    description: '오류·혼잡 시 다른 AI와 2단계 특화 엔진으로 자동 전환해 안정적으로 출제합니다.',
  },
  {
    id: 'specialized',
    label: '글자 인식·빈칸 특화',
    badge: '2단계 정밀',
    available: true,
    description: '1단계 사진 글자 정밀 판독 후 2단계 빈칸·시험 출제로 오타와 JSON 오류를 줄입니다.',
  },
  {
    id: 'gemini_lite',
    label: '고속 경량 AI',
    available: true,
    description: '빠른 응답과 여유로운 처리량으로 지연·오류를 최소화합니다.',
  },
  {
    id: 'gemini',
    label: '정밀 분석 AI',
    available: true,
    description: '복잡한 지문·수능형 보기를 정교하게 분석해 출제합니다.',
  },
];

export const BatchUploadStudio: React.FC<BatchUploadStudioProps> = ({
  wrongNotes,
  userCoins,
  isAdmin = false,
  isRestricted = false,
  createMissionDoneToday = false,
  aiDisabled = false,
  localDisabled = false,
  maintenanceMessage,
  onSpendAiCoins,
  onSaveTest,
  onAfterCreateTest,
  onStartStudy,
  onGoMissions,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const localOcrInputRef = useRef<HTMLInputElement>(null);

  const [sourceMode, setSourceMode] = useState<'ai' | 'photo' | 'wrong' | 'local'>(() => {
    if (!aiDisabled && !isRestricted && (isAdmin || userCoins >= 10)) return 'ai';
    return localDisabled ? 'photo' : 'photo';
  });
  const [aiEngine, setAiEngine] = useState<AiEngineId>('auto');
  const [aiProviders, setAiProviders] = useState<AiProviderOption[]>(DEFAULT_AI_PROVIDERS);
  const [quizStyle, setQuizStyle] = useState<QuizStyle>('blank');
  const [examFormat, setExamFormat] = useState<ExamFormatPreset>('mixed');
  const [images, setImages] = useState<CompressedImageResult[]>([]);
  const [aiSourceText, setAiSourceText] = useState('');
  const [localSourceText, setLocalSourceText] = useState('');
  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguageMode>('kor+eng');
  const [ocrLayout, setOcrLayout] = useState<OcrLayoutMode>('auto');
  const [ocrEnhance, setOcrEnhance] = useState(true);
  const [showRecognizedEditor, setShowRecognizedEditor] = useState(false);
  const [isRunningOcr, setIsRunningOcr] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{ label: string; percent: number } | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('medium');

  // Wrong-note source controls
  const [wrongScope, setWrongScope] = useState<'active' | 'all'>('active');
  const [wrongSubjectFilter, setWrongSubjectFilter] = useState('전체');
  const [excludedNoteIds, setExcludedNoteIds] = useState<Record<string, boolean>>({});

  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [draftItems, setDraftItems] = useState<BlankItem[] | null>(null);
  const [generatedSourcePages, setGeneratedSourcePages] = useState(0);

  useEffect(() => {
    if (aiDisabled && sourceMode === 'ai') {
      setSourceMode(localDisabled ? 'photo' : 'local');
    }
  }, [aiDisabled, localDisabled, sourceMode]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ai-providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { providers?: AiProviderOption[] } | null) => {
        if (!cancelled && data && Array.isArray(data.providers) && data.providers.length > 0) {
          setAiProviders(data.providers);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const wrongSubjects = useMemo(() => {
    const set = new Set<string>();
    wrongNotes.forEach((n) => set.add(n.subject));
    return ['전체', ...Array.from(set)];
  }, [wrongNotes]);

  const candidateWrongNotes = useMemo(() => {
    return wrongNotes
      .filter((n) => (wrongScope === 'active' ? n.status === 'active' : true))
      .filter((n) => (wrongSubjectFilter === '전체' ? true : n.subject === wrongSubjectFilter))
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, 35);
  }, [wrongNotes, wrongScope, wrongSubjectFilter]);

  const selectedWrongNotes = useMemo(
    () => candidateWrongNotes.filter((n) => !excludedNoteIds[n.id]),
    [candidateWrongNotes, excludedNoteIds]
  );

  const difficultyOptions =
    quizStyle === 'exam' ? EXAM_DIFFICULTY_OPTIONS : BLANK_DIFFICULTY_OPTIONS;
  const activeDifficultyMeta =
    difficultyOptions.find((d) => d.id === difficulty) || difficultyOptions[1];

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setNotice(null);
    setIsCompressing(true);

    try {
      const remainingSlots = Math.max(0, 12 - images.length);
      if (remainingSlots <= 0) {
        setNotice('이미지는 한 번에 최대 12장까지 업로드할 수 있습니다.');
        return;
      }

      const selected = Array.from(fileList)
        .filter(
          (f) =>
            f.type.startsWith('image/') ||
            (!f.type && /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name))
        )
        .slice(0, remainingSlots);

      if (selected.length === 0) {
        setError('이미지 파일(JPG, PNG, WEBP 등)만 업로드할 수 있으며 최대 12장까지 가능합니다.');
        return;
      }

      const maxEdge = 1400;
      const quality = 0.85;

      const settled = await Promise.allSettled(
        selected.map((f) => compressStudyImage(f, maxEdge, quality))
      );

      const compressed: CompressedImageResult[] = [];
      let failedCount = 0;
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          compressed.push(res.value);
        } else {
          failedCount += 1;
        }
      }

      if (compressed.length > 0) {
        setImages((prev) => [...prev, ...compressed].slice(0, 12));
      }
      if (failedCount > 0 && compressed.length > 0) {
        setNotice(
          `이미지 ${failedCount}장을 제외한 ${compressed.length}장을 불러왔습니다. (지원되지 않는 파일 형식 제외)`
        );
      } else if (failedCount > 0 && compressed.length === 0) {
        setError('선택한 이미지를 불러올 수 없습니다. JPG 또는 PNG 파일로 시도해 주세요.');
      }
    } catch (err: unknown) {
      setError(formatUiError(err, '이미지를 처리하지 못했습니다.'));
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const removeImage = (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  const handleRunLocalOcr = async (targetImages: CompressedImageResult[]) => {
    if (localDisabled) {
      setError('현재 직접·텍스트 빈칸 만들기 기능이 점검 중입니다.');
      return;
    }
    if (targetImages.length === 0) {
      setError('글자를 추출할 사진을 1장 이상 선택해 주세요.');
      return;
    }

    setError(null);
    setNotice(null);
    setIsRunningOcr(true);
    setOcrProgress({ label: '사진 글자 추출 준비 중...', percent: 5 });

    try {
      const recognized = await recognizeImagesLocally(
        targetImages,
        (label, percent) => {
          setOcrProgress({ label, percent });
        },
        {
          language: ocrLanguage,
          enhanceImage: ocrEnhance,
          layoutMode: ocrLayout,
        }
      );

      if (!recognized.trim()) {
        setError('사진에서 글자를 충분히 찾지 못했습니다. 더 선명한 사진을 올리거나 아래 입력 칸에 직접 적어 주세요.');
        return;
      }

      setLocalSourceText((prev) => (prev.trim() ? `${prev.trim()}\n\n${recognized}` : recognized));
      setNotice(
        `사진 ${targetImages.length}장에서 글자를 추출해 아래 입력 칸에 넣었습니다. 오타를 다듬거나 [단어]로 괄호를 치고 빈칸을 만들어 보세요.`
      );
    } catch (err: unknown) {
      setError(formatUiError(err, '사진에서 글자를 읽는 중 오류가 발생했습니다.'));
    } finally {
      setIsRunningOcr(false);
      setOcrProgress(null);
      if (localOcrInputRef.current) localOcrInputRef.current.value = '';
    }
  };

  const handleLocalOcrFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setNotice(null);
    setIsCompressing(true);

    try {
      const selected = Array.from(fileList)
        .filter(
          (f) =>
            f.type.startsWith('image/') ||
            (!f.type && /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name))
        )
        .slice(0, 6);

      if (selected.length === 0) {
        setError('이미지 파일(JPG, PNG, WEBP 등)만 선택할 수 있습니다.');
        return;
      }

      const settled = await Promise.allSettled(
        selected.map((f) => compressStudyImage(f, 1400, 0.85))
      );
      const compressed: CompressedImageResult[] = [];
      for (const res of settled) {
        if (res.status === 'fulfilled') compressed.push(res.value);
      }

      if (compressed.length === 0) {
        setError('선택한 이미지를 불러올 수 없습니다.');
        return;
      }

      setIsCompressing(false);
      await handleRunLocalOcr(compressed);
    } catch (err: unknown) {
      setError(formatUiError(err, '이미지를 처리하지 못했습니다.'));
    } finally {
      setIsCompressing(false);
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setNotice(null);

    if (sourceMode === 'local') {
      if (localDisabled) {
        setError('현재 직접·텍스트 빈칸 만들기 기능이 점검 중입니다.');
        return;
      }
      if (!localSourceText.trim()) {
        setError('학습 본문 텍스트를 입력하거나 위 버튼으로 사진에서 글자를 먼저 추출해 주세요.');
        return;
      }

      setIsGenerating(true);
      try {
        const items =
          quizStyle === 'exam'
            ? generateLocalExamItems(localSourceText, difficulty, examFormat)
            : generateLocalBlankItems(localSourceText, difficulty);
        if (items.length === 0) {
          setError(
            '문항으로 만들 수 있는 문장을 찾지 못했습니다. 최소 6글자 이상의 문장을 입력하거나 [정답]처럼 대괄호로 직접 표시해 주세요.'
          );
          return;
        }
        const inferred = inferTitleAndSubjectFromText(
          localSourceText,
          quizStyle === 'exam' ? '직접 만든 실전 테스트' : '직접 만든 빈칸 노트',
          '직접 제작'
        );
        setTitle(title.trim() || inferred.title);
        setSubject(subject.trim() || inferred.subject);
        setGeneratedSourcePages(0);
        setDraftItems(items);
        setNotice(
          quizStyle === 'exam'
            ? `총 ${items.length}개 실전 시험 문항을 생성했습니다. 내용을 확인·수정한 뒤 저장해 보세요.`
            : `총 ${items.length}개 문항을 생성했습니다. 아래에서 단어를 클릭해 빈칸 위치를 자유롭게 옮기거나 추가할 수 있습니다.`
        );
      } finally {
        setIsGenerating(false);
      }
      return;
    }

    if (sourceMode === 'ai') {
      if (aiDisabled) {
        setError(
          maintenanceMessage ||
            '현재 관리자가 AI 빈칸 테스트 출제 기능을 점검 중입니다. 무료 사진/직접 모드를 이용해 주세요.'
        );
        return;
      }
      if (!isAdmin && isRestricted) {
        setError('현재 계정은 AI 출제 이용이 제한된 상태입니다. 무료 모드를 이용해 주세요.');
        return;
      }
      if (!isAdmin && userCoins < 10) {
        setError(
          `AI 빈칸 테스트 출제에는 10코인이 필요합니다 (현재 보유 ${userCoins}코인). 미션을 완료해 코인을 모으거나 무료 사진·직접 모드를 이용해 주세요.`
        );
        return;
      }
      const cleanAiText = aiSourceText.trim();
      if (images.length === 0 && cleanAiText.length < 10) {
        setError('AI로 출제하려면 사진을 1장 이상 올리거나 학습 본문 텍스트를 10자 이상 입력해 주세요.');
        return;
      }

      setIsGenerating(true);
      const activeProviderMeta = aiProviders.find((p) => p.id === aiEngine);
      setGenerationProgress(
        images.length > 0
          ? `${activeProviderMeta?.label || 'AI'}로 사진 ${images.length}장을 분석하는 중...`
          : `${activeProviderMeta?.label || 'AI'}로 본문을 분석하여 출제하는 중...`
      );

      try {
        const aggregatedItems: BlankItem[] = [];
        const enginesUsed = new Set<string>();
        let suggestedTitle = title.trim();
        let suggestedSubject = subject.trim();

        if (images.length > 0) {
          const BATCH_SIZE = difficulty === 'hard' || difficulty === 'extreme' ? 1 : 2;
          const totalBatches = Math.ceil(images.length / BATCH_SIZE);
          for (let b = 0; b < totalBatches; b++) {
            const chunk = images.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
            setGenerationProgress(
              totalBatches > 1
                ? `${activeProviderMeta?.label || 'AI'} 출제 중 (${b + 1}/${totalBatches} 묶음)...`
                : aiEngine === 'specialized'
                ? '1단계 글자 정밀 판독 후 2단계 빈칸을 구성하는 중...'
                : 'AI가 핵심 문항과 빈칸을 출제하는 중...'
            );
            const res = await postJsonWithRetry<{
              title?: string;
              subject?: string;
              items?: BlankItem[];
              engineUsed?: string;
            }>('/api/generate-quiz', {
              images: chunk.map((img) => ({ data: img.data, mimeType: img.mimeType })),
              sourceText: b === 0 && cleanAiText ? cleanAiText : undefined,
              titleHint: suggestedTitle || undefined,
              subjectHint: suggestedSubject || undefined,
              difficulty,
              quizStyle,
              examFormat,
              aiEngine,
            });
            if (!suggestedTitle && res.title) suggestedTitle = res.title;
            if (!suggestedSubject && res.subject) suggestedSubject = res.subject;
            if (res.engineUsed) enginesUsed.add(res.engineUsed);
            if (Array.isArray(res.items)) {
              aggregatedItems.push(...res.items);
            }
          }
        } else {
          const res = await postJsonWithRetry<{
            title?: string;
            subject?: string;
            items?: BlankItem[];
            engineUsed?: string;
          }>('/api/generate-quiz', {
            images: [],
            sourceText: cleanAiText,
            titleHint: suggestedTitle || undefined,
            subjectHint: suggestedSubject || undefined,
            difficulty,
            quizStyle,
            examFormat,
            aiEngine,
          });
          if (!suggestedTitle && res.title) suggestedTitle = res.title;
          if (!suggestedSubject && res.subject) suggestedSubject = res.subject;
          if (res.engineUsed) enginesUsed.add(res.engineUsed);
          if (Array.isArray(res.items)) {
            aggregatedItems.push(...res.items);
          }
        }

        const normalizedItems: BlankItem[] = [];
        let runningBlanks = 0;
        for (const item of aggregatedItems) {
          if (normalizedItems.length >= 80) break;
          const itemBlanks = item.blanks || [];
          if (itemBlanks.length === 0) continue;
          if (runningBlanks + itemBlanks.length > 950 && normalizedItems.length > 0) {
            break;
          }
          normalizedItems.push({
            ...item,
            id: `item_${normalizedItems.length + 1}`,
          });
          runningBlanks += itemBlanks.length;
        }

        if (normalizedItems.length === 0) {
          throw new Error('AI가 출제 가능한 문항을 찾지 못했습니다. 사진이나 본문을 조금 더 보강해 다시 시도해 주세요.');
        }

        const finalTitle =
          suggestedTitle || (quizStyle === 'exam' ? 'AI 출제 실전 모의 테스트' : 'AI 출제 빈칸 테스트');
        const finalSubject = suggestedSubject || '일반 학습';

        // Only deduct 10 coins AFTER AI generation succeeds (admins spend 0)
        await onSpendAiCoins(`AI ${quizStyle === 'exam' ? '실전 시험' : '빈칸 테스트'} 출제 (${finalTitle})`);

        const engineSummary =
          enginesUsed.size > 0 ? `[${Array.from(enginesUsed).join(' · ')}] ` : '';

        setTitle(finalTitle);
        setSubject(finalSubject);
        setGeneratedSourcePages(images.length);
        setDraftItems(normalizedItems);
        setNotice(
          isAdmin
            ? `${engineSummary}관리자 무제한 모드로 ${normalizedItems.length}문항을 출제했습니다. (코인 차감 없음)`
            : createMissionDoneToday
            ? `${engineSummary}10코인을 사용해 ${normalizedItems.length}문항을 출제했습니다. 아래에서 빈칸 위치·정답을 수정한 뒤 저장해 보세요.`
            : `${engineSummary}10코인을 사용해 ${normalizedItems.length}문항을 출제했습니다. 저장하면 오늘 만들기 미션 +5코인이 적립됩니다.`
        );
      } catch (err: unknown) {
        setError(
          formatUiError(
            err,
            'AI 문제 출제 중 오류가 발생했습니다. 특화 2단계 모드로 재시도하거나 무료 사진·직접 모드를 이용해 주세요.'
          )
        );
      } finally {
        setIsGenerating(false);
        setGenerationProgress(null);
      }
      return;
    }

    if (sourceMode === 'photo') {
      if (images.length === 0) {
        setError('먼저 학습지나 교과서 사진을 1장 이상 추가해 주세요.');
        return;
      }
      setIsGenerating(true);
      setGenerationProgress(`사진 ${images.length}장에서 글자를 읽을 준비를 하는 중...`);

      try {
        const recognizedText = await recognizeImagesLocally(
          images,
          (label, percent) => {
            setGenerationProgress(`${label} (${percent}%)`);
          },
          {
            language: ocrLanguage,
            enhanceImage: ocrEnhance,
            layoutMode: ocrLayout,
          }
        );

        if (!recognizedText.trim()) {
          throw new Error(
            "사진에서 글자를 충분히 찾지 못했습니다. 글씨가 더 선명하게 찍힌 사진으로 다시 시도하거나 '직접·텍스트로 만들기' 탭에서 본문을 입력해 주세요."
          );
        }

        setLocalSourceText(recognizedText);
        setGenerationProgress('읽어낸 문장에서 핵심 문항을 구성하는 중...');

        const rawGenerated =
          quizStyle === 'exam'
            ? generateLocalExamItems(recognizedText, difficulty, examFormat)
            : generateLocalBlankItems(recognizedText, difficulty);

        // Normalize IDs and keep within Firestore limits (<= 80 items, <= 950 blanks)
        const normalizedItems: BlankItem[] = [];
        let runningBlanks = 0;
        for (const item of rawGenerated) {
          if (normalizedItems.length >= 80) break;
          const itemBlanks = item.blanks || [];
          if (itemBlanks.length === 0) continue;
          if (runningBlanks + itemBlanks.length > 950 && normalizedItems.length > 0) {
            break;
          }
          normalizedItems.push({
            ...item,
            id: `item_${normalizedItems.length + 1}`,
          });
          runningBlanks += itemBlanks.length;
        }

        if (normalizedItems.length === 0) {
          throw new Error(
            "사진 속 글자에서 문제로 만들 문장을 구성하지 못했습니다. '직접·텍스트로 만들기' 탭으로 이동해 추출된 텍스트를 다듬고 [단어]를 표시해 보세요."
          );
        }

        const inferred = inferTitleAndSubjectFromText(
          recognizedText,
          quizStyle === 'exam' ? '사진 실전 모의 테스트' : '사진 빈칸 학습 노트',
          '일반 학습'
        );

        setTitle(title.trim() || inferred.title);
        setSubject(subject.trim() || inferred.subject);
        setGeneratedSourcePages(images.length);
        setShowRecognizedEditor(false);
        setDraftItems(normalizedItems);
        setNotice(
          `사용량 제한 없이 사진 ${images.length}장에서 ${normalizedItems.length}개 문항을 생성했습니다. 오타가 있다면 아래에서 바로 수정하거나 '추출된 원문 확인·재생성'을 이용해 주세요.`
        );
      } catch (err: unknown) {
        setError(
          formatUiError(
            err,
            '사진에서 문항을 생성하지 못했습니다. 더 선명한 사진으로 시도하거나 본문을 직접 입력해 주세요.'
          )
        );
      } finally {
        setIsGenerating(false);
        setGenerationProgress(null);
      }
      return;
    }

    if (selectedWrongNotes.length === 0) {
      setError('문제로 만들 오답 노트 개념을 1개 이상 선택해 주세요.');
      return;
    }

    setIsGenerating(true);
    setGenerationProgress('틀린 개념을 바탕으로 맞춤형 문항을 구성하는 중...');
    try {
      const generated = generateLocalWrongNotesQuiz({
        wrongNotes: selectedWrongNotes,
        difficulty,
        quizStyle,
        examFormat,
        titleHint: title.trim() || undefined,
        subjectHint:
          subject.trim() || (wrongSubjectFilter !== '전체' ? wrongSubjectFilter : undefined),
      });

      if (generated.items.length === 0) {
        throw new Error('선택한 오답 항목으로 문항을 구성하지 못했습니다.');
      }

      setTitle(generated.title);
      setSubject(generated.subject);
      setGeneratedSourcePages(0);
      setDraftItems(generated.items);
    } catch (err: unknown) {
      setError(
        formatUiError(err, '오답 기반 문제 생성 중 오류가 발생했습니다. 다시 시도해 주세요.')
      );
    } finally {
      setIsGenerating(false);
      setGenerationProgress(null);
    }
  };

  const handleUpdateDraftItem = (itemIdx: number, updated: BlankItem) => {
    setDraftItems((prev) => {
      if (!prev) return prev;
      return prev.map((item, i) => (i === itemIdx ? updated : item));
    });
  };

  const handleRemoveDraftItem = (itemIdx: number) => {
    setDraftItems((prev) => {
      if (!prev) return prev;
      return prev.filter((_, i) => i !== itemIdx);
    });
  };

  const handleSave = async (launchMode?: 'memorize' | 'test') => {
    if (!draftItems || draftItems.length === 0) {
      setError('저장할 문항이 최소 1개 이상 필요합니다.');
      return;
    }
    const validItems = draftItems.filter((it) => it.blanks.length > 0);
    if (validItems.length === 0) {
      setError('빈칸 또는 정답이 1개 이상 지정된 문항이 최소 1개 필요합니다.');
      return;
    }
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const enrichedItems = attachLocalDistractorOptions(
        validItems.map((it, idx) => ({
          ...it,
          id: it.id || `item_${idx + 1}`,
        }))
      );
      const saved = await onSaveTest({
        title: title.trim() || '새 빈칸 학습 노트',
        subject: subject.trim() || '일반 학습',
        sourcePageCount: generatedSourcePages,
        items: enrichedItems,
      });
      if (onAfterCreateTest) {
        await onAfterCreateTest(saved).catch(() => undefined);
      }
      if (launchMode) {
        onStartStudy(saved, launchMode);
      } else {
        setDraftItems(null);
        setImages([]);
        setAiSourceText('');
        setLocalSourceText('');
        setTitle('');
        setSubject('');
      }
    } catch (err: unknown) {
      setError(formatUiError(err, '테스트 저장 중 일시적 오류가 발생했습니다. 다시 시도해 주세요.'));
    } finally {
      setIsSaving(false);
    }
  };

  const totalDraftBlanks = (draftItems || []).reduce((acc, it) => acc + it.blanks.length, 0);
  const draftIsExam = (draftItems || []).some(
    (it) => it.questionType && it.questionType !== 'blank'
  );

  const isCurrentModeLocked =
    (sourceMode === 'local' && localDisabled) || (sourceMode === 'ai' && aiDisabled);
  const hasEnoughAiCoins = isAdmin || userCoins >= 10;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            빈칸 · 문제 만들기
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            AI 정밀 출제(10코인) 또는 무료 사진·텍스트·오답 모드로 빈칸 암기 노트와 실전 시험을 만듭니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums">
            <Coins className="w-4 h-4 text-amber-500 shrink-0" />
            {isAdmin ? (
              <span>관리자 · 코인 무제한</span>
            ) : (
              <span>
                보유 <strong className="font-bold text-slate-900 dark:text-slate-100">{userCoins}</strong>코인
              </span>
            )}
          </div>
          {draftItems && (
            <button
              type="button"
              onClick={() => setDraftItems(null)}
              className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-4"
            >
              다시 설정하기
            </button>
          )}
        </div>
      </div>

      {!draftItems && (
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 max-w-full">
          <button
            type="button"
            onClick={() => {
              setSourceMode('ai');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap tabular-nums ${
              sourceMode === 'ai'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI 빈칸·시험 출제 ({isAdmin ? '무제한' : '10코인'})
            {aiDisabled ? ' · 점검중' : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceMode('photo');
              setError(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              sourceMode === 'photo'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            사진 자동 출제 (무료)
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceMode('wrong');
              setError(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap tabular-nums ${
              sourceMode === 'wrong'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            오답 복습 출제 ({wrongNotes.filter((n) => n.status === 'active').length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceMode('local');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              sourceMode === 'local'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            직접·텍스트로 만들기{localDisabled ? ' (점검중)' : ''}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 space-y-2.5"
        >
          <p>{error}</p>
          {sourceMode === 'ai' && !draftItems && (
            <div className="flex flex-wrap items-center gap-2">
              {aiEngine !== 'specialized' && (
                <button
                  type="button"
                  onClick={() => {
                    setAiEngine('specialized');
                    setError(null);
                    setNotice('글자 인식·빈칸 특화(2단계 정밀) 엔진으로 전환했습니다. 다시 출제 버튼을 눌러 보세요.');
                  }}
                  className="rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100/60"
                >
                  글자 인식·빈칸 특화 모드로 전환
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSourceMode('photo');
                  setError(null);
                }}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold"
              >
                코인 없이 무료 사진 자동 인식 쓰기
              </button>
            </div>
          )}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
          {notice}
        </div>
      )}

      {!draftItems && isCurrentModeLocked ? (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-8 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
            <Wrench className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {sourceMode === 'local'
              ? '직접·텍스트 빈칸 만들기 기능이 현재 점검 중입니다'
              : 'AI 빈칸 테스트 출제 기능이 현재 점검 중입니다'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            {maintenanceMessage || '서비스 안정화를 위해 관리자가 일시적으로 해당 기능을 제한했습니다.'}
          </p>
          {sourceMode === 'ai' && (
            <button
              type="button"
              onClick={() => setSourceMode('photo')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold min-h-[42px]"
            >
              무료 사진 자동 출제 모드로 이동
            </button>
          )}
        </div>
      ) : !draftItems ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {(sourceMode === 'photo' || sourceMode === 'ai') ? (
              <>
                {sourceMode === 'ai' && (
                  <>
                    <div
                      className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isAdmin
                          ? 'border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30'
                          : isRestricted || !hasEnoughAiCoins
                          ? 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {!isAdmin && (isRestricted || !hasEnoughAiCoins) ? (
                          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Coins className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5 text-xs">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {isAdmin
                              ? '관리자 전용 무제한 AI 출제 (코인 차감 없음)'
                              : isRestricted
                              ? '계정 기능 제한 상태 · AI 출제를 이용할 수 없습니다'
                              : hasEnoughAiCoins
                              ? `AI 빈칸 테스트 출제 가능 (1회 10코인 차감 · 현재 ${userCoins}코인)`
                              : `보유 ${userCoins}코인 · AI 출제에는 10코인이 필요합니다`}
                          </p>
                          <p className="text-slate-600 dark:text-slate-400">
                            {isAdmin
                              ? '사진이나 본문을 올리면 선택한 AI 또는 2단계 특화 파이프라인으로 빈칸·실전 문제를 출제합니다.'
                              : !hasEnoughAiCoins
                              ? '빈칸 만들기, 질문·답변 등 미션당 하루 1회 +5코인씩 적립됩니다. 지금 바로 무료 사진·직접 모드를 이용할 수도 있습니다.'
                              : createMissionDoneToday
                              ? '생성 성공 시에만 10코인이 차감됩니다. (오늘 만들기 미션 +5코인은 이미 수령 완료)'
                              : '생성 성공 시에만 10코인이 차감되며, 오늘 첫 저장 시 만들기 미션 +5코인이 적립됩니다 (미션당 하루 1회).'}
                          </p>
                        </div>
                      </div>
                      {!isAdmin && !hasEnoughAiCoins && (
                        <div className="flex items-center gap-2 shrink-0">
                          {onGoMissions && (
                            <button
                              type="button"
                              onClick={onGoMissions}
                              className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                            >
                              미션 확인하기
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSourceMode('photo')}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                          >
                            무료 모드 쓰기
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            AI 출제 엔진 · 문서 특화 파이프라인
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          서버 연결 기준
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {aiProviders.map((provider) => {
                          const selected = aiEngine === provider.id;
                          return (
                            <button
                              key={provider.id}
                              type="button"
                              disabled={!provider.available}
                              onClick={() => setAiEngine(provider.id)}
                              className={`text-left rounded-xl border px-3 py-2 transition-colors min-h-[54px] flex flex-col justify-between ${
                                !provider.available
                                  ? 'border-slate-200/70 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-70'
                                  : selected
                                  ? 'border-blue-600 bg-blue-50/90 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 ring-1 ring-blue-600/30'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold leading-tight truncate">
                                  {provider.label}
                                </span>
                                {provider.badge && provider.available && (
                                  <span className="shrink-0 rounded bg-blue-100 dark:bg-blue-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                    {provider.badge}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                                {provider.available ? (selected ? '선택됨' : '사용 가능') : '서버 키 미등록'}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {aiProviders.find((p) => p.id === aiEngine)?.description ||
                          '오류 발생 시 다른 AI와 2단계 글자 인식 특화 파이프라인으로 자동 전환됩니다.'}
                      </p>
                    </div>
                  </>
                )}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    void handleFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
                    isDragging
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleFiles(e.target.files)}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => void handleFiles(e.target.files)}
                  />

                  <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                    {isCompressing ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                  </div>

                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    교과서·학습지 사진 여러 장 일괄 올리기
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    최대 12장까지 한 번에 선택하거나 끌어다 놓으세요 (자동 최적화 압축 지원)
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isCompressing || images.length >= 12}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-medium transition-colors min-h-[44px]"
                    >
                      <ImagePlus className="w-4 h-4" />
                      여러 사진 선택
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isCompressing || images.length >= 12}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 px-4 py-2.5 text-sm font-medium transition-colors min-h-[44px]"
                    >
                      <Camera className="w-4 h-4" />
                      카메라로 바로 찍기
                    </button>
                  </div>
                </div>

                {images.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                        업로드된 페이지 {images.length} / 12장
                      </span>
                      <span className="tabular-nums">
                        총 {images.reduce((acc, i) => acc + i.sizeKB, 0)} KB
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {images.map((img, idx) => (
                        <div
                          key={img.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                        >
                          <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <img
                              src={img.previewUrl}
                              alt={`업로드 페이지 ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-2 flex items-center justify-between gap-1">
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 tabular-nums truncate">
                              {idx + 1}페이지
                            </span>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => moveImage(idx, -1)}
                                disabled={idx === 0}
                                aria-label="앞으로 이동"
                                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveImage(idx, 1)}
                                disabled={idx === images.length - 1}
                                aria-label="뒤로 이동"
                                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeImage(img.id)}
                                aria-label="삭제"
                                className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}

                      {images.length < 12 && (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="aspect-[4/3] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:text-blue-600 transition-colors"
                        >
                          <Plus className="w-5 h-5" />
                          <span className="text-xs font-medium">페이지 추가</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {sourceMode === 'photo' && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        사진 글자 인식 정확도 설정
                      </span>
                      <button
                        type="button"
                        onClick={() => setOcrEnhance((v) => !v)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          ocrEnhance
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ocrEnhance ? '선명·그림자 보정 ON' : '원본 그대로 인식'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          인식 언어
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'kor+eng', label: '한글+영어' },
                              { id: 'kor', label: '한국어만' },
                              { id: 'eng', label: '영어만' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setOcrLanguage(opt.id)}
                              className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                                ocrLanguage === opt.id
                                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          문서 형태
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'auto', label: '자동 배치' },
                              { id: 'block', label: '한 문단' },
                              { id: 'column', label: '세로 1열' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setOcrLayout(opt.id)}
                              className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                                ocrLayout === opt.id
                                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      한글 위주 프린트·교과서는 <strong>한국어만</strong>, 부분만 찍은 사진은 <strong>한 문단</strong>으로 설정하면 오타가 크게 줄어듭니다.
                    </p>
                  </div>
                )}

                {sourceMode === 'ai' && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-slate-800 dark:text-slate-200">
                        학습 본문 텍스트 (선택 · 사진 없이 텍스트만으로도 AI 출제 가능)
                      </label>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {aiSourceText.length}자
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={aiSourceText}
                      onChange={(e) => setAiSourceText(e.target.value)}
                      placeholder="사진을 올리거나, 출제할 개념·교과서 본문 텍스트를 직접 붙여넣어 주세요. 사진과 텍스트를 함께 넣으면 더 정교하게 출제됩니다."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
              </>
            ) : sourceMode === 'local' ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
                <input
                  ref={localOcrInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleLocalOcrFiles(e.target.files)}
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      본문 입력 · 사진 글자 추출로 빈칸 만들기
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      사용량 제한 없이 무제한으로 만들 수 있습니다. 사진에서 글자를 뽑아오거나 본문을 붙여넣은 뒤, 생성 화면에서 단어를 눌러 빈칸 위치를 자유롭게 정하세요.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isRunningOcr || isCompressing}
                      onClick={() => localOcrInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 min-h-[40px] whitespace-nowrap"
                    >
                      {isRunningOcr ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ScanText className="w-3.5 h-3.5" />
                      )}
                      사진에서 글자 뽑기
                    </button>

                    {images.length > 0 && (
                      <button
                        type="button"
                        disabled={isRunningOcr}
                        onClick={() => void handleRunLocalOcr(images)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px] whitespace-nowrap tabular-nums"
                      >
                        올린 사진 {images.length}장 글자 뽑기
                      </button>
                    )}
                  </div>
                </div>

                {ocrProgress && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-200">
                      <span>{ocrProgress.label}</span>
                      <span className="font-mono-nums">{ocrProgress.percent}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-blue-100 dark:bg-blue-950 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${ocrProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'kor+eng', label: '한글+영어' },
                        { id: 'kor', label: '한국어만' },
                        { id: 'eng', label: '영어만' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOcrLanguage(opt.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          ocrLanguage === opt.id
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <span className="text-slate-300 dark:text-slate-700 mx-0.5">|</span>
                    {(
                      [
                        { id: 'auto', label: '자동 배치' },
                        { id: 'block', label: '한 문단' },
                        { id: 'column', label: '세로 1열' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOcrLayout(opt.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          ocrLayout === opt.id
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOcrEnhance((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      ocrEnhance
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {ocrEnhance ? '선명 보정 ON' : '원본 그대로'}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-medium text-slate-600 dark:text-slate-400">
                      학습 본문 / 노트 텍스트 입력 또는 붙여넣기
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setLocalSourceText(
                          '[광합성]은 식물의 [엽록체]에서 빛에너지를 이용해 이산화탄소와 물로 [포도당]을 합성하는 과정이다.\n명반응에서는 물의 [광분해]가 일어나 산소가 방출되고 [ATP]와 NADPH가 생성된다.\n캘빈 회로(암반응)는 [스트로마]에서 일어나며 [루비스코] 효소가 탄소 고정을 촉매한다.'
                        )
                      }
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      예시 문장 넣기
                    </button>
                  </div>
                  <textarea
                    rows={10}
                    value={localSourceText}
                    onChange={(e) => setLocalSourceText(e.target.value)}
                    placeholder={`여기에 교과서 본문이나 요약 필기를 붙여넣으세요.\n\n• 그대로 입력하면 선택한 난이도에 따라 핵심 명사와 용어를 자동으로 빈칸 처리합니다.\n• 원하는 단어를 직접 빈칸으로 뚫으려면 [광합성]처럼 대괄호로 감싸면 그 부분만 정확히 빈칸이 됩니다.\n• 생성 버튼 클릭 후 단어를 눌러 빈칸 위치를 언제든 다시 바꿀 수 있습니다.`}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>[대괄호] 표기 문장은 지정된 단어만, 일반 문장은 자동 추출됩니다.</span>
                    <span className="tabular-nums">{localSourceText.length}자</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      출제할 틀린 개념 선택
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      많이 틀린 개념 우선으로 최대 35개까지 반영해 빈칸 또는 실전 시험 문제를 만듭니다.
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setWrongScope('active')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                        wrongScope === 'active'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      복습 필요만
                    </button>
                    <button
                      type="button"
                      onClick={() => setWrongScope('all')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                        wrongScope === 'all'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      전체 오답
                    </button>
                  </div>
                </div>

                {wrongSubjects.length > 1 && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
                    {wrongSubjects.map((subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setWrongSubjectFilter(subj)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                          wrongSubjectFilter === subj
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {subj}
                      </button>
                    ))}
                  </div>
                )}

                {candidateWrongNotes.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 p-8 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      선택한 조건에 맞는 오답 노트 항목이 없습니다.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      테스트를 풀거나 암기 모드에서 &apos;헷갈림 표시&apos;를 누르면 오답 개념이 쌓입니다.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pb-1">
                      <span className="tabular-nums">
                        선택됨 {selectedWrongNotes.length} / {candidateWrongNotes.length}개 개념
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedWrongNotes.length === candidateWrongNotes.length) {
                            const next: Record<string, boolean> = {};
                            candidateWrongNotes.forEach((n) => {
                              next[n.id] = true;
                            });
                            setExcludedNoteIds(next);
                          } else {
                            setExcludedNoteIds({});
                          }
                        }}
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                      >
                        {selectedWrongNotes.length === candidateWrongNotes.length
                          ? '전체 해제'
                          : '전체 선택'}
                      </button>
                    </div>

                    {candidateWrongNotes.map((note) => {
                      const checked = !excludedNoteIds[note.id];
                      return (
                        <label
                          key={note.id}
                          className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                            checked
                              ? 'border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 opacity-65'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setExcludedNoteIds((prev) => ({
                                ...prev,
                                [note.id]: !prev[note.id],
                              }))
                            }
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {note.correctAnswer}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-blue-600 dark:text-blue-400 font-medium">
                                {note.subject}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-red-600 dark:text-red-400 tabular-nums">
                                오답 {note.wrongCount}회
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                              {note.contextText}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                출제 형식 및 난도 설정
              </h2>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  문제 형태
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setQuizStyle('blank')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      quizStyle === 'blank'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    빈칸 채우기 테스트
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizStyle('exam')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      quizStyle === 'exam'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    실전 시험 문제
                  </button>
                </div>
              </div>

              {quizStyle === 'exam' && (
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    시험 문항 구성
                  </span>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    {EXAM_FORMAT_OPTIONS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setExamFormat(fmt.id)}
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                          examFormat === fmt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  테스트 제목 (비워두면 본문 기준 자동 생성)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={110}
                  placeholder={
                    sourceMode === 'local'
                      ? '예: 생명과학 I - 광합성 핵심 요약'
                      : quizStyle === 'exam'
                      ? '예: 생명과학 I - 신경계 실전 모의평가'
                      : sourceMode === 'photo'
                      ? '예: 생명과학 I - 신경계와 흥분 전도'
                      : '예: 생명과학 오답 취약 개념 변형 테스트'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  과목명 (비워두면 자동 분류)
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={50}
                  placeholder="예: 생명과학, 한국사, 영어, 전공기초"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    {quizStyle === 'exam' ? '시험 난이도 · 분량' : '난이도 · 빈칸 수 규모'}
                  </span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {activeDifficultyMeta.perItem} · {activeDifficultyMeta.totalRange}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {difficultyOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDifficulty(opt.id)}
                      className={`py-2 px-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        difficulty === opt.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {activeDifficultyMeta.desc}
                </p>
              </div>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={
                  isGenerating ||
                  isRunningOcr ||
                  (sourceMode === 'ai'
                    ? (!isAdmin && (isRestricted || !hasEnoughAiCoins)) ||
                      (images.length === 0 && aiSourceText.trim().length < 10)
                    : sourceMode === 'photo'
                    ? images.length === 0
                    : sourceMode === 'local'
                    ? !localSourceText.trim()
                    : selectedWrongNotes.length === 0)
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3.5 px-4 text-sm font-semibold transition-colors min-h-[48px]"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {generationProgress
                      ? generationProgress
                      : sourceMode === 'ai'
                      ? 'AI가 문항을 출제하는 중...'
                      : sourceMode === 'local'
                      ? '본문에서 문항을 구성하는 중...'
                      : quizStyle === 'exam'
                      ? '실전 시험 문제를 구성하는 중...'
                      : sourceMode === 'photo'
                      ? `사진 ${images.length}장에서 ${activeDifficultyMeta.label} 빈칸을 생성 중...`
                      : `틀린 개념 ${selectedWrongNotes.length}개로 새 문제를 만드는 중...`}
                  </>
                ) : (
                  <>
                    {sourceMode === 'local' ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {sourceMode === 'ai'
                      ? isAdmin
                        ? quizStyle === 'exam'
                          ? 'AI로 실전 시험 출제하기 (관리자 무제한)'
                          : 'AI로 빈칸 테스트 출제하기 (관리자 무제한)'
                        : quizStyle === 'exam'
                        ? 'AI로 실전 시험 출제하기 (10코인)'
                        : 'AI로 빈칸 테스트 출제하기 (10코인)'
                      : sourceMode === 'local'
                      ? quizStyle === 'exam'
                        ? '본문으로 실전 시험 만들기'
                        : '바로 빈칸 만들기'
                      : quizStyle === 'exam'
                      ? sourceMode === 'photo'
                        ? '사진으로 실전 시험 만들기'
                        : `틀린 개념 ${selectedWrongNotes.length}개로 실전 시험 만들기`
                      : sourceMode === 'photo'
                      ? '사진으로 빈칸 테스트 만들기'
                      : `틀린 개념 ${selectedWrongNotes.length}개로 빈칸 테스트 만들기`}
                  </>
                )}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {createMissionDoneToday
                  ? '생성 후에도 단어를 클릭하거나 [괄호]를 옮겨 빈칸 위치·정답·힌트를 직접 수정한 뒤 저장할 수 있습니다. (오늘 만들기 미션 완료)'
                  : '생성 후에도 단어를 클릭하거나 [괄호]를 옮겨 빈칸 위치·정답·힌트를 직접 수정한 뒤 저장할 수 있으며, 오늘 첫 저장 시 만들기 미션 +5코인이 적립됩니다 (하루 1회).'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {draftIsExam ? '생성된 실전 시험 문항 검수 및 편집' : '생성된 빈칸 위치 · 문항 검수 및 편집'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {draftItems.length}개 문항 ·{' '}
                  {draftIsExam ? '실전 모의평가' : `빈칸 ${totalDraftBlanks}개`} ·{' '}
                  {generatedSourcePages > 0
                    ? `원본 ${generatedSourcePages}페이지`
                    : sourceMode === 'local'
                    ? '직접 텍스트 추출'
                    : '오답 개념 기반'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 min-h-[44px]"
                >
                  <Check className="w-4 h-4" />
                  보관함에 저장
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(draftIsExam ? 'test' : 'memorize')}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white min-h-[44px]"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {draftIsExam ? '저장 후 바로 시험 보기' : '저장 후 암기 시작'}
                </button>
                {!draftIsExam && (
                  <button
                    type="button"
                    onClick={() => void handleSave('test')}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold min-h-[44px]"
                  >
                    저장 후 시험 보기
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  테스트 제목
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={110}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-medium"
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
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-medium"
                />
              </div>
            </div>

            {sourceMode === 'photo' && localSourceText.trim().length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRecognizedEditor((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <ScanText className="w-3.5 h-3.5" />
                    {showRecognizedEditor ? '추출된 원문 접기' : '사진에서 읽은 원문 확인·오타 수정 후 다시 출제'}
                  </button>
                </div>

                {showRecognizedEditor && (
                  <div className="space-y-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5">
                    <textarea
                      rows={6}
                      value={localSourceText}
                      onChange={(e) => setLocalSourceText(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        오타를 고치거나 [핵심단어]에 대괄호를 친 뒤 다시 출제할 수 있습니다.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const rebuilt =
                            quizStyle === 'exam'
                              ? generateLocalExamItems(localSourceText, difficulty, examFormat)
                              : generateLocalBlankItems(localSourceText, difficulty);
                          if (rebuilt.length === 0) {
                            setError('수정한 본문에서 문항을 만들지 못했습니다. 최소 6글자 이상 문장을 남겨 주세요.');
                            return;
                          }
                          setError(null);
                          setDraftItems(
                            rebuilt.slice(0, 80).map((it, i) => ({ ...it, id: `item_${i + 1}` }))
                          );
                          setShowRecognizedEditor(false);
                          setNotice('수정한 원문을 바탕으로 문항을 다시 생성했습니다.');
                        }}
                        className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 text-xs font-semibold"
                      >
                        수정한 원문으로 다시 출제
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {draftItems.map((item, idx) => (
              <BlankPositionEditor
                key={item.id}
                item={item}
                itemIndex={idx}
                canDelete={draftItems.length > 1}
                onChange={(updated) => handleUpdateDraftItem(idx, updated)}
                onDelete={() => handleRemoveDraftItem(idx)}
              />
            ))}
          </div>

          {draftItems.length < 80 && (
            <AddBlankItemButton
              onAdd={() =>
                setDraftItems((prev) =>
                  prev ? [...prev, createEmptyBlankItem(prev.length + 1)] : prev
                )
              }
            />
          )}
        </div>
      )}
    </div>
  );
};
