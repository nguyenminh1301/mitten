import type { DatabaseSync } from 'node:sqlite';
import type { AlertNotifier } from '../call/session.js';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/config.js';
import { createAlert, listAlerts } from '../db/alerts.js';
import { finishCall, getCall, getCallHistory, getLastCompletedCall } from '../db/calls.js';
import { getCarePlan } from '../db/patients.js';
import { MISSED_STATUSES } from '../domain.js';
import { evaluate } from '../rules/evaluate.js';
import type { CallEvents, ChangeEventSink } from '../voice/deps.js';

const HISTORY_CALLS = 20;

/** Records a missed check-in and raises one yellow alert once the patient's miss count is reached. */
export function createMissedCallEvents(deps: { db: DatabaseSync; config: AppConfig; clock: Clock; notifier: AlertNotifier; events?: ChangeEventSink }): CallEvents {
  return {
    onCallEnded(callId, status) {
      if (!MISSED_STATUSES.includes(status)) return Promise.resolve();
      const { db, config, clock } = deps;
      const call = getCall(db, callId);
      if (!call || call.outcome !== null) return Promise.resolve();
      const history = getCallHistory(db, call.patientId, HISTORY_CALLS, { beforeIso: call.startedAt, excludeInbound: true });
      const carePlan = getCarePlan(db, call.patientId);
      const result = evaluate(null, history, { ...config.rules, missedCallsYellow: carePlan.missedCallsBeforeAlert });
      const previous = getLastCompletedCall(db, call.patientId, { excludeInbound: true });
      const at = clock.now().toISOString();
      finishCall(db, callId, { outcome: 'missed', level: result.level, summary: 'Call not answered.', openItems: previous?.openItems ?? [], endedAt: call.endedAt ?? at });
      deps.events?.publish({ topic: 'calls', patientId: call.patientId, callId });
      const alreadyOpen = listAlerts(db, { patientId: call.patientId, openOnly: true }).some((a) => a.ruleIds.includes('yellow.missed_calls'));
      if (result.level === 'yellow' && !alreadyOpen) {
        const alert = createAlert(db, { patientId: call.patientId, callId, result, createdAt: at });
        deps.events?.publish({ topic: 'alerts', patientId: call.patientId, alertId: alert.id });
        deps.notifier.notify(alert).catch((error: unknown) => console.error('missed-call alert failed', alert.id, error));
      }
      return Promise.resolve();
    },
  };
}
