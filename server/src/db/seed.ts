import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import { parseAppConfig } from '../config/config.js';
import type { CallHistoryEntry, CallOutcome, CallStatus, CallTrigger, Level } from '../domain.js';
import { summarizeCall } from '../call/summary.js';
import { evaluate } from '../rules/evaluate.js';
import { addDays, localDate, zonedDateTimeToInstant } from '../time.js';
import { createAlert, markAlertHandled } from './alerts.js';
import { appendTurn, createCall, finishCall, getCallHistory, updateCallStatus } from './calls.js';
import { writeConfig } from './config-store.js';
import { openDatabase, transaction } from './database.js';
import { createNotification } from './notifications.js';
import { getObservations, saveObservation, type ObservationRecord } from './observations.js';
import { getCaregivers, getPatient, insertCaregiver, insertCarePlan, insertPatient, type CarePlan } from './patients.js';
import type { NotificationStatus } from './notifications.js';

export interface HistoryFixture {
  daysAgo: number;
  time?: string;
  trigger?: CallTrigger;
  status: CallStatus;
  outcome: CallOutcome | null;
  level: Level;
  observations: ObservationRecord[];
  turns: Array<{ speaker: 'patient' | 'agent'; text: string }>;
  alert: { handled: boolean; familyCall: NotificationStatus } | null;
}

export interface PatientFixture {
  id: string; name: string; firstName: string; phoneEnv: string; fallbackPhone: string; timeZone: string;
  regimenTags: string[]; isDemoPersona: boolean; age: number; cycleNumber: number; cycleDayToday: number;
  carePlan: Omit<CarePlan, 'patientId'>;
  caregivers: Array<{ id: string; name: string; relationship: string; priority: number; phoneEnv: string; fallbackPhone: string }>;
  history: HistoryFixture[];
}

export interface Fixtures { config: unknown; patients: PatientFixture[] }

export class FixtureError extends Error {
  constructor(where: string, problem: string) {
    super(`Bad fixture at ${where}: ${problem}`);
    this.name = 'FixtureError';
  }
}

const FIVE_MINUTES_MS = 5 * 60_000;
const TWO_HOURS_MS = 2 * 60 * 60_000;
const TURN_GAP_MS = 15_000;
const OBSERVATION_DELAY_MS = 1_000;
/** Which patient line (0-based) of a seeded call answers each slot; later slots follow the last line. */
const SLOT_ANSWER_TURN: Partial<Record<string, number>> = { identity: 0, temperature: 1, symptom: 2, medication: 3 };

function need(condition: boolean, where: string, problem: string): void {
  if (!condition) throw new FixtureError(where, problem);
}

function checkPatient(p: PatientFixture, i: number): void {
  const at = `patients[${i}]`;
  for (const key of ['id', 'name', 'firstName', 'phoneEnv', 'fallbackPhone', 'timeZone'] as const) {
    need(typeof p[key] === 'string' && p[key] !== '', `${at}.${key}`, 'expected a non-empty string');
  }
  need(Number.isInteger(p.cycleDayToday) && p.cycleDayToday >= 1, `${at}.cycleDayToday`, 'expected a whole number of at least 1');
  need(/^\d\d:\d\d$/.test(p.carePlan?.callTime ?? ''), `${at}.carePlan.callTime`, 'expected HH:MM');
  need(Array.isArray(p.caregivers) && p.caregivers.length > 0, `${at}.caregivers`, 'expected at least one caregiver');
  need(Array.isArray(p.history), `${at}.history`, 'expected a list');
  p.history.forEach((h, j) => {
    need(Number.isInteger(h.daysAgo) && h.daysAgo >= 0, `${at}.history[${j}].daysAgo`, 'expected a whole number of zero or more');
    need(Array.isArray(h.observations) && Array.isArray(h.turns), `${at}.history[${j}]`, 'expected observations and turns lists');
  });
}

export function loadFixtures(dir: string): Fixtures {
  const config: unknown = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
  parseAppConfig(config);
  const data = JSON.parse(readFileSync(join(dir, 'patients.json'), 'utf8')) as { patients?: PatientFixture[] };
  need(Array.isArray(data.patients), 'patients', 'expected a list');
  const patients = data.patients ?? [];
  patients.forEach(checkPatient);
  need(patients.filter((p) => p.isDemoPersona).length === 1, 'patients', 'expected exactly one demo persona');
  return { config, patients };
}

function phoneFrom(env: NodeJS.ProcessEnv, name: string, fallback: string): { phone: string; callable: boolean } {
  const value = env[name]?.trim();
  return value ? { phone: value, callable: true } : { phone: fallback, callable: false };
}

function seedPatient(db: DatabaseSync, p: PatientFixture, rules: ReturnType<typeof parseAppConfig>['rules'], clock: Clock, env: NodeJS.ProcessEnv): void {
  const now = clock.now();
  const today = localDate(now, p.timeZone);
  const patientPhone = phoneFrom(env, p.phoneEnv, p.fallbackPhone);
  insertPatient(db, {
    id: p.id, name: p.name, firstName: p.firstName, phone: patientPhone.phone, timeZone: p.timeZone, regimenTags: p.regimenTags,
    isDemoPersona: p.isDemoPersona, age: p.age, cycleNumber: p.cycleNumber, cycleStartDate: addDays(today, 1 - p.cycleDayToday),
    callable: patientPhone.callable,
  });
  insertCarePlan(db, { patientId: p.id, ...p.carePlan });
  for (const c of p.caregivers) {
    const phone = phoneFrom(env, c.phoneEnv, c.fallbackPhone);
    insertCaregiver(db, { id: c.id, patientId: p.id, name: c.name, phone: phone.phone, relationship: c.relationship, priority: c.priority, callable: phone.callable });
  }
  const caregivers = getCaregivers(db, p.id);
  const patient = getPatient(db, p.id);
  if (!patient) throw new FixtureError(p.id, 'patient insert failed');

  const timed = p.history.map((h) => {
    let start = zonedDateTimeToInstant(addDays(today, -h.daysAgo), h.time ?? p.carePlan.callTime, p.timeZone);
    if (h.daysAgo === 0 && start.getTime() > now.getTime() - FIVE_MINUTES_MS) start = new Date(now.getTime() - FIVE_MINUTES_MS);
    return { h, start };
  }).sort((a, b) => a.start.getTime() - b.start.getTime());

  timed.forEach(({ h, start }, index) => {
    const where = `${p.id}.history[daysAgo ${h.daysAgo}${h.time ? ` ${h.time}` : ''}]`;
    const startedAt = start.toISOString();
    const call = createCall(db, { patientId: p.id, direction: 'outbound', trigger: h.trigger ?? 'scheduled', startedAt });
    // Each answer is stored just after the patient line that gave it, so the transcript reads question, answer, stored note.
    const answerTimes = h.turns.flatMap((t, k) => (t.speaker === 'patient' ? [start.getTime() + k * TURN_GAP_MS] : []));
    h.observations.forEach((record, k) => {
      const turn = Math.min(SLOT_ANSWER_TURN[record.slot] ?? answerTimes.length - 1, answerTimes.length - 1);
      const at = (answerTimes[turn] ?? start.getTime() + (k + 1) * TURN_GAP_MS) + OBSERVATION_DELAY_MS + k;
      saveObservation(db, call.id, record, new Date(at).toISOString());
    });
    h.turns.forEach((turn, k) => appendTurn(db, call.id, turn.speaker, turn.text, new Date(start.getTime() + k * TURN_GAP_MS).toISOString()));
    const endedAt = new Date(start.getTime() + Math.max(h.turns.length, 1) * TURN_GAP_MS).toISOString();

    const earlier: CallHistoryEntry[] = getCallHistory(db, p.id, index + 1, { beforeIso: startedAt });
    const answered = h.status === 'completed';
    const result = evaluate(answered ? getObservations(db, call.id) : null, earlier, rules);
    need(result.level === h.level, where, `level ${h.level} but the rules engine gives ${result.level}`);

    updateCallStatus(db, call.id, h.status, endedAt);
    const notes = answered ? summarizeCall(getObservations(db, call.id), patient) : { summary: 'Call not answered', openItems: [] };
    finishCall(db, call.id, {
      outcome: h.outcome ?? (answered ? 'completed' : 'missed'),
      level: result.level,
      summary: notes.summary,
      openItems: notes.openItems,
      endedAt,
    });

    if (result.level !== 'green') {
      need(h.alert !== null, where, 'non-green call needs an alert entry');
      const alert = createAlert(db, { patientId: p.id, callId: call.id, result, createdAt: endedAt });
      for (const c of caregivers) {
        createNotification(db, {
          alertId: alert.id, caregiverId: c.id, channel: 'voice', to: c.phone,
          message: `Mitten alert for ${p.firstName}: ${result.reasons.join('; ')}`,
          status: h.alert?.familyCall ?? 'completed', createdAt: endedAt, updatedAt: endedAt,
        });
      }
      if (h.alert?.handled) markAlertHandled(db, alert.id, 'Caregiver', new Date(start.getTime() + TWO_HOURS_MS).toISOString());
    } else {
      need(h.alert === null, where, 'green call cannot carry an alert');
    }
  });
}

export function seedDatabase(db: DatabaseSync, fixtures: Fixtures, clock: Clock, env: NodeJS.ProcessEnv): void {
  const config = parseAppConfig(fixtures.config);
  transaction(db, () => {
    writeConfig(db, fixtures.config);
    for (const p of fixtures.patients) seedPatient(db, p, config.rules, clock, env);
  });
}

/** Deletes the database file (and its WAL files), opens a fresh one and seeds it from the fixtures. */
export function rebuildDatabase(path: string, fixturesDir: string, clock: Clock, env: NodeJS.ProcessEnv): DatabaseSync {
  const fixtures = loadFixtures(fixturesDir);
  if (path !== ':memory:') {
    for (const file of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(file)) rmSync(file);
  }
  const db = openDatabase(path);
  seedDatabase(db, fixtures, clock, env);
  return db;
}
