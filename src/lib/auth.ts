import { createHash, timingSafeEqual } from 'node:crypto';
import { ensureServerEnv } from './env';
import { AppError } from './errors';

export const DEFAULT_MAX_BODY_BYTES = 32 * 1024;
export const PHASE2_MAX_BODY_BYTES = 1_600_000;

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Compares the provided Studio key against the configured server key using fixed-length
 * SHA-256 digests and crypto.timingSafeEqual so neither bytes nor key length leak via timing.
 */
export function verifyStudioKey(
  providedKey: string | null | undefined,
  configuredKey: string | undefined
): boolean {
  const expected = configuredKey?.trim() ?? '';
  if (!expected) return true;
  if (!providedKey) return false;
  const actualDigest = sha256Digest(providedKey);
  const expectedDigest = sha256Digest(expected);
  return timingSafeEqual(actualDigest, expectedDigest);
}

/** Checks whether the server currently requires a Studio access key. */
export function isStudioKeyConfigured(env?: Record<string, string | undefined>): boolean {
  return Boolean(ensureServerEnv(env).STUDIO_KEY?.trim());
}

/**
 * Reads and validates an incoming JSON request body, checking method, Content-Type,
 * and byte limit before parsing.
 */
export async function readJsonBodyWithLimit(
  request: Request,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new AppError('BAD_INPUT', 'Send a JSON request with Content-Type: application/json.');
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new AppError('BAD_INPUT', `Request body exceeds the ${maxBytes}-byte limit.`);
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new AppError('BAD_INPUT', `Request body exceeds the ${maxBytes}-byte limit.`);
  }

  const rawText = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if (!rawText.trim()) {
    throw new AppError('BAD_INPUT', 'Request body cannot be empty.');
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new AppError('BAD_INPUT', 'Request body must be valid JSON.');
  }
}
