import { describe, expect, test } from 'vitest';
import type { SymptomName } from '../../src/domain.js';
import { clinicalHits } from '../../src/rules/clinical.js';
import { fahrenheitToCelsius } from '../../src/rules/units.js';
import type { CheckInObservations } from '../../src/domain.js';
import { obs, symptom, TEST_RULES_CONFIG } from './builders.js';

const ids = (o: CheckInObservations) => clinicalHits(o, TEST_RULES_CONFIG).map((h) => h.ruleId);
const hitFor = (name: SymptomName) => {
  const hit = clinicalHits(obs({ symptoms: [symptom(name)] }), TEST_RULES_CONFIG)[0];
  if (!hit) throw new Error(`no hit for ${name}`);
  return hit;
};

describe('clinical rules', () => {
  test('fever fires at exactly the threshold', () => expect(ids(obs({ temperature: { measured: true, valueF: 100.4 } }))).toContain('red.fever'));
  test('fever does not fire just below the threshold', () => expect(ids(obs({ temperature: { measured: true, valueF: 100.3 } }))).not.toContain('red.fever'));
  test('fever threshold comes from config', () =>
    expect(clinicalHits(obs({ temperature: { measured: true, valueF: 100.0 } }), { ...TEST_RULES_CONFIG, feverThresholdF: 99.5 }).map((h) => h.ruleId)).toContain('red.fever'));
  test('unmeasured temperature fires nothing', () => expect(clinicalHits(obs({ temperature: { measured: false, valueF: null } }), TEST_RULES_CONFIG)).toEqual([]));
  test('fever reason gives both units', () => expect(clinicalHits(obs({ temperature: { measured: true, valueF: 101 } }), TEST_RULES_CONFIG)[0]?.reason).toContain('38.3 °C'));
  test.each<SymptomName>(['trouble_breathing', 'chest_pain', 'new_confusion'])('%s present is emergency', (n) => expect(hitFor(n).level).toBe('emergency'));
  test('uncontrolled bleeding present is red', () => {
    const hit = hitFor('uncontrolled_bleeding');
    expect(hit.ruleId).toBe('red.uncontrolled_bleeding');
    expect(hit.level).toBe('red');
  });
  test('red-flag symptom reported absent fires nothing', () =>
    expect(ids(obs({ symptoms: [symptom('chest_pain', { present: false }), symptom('uncontrolled_bleeding', { present: false })] }))).toEqual([]));
  test('fluids not kept down fires at the configured hours', () => {
    expect(ids(obs({ symptoms: [symptom('cannot_keep_fluids', { durationHours: 24 })] }))).toContain('red.fluids_not_kept_down');
    expect(ids(obs({ symptoms: [symptom('cannot_keep_fluids', { durationHours: 23 })] }))).toEqual([]);
  });
  test('fluids not kept down with unknown duration fires', () =>
    expect(ids(obs({ symptoms: [symptom('cannot_keep_fluids', { durationHours: null })] }))).toContain('red.fluids_not_kept_down'));
  test('celsius conversion rounds to one decimal', () => {
    expect(fahrenheitToCelsius(100.4)).toBe(38);
    expect(fahrenheitToCelsius(98.6)).toBe(37);
  });
});
