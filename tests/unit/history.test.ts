import { beforeEach, describe, expect, it } from 'vitest';
import {
  HISTORY_STORAGE_KEY,
  loadHistory,
  resetMemoryHistoryForTest,
  saveHistoryEntry,
  updateHistoryChosenTitle,
  type StorageLike,
} from '../../src/lib/history';
import type { GenerateResponse, SlateInput } from '../../src/lib/schemas';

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

const SAMPLE_INPUT: SlateInput = {
  topic: 'Rain theme short film teaser',
  type: 'Trailer',
  language: 'English',
  tone: 'Cinematic',
};

const SAMPLE_RESULT: GenerateResponse = {
  model: 'gemini-3.5-flash-lite',
  primary: {
    titles: [
      { hook: 'Curiosity', text: 'Title One' },
      { hook: 'Story', text: 'Title Two' },
      { hook: 'Contrast', text: 'Title Three' },
      { hook: 'Direct', text: 'Title Four' },
      { hook: 'Question', text: 'Title Five' },
    ],
    description: Array.from({ length: 85 }, (_, i) => `word${i}`).join(' '),
    hashtags: Array.from({ length: 10 }, (_, i) => `#Tag${i}`),
    tags: ['short film', 'trailer'],
    thumbnail: {
      concept: 'Empty editing desk',
      overlayText: 'CUT ZERO',
    },
  },
};

describe('versioned history store', () => {
  beforeEach(() => {
    resetMemoryHistoryForTest();
  });

  it('saves, loads, and updates chosen title without ever storing currentPackage', () => {
    const storage = makeMemoryStorage();
    const dirtyInput = {
      ...SAMPLE_INPUT,
      currentPackage: { stale: true },
      studioKey: ['secret', 'x'].join('-'),
    } as unknown as SlateInput;

    const saved = saveHistoryEntry(dirtyInput, SAMPLE_RESULT, 2, storage);
    expect(saved.persisted).toBe(true);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0].chosenTitleIndex).toBe(2);

    const rawSerialized = storage.getItem(HISTORY_STORAGE_KEY) ?? '';
    expect(rawSerialized).not.toContain('currentPackage');
    expect(rawSerialized).not.toContain('studioKey');

    const updated = updateHistoryChosenTitle(saved.entry.id, 4, storage);
    expect(updated.items[0].chosenTitleIndex).toBe(4);
    expect(loadHistory(storage).items[0].chosenTitleIndex).toBe(4);
  });

  it('falls back to session memory cleanly when localStorage throws', () => {
    const blockedStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };

    const saved = saveHistoryEntry(SAMPLE_INPUT, SAMPLE_RESULT, 1, blockedStorage);
    expect(saved.persisted).toBe(false);
    expect(saved.notice).toContain('session');

    const loaded = loadHistory(blockedStorage);
    expect(loaded.persisted).toBe(false);
    expect(loaded.items).toHaveLength(1);
  });
});
