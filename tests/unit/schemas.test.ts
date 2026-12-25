import { describe, expect, it } from 'vitest';
import {
  calculateWeightedTagsLength,
  countWords,
  findConstraintIssues,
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
