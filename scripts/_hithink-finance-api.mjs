export const HITHINK_FINANCE_API_BASE_URL = 'https://fuyao.aicubes.cn';
export const HITHINK_FINANCE_API_KEY_ENV = 'HITHINK_FINANCE_API_KEY';

export class HithinkFinanceApiError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'HithinkFinanceApiError';
    this.httpStatus = details.httpStatus ?? null;
    this.businessCode = details.businessCode ?? null;
    this.requestId = details.requestId ?? '';
    this.retryAfterMs = details.retryAfterMs ?? null;
    this.nonRetryable = details.nonRetryable === true;
  }
}

export function isHithinkFinanceConfigured(env = process.env) {
  return typeof env[HITHINK_FINANCE_API_KEY_ENV] === 'string'
    && env[HITHINK_FINANCE_API_KEY_ENV].trim().length > 0;
}

function parseRetryAfter(headers) {
  const raw = headers?.get?.('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : null;
}

/**
 * Server-side REST client for the official Hithink Finance API.
 *
 * The API key is sent only in the X-api-key header. It is never put in the URL,
 * returned data, thrown error messages, or logs.
 */
export async function fetchHithinkApi(path, params = {}, options = {}) {
  const {
    apiKey = process.env[HITHINK_FINANCE_API_KEY_ENV],
    baseUrl = HITHINK_FINANCE_API_BASE_URL,
    timeoutMs = 12_000,
    fetchImpl = globalThis.fetch,
  } = options;

  if (typeof apiKey !== 'string' || apiKey.trim().length === 0) {
    throw new HithinkFinanceApiError(
      `${HITHINK_FINANCE_API_KEY_ENV} is not configured`,
      { nonRetryable: true },
    );
  }
  if (typeof path !== 'string' || !path.startsWith('/api/')) {
    throw new HithinkFinanceApiError('Hithink API path must start with /api/', {
      nonRetryable: true,
    });
  }
  if (typeof fetchImpl !== 'function') {
    throw new HithinkFinanceApiError('Fetch implementation is unavailable', {
      nonRetryable: true,
    });
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new HithinkFinanceApiError('timeoutMs must be an integer between 1 and 120000', {
      nonRetryable: true,
    });
  }

  const base = new URL(baseUrl);
  const url = new URL(path, base);
  if (url.origin !== base.origin || !url.pathname.startsWith('/api/')) {
    throw new HithinkFinanceApiError('Hithink API request escaped the configured API origin', {
      nonRetryable: true,
    });
  }

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }

  let response;
  try {
    response = await fetchImpl(url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'WorldMonitor/1.0',
        'X-api-key': apiKey.trim(),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new HithinkFinanceApiError('Hithink Finance API network request failed', {
      nonRetryable: false,
      causeName: error instanceof Error ? error.name : 'UnknownError',
    });
  }

  if (!response.ok) {
    const status = response.status;
    throw new HithinkFinanceApiError(`Hithink Finance API HTTP ${status}`, {
      httpStatus: status,
      retryAfterMs: parseRetryAfter(response.headers),
      nonRetryable: status >= 400 && status < 500 && status !== 408 && status !== 429,
    });
  }

  let envelope;
  try {
    envelope = await response.json();
  } catch {
    throw new HithinkFinanceApiError('Hithink Finance API returned invalid JSON', {
      httpStatus: response.status,
      nonRetryable: false,
    });
  }

  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || !Number.isInteger(envelope.code)) {
    throw new HithinkFinanceApiError('Hithink Finance API response envelope is invalid', {
      httpStatus: response.status,
      nonRetryable: false,
    });
  }

  const requestId = typeof envelope.request_id === 'string' ? envelope.request_id : '';
  if (envelope.code !== 0) {
    // The official REST contract classifies 4001 as rate limiting and 5001–
    // 5003 as transient service/upstream failures. Those codes must reach the
    // bounded withRetry backoff; authentication, permission and parameter
    // errors remain non-retryable.
    const retryableBusinessCode = [4001, 5001, 5002, 5003].includes(envelope.code);
    throw new HithinkFinanceApiError(
      `Hithink Finance API business error code ${envelope.code}`,
      {
        businessCode: envelope.code,
        requestId,
        nonRetryable: !retryableBusinessCode,
      },
    );
  }

  if (!Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    throw new HithinkFinanceApiError('Hithink Finance API success response has no data field', {
      httpStatus: response.status,
      requestId,
      nonRetryable: false,
    });
  }
  if (!envelope.data || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) {
    throw new HithinkFinanceApiError('Hithink Finance API success response has an invalid data payload', {
      httpStatus: response.status,
      requestId,
      nonRetryable: false,
    });
  }

  return {
    data: envelope.data,
    requestId,
    message: typeof envelope.message === 'string' ? envelope.message : '',
  };
}
