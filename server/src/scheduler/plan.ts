import type { AppConfig } from '../config/config.js';
import type { CallRecord } from '../db/calls.js';
import type { CarePlan } from '../db/patients.js';
import { MISSED_STATUSES, type CallStatus } from '../domain.js';
import { localDate, zonedDateTimeToInstant } from '../time.js';

export interface SchedulablePatient { patientId: string; timeZone: string; carePlan: CarePlan; todaysAttempts: CallRecord[]; hasActiveCall: boolean }
export interface DueCall { patientId: string; trigger: 'scheduled' | 'retry'; attempt: number }

const MINUTE_MS = 60_000;
const OPEN_STATUSES: readonly CallStatus[] = ['queued', 'ringing', 'in_progress'];

function isMiss(call: CallRecord): boolean {
  return MISSED_STATUSES.includes(call.status) || call.status === 'canceled' || (call.status === 'completed' && call.outcome === 'failed');
}

function dueFor(p: SchedulablePatient, now: Date, scheduler: AppConfig['scheduler']): DueCall | null {
  if (p.hasActiveCall) return null;
  const scheduledAt = zonedDateTimeToInstant(localDate(now, p.timeZone), p.carePlan.callTime, p.timeZone).getTime();
  if (now.getTime() < scheduledAt) return null;
  const attempts = p.todaysAttempts;
  const last = attempts.at(-1);
  if (!last) {
    return now.getTime() - scheduledAt <= scheduler.catchUpMinutes * MINUTE_MS ? { patientId: p.patientId, trigger: 'scheduled', attempt: 1 } : null;
  }
  if (attempts.some((a) => a.status === 'completed' && a.outcome !== 'failed')) return null;
  if (OPEN_STATUSES.includes(last.status)) return null;
  if (attempts.length >= p.carePlan.maxAttemptsPerDay) return null;
  const endedAt = Date.parse(last.endedAt ?? last.startedAt);
  if (isMiss(last) && now.getTime() >= endedAt + p.carePlan.retryDelayMinutes * MINUTE_MS) {
    return { patientId: p.patientId, trigger: 'retry', attempt: attempts.length + 1 };
  }
  return null;
}

/** Which patients are due a scheduled call or a retry at `now`, from their local call time and today's attempts. */
export function planDueCalls(patients: SchedulablePatient[], now: Date, scheduler: AppConfig['scheduler']): DueCall[] {
  return patients.map((p) => dueFor(p, now, scheduler)).filter((d): d is DueCall => d !== null);
}
