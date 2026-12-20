import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { str, strOrNull, type Row } from './database.js';

export type NotificationStatus = 'queued' | 'ringing' | 'in_progress' | 'completed' | 'no_answer' | 'busy' | 'failed' | 'skipped';
export interface NotificationRecord {
  id: string; alertId: string; caregiverId: string; channel: 'voice' | 'sms'; to: string; message: string;
  status: NotificationStatus; twilioCallSid: string | null; createdAt: string; updatedAt: string;
}

function toNotification(r: Row): NotificationRecord {
  return {
    id: str(r, 'id'), alertId: str(r, 'alert_id'), caregiverId: str(r, 'caregiver_id'), channel: str(r, 'channel') as 'voice' | 'sms',
    to: str(r, 'to_number'), message: str(r, 'message'), status: str(r, 'status') as NotificationStatus,
    twilioCallSid: strOrNull(r, 'twilio_call_sid'), createdAt: str(r, 'created_at'), updatedAt: str(r, 'updated_at'),
  };
}

function mustGet(db: DatabaseSync, id: string): NotificationRecord {
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
  if (!row) throw new Error(`Unknown notification ${id}`);
  return toNotification(row);
}

export function createNotification(db: DatabaseSync, input: Omit<NotificationRecord, 'id' | 'twilioCallSid'>): NotificationRecord {
  const id = randomUUID();
  db.prepare(`INSERT INTO notifications (id, alert_id, caregiver_id, channel, to_number, message, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, input.alertId, input.caregiverId, input.channel, input.to, input.message, input.status, input.createdAt, input.updatedAt,
  );
  return mustGet(db, id);
}

export function updateNotification(db: DatabaseSync, id: string, patch: { status?: NotificationStatus; twilioCallSid?: string }, at: string): NotificationRecord {
  db.prepare('UPDATE notifications SET status = COALESCE(?, status), twilio_call_sid = COALESCE(?, twilio_call_sid), updated_at = ? WHERE id = ?').run(
    patch.status ?? null, patch.twilioCallSid ?? null, at, id,
  );
  return mustGet(db, id);
}

export function findNotificationByTwilioSid(db: DatabaseSync, sid: string): NotificationRecord | null {
  const row = db.prepare('SELECT * FROM notifications WHERE twilio_call_sid = ?').get(sid);
  return row ? toNotification(row) : null;
}

export function listNotifications(db: DatabaseSync, filter: { alertId?: string; sinceIso?: string } = {}): NotificationRecord[] {
  return db.prepare('SELECT * FROM notifications WHERE (? IS NULL OR alert_id = ?) AND (? IS NULL OR created_at >= ?) ORDER BY created_at, rowid')
    .all(filter.alertId ?? null, filter.alertId ?? null, filter.sinceIso ?? null, filter.sinceIso ?? null).map(toNotification);
}

export function lastNotificationAt(db: DatabaseSync, patientId: string): string | null {
  const row = db.prepare(`SELECT MAX(n.created_at) AS at FROM notifications n JOIN alerts a ON a.id = n.alert_id WHERE a.patient_id = ?`).get(patientId);
  return row ? strOrNull(row, 'at') : null;
}
