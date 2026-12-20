import { mkdtempSync, existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { fixedClock } from '../../src/clock.js';
import { listAlerts } from '../../src/db/alerts.js';
import { createCall, getCallHistory, getLastCompletedCall, listCallsBetween } from '../../src/db/calls.js';
import { loadConfig } from '../../src/db/config-store.js';
import { openDatabase } from '../../src/db/database.js';
import { listNotifications } from '../../src/db/notifications.js';
import { cycleDay, getCaregivers, getDemoPersona, getPatient, listPatients } from '../../src/db/patients.js';
import { loadFixtures, rebuildDatabase, seedDatabase } from '../../src/db/seed.js';
import { evaluate } from '../../src/rules/evaluate.js';
import { localDate, localTime } from '../../src/time.js';
import { FIXTURES_DIR } from './helpers.js';

const NOW = new Date('2030-01-15T23:00:00Z');   // test data: evening in every US zone
const seeded = (env: NodeJS.ProcessEnv = {}, now = NOW) => {
  const db = openDatabase(':memory:');
  seedDatabase(db, loadFixtures(FIXTURES_DIR), fixedClock(now), env);
  return db;
};

describe('seed', () => {
  test('seed creates the five patients with their history and today rows', () => {
    const db = seeded();
    const patients = listPatients(db);
    expect(patients).toHaveLength(5);
    for (const p of patients) expect(getCallHistory(db, p.id, 20).length).toBeGreaterThan(0);
    const margaret = getPatient(db, 'margaret-chen');
    if (!margaret) throw new Error('missing');
    expect(localDate(new Date(getCallHistory(db, margaret.id, 1)[0]?.startedAt ?? ''), margaret.timeZone)).toBe(localDate(NOW, margaret.timeZone));
    expect(cycleDay(margaret, localDate(NOW, margaret.timeZone))).toBe(4);
  });

  test('phones come from env with fictional fallback and only env numbers are callable', () => {
    const plain = seeded();
    expect(getPatient(plain, 'margaret-chen')).toMatchObject({ phone: '+12025550101', callable: false });
    expect(getCaregivers(plain, 'margaret-chen')[0]).toMatchObject({ phone: '+12025550111', callable: false });
    const withEnv = seeded({ DEMO_PATIENT_PHONE: '+15005550006', DEMO_CAREGIVER_PHONE_1: '+15005550007' });
    expect(getPatient(withEnv, 'margaret-chen')).toMatchObject({ phone: '+15005550006', callable: true });
    expect(getCaregivers(withEnv, 'margaret-chen')[0]).toMatchObject({ phone: '+15005550007', callable: true });
  });

  test('a blank phone variable counts as unset, so that person is never called', () => {
    const blank = seeded({ DEMO_CAREGIVER_PHONE_1: ' ' });
    expect(getCaregivers(blank, 'margaret-chen')[0]).toMatchObject({ phone: '+12025550111', callable: false });
  });

  test('today rows never start in the future', () => {
    const early = new Date('2030-01-15T13:00:00Z');   // 07:00 in Chicago, before Margaret's 08:30 call
    const db = seeded({}, early);
    for (const p of listPatients(db)) {
      for (const h of getCallHistory(db, p.id, 20)) expect(Date.parse(h.startedAt)).toBeLessThanOrEqual(early.getTime() - 5 * 60_000);
    }
  });

  test('exactly one demo persona', () => expect(getDemoPersona(seeded()).id).toBe('margaret-chen'));

  test('seeded alerts carry one family notification each per caregiver', () => {
    const db = seeded();
    const alerts = listAlerts(db);
    expect(alerts.length).toBeGreaterThanOrEqual(3);
    for (const a of alerts) expect(listNotifications(db, { alertId: a.id })).toHaveLength(getCaregivers(db, a.patientId).length);
    expect(listAlerts(db, { openOnly: true }).map((a) => a.patientId).sort()).toEqual(['margaret-chen', 'walter-brooks']);
  });

  test('history timestamps fall on past local days at the call time', () => {
    const db = seeded();
    const fixtures = loadFixtures(FIXTURES_DIR);
    for (const f of fixtures.patients) {
      const p = getPatient(db, f.id);
      if (!p) throw new Error(f.id);
      const calls = listCallsBetween(db, p.id, '0000', '9999');
      for (const [i, call] of calls.entries()) {
        expect(Date.parse(call.startedAt)).toBeLessThan(NOW.getTime());
        const scheduled = call.trigger === 'scheduled';
        if (scheduled) expect(localTime(new Date(call.startedAt), p.timeZone), `${p.id} call ${i}`).toBe(f.carePlan.callTime);
      }
    }
  });

  test('fixture levels match the rules engine', () => {
    const db = seeded();
    const rules = loadConfig(db).rules;
    for (const p of listPatients(db)) {
      const calls = listCallsBetween(db, p.id, '0000', '9999');
      for (const call of calls) {
        const earlier = getCallHistory(db, p.id, 50, { beforeIso: call.startedAt });
        const current = getCallHistory(db, p.id, 50).find((h) => h.callId === call.id);
        expect(evaluate(current?.observations ?? null, earlier, rules).level, `${p.id} ${call.startedAt}`).toBe(call.level);
      }
    }
  });

  test('latest call carries open items for the next follow-up', () => {
    const db = seeded();
    expect(getLastCompletedCall(db, 'joe-okafor')?.openItems).toEqual(['mouth sores 1 out of 10']);
    expect(getLastCompletedCall(db, 'margaret-chen')?.openItems).toEqual(['cold tingling that limits daily activities']);
  });

  test('rebuild removes the old file and its wal files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitten-'));
    const path = join(dir, 'mitten.db');
    const first = rebuildDatabase(path, FIXTURES_DIR, fixedClock(NOW), {});
    const extra = createCall(first, { patientId: 'ana-silva', direction: 'outbound', trigger: 'manual', startedAt: NOW.toISOString() });
    first.close();
    writeFileSync(`${path}-shm`, 'stale');
    const second = rebuildDatabase(path, FIXTURES_DIR, fixedClock(NOW), {});
    expect(listCallsBetween(second, 'ana-silva', '0000', '9999').some((c) => c.id === extra.id)).toBe(false);
    expect(listPatients(second)).toHaveLength(5);
    second.close();
    expect(existsSync(path)).toBe(true);
  });

  test('seed is one transaction', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitten-bad-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), readFileSync(join(FIXTURES_DIR, 'config.json')));
    const data = JSON.parse(readFileSync(join(FIXTURES_DIR, 'patients.json'), 'utf8')) as { patients: Array<{ history: Array<{ level: string }> }> };
    const last = data.patients.at(-1)?.history.at(-1);
    if (last) last.level = 'red';
    writeFileSync(join(dir, 'patients.json'), JSON.stringify(data));
    const db = openDatabase(':memory:');
    expect(() => seedDatabase(db, loadFixtures(dir), fixedClock(NOW), {})).toThrow('rules engine gives');
    expect(listPatients(db)).toEqual([]);
  });
});
