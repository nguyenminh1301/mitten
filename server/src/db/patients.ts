import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/config.js';
import { json, num, str, type Row } from './database.js';

export interface Patient {
  id: string; name: string; firstName: string; phone: string; timeZone: string; regimenTags: string[]; isDemoPersona: boolean;
  age: number; cycleNumber: number; cycleStartDate: string; callable: boolean;
}
export interface Caregiver { id: string; patientId: string; name: string; phone: string; relationship: string; priority: number; callable: boolean }
export interface CarePlan {
  patientId: string; callTime: string; retryDelayMinutes: number; maxAttemptsPerDay: number; medications: string[];
  missedCallsBeforeAlert: number; familySms: boolean;
}
export type CarePlanPatch = Partial<Pick<CarePlan, 'callTime' | 'retryDelayMinutes' | 'missedCallsBeforeAlert' | 'medications' | 'familySms'>>;

export class CarePlanError extends Error {
  constructor(public readonly field: keyof CarePlanPatch, problem: string) {
    super(`Invalid ${field}: ${problem}`);
    this.name = 'CarePlanError';
  }
}

function toPatient(r: Row): Patient {
  return {
    id: str(r, 'id'), name: str(r, 'name'), firstName: str(r, 'first_name'), phone: str(r, 'phone'), timeZone: str(r, 'time_zone'),
    regimenTags: json<string[]>(r, 'regimen_tags'), isDemoPersona: num(r, 'is_demo_persona') === 1, age: num(r, 'age'),
    cycleNumber: num(r, 'cycle_number'), cycleStartDate: str(r, 'cycle_start_date'), callable: num(r, 'callable') === 1,
  };
}

function toCaregiver(r: Row): Caregiver {
  return {
    id: str(r, 'id'), patientId: str(r, 'patient_id'), name: str(r, 'name'), phone: str(r, 'phone'),
    relationship: str(r, 'relationship'), priority: num(r, 'priority'), callable: num(r, 'callable') === 1,
  };
}

function toCarePlan(r: Row): CarePlan {
  return {
    patientId: str(r, 'patient_id'), callTime: str(r, 'call_time'), retryDelayMinutes: num(r, 'retry_delay_minutes'),
    maxAttemptsPerDay: num(r, 'max_attempts_per_day'), medications: json<string[]>(r, 'medications'),
    missedCallsBeforeAlert: num(r, 'missed_calls_before_alert'), familySms: num(r, 'family_sms') === 1,
  };
}

export function insertPatient(db: DatabaseSync, p: Patient): void {
  db.prepare(`INSERT INTO patients (id, name, first_name, phone, time_zone, regimen_tags, is_demo_persona, age, cycle_number, cycle_start_date, callable)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    p.id, p.name, p.firstName, p.phone, p.timeZone, JSON.stringify(p.regimenTags), p.isDemoPersona ? 1 : 0, p.age, p.cycleNumber,
    p.cycleStartDate, p.callable ? 1 : 0,
  );
}

export function insertCaregiver(db: DatabaseSync, c: Caregiver): void {
  db.prepare('INSERT INTO caregivers (id, patient_id, name, phone, relationship, priority, callable) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    c.id, c.patientId, c.name, c.phone, c.relationship, c.priority, c.callable ? 1 : 0,
  );
}

export function insertCarePlan(db: DatabaseSync, c: CarePlan): void {
  db.prepare(`INSERT INTO care_plans (patient_id, call_time, retry_delay_minutes, max_attempts_per_day, medications, missed_calls_before_alert, family_sms)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    c.patientId, c.callTime, c.retryDelayMinutes, c.maxAttemptsPerDay, JSON.stringify(c.medications), c.missedCallsBeforeAlert, c.familySms ? 1 : 0,
  );
}

export function listPatients(db: DatabaseSync): Patient[] {
  return db.prepare('SELECT * FROM patients ORDER BY name').all().map(toPatient);
}

export function getPatient(db: DatabaseSync, id: string): Patient | null {
  const row = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
  return row ? toPatient(row) : null;
}

export function getDemoPersona(db: DatabaseSync): Patient {
  const row = db.prepare('SELECT * FROM patients WHERE is_demo_persona = 1 LIMIT 1').get();
  if (!row) throw new Error('No demo persona seeded');
  return toPatient(row);
}

export function getCaregivers(db: DatabaseSync, patientId: string): Caregiver[] {
  return db.prepare('SELECT * FROM caregivers WHERE patient_id = ? ORDER BY priority').all(patientId).map(toCaregiver);
}

export function getCaregiver(db: DatabaseSync, id: string): Caregiver | null {
  const row = db.prepare('SELECT * FROM caregivers WHERE id = ?').get(id);
  return row ? toCaregiver(row) : null;
}

export function getCarePlan(db: DatabaseSync, patientId: string): CarePlan {
  const row = db.prepare('SELECT * FROM care_plans WHERE patient_id = ?').get(patientId);
  if (!row) throw new Error(`No care plan for ${patientId}`);
  return toCarePlan(row);
}

const CALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function updateCarePlan(db: DatabaseSync, patientId: string, patch: CarePlanPatch, limits: AppConfig['dashboard']): CarePlan {
  const current = getCarePlan(db, patientId);
  if (patch.callTime !== undefined && !CALL_TIME.test(patch.callTime)) throw new CarePlanError('callTime', 'expected HH:MM');
  if (patch.retryDelayMinutes !== undefined && !limits.retryDelayOptionsMinutes.includes(patch.retryDelayMinutes)) {
    throw new CarePlanError('retryDelayMinutes', 'not one of the offered delays');
  }
  if (patch.missedCallsBeforeAlert !== undefined && !limits.missedCallOptions.includes(patch.missedCallsBeforeAlert)) {
    throw new CarePlanError('missedCallsBeforeAlert', 'not one of the offered counts');
  }
  if (patch.medications !== undefined) {
    if (!Array.isArray(patch.medications) || patch.medications.length > limits.maxMedications) {
      throw new CarePlanError('medications', `at most ${limits.maxMedications} medicines`);
    }
    if (patch.medications.some((m) => typeof m !== 'string' || m.trim() === '')) throw new CarePlanError('medications', 'blank medicine name');
  }
  if (patch.familySms !== undefined && typeof patch.familySms !== 'boolean') throw new CarePlanError('familySms', 'expected true or false');
  const next: CarePlan = {
    ...current,
    ...patch,
    medications: patch.medications ? patch.medications.map((m) => m.trim()) : current.medications,
  };
  db.prepare(`UPDATE care_plans SET call_time = ?, retry_delay_minutes = ?, medications = ?, missed_calls_before_alert = ?, family_sms = ?
    WHERE patient_id = ?`).run(
    next.callTime, next.retryDelayMinutes, JSON.stringify(next.medications), next.missedCallsBeforeAlert, next.familySms ? 1 : 0, patientId,
  );
  return next;
}

/** 1-based day of the current cycle on a local date. */
export function cycleDay(patient: Patient, today: string): number {
  const start = Date.parse(`${patient.cycleStartDate}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  return Math.round((now - start) / 86_400_000) + 1;
}
