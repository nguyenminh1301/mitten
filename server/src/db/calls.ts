import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CallDirection, CallHistoryEntry, CallOutcome, CallStatus, CallTrigger, Level } from '../domain.js';
import { json, num, str, strOrNull, type Row } from './database.js';
import { getObservations } from './observations.js';

export interface CallRecord {
  id: string; patientId: string; direction: CallDirection; trigger: CallTrigger; twilioCallSid: string | null;
  relayToken: string; status: CallStatus; outcome: CallOutcome | null; level: Level | null;
  startedAt: string; endedAt: string | null; summary: string | null; openItems: string[];
}
export interface TurnRecord { callId: string; seq: number; speaker: 'patient' | 'agent'; text: string; at: string }

export const FINAL_STATUSES: readonly CallStatus[] = ['completed', 'no_answer', 'busy', 'failed', 'canceled'];

function toCall(r: Row): CallRecord {
  return {
    id: str(r, 'id'), patientId: str(r, 'patient_id'), direction: str(r, 'direction') as CallDirection, trigger: str(r, 'trigger') as CallTrigger,
    twilioCallSid: strOrNull(r, 'twilio_call_sid'), relayToken: str(r, 'relay_token'), status: str(r, 'status') as CallStatus,
    outcome: strOrNull(r, 'outcome') as CallOutcome | null, level: strOrNull(r, 'level') as Level | null, startedAt: str(r, 'started_at'),
    endedAt: strOrNull(r, 'ended_at'), summary: strOrNull(r, 'summary'), openItems: json<string[]>(r, 'open_items'),
  };
}

function mustGet(db: DatabaseSync, id: string): CallRecord {
  const call = getCall(db, id);
  if (!call) throw new Error(`Unknown call ${id}`);
  return call;
}

export function createCall(
  db: DatabaseSync,
  input: { patientId: string; direction: CallDirection; trigger: CallTrigger; startedAt: string },
): CallRecord {
  const id = randomUUID();
  db.prepare(`INSERT INTO calls (id, patient_id, direction, trigger, relay_token, status, started_at, open_items)
    VALUES (?, ?, ?, ?, ?, 'queued', ?, '[]')`).run(
    id, input.patientId, input.direction, input.trigger, randomBytes(24).toString('base64url'), input.startedAt,
  );
  return mustGet(db, id);
}

export function getCall(db: DatabaseSync, id: string): CallRecord | null {
  const row = db.prepare('SELECT * FROM calls WHERE id = ?').get(id);
  return row ? toCall(row) : null;
}

/** Calls not yet finished (queued, ringing or in progress). */
export function listActiveCalls(db: DatabaseSync, patientId: string): CallRecord[] {
  return db.prepare("SELECT * FROM calls WHERE patient_id = ? AND status IN ('queued', 'ringing', 'in_progress') ORDER BY started_at").all(patientId).map(toCall);
}

export function lastCallStartedAt(db: DatabaseSync, patientId: string, trigger: CallTrigger): string | null {
  const row = db.prepare('SELECT MAX(started_at) AS at FROM calls WHERE patient_id = ? AND trigger = ?').get(patientId, trigger);
  return row ? strOrNull(row, 'at') : null;
}

export function setCallTwilioSid(db: DatabaseSync, id: string, sid: string): void {
  db.prepare('UPDATE calls SET twilio_call_sid = ? WHERE id = ?').run(sid, id);
}

export function findCallByTwilioSid(db: DatabaseSync, sid: string): CallRecord | null {
  const row = db.prepare('SELECT * FROM calls WHERE twilio_call_sid = ?').get(sid);
  return row ? toCall(row) : null;
}

export function updateCallStatus(db: DatabaseSync, id: string, status: CallStatus, at: string): CallRecord {
  const ended = FINAL_STATUSES.includes(status) ? at : null;
  db.prepare('UPDATE calls SET status = ?, ended_at = COALESCE(ended_at, ?) WHERE id = ?').run(status, ended, id);
  return mustGet(db, id);
}

export function finishCall(
  db: DatabaseSync,
  id: string,
  input: { outcome: CallOutcome; level: Level; summary: string; openItems: string[]; endedAt: string },
): CallRecord {
  db.prepare('UPDATE calls SET outcome = ?, level = ?, summary = ?, open_items = ?, ended_at = ? WHERE id = ?').run(
    input.outcome, input.level, input.summary, JSON.stringify(input.openItems), input.endedAt, id,
  );
  return mustGet(db, id);
}

export function listCallsBetween(db: DatabaseSync, patientId: string, fromIso: string, toIso: string): CallRecord[] {
  return db.prepare('SELECT * FROM calls WHERE patient_id = ? AND started_at >= ? AND started_at < ? ORDER BY started_at')
    .all(patientId, fromIso, toIso).map(toCall);
}

export function getCallHistory(
  db: DatabaseSync,
  patientId: string,
  limit: number,
  options: { beforeIso?: string; excludeInbound?: boolean } = {},
): CallHistoryEntry[] {
  const finals = FINAL_STATUSES.map(() => '?').join(', ');
  const rows = db.prepare(`SELECT * FROM calls WHERE patient_id = ? AND status IN (${finals})
      AND started_at < ? AND (? = 0 OR direction <> 'inbound')
      ORDER BY started_at DESC LIMIT ?`)
    .all(patientId, ...FINAL_STATUSES, options.beforeIso ?? '9999', options.excludeInbound ? 1 : 0, limit)
    .map(toCall);
  return rows.map((c) => ({
    callId: c.id, startedAt: c.startedAt, status: c.status, outcome: c.outcome,
    observations: c.status === 'completed' ? getObservations(db, c.id) : null,
  }));
}

export function getLastCompletedCall(db: DatabaseSync, patientId: string, options: { excludeInbound?: boolean } = {}): CallRecord | null {
  const row = db.prepare(`SELECT * FROM calls WHERE patient_id = ? AND status = 'completed' AND (? = 0 OR direction <> 'inbound')
    ORDER BY started_at DESC LIMIT 1`).get(patientId, options.excludeInbound ? 1 : 0);
  return row ? toCall(row) : null;
}

export function appendTurn(db: DatabaseSync, callId: string, speaker: 'patient' | 'agent', text: string, at: string): TurnRecord {
  const next = db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM turns WHERE call_id = ?').get(callId);
  const seq = next ? num(next, 'seq') : 1;
  db.prepare('INSERT INTO turns (call_id, seq, speaker, text, at) VALUES (?, ?, ?, ?, ?)').run(callId, seq, speaker, text, at);
  return { callId, seq, speaker, text, at };
}

export function listTurns(db: DatabaseSync, callId: string): TurnRecord[] {
  return db.prepare('SELECT * FROM turns WHERE call_id = ? ORDER BY seq').all(callId).map((r) => ({
    callId: str(r, 'call_id'), seq: num(r, 'seq'), speaker: str(r, 'speaker') as 'patient' | 'agent', text: str(r, 'text'), at: str(r, 'at'),
  }));
}
