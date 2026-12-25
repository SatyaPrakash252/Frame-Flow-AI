import { describe, expect, it } from 'vitest';
import { checkTitle } from '../../src/lib/title-check';

describe('checkTitle (deterministic, score-free)', () => {
  it('passes clean titles within 70 chars', () => {
    const res = checkTitle('Midnight Monsoon — Official AI Short Film');
    expect(res.length).toBe(41);
    expect(res.overVisible70).toBe(false);
    expect(res.overLimit100).toBe(false);
    expect(res.hasAngleBrackets).toBe(false);
    expect(res.repeatedWords).toEqual([]);
    expect(res.issues).toEqual([]);
  });

  it('flags >70 visible truncation and >100 YouTube hard limit', () => {
    const len78 = 'a'.repeat(78);
    const r78 = checkTitle(len78);
    expect(r78.overVisible70).toBe(true);
    expect(r78.overLimit100).toBe(false);
    expect(r78.issues[0]).toContain('70');

    const len105 = 'a'.repeat(105);
    const r105 = checkTitle(len105);
    expect(r105.overVisible70).toBe(true);
    expect(r105.overLimit100).toBe(true);
    expect(r105.issues[0]).toContain('100');
  });

  it('flags angle brackets < and >', () => {
    const res = checkTitle('Rain Track <Live> Cut');
    expect(res.hasAngleBrackets).toBe(true);
    expect(res.issues.some((m) => m.includes('< or >'))).toBe(true);
  });

  it('detects shouting caps without falsely flagging short acronyms or Odia/Hindi scripts', () => {
    const normalAcronym = checkTitle('Making an AI Film in Cuttack');
    expect(normalAcronym.shoutingCapsWords).toEqual([]);
    expect(normalAcronym.issues).toEqual([]);

    const shouting = checkTitle('WATCH THIS AMAZING FILM NOW');
    expect(shouting.shoutingCapsWords).toContain('WATCH');
    expect(shouting.issues.some((m) => m.toLowerCase().includes('shouting'))).toBe(true);

    const odiaTitle = checkTitle('ବର୍ଷା ରାତିରେ ସେହି ସ୍ମୃତି କାହିଁକି ଆସେ?');
    expect(odiaTitle.shoutingCapsRatio).toBe(false);
    expect(odiaTitle.issues).toEqual([]);

    const hindiTitle = checkTitle('क्या बारिश की रात में कोई लौटता है?');
    expect(hindiTitle.shoutingCapsRatio).toBe(false);
    expect(hindiTitle.issues).toEqual([]);
  });

  it('detects consecutive and non-consecutive repeated words', () => {
    const res = checkTitle('Monsoon Rain over Monsoon Tracks');
    expect(res.repeatedWords).toContain('monsoon');
    expect(res.issues.some((m) => m.includes('Repeated'))).toBe(true);

    const adjacent = checkTitle('Go go into the rain');
    expect(adjacent.repeatedWords).toContain('go');
  });

  it('preserves combining marks so single-letter Hindi and Odia words never falsely warn while real Hindi repeats still warn', () => {
    const hindiDistinctSingleLetters = checkTitle('मैं इस सफ़र में और ख्वाबों में हूँ');
    expect(hindiDistinctSingleLetters.repeatedWords).toEqual([]);
    expect(hindiDistinctSingleLetters.issues).toEqual([]);

    const odiaDistinctSingleLetters = checkTitle('ମୁଁ ମୋ ରାତିରେ ବର୍ଷା ଭିତରେ ଚାଲିଲି');
    expect(odiaDistinctSingleLetters.repeatedWords).toEqual([]);
    expect(odiaDistinctSingleLetters.issues).toEqual([]);

    const hindiGenuineRepeat = checkTitle('बारिश की रात में बारिश की आवाज़');
    expect(hindiGenuineRepeat.repeatedWords).toEqual(['बारिश']);
    expect(hindiGenuineRepeat.issues).toContain('Repeated words (बारिश)');
  });
});
