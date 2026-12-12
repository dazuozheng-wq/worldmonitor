import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  fetchHithinkApi,
  HithinkFinanceApiError,
  isHithinkFinanceConfigured,
} from '../scripts/_hithink-finance-api.mjs';

function response(body, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers[name.toLowerCase()] ?? null;
      },
    },
    async json() {
      return body;
    },
  };
}

describe('Hithink Finance REST client', () => {
  it('sends the API key only in X-api-key and encodes query parameters', async () => {
    let captured;
    const result = await fetchHithinkApi(
      '/api/a-share/special-data/limit-up-pool',
      { page: 1, size: 200, sort_field: 'continue_day_cnt' },
      {
        apiKey: 'test-secret-key',
        baseUrl: 'https://hithink.example.test',
        fetchImpl: async (url, options) => {
          captured = { url, options };
          return response({
            code: 0,
            message: 'success',
            request_id: 'request-1',
            data: { timestamp: 1, item: [] },
          });
        },
      },
    );

    const url = new URL(captured.url);
    assert.equal(url.pathname, '/api/a-share/special-data/limit-up-pool');
    assert.equal(url.searchParams.get('page'), '1');
    assert.equal(url.searchParams.get('size'), '200');
    assert.equal(url.searchParams.get('sort_field'), 'continue_day_cnt');
    assert.equal(url.searchParams.has('apiKey'), false);
    assert.equal(captured.options.headers['X-api-key'], 'test-secret-key');
    assert.equal(captured.options.redirect, 'error');
    assert.ok(captured.options.headers['User-Agent']);
    assert.deepEqual(result.data.item, []);
    assert.equal(result.requestId, 'request-1');
  });

  it('rejects missing API keys and non-API paths before making a request', async () => {
    await assert.rejects(
      () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, { apiKey: '' }),
      (error) => error instanceof HithinkFinanceApiError && error.nonRetryable,
    );
    await assert.rejects(
      () => fetchHithinkApi('/v1/a-share/prices', {}, { apiKey: 'secret' }),
      (error) => error instanceof HithinkFinanceApiError && error.nonRetryable,
    );
  });

  it('treats Hithink business permission errors as non-retryable', async () => {
    await assert.rejects(
      () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, {
        apiKey: 'test-secret-key',
        fetchImpl: async () => response({
          code: 2003,
          message: 'permission denied',
          request_id: 'permission-1',
          data: null,
        }),
      }),
      (error) => error.businessCode === 2003
        && error.requestId === 'permission-1'
        && error.nonRetryable === true
        && !error.message.includes('test-secret-key'),
    );
  });

  it('keeps documented rate-limit and transient upstream business codes retryable', async () => {
    for (const code of [4001, 5001, 5002, 5003]) {
      await assert.rejects(
        () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, {
          apiKey: 'test-secret-key',
          fetchImpl: async () => response({
            code,
            message: 'temporary provider failure',
            request_id: `retry-${code}`,
            data: null,
          }),
        }),
        (error) => error.businessCode === code
          && error.requestId === `retry-${code}`
          && error.nonRetryable === false,
      );
    }
  });

  it('preserves retry-after hints for HTTP rate limiting', async () => {
    await assert.rejects(
      () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, {
        apiKey: 'test-secret-key',
        fetchImpl: async () => response({}, {
          status: 429,
          headers: { 'retry-after': '2' },
        }),
      }),
      (error) => error.httpStatus === 429
        && error.retryAfterMs === 2_000
        && error.nonRetryable === false,
    );
  });

  it('validates the response envelope instead of accepting an untyped body', async () => {
    await assert.rejects(
      () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, {
        apiKey: 'test-secret-key',
        fetchImpl: async () => response({ message: 'missing code' }),
      }),
      /response envelope is invalid/,
    );
  });

  it('rejects null and non-object data in a successful response envelope', async () => {
    for (const data of [null, [], 'not-an-object']) {
      await assert.rejects(
        () => fetchHithinkApi('/api/a-share/prices/snapshot', {}, {
          apiKey: 'test-secret-key',
          fetchImpl: async () => response({
            code: 0,
            message: 'success',
            request_id: 'bad-data-1',
            data,
          }),
        }),
        (error) => error.requestId === 'bad-data-1'
          && error.nonRetryable === false
          && /invalid data payload/.test(error.message),
      );
    }
  });

  it('reports whether a server-side key is configured without exposing it', () => {
    assert.equal(isHithinkFinanceConfigured({ HITHINK_FINANCE_API_KEY: '  key  ' }), true);
    assert.equal(isHithinkFinanceConfigured({ HITHINK_FINANCE_API_KEY: '  ' }), false);
    assert.equal(isHithinkFinanceConfigured({}), false);
  });
});
