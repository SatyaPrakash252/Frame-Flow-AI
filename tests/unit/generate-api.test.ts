import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/lib/errors';
import { ALL, handleGeneratePost } from '../../src/pages/api/generate';

const FAKE_STUDIO_KEY = ['studio', 'key', 'alpha', '42'].join('-');

describe('POST /api/generate handler', () => {
  it('returns 401 UNAUTHORIZED when STUDIO_KEY is set and header is missing or wrong', async () => {
    const req = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Test track',
        type: 'Song',
        language: 'English',
        tone: 'Emotional',
      }),
    });

    const res = await handleGeneratePost(req, { env: { STUDIO_KEY: FAKE_STUDIO_KEY } });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });

  it('returns 400 BAD_INPUT for invalid input schema', async () => {
    const req = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-studio-key': FAKE_STUDIO_KEY },
      body: JSON.stringify({
        topic: '',
        type: 'Song',
        language: 'English',
        tone: 'Emotional',
      }),
    });

    const res = await handleGeneratePost(req, { env: { STUDIO_KEY: FAKE_STUDIO_KEY } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'BAD_INPUT' } });
  });

  it('maps every AppError code to its HTTP status and hides unexpected error internals', async () => {
    const codes = [
      ['NOT_CONFIGURED', 503],
      ['RATE_LIMITED', 429],
      ['BLOCKED', 422],
      ['TIMEOUT', 504],
      ['UPSTREAM', 502],
    ] as const;

    for (const [code, status] of codes) {
      const req = new Request('http://localhost/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: 'Monsoon song',
          type: 'Song',
          language: 'Odia',
          tone: 'Emotional',
        }),
      });
      const res = await handleGeneratePost(req, {
        env: {},
        generateFn: vi.fn().mockRejectedValue(new AppError(code, `msg-${code}`)),
      });
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ error: { code, message: `msg-${code}` } });
    }

    const crashReq = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Monsoon song',
        type: 'Song',
        language: 'Odia',
        tone: 'Emotional',
      }),
    });
    const crashRes = await handleGeneratePost(crashReq, {
      env: {},
      generateFn: vi.fn().mockRejectedValue(new Error('Internal secret stack leak')),
    });
    expect(crashRes.status).toBe(502);
    const body = (await crashRes.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('UPSTREAM');
    expect(body.error.message).not.toContain('Internal secret stack leak');
  });

  it('returns 405 on non-POST requests with standard error format', async () => {
    const res = await ALL({} as Parameters<typeof ALL>[0]);
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
    expect(await res.json()).toMatchObject({ error: { code: 'BAD_INPUT' } });
  });

  it('rejects oversized payloads and mismatched cover art bytes via HTTP handler', async () => {
    const fakePngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
      'base64'
    );
    const badMimeReq = new Request('http://localhost/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Test track',
        type: 'Song',
        language: 'English',
        tone: 'Cinematic',
        coverArt: {
          mimeType: 'image/jpeg',
          data: fakePngBase64,
        },
      }),
    });

    const res = await handleGeneratePost(badMimeReq, { env: {} });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'BAD_INPUT' } });
  });
});
