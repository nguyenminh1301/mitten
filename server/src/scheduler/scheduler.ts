import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/config.js';
import { listCallsBetween, FINAL_STATUSES } from '../db/calls.js';
import { getCarePlan, listPatients } from '../db/patients.js';
import { addDays, localDate, zonedDateTimeToInstant } from '../time.js';
import { planDueCalls, type DueCall, type SchedulablePatient } from './plan.js';

export interface SchedulerDeps {
  db: DatabaseSync; clock: Clock; config: AppConfig;
  placeCall(patientId: string, trigger: 'scheduled' | 'retry'): Promise<unknown>;
}

const SECOND_MS = 1000;

export function createScheduler(deps: SchedulerDeps): { tick(): Promise<DueCall[]>; start(): void; stop(): void } {
  let running = false;
  let timer: NodeJS.Timeout | null = null;

  function schedulable(now: Date): SchedulablePatient[] {
    return listPatients(deps.db).filter((p) => p.callable).map((p) => {
      const today = localDate(now, p.timeZone);
      const from = zonedDateTimeToInstant(today, '00:00', p.timeZone).toISOString();
      const to = zonedDateTimeToInstant(addDays(today, 1), '00:00', p.timeZone).toISOString();
      const calls = listCallsBetween(deps.db, p.id, from, to);
      return {
        patientId: p.id,
        timeZone: p.timeZone,
        carePlan: getCarePlan(deps.db, p.id),
        todaysAttempts: calls.filter((c) => c.trigger === 'scheduled' || c.trigger === 'retry'),
        hasActiveCall: calls.some((c) => !FINAL_STATUSES.includes(c.status)),
      };
    });
  }

  async function tick(): Promise<DueCall[]> {
    if (running) return [];
    running = true;
    try {
      const due = planDueCalls(schedulable(deps.clock.now()), deps.clock.now(), deps.config.scheduler);
      for (const d of due) {
        try {
          await deps.placeCall(d.patientId, d.trigger);
        } catch (error) {
          console.error('scheduled call failed', d.patientId, (error as Error).message);
        }
      }
      return due;
    } finally {
      running = false;
    }
  }

  return {
    tick,
    start() {
      if (timer) return;
      timer = setInterval(() => void tick(), deps.config.scheduler.tickSeconds * SECOND_MS);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
