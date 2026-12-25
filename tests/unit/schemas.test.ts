import { describe, expect, it } from 'vitest';
import {
  calculateWeightedTagsLength,
  countWords,
  detectImageMagicMime,
  findConstraintIssues,
  GenerateRequestSchema,
  mergeRepairedSection,
  repairPackageWithWarnings,
  SlateInputSchema,
  type GeminiRawPackage,
} from '../../src/lib/schemas';
import { AppError } from '../../src/lib/errors';

function makeValidRawPackage(): GeminiRawPackage {
  const words85 = Array.from({ length: 85 }, (_, i) => `word${i + 1}`).join(' ');
  return {
    titles: [
      { hook: 'Curiosity', text: 'What Happened When the Lights Went Out' },
      { hook: 'Story', text: 'Midnight Studio Session Behind the Rain Track' },
      { hook: 'Contrast', text: 'One Synth, Zero Sleep, Full Film Score' },
      { hook: 'Direct', text: 'Monsoon Echoes — Original Indie Short Film' },
      { hook: 'Question', text: 'Can an AI Choir Carry a Quiet Ballad?' },
    ],
    description: words85,
    hashtags: [
      '#IndieMusic',
      '#AIFilm',
      '#ShortFilm',
      '#OriginalSong',
      '#SynthBallad',
      '#SoundDesign',
      '#FilmScore',
      '#IndieCinema',
      '#StudioSession',
      '#NewRelease',
    ],
    tags: ['indie music', 'short film', 'ai cinema', 'soundtrack'],
    thumbnail: {
      concept: 'Wide shot of empty mixing desk lit by amber work lamp.',
      overlayText: 'AFTER THE LAST TRAIN',
    },
  };
}

describe('SlateInputSchema', () => {
  it('accepts valid English and Odia inputs with emoji', () => {
    const res = SlateInputSchema.safeParse({
      topic: 'ଓଡ଼ିଆ ଲୋଫାଇ ଗୀତ 🎬 about coastal monsoon nights',
      type: 'Song',
      language: 'Odia',
      tone: 'Cinematic',
    });
    expect(res.success).toBe(true);
  });

  it('rejects empty topic and 501-character topic', () => {
    expect(
      SlateInputSchema.safeParse({
        topic: '   ',
        type: 'Song',
        language: 'English',
        tone: 'Cinematic',
      }).success
    ).toBe(false);

    expect(
      SlateInputSchema.safeParse({
        topic: 'a'.repeat(501),
        type: 'Trailer',
        language: 'Hindi',
        tone: 'Mysterious',
      }).success
    ).toBe(false);

    expect(
      SlateInputSchema.safeParse({
        topic: 'a'.repeat(500),
        type: 'Short film',
        language: 'Hinglish',
        tone: 'Playful',
      }).success
    ).toBe(true);
  });

  it('rejects invalid enums', () => {
    expect(
      SlateInputSchema.safeParse({
        topic: 'Valid topic',
        type: 'Podcast',
        language: 'English',
        tone: 'Cinematic',
      }).success
    ).toBe(false);
  });
});

describe('countWords and calculateWeightedTagsLength', () => {
  it('counts words across English, Hindi, and Odia scripts', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('one  two\nthree')).toBe(3);
    expect(countWords('ନୂଆ ଓଡ଼ିଆ ସିନେମା ଟ୍ରେଲର')).toBe(4);
    expect(countWords('यह नई कहानी है')).toBe(4);
  });

  it('calculates tag length with commas and +2 for tags containing spaces', () => {
    expect(calculateWeightedTagsLength([])).toBe(0);
    expect(calculateWeightedTagsLength(['music'])).toBe(5);
    expect(calculateWeightedTagsLength(['ai', 'short film'])).toBe(2 + 1 + 10 + 2);
    expect(calculateWeightedTagsLength(['one two', 'three four'])).toBe(7 + 2 + 1 + 10 + 2);
  });
});

describe('findConstraintIssues and repairPackageWithWarnings', () => {
  it('passes valid package with zero issues and zero warnings', () => {
    const raw = makeValidRawPackage();
    expect(findConstraintIssues(raw)).toEqual([]);
    const repaired = repairPackageWithWarnings(raw);
    expect(repaired.warnings).toBeUndefined();
    expect(repaired.titles).toHaveLength(5);
    expect(repaired.hashtags).toHaveLength(10);
  });

  it('strips < and > and safely drops extra hashtags and tags beyond limits with warnings', () => {
    const raw = makeValidRawPackage();
    raw.titles[0] = {
      hook: 'Curiosity',
      text: '<script>alert(1)</script> ' + 'x'.repeat(60),
    };
    raw.titles[1] = {
      hook: 'curiosity',
      text: 'Second title sharing hook',
    };
    raw.description = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ');
    raw.hashtags = Array.from({ length: 15 }, (_, i) => `Tag${i + 1}`);
    raw.tags = Array.from({ length: 40 }, (_, i) => `long tag entry ${i + 1}`);
    raw.thumbnail.overlayText = 'One Two Three Four Five Six';

    const issues = findConstraintIssues(raw);
    expect(issues.length).toBeGreaterThan(0);

    const repaired = repairPackageWithWarnings(raw);
    expect(repaired.titles[0].text).not.toContain('<');
    expect(repaired.titles[0].text).not.toContain('>');
    expect(repaired.titles[0].warning).toContain('over 70');
    expect(repaired.titles[1].warning).toContain('Duplicate hook');
    expect(repaired.hashtags).toHaveLength(12);
    expect(repaired.hashtags[0]).toBe('#Tag1');
    expect(repaired.warnings?.hashtags).toContain('dropped 3 extra');
    expect(calculateWeightedTagsLength(repaired.tags)).toBeLessThanOrEqual(500);
    expect(repaired.warnings?.tags).toContain('dropped');
    expect(repaired.warnings?.description).toContain('60 words');
    expect(repaired.thumbnail.warning).toContain('6 words');
  });

  it('throws UPSTREAM when a required section is missing or empty', () => {
    const raw = makeValidRawPackage();
    raw.titles = [];
    expect(() => repairPackageWithWarnings(raw)).toThrow(AppError);
    try {
      repairPackageWithWarnings(raw);
    } catch (err) {
      expect((err as AppError).code).toBe('UPSTREAM');
    }
  });
});

describe('Phase 2 schemas, cover art magic bytes, and section merge', () => {
  it('validates JPEG, PNG, and WebP magic bytes and rejects spoofed or oversized cover art', () => {
    const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpgBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    const webpBytes = Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageMagicMime(pngBytes)).toBe('image/png');
    expect(detectImageMagicMime(jpgBytes)).toBe('image/jpeg');
    expect(detectImageMagicMime(webpBytes)).toBe('image/webp');

    const validReq = GenerateRequestSchema.safeParse({
      topic: 'Monsoon song',
      type: 'Song',
      language: 'English',
      tone: 'Emotional',
      groundingText: 'Verse 1: Rain falls over the tracks',
      secondLanguage: 'Odia',
      coverArt: {
        mimeType: 'image/png',
        data: Buffer.from(pngBytes).toString('base64'),
      },
    });
    expect(validReq.success).toBe(true);

    // Spoofed MIME type (PNG bytes claimed as image/jpeg)
    const spoofedReq = GenerateRequestSchema.safeParse({
      topic: 'Monsoon song',
      type: 'Song',
      language: 'English',
      tone: 'Emotional',
      coverArt: {
        mimeType: 'image/jpeg',
        data: Buffer.from(pngBytes).toString('base64'),
      },
    });
    expect(spoofedReq.success).toBe(false);

    // Oversized image (>= 1 MB)
    const big = new Uint8Array(1_048_576);
    big.set(jpgBytes);
    const oversizedReq = GenerateRequestSchema.safeParse({
      topic: 'Monsoon song',
      type: 'Song',
      language: 'English',
      tone: 'Emotional',
      coverArt: {
        mimeType: 'image/jpeg',
        data: Buffer.from(big).toString('base64'),
      },
    });
    expect(oversizedReq.success).toBe(false);
  });

  it('validates groundingText bounds, distinct secondLanguage, and section/refine modes', () => {
    expect(
      GenerateRequestSchema.safeParse({
        topic: 'Test',
        type: 'Song',
        language: 'Hindi',
        tone: 'Emotional',
        groundingText: 'a'.repeat(4001),
      }).success
    ).toBe(false);

    expect(
      GenerateRequestSchema.safeParse({
        topic: 'Test',
        type: 'Song',
        language: 'Hindi',
        tone: 'Emotional',
        secondLanguage: 'Hindi',
      }).success
    ).toBe(false);

    expect(
      GenerateRequestSchema.safeParse({
        topic: 'Test',
        type: 'Song',
        language: 'English',
        tone: 'Emotional',
        mode: 'regenerate_section',
        section: 'hashtags',
      }).success
    ).toBe(false);

    expect(
      GenerateRequestSchema.safeParse({
        topic: 'Test',
        type: 'Song',
        language: 'English',
        tone: 'Emotional',
        mode: 'refine',
        refineInstruction: '   ',
        currentPackage: repairPackageWithWarnings(makeValidRawPackage()),
      }).success
    ).toBe(false);
  });

  it('merges a single regenerated section without touching other sections', () => {
    const base = repairPackageWithWarnings(makeValidRawPackage());
    const merged = mergeRepairedSection(base, 'hashtags', {
      hashtags: Array.from({ length: 14 }, (_, i) => `FreshTag${i + 1}`),
    });

    expect(merged.titles).toEqual(base.titles);
    expect(merged.description).toEqual(base.description);
    expect(merged.tags).toEqual(base.tags);
    expect(merged.thumbnail).toEqual(base.thumbnail);
    expect(merged.hashtags).toHaveLength(12);
    expect(merged.hashtags[0]).toBe('#FreshTag1');
    expect(merged.warnings?.hashtags).toContain('dropped 2 extra');
  });

  it('flags missing Devanagari or Odia script when expectedLanguage is Hindi or Odia', () => {
    const englishOnlyRaw = makeValidRawPackage();
    expect(findConstraintIssues(englishOnlyRaw, 'English')).toEqual([]);

    const hindiIssues = findConstraintIssues(englishOnlyRaw, 'Hindi');
    expect(hindiIssues.some((m) => m.includes('Devanagari'))).toBe(true);

    const odiaIssues = findConstraintIssues(englishOnlyRaw, 'Odia');
    expect(odiaIssues.some((m) => m.includes('Odia script'))).toBe(true);
  });
});
