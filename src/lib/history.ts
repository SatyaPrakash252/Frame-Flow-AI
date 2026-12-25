import './zod-config';
import { z } from 'zod';
import {
  GenerateResponseSchema,
  SlateInputSchema,
  type GenerateResponse,
  type SlateInput,
} from './schemas';

export const HISTORY_STORAGE_KEY = 'frameflow.history.v1';
export const MAX_HISTORY_ITEMS = 40;

const StrictSlateInputSchema = SlateInputSchema.strict();

export const HistoryEntrySchema = z
  .object({
    id: z.string().min(1),
    createdAt: z.string().min(1),
    input: StrictSlateInputSchema,
    result: GenerateResponseSchema,
    chosenTitleIndex: z.number().int().min(0),
  })
  .strict();

export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export const HistoryStoreSchema = z
  .object({
    version: z.literal(1),
    items: z.array(HistoryEntrySchema).max(MAX_HISTORY_ITEMS),
  })
  .strict();

export type HistoryStore = z.infer<typeof HistoryStoreSchema>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface HistoryLoadResult {
  items: HistoryEntry[];
  persisted: boolean;
  notice?: string;
}

let memoryFallbackItems: HistoryEntry[] = [];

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

/** Strips any disallowed extra keys (such as currentPackage or studioKey) before saving. */
export function buildHistoryEntry(
  input: SlateInput,
  result: GenerateResponse,
  chosenTitleIndex: number = 0
): HistoryEntry {
  const cleanInput: SlateInput = {
    topic: input.topic,
    type: input.type,
    language: input.language,
    tone: input.tone,
  };

  const titleCount = result.primary.titles.length;
  const safeChoice =
    chosenTitleIndex >= 0 && chosenTitleIndex < titleCount ? chosenTitleIndex : 0;

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `take-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return HistoryEntrySchema.parse({
    id,
    createdAt: new Date().toISOString(),
    input: cleanInput,
    result,
    chosenTitleIndex: safeChoice,
  });
}

/** Reads history from localStorage or falls back cleanly to in-memory storage if blocked. */
export function loadHistory(storage?: StorageLike | null): HistoryLoadResult {
  const store = resolveStorage(storage);
  if (!store) {
    return {
      items: [...memoryFallbackItems],
      persisted: false,
      notice: 'Browser storage is unavailable; takes are kept for this session only.',
    };
  }

  try {
    const raw = store.getItem(HISTORY_STORAGE_KEY);
    if (!raw) {
      return { items: [], persisted: true };
    }
    const parsedJson: unknown = JSON.parse(raw);
    const parsed = HistoryStoreSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return {
        items: [],
        persisted: true,
        notice: 'Previous local history format could not be read.',
      };
    }
    memoryFallbackItems = parsed.data.items;
    return { items: parsed.data.items, persisted: true };
  } catch {
    return {
      items: [...memoryFallbackItems],
      persisted: false,
      notice: 'Browser storage is blocked; takes are kept for this session only.',
    };
  }
}

function tryPersistItems(store: StorageLike, items: HistoryEntry[]): boolean {
  const trimmed = items.slice(0, MAX_HISTORY_ITEMS);
  for (let limit = trimmed.length; limit >= 1; limit -= 1) {
    const slice = trimmed.slice(0, limit);
    const payload: HistoryStore = { version: 1, items: slice };
    try {
      store.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      // Try again with fewer older items when storage quota is tight.
    }
  }
  return false;
}

/** Saves a generated take to history, never storing currentPackage or keys. */
export function saveHistoryEntry(
  input: SlateInput,
  result: GenerateResponse,
  chosenTitleIndex: number = 0,
  storage?: StorageLike | null
): HistoryLoadResult & { entry: HistoryEntry } {
  const entry = buildHistoryEntry(input, result, chosenTitleIndex);
  const existing = loadHistory(storage);
  const nextItems = [entry, ...existing.items].slice(0, MAX_HISTORY_ITEMS);
  memoryFallbackItems = nextItems;

  const store = resolveStorage(storage);
  if (!store) {
    return {
      entry,
      items: nextItems,
      persisted: false,
      notice: 'Browser storage is unavailable; saved for this session only.',
    };
  }

  const saved = tryPersistItems(store, nextItems);
  if (!saved) {
    return {
      entry,
      items: nextItems,
      persisted: false,
      notice: 'Browser storage is full or blocked; saved for this session only.',
    };
  }

  return {
    entry,
    items: loadHistory(store).items,
    persisted: true,
  };
}

/** Updates which title take was circled for an existing history entry. */
export function updateHistoryChosenTitle(
  id: string,
  chosenTitleIndex: number,
  storage?: StorageLike | null
): HistoryLoadResult {
  const existing = loadHistory(storage);
  const updated = existing.items.map((item) => {
    if (item.id !== id) return item;
    const validIndex =
      chosenTitleIndex >= 0 && chosenTitleIndex < item.result.primary.titles.length
        ? chosenTitleIndex
        : 0;
    return { ...item, chosenTitleIndex: validIndex };
  });
  memoryFallbackItems = updated;

  const store = resolveStorage(storage);
  if (!store) {
    return { items: updated, persisted: false };
  }

  const saved = tryPersistItems(store, updated);
  return {
    items: updated,
    persisted: saved,
    ...(saved ? {} : { notice: 'Browser storage is full or blocked; choice kept for this session.' }),
  };
}

/** Resets session fallback memory (used by unit tests). */
export function resetMemoryHistoryForTest(): void {
  memoryFallbackItems = [];
}
