import type http from 'node:http';
import { shouldIncludeDisclaimer } from '../call/session.js';
import { LLM_FALLBACK, welcomeGreeting } from '../call/scripts.js';
import { summarizeCall } from '../call/summary.js';
import {
  createCall, findCallByTwilioSid, finishCall, getCall, getCallHistory, setCallTwilioSid, updateCallStatus, FINAL_STATUSES,
} from '../db/calls.js';
import { getAlert } from '../db/alerts.js';
import { updateNotification, type NotificationStatus } from '../db/notifications.js';
import { getObservations } from '../db/observations.js';
import { getDemoPersona, getPatient } from '../db/patients.js';
import type { CallStatus } from '../domain.js';
import { readForm, sendJson, sendXml, type Route } from '../http/server.js';
import { evaluate } from '../rules/evaluate.js';
import { baseUrl, relaySocketUrl, type VoiceDeps } from './deps.js';
import { isValidTwilioRequest } from './signature.js';
import { conversationRelayTwiml, dialTwiml, hangupTwiml, sayTwiml } from './twiml.js';

export const TRIAGE_LINE_GREETING = 'You have reached the clinic triage line demo for Mitten. In a real clinic, a triage nurse would answer here. Goodbye.';

const STATUS_MAP: Record<string, CallStatus> = {
  queued: 'queued', initiated: 'queued', ringing: 'ringing', 'in-progress': 'in_progress', answered: 'in_progress',
  completed: 'completed', busy: 'busy', failed: 'failed', 'no-answer': 'no_answer', canceled: 'canceled',
};
const NOTIFICATION_MAP: Record<string, NotificationStatus> = {
  queued: 'queued', initiated: 'queued', ringing: 'ringing', 'in-progress': 'in_progress', answered: 'in_progress',
  completed: 'completed', busy: 'busy', failed: 'failed', 'no-answer': 'no_answer', canceled: 'failed',
};

type Handler = (form: Record<string, string>, url: URL, res: http.ServerResponse) => Promise<void> | void;

/** Wraps a Twilio webhook: rejects requests without a valid signature for the exact public URL. */
function signed(deps: VoiceDeps, handler: Handler): Route['handle'] {
  return async (req, res, url) => {
    const token = deps.env.TWILIO_AUTH_TOKEN?.trim();
    if (!token) {
      sendJson(res, 503, { error: 'twilio_not_configured' });
      return;
    }
    const form = await readForm(req);
    const signature = req.headers['x-twilio-signature'];
    const publicUrl = `${baseUrl(deps.env)}${req.url ?? ''}`;
    if (!isValidTwilioRequest(token, typeof signature === 'string' ? signature : undefined, publicUrl, form)) {
      res.writeHead(403).end();
      return;
    }
    await handler(form, url, res);
  };
}

function relayTwiml(deps: VoiceDeps, callId: string, relayToken: string, includeDisclaimer: boolean, patientId: string): string {
  const patient = getPatient(deps.db, patientId);
  if (!patient) throw new Error(`Unknown patient ${patientId}`);
  return conversationRelayTwiml({
    wsUrl: relaySocketUrl(deps.env),
    actionUrl: `${baseUrl(deps.env)}/twilio/voice/connect-action?callId=${callId}`,
    welcomeGreeting: welcomeGreeting(patient, includeDisclaimer),
    greetingInterruptible: !includeDisclaimer,
    params: { callId, relayToken },
    voice: deps.config.voice,
    hints: deps.config.call.hints,
  });
}

export function voiceRoutes(deps: VoiceDeps): Route[] {
  const { db, clock } = deps;
  const now = () => clock.now().toISOString();
  const publish = (patientId: string, callId: string) => deps.events?.publish({ topic: 'calls', patientId, callId });

  return [
    {
      method: 'POST', path: '/twilio/voice/inbound',
      handle: signed(deps, (form, _url, res) => {
        const persona = getDemoPersona(db);
        const existing = form.CallSid ? findCallByTwilioSid(db, form.CallSid) : null;
        const call = existing ?? createCall(db, { patientId: persona.id, direction: 'inbound', trigger: 'inbound', startedAt: now() });
        if (!existing && form.CallSid) setCallTwilioSid(db, call.id, form.CallSid);
        publish(persona.id, call.id);
        sendXml(res, relayTwiml(deps, call.id, call.relayToken, true, persona.id));
      }),
    },
    {
      method: 'POST', path: '/twilio/voice/outbound-answer',
      handle: signed(deps, (_form, url, res) => {
        const call = getCall(db, url.searchParams.get('callId') ?? '');
        if (!call || call.outcome !== null) {
          sendXml(res, hangupTwiml());
          return;
        }
        const isFirstCall = !getCallHistory(db, call.patientId, 50, { beforeIso: call.startedAt, excludeInbound: true }).some((h) => h.status === 'completed');
        sendXml(res, relayTwiml(deps, call.id, call.relayToken, shouldIncludeDisclaimer(call.trigger, isFirstCall), call.patientId));
      }),
    },
    {
      method: 'POST', path: '/twilio/voice/connect-action',
      handle: signed(deps, (form, url, res) => {
        const call = getCall(db, url.searchParams.get('callId') ?? '');
        let reason: string | null = null;
        try {
          reason = (JSON.parse(form.HandoffData ?? '{}') as { reason?: string }).reason ?? null;
        } catch {
          reason = null;
        }
        if (call && reason === 'red_flag') {
          const triage = deps.env.TRIAGE_LINE_NUMBER?.trim();
          const from = deps.env.TWILIO_DEMO_NUMBER?.trim();
          if (triage && from) {
            sendXml(res, dialTwiml(triage, from));
            return;
          }
        }
        if (call && form.SessionStatus === 'failed' && call.outcome === null) {
          const patient = getPatient(db, call.patientId);
          const observations = getObservations(db, call.id);
          const history = getCallHistory(db, call.patientId, 7, { beforeIso: call.startedAt, excludeInbound: true });
          const notes = patient ? summarizeCall(observations, patient) : { summary: '', openItems: [] };
          finishCall(db, call.id, {
            outcome: 'failed', level: evaluate(observations, history, deps.config.rules).level,
            summary: notes.summary || 'Voice session failed', openItems: notes.openItems, endedAt: now(),
          });
          console.error('conversation relay session failed', call.id, form.ErrorCode, form.ErrorMessage);
          publish(call.patientId, call.id);
          sendXml(res, hangupTwiml(LLM_FALLBACK));
          return;
        }
        sendXml(res, hangupTwiml());
      }),
    },
    {
      method: 'POST', path: '/twilio/voice/status',
      handle: signed(deps, async (form, url, res) => {
        const call = getCall(db, url.searchParams.get('callId') ?? '');
        const status = STATUS_MAP[form.CallStatus ?? ''];
        if (call && status) {
          const wasFinal = FINAL_STATUSES.includes(call.status);
          updateCallStatus(db, call.id, status, now());
          publish(call.patientId, call.id);
          if (FINAL_STATUSES.includes(status) && !wasFinal) await deps.callEvents.onCallEnded(call.id, status);
        }
        res.writeHead(204).end();
      }),
    },
    {
      method: 'POST', path: '/twilio/voice/triage-line',
      handle: signed(deps, (_form, _url, res) => sendXml(res, sayTwiml(TRIAGE_LINE_GREETING, 1))),
    },
    {
      method: 'POST', path: '/twilio/alert/status',
      handle: signed(deps, (form, url, res) => {
        const id = url.searchParams.get('notificationId') ?? '';
        const status = NOTIFICATION_MAP[form.CallStatus ?? ''];
        if (id && status) {
          try {
            const n = updateNotification(db, id, { status }, now());
            const alert = getAlert(db, n.alertId);
            if (alert) deps.events?.publish({ topic: 'notifications', patientId: alert.patientId, alertId: n.alertId });
          } catch (error) {
            console.error('unknown notification in status callback', id, (error as Error).message);
          }
        }
        res.writeHead(204).end();
      }),
    },
  ];
}
