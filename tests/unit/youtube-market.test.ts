import { describe, expect, it } from 'vitest';
import {
  fetchYouTubeMarket,
  isYouTubeConfigured,
  normalizeMarketQuery,
  YOUTUBE_MARKET_CACHE_TTL_MS,
  type MarketCacheEntry,
} from '../../src/lib/youtube';
import { ALL, handleMarketGet } from '../../src/pages/api/market';

const FAKE_YT_KEY = ['test', 'yt', 'api', 'key'].join('_');
const FAKE_STUDIO_KEY = ['studio', 'secret', '99'].join('_');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('YouTube market research helper and /api/market handler', () => {
  it('checks key configuration and normalizes cache keys cleanly', () => {
    expect(isYouTubeConfigured({})).toBe(false);
    expect(isYouTubeConfigured({ YOUTUBE_API_KEY: '   ' })).toBe(false);
    expect(isYouTubeConfigured({ YOUTUBE_API_KEY: FAKE_YT_KEY })).toBe(true);
    expect(normalizeMarketQuery('  Midnight   Harbour  Ferry ')).toBe('midnight harbour ferry');
  });

  it('calls fixed search.list then videos.list hosts and caches results for 6 hours', async () => {
    const calledUrls: string[] = [];
    const cache = new Map<string, MarketCacheEntry>();
    let currentTime = 1_700_000_000_000;

    const fakeFetch: typeof fetch = async (input) => {
      const urlStr = String(input);
      calledUrls.push(urlStr);
      const parsed = new URL(urlStr);

      if (parsed.pathname === '/youtube/v3/search') {
        expect(parsed.origin).toBe('https://www.googleapis.com');
        expect(parsed.searchParams.get('part')).toBe('snippet');
        expect(parsed.searchParams.get('type')).toBe('video');
        expect(parsed.searchParams.get('maxResults')).toBe('10');
        return jsonResponse({
          items: [
            {
              id: { videoId: 'vid_alpha_1' },
              snippet: {
                title: 'Search Title 1',
                channelTitle: 'Canal Studio',
                publishedAt: '2026-01-10T12:00:00Z',
              },
            },
            {
              id: { videoId: 'vid_beta_2' },
              snippet: {
                title: 'Search <script>Title 2',
                channelTitle: 'Indie Label',
                publishedAt: '2026-02-14T09:30:00Z',
              },
            },
          ],
        });
      }

      if (parsed.pathname === '/youtube/v3/videos') {
        expect(parsed.searchParams.get('part')).toBe('snippet,statistics');
        expect(parsed.searchParams.get('id')).toBe('vid_alpha_1,vid_beta_2');
        return jsonResponse({
          items: [
            {
              id: 'vid_beta_2',
              snippet: {
                title: 'Video <script>Title 2',
                channelTitle: 'Indie Label',
                publishedAt: '2026-02-14T09:30:00Z',
              },
              statistics: {},
            },
            {
              id: 'vid_alpha_1',
              snippet: {
                title: 'Full Title 1',
                channelTitle: 'Canal Studio',
                publishedAt: '2026-01-10T12:00:00Z',
              },
              statistics: {
                viewCount: '48210',
              },
            },
          ],
        });
      }

      throw new Error(`Unexpected URL: ${urlStr}`);
    };

    const first = await fetchYouTubeMarket('Monsoon Ballad', {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      fetchFn: fakeFetch,
      cache,
      now: () => currentTime,
    });

    expect(calledUrls).toHaveLength(2);
    expect(first.source).toBe('YouTube');
    expect(first.cached).toBe(false);
    expect(first.videos).toHaveLength(2);
    expect(first.videos[0]).toEqual({
      id: 'vid_alpha_1',
      title: 'Full Title 1',
      channelTitle: 'Canal Studio',
      publishedAt: '2026-01-10T12:00:00Z',
      viewCount: '48210',
      url: 'https://www.youtube.com/watch?v=vid_alpha_1',
    });
    expect(first.videos[1].title).toBe('Video scriptTitle 2');
    expect(first.videos[1].viewCount).toBeNull();

    // Normalized repeat call within 6h hits memory cache (0 upstream calls)
    currentTime += YOUTUBE_MARKET_CACHE_TTL_MS - 1_000;
    const second = await fetchYouTubeMarket('  monsoon   ballad ', {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      fetchFn: fakeFetch,
      cache,
      now: () => currentTime,
    });
    expect(second.cached).toBe(true);
    expect(calledUrls).toHaveLength(2);

    // After 6h expires, refreshes upstream cleanly
    currentTime += 2_000;
    const third = await fetchYouTubeMarket('Monsoon Ballad', {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      fetchFn: fakeFetch,
      cache,
      now: () => currentTime,
    });
    expect(third.cached).toBe(false);
    expect(calledUrls).toHaveLength(4);
  });

  it('skips videos.list when search.list finds zero items', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      calledUrls.push(String(input));
      return jsonResponse({ items: [] });
    };

    const res = await fetchYouTubeMarket('Very obscure title xyz', {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      fetchFn: fakeFetch,
      cache: new Map(),
    });

    expect(calledUrls).toHaveLength(1);
    expect(res.videos).toEqual([]);
  });

  it('enforces auth, query validation, 405 method check, CDN cache policy, and error codes', async () => {
    const unauth = await handleMarketGet(
      new Request('http://localhost/api/market?q=ferry'),
      { env: { YOUTUBE_API_KEY: FAKE_YT_KEY, STUDIO_KEY: FAKE_STUDIO_KEY }, cache: new Map() }
    );
    expect(unauth.status).toBe(401);
    expect((await unauth.json()).error.code).toBe('UNAUTHORIZED');

    const emptyQ = await handleMarketGet(new Request('http://localhost/api/market?q=%20%20'), {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      cache: new Map(),
    });
    expect(emptyQ.status).toBe(400);
    expect((await emptyQ.json()).error.code).toBe('BAD_INPUT');

    const missingKey = await handleMarketGet(new Request('http://localhost/api/market?q=ferry'), {
      env: {},
      cache: new Map(),
    });
    expect(missingKey.status).toBe(503);
    expect((await missingKey.json()).error.code).toBe('NOT_CONFIGURED');

    const quota403 = await handleMarketGet(new Request('http://localhost/api/market?q=ferry'), {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      cache: new Map(),
      fetchFn: async () =>
        jsonResponse(
          { error: { errors: [{ reason: 'quotaExceeded' }] } },
          403
        ),
    });
    expect(quota403.status).toBe(429);
    expect((await quota403.json()).error.code).toBe('RATE_LIMITED');

    const timeoutRes = await handleMarketGet(new Request('http://localhost/api/market?q=ferry'), {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      cache: new Map(),
      deadlineMs: 10,
      fetchFn: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });
    expect(timeoutRes.status).toBe(504);
    expect((await timeoutRes.json()).error.code).toBe('TIMEOUT');

    const badUpstream = await handleMarketGet(new Request('http://localhost/api/market?q=ferry'), {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      cache: new Map(),
      fetchFn: async () => new Response('<html>bad gateway</html>', { status: 502 }),
    });
    expect(badUpstream.status).toBe(502);
    expect((await badUpstream.json()).error.code).toBe('UPSTREAM');

    // Public 6h CDN cache header when STUDIO_KEY is absent vs no-store when STUDIO_KEY is set
    const okPublic = await handleMarketGet(new Request('http://localhost/api/market?q=ferry'), {
      env: { YOUTUBE_API_KEY: FAKE_YT_KEY },
      cache: new Map(),
      fetchFn: async () => jsonResponse({ items: [] }),
    });
    expect(okPublic.status).toBe(200);
    expect(okPublic.headers.get('cache-control')).toContain('s-maxage=21600');

    const okPrivate = await handleMarketGet(
      new Request('http://localhost/api/market?q=ferry', {
        headers: { 'x-studio-key': FAKE_STUDIO_KEY },
      }),
      {
        env: { YOUTUBE_API_KEY: FAKE_YT_KEY, STUDIO_KEY: FAKE_STUDIO_KEY },
        cache: new Map(),
        fetchFn: async () => jsonResponse({ items: [] }),
      }
    );
    expect(okPrivate.status).toBe(200);
    expect(okPrivate.headers.get('cache-control')).toBe('no-store');

    const methodRes = await ALL({} as Parameters<typeof ALL>[0]);
    expect(methodRes.status).toBe(405);
    expect(methodRes.headers.get('allow')).toBe('GET');
  });
});
