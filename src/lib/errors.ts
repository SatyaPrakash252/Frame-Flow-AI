import { z } from 'zod';

export const ERROR_CODES = [
  'BAD_INPUT',
  'UNAUTHORIZED',
  'RATE_LIMITED',
  'BLOCKED',
  'TIMEOUT',
  'UPSTREAM',
  'NOT_CONFIGURED',
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  BAD_INPUT: 400,
  UNAUTHORIZED: 401,
  RATE_LIMITED: 429,
  BLOCKED: 422,
  TIMEOUT: 504,
  UPSTREAM: 502,
  NOT_CONFIGURED: 503,
};

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string().min(1),
  }),
});

export type ErrorResponseBody = z.infer<typeof ErrorResponseSchema>;

/** Typed application error mapped cleanly to an HTTP status and client-safe code. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status ?? ERROR_HTTP_STATUS[code];
  }
}

/** Builds a non-cacheable JSON error response without internal details or stack traces. */
export function jsonErrorResponse(code: ErrorCode, message: string, status?: number): Response {
  const httpStatus = status ?? ERROR_HTTP_STATUS[code];
  const payload: ErrorResponseBody = {
    error: {
      code,
      message,
    },
  };

  return new Response(JSON.stringify(payload), {
    status: httpStatus,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
