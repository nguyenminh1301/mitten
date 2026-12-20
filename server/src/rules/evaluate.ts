import { maxLevel, type CallHistoryEntry, type CheckInObservations, type Level } from '../domain.js';
import { clinicalHits } from './clinical.js';
import { heuristicHits, missedCallHits } from './heuristics.js';
import type { RuleId, RuleResult, RulesConfig } from './types.js';

/**
 * Decides the alert level from structured observations. `observations === null` means this attempt was missed.
 * History is newest first.
 */
export function evaluate(observations: CheckInObservations | null, history: CallHistoryEntry[], config: RulesConfig): RuleResult {
  const hits = observations === null
    ? missedCallHits(history, config)
    : [...clinicalHits(observations, config), ...heuristicHits(observations, history, config)];
  let level: Level = 'green';
  const ruleIds: RuleId[] = [];
  const reasons: string[] = [];
  for (const hit of hits) {
    level = maxLevel(level, hit.level);
    if (!ruleIds.includes(hit.ruleId)) ruleIds.push(hit.ruleId);
    if (!reasons.includes(hit.reason)) reasons.push(hit.reason);
  }
  return { level, ruleIds, reasons, hits };
}
