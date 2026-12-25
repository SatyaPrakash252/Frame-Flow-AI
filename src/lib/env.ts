import fs from 'node:fs';
import path from 'node:path';

let loadedDevEnv = false;

/**
 * Ensures server-only `.env` variables populate `process.env` during `astro dev`
 * without statically inlining secrets via `import.meta.env` into build bundles.
 */
export function ensureServerEnv(
  explicitEnv?: Record<string, string | undefined>
): Record<string, string | undefined> {
  if (explicitEnv) {
    return explicitEnv;
  }

  const isDev = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (!loadedDevEnv && isDev && typeof process.loadEnvFile === 'function') {
    loadedDevEnv = true;
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {
        // Ignore unreadable .env; runtime process.env remains authoritative.
      }
    }
  }

  return process.env;
}
