import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseAppConfig } from '../../src/config/config.js';
import { detectEmergency } from '../../src/call/emergency-guard.js';
import { ALL_REMINDERS, chooseKeepWarmReminders } from '../../src/call/keep-warm.js';
import { buildSystemPrompt } from '../../src/call/prompt.js';
import { emergencyScript, redFlagScript, welcomeGreeting, DISCLAIMER, NO_MEDICAL_ADVICE, LLM_FALLBACK, MAX_DURATION, WRONG_PERSON, goodbye, readBackTemperature, readBackSeverity } from '../../src/call/scripts.js';
import { emptySlots, REQUIRED_SLOTS } from '../../src/call/slots.js';
import { closingReadBack, summarizeCall } from '../../src/call/summary.js';
import { validateToolCall, VALIDATED_TOOLS } from '../../src/call/tool-validation.js';
import type { Caregiver, Patient } from '../../src/db/patients.js';
import { EMPTY_OBSERVATIONS } from '../../src/domain.js';
import { CHECK_IN_TOOLS } from '../../src/llm/tools.js';
import { obs, symptom } from '../rules/builders.js';

const config = parseAppConfig(JSON.parse(readFileSync(join(import.meta.dirname, '../../fixtures/config.json'), 'utf8')));
const CFG = config.emergency;
const patient: Patient = {
  id: 'p', name: 'Gloria Bennett', firstName: 'Gloria', phone: '+1', timeZone: 'America/Chicago', regimenTags: ['oxaliplatin'],
  isDemoPersona: true, age: 58, cycleNumber: 1, cycleStartDate: '2030-01-10', callable: false,
};
const caregiver: Caregiver = { id: 'c', patientId: 'p', name: 'Marcus Bennett', phone: '+1', relationship: 'son', priority: 1, callable: false };
const v = (name: string, args: Record<string, unknown>) => validateToolCall({ id: '1', name, argumentsJson: JSON.stringify(args) }, config.call);

describe('slots', () => {
  test('emptySlots lists slots in call-flow order', () => {
    expect(emptySlots(EMPTY_OBSERVATIONS)).toEqual([...REQUIRED_SLOTS]);
    expect(emptySlots(obs({ temperature: { measured: false, valueF: null }, symptomsAsked: true }))).toEqual(['medication', 'cold_exposure', 'sick_contacts']);
  });
});

describe('tool validation', () => {
  test('every tool in CHECK_IN_TOOLS has a validator', () => expect([...VALIDATED_TOOLS].sort()).toEqual(CHECK_IN_TOOLS.map((t) => t.name).sort()));
  test('invalid json and unknown tools are named', () => {
    expect(validateToolCall({ id: '1', name: 'record_note', argumentsJson: '{oops' }, config.call)).toEqual({ ok: false, error: 'invalid_json' });
    expect(v('call_911', {})).toEqual({ ok: false, error: 'unknown_tool: call_911' });
  });
  test('temperature must be in range when measured', () => {
    expect(v('record_temperature', { measured: true, value_f: 120, patient_confirmed: false })).toEqual({ ok: false, error: 'value_f_out_of_range: 90-110' });
    expect(v('record_temperature', { measured: true, patient_confirmed: false })).toEqual({ ok: false, error: 'value_f_required_when_measured' });
    expect(v('record_temperature', { measured: true, value_f: 90, patient_confirmed: true })).toMatchObject({ ok: true });
  });
  test('unmeasured temperature stores no value', () =>
    expect(v('record_temperature', { measured: false, value_f: 99, patient_confirmed: false })).toEqual({ ok: true, value: { tool: 'record_temperature', reading: { measured: false, valueF: null }, patientConfirmed: false } }));
  test('none symptom needs present false and yields no report', () => {
    expect(v('record_symptom', { name: 'none', present: false, patient_confirmed: true })).toMatchObject({ ok: true, value: { report: null } });
    expect(v('record_symptom', { name: 'none', present: true, patient_confirmed: true })).toEqual({ ok: false, error: 'none_must_have_present_false' });
  });
  test('symptom fields are checked', () => {
    expect(v('record_symptom', { name: 'fatigue', present: true, severity: 11, patient_confirmed: false })).toEqual({ ok: false, error: 'severity_out_of_range: 0-10' });
    expect(v('record_symptom', { name: 'fatigue', present: true, severity: 4.5, patient_confirmed: false })).toEqual({ ok: false, error: 'severity_must_be_integer' });
    expect(v('record_symptom', { name: 'fatigue', present: true, trend: 'up', patient_confirmed: false })).toMatchObject({ ok: false });
    expect(v('record_symptom', { name: 'headache', present: true, patient_confirmed: false })).toMatchObject({ ok: false });
    expect(v('record_symptom', { name: 'cannot_keep_fluids', present: true, duration_hours: 721, patient_confirmed: false })).toEqual({ ok: false, error: 'duration_hours_out_of_range: 0-720' });
  });
  test('cold exposure minutes must be a whole number in range', () =>
    expect(v('record_cold_exposure', { tingling: true, limits_daily_activities: false, minutes_outdoors: 2000 })).toEqual({ ok: false, error: 'minutes_outdoors_out_of_range: 0-1440' }));
  test('note is trimmed and capped', () => {
    expect(v('record_note', { text: '  hi  ' })).toEqual({ ok: true, value: { tool: 'record_note', text: 'hi' } });
    expect(v('record_note', { text: ' ' })).toEqual({ ok: false, error: 'text_required' });
    expect(v('record_note', { text: 'x'.repeat(501) })).toEqual({ ok: false, error: 'text_too_long: max 500' });
  });
  test('unknown keys are ignored', () => expect(v('record_sick_contacts', { present: false, extra: 1 })).toMatchObject({ ok: true }));
});

describe('emergency guard', () => {
  test.each([
    ["I can't breathe", "can't breathe"],
    ['I can’t breathe', "can't breathe"],
    ['No, but my chest hurts', 'chest hurts'],
    ['not really, I have chest pain', 'chest pain'],
    ['my chest is tight and I feel like I am passing out', 'chest is tight'],
    ['Chest pain? No.', 'chest pain'],
    ["I fell and I can't get up", "can't get up"],
    ['I fell and cannot get up', 'cannot get up'],
    ["No. I can't stand up.", "can't stand up"],
    ['I fell and hit my head', 'hit my head'],
  ])('matches %s', (text, keyword) => expect(detectEmergency(text, CFG)?.keyword).toBe(keyword));
  test.each(['no chest pain', "I don't have chest pain", 'I never had trouble breathing', 'without any chest pain today', '', 'I feel fine', 'I fell but I can get up', "I can't stand the cold", "I didn't hit my head"])(
    'does not match %s', (t) => expect(detectEmergency(t, CFG)).toBeNull());
  test('keywords come from config', () => {
    expect(detectEmergency('please help me', CFG)).toBeNull();
    expect(detectEmergency('please help me', { ...CFG, keywords: ['help me'] })?.keyword).toBe('help me');
  });
});

describe('fixed wording', () => {
  test('greeting includes the disclaimer only when asked', () => {
    expect(welcomeGreeting(patient, true)).toContain(DISCLAIMER);
    expect(welcomeGreeting(patient, false)).toBe('Hi, this is Mitten with your daily check-in call. Am I speaking with Gloria?');
  });
  test('red flag script names every phrase and the caregiver', () => {
    const script = redFlagScript(['red.fever', 'red.uncontrolled_bleeding'], caregiver);
    expect(script).toContain('a fever and bleeding that will not stop');
    expect(script).toContain("I'm letting Marcus know");
    expect(redFlagScript(['red.fever'], null)).toContain('your caregiver');
  });
  test('safety lines contain no placeholders after filling', () => {
    for (const line of [emergencyScript(caregiver), redFlagScript(['red.fever'], caregiver), NO_MEDICAL_ADVICE, LLM_FALLBACK, MAX_DURATION, WRONG_PERSON,
      goodbye(patient), readBackTemperature(100.4), readBackSeverity('fatigue', 6), welcomeGreeting(patient, true)]) {
      expect(line).not.toMatch(/[{}]/);
    }
    expect(readBackTemperature(101)).toBe('Just to check, I heard 101.0 degrees Fahrenheit. Is that right?');
  });
});

describe('keep-warm reminders', () => {
  const cold = { tingling: true, limitsDailyActivities: true, minutesOutdoors: 20, homeWarmEnough: false };
  test('keep-warm picks tingling reminders first and caps at max', () => {
    expect(chooseKeepWarmReminders(obs({ coldExposure: cold }), patient, 2).map((r) => r.id)).toEqual(['care-team', 'warm-drinks']);
    expect(chooseKeepWarmReminders(obs({ coldExposure: { ...cold, tingling: false, limitsDailyActivities: false } }), patient, 3).map((r) => r.id)).toEqual(['layers-outdoors', 'drafts']);
    expect(chooseKeepWarmReminders(obs(), patient, 2).map((r) => r.id)).toEqual(['stay-warm']);
  });
  test('keep-warm never mentions ice chips', () => ALL_REMINDERS.forEach((r) => expect(r.text.toLowerCase()).not.toContain('ice chip')));
});

describe('summary', () => {
  const o = obs({
    temperature: { measured: true, valueF: 98.6 },
    symptoms: [symptom('nausea_vomiting', { severity: 4, trend: 'worse' })], symptomsAsked: true,
    medication: { taken: false, missed: ['ondansetron'] },
    coldExposure: { tingling: true, limitsDailyActivities: true, minutesOutdoors: 20, homeWarmEnough: true },
    sickContacts: { present: true },
  });
  test('summary converts temperature to celsius', () => expect(summarizeCall(o, patient).summary).toContain('Temperature 98.6 °F (37.0 °C).'));
  test('summary does not contradict a tingling symptom with the cold answer', () => {
    const both = obs({
      symptoms: [symptom('cold_tingling', { severity: 4 })], symptomsAsked: true,
      coldExposure: { tingling: false, limitsDailyActivities: false, minutesOutdoors: null, homeWarmEnough: true },
    });
    const text = summarizeCall(both, patient).summary;
    expect(text).toContain('4/10');
    expect(text.toLowerCase()).not.toContain('no cold tingling');
    expect(summarizeCall(obs({ coldExposure: { tingling: false, limitsDailyActivities: false, minutesOutdoors: 15, homeWarmEnough: null } }), patient).summary)
      .toContain('No cold tingling, 15 min outdoors.');
  });
  test('open items describe what to follow up tomorrow', () =>
    expect(summarizeCall(o, patient).openItems).toEqual(['nausea 4 out of 10 worse than before', 'missed medication', 'cold tingling that limits daily activities', 'someone sick at home']));
  test('closing read-back never judges a value', () => {
    const line = closingReadBack(o);
    expect(line).toContain('98.6 degrees');
    expect(line.toLowerCase()).not.toMatch(/\b(fine|normal|good|okay)\b/);
  });
});

describe('system prompt', () => {
  const prompt = buildSystemPrompt({
    patient, carePlan: { patientId: 'p', callTime: '08:30', retryDelayMinutes: 30, maxAttemptsPerDay: 2, medications: ['ondansetron'], missedCallsBeforeAlert: 3, familySms: false },
    openItems: ['cold tingling'], emptySlots: ['temperature', 'medication'], isFirstCall: false,
  });
  test('system prompt lists empty slots in order and the open items', () => {
    expect(prompt).toContain('cold tingling');
    expect(prompt.indexOf('1. today')).toBeLessThan(prompt.indexOf('2. whether they took'));
    expect(prompt).not.toContain('record_sick_contacts');
  });
  test('system prompt forbids advice and judging values', () => {
    expect(prompt).toContain('Never say a value is fine or normal');
    expect(prompt).toContain('decline_medical_advice');
  });
});
