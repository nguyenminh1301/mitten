import type { DatabaseSync } from 'node:sqlite';
import type {
  CheckInObservations, ColdExposureReport, MedicationReport, SickContactsReport, SymptomReport, TemperatureReading,
} from '../domain.js';
import { json, str } from './database.js';

export type ObservationRecord =
  | { slot: 'identity'; confirmed: boolean }
  | { slot: 'temperature'; reading: TemperatureReading }
  | { slot: 'symptom'; report: SymptomReport | null }
  | { slot: 'medication'; report: MedicationReport }
  | { slot: 'cold_exposure'; report: ColdExposureReport }
  | { slot: 'sick_contacts'; report: SickContactsReport }
  | { slot: 'note'; text: string };

/** Stores one slot write; a symptom record with a null report means "none reported". */
export function saveObservation(db: DatabaseSync, callId: string, record: ObservationRecord, at: string): void {
  let name: string | null = null;
  let valueNum: number | null = null;
  let unit: string | null = null;
  if (record.slot === 'temperature' && record.reading.valueF !== null) {
    valueNum = record.reading.valueF;
    unit = 'F';
  }
  if (record.slot === 'symptom' && record.report) {
    name = record.report.name;
    if (record.report.severity !== null) {
      valueNum = record.report.severity;
      unit = 'score_0_10';
    }
  }
  db.prepare('INSERT INTO observations (call_id, slot, name, value_num, unit, data, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    callId, record.slot, name, valueNum, unit, JSON.stringify(record), at,
  );
}

export function listObservationRows(db: DatabaseSync, callId: string): Array<{ record: ObservationRecord; recordedAt: string }> {
  return db.prepare('SELECT data, recorded_at FROM observations WHERE call_id = ? ORDER BY id').all(callId).map((r) => ({
    record: json<ObservationRecord>(r, 'data'),
    recordedAt: str(r, 'recorded_at'),
  }));
}

/** Folds a call's slot writes; the latest write per slot (and per symptom name) wins. */
export function getObservations(db: DatabaseSync, callId: string): CheckInObservations {
  const o: CheckInObservations = {
    identityConfirmed: false, temperature: null, symptoms: [], symptomsAsked: false,
    medication: null, coldExposure: null, sickContacts: null, notes: [],
  };
  const symptoms = new Map<string, SymptomReport>();
  for (const { record } of listObservationRows(db, callId)) {
    switch (record.slot) {
      case 'identity': o.identityConfirmed = record.confirmed; break;
      case 'temperature': o.temperature = record.reading; break;
      case 'symptom':
        o.symptomsAsked = true;
        if (record.report) {
          symptoms.delete(record.report.name);
          symptoms.set(record.report.name, record.report);
        }
        break;
      case 'medication': o.medication = record.report; break;
      case 'cold_exposure': o.coldExposure = record.report; break;
      case 'sick_contacts': o.sickContacts = record.report; break;
      case 'note': o.notes.push(record.text); break;
    }
  }
  o.symptoms = [...symptoms.values()];
  return o;
}
