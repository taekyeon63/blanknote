export function formatUiError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message || '';

  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return '로그인 세션이나 저장 권한을 확인하는 중 문제가 발생했습니다. 새로고침 후 다시 시도해 주세요.';
      }
      if (parsed.error.includes('Quota exceeded')) {
        return '오늘의 무료 데이터베이스 사용량 한도에 도달했습니다. 내일 다시 이용하거나 플랜을 확인해 주세요.';
      }
      return fallback;
    }
  } catch {
    // not JSON
  }

  if (/429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(raw)) {
    return '요청이 짧은 시간에 집중되어 잠시 대기 중입니다. 10~20초 후 다시 시도해 주세요.';
  }
  if (/Unexpected token|JSON|SyntaxError/i.test(raw)) {
    return '서버 응답 형식을 처리하는 중 일시적 지연이 발생했습니다. 다시 시도해 주세요.';
  }
  if (/Failed to fetch|NetworkError|Load failed|timeout/i.test(raw)) {
    return '네트워크 연결이 잠시 불안정합니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.';
  }
  if (/413|Payload Too Large|entity too large/i.test(raw)) {
    return '사진 용량이 너무 큽니다. 한 번에 올리는 장수를 줄이거나 다시 선택해 주세요.';
  }

  return raw || fallback;
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function postJsonWithRetry<T>(
  url: string,
  body: unknown,
  options?: { maxRetries?: number }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const rawText = await res.text();
      let parsed: Record<string, unknown> | null = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      }

      if (res.ok && parsed) {
        return parsed as T;
      }

      const retryableStatus =
        res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;

      if (retryableStatus && attempt < maxRetries) {
        await sleep(1800 * (attempt + 1));
        continue;
      }

      if (res.status === 413) {
        throw new Error('사진 전체 용량이 너무 큽니다. 사진 장수를 나눠서 다시 시도해 주세요.');
      }

      const serverMsg =
        parsed && typeof parsed.error === 'string'
          ? parsed.error
          : retryableStatus
          ? '서버가 잠시 혼잡합니다. 잠시 후 다시 시도해 주세요.'
          : '요청 처리 중 오류가 발생했습니다.';

      throw new Error(serverMsg);
    } catch (err: unknown) {
      const asError = err instanceof Error ? err : new Error('요청 중 오류가 발생했습니다.');
      lastError = asError;
      const isNetworkErr =
        err instanceof TypeError || /Failed to fetch|NetworkError|Load failed/i.test(asError.message);

      if (isNetworkErr && attempt < maxRetries) {
        await sleep(1800 * (attempt + 1));
        continue;
      }
      throw asError;
    }
  }

  throw lastError || new Error('요청에 실패했습니다.');
}
