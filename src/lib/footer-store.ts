import './zod-config';
import { z } from 'zod';
import type { StudioFooterConfig } from './formatters';
import type { StorageLike } from './history';

export const FOOTER_STORAGE_KEY = 'frameflow.footer.v1';

export const FooterStoreSchema = z
  .object({
    version: z.literal(1),
    credits: z.string().max(1500),
    links: z.string().max(1500),
    enabled: z.boolean(),
  })
  .strict();

export const DEFAULT_STUDIO_FOOTER: StudioFooterConfig = {
  credits: '',
  links: '',
  enabled: true,
};

let memoryFooterFallback: StudioFooterConfig = { ...DEFAULT_STUDIO_FOOTER };

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Loads saved studio credits/links footer with graceful fallback if storage is blocked. */
export function loadStudioFooter(storage?: StorageLike | null): {
  config: StudioFooterConfig;
  persisted: boolean;
} {
  const store = resolveStorage(storage);
  if (!store) {
    return { config: { ...memoryFooterFallback }, persisted: false };
  }

  try {
    const raw = store.getItem(FOOTER_STORAGE_KEY);
    if (!raw) {
      return { config: { ...DEFAULT_STUDIO_FOOTER }, persisted: true };
    }
    const parsed = FooterStoreSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { config: { ...DEFAULT_STUDIO_FOOTER }, persisted: true };
    }
    const config: StudioFooterConfig = {
      credits: parsed.data.credits,
      links: parsed.data.links,
      enabled: parsed.data.enabled,
    };
    memoryFooterFallback = config;
    return { config, persisted: true };
  } catch {
    return { config: { ...memoryFooterFallback }, persisted: false };
  }
}

/** Persists studio credits/links footer safely into localStorage or memory fallback. */
export function saveStudioFooter(
  config: StudioFooterConfig,
  storage?: StorageLike | null
): { config: StudioFooterConfig; persisted: boolean } {
  const validated = FooterStoreSchema.parse({
    version: 1,
    credits: config.credits.slice(0, 1500),
    links: config.links.slice(0, 1500),
    enabled: config.enabled,
  });
  const next: StudioFooterConfig = {
    credits: validated.credits,
    links: validated.links,
    enabled: validated.enabled,
  };
  memoryFooterFallback = next;

  const store = resolveStorage(storage);
  if (!store) {
    return { config: next, persisted: false };
  }

  try {
    store.setItem(FOOTER_STORAGE_KEY, JSON.stringify(validated));
    return { config: next, persisted: true };
  } catch {
    return { config: next, persisted: false };
  }
}

/** Resets in-memory footer fallback for tests. */
export function resetMemoryFooterForTest(): void {
  memoryFooterFallback = { ...DEFAULT_STUDIO_FOOTER };
}
