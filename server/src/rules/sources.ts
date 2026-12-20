import type { RuleId, RuleSource } from './types.js';

const HEURISTIC: RuleSource = { kind: 'product_heuristic', title: 'Mitten product heuristic, not medical guidance', url: null };

const CDC_FEVER: RuleSource = {
  kind: 'clinical',
  title: 'CDC, Watch Out for Fever',
  url: 'https://www.cdc.gov/cancer-preventing-infections/patients/fever.html',
};
const ACS_LOW_COUNTS: RuleSource = {
  kind: 'clinical',
  title: 'American Cancer Society, What to Do for Low Red Blood Cell Counts',
  url: 'https://www.cancer.org/content/dam/cancer-org/cancer-control/en/what-to-do/what-to-do-for-low-blood-counts.pdf',
};
const ACS_SIDE_EFFECTS: RuleSource = {
  kind: 'clinical',
  title: 'American Cancer Society, Chemotherapy Side Effects',
  url: 'https://www.cancer.org/cancer/managing-cancer/treatment-types/chemotherapy/chemotherapy-side-effects.html',
};
const MSK_SIDE_EFFECTS: RuleSource = {
  kind: 'clinical',
  title: 'Memorial Sloan Kettering, Managing Your Chemotherapy Side Effects',
  url: 'https://www.mskcc.org/cancer-care/patient-education/managing-your-chemotherapy-side-effects',
};

export const RULE_SOURCES: Record<RuleId, RuleSource> = {
  'emergency.trouble_breathing': ACS_SIDE_EFFECTS,
  'emergency.chest_pain': ACS_LOW_COUNTS,
  'emergency.new_confusion': ACS_LOW_COUNTS,
  'emergency.keyword': ACS_SIDE_EFFECTS,
  'red.fever': CDC_FEVER,
  'red.uncontrolled_bleeding': MSK_SIDE_EFFECTS,
  'red.fluids_not_kept_down': MSK_SIDE_EFFECTS,
  'yellow.symptom_worse': HEURISTIC,
  'yellow.symptom_severe': HEURISTIC,
  'yellow.medication_missed': HEURISTIC,
  'yellow.cold_tingling_limits_activity': HEURISTIC,
  'yellow.missed_calls': HEURISTIC,
};

/** Fixed spoken phrase per rule; scripts say "I'm hearing <phrase>". */
export const RULE_PHRASES: Record<RuleId, string> = {
  'emergency.trouble_breathing': 'trouble breathing',
  'emergency.chest_pain': 'chest pain',
  'emergency.new_confusion': 'new confusion',
  'emergency.keyword': 'a possible emergency',
  'red.fever': 'a fever',
  'red.uncontrolled_bleeding': 'bleeding that will not stop',
  'red.fluids_not_kept_down': 'that you cannot keep fluids down',
  'yellow.symptom_worse': 'a symptom getting worse',
  'yellow.symptom_severe': 'a severe symptom',
  'yellow.medication_missed': 'missed medication',
  'yellow.cold_tingling_limits_activity': 'cold tingling that is limiting your day',
  'yellow.missed_calls': 'several missed check-in calls in a row',
};
