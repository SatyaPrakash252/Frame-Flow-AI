import { describe, expect, it } from 'vitest';
import { isStudioKeyConfigured, readJsonBodyWithLimit, verifyStudioKey } from '../../src/lib/auth';
import { AppError, ERROR_HTTP_STATUS, jsonErrorResponse } from '../../src/lib/errors';

describe('STUDIO_KEY verification', () => {
  it('allows requests when STUDIO_KEY is unset or whitespace', () => {
    expect(verifyStudioKey(null, undefined)).toBe(true);
    expect(verifyStudioKey(null, '   ')).toBe(true);
    expect(isStudioKeyConfigured({})).toBe(false);
  });

  it('verifies matching key in constant time and rejects missing or wrong key', () => {
    const secret = ['studio', 'pass', '991'].join('-');
    const wrongSameLen = ['studio', 'pass', '992'].join('-');
    const wrongShort = ['stu', '1'].join('-');

    expect(isStudioKeyConfigured({ STUDIO_KEY: secret })).toBe(true);
    expect(verifyStudioKey(secret, secret)).toBe(true);
    expect(verifyStudioKey(null, secret)).toBe(false);
    expect(verifyStudioKey('', secret)).toBe(false);
    expect(verifyStudioKey(wrongSameLen, secret)).toBe(false);
    expect(verifyStudioKey(wrongShort, secret)).toBe(false);
  });
});

describe('readJsonBodyWithLimit', () => {
  it('rejects non-JSON content type and oversized payloads', async () => {
    const nonJson = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'hello',
    });
    await expect(readJsonBodyWithLimit(nonJson, 1024)).rejects.toMatchObject({
      code: 'BAD_INPUT',
      status: 400,
    });

    const tooBig = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'x'.repeat(200) }),
    });
    await expect(readJsonBodyWithLimit(tooBig, 64)).rejects.toMatchObject({
      code: 'BAD_INPUT',
      status: 400,
    });
  });

  it('rejects malformed JSON and parses valid JSON', async () => {
    const malformed = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    await expect(readJsonBodyWithLimit(malformed, 1024)).rejects.toBeInstanceOf(AppError);

    const valid = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'Monsoon trailer' }),
    });
    await expect(readJsonBodyWithLimit(valid, 1024)).resolves.toEqual({ topic: 'Monsoon trailer' });
  });
});

describe('error mapping', () => {
  it('maps every required error code to expected HTTP status and payload', async () => {
    expect(ERROR_HTTP_STATUS).toEqual({
      BAD_INPUT: 400,
      UNAUTHORIZED: 401,
      RATE_LIMITED: 429,
      BLOCKED: 422,
      TIMEOUT: 504,
      UPSTREAM: 502,
      NOT_CONFIGURED: 503,
    });

    const res = jsonErrorResponse('TIMEOUT', 'Timed out');
    expect(res.status).toBe(504);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: { code: 'TIMEOUT', message: 'Timed out' } });
  });
});
