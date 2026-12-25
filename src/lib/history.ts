import './zod-config';
import { z } from 'zod';
import {
  GenerateResponseSchema,
  SlateHistoryInputSchema,
  type GenerateRequest,
  type GenerateResponse,
  type SlateHistoryInput,
  type SlateInput,
} from './schemas';

export const HISTORY_STORAGE_KEY = 'frameflow.history.v1';
export const MAX_HISTORY_ITEMS = 40;

export const HistoryEntrySchema = z
  .object({
    id: z.string().min(1),
    createdAt: z.string().min(1),
    input: SlateHistoryInputSchema,
    result: GenerateResponseSchema,
    chosenTitleIndex: z.number().int().min(0),
    chosenSecondaryTitleIndex: z.number().int().min(0).optional(),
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

export interface HistoryImportResult {
  ok: boolean;
  addedCount: number;
  items: HistoryEntry[];
  persisted: boolean;
  error?: string;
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

/**
 * Picks only safe slate inputs for history storage; never stores currentPackage,
 * coverArt, refineInstruction, or studioKey.
 */
export function buildHistoryEntry(
  input: SlateInput & Partial<GenerateRequest>,
  result: GenerateResponse,
  chosenTitleIndex: number = 0,
  chosenSecondaryTitleIndex?: number
): HistoryEntry {
  const cleanInput: SlateHistoryInput = {
    topic: input.topic,
    type: input.type,
    language: input.language,
    tone: input.tone,
    ...(input.groundingText?.trim() ? { groundingText: input.groundingText.trim() } : {}),
    ...(input.secondLanguage ? { secondLanguage: input.secondLanguage } : {}),
  };

  const titleCount = result.primary.titles.length;
  const safeChoice =
    chosenTitleIndex >= 0 && chosenTitleIndex < titleCount ? chosenTitleIndex : 0;

  let safeSecondaryChoice: number | undefined;
  if (result.secondary) {
    const secCount = result.secondary.package.titles.length;
    const rawSec = chosenSecondaryTitleIndex ?? 0;
    safeSecondaryChoice = rawSec >= 0 && rawSec < secCount ? rawSec : 0;
  }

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
    ...(safeSecondaryChoice !== undefined
      ? { chosenSecondaryTitleIndex: safeSecondaryChoice }
      : {}),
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
  for (let limit = trimmed.length; limit >= 0; limit -= 1) {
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

/** Saves a generated take to history, never storing currentPackage, coverArt, or keys. */
export function saveHistoryEntry(
  input: SlateInput & Partial<GenerateRequest>,
  result: GenerateResponse,
  chosenTitleIndex: number = 0,
  storage?: StorageLike | null,
  chosenSecondaryTitleIndex?: number
): HistoryLoadResult & { entry: HistoryEntry } {
  const entry = buildHistoryEntry(input, result, chosenTitleIndex, chosenSecondaryTitleIndex);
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
  storage?: StorageLike | null,
  column: 'primary' | 'secondary' = 'primary'
): HistoryLoadResult {
  const existing = loadHistory(storage);
  const updated = existing.items.map((item) => {
    if (item.id !== id) return item;
    if (column === 'secondary' && item.result.secondary) {
      const validSec =
        chosenTitleIndex >= 0 && chosenTitleIndex < item.result.secondary.package.titles.length
          ? chosenTitleIndex
          : 0;
      return { ...item, chosenSecondaryTitleIndex: validSec };
    }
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

/** Filters history entries case-insensitively across topic, metadata, titles, and tags. */
export function searchHistory(items: readonly HistoryEntry[], query: string): HistoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];

  return items.filter((item) => {
    const haystack = [
      item.input.topic,
      item.input.type,
      item.input.language,
      item.input.secondLanguage ?? '',
      item.input.tone,
      item.input.groundingText ?? '',
      ...item.result.primary.titles.map((t) => t.text),
      ...item.result.primary.tags,
      ...(item.result.secondary?.package.titles.map((t) => t.text) ?? []),
    ]
      .join('\n')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/** Deletes one history entry by ID. */
export function deleteHistoryEntry(id: string, storage?: StorageLike | null): HistoryLoadResult {
  const existing = loadHistory(storage);
  const next = existing.items.filter((item) => item.id !== id);
  memoryFallbackItems = next;

  const store = resolveStorage(storage);
  if (!store) {
    return { items: next, persisted: false };
  }

  const saved = tryPersistItems(store, next);
  return {
    items: next,
    persisted: saved,
    ...(saved ? {} : { notice: 'Browser storage is blocked; removed for this session only.' }),
  };
}

/** Clears all saved history entries. */
export function clearHistory(storage?: StorageLike | null): HistoryLoadResult {
  memoryFallbackItems = [];
  const store = resolveStorage(storage);
  if (!store) {
    return { items: [], persisted: false };
  }
  try {
    store.removeItem(HISTORY_STORAGE_KEY);
    return { items: [], persisted: true };
  } catch {
    return {
      items: [],
      persisted: false,
      notice: 'Browser storage is blocked; cleared for this session only.',
    };
  }
}

/** Exports the current versioned history store as formatted JSON. */
export function exportHistoryJson(storage?: StorageLike | null): string {
  const { items } = loadHistory(storage);
  const payload: HistoryStore = {
    version: 1,
    items: items.slice(0, MAX_HISTORY_ITEMS),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Validates imported JSON strictly against HistoryStoreSchema and merges unique takes. */
export function importHistoryJson(
  rawJson: string,
  storage?: StorageLike | null
): HistoryImportResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    const current = loadHistory(storage);
    return {
      ok: false,
      addedCount: 0,
      items: current.items,
      persisted: current.persisted,
      error: 'Import failed: file is not valid JSON.',
    };
  }

  const validated = HistoryStoreSchema.safeParse(parsedJson);
  if (!validated.success) {
    const current = loadHistory(storage);
    return {
      ok: false,
      addedCount: 0,
      items: current.items,
      persisted: current.persisted,
      error: 'Import failed: JSON does not match the FrameFlow history v1 schema.',
    };
  }

  const current = loadHistory(storage);
  const existingIds = new Set(current.items.map((item) => item.id));
  const newItems = validated.data.items.filter((item) => !existingIds.has(item.id));
  const merged = [...newItems, ...current.items].slice(0, MAX_HISTORY_ITEMS);
  memoryFallbackItems = merged;

  const store = resolveStorage(storage);
  if (!store) {
    return {
      ok: true,
      addedCount: newItems.length,
      items: merged,
      persisted: false,
      notice: 'Browser storage is unavailable; imported takes kept for this session only.',
    };
  }

  const saved = tryPersistItems(store, merged);
  return {
    ok: true,
    addedCount: newItems.length,
    items: merged,
    persisted: saved,
    ...(saved
      ? {}
      : { notice: 'Browser storage is full or blocked; imported takes kept for this session.' }),
  };
}

/** Resets session fallback memory (used by unit tests). */
export function resetMemoryHistoryForTest(): void {
  memoryFallbackItems = [];
}
