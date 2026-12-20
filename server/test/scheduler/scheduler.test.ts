import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { fixedClock } from '../../src/clock.js';
import { createCall, listActiveCalls } from '../../src/db/calls.js';
import { loadConfig } from '../../src/db/config-store.js';
import { openDatabase } from '../../src/db/database.js';
import { updateCarePlan } from '../../src/db/patients.js';
import { loadFixtures, seedDatabase } from '../../src/db/seed.js';
import { createScheduler } from '../../src/scheduler/scheduler.js';

// Test data: seeded on 2030-01-15; ticks run on 2030-01-16. Ruth (Los Angeles) calls at 09:30 local = 17:30Z.
const RUTH_DUE = new Date('2030-01-16T17:30:00Z');

function setup(env: NodeJS.ProcessEnv = { DEMO_PATIENT_PHONE_3: '+15005550003' }) {
  const db = openDatabase(':memory:');
  seedDatabase(db, loadFixtures(join(import.meta.dirname, '../../fixtures')), fixedClock(new Date('2030-01-15T23:00:00Z')), env);
  const clock = fixedClock(RUTH_DUE);
  const placed: string[] = [];
  const placeCall = vi.fn((patientId: string, trigger: 'scheduled' | 'retry') => {
    placed.push(`${patientId}:${trigger}`);
    createCall(db, { patientId, direction: 'outbound', trigger, startedAt: clock.now().toISOString() });
    return Promise.resolve();
  });
  const scheduler = createScheduler({ db, clock, config: loadConfig(db), placeCall });
  return { db, clock, placed, placeCall, scheduler, config: loadConfig(db) };
}

afterEach(() => vi.useRealTimers());

describe('scheduler', () => {
  test('places the first daily call at the local time', async () => {
    const s = setup();
    s.clock.set(new Date(RUTH_DUE.getTime() - 60_000));
    expect(await s.scheduler.tick()).toEqual([]);
    s.clock.set(RUTH_DUE);
    expect(await s.scheduler.tick()).toEqual([{ patientId: 'ruth-alvarez', trigger: 'scheduled', attempt: 1 }]);
    expect(listActiveCalls(s.db, 'ruth-alvarez')).toHaveLength(1);
    expect(await s.scheduler.tick()).toEqual([]);
  });
  test('does not overlap ticks', async () => {
    const s = setup();
    let release: () => void = () => undefined;
    s.placeCall.mockImplementationOnce((patientId, trigger) => new Promise<void>((resolve) => {
      createCall(s.db, { patientId, direction: 'outbound', trigger, startedAt: s.clock.now().toISOString() });
      release = resolve;
    }));
    const first = s.scheduler.tick();
    expect(await s.scheduler.tick()).toEqual([]);
    release();
    await first;
    expect(s.placeCall).toHaveBeenCalledTimes(1);
  });
  test('a failing placeCall does not stop other patients', async () => {
    const s = setup({ DEMO_PATIENT_PHONE_3: '+15005550003', DEMO_PATIENT_PHONE_2: '+15005550002' });
    updateCarePlan(s.db, 'walter-brooks', { callTime: '12:30' }, s.config.dashboard);   // 12:30 in New York = 17:30Z
    s.placeCall.mockRejectedValueOnce(new Error('boom'));
    const due = await s.scheduler.tick();
    expect(due.map((d) => d.patientId).sort()).toEqual(['ruth-alvarez', 'walter-brooks']);
    expect(s.placeCall).toHaveBeenCalledTimes(2);
  });
  test('patients on fictional numbers are never scheduled', async () => {
    const s = setup({});
    expect(await s.scheduler.tick()).toEqual([]);
  });
  test('a call-time change applies on the next tick', async () => {
    const s = setup();
    s.clock.set(new Date('2030-01-16T20:00:00Z'));   // 12:00 in Los Angeles, past the catch-up window
    expect(await s.scheduler.tick()).toEqual([]);
    updateCarePlan(s.db, 'ruth-alvarez', { callTime: '12:00' }, s.config.dashboard);
    expect(await s.scheduler.tick()).toHaveLength(1);
  });
  test('start and stop control the interval', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const s = setup();
    s.scheduler.start();
    await vi.advanceTimersByTimeAsync(s.config.scheduler.tickSeconds * 1000);
    expect(s.placeCall).toHaveBeenCalledTimes(1);
    s.scheduler.stop();
    await vi.advanceTimersByTimeAsync(s.config.scheduler.tickSeconds * 5000);
    expect(s.placeCall).toHaveBeenCalledTimes(1);
  });
});
