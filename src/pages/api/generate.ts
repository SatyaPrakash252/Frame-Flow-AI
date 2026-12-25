import type { APIRoute } from 'astro';
import { PHASE2_MAX_BODY_BYTES, readJsonBodyWithLimit, verifyStudioKey } from '../../lib/auth';
import { ensureServerEnv } from '../../lib/env';
import { AppError, jsonErrorResponse } from '../../lib/errors';
import { generatePackage } from '../../lib/gemini';
import { GenerateRequestSchema } from '../../lib/schemas';

export interface GenerateHandlerDeps {
  env?: Record<string, string | undefined>;
  generateFn?: typeof generatePackage;
}

/** Pure handler separated for direct unit testing alongside the Astro API route. */
export async function handleGeneratePost(
  request: Request,
  deps: GenerateHandlerDeps = {}
): Promise<Response> {
  const env = ensureServerEnv(deps.env);

  if (!verifyStudioKey(request.headers.get('x-studio-key'), env.STUDIO_KEY)) {
    return jsonErrorResponse(
      'UNAUTHORIZED',
      'Studio access key is required or invalid. Enter the studio key and try again.'
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithLimit(request, PHASE2_MAX_BODY_BYTES);
  } catch (err) {
    if (err instanceof AppError) {
      return jsonErrorResponse(err.code, err.message, err.status);
    }
    return jsonErrorResponse('BAD_INPUT', 'Send a valid JSON request body.');
  }

  const parsed = GenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstMessage = parsed.error.issues[0]?.message ?? 'Check your inputs and try again.';
    return jsonErrorResponse('BAD_INPUT', firstMessage);
  }

  try {
    const generate = deps.generateFn ?? generatePackage;
    const result = await generate(parsed.data, { env });
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return jsonErrorResponse(err.code, err.message, err.status);
    }
    return jsonErrorResponse(
      'UPSTREAM',
      'The AI service returned an unexpected error. Try again in a moment.'
    );
  }
}

export const POST: APIRoute = async ({ request }) => {
  return handleGeneratePost(request);
};

export const ALL: APIRoute = async () => {
  return new Response(
    JSON.stringify({
      error: {
        code: 'BAD_INPUT',
        message: 'Method not allowed. Send a POST request with JSON.',
      },
    }),
    {
      status: 405,
      headers: {
        Allow: 'POST',
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
};
