import { RED_FLAG_SYMPTOMS, TRACKED_SYMPTOMS } from '../domain.js';
import type { ToolDefinition } from './types.js';

export const SYMPTOM_TOOL_NAMES: readonly string[] = [...TRACKED_SYMPTOMS, ...RED_FLAG_SYMPTOMS, 'none'];

const CONFIRMED = {
  type: 'boolean',
  description: 'false the first time you hear a number; true only after the patient said yes to your read-back of that number',
};

function object(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: 'object', properties, required, additionalProperties: false };
}

export const CHECK_IN_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'record_identity',
    description: 'Record whether the person on the phone confirmed they are the patient.',
    parameters: object({ confirmed: { type: 'boolean' } }, ['confirmed']),
  },
  {
    name: 'record_temperature',
    description: 'Record today\'s temperature in Fahrenheit. Use measured false when the patient did not take their temperature.',
    parameters: object({
      measured: { type: 'boolean' },
      value_f: { type: 'number', description: 'Temperature in degrees Fahrenheit; leave out when not measured' },
      patient_confirmed: CONFIRMED,
    }, ['measured', 'patient_confirmed']),
  },
  {
    name: 'record_symptom',
    description: 'Record one symptom. Call once per symptom. Use name "none" with present false when the patient reports no symptoms.',
    parameters: object({
      name: { type: 'string', enum: SYMPTOM_TOOL_NAMES },
      present: { type: 'boolean' },
      severity: { type: 'integer', minimum: 0, maximum: 10, description: 'Patient\'s own score from 0 (none) to 10 (worst)' },
      trend: { type: 'string', enum: ['better', 'same', 'worse'] },
      duration_hours: { type: 'number', description: 'How many hours it has lasted, if the patient said' },
      patient_confirmed: CONFIRMED,
    }, ['name', 'present', 'patient_confirmed']),
  },
  {
    name: 'record_medication',
    description: 'Record whether the patient took today\'s medicines, and which ones were missed.',
    parameters: object({ taken: { type: 'boolean' }, missed: { type: 'array', items: { type: 'string' } } }, ['taken']),
  },
  {
    name: 'record_cold_exposure',
    description: 'Record cold-triggered tingling and time in the cold.',
    parameters: object({
      tingling: { type: 'boolean' },
      limits_daily_activities: { type: 'boolean' },
      minutes_outdoors: { type: 'integer', minimum: 0 },
      home_warm_enough: { type: 'boolean' },
    }, ['tingling', 'limits_daily_activities']),
  },
  {
    name: 'record_sick_contacts',
    description: 'Record whether anyone the patient was near has a cold, flu or fever.',
    parameters: object({ present: { type: 'boolean' } }, ['present']),
  },
  {
    name: 'record_note',
    description: 'Record anything else the patient wants the care team or family to know, in a short sentence.',
    parameters: object({ text: { type: 'string' } }, ['text']),
  },
  {
    name: 'decline_medical_advice',
    description: 'Call when the patient asks for medical advice, a diagnosis or a dosing change. The server answers with a fixed line.',
    parameters: object({}, []),
  },
  {
    name: 'finish_call',
    description: 'Call when every check-in question is answered and the patient has nothing to add.',
    parameters: object({}, []),
  },
];
