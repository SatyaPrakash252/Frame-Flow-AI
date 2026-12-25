import './zod-config';
import { z } from 'zod';
import { AppError } from './errors';

export const RELEASE_TYPES = ['Song', 'Short film', 'Trailer'] as const;
export const LANGUAGES = ['English', 'Hindi', 'Hinglish', 'Odia'] as const;
export const TONES = ['Cinematic', 'Emotional', 'Playful', 'Mysterious'] as const;

export const MAX_TOPIC_LENGTH = 500;
export const MAX_TITLE_VISIBLE_LENGTH = 70;
export const EXPECTED_TITLE_COUNT = 5;
export const MIN_DESCRIPTION_WORDS = 80;
export const MAX_DESCRIPTION_WORDS = 150;
export const MIN_HASHTAGS = 10;
export const MAX_HASHTAGS = 12;
export const MAX_TAG_WEIGHTED_CHARS = 500;
export const MAX_OVERLAY_WORDS = 5;

export type ReleaseType = (typeof RELEASE_TYPES)[number];
export type Language = (typeof LANGUAGES)[number];
export type Tone = (typeof TONES)[number];

export const SlateInputSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(1, 'Enter a topic between 1 and 500 characters.')
    .max(MAX_TOPIC_LENGTH, 'Topic must be 500 characters or fewer.'),
  type: z.enum(RELEASE_TYPES),
  language: z.enum(LANGUAGES),
  tone: z.enum(TONES),
});

export type SlateInput = z.infer<typeof SlateInputSchema>;

export const GeminiTitleSchema = z.object({
  hook: z.string().describe('Short distinct named hook style, e.g. Curiosity, Story, Contrast, Direct, Question.'),
  text: z.string().describe('YouTube title text of at most 70 characters, no < or > characters.'),
});

export const GeminiPackageJsonSchema = z.object({
  titles: z
    .array(GeminiTitleSchema)
    .describe('Exactly 5 titles, each with a different named hook and at most 70 characters.'),
  description: z.string().describe('YouTube description between 80 and 150 words.'),
  hashtags: z
    .array(z.string())
    .describe('10 to 12 hashtags starting with #, with the 3 strongest hashtags first.'),
  tags: z
    .array(z.string())
    .describe(
      'YouTube search tags whose comma-joined total plus 2 extra characters per tag with spaces is at most 500 characters.'
    ),
  thumbnail: z.object({
    concept: z.string().describe('Concrete visual composition for the video thumbnail.'),
    overlayText: z.string().describe('Thumbnail overlay text of 5 words or fewer.'),
  }),
});

export type GeminiRawPackage = z.infer<typeof GeminiPackageJsonSchema>;

export const TitleItemSchema = z.object({
  hook: z.string().min(1),
  text: z.string().min(1),
  warning: z.string().min(1).optional(),
});

export type TitleItem = z.infer<typeof TitleItemSchema>;

export const SectionWarningsSchema = z.object({
  titles: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  hashtags: z.string().min(1).optional(),
  tags: z.string().min(1).optional(),
  thumbnail: z.string().min(1).optional(),
});

export type SectionWarnings = z.infer<typeof SectionWarningsSchema>;

export const PackageContentSchema = z.object({
  titles: z.array(TitleItemSchema).min(1),
  description: z.string().min(1),
  hashtags: z.array(z.string().min(2)).min(1),
  tags: z.array(z.string().min(1)).min(1),
  thumbnail: z.object({
    concept: z.string().min(1),
    overlayText: z.string().min(1),
    warning: z.string().min(1).optional(),
  }),
  warnings: SectionWarningsSchema.optional(),
});

export type PackageContent = z.infer<typeof PackageContentSchema>;

export const GenerateResponseSchema = z.object({
  primary: PackageContentSchema,
  model: z.string().min(1),
});

export type GenerateResponse = z.infer<typeof GenerateResponseSchema>;

/** Removes angle brackets so raw markup tokens never enter output fields. */
export function stripAngleBrackets(value: string): string {
  return value.replace(/[<>]/g, '');
}

/** Counts whitespace-delimited words across Latin, Devanagari, and Odia scripts. */
export function countWords(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Computes YouTube Studio's weighted tag budget:
 * comma-joined length + 2 extra characters for each tag containing a space.
 */
export function calculateWeightedTagsLength(tags: readonly string[]): number {
  if (tags.length === 0) return 0;
  let total = tags.length - 1;
  for (const rawTag of tags) {
    const tag = rawTag.replace(/\s+/g, ' ').trim();
    total += tag.length + (tag.includes(' ') ? 2 : 0);
  }
  return total;
}

function normalizeTag(raw: string): string {
  return stripAngleBrackets(raw).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeHashtag(raw: string): string {
  const cleaned = stripAngleBrackets(raw).replace(/\s+/g, '').replace(/^#+/, '').trim();
  if (!cleaned) return '';
  return `#${cleaned}`;
}

function cleanTitles(rawTitles: GeminiRawPackage['titles']) {
  const seenHooks = new Set<string>();
  const cleaned: TitleItem[] = [];

  for (const item of rawTitles) {
    const hook = stripAngleBrackets(item.hook).replace(/\s+/g, ' ').trim();
    const text = stripAngleBrackets(item.text).replace(/\s+/g, ' ').trim();
    if (!hook || !text) continue;

    const itemWarnings: string[] = [];
    if (text.length > MAX_TITLE_VISIBLE_LENGTH) {
      itemWarnings.push(`${text.length} chars (over ${MAX_TITLE_VISIBLE_LENGTH} visible limit).`);
    }

    const hookKey = hook.toLowerCase();
    if (seenHooks.has(hookKey)) {
      itemWarnings.push(`Duplicate hook "${hook}".`);
    } else {
      seenHooks.add(hookKey);
    }

    cleaned.push({
      hook,
      text,
      ...(itemWarnings.length > 0 ? { warning: itemWarnings.join(' ') } : {}),
    });
  }

  return cleaned;
}

function deduplicateHashtags(rawHashtags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawHashtags) {
    const normalized = normalizeHashtag(raw);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

function deduplicateTags(rawTags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawTags) {
    const normalized = normalizeTag(raw);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

/**
 * Checks whether raw Gemini output meets all ideal count and character constraints
 * before deciding whether to run the single corrective retry.
 */
export function findConstraintIssues(raw: GeminiRawPackage): string[] {
  const issues: string[] = [];

  const titles = cleanTitles(raw.titles);
  if (titles.length !== EXPECTED_TITLE_COUNT) {
    issues.push(`Expected ${EXPECTED_TITLE_COUNT} non-empty titles, got ${titles.length}.`);
  }
  for (const t of titles) {
    if (t.warning) {
      issues.push(`Title "${t.text}": ${t.warning}`);
    }
  }

  const description = stripAngleBrackets(raw.description).trim();
  const descWords = countWords(description);
  if (descWords < MIN_DESCRIPTION_WORDS || descWords > MAX_DESCRIPTION_WORDS) {
    issues.push(
      `Description must be ${MIN_DESCRIPTION_WORDS}-${MAX_DESCRIPTION_WORDS} words, got ${descWords}.`
    );
  }

  const hashtags = deduplicateHashtags(raw.hashtags);
  if (hashtags.length < MIN_HASHTAGS || hashtags.length > MAX_HASHTAGS) {
    issues.push(`Hashtags must contain ${MIN_HASHTAGS}-${MAX_HASHTAGS} unique tags, got ${hashtags.length}.`);
  }

  const tags = deduplicateTags(raw.tags);
  const weightedLen = calculateWeightedTagsLength(tags);
  if (tags.length === 0) {
    issues.push('At least one search tag is required.');
  } else if (weightedLen > MAX_TAG_WEIGHTED_CHARS) {
    issues.push(
      `Search tags total ${weightedLen} weighted characters, exceeding ${MAX_TAG_WEIGHTED_CHARS}.`
    );
  }

  const overlayWords = countWords(stripAngleBrackets(raw.thumbnail.overlayText));
  if (overlayWords === 0 || overlayWords > MAX_OVERLAY_WORDS) {
    issues.push(`Thumbnail overlay text must be 1-${MAX_OVERLAY_WORDS} words, got ${overlayWords}.`);
  }

  return issues;
}

/**
 * Safely repairs parsed Gemini output when counts exceed bounds (dropping extra
 * hashtags/tags, stripping < and >) and attaches clear warnings on affected items.
 * Throws UPSTREAM only if a required section is missing or empty after sanitization.
 */
export function repairPackageWithWarnings(raw: GeminiRawPackage): PackageContent {
  const warnings: SectionWarnings = {};

  const allTitles = cleanTitles(raw.titles);
  if (allTitles.length === 0) {
    throw new AppError('UPSTREAM', 'The AI service omitted titles. Try generating again.');
  }
  let titles = allTitles;
  if (allTitles.length > EXPECTED_TITLE_COUNT) {
    titles = allTitles.slice(0, EXPECTED_TITLE_COUNT);
    warnings.titles = `Kept ${EXPECTED_TITLE_COUNT} titles (dropped ${allTitles.length - EXPECTED_TITLE_COUNT} extra).`;
  } else if (allTitles.length < EXPECTED_TITLE_COUNT) {
    warnings.titles = `Generated ${allTitles.length} titles (target ${EXPECTED_TITLE_COUNT}).`;
  }

  const description = stripAngleBrackets(raw.description).trim();
  if (!description) {
    throw new AppError('UPSTREAM', 'The AI service omitted the description. Try generating again.');
  }
  const descWords = countWords(description);
  if (descWords < MIN_DESCRIPTION_WORDS || descWords > MAX_DESCRIPTION_WORDS) {
    warnings.description = `Description is ${descWords} words (target ${MIN_DESCRIPTION_WORDS}-${MAX_DESCRIPTION_WORDS}).`;
  }

  const allHashtags = deduplicateHashtags(raw.hashtags);
  if (allHashtags.length === 0) {
    throw new AppError('UPSTREAM', 'The AI service omitted hashtags. Try generating again.');
  }
  let hashtags = allHashtags;
  if (allHashtags.length > MAX_HASHTAGS) {
    hashtags = allHashtags.slice(0, MAX_HASHTAGS);
    warnings.hashtags = `Kept top ${MAX_HASHTAGS} hashtags (dropped ${allHashtags.length - MAX_HASHTAGS} extra).`;
  } else if (allHashtags.length < MIN_HASHTAGS) {
    warnings.hashtags = `Generated ${allHashtags.length} hashtags (target ${MIN_HASHTAGS}-${MAX_HASHTAGS}).`;
  }

  const allTags = deduplicateTags(raw.tags);
  if (allTags.length === 0) {
    throw new AppError('UPSTREAM', 'The AI service omitted search tags. Try generating again.');
  }
  const keptTags: string[] = [];
  let droppedTagCount = 0;
  for (const tag of allTags) {
    const candidate = [...keptTags, tag];
    if (calculateWeightedTagsLength(candidate) <= MAX_TAG_WEIGHTED_CHARS) {
      keptTags.push(tag);
    } else {
      droppedTagCount += 1;
    }
  }
  if (keptTags.length === 0) {
    throw new AppError('UPSTREAM', 'No search tags fit within the 500-character YouTube limit.');
  }
  if (droppedTagCount > 0) {
    warnings.tags = `Kept ${keptTags.length} tags within ${MAX_TAG_WEIGHTED_CHARS} weighted chars (dropped ${droppedTagCount} extra).`;
  }

  const concept = stripAngleBrackets(raw.thumbnail.concept).trim();
  const overlayText = stripAngleBrackets(raw.thumbnail.overlayText).replace(/\s+/g, ' ').trim();
  if (!concept || !overlayText) {
    throw new AppError('UPSTREAM', 'The AI service omitted the thumbnail concept. Try generating again.');
  }
  const overlayWords = countWords(overlayText);
  let thumbWarning: string | undefined;
  if (overlayWords > MAX_OVERLAY_WORDS) {
    thumbWarning = `Overlay text is ${overlayWords} words (target ${MAX_OVERLAY_WORDS} or fewer).`;
    warnings.thumbnail = thumbWarning;
  }

  const hasSectionWarnings = Object.keys(warnings).length > 0;

  return {
    titles,
    description,
    hashtags,
    tags: keptTags,
    thumbnail: {
      concept,
      overlayText,
      ...(thumbWarning ? { warning: thumbWarning } : {}),
    },
    ...(hasSectionWarnings ? { warnings } : {}),
  };
}
