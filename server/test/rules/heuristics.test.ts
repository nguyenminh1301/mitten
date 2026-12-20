import { describe, expect, test } from 'vitest';
import { EMPTY_OBSERVATIONS } from '../../src/domain.js';
import { evaluate } from '../../src/rules/evaluate.js';
import { answered, missed, obs, symptom, TEST_RULES_CONFIG as C } from './builders.js';

const ids = (...args: Parameters<typeof evaluate>) => evaluate(...args).ruleIds;

describe('heuristic rules', () => {
  test('severity at the yellow threshold fires', () => {
    expect(ids(obs({ symptoms: [symptom('nausea_vomiting', { severity: 7 })] }), [], C)).toContain('yellow.symptom_severe');
    expect(ids(obs({ symptoms: [symptom('nausea_vomiting', { severity: 6 })] }), [], C)).not.toContain('yellow.symptom_severe');
  });
  test('severity threshold comes from config', () =>
    expect(ids(obs({ symptoms: [symptom('fatigue', { severity: 5 })] }), [], { ...C, symptomSeverityYellow: 5 })).toContain('yellow.symptom_severe'));
  test('severity rise equal to the margin fires', () => {
    const history = [answered(obs({ symptoms: [symptom('fatigue', { severity: 3 })] }))];
    expect(ids(obs({ symptoms: [symptom('fatigue', { severity: 5 })] }), history, C)).toContain('yellow.symptom_worse');
    expect(ids(obs({ symptoms: [symptom('fatigue', { severity: 4 })] }), history, C)).not.toContain('yellow.symptom_worse');
  });
  test('no previous value means no worsening hit', () =>
    expect(ids(obs({ symptoms: [symptom('fatigue', { severity: 6 })] }), [], C)).toEqual([]));
  test('worsening compares with the latest entry that has the symptom', () => {
    const history = [missed(), answered(obs({ symptoms: [symptom('nausea_vomiting', { severity: 6 })] })), answered(obs({ symptoms: [symptom('nausea_vomiting', { severity: 1 })] }))];
    expect(ids(obs({ symptoms: [symptom('nausea_vomiting', { severity: 7 })] }), history, C)).not.toContain('yellow.symptom_worse');
  });
  test('absent symptom with a severity is ignored', () =>
    expect(ids(obs({ symptoms: [symptom('diarrhea', { present: false, severity: 9 })] }), [], C)).toEqual([]));
  test('medication missed on consecutive check-ins fires at the configured count', () => {
    const now = obs({ medication: { taken: false, missed: ['capecitabine'] } });
    expect(ids(now, [answered(obs({ medication: { taken: false, missed: [] } }))], C)).toContain('yellow.medication_missed');
    expect(ids(now, [answered(obs({ medication: { taken: true, missed: [] } }))], C)).not.toContain('yellow.medication_missed');
    expect(ids(now, [], C)).not.toContain('yellow.medication_missed');
  });
  test('history entries without a medication report do not break the streak', () => {
    const now = obs({ medication: { taken: false, missed: [] } });
    const history = [answered(obs()), missed(), answered(obs({ medication: { taken: false, missed: [] } }))];
    expect(ids(now, history, C)).toContain('yellow.medication_missed');
  });
  test('cold tingling that limits activities is yellow', () => {
    const cold = { tingling: true, limitsDailyActivities: true, minutesOutdoors: null, homeWarmEnough: null };
    expect(ids(obs({ coldExposure: cold }), [], C)).toEqual(['yellow.cold_tingling_limits_activity']);
    expect(ids(obs({ coldExposure: { ...cold, limitsDailyActivities: false } }), [], C)).toEqual([]);
  });
  test('missed calls fire at the configured count including this attempt', () => {
    expect(evaluate(null, [missed(), missed()], C).level).toBe('yellow');
    expect(evaluate(null, [missed(), answered(obs())], C).level).toBe('green');
    expect(evaluate(null, [missed()], { ...C, missedCallsYellow: 2 }).ruleIds).toEqual(['yellow.missed_calls']);
  });
  test('missed-call rule never fires while a call is answered', () =>
    expect(evaluate(obs(), [missed(), missed(), missed()], C).level).toBe('green'));
});

describe('evaluate', () => {
  test('emergency outranks red and yellow', () => {
    const result = evaluate(obs({ temperature: { measured: true, valueF: 101.2 }, symptoms: [symptom('chest_pain'), symptom('fatigue', { severity: 9 })] }), [], C);
    expect(result.level).toBe('emergency');
    expect(result.ruleIds).toEqual(expect.arrayContaining(['emergency.chest_pain', 'red.fever', 'yellow.symptom_severe']));
  });
  test('red outranks yellow', () =>
    expect(evaluate(obs({ temperature: { measured: true, valueF: 100.4 }, symptoms: [symptom('fatigue', { severity: 8 })] }), [], C).level).toBe('red'));
  test('evaluates partial observations without throwing', () => expect(evaluate(EMPTY_OBSERVATIONS, [], C).level).toBe('green'));
  test('reasons follow rule ids and have no duplicates', () => {
    const result = evaluate(obs({ symptoms: [symptom('chest_pain'), symptom('chest_pain')] }), [], C);
    expect(result.ruleIds).toEqual(['emergency.chest_pain']);
    expect(result.reasons).toHaveLength(1);
  });
});
