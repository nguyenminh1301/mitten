import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Level } from '../domain.js';
import type { RuleId, RuleResult } from '../rules/types.js';
import { json, str, strOrNull, type Row } from './database.js';

export interface Alert {
  id: string; patientId: string; callId: string | null; level: Level; ruleIds: RuleId[]; reasons: string[];
  createdAt: string; handledBy: string | null; handledAt: string | null;
}

function toAlert(r: Row): Alert {
  return {
    id: str(r, 'id'), patientId: str(r, 'patient_id'), callId: strOrNull(r, 'call_id'), level: str(r, 'level') as Level,
    ruleIds: json<RuleId[]>(r, 'rule_ids'), reasons: json<string[]>(r, 'reasons'), createdAt: str(r, 'created_at'),
    handledBy: strOrNull(r, 'handled_by'), handledAt: strOrNull(r, 'handled_at'),
  };
}

export function getAlert(db: DatabaseSync, id: string): Alert | null {
  const row = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  return row ? toAlert(row) : null;
}

export function createAlert(db: DatabaseSync, input: { patientId: string; callId: string | null; result: RuleResult; createdAt: string }): Alert {
  const id = randomUUID();
  db.prepare('INSERT INTO alerts (id, patient_id, call_id, level, rule_ids, reasons, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, input.patientId, input.callId, input.result.level, JSON.stringify(input.result.ruleIds), JSON.stringify(input.result.reasons), input.createdAt,
  );
  const alert = getAlert(db, id);
  if (!alert) throw new Error('Alert insert failed');
  return alert;
}

export function markAlertHandled(db: DatabaseSync, id: string, handledBy: string, at: string): Alert {
  db.prepare('UPDATE alerts SET handled_by = ?, handled_at = ? WHERE id = ? AND handled_at IS NULL').run(handledBy, at, id);
  const alert = getAlert(db, id);
  if (!alert) throw new Error(`Unknown alert ${id}`);
  return alert;
}

export function listAlerts(db: DatabaseSync, filter: { patientId?: string; openOnly?: boolean } = {}): Alert[] {
  return db.prepare(`SELECT * FROM alerts WHERE (? IS NULL OR patient_id = ?) AND (? = 0 OR handled_at IS NULL)
    ORDER BY created_at DESC, rowid DESC`)
    .all(filter.patientId ?? null, filter.patientId ?? null, filter.openOnly ? 1 : 0).map(toAlert);
}
