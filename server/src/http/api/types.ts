import type { SlotName } from '../../call/slots.js';
import type { CarePlan } from '../../db/patients.js';
import type { CallOutcome, CallStatus, CallTrigger, Level } from '../../domain.js';

export type { CarePlan, CallOutcome, CallStatus, CallTrigger, SlotName };
export type { ChangeEvent, ChangeTopic } from '../../events.js';

/** Design-system LevelBadge levels. */
export type UiLevel = 'urgent' | 'watch' | 'okay' | 'missed' | 'nodata' | 'handled';

export function toUiLevel(level: Level | null): UiLevel {
  if (level === 'red' || level === 'emergency') return 'urgent';
  if (level === 'yellow') return 'watch';
  if (level === 'green') return 'okay';
  return 'nodata';
}

export interface PersonRef { id: string; name: string; firstName: string; timeZone: string }
export interface NotificationView {
  id: string; caregiverName: string; relationship: string; channel: 'voice' | 'sms';
  status: 'ringing' | 'answered' | 'noanswer' | 'queued' | 'failed' | 'skipped'; at: string; timeZone: string;
}
export interface AlertView {
  id: string; patient: PersonRef; callId: string | null; level: 'urgent' | 'watch'; isEmergency: boolean; title: string; reasons: string[];
  createdAt: string; handledBy: string | null; handledAt: string | null; notifications: NotificationView[];
}
export interface TodayCallRow {
  patient: PersonRef; cycleDay: number; time: string; state: 'live' | 'ringing' | 'done' | 'missed' | 'up_next' | 'none'; level: UiLevel; callId: string | null;
}
export interface UpNext { patient: PersonRef; cycleDay: number; at: string; followUps: string[]; topics: string[]; callable: boolean }
export interface TranscriptLineView { speaker: 'agent' | 'patient' | 'system'; text: string; at: string; slotNote: string | null; flaggedRule: string | null }
export interface LiveCallView {
  callId: string; patient: PersonRef; trigger: CallTrigger; status: CallStatus; startedAt: string; transcript: TranscriptLineView[];
  slots: Array<{ slot: SlotName; state: 'done' | 'asking' | 'next'; value: string | null }>; caregiverFirstName: string | null;
}
export interface OverviewView {
  viewerName: string; clinicName: string; live: LiveCallView | null;
  kpis: { callsDone: number; callsPlanned: number; openAlerts: number; familyCallsRinging: number; nextCallAt: string | null };
  needsYou: AlertView[]; today: TodayCallRow[]; upNext: UpNext | null; familyCalls: NotificationView[];
}
export interface PatientListRow {
  patient: PersonRef; age: number; cycleNumber: number; cycleDay: number; todayLevel: UiLevel; todayLabel: string; nextCallAt: string | null;
  onCallNow: boolean; familyContact: string | null; callable: boolean;
}
export interface PatientHeader {
  patient: PersonRef; age: number; cycleNumber: number; cycleDay: number; clinicName: string; todayLevel: UiLevel; todayLabel: string; callable: boolean;
}
export interface JournalEntry { callId: string; startedAt: string; level: UiLevel; summary: string; outcome: CallOutcome | null; status: CallStatus }
export interface PatientJournalView {
  header: PatientHeader; entries: JournalEntry[]; nextCall: { at: string; topics: string[] } | null;
  family: Array<{ name: string; relationship: string; priority: number; lastAlertCall: NotificationView | null }>;
}
export interface PatientTrendsView {
  header: PatientHeader; days: string[]; temperature: Array<{ date: string; valueF: number | null; note: string | null }>; feverThresholdF: number;
  symptoms: Array<{ name: string; values: Array<number | null> }>; calls: Array<'answered' | 'missed' | 'none'>; medicines: Array<'taken' | 'missed' | 'unknown'>;
}
export interface PatientScheduleView {
  header: PatientHeader; plan: CarePlan; options: { retryDelayMinutes: number[]; missedCalls: number[]; maxMedications: number };
  whoMittenCalls: Array<{ name: string; detail: string; phoneDisplay: string; role: 'family' | 'clinic'; priority: number }>;
}
export interface CallDetailView {
  call: { id: string; startedAt: string; endedAt: string | null; durationSeconds: number | null; trigger: CallTrigger; outcome: CallOutcome | null; level: UiLevel };
  header: PatientHeader; heard: Array<{ label: string; value: string; level: UiLevel | null }>; transcript: TranscriptLineView[]; actions: Array<{ text: string; at: string }>;
}
export interface CallPickRow { patient: PersonRef; note: string; callable: boolean; busy: boolean }
export interface DemoView { demoNumberDisplay: string | null }
