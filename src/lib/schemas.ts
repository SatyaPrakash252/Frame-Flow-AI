import './zod-config';
import { z } from 'zod';
import { AppError } from './errors';

export const RELEASE_TYPES = ['Song', 'Short film', 'Trailer'] as const;
export const LANGUAGES = ['English', 'Hindi', 'Hinglish', 'Odia'] as const;
export const TONES = ['Cinematic', 'Emotional', 'Playful', 'Mysterious'] as const;
export const SECTION_KEYS = ['titles', 'description', 'hashtags', 'tags', 'thumbnail'] as const;
export const GENERATE_MODES = ['full', 'regenerate_section', 'refine'] as const;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const MAX_TOPIC_LENGTH = 500;
export const MAX_GROUNDING_LENGTH = 4000;
export const MAX_REFINE_LENGTH = 160;
export const MAX_COVER_ART_BYTES = 1_048_576;
export const MAX_TITLE_VISIBLE_LENGTH = 70;
export const MAX_TITLE_HARD_LENGTH = 100;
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
export type SectionKey = (typeof SECTION_KEYS)[number];
export type GenerateMode = (typeof GENERATE_MODES)[number];
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** Decodes strict base64 text into bytes, returning null on invalid formatting. */
export function decodeBase64Bytes(base64: string): Uint8Array | null {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned || cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return null;
  }
  try {
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(cleaned, 'base64'));
    }
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/** Verifies magic bytes of decoded image buffers against supported raster types. */
export function detectImageMagicMime(bytes: Uint8Array): AllowedImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export const CoverArtSchema = z
  .object({
    mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
    data: z.string().min(1, 'Cover art payload is empty.'),
  })
  .superRefine((val, ctx) => {
    const bytes = decodeBase64Bytes(val.data);
    if (!bytes || bytes.byteLength === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cover art must be valid base64 image data.',
      });
      return;
    }
    if (bytes.byteLength >= MAX_COVER_ART_BYTES) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cover art must be under 1 MB.',
      });
      return;
    }
    const detected = detectImageMagicMime(bytes);
    if (!detected || detected !== val.mimeType) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cover art bytes do not match a valid JPEG, PNG, or WebP image.',
      });
    }
  });

export type CoverArtInput = z.infer<typeof CoverArtSchema>;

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

export const SlateHistoryInputSchema = SlateInputSchema.extend({
  groundingText: z
    .string()
    .trim()
    .max(MAX_GROUNDING_LENGTH, 'Grounding text must be 4000 characters or fewer.')
    .optional(),
  secondLanguage: z.enum(LANGUAGES).optional(),
}).strict();

export type SlateHistoryInput = z.infer<typeof SlateHistoryInputSchema>;

export const GeminiTitleSchema = z.object({
  hook: z
    .string()
    .describe('Short distinct named hook style, e.g. Curiosity, Story, Contrast, Direct, Question.'),
  text: z.string().describe('YouTube title text of at most 70 characters, no < or > characters.'),
});

export const GeminiThumbnailSchema = z.object({
  concept: z.string().describe('Concrete visual composition for the video thumbnail.'),
  overlayText: z.string().describe('Thumbnail overlay text of 5 words or fewer.'),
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
  thumbnail: GeminiThumbnailSchema,
});

export type GeminiRawPackage = z.infer<typeof GeminiPackageJsonSchema>;

export const GeminiSectionSchemas = {
  titles: z.object({ titles: GeminiPackageJsonSchema.shape.titles }),
  description: z.object({ description: GeminiPackageJsonSchema.shape.description }),
  hashtags: z.object({ hashtags: GeminiPackageJsonSchema.shape.hashtags }),
  tags: z.object({ tags: GeminiPackageJsonSchema.shape.tags }),
  thumbnail: z.object({ thumbnail: GeminiThumbnailSchema }),
} as const;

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

export const GenerateRequestSchema = SlateInputSchema.extend({
  groundingText: z
    .string()
    .trim()
    .max(MAX_GROUNDING_LENGTH, 'Grounding text must be 4000 characters or fewer.')
    .optional(),
  coverArt: CoverArtSchema.optional(),
  secondLanguage: z.enum(LANGUAGES).optional(),
  mode: z.enum(GENERATE_MODES).default('full'),
  section: z.enum(SECTION_KEYS).optional(),
  refineInstruction: z
    .string()
    .trim()
    .max(MAX_REFINE_LENGTH, 'Refinement instruction must be 160 characters or fewer.')
    .optional(),
  currentPackage: PackageContentSchema.optional(),
  secondaryCurrentPackage: PackageContentSchema.optional(),
  target: z.enum(['primary', 'secondary']).default('primary'),
}).superRefine((val, ctx) => {
  if (val.secondLanguage && val.secondLanguage === val.language) {
    ctx.addIssue({
      code: 'custom',
      message: 'Choose a second language different from the primary language.',
    });
  }
  if (val.mode === 'regenerate_section') {
    if (!val.section) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose which section to regenerate.',
      });
    }
    const targetPkg = val.target === 'secondary' ? val.secondaryCurrentPackage : val.currentPackage;
    if (!targetPkg) {
      ctx.addIssue({
        code: 'custom',
        message: 'Generate a package before regenerating a single section.',
      });
    }
  }
  if (val.mode === 'refine') {
    if (!val.refineInstruction || val.refineInstruction.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a short refinement instruction.',
      });
    }
    const targetPkg = val.target === 'secondary' ? val.secondaryCurrentPackage : val.currentPackage;
    if (!targetPkg) {
      ctx.addIssue({
        code: 'custom',
        message: 'Generate a package before refining it.',
      });
    }
  }
  if (val.target === 'secondary' && !val.secondLanguage) {
    ctx.addIssue({
      code: 'custom',
      message: 'Select a second language when updating the secondary package.',
    });
  }
});

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;

export const SecondaryPackageSchema = z.object({
  language: z.enum(LANGUAGES),
  package: PackageContentSchema,
});

export const GenerateResponseSchema = z.object({
  primary: PackageContentSchema,
  secondary: SecondaryPackageSchema.optional(),
  model: z.string().min(1),
});

export type GenerateResponse = z.infer<typeof GenerateResponseSchema>;

export const MAX_MARKET_QUERY_LENGTH = 160;
export const MAX_MARKET_RESULTS = 10;

export const MarketQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Enter a search query to check YouTube.')
    .max(MAX_MARKET_QUERY_LENGTH, 'Search query must be 160 characters or fewer.'),
});

export type MarketQuery = z.infer<typeof MarketQuerySchema>;

export const MarketVideoSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  title: z.string().min(1),
  channelTitle: z.string().min(1),
  publishedAt: z.string().min(1),
  viewCount: z.string().regex(/^\d+$/).nullable(),
  url: z
    .string()
    .url()
    .refine((value) => value.startsWith('https://www.youtube.com/watch?v=')),
});

export type MarketVideo = z.infer<typeof MarketVideoSchema>;

export const MarketResponseSchema = z.object({
  query: z.string().min(1),
  source: z.literal('YouTube'),
  cached: z.boolean(),
  fetchedAt: z.string().min(1),
  expiresAt: z.string().min(1),
  videos: z.array(MarketVideoSchema).max(MAX_MARKET_RESULTS),
});

export type MarketResponse = z.infer<typeof MarketResponseSchema>;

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

function repairTitlesSection(rawTitles: GeminiRawPackage['titles']) {
  const allTitles = cleanTitles(rawTitles);
  if (allTitles.length === 0) {
    throw new AppError('UPSTREAM', 'The AI service omitted titles. Try generating again.');
  }
  let warning: string | undefined;
  let titles = allTitles;
  if (allTitles.length > EXPECTED_TITLE_COUNT) {
    titles = allTitles.slice(0, EXPECTED_TITLE_COUNT);
    warning = `Kept ${EXPECTED_TITLE_COUNT} titles (dropped ${allTitles.length - EXPECTED_TITLE_COUNT} extra).`;
  } else if (allTitles.length < EXPECTED_TITLE_COUNT) {
    warning = `Generated ${allTitles.length} titles (target ${EXPECTED_TITLE_COUNT}).`;
  }
  return { titles, warning };
}

function repairDescriptionSection(rawDescription: string) {
  const description = stripAngleBrackets(rawDescription).trim();
  if (!description) {
    throw new AppError('UPSTREAM', 'The AI service omitted the description. Try generating again.');
  }
  const descWords = countWords(description);
  const warning =
    descWords < MIN_DESCRIPTION_WORDS || descWords > MAX_DESCRIPTION_WORDS
      ? `Description is ${descWords} words (target ${MIN_DESCRIPTION_WORDS}-${MAX_DESCRIPTION_WORDS}).`
      : undefined;
  return { description, warning };
}

function repairHashtagsSection(rawHashtags: readonly string[]) {
  const allHashtags = deduplicateHashtags(rawHashtags);
  if (allHashtags.length === 0) {
    throw new AppError('UPSTREAM', 'The AI service omitted hashtags. Try generating again.');
  }
  let warning: string | undefined;
  let hashtags = allHashtags;
  if (allHashtags.length > MAX_HASHTAGS) {
    hashtags = allHashtags.slice(0, MAX_HASHTAGS);
    warning = `Kept top ${MAX_HASHTAGS} hashtags (dropped ${allHashtags.length - MAX_HASHTAGS} extra).`;
  } else if (allHashtags.length < MIN_HASHTAGS) {
    warning = `Generated ${allHashtags.length} hashtags (target ${MIN_HASHTAGS}-${MAX_HASHTAGS}).`;
  }
  return { hashtags, warning };
}

function repairTagsSection(rawTags: readonly string[]) {
  const allTags = deduplicateTags(rawTags);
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
  const warning =
    droppedTagCount > 0
      ? `Kept ${keptTags.length} tags within ${MAX_TAG_WEIGHTED_CHARS} weighted chars (dropped ${droppedTagCount} extra).`
      : undefined;
  return { tags: keptTags, warning };
}

function repairThumbnailSection(rawThumbnail: GeminiRawPackage['thumbnail']) {
  const concept = stripAngleBrackets(rawThumbnail.concept).trim();
  const overlayText = stripAngleBrackets(rawThumbnail.overlayText).replace(/\s+/g, ' ').trim();
  if (!concept || !overlayText) {
    throw new AppError('UPSTREAM', 'The AI service omitted the thumbnail concept. Try generating again.');
  }
  const overlayWords = countWords(overlayText);
  const warning =
    overlayWords > MAX_OVERLAY_WORDS
      ? `Overlay text is ${overlayWords} words (target ${MAX_OVERLAY_WORDS} or fewer).`
      : undefined;
  return {
    thumbnail: {
      concept,
      overlayText,
      ...(warning ? { warning } : {}),
    },
    warning,
  };
}

/** Finds soft constraint issues across a single section or the whole raw package. */
export function findSectionConstraintIssues(
  section: SectionKey,
  raw: Partial<GeminiRawPackage>,
  expectedLanguage?: Language
): string[] {
  const issues: string[] = [];

  if (section === 'titles') {
    const titles = cleanTitles(raw.titles ?? []);
    if (titles.length !== EXPECTED_TITLE_COUNT) {
      issues.push(`Expected ${EXPECTED_TITLE_COUNT} non-empty titles, got ${titles.length}.`);
    }
    for (const t of titles) {
      if (t.warning) {
        issues.push(`Title "${t.text}": ${t.warning}`);
      }
    }
    if (expectedLanguage === 'Hindi') {
      const hasDevanagari = titles.some((t) => /\p{Script=Devanagari}/u.test(t.text));
      if (!hasDevanagari) {
        issues.push('Titles must be written in Hindi (Devanagari script), not English or Roman script.');
      }
    } else if (expectedLanguage === 'Odia') {
      const hasOriya = titles.some((t) => /\p{Script=Oriya}/u.test(t.text));
      if (!hasOriya) {
        issues.push('Titles must be written in Odia (Odia script), not English.');
      }
    }
  }

  if (section === 'description') {
    const description = stripAngleBrackets(raw.description ?? '').trim();
    const descWords = countWords(description);
    if (descWords < MIN_DESCRIPTION_WORDS || descWords > MAX_DESCRIPTION_WORDS) {
      issues.push(
        `Description must be ${MIN_DESCRIPTION_WORDS}-${MAX_DESCRIPTION_WORDS} words, got ${descWords}.`
      );
    }
    if (expectedLanguage === 'Hindi' && !/\p{Script=Devanagari}/u.test(description)) {
      issues.push(
        'Description must be written in Hindi (Devanagari script), not English or Roman script.'
      );
    } else if (expectedLanguage === 'Odia' && !/\p{Script=Oriya}/u.test(description)) {
      issues.push('Description must be written in Odia (Odia script), not English.');
    }
  }

  if (section === 'hashtags') {
    const hashtags = deduplicateHashtags(raw.hashtags ?? []);
    if (hashtags.length < MIN_HASHTAGS || hashtags.length > MAX_HASHTAGS) {
      issues.push(
        `Hashtags must contain ${MIN_HASHTAGS}-${MAX_HASHTAGS} unique tags, got ${hashtags.length}.`
      );
    }
  }

  if (section === 'tags') {
    const tags = deduplicateTags(raw.tags ?? []);
    const weightedLen = calculateWeightedTagsLength(tags);
    if (tags.length === 0) {
      issues.push('At least one search tag is required.');
    } else if (weightedLen > MAX_TAG_WEIGHTED_CHARS) {
      issues.push(
        `Search tags total ${weightedLen} weighted characters, exceeding ${MAX_TAG_WEIGHTED_CHARS}.`
      );
    }
  }

  if (section === 'thumbnail') {
    const overlayWords = countWords(stripAngleBrackets(raw.thumbnail?.overlayText ?? ''));
    if (overlayWords === 0 || overlayWords > MAX_OVERLAY_WORDS) {
      issues.push(
        `Thumbnail overlay text must be 1-${MAX_OVERLAY_WORDS} words, got ${overlayWords}.`
      );
    }
  }

  return issues;
}

/**
 * Checks whether raw Gemini output meets all ideal count and character constraints
 * before deciding whether to run the single corrective retry.
 */
export function findConstraintIssues(
  raw: GeminiRawPackage,
  expectedLanguage?: Language
): string[] {
  return SECTION_KEYS.flatMap((section) =>
    findSectionConstraintIssues(section, raw, expectedLanguage)
  );
}

/**
 * Safely repairs parsed Gemini output when counts exceed bounds (dropping extra
 * hashtags/tags, stripping < and >) and attaches clear warnings on affected items.
 */
export function repairPackageWithWarnings(raw: GeminiRawPackage): PackageContent {
  const warnings: SectionWarnings = {};
  const titleRes = repairTitlesSection(raw.titles);
  const descRes = repairDescriptionSection(raw.description);
  const hashRes = repairHashtagsSection(raw.hashtags);
  const tagRes = repairTagsSection(raw.tags);
  const thumbRes = repairThumbnailSection(raw.thumbnail);

  if (titleRes.warning) warnings.titles = titleRes.warning;
  if (descRes.warning) warnings.description = descRes.warning;
  if (hashRes.warning) warnings.hashtags = hashRes.warning;
  if (tagRes.warning) warnings.tags = tagRes.warning;
  if (thumbRes.warning) warnings.thumbnail = thumbRes.warning;

  const hasSectionWarnings = Object.keys(warnings).length > 0;

  return {
    titles: titleRes.titles,
    description: descRes.description,
    hashtags: hashRes.hashtags,
    tags: tagRes.tags,
    thumbnail: thumbRes.thumbnail,
    ...(hasSectionWarnings ? { warnings } : {}),
  };
}

/** Repairs one regenerated/refined section and merges it without touching other sections. */
export function mergeRepairedSection(
  base: PackageContent,
  section: SectionKey,
  rawSection: Partial<GeminiRawPackage>
): PackageContent {
  const nextWarnings: SectionWarnings = { ...(base.warnings ?? {}) };
  let next: PackageContent = { ...base };

  if (section === 'titles') {
    if (!rawSection.titles) {
      throw new AppError('UPSTREAM', 'The AI service omitted titles. Try again.');
    }
    const res = repairTitlesSection(rawSection.titles);
    next = { ...next, titles: res.titles };
    if (res.warning) nextWarnings.titles = res.warning;
    else delete nextWarnings.titles;
  } else if (section === 'description') {
    if (typeof rawSection.description !== 'string') {
      throw new AppError('UPSTREAM', 'The AI service omitted the description. Try again.');
    }
    const res = repairDescriptionSection(rawSection.description);
    next = { ...next, description: res.description };
    if (res.warning) nextWarnings.description = res.warning;
    else delete nextWarnings.description;
  } else if (section === 'hashtags') {
    if (!rawSection.hashtags) {
      throw new AppError('UPSTREAM', 'The AI service omitted hashtags. Try again.');
    }
    const res = repairHashtagsSection(rawSection.hashtags);
    next = { ...next, hashtags: res.hashtags };
    if (res.warning) nextWarnings.hashtags = res.warning;
    else delete nextWarnings.hashtags;
  } else if (section === 'tags') {
    if (!rawSection.tags) {
      throw new AppError('UPSTREAM', 'The AI service omitted search tags. Try again.');
    }
    const res = repairTagsSection(rawSection.tags);
    next = { ...next, tags: res.tags };
    if (res.warning) nextWarnings.tags = res.warning;
    else delete nextWarnings.tags;
  } else if (section === 'thumbnail') {
    if (!rawSection.thumbnail) {
      throw new AppError('UPSTREAM', 'The AI service omitted the thumbnail concept. Try again.');
    }
    const res = repairThumbnailSection(rawSection.thumbnail);
    next = { ...next, thumbnail: res.thumbnail };
    if (res.warning) nextWarnings.thumbnail = res.warning;
    else delete nextWarnings.thumbnail;
  }

  if (Object.keys(nextWarnings).length > 0) {
    return { ...next, warnings: nextWarnings };
  }
  const { warnings: _removed, ...withoutWarnings } = next;
  return withoutWarnings;
}
