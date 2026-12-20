import { isTrackedSymptom, MISSED_STATUSES, type CallHistoryEntry, type CheckInObservations, type SymptomName } from '../domain.js';
import type { RuleHit, RulesConfig } from './types.js';

function label(name: SymptomName): string {
  return name.replace(/_/g, ' ');
}

function previousSeverity(history: CallHistoryEntry[], name: SymptomName): number | null {
  for (const entry of history) {
    const report = entry.observations?.symptoms.find((s) => s.name === name && s.present && s.severity !== null);
    if (report && report.severity !== null) return report.severity;
  }
  return null;
}

function symptomHits(o: CheckInObservations, history: CallHistoryEntry[], config: RulesConfig): RuleHit[] {
  const hits: RuleHit[] = [];
  for (const s of o.symptoms) {
    if (!s.present || s.severity === null || !isTrackedSymptom(s.name)) continue;
    if (s.severity >= config.symptomSeverityYellow) {
      hits.push({
        ruleId: 'yellow.symptom_severe',
        level: 'yellow',
        reason: `${label(s.name)} severity ${s.severity} of 10 is at or above ${config.symptomSeverityYellow}`,
      });
    }
    const previous = previousSeverity(history, s.name);
    if (previous !== null && s.severity - previous >= config.symptomWorseningMargin) {
      hits.push({
        ruleId: 'yellow.symptom_worse',
        level: 'yellow',
        reason: `${label(s.name)} rose from ${previous} to ${s.severity} of 10 since the last check-in`,
      });
    }
  }
  return hits;
}

function medicationHit(o: CheckInObservations, history: CallHistoryEntry[], config: RulesConfig): RuleHit | null {
  if (!o.medication || o.medication.taken) return null;
  let count = 1;
  for (const entry of history) {
    const medication = entry.observations?.medication;
    if (!medication) continue;
    if (medication.taken) break;
    count += 1;
  }
  if (count < config.missedMedicationDaysYellow) return null;
  return { ruleId: 'yellow.medication_missed', level: 'yellow', reason: `Medication missed on ${count} check-ins in a row` };
}

function coldHit(o: CheckInObservations): RuleHit | null {
  if (!o.coldExposure?.tingling || !o.coldExposure.limitsDailyActivities) return null;
  return {
    ruleId: 'yellow.cold_tingling_limits_activity',
    level: 'yellow',
    reason: 'Cold-triggered tingling is limiting daily activities',
  };
}

/** Product heuristics (yellow) for an answered call. */
export function heuristicHits(o: CheckInObservations, history: CallHistoryEntry[], config: RulesConfig): RuleHit[] {
  return [...symptomHits(o, history, config), medicationHit(o, history, config), coldHit(o)].filter(
    (hit): hit is RuleHit => hit !== null,
  );
}

/** Yellow when this missed attempt and the missed attempts just before it reach the configured count. */
export function missedCallHits(history: CallHistoryEntry[], config: RulesConfig): RuleHit[] {
  let count = 1;
  for (const entry of history) {
    if (!MISSED_STATUSES.includes(entry.status)) break;
    count += 1;
  }
  if (count < config.missedCallsYellow) return [];
  return [{ ruleId: 'yellow.missed_calls', level: 'yellow', reason: `${count} check-in calls missed in a row` }];
}
