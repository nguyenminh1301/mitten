import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Alert } from '../../src/db/alerts.js';
import { listAlerts, markAlertHandled } from '../../src/db/alerts.js';
import { createCall, getCall, getLastCompletedCall, updateCallStatus } from '../../src/db/calls.js';
import { loadConfig } from '../../src/db/config-store.js';
import { openDatabase } from '../../src/db/database.js';
import { updateCarePlan } from '../../src/db/patients.js';
import { loadFixtures, seedDatabase } from '../../src/db/seed.js';
import { fixedClock } from '../../src/clock.js';
import { createMissedCallEvents } from '../../src/scheduler/missed-calls.js';

// Test data: Ana Silva's seeded history ends with a completed green call; misses below are new.
function setup() {
  const db = openDatabase(':memory:');
  seedDatabase(db, loadFixtures(join(import.meta.dirname, '../../fixtures')), fixedClock(new Date('2030-01-15T23:00:00Z')), {});
  const clock = fixedClock(new Date('2030-01-16T14:00:00Z'));
  const notified: Alert[] = [];
  const events = createMissedCallEvents({ db, config: loadConfig(db), clock, notifier: { notify: (a) => { notified.push(a); return Promise.resolve(); } } });
  const miss = async (patientId = 'ana-silva') => {
    clock.advance(60 * 60_000);
    const call = createCall(db, { patientId, direction: 'outbound', trigger: 'scheduled', startedAt: clock.now().toISOString() });
    updateCallStatus(db, call.id, 'no_answer', clock.now().toISOString());
    await events.onCallEnded(call.id, 'no_answer');
    return call.id;
  };
  return { db, clock, notified, miss, config: loadConfig(db) };
}
const missedAlerts = (db: ReturnType<typeof setup>['db']) => listAlerts(db, { patientId: 'ana-silva' }).filter((a) => a.ruleIds.includes('yellow.missed_calls'));

describe('missed-call events', () => {
  test('a single miss is recorded without an alert', async () => {
    const s = setup();
    const id = await s.miss();
    expect(getCall(s.db, id)).toMatchObject({ outcome: 'missed', level: 'green', summary: 'Call not answered.' });
    expect(s.notified).toEqual([]);
  });
  test('the configured number of misses in a row raises one yellow alert', async () => {
    const s = setup();
    for (let i = 1; i < 3; i += 1) await s.miss();
    expect(s.notified).toEqual([]);
    const third = await s.miss();
    expect(getCall(s.db, third)?.level).toBe('yellow');
    expect(missedAlerts(s.db)).toHaveLength(1);
    expect(s.notified).toHaveLength(1);
  });
  test('a lower per-patient miss count alerts sooner', async () => {
    const s = setup();
    updateCarePlan(s.db, 'ana-silva', { missedCallsBeforeAlert: 2 }, s.config.dashboard);
    await s.miss();
    await s.miss();
    expect(missedAlerts(s.db)).toHaveLength(1);
  });
  test('no second missed-call alert while one is open, and a new one after it is handled', async () => {
    const s = setup();
    for (let i = 0; i < 4; i += 1) await s.miss();
    expect(missedAlerts(s.db)).toHaveLength(1);
    const open = missedAlerts(s.db)[0];
    if (!open) throw new Error('missing');
    markAlertHandled(s.db, open.id, 'Sam', s.clock.now().toISOString());
    await s.miss();
    expect(missedAlerts(s.db)).toHaveLength(2);
  });
  test('missed call keeps the previous open items', async () => {
    const s = setup();
    const id = await s.miss('joe-okafor');
    expect(getCall(s.db, id)?.openItems).toEqual(getLastCompletedCall(s.db, 'joe-okafor')?.openItems);
    expect(getCall(s.db, id)?.openItems).toEqual(['mouth sores 1 out of 10']);
  });
  test('completed calls are ignored', async () => {
    const s = setup();
    const call = createCall(s.db, { patientId: 'ana-silva', direction: 'outbound', trigger: 'scheduled', startedAt: s.clock.now().toISOString() });
    await createMissedCallEvents({ db: s.db, config: s.config, clock: s.clock, notifier: { notify: () => Promise.resolve() } }).onCallEnded(call.id, 'completed');
    expect(getCall(s.db, call.id)?.outcome).toBeNull();
  });
});
