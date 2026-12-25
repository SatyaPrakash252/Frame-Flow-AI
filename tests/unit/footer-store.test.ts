import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_STUDIO_FOOTER,
  FOOTER_STORAGE_KEY,
  loadStudioFooter,
  resetMemoryFooterForTest,
  saveStudioFooter,
} from '../../src/lib/footer-store';
import type { StorageLike } from '../../src/lib/history';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('studio footer store', () => {
  beforeEach(() => {
    resetMemoryFooterForTest();
  });

  it('saves and loads versioned footer config', () => {
    const storage = makeMemoryStorage();
    expect(loadStudioFooter(storage).config).toEqual(DEFAULT_STUDIO_FOOTER);

    const saved = saveStudioFooter(
      {
        credits: 'Music: FrameFlow Lab',
        links: 'https://example.com',
        enabled: true,
      },
      storage
    );
    expect(saved.persisted).toBe(true);
    expect(storage.getItem(FOOTER_STORAGE_KEY)).toContain('"version":1');
    expect(loadStudioFooter(storage).config.credits).toBe('Music: FrameFlow Lab');
  });

  it('falls back to memory cleanly when storage throws', () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };

    const res = saveStudioFooter({ credits: 'Audio Lab', links: '', enabled: true }, blocked);
    expect(res.persisted).toBe(false);
    expect(loadStudioFooter(blocked).config.credits).toBe('Audio Lab');
  });
});
