import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { fixedClock } from '../../../src/clock.js';
import { appendTurn, createCall, listCallsBetween, updateCallStatus, finishCall } from '../../../src/db/calls.js';
import { loadConfig } from '../../../src/db/config-store.js';
import { openDatabase } from '../../../src/db/database.js';
import { saveObservation } from '../../../src/db/observations.js';
import { loadFixtures, seedDatabase } from '../../../src/db/seed.js';
import {
  buildAlerts, buildCallDetail, buildCallPicks, buildDemo, buildJournal, buildLiveCall, buildOverview, buildPatientList, buildSchedule, buildTrends,
} from '../../../src/http/api/views.js';

// Test data: 9:20 AM in New York on the seeded "today" (Walter's red call was at 9:00).
const NOW = new Date('2030-01-15T14:20:00Z');
const ENV = { DEMO_PATIENT_PHONE_3: '+15005550103', DEMO_CAREGIVER_PHONE_3: '+15005550187' };

function seeded() {
  const db = openDatabase(':memory:');
  seedDatabase(db, loadFixtures(join(import.meta.dirname, '../../../fixtures')), fixedClock(NOW), ENV);
  return { db, config: loadConfig(db) };
}

describe('read models', () => {
  test('overview counts calls, alerts and family calls for today', () => {
    const { db, config } = seeded();
    const o = buildOverview(db, config, NOW);
    expect(o.viewerName).toBe('Sam Rivera');
    expect(o.kpis).toMatchObject({ callsDone: 3, callsPlanned: 5, openAlerts: 2, familyCallsRinging: 0 });
    expect(o.needsYou.map((a) => [a.patient.id, a.level])).toEqual([['walter-brooks', 'urgent'], ['gloria-bennett', 'watch']]);
    expect(o.live).toBeNull();
  });
  test('today rows follow each patient local date', () => {
    const { db, config } = seeded();
    const rows = Object.fromEntries(buildOverview(db, config, NOW).today.map((r) => [r.patient.id, r]));
    expect(rows['walter-brooks']).toMatchObject({ state: 'done', level: 'urgent' });
    expect(rows['ana-silva']).toMatchObject({ state: 'done', level: 'okay' });
    expect(rows['ruth-alvarez']).toMatchObject({ state: 'none', level: 'nodata' });
  });
  test('today rows are in call-time order, with a planned time for people not called yet', () => {
    const { db, config } = seeded();
    const rows = buildOverview(db, config, NOW).today;
    expect(rows.map((r) => r.time)).toEqual([...rows.map((r) => r.time)].sort());
    const ruth = rows.find((r) => r.patient.id === 'ruth-alvarez');
    expect(ruth?.time.slice(0, 10)).toBe('2030-01-15');
  });
  test('open alerts list urgent first', () => {
    const { db } = seeded();
    expect(buildAlerts(db, 'open').map((a) => a.level)).toEqual(['urgent', 'watch']);
  });
  test('stored answers come after the patient line that gave them', () => {
    const { db, config } = seeded();
    const call = buildJournal(db, config, 'walter-brooks', NOW)?.entries[0];
    const lines = buildCallDetail(db, config, call?.callId ?? '', NOW)?.transcript ?? [];
    const answer = lines.findIndex((l) => l.speaker === 'patient' && l.text.includes('100.8'));
    const note = lines.findIndex((l) => l.text.startsWith('Temperature noted'));
    expect(answer).toBeGreaterThanOrEqual(0);
    expect(note).toBeGreaterThan(answer);
  });
  test('up next is Joe with the mouth sores follow-up', () => {
    const { db, config } = seeded();
    const o = buildOverview(db, config, NOW);
    expect(o.upNext).toMatchObject({ patient: { id: 'joe-okafor' }, followUps: ['mouth sores 1 out of 10'], topics: ['Temperature', 'Mouth sores', 'Medicines'] });
    expect(o.kpis.nextCallAt).toBe('2030-01-15T16:00:00.000Z');
    expect(o.today.find((r) => r.patient.id === 'joe-okafor')?.state).toBe('up_next');
  });
  test('alert titles use the fixed labels', () => {
    const { db } = seeded();
    expect(buildAlerts(db, 'open').map((a) => a.title)).toEqual(expect.arrayContaining(['Fever 100.8 °F', 'Tingling 6 of 10']));
    expect(buildAlerts(db, 'handled').map((a) => a.title)).toEqual(['Nausea 7 of 10']);
  });
  test('journal lists newest first and marks demo-line calls', () => {
    const { db, config } = seeded();
    const inbound = createCall(db, { patientId: 'gloria-bennett', direction: 'inbound', trigger: 'inbound', startedAt: new Date(NOW.getTime() - 60_000).toISOString() });
    updateCallStatus(db, inbound.id, 'completed', NOW.toISOString());
    finishCall(db, inbound.id, { outcome: 'completed', level: 'green', summary: 'No symptoms reported.', openItems: [], endedAt: NOW.toISOString() });
    const j = buildJournal(db, config, 'gloria-bennett', NOW);
    expect(j?.entries[0]).toMatchObject({ callId: inbound.id, summary: 'Demo line call. No symptoms reported.' });
    const times = j?.entries.map((e) => e.startedAt) ?? [];
    expect([...times].sort().reverse()).toEqual(times);
    expect(j?.family[0]).toMatchObject({ name: 'Marcus Bennett', lastAlertCall: { status: 'noanswer' } });
  });
  test('trends give one value per local day and null for missed days', () => {
    const { db, config } = seeded();
    const t = buildTrends(db, config, 'walter-brooks', NOW);
    expect(t?.days).toHaveLength(7);
    expect(t?.temperature.at(-1)?.valueF).toBe(100.8);
    expect(t?.feverThresholdF).toBe(100.4);
    expect(t?.symptoms.find((s) => s.name === 'Nausea')?.values).toEqual([3, 3, 4, 4, 7, 4, null]);
    const ruth = buildTrends(db, config, 'ruth-alvarez', NOW);
    expect(ruth?.calls.slice(-4)).toEqual(['missed', 'missed', 'answered', 'none']);
  });
  test('schedule masks real numbers and lists the clinic line last', () => {
    const { db, config } = seeded();
    const s = buildSchedule(db, config, ENV, 'ruth-alvarez', NOW);
    expect(s?.whoMittenCalls[0]).toMatchObject({ name: 'Sofia Alvarez', phoneDisplay: '(•••) •••-0187', role: 'family' });
    expect(s?.whoMittenCalls.at(-1)).toMatchObject({ name: 'Riverside Oncology', role: 'clinic', detail: 'Clinic line', phoneDisplay: 'Message played in the call' });
    expect(buildSchedule(db, config, ENV, 'joe-okafor', NOW)?.whoMittenCalls[0]?.phoneDisplay).toBe('(202) 555-0114');
  });
  test('call detail merges turns, slot notes and actions in time order', () => {
    const { db, config } = seeded();
    const red = listCallsBetween(db, 'walter-brooks', '0000', '9999').at(-1);
    const d = buildCallDetail(db, config, red?.id ?? '', NOW);
    const lines = d?.transcript ?? [];
    expect(lines.map((l) => l.at)).toEqual([...lines.map((l) => l.at)].sort());
    expect(lines.some((l) => l.slotNote === 'Temperature noted: 100.8 °F')).toBe(true);
    expect(d?.actions.map((a) => a.text)).toEqual(expect.arrayContaining(['Transferred to the clinic line', 'Alert call to Linda Brooks', 'Linda Brooks answered']));
    expect(d?.heard.find((h) => h.label === 'Temperature')).toMatchObject({ value: '100.8 °F', level: 'urgent' });
    expect(d?.heard.find((h) => h.label === 'Medicines')?.value).toBe('Not asked');
  });
  test('live call lists slots with the first empty one asking', () => {
    const { db } = seeded();
    const call = createCall(db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: NOW.toISOString() });
    updateCallStatus(db, call.id, 'in_progress', NOW.toISOString());
    saveObservation(db, call.id, { slot: 'temperature', reading: { measured: true, valueF: 98.6 } }, NOW.toISOString());
    appendTurn(db, call.id, 'agent', 'Hi Ruth', NOW.toISOString());
    const live = buildLiveCall(db, NOW);
    expect(live?.slots.slice(0, 2)).toEqual([{ slot: 'temperature', state: 'done', value: '98.6 °F' }, { slot: 'symptoms', state: 'asking', value: null }]);
    expect(live?.caregiverFirstName).toBe('Sofia');
  });
  test('call picks mark busy and not callable', () => {
    const { db } = seeded();
    const call = createCall(db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: NOW.toISOString() });
    updateCallStatus(db, call.id, 'ringing', NOW.toISOString());
    const picks = Object.fromEntries(buildCallPicks(db, NOW).map((p) => [p.patient.id, p]));
    expect(picks['ruth-alvarez']).toMatchObject({ busy: true, callable: true, note: 'On a call' });
    expect(picks['joe-okafor']).toMatchObject({ busy: false, callable: false, note: 'Sample number' });
  });
  test('patient list rows carry cycle day and family contact', () => {
    const { db, config } = seeded();
    expect(buildPatientList(db, config, NOW).find((r) => r.patient.id === 'walter-brooks')).toMatchObject({ cycleDay: 9, familyContact: 'Linda Brooks, daughter', todayLabel: 'Fever 100.8 °F' });
  });
  test('unknown ids return null and the demo number is formatted', () => {
    const { db, config } = seeded();
    expect(buildJournal(db, config, 'nobody', NOW)).toBeNull();
    expect(buildCallDetail(db, config, 'nope', NOW)).toBeNull();
    expect(buildDemo({ TWILIO_PHONE_NUMBER: '+14155550100' })).toEqual({ demoNumberDisplay: '(415) 555-0100' });
    expect(buildDemo({})).toEqual({ demoNumberDisplay: null });
  });
});
