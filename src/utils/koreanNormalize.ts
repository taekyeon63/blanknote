const CHOSUNG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

export function getChosungHint(text: string): string {
  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) {
        const idx = Math.floor((code - 0xac00) / 588);
        return CHOSUNG[idx] || ch;
      }
      if (/[a-zA-Z]/.test(ch)) {
        return ch;
      }
      return ch;
    })
    .map((ch, idx, arr) => {
      if (/[a-zA-Z]/.test(ch) && idx > 0 && /[a-zA-Z]/.test(arr[idx - 1])) {
        return '_';
      }
      return ch;
    })
    .join('');
}

export function normalizeAnswer(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[.,!?'"`·ㆍ\-_]/g, '');
}

export function isAnswerMatch(userInput: string, expected: string): boolean {
  const cleanInput = normalizeAnswer(userInput);
  if (!cleanInput) return false;
  const cleanExpected = normalizeAnswer(expected);
  if (cleanInput === cleanExpected) return true;
  // Support slash-separated acceptable answers e.g. "광합성/빛합성"
  const variants = expected.split(/[\/|,]/).map((s) => normalizeAnswer(s)).filter(Boolean);
  return variants.includes(cleanInput);
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}
