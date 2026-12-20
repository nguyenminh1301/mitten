import type { DatabaseSync } from 'node:sqlite';
import { REQUIRED_SLOTS, emptySlots } from '../../call/slots.js';
import type { AppConfig } from '../../config/config.js';
import { getAlert, listAlerts, type Alert } from '../../db/alerts.js';
import { getCall, getLastCompletedCall, listCallsBetween, listTurns, FINAL_STATUSES, type CallRecord } from '../../db/calls.js';
import { listNotifications, type NotificationRecord } from '../../db/notifications.js';
import { getObservations, listObservationRows } from '../../db/observations.js';
import {
  cycleDay, getCaregiver, getCaregivers, getCarePlan, getPatient, listPatients, type Patient,
} from '../../db/patients.js';
import { MISSED_STATUSES, TRACKED_SYMPTOMS, type SymptomName } from '../../domain.js';
import { addDays, localDate, zonedDateTimeToInstant } from '../../time.js';
import { alertTitle, formatPhoneDisplay, SLOT_LABELS, SYMPTOM_LABELS, slotNote, slotValue, topicFromOpenItem } from './labels.js';
import {
  toUiLevel, type AlertView, type CallDetailView, type CallPickRow, type DemoView, type JournalEntry, type LiveCallView, type NotificationView,
  type OverviewView, type PatientHeader, type PatientJournalView, type PatientListRow, type PatientScheduleView, type PatientTrendsView,
  type PersonRef, type TodayCallRow, type TranscriptLineView, type UiLevel, type UpNext,
} from './types.js';

const ACTIVE = (c: CallRecord) => !FINAL_STATUSES.includes(c.status);
const DAY_MS = 86_400_000;
const TREND_SYMPTOMS: readonly SymptomName[] = ['nausea_vomiting', 'fatigue', 'cold_tingling', 'mouth_sores'];

export function personRef(p: Patient): PersonRef {
  return { id: p.id, name: p.name, firstName: p.firstName, timeZone: p.timeZone };
}

function dayWindow(p: Patient, date: string): [string, string] {
  return [zonedDateTimeToInstant(date, '00:00', p.timeZone).toISOString(), zonedDateTimeToInstant(addDays(date, 1), '00:00', p.timeZone).toISOString()];
}

function callsOn(db: DatabaseSync, p: Patient, date: string): CallRecord[] {
  const [from, to] = dayWindow(p, date);
  return listCallsBetween(db, p.id, from, to);
}

const NOTIFY_STATUS: Record<NotificationRecord['status'], NotificationView['status']> = {
  queued: 'queued', ringing: 'ringing', in_progress: 'ringing', completed: 'answered', no_answer: 'noanswer', busy: 'noanswer', failed: 'failed', skipped: 'skipped',
};

function notificationView(db: DatabaseSync, n: NotificationRecord): NotificationView {
  const caregiver = getCaregiver(db, n.caregiverId);
  const patient = caregiver ? getPatient(db, caregiver.patientId) : null;
  return {
    timeZone: patient?.timeZone ?? 'UTC',
    id: n.id, caregiverName: caregiver?.name ?? 'Caregiver', relationship: caregiver?.relationship ?? '', channel: n.channel,
    status: NOTIFY_STATUS[n.status], at: n.updatedAt,
  };
}

export function alertView(db: DatabaseSync, alert: Alert): AlertView {
  const patient = getPatient(db, alert.patientId);
  if (!patient) throw new Error(`Unknown patient ${alert.patientId}`);
  const observations = alert.callId ? getObservations(db, alert.callId) : null;
  return {
    id: alert.id, patient: personRef(patient), callId: alert.callId,
    level: alert.level === 'red' || alert.level === 'emergency' ? 'urgent' : 'watch', isEmergency: alert.level === 'emergency',
    title: alertTitle(alert, observations), reasons: alert.reasons, createdAt: alert.createdAt, handledBy: alert.handledBy, handledAt: alert.handledAt,
    notifications: listNotifications(db, { alertId: alert.id }).map((n) => notificationView(db, n)),
  };
}

interface TodayState { state: TodayCallRow['state']; level: UiLevel; label: string; callId: string | null }

function todayState(db: DatabaseSync, p: Patient, now: Date): TodayState {
  const calls = callsOn(db, p, localDate(now, p.timeZone));
  const active = calls.filter(ACTIVE).at(-1);
  if (active) return { state: active.status === 'in_progress' ? 'live' : 'ringing', level: 'nodata', label: active.status === 'in_progress' ? 'On a call' : 'Ringing', callId: active.id };
  const done = calls.filter((c) => c.status === 'completed').at(-1);
  if (done) {
    const alert = listAlerts(db, { patientId: p.id }).find((a) => a.callId === done.id);
    const level = alert?.handledAt ? 'handled' : toUiLevel(done.level);
    return { state: 'done', level, label: alert ? alertTitle(alert, getObservations(db, done.id)) : 'Checked in', callId: done.id };
  }
  const missed = calls.filter((c) => MISSED_STATUSES.includes(c.status)).at(-1);
  if (missed) return { state: 'missed', level: 'missed', label: 'Missed call', callId: missed.id };
  return { state: 'none', level: 'nodata', label: 'Not called yet', callId: null };
}

const capitalFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Today's planned call time in the patient's own day. */
function plannedToday(db: DatabaseSync, p: Patient, now: Date): string {
  return zonedDateTimeToInstant(localDate(now, p.timeZone), getCarePlan(db, p.id).callTime, p.timeZone).toISOString();
}

/** Next scheduled call: today's call time when still ahead and nothing completed today, else tomorrow's. */
function nextCallAt(db: DatabaseSync, p: Patient, now: Date): string {
  const plan = getCarePlan(db, p.id);
  const today = localDate(now, p.timeZone);
  const todayAt = zonedDateTimeToInstant(today, plan.callTime, p.timeZone);
  const doneToday = callsOn(db, p, today).some((c) => c.status === 'completed' || ACTIVE(c));
  return (!doneToday && todayAt > now ? todayAt : zonedDateTimeToInstant(addDays(today, 1), plan.callTime, p.timeZone)).toISOString();
}

export function patientHeader(db: DatabaseSync, config: AppConfig, p: Patient, now: Date): PatientHeader {
  const state = todayState(db, p, now);
  return {
    patient: personRef(p), age: p.age, cycleNumber: p.cycleNumber, cycleDay: cycleDay(p, localDate(now, p.timeZone)),
    clinicName: config.dashboard.clinicName, todayLevel: state.level, todayLabel: state.label, callable: p.callable,
  };
}

function followUps(db: DatabaseSync, p: Patient): string[] {
  return getLastCompletedCall(db, p.id, { excludeInbound: true })?.openItems ?? [];
}

function topicsFor(items: string[]): string[] {
  return [...new Set(['Temperature', ...items.map(topicFromOpenItem), 'Medicines'])];
}

function transcript(db: DatabaseSync, call: CallRecord): TranscriptLineView[] {
  const lines: TranscriptLineView[] = listTurns(db, call.id).map((t) => ({ speaker: t.speaker, text: t.text, at: t.at, slotNote: null, flaggedRule: null }));
  for (const row of listObservationRows(db, call.id)) {
    lines.push({ speaker: 'system', text: slotNote(row.record), at: row.recordedAt, slotNote: slotNote(row.record), flaggedRule: null });
  }
  for (const action of callActions(db, call)) lines.push({ speaker: 'system', text: action.text, at: action.at, slotNote: null, flaggedRule: action.rule });
  return lines.sort((a, b) => a.at.localeCompare(b.at));
}

function callActions(db: DatabaseSync, call: CallRecord): Array<{ text: string; at: string; rule: string | null }> {
  const actions: Array<{ text: string; at: string; rule: string | null }> = [];
  const at = call.endedAt ?? call.startedAt;
  if (call.outcome === 'transferred') actions.push({ text: 'Transferred to the clinic line', at, rule: call.level });
  if (call.outcome === 'emergency') actions.push({ text: 'Told to hang up and call 911', at, rule: call.level });
  for (const alert of listAlerts(db, { patientId: call.patientId }).filter((a) => a.callId === call.id)) {
    for (const n of listNotifications(db, { alertId: alert.id })) {
      const name = getCaregiver(db, n.caregiverId)?.name ?? 'caregiver';
      if (n.channel === 'sms') continue;
      actions.push({ text: n.status === 'skipped' ? `Alert call to ${name} not placed` : `Alert call to ${name}`, at: n.createdAt, rule: alert.level });
      if (n.status === 'completed') actions.push({ text: `${name} answered`, at: n.updatedAt, rule: null });
    }
  }
  return actions;
}

export function buildLiveCall(db: DatabaseSync, _now: Date): LiveCallView | null {
  const live = listPatients(db).flatMap((p) => listCallsBetween(db, p.id, '0000', '9999').filter((c) => c.status === 'in_progress'))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (!live) return null;
  const patient = getPatient(db, live.patientId);
  if (!patient) return null;
  const o = getObservations(db, live.id);
  const empty = emptySlots(o);
  const firstEmpty = REQUIRED_SLOTS.find((s) => s !== 'identity' && empty.includes(s));
  return {
    callId: live.id, patient: personRef(patient), trigger: live.trigger, status: live.status, startedAt: live.startedAt,
    transcript: transcript(db, live),
    slots: REQUIRED_SLOTS.filter((s) => s !== 'identity').map((slot) => ({
      slot, state: !empty.includes(slot) ? 'done' : slot === firstEmpty ? 'asking' : 'next', value: slotValue(slot, o),
    })),
    caregiverFirstName: getCaregivers(db, patient.id)[0]?.name.split(' ')[0] ?? null,
  };
}

const ORDER: Record<AlertView['level'], number> = { urgent: 0, watch: 1 };

/** Open alerts: urgent first, then newest. Handled alerts: most recently handled first. */
export function buildAlerts(db: DatabaseSync, status: 'open' | 'handled'): AlertView[] {
  const views = listAlerts(db, { openOnly: status === 'open' }).filter((a) => (status === 'open' ? !a.handledAt : !!a.handledAt)).map((a) => alertView(db, a));
  return status === 'open'
    ? views.sort((a, b) => ORDER[a.level] - ORDER[b.level] || b.createdAt.localeCompare(a.createdAt))
    : views.sort((a, b) => (b.handledAt ?? '').localeCompare(a.handledAt ?? ''));
}

export function buildOverview(db: DatabaseSync, config: AppConfig, now: Date): OverviewView {
  const patients = listPatients(db);
  const states = patients.map((p) => ({ p, s: todayState(db, p, now), next: nextCallAt(db, p, now) }));
  // Up next: the earliest call still ahead today, in each patient's own local day.
  const ahead = states
    .filter(({ p, s, next }) => s.state === 'none' && localDate(new Date(next), p.timeZone) === localDate(now, p.timeZone))
    .sort((a, b) => a.next.localeCompare(b.next));
  const upNextState = ahead[0];
  const today: TodayCallRow[] = states.map(({ p, s }) => ({
    patient: personRef(p), cycleDay: cycleDay(p, localDate(now, p.timeZone)),
    time: (s.callId ? getCall(db, s.callId)?.startedAt : undefined) ?? plannedToday(db, p, now),
    state: upNextState && upNextState.p.id === p.id ? 'up_next' : s.state, level: s.level, callId: s.callId,
  })).sort((a, b) => a.time.localeCompare(b.time));
  let upNext: UpNext | null = null;
  if (upNextState) {
    const items = followUps(db, upNextState.p);
    upNext = {
      patient: personRef(upNextState.p), cycleDay: cycleDay(upNextState.p, localDate(now, upNextState.p.timeZone)), at: upNextState.next,
      followUps: items, topics: topicsFor(items), callable: upNextState.p.callable,
    };
  }
  const open = buildAlerts(db, 'open');
  const familyCalls = listNotifications(db, { sinceIso: new Date(now.getTime() - DAY_MS).toISOString() })
    .filter((n) => n.channel === 'voice').map((n) => notificationView(db, n)).reverse();
  return {
    viewerName: config.dashboard.viewerName, clinicName: config.dashboard.clinicName, live: buildLiveCall(db, now),
    kpis: {
      callsDone: states.filter(({ s }) => s.state === 'done').length, callsPlanned: patients.length, openAlerts: open.length,
      familyCallsRinging: familyCalls.filter((n) => n.status === 'ringing').length, nextCallAt: upNext?.at ?? null,
    },
    needsYou: open, today, upNext, familyCalls,
  };
}

export function buildPatientList(db: DatabaseSync, _config: AppConfig, now: Date): PatientListRow[] {
  return listPatients(db).map((p) => {
    const s = todayState(db, p, now);
    const caregiver = getCaregivers(db, p.id)[0];
    return {
      patient: personRef(p), age: p.age, cycleNumber: p.cycleNumber, cycleDay: cycleDay(p, localDate(now, p.timeZone)), todayLevel: s.level,
      todayLabel: s.label, nextCallAt: nextCallAt(db, p, now), onCallNow: s.state === 'live',
      familyContact: caregiver ? `${caregiver.name}, ${caregiver.relationship}` : null, callable: p.callable,
    };
  });
}

export function buildJournal(db: DatabaseSync, config: AppConfig, patientId: string, now: Date): PatientJournalView | null {
  const p = getPatient(db, patientId);
  if (!p) return null;
  const today = localDate(now, p.timeZone);
  const [from] = dayWindow(p, addDays(today, 1 - config.dashboard.journalDays));
  const [, to] = dayWindow(p, today);
  const entries: JournalEntry[] = listCallsBetween(db, p.id, from, to)
    .filter((c) => c.status === 'completed' || MISSED_STATUSES.includes(c.status))
    .reverse()
    .map((c) => ({
      callId: c.id, startedAt: c.startedAt, status: c.status, outcome: c.outcome,
      level: MISSED_STATUSES.includes(c.status) ? 'missed' : toUiLevel(c.level),
      summary: `${c.trigger === 'inbound' ? 'Demo line call. ' : ''}${c.summary ?? ''}`.trim(),
    }));
  const items = followUps(db, p);
  const family = getCaregivers(db, p.id).map((c) => {
    const last = listAlerts(db, { patientId: p.id }).flatMap((a) => listNotifications(db, { alertId: a.id })).filter((n) => n.caregiverId === c.id && n.channel === 'voice')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return { name: c.name, relationship: c.relationship, priority: c.priority, lastAlertCall: last ? notificationView(db, last) : null };
  });
  return { header: patientHeader(db, config, p, now), entries, nextCall: { at: nextCallAt(db, p, now), topics: topicsFor(items) }, family };
}

export function buildTrends(db: DatabaseSync, config: AppConfig, patientId: string, now: Date): PatientTrendsView | null {
  const p = getPatient(db, patientId);
  if (!p) return null;
  const today = localDate(now, p.timeZone);
  const days = Array.from({ length: config.dashboard.trendDays }, (_, i) => addDays(today, i + 1 - config.dashboard.trendDays));
  const perDay = days.map((d) => {
    const calls = callsOn(db, p, d).filter((c) => c.trigger !== 'inbound');
    const answered = calls.filter((c) => c.status === 'completed').at(-1);
    return { calls, answered, o: answered ? getObservations(db, answered.id) : null };
  });
  const seen = new Set<SymptomName>(TREND_SYMPTOMS);
  for (const d of perDay) for (const s of d.o?.symptoms ?? []) if (s.present && s.severity !== null && TRACKED_SYMPTOMS.includes(s.name as never)) seen.add(s.name);
  return {
    header: patientHeader(db, config, p, now), days,
    temperature: perDay.map((d, i) => ({
      date: days[i] ?? '', valueF: d.o?.temperature?.valueF ?? null,
      note: d.o ? (d.o.temperature?.measured === false ? 'Not taken' : null) : (d.calls.length > 0 ? 'Missed call' : null),
    })),
    feverThresholdF: config.rules.feverThresholdF,
    symptoms: [...seen].map((name) => ({
      name: SYMPTOM_LABELS[name],
      values: perDay.map((d) => {
        if (!d.o) return null;
        const s = d.o.symptoms.find((x) => x.name === name);
        return s ? (s.present ? s.severity ?? null : 0) : (d.o.symptomsAsked ? 0 : null);
      }),
    })),
    calls: perDay.map((d) => (d.answered ? 'answered' : d.calls.some((c) => MISSED_STATUSES.includes(c.status)) ? 'missed' : 'none')),
    medicines: perDay.map((d) => (d.o?.medication ? (d.o.medication.taken ? 'taken' : 'missed') : 'unknown')),
  };
}

export function buildSchedule(db: DatabaseSync, config: AppConfig, env: NodeJS.ProcessEnv, patientId: string, now: Date): PatientScheduleView | null {
  const p = getPatient(db, patientId);
  if (!p) return null;
  const family = getCaregivers(db, p.id).map((c) => ({
    name: c.name, detail: capitalFirst(c.relationship), phoneDisplay: formatPhoneDisplay(c.phone, c.callable), role: 'family' as const, priority: c.priority,
  }));
  const triage = env.TRIAGE_LINE_NUMBER?.trim();
  return {
    header: patientHeader(db, config, p, now), plan: getCarePlan(db, p.id),
    options: { retryDelayMinutes: config.dashboard.retryDelayOptionsMinutes, missedCalls: config.dashboard.missedCallOptions, maxMedications: config.dashboard.maxMedications },
    whoMittenCalls: [...family, {
      name: config.dashboard.clinicName, detail: 'Clinic line', phoneDisplay: triage ? formatPhoneDisplay(triage, true) : 'Not set up',
      role: 'clinic', priority: family.length + 1,
    }],
  };
}

export function buildCallDetail(db: DatabaseSync, config: AppConfig, callId: string, now: Date): CallDetailView | null {
  const call = getCall(db, callId);
  if (!call) return null;
  const p = getPatient(db, call.patientId);
  if (!p) return null;
  const o = getObservations(db, call.id);
  const flagged = new Set(listAlerts(db, { patientId: call.patientId }).filter((a) => a.callId === call.id).flatMap((a) => a.ruleIds));
  const slotLevel = (slot: string): UiLevel | null => {
    if (slot === 'temperature' && flagged.has('red.fever')) return 'urgent';
    if (slot === 'symptoms' && [...flagged].some((r) => r.startsWith('emergency.') || r.startsWith('yellow.symptom') || r === 'red.uncontrolled_bleeding' || r === 'red.fluids_not_kept_down')) {
      return [...flagged].some((r) => r.startsWith('emergency.') || r.startsWith('red.')) ? 'urgent' : 'watch';
    }
    if (slot === 'medication' && flagged.has('yellow.medication_missed')) return 'watch';
    if (slot === 'cold_exposure' && flagged.has('yellow.cold_tingling_limits_activity')) return 'watch';
    return null;
  };
  const heard = REQUIRED_SLOTS.filter((s) => s !== 'identity').map((slot) => ({
    label: SLOT_LABELS[slot], value: slotValue(slot, o) ?? 'Not asked', level: slotLevel(slot),
  }));
  const ended = call.endedAt ? Date.parse(call.endedAt) : null;
  return {
    call: {
      id: call.id, startedAt: call.startedAt, endedAt: call.endedAt, durationSeconds: ended ? Math.round((ended - Date.parse(call.startedAt)) / 1000) : null,
      trigger: call.trigger, outcome: call.outcome, level: MISSED_STATUSES.includes(call.status) ? 'missed' : toUiLevel(call.level),
    },
    header: patientHeader(db, config, p, now), heard, transcript: transcript(db, call),
    actions: callActions(db, call).map(({ text, at }) => ({ text, at })),
  };
}

export function buildCallPicks(db: DatabaseSync, now: Date): CallPickRow[] {
  return listPatients(db).map((p) => {
    const s = todayState(db, p, now);
    const busy = s.state === 'live' || s.state === 'ringing';
    return { patient: personRef(p), note: busy ? 'On a call' : p.callable ? s.label : 'Sample number', callable: p.callable, busy };
  });
}

export function buildDemo(env: NodeJS.ProcessEnv): DemoView {
  const number = env.TWILIO_DEMO_NUMBER?.trim();
  return { demoNumberDisplay: number ? formatPhoneDisplay(number, false) : null };
}

export { getAlert };
