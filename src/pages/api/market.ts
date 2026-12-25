import type { APIRoute } from 'astro';
import { isStudioKeyConfigured, verifyStudioKey } from '../../lib/auth';
import { ensureServerEnv } from '../../lib/env';
import { AppError, jsonErrorResponse } from '../../lib/errors';
import { MarketQuerySchema } from '../../lib/schemas';
import {
  fetchYouTubeMarket,
  type MarketCacheEntry,
} from '../../lib/youtube';

export interface MarketHandlerDeps {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  cache?: Map<string, MarketCacheEntry>;
  now?: () => number;
  deadlineMs?: number;
}

/** Pure GET handler for YouTube market research, unit-tested independently of Astro runtime. */
export async function handleMarketGet(
  request: Request,
  deps: MarketHandlerDeps = {}
): Promise<Response> {
  const env = ensureServerEnv(deps.env);

  if (!verifyStudioKey(request.headers.get('x-studio-key'), env.STUDIO_KEY)) {
    return jsonErrorResponse(
      'UNAUTHORIZED',
      'Studio access key is required or invalid. Enter the studio key and try again.'
    );
  }

  let q = '';
  try {
    q = new URL(request.url).searchParams.get('q') ?? '';
  } catch {
    return jsonErrorResponse('BAD_INPUT', 'Invalid request URL.');
  }

  const parsedQuery = MarketQuerySchema.safeParse({ q });
  if (!parsedQuery.success) {
    const message = parsedQuery.error.issues[0]?.message ?? 'Enter a valid search query.';
    return jsonErrorResponse('BAD_INPUT', message);
  }

  try {
    const result = await fetchYouTubeMarket(parsedQuery.data.q, {
      env,
      fetchFn: deps.fetchFn,
      cache: deps.cache,
      now: deps.now,
      deadlineMs: deps.deadlineMs,
    });

    const cacheHeader = isStudioKeyConfigured(env)
      ? 'no-store'
      : 'public, max-age=300, s-maxage=21600, stale-while-revalidate=3600';

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheHeader,
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return jsonErrorResponse(err.code, err.message, err.status);
    }
    return jsonErrorResponse(
      'UPSTREAM',
      'Could not load results from YouTube right now. Try again in a moment.'
    );
  }
}

export const GET: APIRoute = async ({ request }) => {
  return handleMarketGet(request);
};

export const ALL: APIRoute = async () => {
  return new Response(
    JSON.stringify({
      error: {
        code: 'BAD_INPUT',
        message: 'Method not allowed. Send a GET request.',
      },
    }),
    {
      status: 405,
      headers: {
        Allow: 'GET',
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
};
