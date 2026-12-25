import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  composeFullDescription,
  countTotalYouTubeHashtags,
  countUtf8Bytes,
  formatHashtagsBlock,
  formatPackageAsMarkdown,
  formatPackageAsTxt,
  formatPackageForCopy,
  formatTagsBlock,
  type StudioFooterConfig,
} from '../../src/lib/formatters';
import type { GenerateResponse, PackageContent } from '../../src/lib/schemas';

const SAMPLE_PKG: PackageContent = {
  titles: [
    { hook: 'Curiosity', text: 'First Title' },
    { hook: 'Story', text: 'Second Chosen Title' },
    { hook: 'Contrast', text: 'Third Title' },
    { hook: 'Direct', text: 'Fourth Title' },
    { hook: 'Question', text: 'Fifth Title' },
  ],
  description: 'A quiet synth ballad recorded during late monsoon showers.',
  hashtags: ['#IndieMusic', '#AIMusic', '#Monsoon'],
  tags: ['indie music', 'synth ballad', 'monsoon'],
  thumbnail: {
    concept: 'Rain on studio window pane.',
    overlayText: 'AFTER THE RAIN',
  },
};

const FOOTER: StudioFooterConfig = {
  credits: 'Directed by FrameFlow Studio',
  links: 'https://example.com #StudioCut',
  enabled: true,
};

describe('formatters', () => {
  it('formats hashtags and tags blocks accurately', () => {
    expect(formatHashtagsBlock(SAMPLE_PKG.hashtags)).toBe('#IndieMusic #AIMusic #Monsoon');
    expect(formatTagsBlock(SAMPLE_PKG.tags)).toBe('indie music, synth ballad, monsoon');
  });

  it('formats complete package using the chosen title index and optional studio footer', () => {
    const out = formatPackageForCopy(SAMPLE_PKG, 1, FOOTER);
    expect(out).toContain('Title\nSecond Chosen Title');
    expect(out).toContain('A quiet synth ballad recorded during late monsoon showers.');
    expect(out).toContain('Directed by FrameFlow Studio');
    expect(out).toContain('https://example.com #StudioCut');
    expect(out).toContain('Hashtags\n#IndieMusic #AIMusic #Monsoon');
    expect(out).toContain('Search tags\nindie music, synth ballad, monsoon');
    expect(out).toContain('Thumbnail overlay\nAFTER THE RAIN');
    expect(out).toContain('Thumbnail concept\nRain on studio window pane.');
  });

  it('counts multi-byte UTF-8 characters and total hashtags accurately', () => {
    // Odia characters are 3 UTF-8 bytes each
    expect(countUtf8Bytes('ଓଡ଼ିଆ')).toBe(15);
    const fullDesc = composeFullDescription(SAMPLE_PKG.description, FOOTER);
    expect(countTotalYouTubeHashtags(SAMPLE_PKG.hashtags, fullDesc)).toBe(4);
  });

  it('exports .txt and .md cleanly with primary, secondary, and safe filenames', () => {
    const response: GenerateResponse = {
      model: 'gemini-3.5-flash-lite',
      primary: SAMPLE_PKG,
      secondary: {
        language: 'Odia',
        package: {
          ...SAMPLE_PKG,
          titles: [
            { hook: 'Curiosity', text: 'ଓଡ଼ିଆ ଟାଇଟଲ' },
            ...SAMPLE_PKG.titles.slice(1),
          ],
        },
      },
    };

    expect(buildExportFilename(SAMPLE_PKG, 1, 'txt')).toBe('second-chosen-title.txt');
    expect(buildExportFilename({ ...SAMPLE_PKG, titles: [{ hook: 'Direct', text: 'ଓଡ଼ିଆ' }] }, 0, 'md')).toBe(
      'frameflow-package.md'
    );

    const txt = formatPackageAsTxt(response, {
      primaryLanguage: 'English',
      chosenPrimaryIndex: 1,
      chosenSecondaryIndex: 0,
      footer: FOOTER,
    });
    expect(txt).toContain('=== English ===');
    expect(txt).toContain('[CHOSEN] (Story) Second Chosen Title');
    expect(txt).toContain('=== Odia ===');
    expect(txt).toContain('Directed by FrameFlow Studio');

    const md = formatPackageAsMarkdown(response, {
      primaryLanguage: 'English',
      chosenPrimaryIndex: 1,
      chosenSecondaryIndex: 0,
      footer: FOOTER,
    });
    expect(md).toContain('# FrameFlow AI Release Package');
    expect(md).toContain('**[Chosen]** **Story:** Second Chosen Title');
    expect(md).toContain('## Odia');
  });
});
