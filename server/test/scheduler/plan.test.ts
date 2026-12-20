import { describe, expect, test } from 'vitest';
import type { CallRecord } from '../../src/db/calls.js';
import type { CarePlan } from '../../src/db/patients.js';
import type { CallOutcome, CallStatus } from '../../src/domain.js';
import { planDueCalls, type SchedulablePatient } from '../../src/scheduler/plan.js';

const SCHED = { tickSeconds: 30, ringTimeoutSeconds: 30, catchUpMinutes: 60 };
const plan = (patch: Partial<CarePlan> = {}): CarePlan => ({ patientId: 'p', callTime: '08:30', retryDelayMinutes: 30, maxAttemptsPerDay: 2, medications: [], missedCallsBeforeAlert: 3, familySms: false, ...patch });
const attempt = (startedAt: string, status: CallStatus, outcome: CallOutcome | null = null, endedAt: string | null = startedAt): CallRecord => ({
  id: startedAt, patientId: 'p', direction: 'outbound', trigger: 'scheduled', twilioCallSid: null, relayToken: 't', status, outcome, level: null,
  startedAt, endedAt, summary: null, openItems: [],
});
const patient = (patch: Partial<SchedulablePatient> = {}): SchedulablePatient => ({ patientId: 'p', timeZone: 'America/Chicago', carePlan: plan(), todaysAttempts: [], hasActiveCall: false, ...patch });
const due = (p: SchedulablePatient, iso: string) => planDueCalls([p], new Date(iso), SCHED);

// Test data: 2030-01-15 in Chicago is UTC-6, so 08:30 local is 14:30Z.
describe('due-call planner', () => {
  test('nothing is due before the local call time', () => expect(due(patient(), '2030-01-15T14:29:00Z')).toEqual([]));
  test('first call is due at the local call time', () => expect(due(patient(), '2030-01-15T14:30:00Z')).toEqual([{ patientId: 'p', trigger: 'scheduled', attempt: 1 }]));
  test('call time follows the patient zone, not the server zone', () => {
    const at = '2030-01-15T13:30:00Z';   // 08:30 in New York, 05:30 in Los Angeles
    expect(planDueCalls([patient({ patientId: 'ny', timeZone: 'America/New_York' }), patient({ patientId: 'la', timeZone: 'America/Los_Angeles' })], new Date(at), SCHED).map((d) => d.patientId)).toEqual(['ny']);
  });
  test('skips a scheduled call past the catch-up window', () => {
    expect(due(patient(), '2030-01-15T15:30:00Z')).toHaveLength(1);
    expect(due(patient(), '2030-01-15T15:31:00Z')).toEqual([]);
  });
  test('retry waits for the configured delay after a miss', () => {
    const p = patient({ todaysAttempts: [attempt('2030-01-15T14:30:00Z', 'no_answer', null, '2030-01-15T14:31:00Z')] });
    expect(due(p, '2030-01-15T15:00:00Z')).toEqual([]);
    expect(due(p, '2030-01-15T15:01:00Z')).toEqual([{ patientId: 'p', trigger: 'retry', attempt: 2 }]);
  });
  test('no more attempts after the daily maximum', () => {
    const p = patient({ todaysAttempts: [attempt('2030-01-15T14:30:00Z', 'no_answer'), attempt('2030-01-15T15:00:00Z', 'busy')] });
    expect(due(p, '2030-01-15T18:00:00Z')).toEqual([]);
  });
  test('a completed call ends the day', () =>
    expect(due(patient({ todaysAttempts: [attempt('2030-01-15T14:30:00Z', 'completed', 'completed')] }), '2030-01-15T18:00:00Z')).toEqual([]));
  test('a call that ended in an llm failure gets a retry', () =>
    expect(due(patient({ todaysAttempts: [attempt('2030-01-15T14:30:00Z', 'completed', 'failed')] }), '2030-01-15T15:10:00Z')).toEqual([{ patientId: 'p', trigger: 'retry', attempt: 2 }]));
  test('an active call blocks new attempts', () => {
    expect(due(patient({ hasActiveCall: true }), '2030-01-15T14:30:00Z')).toEqual([]);
    expect(due(patient({ todaysAttempts: [attempt('2030-01-15T14:30:00Z', 'ringing')] }), '2030-01-15T16:00:00Z')).toEqual([]);
  });
  test('daylight-saving day calls once at the local time', () => {
    const ny = (attempts: CallRecord[]) => patient({ timeZone: 'America/New_York', carePlan: plan({ callTime: '09:30' }), todaysAttempts: attempts });
    expect(due(ny([]), '2030-03-10T13:29:00Z')).toEqual([]);
    expect(due(ny([]), '2030-03-10T13:30:00Z')).toHaveLength(1);
    const first = attempt('2030-03-10T13:30:00Z', 'completed', 'completed');
    expect(due(ny([first]), '2030-03-10T14:30:00Z')).toEqual([]);
  });
});
