import { SYMPTOM_WORDS } from '../../call/scripts.js';
import type { SlotName } from '../../call/slots.js';
import type { Alert } from '../../db/alerts.js';
import type { ObservationRecord } from '../../db/observations.js';
import type { CheckInObservations, SymptomName } from '../../domain.js';
import { RULE_PHRASES } from '../../rules/sources.js';

export const SYMPTOM_LABELS: Record<SymptomName, string> = {
  fever: 'Fever', nausea_vomiting: 'Nausea', fatigue: 'Fatigue', diarrhea: 'Diarrhea', mouth_sores: 'Mouth sores', cold_tingling: 'Tingling',
  trouble_breathing: 'Trouble breathing', chest_pain: 'Chest pain', uncontrolled_bleeding: 'Bleeding', new_confusion: 'Confusion',
  cannot_keep_fluids: "Can't keep fluids down",
};

export const SLOT_LABELS: Record<SlotName, string> = {
  identity: 'Identity', temperature: 'Temperature', symptoms: 'Symptoms', medication: 'Medicines', cold_exposure: 'Cold', sick_contacts: 'Sick contacts',
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Fixed alert title from its first rule and the call's answers. */
export function alertTitle(alert: Alert, o: CheckInObservations | null): string {
  const rule = alert.ruleIds[0];
  if (!rule) return 'Alert';
  if (rule === 'red.fever' && o?.temperature?.valueF != null) return `Fever ${o.temperature.valueF.toFixed(1)} °F`;
  if (rule === 'yellow.symptom_severe' || rule === 'yellow.symptom_worse') {
    const worst = [...(o?.symptoms ?? [])].filter((s) => s.present && s.severity !== null).sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0))[0];
    if (worst) return `${SYMPTOM_LABELS[worst.name]} ${worst.severity} of 10`;
  }
  if (rule === 'yellow.cold_tingling_limits_activity') {
    const tingling = o?.symptoms.find((s) => s.name === 'cold_tingling' && s.present && s.severity !== null);
    if (tingling) return `Tingling ${tingling.severity} of 10`;
  }
  if (rule === 'yellow.missed_calls') return 'Missed calls';
  if (rule.startsWith('emergency.')) return `Emergency: ${RULE_PHRASES[rule]}`;
  return capital(RULE_PHRASES[rule]);
}

/** "Temperature noted: 98.6 °F" style line for a stored answer. */
export function slotNote(record: ObservationRecord): string {
  switch (record.slot) {
    case 'identity': return record.confirmed ? 'Identity confirmed' : 'Not the patient';
    case 'temperature': return record.reading.measured && record.reading.valueF !== null ? `Temperature noted: ${record.reading.valueF.toFixed(1)} °F` : 'Temperature noted: not taken';
    case 'symptom':
      if (!record.report) return 'Symptoms noted: none';
      return `${SYMPTOM_LABELS[record.report.name]} noted: ${record.report.present ? (record.report.severity !== null ? `${record.report.severity} of 10` : 'yes') : 'no'}`;
    case 'medication': return record.report.taken ? 'Medicines noted: taken' : `Medicines noted: missed${record.report.missed.length ? ` ${record.report.missed.join(', ')}` : ''}`;
    case 'cold_exposure': return `Cold noted: ${record.report.tingling ? (record.report.limitsDailyActivities ? 'tingling, limits activities' : 'tingling') : 'no tingling'}`;
    case 'sick_contacts': return `Sick contacts noted: ${record.report.present ? 'yes' : 'no'}`;
    case 'note': return `Note: ${record.text}`;
  }
}

/** Short value of a filled slot for the live call and call detail screens. */
export function slotValue(slot: SlotName, o: CheckInObservations): string | null {
  switch (slot) {
    case 'identity': return o.identityConfirmed ? 'Confirmed' : null;
    case 'temperature': return o.temperature ? (o.temperature.measured && o.temperature.valueF !== null ? `${o.temperature.valueF.toFixed(1)} °F` : 'Not taken') : null;
    case 'symptoms': {
      if (!o.symptomsAsked) return null;
      const present = o.symptoms.filter((s) => s.present);
      return present.length === 0 ? 'None' : present.map((s) => `${SYMPTOM_WORDS[s.name]}${s.severity !== null ? ` ${s.severity}/10` : ''}`).join(', ');
    }
    case 'medication': return o.medication ? (o.medication.taken ? 'Taken' : `Missed${o.medication.missed.length ? `: ${o.medication.missed.join(', ')}` : ''}`) : null;
    case 'cold_exposure': return o.coldExposure ? (o.coldExposure.tingling ? (o.coldExposure.limitsDailyActivities ? 'Tingling, limits activities' : 'Tingling') : 'No tingling') : null;
    case 'sick_contacts': return o.sickContacts ? (o.sickContacts.present ? 'Someone sick nearby' : 'No one sick') : null;
  }
}

/** Maps an open item phrase such as "nausea 4 out of 10" to a topic label such as "Nausea". */
export function topicFromOpenItem(item: string): string {
  const lower = item.toLowerCase();
  const found = (Object.keys(SYMPTOM_WORDS) as SymptomName[]).find((n) => lower.startsWith(SYMPTOM_WORDS[n]));
  if (found) return SYMPTOM_LABELS[found];
  if (lower.startsWith('cold tingling')) return 'Tingling';
  if (lower.startsWith('missed medication')) return 'Medicines';
  return capital(item);
}

export function formatPhoneDisplay(phone: string, real: boolean): string {
  const digits = phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (digits.length !== 10) return real ? `•••${digits.slice(-4)}` : phone;
  if (real) return `(•••) •••-${digits.slice(6)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
