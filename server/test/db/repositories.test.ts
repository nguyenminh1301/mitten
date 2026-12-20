import { describe, expect, test } from 'vitest';
import { createAlert, listAlerts, markAlertHandled } from '../../src/db/alerts.js';
import { appendTurn, createCall, finishCall, getCallHistory, getLastCompletedCall, listTurns, updateCallStatus } from '../../src/db/calls.js';
import { loadConfig, writeConfig } from '../../src/db/config-store.js';
import { createNotification, lastNotificationAt, listNotifications, updateNotification } from '../../src/db/notifications.js';
import { getObservations, saveObservation } from '../../src/db/observations.js';
import { CarePlanError, cycleDay, getCarePlan, getPatient, updateCarePlan } from '../../src/db/patients.js';
import { parseAppConfig } from '../../src/config/config.js';
import { rawConfig, testDatabase } from './helpers.js';
import type { CallDirection, CallStatus } from '../../src/domain.js';
import type { DatabaseSync } from 'node:sqlite';

const T = (m: number) => new Date(Date.UTC(2030, 0, 15, 15, m)).toISOString();

function done(db: DatabaseSync, startedAt: string, status: CallStatus = 'completed', direction: CallDirection = 'outbound') {
  const call = createCall(db, { patientId: 'p1', direction, trigger: direction === 'inbound' ? 'inbound' : 'scheduled', startedAt });
  updateCallStatus(db, call.id, status, startedAt);
  return call;
}

describe('repositories', () => {
  test('call lifecycle round-trips', () => {
    const db = testDatabase();
    const call = createCall(db, { patientId: 'p1', direction: 'outbound', trigger: 'manual', startedAt: T(0) });
    expect(call.status).toBe('queued');
    expect(call.relayToken.length).toBeGreaterThanOrEqual(32);
    expect(updateCallStatus(db, call.id, 'in_progress', T(1)).endedAt).toBeNull();
    expect(updateCallStatus(db, call.id, 'completed', T(4)).endedAt).toBe(T(4));
    const finished = finishCall(db, call.id, { outcome: 'completed', level: 'yellow', summary: 'ok', openItems: ['nausea'], endedAt: T(4) });
    expect(finished).toMatchObject({ outcome: 'completed', level: 'yellow', summary: 'ok', openItems: ['nausea'] });
    appendTurn(db, call.id, 'agent', 'Hi', T(1));
    appendTurn(db, call.id, 'patient', 'Hello', T(1));
    expect(listTurns(db, call.id).map((t) => t.seq)).toEqual([1, 2]);
  });

  test('latest observation wins within a call', () => {
    const db = testDatabase();
    const call = done(db, T(0));
    saveObservation(db, call.id, { slot: 'temperature', reading: { measured: true, valueF: 101 } }, T(1));
    saveObservation(db, call.id, { slot: 'temperature', reading: { measured: true, valueF: 100.1 } }, T(2));
    expect(getObservations(db, call.id).temperature?.valueF).toBe(100.1);
  });

  test('symptoms are kept per name with latest value', () => {
    const db = testDatabase();
    const call = done(db, T(0));
    const s = (name: 'fatigue' | 'nausea_vomiting', severity: number) => ({ slot: 'symptom' as const, report: { name, present: true, severity, trend: null, durationHours: null } });
    saveObservation(db, call.id, s('fatigue', 3), T(1));
    saveObservation(db, call.id, s('nausea_vomiting', 2), T(1));
    saveObservation(db, call.id, s('fatigue', 5), T(2));
    const o = getObservations(db, call.id);
    expect(o.symptoms.map((x) => [x.name, x.severity])).toEqual([['nausea_vomiting', 2], ['fatigue', 5]]);
  });

  test('none-reported symptom marks symptoms asked', () => {
    const db = testDatabase();
    const call = done(db, T(0));
    expect(getObservations(db, call.id).symptomsAsked).toBe(false);
    saveObservation(db, call.id, { slot: 'symptom', report: null }, T(1));
    expect(getObservations(db, call.id)).toMatchObject({ symptomsAsked: true, symptoms: [] });
  });

  test('history is newest first and missed calls carry no observations', () => {
    const db = testDatabase();
    const a = done(db, T(0));
    const b = done(db, T(10), 'no_answer');
    const history = getCallHistory(db, 'p1', 10);
    expect(history.map((h) => h.callId)).toEqual([b.id, a.id]);
    expect(history[0]?.observations).toBeNull();
    expect(history[1]?.observations).not.toBeNull();
  });

  test('history excludes calls still in progress', () => {
    const db = testDatabase();
    done(db, T(0), 'in_progress');
    expect(getCallHistory(db, 'p1', 10)).toEqual([]);
  });

  test('history before a timestamp excludes later calls', () => {
    const db = testDatabase();
    const a = done(db, T(0));
    done(db, T(10));
    expect(getCallHistory(db, 'p1', 10, { beforeIso: T(5) }).map((h) => h.callId)).toEqual([a.id]);
  });

  test('history can leave out inbound demo-line calls', () => {
    const db = testDatabase();
    const a = done(db, T(0));
    done(db, T(10), 'completed', 'inbound');
    expect(getCallHistory(db, 'p1', 10, { excludeInbound: true }).map((h) => h.callId)).toEqual([a.id]);
    expect(getLastCompletedCall(db, 'p1', { excludeInbound: true })?.id).toBe(a.id);
  });

  test('alerts list open ones newest first and mark handled sets who and when', () => {
    const db = testDatabase();
    const result = { level: 'yellow' as const, ruleIds: ['yellow.symptom_severe' as const], reasons: ['x'], hits: [] };
    const first = createAlert(db, { patientId: 'p1', callId: null, result, createdAt: T(0) });
    const second = createAlert(db, { patientId: 'p1', callId: null, result, createdAt: T(5) });
    expect(listAlerts(db, { openOnly: true }).map((a) => a.id)).toEqual([second.id, first.id]);
    const handled = markAlertHandled(db, first.id, 'Sam', T(6));
    expect(handled).toMatchObject({ handledBy: 'Sam', handledAt: T(6) });
    expect(listAlerts(db, { patientId: 'p1', openOnly: true }).map((a) => a.id)).toEqual([second.id]);
    expect(listAlerts(db, { patientId: 'p2' })).toEqual([]);
  });

  test('care plan update validates each field', () => {
    const db = testDatabase();
    const limits = parseAppConfig(rawConfig()).dashboard;
    const bad: Array<[Parameters<typeof updateCarePlan>[2], string]> = [
      [{ callTime: '25:00' }, 'callTime'],
      [{ retryDelayMinutes: 45 }, 'retryDelayMinutes'],
      [{ missedCallsBeforeAlert: 9 }, 'missedCallsBeforeAlert'],
      [{ medications: Array.from({ length: 9 }, (_, i) => `m${i}`) }, 'medications'],
      [{ medications: ['  '] }, 'medications'],
    ];
    for (const [patch, field] of bad) {
      expect(() => updateCarePlan(db, 'p1', patch, limits)).toThrow(CarePlanError);
      try { updateCarePlan(db, 'p1', patch, limits); } catch (e) { expect((e as CarePlanError).field).toBe(field); }
    }
    const next = updateCarePlan(db, 'p1', { callTime: '07:45', retryDelayMinutes: 15 }, limits);
    expect(next).toMatchObject({ callTime: '07:45', retryDelayMinutes: 15, missedCallsBeforeAlert: 3, medications: ['ondansetron'] });
    expect(getCarePlan(db, 'p1')).toEqual(next);
  });

  test('cycle day counts from the cycle start in the patient zone', () => {
    const db = testDatabase();
    const patient = getPatient(db, 'p1');
    if (!patient) throw new Error('missing');
    expect(cycleDay(patient, '2030-01-18')).toBe(9);
    expect(cycleDay(patient, '2030-01-10')).toBe(1);
  });

  test('config round-trips through the table', () => {
    const db = testDatabase();
    writeConfig(db, rawConfig());
    expect(loadConfig(db)).toEqual(parseAppConfig(rawConfig()));
  });

  test('lastNotificationAt returns the newest notification for any of the patient alerts', () => {
    const db = testDatabase();
    const result = { level: 'red' as const, ruleIds: ['red.fever' as const], reasons: ['x'], hits: [] };
    const alert = createAlert(db, { patientId: 'p1', callId: null, result, createdAt: T(0) });
    expect(lastNotificationAt(db, 'p1')).toBeNull();
    const base = { alertId: alert.id, caregiverId: 'p1-cg', channel: 'voice' as const, to: '+12025550199', message: 'm', status: 'queued' as const };
    createNotification(db, { ...base, createdAt: T(1), updatedAt: T(1) });
    const latest = createNotification(db, { ...base, createdAt: T(3), updatedAt: T(3) });
    expect(lastNotificationAt(db, 'p1')).toBe(T(3));
    expect(lastNotificationAt(db, 'p2')).toBeNull();
    expect(updateNotification(db, latest.id, { status: 'completed', twilioCallSid: 'CA1' }, T(4))).toMatchObject({ status: 'completed', twilioCallSid: 'CA1', updatedAt: T(4) });
    expect(listNotifications(db, { alertId: alert.id })).toHaveLength(2);
  });
});
