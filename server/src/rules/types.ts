import type { Level } from '../domain.js';

export type RuleId =
  | 'emergency.trouble_breathing' | 'emergency.chest_pain' | 'emergency.new_confusion' | 'emergency.keyword'
  | 'red.fever' | 'red.uncontrolled_bleeding' | 'red.fluids_not_kept_down'
  | 'yellow.symptom_worse' | 'yellow.symptom_severe' | 'yellow.medication_missed'
  | 'yellow.cold_tingling_limits_activity' | 'yellow.missed_calls';

export const ALL_RULE_IDS: readonly RuleId[] = [
  'emergency.trouble_breathing', 'emergency.chest_pain', 'emergency.new_confusion', 'emergency.keyword',
  'red.fever', 'red.uncontrolled_bleeding', 'red.fluids_not_kept_down',
  'yellow.symptom_worse', 'yellow.symptom_severe', 'yellow.medication_missed',
  'yellow.cold_tingling_limits_activity', 'yellow.missed_calls',
];

export interface RulesConfig {
  feverThresholdF: number;
  fluidsNotKeptDownHours: number;
  symptomWorseningMargin: number;
  symptomSeverityYellow: number;
  missedMedicationDaysYellow: number;
  missedCallsYellow: number;
}

export interface RuleHit { ruleId: RuleId; level: Level; reason: string }
export interface RuleResult { level: Level; ruleIds: RuleId[]; reasons: string[]; hits: RuleHit[] }
export interface RuleSource { kind: 'clinical' | 'product_heuristic'; title: string; url: string | null }
