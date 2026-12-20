import type { CheckInObservations, SymptomName, SymptomReport } from '../domain.js';
import type { RuleHit, RulesConfig } from './types.js';
import { fahrenheitToCelsius } from './units.js';

function presentSymptom(o: CheckInObservations, name: SymptomName): SymptomReport | undefined {
  return o.symptoms.find((s) => s.name === name && s.present);
}

function feverHit(o: CheckInObservations, config: RulesConfig): RuleHit | null {
  const t = o.temperature;
  if (!t || !t.measured || t.valueF === null || t.valueF < config.feverThresholdF) return null;
  return {
    ruleId: 'red.fever',
    level: 'red',
    reason: `Temperature ${t.valueF} °F (${fahrenheitToCelsius(t.valueF)} °C) is at or above ${config.feverThresholdF} °F`,
  };
}

function emergencyHits(o: CheckInObservations): RuleHit[] {
  const hits: RuleHit[] = [];
  if (presentSymptom(o, 'trouble_breathing')) {
    hits.push({ ruleId: 'emergency.trouble_breathing', level: 'emergency', reason: 'Patient reports trouble breathing' });
  }
  if (presentSymptom(o, 'chest_pain')) {
    hits.push({ ruleId: 'emergency.chest_pain', level: 'emergency', reason: 'Patient reports chest pain' });
  }
  if (presentSymptom(o, 'new_confusion')) {
    hits.push({ ruleId: 'emergency.new_confusion', level: 'emergency', reason: 'Patient reports new or worse confusion' });
  }
  return hits;
}

function bleedingHit(o: CheckInObservations): RuleHit | null {
  if (!presentSymptom(o, 'uncontrolled_bleeding')) return null;
  return { ruleId: 'red.uncontrolled_bleeding', level: 'red', reason: 'Patient reports bleeding that will not stop' };
}

function fluidsHit(o: CheckInObservations, config: RulesConfig): RuleHit | null {
  const report = presentSymptom(o, 'cannot_keep_fluids');
  if (!report) return null;
  // Unknown duration counts as long enough: when in doubt, escalate.
  if (report.durationHours !== null && report.durationHours < config.fluidsNotKeptDownHours) return null;
  const how = report.durationHours === null ? 'for an unknown time' : `for ${report.durationHours} hours`;
  return {
    ruleId: 'red.fluids_not_kept_down',
    level: 'red',
    reason: `Cannot keep fluids down ${how} (limit ${config.fluidsNotKeptDownHours} hours)`,
  };
}

/** Clinical rules: emergency (911 path) and red (clinic triage). */
export function clinicalHits(o: CheckInObservations, config: RulesConfig): RuleHit[] {
  return [...emergencyHits(o), feverHit(o, config), bleedingHit(o), fluidsHit(o, config)].filter(
    (hit): hit is RuleHit => hit !== null,
  );
}
