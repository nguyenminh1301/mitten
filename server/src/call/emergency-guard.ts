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

export interface PhraseRules { negators: string[]; clauseBreaks: string[]; negationWindowWords: number }

/**
 * Finds one of `phrases` in an utterance that is not negated just before it.
 * A negator counts only within `negationWindowWords` tokens before the phrase and inside the same clause.
 */
export function findPhrase(utterance: string, phrases: string[], rules: PhraseRules): EmergencyMatch | null {
  const tokens = tokenize(utterance);
  const keywords = phrases.map((k) => ({ keyword: k, phrase: tokenize(k) }));
  const negators = rules.negators.map(tokenize);
  const breaks = new Set(rules.clauseBreaks.map((b) => b.toLowerCase()));

  for (let i = 0; i < tokens.length; i += 1) {
    for (const { keyword, phrase } of keywords) {
      if (!matchesAt(tokens, i, phrase)) continue;
      let start = i;
      while (start > 0 && i - start < rules.negationWindowWords) {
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

/** Finds an emergency phrase in a patient utterance that is not negated just before it. */
export function detectEmergency(utterance: string, config: AppConfig['emergency']): EmergencyMatch | null {
  return findPhrase(utterance, config.keywords, config);
}

/** True when the patient asks to end the call ("goodbye", "hang up"), unless they negate it ("don't hang up"). */
export function detectEndRequest(utterance: string, config: Pick<AppConfig, 'emergency' | 'call'>): boolean {
  const rules = { ...config.emergency, negators: config.call.endNegators };
  return findPhrase(utterance, config.call.endPhrases, rules) !== null;
}
