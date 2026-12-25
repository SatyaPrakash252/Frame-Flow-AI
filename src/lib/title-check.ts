import { MAX_TITLE_HARD_LENGTH, MAX_TITLE_VISIBLE_LENGTH } from './schemas';

export interface TitleCheckResult {
  length: number;
  overVisible70: boolean;
  overLimit100: boolean;
  hasAngleBrackets: boolean;
  shoutingCapsWords: string[];
  shoutingCapsRatio: boolean;
  repeatedWords: string[];
  issues: string[];
}

const IGNORED_CONNECTORS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'that',
  'this',
  'you',
  'your',
  'are',
  'was',
  'hai',
  'aur',
  'mein',
  'par',
]);

function normalizeTitleToken(token: string): string {
  // Normalize to NFC and preserve combining marks (\p{M}) so Indic matras and nasal signs stay intact.
  return token
    .normalize('NFC')
    .replace(/^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
}

function baseCharacterCount(normalizedWord: string): number {
  return normalizedWord.replace(/\p{M}+/gu, '').length;
}

function countCaseLetters(text: string): { upper: number; lower: number } {
  let upper = 0;
  let lower = 0;
  for (const ch of text) {
    if (/\p{Lu}/u.test(ch)) {
      upper += 1;
    } else if (/\p{Ll}/u.test(ch)) {
      lower += 1;
    }
  }
  return { upper, lower };
}

/**
 * Computes deterministic, score-free YouTube title checks in code:
 * length vs 70 (visible) and 100 (limit), < or >, shouting caps, and repeated words.
 */
export function checkTitle(rawTitle: string): TitleCheckResult {
  const title = rawTitle.trim();
  const length = title.length;
  const overVisible70 = length > MAX_TITLE_VISIBLE_LENGTH;
  const overLimit100 = length > MAX_TITLE_HARD_LENGTH;
  const hasAngleBrackets = /[<>]/.test(title);

  const tokens = title.split(/\s+/).map(normalizeTitleToken).filter(Boolean);
  const shoutingCapsWords: string[] = [];
  const wordCounts = new Map<string, number>();
  const consecutiveDuplicates = new Set<string>();

  let totalUpper = 0;
  let totalCased = 0;
  let prevWordLower = '';

  for (const word of tokens) {
    const { upper, lower } = countCaseLetters(word);
    totalUpper += upper;
    totalCased += upper + lower;

    // Flag shouting words of 3+ uppercase letters (avoid flagging 2-letter acronyms like "AI").
    if (upper >= 3 && lower === 0) {
      shoutingCapsWords.push(word);
    }

    const lowerWord = word.normalize('NFC').toLowerCase();
    if (lowerWord === prevWordLower && lowerWord.length > 0) {
      consecutiveDuplicates.add(lowerWord);
    }
    prevWordLower = lowerWord;

    if (
      baseCharacterCount(lowerWord) >= 2 &&
      lowerWord.length >= 3 &&
      !IGNORED_CONNECTORS.has(lowerWord)
    ) {
      wordCounts.set(lowerWord, (wordCounts.get(lowerWord) ?? 0) + 1);
    }
  }

  const repeatedSet = new Set<string>(consecutiveDuplicates);
  for (const [word, count] of wordCounts.entries()) {
    if (count >= 2) {
      repeatedSet.add(word);
    }
  }
  const repeatedWords = Array.from(repeatedSet);

  const shoutingCapsRatio = totalCased >= 8 && totalUpper / totalCased >= 0.5;
  const hasShoutingCaps =
    shoutingCapsRatio ||
    shoutingCapsWords.some((w) => w.length >= 4) ||
    shoutingCapsWords.length >= 2;

  const issues: string[] = [];
  if (overLimit100) {
    issues.push(`${length} chars (exceeds ${MAX_TITLE_HARD_LENGTH}-char YouTube limit)`);
  } else if (overVisible70) {
    issues.push(`${length} chars (truncates past ${MAX_TITLE_VISIBLE_LENGTH} in search)`);
  }

  if (hasAngleBrackets) {
    issues.push('Contains < or > (disallowed by YouTube)');
  }

  if (hasShoutingCaps) {
    issues.push(
      shoutingCapsWords.length > 0
        ? `Shouting caps (${shoutingCapsWords.join(', ')})`
        : 'Shouting caps (excessive uppercase)'
    );
  }

  if (repeatedWords.length > 0) {
    issues.push(`Repeated words (${repeatedWords.join(', ')})`);
  }

  return {
    length,
    overVisible70,
    overLimit100,
    hasAngleBrackets,
    shoutingCapsWords,
    shoutingCapsRatio,
    repeatedWords,
    issues,
  };
}
