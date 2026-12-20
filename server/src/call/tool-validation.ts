import type { AppConfig } from '../config/config.js';
import type {
  ColdExposureReport, MedicationReport, SickContactsReport, SymptomName, SymptomReport, TemperatureReading, Trend,
} from '../domain.js';
import { SYMPTOM_TOOL_NAMES } from '../llm/tools.js';
import type { ToolCall } from '../llm/types.js';

export type ValidatedToolCall =
  | { tool: 'record_identity'; confirmed: boolean }
  | { tool: 'record_temperature'; reading: TemperatureReading; patientConfirmed: boolean }
  | { tool: 'record_symptom'; report: SymptomReport | null; patientConfirmed: boolean }
  | { tool: 'record_medication'; report: MedicationReport }
  | { tool: 'record_cold_exposure'; report: ColdExposureReport }
  | { tool: 'record_sick_contacts'; report: SickContactsReport }
  | { tool: 'record_note'; text: string }
  | { tool: 'decline_medical_advice' }
  | { tool: 'finish_call' };

export type ToolValidation = { ok: true; value: ValidatedToolCall } | { ok: false; error: string };

type Args = Record<string, unknown>;
class Invalid extends Error {}

const MAX_DURATION_HOURS = 720;
const MAX_MINUTES_OUTDOORS = 1440;
const MAX_SEVERITY = 10;

function bool(args: Args, key: string): boolean {
  const v = args[key];
  if (typeof v !== 'boolean') throw new Invalid(`${key}_must_be_boolean`);
  return v;
}

function optionalBool(args: Args, key: string): boolean | null {
  return args[key] === undefined || args[key] === null ? null : bool(args, key);
}

function optionalNumber(args: Args, key: string, min: number, max: number, integer: boolean): number | null {
  const v = args[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || (integer && !Number.isInteger(v))) throw new Invalid(`${key}_must_be_${integer ? 'integer' : 'number'}`);
  if (v < min || v > max) throw new Invalid(`${key}_out_of_range: ${min}-${max}`);
  return v;
}

const PARSERS: Record<string, (args: Args, config: AppConfig['call']) => ValidatedToolCall> = {
  record_identity: (a) => ({ tool: 'record_identity', confirmed: bool(a, 'confirmed') }),
  record_temperature: (a, config) => {
    const measured = bool(a, 'measured');
    const patientConfirmed = bool(a, 'patient_confirmed');
    if (!measured) return { tool: 'record_temperature', reading: { measured: false, valueF: null }, patientConfirmed };
    const [low, high] = config.temperatureRangeF;
    const valueF = optionalNumber(a, 'value_f', low, high, false);
    if (valueF === null) throw new Invalid('value_f_required_when_measured');
    return { tool: 'record_temperature', reading: { measured: true, valueF }, patientConfirmed };
  },
  record_symptom: (a) => {
    const name = a.name;
    if (typeof name !== 'string' || !SYMPTOM_TOOL_NAMES.includes(name)) throw new Invalid(`name_must_be_one_of: ${SYMPTOM_TOOL_NAMES.join(', ')}`);
    const present = bool(a, 'present');
    const patientConfirmed = bool(a, 'patient_confirmed');
    if (name === 'none') {
      if (present) throw new Invalid('none_must_have_present_false');
      return { tool: 'record_symptom', report: null, patientConfirmed };
    }
    const trend = a.trend;
    if (trend !== undefined && trend !== null && trend !== 'better' && trend !== 'same' && trend !== 'worse') throw new Invalid('trend_must_be_better_same_or_worse');
    return {
      tool: 'record_symptom',
      patientConfirmed,
      report: {
        name: name as SymptomName,
        present,
        severity: optionalNumber(a, 'severity', 0, MAX_SEVERITY, true),
        trend: (trend ?? null) as Trend | null,
        durationHours: optionalNumber(a, 'duration_hours', 0, MAX_DURATION_HOURS, false),
      },
    };
  },
  record_medication: (a) => {
    const missed = a.missed ?? [];
    if (!Array.isArray(missed) || !missed.every((m) => typeof m === 'string')) throw new Invalid('missed_must_be_string_list');
    return { tool: 'record_medication', report: { taken: bool(a, 'taken'), missed: missed.map((m: string) => m.trim()).filter(Boolean) } };
  },
  record_cold_exposure: (a) => ({
    tool: 'record_cold_exposure',
    report: {
      tingling: bool(a, 'tingling'),
      limitsDailyActivities: bool(a, 'limits_daily_activities'),
      minutesOutdoors: optionalNumber(a, 'minutes_outdoors', 0, MAX_MINUTES_OUTDOORS, true),
      homeWarmEnough: optionalBool(a, 'home_warm_enough'),
    },
  }),
  record_sick_contacts: (a) => ({ tool: 'record_sick_contacts', report: { present: bool(a, 'present') } }),
  record_note: (a, config) => {
    const text = typeof a.text === 'string' ? a.text.trim() : '';
    if (text === '') throw new Invalid('text_required');
    if (text.length > config.noteMaxChars) throw new Invalid(`text_too_long: max ${config.noteMaxChars}`);
    return { tool: 'record_note', text };
  },
  decline_medical_advice: () => ({ tool: 'decline_medical_advice' }),
  finish_call: () => ({ tool: 'finish_call' }),
};

export const VALIDATED_TOOLS: readonly string[] = Object.keys(PARSERS);

/** Checks a raw tool call from the model; errors are short snake_case strings the model can act on. */
export function validateToolCall(call: ToolCall, config: AppConfig['call']): ToolValidation {
  const parser = PARSERS[call.name];
  if (!parser) return { ok: false, error: `unknown_tool: ${call.name}` };
  let args: unknown;
  try {
    args = JSON.parse(call.argumentsJson || '{}');
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return { ok: false, error: 'invalid_json' };
  try {
    return { ok: true, value: parser(args as Args, config) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}
