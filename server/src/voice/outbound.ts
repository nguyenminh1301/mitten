import { createCall, listActiveCalls, setCallTwilioSid, updateCallStatus, type CallRecord } from '../db/calls.js';
import { getPatient } from '../db/patients.js';
import type { CallTrigger } from '../domain.js';
import { baseUrl, type VoiceDeps } from './deps.js';

export class CallRequestError extends Error {
  constructor(public readonly code: 'unknown_patient' | 'no_demo_number' | 'call_in_progress') {
    super(code);
    this.name = 'CallRequestError';
  }
}

/** Places an outbound check-in call to a seeded patient's own number. No other number can be dialled. */
export async function placeCheckInCall(deps: VoiceDeps, patientId: string, trigger: Exclude<CallTrigger, 'inbound'>): Promise<CallRecord> {
  const { db, env, clock, config } = deps;
  const patient = getPatient(db, patientId);
  if (!patient) throw new CallRequestError('unknown_patient');
  if (!patient.callable) throw new CallRequestError('no_demo_number');
  if (listActiveCalls(db, patientId).length > 0) throw new CallRequestError('call_in_progress');
  const call = createCall(db, { patientId, direction: 'outbound', trigger, startedAt: clock.now().toISOString() });
  deps.events?.publish({ topic: 'calls', patientId, callId: call.id });
  try {
    const from = env.TWILIO_PHONE_NUMBER?.trim();
    if (!from) throw new Error('Missing TWILIO_PHONE_NUMBER');
    const base = baseUrl(env);
    const { sid } = await deps.telephony.placeCall({
      to: patient.phone, from,
      url: `${base}/twilio/voice/outbound-answer?callId=${call.id}`,
      statusCallback: `${base}/twilio/voice/status?callId=${call.id}`,
      timeoutSeconds: config.scheduler.ringTimeoutSeconds,
    });
    setCallTwilioSid(db, call.id, sid);
    return { ...call, twilioCallSid: sid };
  } catch (error) {
    updateCallStatus(db, call.id, 'failed', clock.now().toISOString());
    deps.events?.publish({ topic: 'calls', patientId, callId: call.id });
    await deps.callEvents.onCallEnded(call.id, 'failed');
    throw error;
  }
}
