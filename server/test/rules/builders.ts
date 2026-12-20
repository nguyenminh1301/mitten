import { EMPTY_OBSERVATIONS, type CallHistoryEntry, type CheckInObservations, type SymptomName, type SymptomReport } from '../../src/domain.js';
import type { RulesConfig } from '../../src/rules/types.js';

export const TEST_RULES_CONFIG: RulesConfig = {
  feverThresholdF: 100.4,
  fluidsNotKeptDownHours: 24,
  symptomWorseningMargin: 2,
  symptomSeverityYellow: 7,
  missedMedicationDaysYellow: 2,
  missedCallsYellow: 3,
};

export function obs(patch: Partial<CheckInObservations> = {}): CheckInObservations {
  return { ...EMPTY_OBSERVATIONS, symptoms: [], notes: [], identityConfirmed: true, ...patch };
}

export function symptom(name: SymptomName, patch: Partial<SymptomReport> = {}): SymptomReport {
  return { name, present: true, severity: null, trend: null, durationHours: null, ...patch };
}

let seq = 0;
export function answered(o: CheckInObservations, startedAt = '2026-01-01T15:00:00.000Z'): CallHistoryEntry {
  seq += 1;
  return { callId: `call-${seq}`, startedAt, status: 'completed', outcome: 'completed', observations: o };
}

export function missed(startedAt = '2026-01-01T15:00:00.000Z'): CallHistoryEntry {
  seq += 1;
  return { callId: `call-${seq}`, startedAt, status: 'no_answer', outcome: 'missed', observations: null };
}
