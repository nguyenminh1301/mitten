import type { AppConfig } from '../config/config.js';

export interface EmergencyMatch { keyword: string; index: number }

const BREAK = '|';

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[,.;:!?]/g, ` ${BREAK} `)
    .split(/\s+/)
    .map((t) => (t === BREAK ? t : t.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '')))
    .filter((t) => t !== '');
}

function matchesAt(tokens: string[], at: number, phrase: string[]): boolean {
  return phrase.length > 0 && phrase.every((p, k) => tokens[at + k] === p);
}

/**
 * Finds an emergency phrase in a patient utterance that is not negated just before it.
 * A negator counts only within `negationWindowWords` tokens before the phrase and inside the same clause.
 */
export function detectEmergency(utterance: string, config: AppConfig['emergency']): EmergencyMatch | null {
  const tokens = tokenize(utterance);
  const keywords = config.keywords.map((k) => ({ keyword: k, phrase: tokenize(k) }));
  const negators = config.negators.map(tokenize);
  const breaks = new Set(config.clauseBreaks.map((b) => b.toLowerCase()));

  for (let i = 0; i < tokens.length; i += 1) {
    for (const { keyword, phrase } of keywords) {
      if (!matchesAt(tokens, i, phrase)) continue;
      let start = i;
      while (start > 0 && i - start < config.negationWindowWords) {
        const previous = tokens[start - 1] ?? '';
        if (previous === BREAK || breaks.has(previous)) break;
        start -= 1;
      }
      const negated = negators.some((neg) => {
        for (let end = start + neg.length; end <= i; end += 1) {
          if (matchesAt(tokens, end - neg.length, neg)) return true;
        }
        return false;
      });
      if (!negated) return { keyword, index: i };
    }
  }
  return null;
}
