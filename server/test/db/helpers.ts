import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/db/database.js';
import { insertCaregiver, insertCarePlan, insertPatient } from '../../src/db/patients.js';

export const FIXTURES_DIR = join(import.meta.dirname, '../../fixtures');
export const rawConfig = (): Record<string, unknown> => JSON.parse(readFileSync(join(FIXTURES_DIR, 'config.json'), 'utf8')) as Record<string, unknown>;

export function testDatabase(): DatabaseSync {
  const db = openDatabase(':memory:');
  for (const id of ['p1', 'p2']) {
    insertPatient(db, {
      id, name: `Patient ${id}`, firstName: id, phone: `+1202555019${id.slice(1)}`, timeZone: 'America/Chicago', regimenTags: ['oxaliplatin'],
      isDemoPersona: id === 'p1', age: 60, cycleNumber: 1, cycleStartDate: '2030-01-10', callable: false,
    });
    insertCarePlan(db, { patientId: id, callTime: '09:00', retryDelayMinutes: 30, maxAttemptsPerDay: 2, medications: ['ondansetron'], missedCallsBeforeAlert: 3, familySms: false });
    insertCaregiver(db, { id: `${id}-cg`, patientId: id, name: `Carer ${id}`, phone: '+12025550199', relationship: 'son', priority: 1, callable: false });
  }
  return db;
}
