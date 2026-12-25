import { describe, expect, it } from 'vitest';
import {
  formatHashtagsBlock,
  formatPackageForCopy,
  formatTagsBlock,
} from '../../src/lib/formatters';
import type { PackageContent } from '../../src/lib/schemas';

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

describe('formatters', () => {
  it('formats hashtags and tags blocks accurately', () => {
    expect(formatHashtagsBlock(SAMPLE_PKG.hashtags)).toBe('#IndieMusic #AIMusic #Monsoon');
    expect(formatTagsBlock(SAMPLE_PKG.tags)).toBe('indie music, synth ballad, monsoon');
  });

  it('formats complete package using the chosen title index', () => {
    const out = formatPackageForCopy(SAMPLE_PKG, 1);
    expect(out).toContain('Title\nSecond Chosen Title');
    expect(out).toContain('Description\nA quiet synth ballad recorded during late monsoon showers.');
    expect(out).toContain('Hashtags\n#IndieMusic #AIMusic #Monsoon');
    expect(out).toContain('Search tags\nindie music, synth ballad, monsoon');
    expect(out).toContain('Thumbnail overlay\nAFTER THE RAIN');
    expect(out).toContain('Thumbnail concept\nRain on studio window pane.');
  });
});
