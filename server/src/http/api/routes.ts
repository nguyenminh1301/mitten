import type http from 'node:http';
import { getAlert, markAlertHandled } from '../../db/alerts.js';
import { CarePlanError, getPatient, updateCarePlan, type CarePlanPatch } from '../../db/patients.js';
import type { EventBus } from '../../events.js';
import type { VoiceDeps } from '../../voice/deps.js';
import { readJson, sendJson, type Route } from '../server.js';
import { streamEvents } from './sse.js';
import {
  alertView, buildAlerts, buildCallDetail, buildCallPicks, buildDemo, buildJournal, buildLiveCall, buildOverview, buildPatientList, buildSchedule, buildTrends,
} from './views.js';

const PATCH_KEYS: ReadonlyArray<keyof CarePlanPatch> = ['callTime', 'retryDelayMinutes', 'missedCallsBeforeAlert', 'medications', 'familySms'];

function orNotFound(res: http.ServerResponse, view: unknown): void {
  if (view === null) sendJson(res, 404, { error: 'not_found' });
  else sendJson(res, 200, view);
}

export function dashboardRoutes(deps: VoiceDeps & { events: EventBus }): Route[] {
  const { db, config, env } = deps;
  const now = () => deps.clock.now();
  return [
    { method: 'GET', path: '/api/overview', handle: (_q, res) => sendJson(res, 200, buildOverview(db, config, now())) },
    { method: 'GET', path: '/api/live', handle: (_q, res) => sendJson(res, 200, buildLiveCall(db, now())) },
    {
      method: 'GET', path: '/api/alerts',
      handle: (_q, res, url) => sendJson(res, 200, buildAlerts(db, url.searchParams.get('status') === 'handled' ? 'handled' : 'open')),
    },
    {
      method: 'POST', path: '/api/alerts/:id/handled',
      handle: (_q, res, _u, { id = '' }) => {
        const alert = getAlert(db, id);
        if (!alert) return sendJson(res, 404, { error: 'not_found' });
        const handled = alert.handledAt ? alert : markAlertHandled(db, id, config.dashboard.viewerName, now().toISOString());
        if (!alert.handledAt) deps.events.publish({ topic: 'alerts', patientId: alert.patientId, alertId: id });
        sendJson(res, 200, alertView(db, handled));
      },
    },
    { method: 'GET', path: '/api/patients', handle: (_q, res) => sendJson(res, 200, buildPatientList(db, config, now())) },
    { method: 'GET', path: '/api/patients/:id/journal', handle: (_q, res, _u, { id = '' }) => orNotFound(res, buildJournal(db, config, id, now())) },
    { method: 'GET', path: '/api/patients/:id/trends', handle: (_q, res, _u, { id = '' }) => orNotFound(res, buildTrends(db, config, id, now())) },
    { method: 'GET', path: '/api/patients/:id/schedule', handle: (_q, res, _u, { id = '' }) => orNotFound(res, buildSchedule(db, config, env, id, now())) },
    {
      method: 'PUT', path: '/api/patients/:id/schedule',
      handle: async (req, res, _u, { id = '' }) => {
        if (!getPatient(db, id)) return sendJson(res, 404, { error: 'not_found' });
        const body = await readJson(req);
        if (typeof body !== 'object' || body === null || Array.isArray(body)) return sendJson(res, 400, { error: 'invalid_body' });
        const patch = Object.fromEntries(Object.entries(body).filter(([k]) => (PATCH_KEYS as readonly string[]).includes(k))) as CarePlanPatch;
        try {
          updateCarePlan(db, id, patch, config.dashboard);
        } catch (error) {
          if (error instanceof CarePlanError) return sendJson(res, 400, { error: 'invalid', field: error.field });
          throw error;
        }
        deps.events.publish({ topic: 'care_plans', patientId: id });
        orNotFound(res, buildSchedule(db, config, env, id, now()));
      },
    },
    { method: 'GET', path: '/api/calls/:id', handle: (_q, res, _u, { id = '' }) => orNotFound(res, buildCallDetail(db, config, id, now())) },
    { method: 'GET', path: '/api/call-picks', handle: (_q, res) => sendJson(res, 200, buildCallPicks(db, now())) },
    { method: 'GET', path: '/api/demo', handle: (_q, res) => sendJson(res, 200, buildDemo(env)) },
    { method: 'GET', path: '/api/events', handle: (req, res) => streamEvents(req, res, deps.events, config.dashboard.sseHeartbeatSeconds) },
  ];
}
