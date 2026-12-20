import { lastCallStartedAt } from '../db/calls.js';
import { CallRequestError, placeCheckInCall } from '../voice/outbound.js';
import type { VoiceDeps } from '../voice/deps.js';
import { readJson, sendJson, type Route } from './server.js';

const SECOND_MS = 1000;

/** "Call now": dials only a seeded patient's own number; the body carries a patient id, never a phone number. */
export function callNowRoute(deps: VoiceDeps): Route {
  return {
    method: 'POST',
    path: '/api/calls',
    async handle(req, res) {
      const body = await readJson(req);
      const patientId = typeof body === 'object' && body !== null ? (body as { patientId?: unknown }).patientId : undefined;
      if (typeof patientId !== 'string' || patientId === '') {
        sendJson(res, 400, { error: 'patient_id_required' });
        return;
      }
      const last = lastCallStartedAt(deps.db, patientId, 'manual');
      if (last && deps.clock.now().getTime() - Date.parse(last) < deps.config.voice.manualCallCooldownSeconds * SECOND_MS) {
        sendJson(res, 429, { error: 'cooldown' });
        return;
      }
      try {
        const call = await placeCheckInCall(deps, patientId, 'manual');
        sendJson(res, 202, { callId: call.id });
      } catch (error) {
        if (error instanceof CallRequestError) {
          sendJson(res, error.code === 'unknown_patient' ? 404 : 409, { error: error.code });
          return;
        }
        console.error('call now failed', patientId, (error as Error).message);
        sendJson(res, 502, { error: 'telephony_failed' });
      }
    },
  };
}
