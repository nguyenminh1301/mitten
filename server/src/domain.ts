export type Level = 'green' | 'yellow' | 'red' | 'emergency';

export const LEVEL_ORDER: Record<Level, number> = { green: 0, yellow: 1, red: 2, emergency: 3 };

export function maxLevel(a: Level, b: Level): Level {
  return LEVEL_ORDER[b] > LEVEL_ORDER[a] ? b : a;
}

export type TrackedSymptom = 'fever' | 'nausea_vomiting' | 'fatigue' | 'diarrhea' | 'mouth_sores' | 'cold_tingling';
export type RedFlagSymptom = 'trouble_breathing' | 'chest_pain' | 'uncontrolled_bleeding' | 'new_confusion' | 'cannot_keep_fluids';
export type SymptomName = TrackedSymptom | RedFlagSymptom;
export type Trend = 'better' | 'same' | 'worse';

export const TRACKED_SYMPTOMS: readonly TrackedSymptom[] = ['fever', 'nausea_vomiting', 'fatigue', 'diarrhea', 'mouth_sores', 'cold_tingling'];
export const RED_FLAG_SYMPTOMS: readonly RedFlagSymptom[] = ['trouble_breathing', 'chest_pain', 'uncontrolled_bleeding', 'new_confusion', 'cannot_keep_fluids'];

export function isTrackedSymptom(name: SymptomName): name is TrackedSymptom {
  return (TRACKED_SYMPTOMS as readonly string[]).includes(name);
}

export interface TemperatureReading { measured: boolean; valueF: number | null }
export interface SymptomReport { name: SymptomName; present: boolean; severity: number | null; trend: Trend | null; durationHours: number | null }
export interface MedicationReport { taken: boolean; missed: string[] }
export interface ColdExposureReport { tingling: boolean; limitsDailyActivities: boolean; minutesOutdoors: number | null; homeWarmEnough: boolean | null }
export interface SickContactsReport { present: boolean }

export interface CheckInObservations {
  identityConfirmed: boolean;
  temperature: TemperatureReading | null;
  symptoms: SymptomReport[];
  symptomsAsked: boolean;
  medication: MedicationReport | null;
  coldExposure: ColdExposureReport | null;
  sickContacts: SickContactsReport | null;
  notes: string[];
}

export const EMPTY_OBSERVATIONS: CheckInObservations = Object.freeze({
  identityConfirmed: false,
  temperature: null,
  symptoms: [],
  symptomsAsked: false,
  medication: null,
  coldExposure: null,
  sickContacts: null,
  notes: [],
}) as CheckInObservations;

export type CallDirection = 'outbound' | 'inbound';
export type CallTrigger = 'scheduled' | 'retry' | 'manual' | 'inbound';
export type CallStatus = 'queued' | 'ringing' | 'in_progress' | 'completed' | 'no_answer' | 'busy' | 'failed' | 'canceled';
export type CallOutcome = 'completed' | 'transferred' | 'emergency' | 'hung_up' | 'wrong_person' | 'max_duration' | 'failed' | 'missed';

export const MISSED_STATUSES: readonly CallStatus[] = ['no_answer', 'busy', 'failed'];

export interface CallHistoryEntry {
  callId: string;
  startedAt: string;
  status: CallStatus;
  outcome: CallOutcome | null;
  observations: CheckInObservations | null;
}
