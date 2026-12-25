import { z } from 'zod';
import { ensureServerEnv } from './env';
import { AppError } from './errors';
import {
  MarketQuerySchema,
  MarketResponseSchema,
  MAX_MARKET_RESULTS,
  stripAngleBrackets,
  type MarketResponse,
  type MarketVideo,
} from './schemas';

export const YOUTUBE_API_ORIGIN = 'https://www.googleapis.com';
export const YOUTUBE_SEARCH_URL = `${YOUTUBE_API_ORIGIN}/youtube/v3/search`;
export const YOUTUBE_VIDEOS_URL = `${YOUTUBE_API_ORIGIN}/youtube/v3/videos`;
export const YOUTUBE_MARKET_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const YOUTUBE_MARKET_DEADLINE_MS = 15_000;
const MAX_CACHE_ENTRIES = 100;

export interface MarketCacheEntry {
  response: MarketResponse;
  expiresAtMs: number;
}

const DEFAULT_MARKET_CACHE = new Map<string, MarketCacheEntry>();

export interface FetchMarketOptions {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  cache?: Map<string, MarketCacheEntry>;
  now?: () => number;
  deadlineMs?: number;
}

const SearchListItemSchema = z.object({
  id: z
    .object({
      videoId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).optional(),
    })
    .optional(),
  snippet: z
    .object({
      title: z.string().optional(),
      channelTitle: z.string().optional(),
      publishedAt: z.string().optional(),
    })
    .optional(),
});

const SearchListResponseSchema = z.object({
  items: z.array(SearchListItemSchema).default([]),
});

const VideosListItemSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  snippet: z
    .object({
      title: z.string().optional(),
      channelTitle: z.string().optional(),
      publishedAt: z.string().optional(),
    })
    .optional(),
  statistics: z
    .object({
      viewCount: z.string().regex(/^\d+$/).optional(),
    })
    .optional(),
});

const VideosListResponseSchema = z.object({
  items: z.array(VideosListItemSchema).default([]),
});

const YouTubeErrorReasonSchema = z.object({
  error: z
    .object({
      errors: z
        .array(
          z.object({
            reason: z.string().optional(),
          })
        )
        .optional(),
    })
    .optional(),
});

/** Checks whether YOUTUBE_API_KEY is present in the server environment. */
export function isYouTubeConfigured(
  env?: Record<string, string | undefined>
): boolean {
  return Boolean(ensureServerEnv(env).YOUTUBE_API_KEY?.trim());
}

/** Normalizes a search query into a consistent 6-hour cache key. */
export function normalizeMarketQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLowerCase();
}

function buildFixedYouTubeUrl(baseUrl: string, params: Record<string, string>): URL {
  const url = new URL(baseUrl);
  if (url.origin !== YOUTUBE_API_ORIGIN) {
    throw new AppError('UPSTREAM', 'Refused non-YouTube upstream host.');
  }
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url;
}

function isAbortError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'AbortError' || err.name === 'TimeoutError';
}

async function readYouTubeJson(
  url: URL,
  fetchFn: typeof fetch,
  signal: AbortSignal
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchFn(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });
  } catch (err) {
    if (signal.aborted || isAbortError(err)) {
      throw new AppError('TIMEOUT', 'YouTube lookup timed out. Try again in a moment.');
    }
    throw new AppError('UPSTREAM', 'Could not reach YouTube right now. Try again in a moment.');
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new AppError(
        'RATE_LIMITED',
        'YouTube API daily quota or rate limit reached. Try again later.'
      );
    }
    if (response.status === 403) {
      let reason = '';
      try {
        const rawErr = YouTubeErrorReasonSchema.safeParse(await response.json());
        reason = rawErr.success ? rawErr.data.error?.errors?.[0]?.reason ?? '' : '';
      } catch {
        reason = '';
      }
      if (/quota|rateLimit|dailyLimit/i.test(reason)) {
        throw new AppError(
          'RATE_LIMITED',
          'YouTube API daily search quota reached (100 calls/day). Try again tomorrow.'
        );
      }
    }
    throw new AppError(
      'UPSTREAM',
      'YouTube API returned an error response. Try again in a moment.'
    );
  }

  try {
    return await response.json();
  } catch {
    throw new AppError('UPSTREAM', 'YouTube API returned unreadable data. Try again.');
  }
}

function writeCacheEntry(
  cache: Map<string, MarketCacheEntry>,
  key: string,
  entry: MarketCacheEntry,
  nowMs: number
): void {
  for (const [existingKey, existing] of cache.entries()) {
    if (existing.expiresAtMs <= nowMs) {
      cache.delete(existingKey);
    }
  }
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    cache.delete(oldestKey);
  }
  cache.set(key, entry);
}

/**
 * Fetches up to 10 public YouTube videos via search.list + videos.list with a 6-hour
 * server cache to protect the 100-search/day free quota. Never derives scores.
 */
export async function fetchYouTubeMarket(
  rawQuery: string,
  options: FetchMarketOptions = {}
): Promise<MarketResponse> {
  const env = ensureServerEnv(options.env);
  const apiKey = env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      'NOT_CONFIGURED',
      'YOUTUBE_API_KEY is not configured on the server.'
    );
  }

  const parsedQuery = MarketQuerySchema.safeParse({ q: rawQuery });
  if (!parsedQuery.success) {
    const message = parsedQuery.error.issues[0]?.message ?? 'Enter a valid search query.';
    throw new AppError('BAD_INPUT', message);
  }

  const query = parsedQuery.data.q;
  const nowFn = options.now ?? (() => Date.now());
  const nowMs = nowFn();
  const cache = options.cache ?? DEFAULT_MARKET_CACHE;
  const cacheKey = normalizeMarketQuery(query);

  const cachedEntry = cache.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAtMs > nowMs) {
    return {
      ...cachedEntry.response,
      cached: true,
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const deadlineMs = options.deadlineMs ?? YOUTUBE_MARKET_DEADLINE_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);

  try {
    const searchUrl = buildFixedYouTubeUrl(YOUTUBE_SEARCH_URL, {
      part: 'snippet',
      type: 'video',
      maxResults: String(MAX_MARKET_RESULTS),
      q: query,
      key: apiKey,
    });

    const searchRaw = await readYouTubeJson(searchUrl, fetchFn, controller.signal);
    const searchParsed = SearchListResponseSchema.safeParse(searchRaw);
    if (!searchParsed.success) {
      throw new AppError('UPSTREAM', 'YouTube search returned an unexpected payload.');
    }

    const orderedIds: string[] = [];
    const searchSnippets = new Map<
      string,
      { title?: string; channelTitle?: string; publishedAt?: string }
    >();

    for (const item of searchParsed.data.items) {
      const videoId = item.id?.videoId;
      if (!videoId || searchSnippets.has(videoId)) continue;
      orderedIds.push(videoId);
      searchSnippets.set(videoId, item.snippet ?? {});
      if (orderedIds.length >= MAX_MARKET_RESULTS) break;
    }

    const videos: MarketVideo[] = [];

    if (orderedIds.length > 0) {
      const videosUrl = buildFixedYouTubeUrl(YOUTUBE_VIDEOS_URL, {
        part: 'snippet,statistics',
        id: orderedIds.join(','),
        key: apiKey,
      });

      const videosRaw = await readYouTubeJson(videosUrl, fetchFn, controller.signal);
      const videosParsed = VideosListResponseSchema.safeParse(videosRaw);
      if (!videosParsed.success) {
        throw new AppError('UPSTREAM', 'YouTube video details returned an unexpected payload.');
      }

      const detailsById = new Map(videosParsed.data.items.map((item) => [item.id, item]));

      for (const id of orderedIds) {
        const detail = detailsById.get(id);
        const fallback = searchSnippets.get(id);
        const rawTitle = detail?.snippet?.title ?? fallback?.title ?? '';
        const rawChannel = detail?.snippet?.channelTitle ?? fallback?.channelTitle ?? '';
        const publishedAt = (detail?.snippet?.publishedAt ?? fallback?.publishedAt ?? '').trim();

        const title = stripAngleBrackets(rawTitle).replace(/\s+/g, ' ').trim();
        const channelTitle = stripAngleBrackets(rawChannel).replace(/\s+/g, ' ').trim();
        if (!title || !channelTitle || !publishedAt) continue;

        videos.push({
          id,
          title,
          channelTitle,
          publishedAt,
          viewCount: detail?.statistics?.viewCount ?? null,
          url: `https://www.youtube.com/watch?v=${id}`,
        });
      }
    }

    const fetchedAt = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + YOUTUBE_MARKET_CACHE_TTL_MS;
    const expiresAt = new Date(expiresAtMs).toISOString();

    const result = MarketResponseSchema.parse({
      query,
      source: 'YouTube',
      cached: false,
      fetchedAt,
      expiresAt,
      videos,
    });

    writeCacheEntry(cache, cacheKey, { response: result, expiresAtMs }, nowMs);
    return result;
  } finally {
    clearTimeout(timer);
  }
}
